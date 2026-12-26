/* Design Desk: client review. One page per home that a client signs in to see: every room with its plan,
   moodboard, pieces and estimate. Clients comment on pieces and rooms, mark moodboard cards as a yes or a pass,
   and approve a room or ask for changes. The studio sees the same page, answers comments, marks them done,
   and invites or removes the clients who can open the home. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var P = (RC.portal = {});

  var feed = { home: null, items: [], studio: '', loaded: false, error: '' };
  var openThreads = {}, timer = null, clients = null, lastLink = null;

  function el(id) { return document.getElementById(id); }
  function cloud() { return RC.cloud && RC.cloud.on() ? RC.cloud : null; }
  function isClient() { var c = cloud(); return !!(c && c.user().user.role === 'client'); }
  function label(it) { return (it.label && String(it.label).trim()) || (C.byType[it.type] ? C.byType[it.type].name : 'Piece'); }
  function when(sec) {
    var s = Math.max(0, Date.now() / 1000 - sec);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    return new Date(sec * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  function para(t) { return U.esc(t).replace(/\n/g, '<br>'); }

  /* ---------- feedback from the server ---------- */
  function load(quiet) {
    var c = cloud(), p = store.project;
    if (!c || !p) { feed = { home: p && p.id, items: [], studio: '', loaded: false, error: '' }; return Promise.resolve(); }
    var id = p.id;
    return c.api('GET', 'feedback', undefined, '&id=' + encodeURIComponent(id)).then(function (r) {
      if (!store.project || store.project.id !== id) return;
      var changed = feed.home !== id || feed.items.length !== r.items.length || JSON.stringify(feed.items) !== JSON.stringify(r.items);
      feed = { home: id, items: r.items, studio: r.studio, loaded: true, error: '' };
      var last = r.items.length ? r.items[r.items.length - 1].id : 0;
      if (last > r.seen) c.api('POST', 'feedback/seen', { id: id, last: last }).then(function () { c.markSeen(id); }).catch(function () {});
      if (changed || !quiet) paint();
    }, function (err) {
      if (!store.project || store.project.id !== id) return;
      feed = { home: id, items: [], studio: '', loaded: false, error: err.status === 404 ? 'unsaved' : err.offline ? 'offline' : 'error' };
      if (!quiet) paint();
    });
  }
  function post(body) {
    var c = cloud(); if (!c) return Promise.reject(new Error('signed out'));
    body.id = store.project.id;
    return c.api('POST', 'feedback', body).then(function () { return load(); }, function (err) {
      U.toast(err.offline ? 'You look to be offline. Try again in a moment.' : err.message || 'That did not save', 'warn');
      throw err;
    });
  }
  function itemsFor(room, target) { return feed.items.filter(function (f) { return f.room === room && f.target === target; }); }
  function comments(room, target) { return itemsFor(room, target).filter(function (f) { return f.kind === 'comment' || ((f.kind === 'approve' || f.kind === 'changes') && f.body); }); }
  function decision(room) {
    var d = feed.items.filter(function (f) { return f.room === room && (f.kind === 'approve' || f.kind === 'changes'); });
    return d.length ? d[d.length - 1] : null;
  }

  /* ---------- pieces of the page ---------- */
  function thread(room, target, title) {
    var list = comments(room, target), key = room + '|' + target, staff = !isClient();
    var html = '<div class="rv-thread" data-room="' + room + '" data-target="' + U.esc(target) + '">';
    if (title) html += '<h4>' + title + '</h4>';
    html += list.length ? '<ul class="rv-msgs">' + list.map(function (f) {
      var tag = f.kind === 'approve' ? '<span class="pill xs rv-ok">Approved</span> ' : f.kind === 'changes' ? '<span class="pill xs rv-chg">Changes requested</span> ' : '';
      return '<li class="rv-msg' + (f.mine ? ' is-mine' : '') + (f.client ? ' is-client' : ' is-studio') + (f.resolved ? ' is-done' : '') + '">' +
        '<div class="rv-msg-top"><strong>' + U.esc(f.who) + '</strong><small>' + when(f.at) + (f.resolved ? ', done' : '') + '</small>' +
        (staff && f.client && f.kind === 'comment' ? '<button type="button" class="rv-done" data-fid="' + f.id + '" data-resolved="' + (f.resolved ? 0 : 1) + '">' + (f.resolved ? 'Reopen' : 'Mark done') + '</button>' : '') + '</div>' +
        '<p>' + tag + para(f.body) + '</p></li>';
    }).join('') + '</ul>' : (target ? '' : '<p class="hint rv-none">No comments on this room yet.</p>');
    html += '<form class="rv-compose" data-key="' + U.esc(key) + '"><label class="sr-only" for="rvc-' + U.esc(key).replace(/[^A-Za-z0-9]/g, '') + '">Comment</label>' +
      '<textarea id="rvc-' + U.esc(key).replace(/[^A-Za-z0-9]/g, '') + '" rows="2" maxlength="4000" placeholder="' + (isClient() ? (target ? 'Ask a question or share a thought about this piece' : 'Share your thoughts on this room') : 'Reply to your client') + '"></textarea>' +
      '<button class="btn btn-sm btn-primary" type="submit">Send</button></form>';
    return html + '</div>';
  }

  function moodSection(s) {
    var cards = (s.mood || []).filter(function (m) { return m.kind === 'image' || m.kind === 'material' || m.kind === 'color'; });
    if (!cards.length) return '';
    var client = isClient();
    return '<section class="rv-sec"><h3>Moodboard</h3><p class="hint">' + (client ? 'Tap the heart for what you love, or the cross for what is not for you.' : 'Your client marks what they love and what is not for them.') + '</p><div class="rv-mood">' + cards.map(function (m) {
      var t = 'mood:' + m.id, re = itemsFor(s.id, t).filter(function (f) { return f.kind === 'love' || f.kind === 'pass'; });
      var mine = re.filter(function (f) { return f.mine; })[0], loves = re.filter(function (f) { return f.kind === 'love'; }), passes = re.filter(function (f) { return f.kind === 'pass'; });
      var art = m.kind === 'color' ? '<i class="rv-swatch" style="background:' + U.esc(m.color) + '"></i>' : '<img src="' + U.esc(RC.assets.resolveSrc(m.src)) + '" alt="" loading="lazy">';
      var acts = client
        ? '<div class="rv-react"><button type="button" class="rv-love' + (mine && mine.kind === 'love' ? ' is-on' : '') + '" data-react="love" data-room="' + s.id + '" data-target="' + t + '" aria-pressed="' + !!(mine && mine.kind === 'love') + '" aria-label="Love this"><svg class="ic"><use href="#i-heart"/></svg></button>' +
          '<button type="button" class="rv-pass' + (mine && mine.kind === 'pass' ? ' is-on' : '') + '" data-react="pass" data-room="' + s.id + '" data-target="' + t + '" aria-pressed="' + !!(mine && mine.kind === 'pass') + '" aria-label="Not for me"><svg class="ic"><use href="#i-x"/></svg></button></div>'
        : (loves.length || passes.length ? '<div class="rv-tally">' + (loves.length ? '<span class="rv-love is-on"><svg class="ic"><use href="#i-heart"/></svg>' + (loves.length > 1 ? loves.length : 'Loved') + '</span>' : '') + (passes.length ? '<span class="rv-pass is-on"><svg class="ic"><use href="#i-x"/></svg>' + (passes.length > 1 ? passes.length : 'Not for them') + '</span>' : '') + '</div>' : '');
      return '<figure class="rv-card' + (mine ? ' is-' + mine.kind : '') + '"><div class="rv-card-art">' + art + '</div><figcaption><span>' + U.esc(m.title || (m.kind === 'color' ? C.paintName(m.color) : m.tag || 'Inspiration')) + '</span>' + acts + '</figcaption></figure>';
    }).join('') + '</div></section>';
  }

  function piecesSection(s) {
    var rows = s.items.concat(s.walls || []).filter(function (it) { var d = C.byType[it.type]; return d && !d.ref; });
    if (!rows.length) return '';
    rows.sort(function (a, b) { return RC.budget.unitPrice(b.type, s) - RC.budget.unitPrice(a.type, s); });
    return '<section class="rv-sec"><h3>Pieces</h3><ul class="rv-pieces">' + rows.map(function (it) {
      var d = C.byType[it.type], t = 'piece:' + it.id, n = comments(s.id, t).length, open = openThreads[s.id + '|' + t];
      var sub = [d.brand, d.sku].filter(Boolean).join(', ') || d.cat;
      var art = d.photo ? '<img src="' + U.esc(RC.assets.resolveSrc(d.photo)) + '" alt="" loading="lazy">' : C.thumb(it.type, it.color);
      return '<li class="rv-piece' + (open ? ' is-open' : '') + '"><div class="rv-piece-row"><span class="rv-piece-art">' + art + '</span>' +
        '<span class="rv-piece-txt"><strong>' + U.esc(label(it)) + '</strong><small>' + U.esc(sub) + (d.demo ? ', demo' : '') + '</small></span>' +
        '<span class="rv-piece-price">' + U.money(RC.budget.unitPrice(it.type, s)) + '</span>' +
        (feed.loaded ? '<button type="button" class="btn btn-sm btn-ghost rv-talk" data-open="' + U.esc(s.id + '|' + t) + '" aria-expanded="' + !!open + '"><svg class="ic"><use href="#i-chat"/></svg>' + (n ? n + (n === 1 ? ' comment' : ' comments') : 'Comment') + '</button>' : '') +
        '</div>' + (open ? thread(s.id, t, '') : '') + '</li>';
    }).join('') + '</ul></section>';
  }

  function decisionBar(s) {
    var d = decision(s.id), client = isClient();
    var status = d ? (d.kind === 'approve' ? '<span class="pill rv-ok">Approved ' + when(d.at) + '</span>' : '<span class="pill rv-chg">Changes requested ' + when(d.at) + '</span>') : '<span class="pill rv-wait">Waiting for review</span>';
    if (!feed.loaded) return '';
    return '<div class="rv-decide">' + status + (client ? '<span class="grow"></span><button type="button" class="btn btn-sm" data-decide="changes" data-room="' + s.id + '">Request changes</button><button type="button" class="btn btn-sm btn-primary" data-decide="approve" data-room="' + s.id + '"><svg class="ic"><use href="#i-check"/></svg>Approve this room</button>' : '') + '</div>';
  }

  function roomSection(s, i, total) {
    var r = RC.budget.compute(s), st = C.styleById[s.room.style];
    var views = (s.mood || []).filter(function (m) { return m.tag === '3D view' && m.src; }).slice(0, 4);
    return '<article class="panel rv-room" id="rv-' + s.id + '" data-room="' + s.id + '">' +
      '<header class="rv-room-head"><div><p class="eyebrow">Room ' + (i + 1) + ' of ' + total + (st ? ' <span class="sep"></span> ' + st.name : '') + '</p><h2>' + U.esc(s.room.name || 'Untitled room') + '</h2>' +
      '<p class="hint">' + U.ft(s.room.width) + ' x ' + U.ft(s.room.length) + ', ' + U.ft(s.room.height) + ' ceiling</p></div>' +
      '<div class="rv-room-total"><span>Room estimate</span><strong>' + U.money(r.total) + '</strong></div></header>' +
      decisionBar(s) +
      '<div class="rv-room-grid"><figure class="rv-plan">' + RC.book.planSvg(s) + '<figcaption>Floor plan, drawn to scale</figcaption></figure>' +
      '<div class="rv-room-side">' +
        (views.length ? '<div class="rv-views">' + views.map(function (m) { return '<img src="' + U.esc(RC.assets.resolveSrc(m.src)) + '" alt="' + U.esc(m.title || '3D view') + '" loading="lazy">'; }).join('') + '</div>' : '') +
        '<dl class="rv-budget"><dt>Furniture and decor</dt><dd>' + U.money(r.furniture) + '</dd><dt>Finishes</dt><dd>' + U.money(r.finishes) + '</dd><dt>Other and tax</dt><dd>' + U.money(r.extras + r.tax) + '</dd><dt class="t">Total</dt><dd class="t">' + U.money(r.total) + '</dd></dl>' +
      '</div></div>' +
      moodSection(s) + piecesSection(s) +
      (feed.loaded ? '<section class="rv-sec">' + thread(s.id, '', 'Comments on this room') + '</section>' : '') +
      '</article>';
  }

  function accessPanel() {
    if (isClient() || !cloud()) return '';
    var body;
    if (feed.error === 'unsaved') body = '<p class="hint">This home has not reached your account yet. Give it a moment to sync, then invite your client.</p>';
    else if (!clients) body = '<p class="hint">Loading...</p>';
    else {
      body = (clients.clients.length || clients.invites.length ? '<ul class="rv-people">' +
        clients.clients.map(function (c) { return '<li><span><strong>' + U.esc(c.name) + '</strong><small>' + U.esc(c.email) + (c.last_login ? ', last visit ' + when(c.last_login) : ', has not signed in yet') + '</small></span><button type="button" class="btn btn-sm btn-ghost" data-cremove="' + c.id + '">Remove</button></li>'; }).join('') +
        clients.invites.map(function (v) { return '<li class="is-pending"><span><strong>' + U.esc(v.name || v.email) + '</strong><small>' + U.esc(v.email) + ', invite pending</small></span><button type="button" class="btn btn-sm btn-ghost" data-cinvite="' + v.id + '">Cancel</button></li>'; }).join('') +
        '</ul>' : '<p class="hint">No one has access yet. Invite your client to review this home.</p>') +
        '<form class="rv-invite" id="rvInvite"><label class="field"><span>Client name</span><input type="text" id="rvInvName" maxlength="120" autocomplete="off"></label>' +
        '<label class="field"><span>Email</span><input type="email" id="rvInvEmail" maxlength="190" required autocomplete="off"></label>' +
        '<button class="btn btn-primary" type="submit"><svg class="ic"><use href="#i-plus"/></svg>Invite</button></form>' +
        (lastLink ? '<div class="rv-link"><p>' + (lastLink.emailed ? 'Invite emailed. You can also send this link yourself:' : 'Send this link to your client. It works once, for 7 days.') + '</p><div class="rv-link-row"><input type="text" readonly value="' + U.esc(lastLink.link) + '" aria-label="Invite link"><button type="button" class="btn btn-sm" id="rvCopy">Copy</button></div></div>' : '');
    }
    return '<aside class="panel rv-access"><h3>Client access</h3><p class="hint">Clients see this page and nothing else: no trade costs, notes, or other homes.</p>' + body + '</aside>';
  }

  function paint() {
    var host = el('reviewBody'); if (!host || !store.project) return;
    var p = store.project, client = isClient(), grand = 0;
    p.rooms.forEach(function (s) { grand += RC.budget.compute(s).total; });
    var approved = p.rooms.filter(function (s) { var d = decision(s.id); return d && d.kind === 'approve'; }).length;
    var designer = feed.studio || (p.book && p.book.designer) || '';
    el('reviewEyebrow').textContent = client ? 'Your design' : 'Client review';
    el('reviewTitle').textContent = p.info.name;
    el('reviewLead').textContent = client
      ? (designer ? designer + ' prepared this design for you. ' : '') + 'Look through each room, comment on anything, and approve a room when it feels right.'
      : 'This is the page your client sees. Their comments, moodboard picks, and room approvals show up here.';
    el('reviewTotal').innerHTML = '<span>Whole-home estimate</span><strong>' + U.money(grand) + '</strong><small>' + p.rooms.length + (p.rooms.length === 1 ? ' room' : ' rooms') + (feed.loaded ? ', ' + approved + ' approved' : '') + '</small>';
    var note = '';
    if (!cloud()) note = '<p class="panel rv-note">Sign in to invite clients and see their feedback. In the demo this page is a preview only.</p>';
    else if (feed.error === 'offline') note = '<p class="panel rv-note">You look to be offline. Comments and approvals will load when you are back online.</p>';
    else if (feed.error === 'error') note = '<p class="panel rv-note">Feedback could not be loaded right now. It will try again shortly.</p>';
    var jump = p.rooms.length > 1 ? '<nav class="rv-jump" aria-label="Rooms">' + p.rooms.map(function (s) {
      var d = decision(s.id), n = comments(s.id, '').length + s.items.concat(s.walls || []).reduce(function (a, it) { return a + comments(s.id, 'piece:' + it.id).length; }, 0);
      return '<a href="#rv-' + s.id + '" data-jump="' + s.id + '">' + U.esc(s.room.name || 'Room') + (d ? ' <i class="rv-dot ' + (d.kind === 'approve' ? 'ok' : 'chg') + '"></i>' : '') + (n ? ' <small>' + n + '</small>' : '') + '</a>';
    }).join('') + '</nav>' : '';
    /* keep anything typed but not sent, and the cursor, across a refresh */
    var y = window.scrollY, drafts = {}, focus = document.activeElement, fkey = null;
    U.$$('.rv-compose', host).forEach(function (f) { var t = f.querySelector('textarea'); if (t.value) drafts[f.getAttribute('data-key')] = t.value; if (t === focus) fkey = f.getAttribute('data-key'); });
    var inv = { n: el('rvInvName') && el('rvInvName').value, e: el('rvInvEmail') && el('rvInvEmail').value };
    host.innerHTML = note + jump + '<div class="rv-layout"><div class="rv-rooms">' + p.rooms.map(function (s, i) { return roomSection(s, i, p.rooms.length); }).join('') + '</div>' + accessPanel() + '</div>';
    U.$$('.rv-compose', host).forEach(function (f) { var k = f.getAttribute('data-key'), t = f.querySelector('textarea'); if (drafts[k]) t.value = drafts[k]; if (k === fkey) t.focus(); });
    if (el('rvInvName') && inv.n) el('rvInvName').value = inv.n;
    if (el('rvInvEmail') && inv.e) el('rvInvEmail').value = inv.e;
    window.scrollTo(0, y);
  }

  function loadClients() {
    var c = cloud(); if (!c || isClient() || !store.project) return;
    var id = store.project.id;
    c.api('GET', 'clients', undefined, '&id=' + encodeURIComponent(id)).then(function (r) {
      if (store.project && store.project.id === id) { clients = r; paint(); }
    }, function () { clients = null; });
  }

  P.render = function () {
    if (!store.project) return;
    if (feed.home !== store.project.id) { feed = { home: store.project.id, items: [], studio: '', loaded: false, error: '' }; openThreads = {}; clients = null; lastLink = null; }
    paint();
    RC.cloud.paintDot();
    load(true).then(paint);
    loadClients();
    clearInterval(timer);
    timer = setInterval(function () {
      if (RC.app.view() !== 'review' || document.hidden) return;
      load(true);
    }, 45000);
  };
  /* sync saw new feedback for the open home */
  P.refresh = function () { if (RC.app.view() === 'review') load(true); };

  P.init = function () {
    var host = el('reviewBody'); if (!host) return;
    host.addEventListener('click', function (e) {
      var b = e.target.closest('button, a'); if (!b) return;
      if (b.hasAttribute('data-jump')) { e.preventDefault(); var t = el('rv-' + b.getAttribute('data-jump')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (b.hasAttribute('data-open')) { var k = b.getAttribute('data-open'); openThreads[k] = !openThreads[k]; paint(); if (openThreads[k]) setTimeout(function () { var f = host.querySelector('.rv-compose[data-key="' + k.replace(/"/g, '') + '"] textarea'); if (f) f.focus(); }, 30); return; }
      if (b.hasAttribute('data-react')) {
        var on = b.classList.contains('is-on');
        b.disabled = true;
        post({ room: b.getAttribute('data-room'), target: b.getAttribute('data-target'), kind: b.getAttribute('data-react'), off: on }).catch(function () {}).then(function () { b.disabled = false; });
        return;
      }
      if (b.hasAttribute('data-decide')) {
        var kind = b.getAttribute('data-decide'), room = b.getAttribute('data-room');
        var box = host.querySelector('.rv-thread[data-room="' + room + '"][data-target=""] textarea');
        var note = box ? box.value.trim() : '';
        if (kind === 'changes' && !note) { U.toast('Write what you would like changed in the room comments box, then press Request changes.', 'warn'); if (box) box.focus(); return; }
        var ask = kind === 'approve' ? U.confirm('Approve this room?', 'Your designer is told that you approve the room as shown' + (note ? ', with your note' : '') + '. You can still comment afterwards.', 'Approve') : Promise.resolve(true);
        ask.then(function (ok) {
          if (!ok) return;
          if (box) box.value = '';
          return post({ room: room, target: '', kind: kind, body: note }).then(function () { U.toast(kind === 'approve' ? 'Room approved. Your designer has been told.' : 'Change request sent to your designer.'); });
        }).catch(function () {});
        return;
      }
      if (b.classList.contains('rv-done')) {
        cloud().api('POST', 'feedback/resolve', { id: store.project.id, fid: Number(b.getAttribute('data-fid')), resolved: b.getAttribute('data-resolved') === '1' }).then(function () { load(); }, function (err) { U.toast(err.message || 'That did not save', 'warn'); });
        return;
      }
      if (b.hasAttribute('data-cremove') || b.hasAttribute('data-cinvite')) {
        var person = b.hasAttribute('data-cremove');
        U.confirm(person ? 'Remove this client?' : 'Cancel this invite?', person ? 'They will no longer be able to open this home. Their comments stay.' : 'The invite link stops working.', person ? 'Remove' : 'Cancel invite').then(function (ok) {
          if (!ok) return;
          var body = { id: store.project.id }; if (person) body.user_id = Number(b.getAttribute('data-cremove')); else body.invite = b.getAttribute('data-cinvite');
          return cloud().api('POST', 'clients/remove', body).then(function () { lastLink = null; loadClients(); });
        }).catch(function (err) { U.toast(err.message || 'That did not work', 'warn'); });
        return;
      }
      if (b.id === 'rvCopy') {
        var inp = b.previousElementSibling; inp.select();
        (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { U.toast('Link copied'); }, function () { document.execCommand('copy'); U.toast('Link copied'); });
      }
    });
    host.addEventListener('submit', function (e) {
      var f = e.target; e.preventDefault();
      if (f.id === 'rvInvite') {
        var email = el('rvInvEmail').value.trim(), name = el('rvInvName').value.trim();
        if (!email) return;
        var btn = f.querySelector('button'); btn.disabled = true;
        RC.store.flush().then(function () { return RC.cloud.sync(); }).then(function () {
          return cloud().api('POST', 'clients/invite', { id: store.project.id, email: email, name: name });
        }).then(function (r) {
          lastLink = r.link ? { link: r.link, emailed: r.emailed } : null;
          el('rvInvName').value = ''; el('rvInvEmail').value = '';
          U.toast(r.added ? name || email + ' can now open this home' + (r.emailed ? '. We emailed them.' : '.') : r.emailed ? 'Invite emailed to ' + email : 'Invite ready. Copy the link below.');
          loadClients();
        }, function (err) { U.toast(err.message || 'The invite did not go through', 'warn'); }).then(function () { btn.disabled = false; });
        return;
      }
      if (f.classList.contains('rv-compose')) {
        var ta = f.querySelector('textarea'), text = ta.value.trim(); if (!text) return;
        var th = f.closest('.rv-thread'), b2 = f.querySelector('button'), key = f.getAttribute('data-key'); b2.disabled = true;
        ta.value = ''; /* cleared first, so the refresh after sending does not keep it as a draft */
        post({ room: th.getAttribute('data-room'), target: th.getAttribute('data-target'), kind: 'comment', body: text }).then(function () {}, function () {
          var again = host.querySelector('.rv-compose[data-key="' + key.replace(/"/g, '') + '"] textarea'); if (again && !again.value) again.value = text;
        }).then(function () { var bb = host.querySelector('.rv-compose[data-key="' + key.replace(/"/g, '') + '"] button'); if (bb) bb.disabled = false; });
      }
    });
    host.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.matches('.rv-compose textarea')) { e.preventDefault(); e.target.form.requestSubmit(); }
    });
  };
})();
