/* Design Desk: Homes. The landing screen with every home, plus the new home and home details dialog. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, store = RC.store;
  var H = (RC.homes = {});
  var filter = 'active', query = '', sortBy = 'updated', person = '', cache = [];
  var dlgMode = 'new', dlgId = null, startFrom = 'blank';

  function el(id) { return document.getElementById(id); }
  function estimate(h) { return h.rooms.reduce(function (a, r) { return a + RC.budget.compute(r).total; }, 0); }
  function ago(iso) {
    var t = Date.parse(iso); if (!t) return '';
    var s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    if (s < 86400 * 7) { var d = Math.round(s / 86400); return d + (d === 1 ? ' day ago' : ' days ago'); }
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function statusCls(st) { return 'st-' + U.slug(st); }
  /* who a home belongs to (signed in only); owners filter and sort by it */
  function who(h) { return RC.cloud && RC.cloud.who ? RC.cloud.who(h.id) : null; }
  function isOwner() { var m = RC.cloud && RC.cloud.on() && RC.cloud.user(); return !!(m && m.user.role === 'owner'); }

  function thumb(h) {
    var r = h.rooms.filter(function (x) { return x.id === h.active; })[0] || h.rooms[0];
    var copy = Object.assign({}, r, { id: 'hm' + h.id + r.id });
    try { return RC.book.planSvg(copy); } catch (e) { return ''; }
  }

  function visible() {
    var q = query.toLowerCase();
    var list = cache.filter(function (h) {
      var st = h.info.status;
      if (filter === 'active' ? st === 'Archived' : filter !== 'all' && st !== filter) return false;
      if (person && (!h._who || h._who.name !== person)) return false;
      return !q || [h.info.name, h.info.client, h.info.address, h.info.contact, h._who ? h._who.name : ''].join(' ').toLowerCase().indexOf(q) > -1;
    });
    var key = {
      updated: function (a, b) { return String(b.updated).localeCompare(String(a.updated)); },
      name: function (a, b) { return a.info.name.localeCompare(b.info.name); },
      client: function (a, b) { return (a.info.client || '￿').localeCompare(b.info.client || '￿'); },
      designer: function (a, b) { return (a._who ? a._who.name : '￿').localeCompare(b._who ? b._who.name : '￿') || String(b.updated).localeCompare(String(a.updated)); },
      estimate: function (a, b) { return b._est - a._est; }
    }[sortBy];
    return list.sort(key);
  }

  function renderChips() {
    var counts = { active: 0, all: cache.length };
    cache.forEach(function (h) { counts[h.info.status] = (counts[h.info.status] || 0) + 1; if (h.info.status !== 'Archived') counts.active++; });
    var opts = [['active', 'Active']].concat(store.STATUSES.map(function (s) { return [s, s]; })).concat([['all', 'All']]);
    el('homesStatus').innerHTML = opts.filter(function (o) { return o[0] === 'active' || o[0] === 'all' || counts[o[0]]; }).map(function (o) {
      return '<button class="chip' + (filter === o[0] ? ' is-on' : '') + '" data-hfilter="' + U.esc(o[0]) + '" aria-pressed="' + (filter === o[0]) + '">' + o[1] + ' <small>' + (counts[o[0]] || 0) + '</small></button>';
    }).join('');
    /* owners: pick one designer's homes */
    var sel = el('homesWho'), wrap = el('homesWhoWrap');
    if (!sel || !wrap) return;
    var names = {};
    cache.forEach(function (h) { if (h._who) names[h._who.name] = (names[h._who.name] || 0) + 1; });
    var list = Object.keys(names).sort(), me = RC.cloud && RC.cloud.user(), mine = me ? me.user.name : '';
    if (person && !names[person]) person = '';
    wrap.hidden = !isOwner() || !list.length;
    sel.innerHTML = '<option value="">Everyone</option>' + list.map(function (n) {
      return '<option value="' + U.esc(n) + '"' + (n === person ? ' selected' : '') + '>' + U.esc(n) + (n === mine ? ' (you)' : '') + ', ' + names[n] + '</option>';
    }).join('');
  }

  function whoLine(h) {
    var w = h._who; if (!w) return '';
    if (isOwner()) {
      return '<span class="hcard-who"><svg class="ic"><use href="#i-team"/></svg><span>' + (w.mine ? 'You' : U.esc(w.name)) +
        (w.shared.length ? '<small>, shared with ' + U.esc(w.shared.join(', ')) + '</small>' : '') + '</span></span>';
    }
    return w.mine ? '' : '<span class="hcard-who"><svg class="ic"><use href="#i-team"/></svg><span>Shared with you</span></span>';
  }

  /* client feedback waiting, and how many rooms the client approved */
  function reviewLine(h) {
    var f = RC.cloud && RC.cloud.on() && RC.cloud.feedback(h.id); if (!f) return '';
    var rooms = f.rooms || {}, ok = h.rooms.filter(function (r) { return rooms[r.id] === 'approve'; }).length, chg = h.rooms.filter(function (r) { return rooms[r.id] === 'changes'; }).length;
    var bits = [];
    if (f.unread) bits.push('<b class="hcard-new">' + f.unread + ' new</b>');
    if (ok) bits.push(ok + ' of ' + h.rooms.length + ' approved');
    if (chg) bits.push(chg + (chg === 1 ? ' room needs' : ' rooms need') + ' changes');
    return bits.length ? '<span class="hcard-review"><svg class="ic"><use href="#i-chat"/></svg><span>' + bits.join(', ') + '</span></span>' : '';
  }

  function card(h, i) {
    var info = h.info, est = h._est, open = store.project && store.project.id === h.id;
    var tgt = info.target ? '<small class="' + (est > info.target ? 'over' : 'under') + '">of ' + U.money(info.target) + ' target</small>' : '';
    var arch = info.status === 'Archived';
    return '<article class="hcard' + (open ? ' is-open' : '') + '" style="--i:' + i + '" data-home="' + h.id + '">' +
      '<button class="hcard-main" data-hopen="' + h.id + '" aria-label="Open ' + U.esc(info.name) + '">' +
        '<span class="hcard-plan">' + thumb(h) + '</span>' +
        '<span class="hcard-body">' +
          '<span class="hcard-top"><span class="pill xs hstatus ' + statusCls(info.status) + '">' + U.esc(info.status) + '</span>' + (open ? '<span class="hcard-here">Open now</span>' : '') + '</span>' +
          '<strong class="hcard-name">' + U.esc(info.name) + '</strong>' +
          '<span class="hcard-client">' + (info.client ? U.esc(info.client) : '<em>No client yet</em>') + '</span>' +
          (info.address ? '<span class="hcard-addr">' + U.esc(info.address) + '</span>' : '') +
          whoLine(h) + reviewLine(h) +
          '<span class="hcard-stats"><span><b>' + h.rooms.length + '</b> ' + (h.rooms.length === 1 ? 'room' : 'rooms') + '</span><span class="hcard-est"><b>' + U.money(est) + '</b>' + tgt + '</span></span>' +
          '<span class="hcard-time">Edited ' + ago(h.updated) + '</span>' +
        '</span>' +
      '</button>' +
      '<div class="hcard-acts">' +
        '<button class="iconbtn xs" data-hact="details" title="Home details" aria-label="Details for ' + U.esc(info.name) + '"><svg class="ic"><use href="#i-pen"/></svg></button>' +
 (RC.cloud && RC.cloud.on() ? '<button class="iconbtn xs owner-only" data-hact="share" title="Share with designers" aria-label="Share ' + U.esc(info.name) + '"><svg class="ic"><use href="#i-team"/></svg></button>' : '') +
        '<button class="iconbtn xs" data-hact="dup" title="Duplicate as a new home" aria-label="Duplicate ' + U.esc(info.name) + '"><svg class="ic"><use href="#i-copy"/></svg></button>' +
        '<button class="iconbtn xs" data-hact="export" title="Export this home (file)" aria-label="Export ' + U.esc(info.name) + '"><svg class="ic"><use href="#i-download"/></svg></button>' +
        '<button class="iconbtn xs" data-hact="archive" title="' + (arch ? 'Restore from archive' : 'Archive') + '" aria-label="' + (arch ? 'Restore ' : 'Archive ') + U.esc(info.name) + '"><svg class="ic"><use href="#i-archive"/></svg></button>' +
        '<button class="iconbtn xs danger" data-hact="del" title="Delete" aria-label="Delete ' + U.esc(info.name) + '"><svg class="ic"><use href="#i-trash"/></svg></button>' +
      '</div></article>';
  }

  function paint() {
    renderChips();
    var list = visible(), grid = el('homesGrid');
    if (!cache.length) { grid.innerHTML = RC.cloud && RC.cloud.isClient() ? '<div class="homes-empty"><h3>Nothing shared yet</h3><p>When your designer shares a home with you, it shows up here.</p></div>' : '<div class="homes-empty"><h3>No homes yet</h3><p>Start one blank, from the sample design, or import a home file.</p></div>'; return; }
    grid.innerHTML = list.length ? list.map(card).join('') :
      '<div class="homes-empty"><h3>No homes match</h3><p>' + (query ? 'Try another search, or ' : '') + 'switch the status filter to see more.</p></div>';
  }

  H.render = function () {
    return store.allHomes().then(function (list) {
      if (RC.cloud && RC.cloud.isClient()) list = list.filter(function (h) { return RC.cloud.isShared(h.id); });
      cache = list; cache.forEach(function (h) { h._est = estimate(h); h._who = who(h); });
      var hero = document.querySelector('.view-homes .hero-copy'), client = RC.cloud && RC.cloud.isClient();
      if (hero) {
        hero.querySelector('.eyebrow').textContent = client ? 'Shared with you' : 'Your projects';
        hero.querySelector('p:last-child').textContent = client ? 'Open a home to see each room, comment on pieces, and approve rooms when they feel right.' : 'Each home keeps its own rooms, moodboard, budget, design book, and client details. Your color palettes are shared by every home.';
      }
      paint();
      RC.db.estimate().then(function (e) {
        var mem = RC.db.mode === 'memory';
        var n = cache.length + (cache.length === 1 ? ' home' : ' homes');
        var cloudNote = RC.cloud && RC.cloud.storageNote(cache.length);
        el('homesStorage').textContent = RC.db.demo ? 'You are exploring the demo. Nothing here is saved. Sign in to keep your work.' : cloudNote ? cloudNote : mem ? 'This browser is not letting Design Desk save (often a private window). Export your homes before you close this tab.' :
          n + ' saved in this browser' + (e && e.usage ? ', using ' + (e.usage / 1048576).toFixed(1) + ' MB' : '') + '. Back up all homes from the Project menu to keep a copy elsewhere.';
        el('homesStorage').classList.toggle('warn', mem);
      });
    });
  };

  H.open = function (id, view) {
    return store.openHome(id).then(function () { RC.app.setView(view || 'design'); }).catch(function () { U.toast('That home could not be opened', 'warn'); H.render(); });
  };

  /* ---------- new home and home details ---------- */
  function setStart(v) {
    startFrom = v;
    U.$$('#homeStart [data-start]').forEach(function (b) { var on = b.getAttribute('data-start') === v; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
    el('homeCopyFrom').hidden = v !== 'copy';
  }
  function fill(info) {
    el('homeName').value = info.name || ''; el('homeClient').value = info.client || ''; el('homeAddress').value = info.address || '';
    el('homeContact').value = info.contact || ''; el('homeStatus').value = info.status || 'Concept';
    el('homeTarget').value = info.target == null ? '' : info.target; el('homeNotes').value = info.notes || '';
  }
  function read() {
    var t = el('homeTarget').value.trim();
    return { name: el('homeName').value.trim() || 'Untitled home', client: el('homeClient').value.trim(), address: el('homeAddress').value.trim(), contact: el('homeContact').value.trim(),
      status: el('homeStatus').value, target: t === '' ? null : Number(t), notes: el('homeNotes').value.trim() };
  }

  H.openNew = function () {
    dlgMode = 'new'; dlgId = null;
    el('homeDlgTitle').textContent = 'New home';
    el('homeDlgNote').textContent = 'A home holds its own rooms, moodboard, budget, and design book.';
    el('homeStartRow').hidden = false; el('homeSave').textContent = 'Create home';
    fill({ status: 'Concept' });
    store.allHomes().then(function (list) {
      el('homeCopyFrom').innerHTML = list.sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); }).map(function (h) { return '<option value="' + h.id + '">' + U.esc(h.info.name) + (h.info.client ? ', ' + U.esc(h.info.client) : '') + '</option>'; }).join('');
      U.$('#homeStart [data-start="copy"]').disabled = !list.length;
    });
    setStart('blank');
    var dlg = el('dlgHome'); dlg.returnValue = ''; dlg.showModal();
    setTimeout(function () { el('homeName').focus(); }, 30);
  };
  H.openDetails = function (id) {
    id = id || store.project.id;
    var h = cache.filter(function (x) { return x.id === id; })[0] || (store.project.id === id ? store.project : null);
    var go = h ? Promise.resolve(h) : RC.db.getHome(id).then(store.hydrateHome);
    go.then(function (home) {
      dlgMode = 'edit'; dlgId = home.id;
      el('homeDlgTitle').textContent = 'Home details';
      el('homeDlgNote').textContent = 'Client details appear on the design book cover. The target is for the whole home; each room keeps its own target on the Budget tab.';
      el('homeStartRow').hidden = true; el('homeSave').textContent = 'Save details';
      fill(home.info);
      var dlg = el('dlgHome'); dlg.returnValue = ''; dlg.showModal();
    });
  };

  function onSave() {
    var info = read();
    if (dlgMode === 'edit') {
      store.saveHomeInfo(dlgId, info).then(function () { U.toast('Home details saved'); if (isHomes()) H.render(); });
      return;
    }
    var make;
    if (startFrom === 'copy' && el('homeCopyFrom').value) {
      make = store.duplicateHome(el('homeCopyFrom').value).then(function (h) { return store.saveHomeInfo(h.id, info).then(function () { return h; }); });
    } else {
      var h = startFrom === 'sample' ? store.sampleHome() : store.blankHome();
      h.info = Object.assign(h.info, info);
      h = store.hydrateHome(h);
      make = store.createHome(h);
    }
    make.then(function (h) { return H.open(h.id, 'design'); }).then(function () { U.toast(info.name + ' created'); })
      .catch(function () { U.toast('The home could not be created', 'warn'); });
  }

  function isHomes() { return el('app').getAttribute('data-view') === 'homes'; }

  function act(kind, id) {
    var h = cache.filter(function (x) { return x.id === id; })[0]; if (!h) return;
    var nm = h.info.name;
    if (kind === 'details') H.openDetails(id);
    if (kind === 'share') RC.cloud.openShare(id, nm);
    if (kind === 'dup') store.duplicateHome(id).then(function () { U.toast(nm + ' duplicated'); H.render(); });
    if (kind === 'export') H.exportHome(id);
    if (kind === 'archive') {
      var next = h.info.status === 'Archived' ? 'Concept' : 'Archived';
      store.saveHomeInfo(id, { status: next }).then(function () { U.toast(next === 'Archived' ? nm + ' archived' : nm + ' restored'); H.render(); });
    }
    if (kind === 'del') {
      U.confirm('Delete ' + nm + '?', 'This removes the home, all ' + h.rooms.length + (h.rooms.length === 1 ? ' room' : ' rooms') + ', its moodboard photos, budget, and design book from ' + (RC.cloud && RC.cloud.on() ? 'your account for everyone who can open it' : 'this browser') + '. Export the home first if you might want it back.', 'Delete home').then(function (ok) {
        if (!ok) return;
        store.deleteHome(id).then(function () { U.toast(nm + ' deleted'); H.render(); });
      });
    }
  }

  H.exportHome = function (id) {
    store.exportHome(id).then(function (f) {
      U.download(U.slug(f.name) + '.designdesk-home.json', f.text, 'application/json');
      U.toast('Home file downloaded');
    }).catch(function () { U.toast('That home could not be exported', 'warn'); });
  };
  H.backup = function () {
    store.exportAll().then(function (text) {
      U.download('designdesk-backup-' + new Date().toISOString().slice(0, 10) + '.json', text, 'application/json');
      U.toast('Backup of every home downloaded');
    }).catch(function () { U.toast('The backup could not be made', 'warn'); });
  };
  H.importText = function (text) {
    var job;
    try { job = store.importFile(text); } catch (e) { U.toast('That file is not a Design Desk home or backup', 'warn'); return; }
    job.then(function (r) {
      var n = r.added.length;
      if (!n) { U.toast(r.skipped ? 'Every home in that backup is already here' : 'Nothing to import in that file', 'warn'); return; }
      var msg = n === 1 ? r.added[0].info.name + ' added' : n + ' homes added';
      if (r.skipped) msg += ', ' + r.skipped + ' already here';
      if (r.palettes) msg += ', plus ' + r.palettes + (r.palettes === 1 ? ' palette' : ' palettes');
      U.toast(msg);
      store.emit('palettes');
      if (n === 1) H.open(r.added[0].id, 'design'); else { RC.app.setView('homes'); }
    }).catch(function () { U.toast('That file could not be imported', 'warn'); });
  };

  H.init = function () {
    el('homeStatus').innerHTML = store.STATUSES.map(function (s) { return '<option>' + s + '</option>'; }).join('');
    el('homesNew').addEventListener('click', H.openNew);
    el('homesImport').addEventListener('click', function () { el('importFile').click(); });
    el('homesSearch').addEventListener('input', U.debounce(function (e) { query = e.target.value.trim(); paint(); }, 120));
    el('homesSort').addEventListener('change', function (e) { sortBy = e.target.value; paint(); });
    if (el('homesWho')) el('homesWho').addEventListener('change', function (e) { person = e.target.value; paint(); });
    el('homesStatus').addEventListener('click', function (e) { var b = e.target.closest('[data-hfilter]'); if (!b) return; filter = b.getAttribute('data-hfilter'); paint(); });
    el('homesGrid').addEventListener('click', function (e) {
      var a = e.target.closest('[data-hact]');
      if (a) { act(a.getAttribute('data-hact'), a.closest('[data-home]').getAttribute('data-home')); return; }
      var o = e.target.closest('[data-hopen]');
      if (o) H.open(o.getAttribute('data-hopen'), 'design');
    });
    el('homeStart').addEventListener('click', function (e) { var b = e.target.closest('[data-start]'); if (b && !b.disabled) setStart(b.getAttribute('data-start')); });
    el('dlgHome').addEventListener('close', function () { if (el('dlgHome').returnValue === 'ok') onSave(); });

    /* the same home in two tabs */
    var banner = el('tabBanner');
    store.onTab(function (m) {
      if (m.type === 'open' || m.type === 'here') {
        el('tabBannerText').textContent = 'This home is also open in another tab. Edit it in one tab at a time, or the last save wins.';
        el('tabBannerReload').hidden = true; banner.hidden = false;
      }
      if (m.type === 'saved') {
        el('tabBannerText').textContent = 'This home was just changed in another tab. Load the latest before you keep editing here.';
        el('tabBannerReload').hidden = false; banner.hidden = false;
      }
    });
    el('tabBannerReload').addEventListener('click', function () { store.reloadHome().then(function () { banner.hidden = true; U.toast('Latest version loaded'); }); });
    el('tabBannerClose').addEventListener('click', function () { banner.hidden = true; });
    store.subscribe(function (s, reason) { if (reason === 'home') banner.hidden = true; });
  };
})();
