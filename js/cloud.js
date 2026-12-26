/* Design Desk: the sign-in wall, and sync to your own server (api/ on the same site).
   Nothing in the app loads until you sign in (or choose the demo, which runs in memory only).
   Once signed in, the browser keeps a copy of the homes you may open, so the app still works offline;
   every save is queued and sent to your account when the server can be reached. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U;
  var API = 'api/index.php';
  var C = (RC.cloud = {});

  /* a sign-in link (#join=...) is read before the app routes, then removed from the address bar */
  var joinToken = null;
  (function () {
    var m = /^#join=([A-Za-z0-9_-]{30,100})/.exec(location.hash || '');
    if (!m) return;
    joinToken = m[1];
    try { history.replaceState(null, '', location.pathname + location.search + '#homes'); } catch (e) { location.hash = '#homes'; }
  })();

  var available = false, health = null, me = null;
  /* sync state kept in this browser: last server revision of each home, what still needs sending */
  var st = null;
  function fresh() { return { user: null, studio: null, cursor: 0, homes: {}, lib: 0, dirty: {}, libDirty: 0, n: 0 }; }
  function saveSt() { return RC.db.setMeta('cloud', st, true).catch(function () {}); }

  C.on = function () { return !!me; };
  /* clients only review: they never save homes, and see only the review page */
  var role = '';
  function setRole(r) { role = r || ''; document.body.classList.toggle('is-client', role === 'client'); }
  C.isClient = function () { return role === 'client'; };
  C.api = function (method, route, body, extra) { return call(method, route, body, extra); };
  C.isShared = function (id) { return !!(st && st.homes[id]); };
  /* unread client feedback and room decisions per home, from the last sync */
  C.feedback = function (id) { return st && st.fb && st.fb[id] || null; };
  C.markSeen = function (id) { if (st && st.fb && st.fb[id]) { st.fb[id].unread = 0; saveSt(); } paintDot(); refreshHomes(); };
  function paintDot() {
    var f = RC.store.project && C.feedback(RC.store.project.id), n = f ? f.unread || 0 : 0;
    U.$$('[data-view="review"] .nav-dot').forEach(function (d) { d.hidden = !n; });
  }
  C.paintDot = paintDot;
  C.user = function () { return me; };
  /* who a home belongs to: { name, mine, shared: [names] }. A home made here and not yet sent counts as yours. */
  C.who = function (id) {
    if (!me || !st) return null;
    var w = st.who && st.who[id], you = me.user;
    if (!w) return { name: you.name, mine: true, shared: [] };
    if (w.by === you.id) return { name: you.name, mine: true, shared: w.shared || [] };
    /* designers are not told who else is on the team: a home someone shared with them has no name */
    return { name: w.name || (you.role === 'owner' ? 'Removed designer' : 'Shared with you'), mine: false, shared: w.shared || [] };
  };

  /* ---------- talking to the server ---------- */
  function call(method, route, body, extra) {
    var opts = { method: method, credentials: 'same-origin', headers: { 'X-RC': '1' } };
    /* PUT and DELETE travel as POST: some hosts and firewalls reject the other methods */
    if (method === 'PUT' || method === 'DELETE') { opts.method = 'POST'; opts.headers['X-RC-Method'] = method; }
    if (body instanceof Blob) { opts.body = body; opts.headers['Content-Type'] = body.type || 'application/octet-stream'; }
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    return fetch(API + '?r=' + route + (extra || ''), opts).then(function (res) {
      var type = res.headers.get('Content-Type') || '';
      if (type.indexOf('application/json') < 0) {
        if (res.ok) return res.blob();
        var e0 = new Error('Server error'); e0.status = res.status; throw e0;
      }
      return res.json().then(function (data) {
        if (res.ok) return data;
        var e = new Error(data && data.message || 'Server error'); e.status = res.status; e.code = data && data.error; e.data = data; throw e;
      });
    }, function () { var e = new Error('offline'); e.offline = true; throw e; });
  }

  /* ---------- status in the top bar ---------- */
  var state = 'idle';
  function show(kind) {
    state = kind;
    var el = document.getElementById('saveState');
    if (!el || !me) return;
    var map = {
      idle: ['Saved to your account', ''],
      busy: ['Syncing...', 'busy'],
      offline: ['Offline, will sync', 'warn'],
      signedout: ['Signed out, sign in to sync', 'warn'],
      error: ['Sync problem, will retry', 'warn']
    }[kind] || ['Saved to your account', ''];
    el.querySelector('.txt').textContent = map[0];
    el.className = 'save-state' + (map[1] ? ' ' + map[1] : '');
    el.title = kind === 'offline' ? 'Your changes are safe in this browser and will be sent to your account when you are back online.' : 'Your homes are saved to your account and kept in this browser for offline use.';
  }

  /* ---------- what changed in this browser ---------- */
  function onWrite(kind, id) {
    if (!st || !st.user) return; /* signed out but this browser was signed in before: still note the change */
    if (kind === 'home') { st.n++; st.dirty[id] = st.n; }
    else if (kind === 'meta' && id === 'library') { st.n++; st.libDirty = st.n; }
    else return;
    saveSt();
    if (me) { show('busy'); soon(); }
  }
  var soonTimer = null;
  function soon(ms) { clearTimeout(soonTimer); soonTimer = setTimeout(function () { C.sync(); }, ms == null ? 1200 : ms); }

  /* ---------- photos ---------- */
  function homePhotoIds(h) { return RC.store.mediaIds(h || {}); }
  function libPhotoIds(lib) {
    var out = [];
    ((lib && lib.catalogs) || []).forEach(function (c) { (c.items || []).forEach(function (it) { [it.photo, it.model].forEach(function (r) { if (r && r.indexOf('idb:') === 0) out.push(r.slice(4)); }); }); });
    return out;
  }
  function uploadPhotos(ids) {
    if (!ids.length) return Promise.resolve();
    return call('POST', 'media/missing', { ids: ids }).then(function (r) {
      return r.missing.reduce(function (p, id) {
        return p.then(function () { return RC.db.getMedia(id); }).then(function (rec) {
          if (rec && rec.blob) return call('PUT', 'media', rec.blob, '&id=' + encodeURIComponent(id));
        });
      }, Promise.resolve());
    });
  }
  function downloadPhotos(ids) {
    return Promise.all(ids.map(function (id) {
      return RC.db.getMedia(id).then(function (rec) {
        if (rec) return;
        return call('GET', 'media', undefined, '&id=' + encodeURIComponent(id)).then(function (blob) { return RC.db.putMediaAs(id, blob); }).catch(function () { /* shows as a missing photo */ });
      });
    }));
  }

  /* ---------- pull: take what changed on the server ---------- */
  function sortRecent(list) { return list.sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); }); }
  function keepCopy(local) {
    /* both sides changed the same home: keep yours as a copy, so nothing is lost */
    var copy = JSON.parse(JSON.stringify(local));
    copy.id = null; copy.created = null;
    copy.info = Object.assign({}, copy.info, { name: (copy.info && copy.info.name || 'Home') + ' (conflict copy)' });
    var h = RC.store.hydrateHome(copy);
    return RC.db.putHome(h).then(function () { U.toast('"' + local.info.name + '" was changed on another device. Your version was kept as a copy.', 'warn'); });
  }
  var openChanged = false;
  function takeHome(h) {
    var id = h.id, open = RC.store.project && RC.store.project.id === id;
    if (h.deleted) {
      delete st.homes[id]; delete st.dirty[id];
      if (open) { openChanged = 'deleted'; return RC.store.deleteHome(id).then(function () { delete st.dirty[id]; }); }
      return RC.db.deleteHome(id, true);
    }
    var home = RC.store.hydrateHome(h.data);
    return downloadPhotos(homePhotoIds(home)).then(function () { return RC.db.putHome(home, true); }).then(function () {
      st.homes[id] = h.rev;
      if (open) openChanged = 'changed';
    });
  }
  function pull() {
    return call('GET', 'sync', undefined, '&since=' + (st.cursor || 0)).then(function (r) {
      var jobs = Promise.resolve();
      r.homes.forEach(function (h) {
        jobs = jobs.then(function () {
          if ((st.homes[h.id] || 0) >= h.rev) return; /* our own save coming back */
          if (st.dirty[h.id]) {
            if (h.deleted) { st.homes[h.id] = h.rev; st.restore = st.restore || {}; st.restore[h.id] = 1; return; } /* edited here: bring it back */
            return RC.db.getHome(h.id).then(function (local) { return local ? keepCopy(local) : null; }).then(function () { delete st.dirty[h.id]; return takeHome(h); });
          }
          return takeHome(h);
        });
      });
      if (r.who) st.who = r.who;
      if (r.feedback) {
        var open = RC.store.project && RC.store.project.id, before = open && st.fb && st.fb[open] ? st.fb[open].unread : 0;
        st.fb = r.feedback; paintDot();
        if (open && st.fb[open] && st.fb[open].unread && st.fb[open].unread !== before && RC.portal) RC.portal.refresh();
      }
      return jobs.then(function () { return dropUnshared(r.ids); }).then(function () {
        if (!r.library || r.library.rev <= st.lib) return;
        if (st.libDirty) return mergeLibrary(r.library);
        return downloadPhotos(libPhotoIds(r.library.data)).then(function () {
          st.lib = r.library.rev;
          RC.store.useLibrary(r.library.data);
          RC.db.setMeta('library', RC.store.library, true);
          RC.store.emit('catalog'); RC.store.emit('palettes');
        });
      }).then(function () { st.cursor = Math.max(st.cursor || 0, r.cursor); return saveSt(); }).then(afterPull);
    });
  }
  /* library changed in two places: combine palettes and catalogs by id, keep both */
  function mergeLibrary(server) {
    var mine = RC.store.library, theirs = server.data || {};
    var pals = (theirs.palettes || []).slice();
    (mine.palettes || []).forEach(function (p) { if (!pals.some(function (x) { return x.id === p.id; })) pals.push(p); });
    var cats = JSON.parse(JSON.stringify(theirs.catalogs || []));
    (mine.catalogs || []).forEach(function (c) {
      var t = cats.filter(function (x) { return x.id === c.id; })[0];
      if (!t) { cats.push(c); return; }
      c.items.forEach(function (it) { var i = t.items.findIndex(function (x) { return x.id === it.id; }); if (i < 0) t.items.push(it); else t.items[i] = it; });
      t.name = c.name; t.brand = c.brand; t.markup = c.markup; t.on = c.on; t.mapping = c.mapping || t.mapping;
    });
    return downloadPhotos(libPhotoIds(theirs)).then(function () {
      st.lib = server.rev;
      RC.store.useLibrary({ palettes: pals, catalogs: cats, demoOn: mine.demoOn });
      st.n++; st.libDirty = st.n;
      RC.store.emit('catalog'); RC.store.emit('palettes');
      return RC.db.setMeta('library', RC.store.library, true);
    });
  }
  /* a home this browser got from the server that you can no longer open (unshared, or removed by an owner) */
  function dropUnshared(ids) {
    if (!Array.isArray(ids)) return;
    var keep = {}; ids.forEach(function (id) { keep[id] = 1; });
    var gone = Object.keys(st.homes).filter(function (id) { return !keep[id]; });
    return gone.reduce(function (p, id) {
      return p.then(function () { return loseHome(id); });
    }, Promise.resolve());
  }
  function loseHome(id) {
    delete st.homes[id]; delete st.dirty[id]; if (st.restore) delete st.restore[id];
    if (RC.store.project && RC.store.project.id === id) { openChanged = 'deleted'; return RC.store.deleteHome(id).then(function () { delete st.dirty[id]; }); }
    return RC.db.deleteHome(id, true);
  }
  function afterPull() {
    var what = openChanged; openChanged = false;
    if (what === 'deleted' && RC.app && RC.app.setView) { RC.app.setView('homes'); }
    if (what === 'changed') return RC.store.reloadHome().then(function () { U.toast('Updated with changes from another device'); refreshHomes(); });
    refreshHomes();
  }
  function refreshHomes() { if (RC.app && RC.app.view && RC.app.view() === 'homes') RC.homes.render(); }

  /* ---------- push: send what changed here ---------- */
  function pushHome(id) {
    var mark = st.dirty[id];
    return RC.db.getHome(id).then(function (home) {
      if (!home) {
        if (!st.homes[id]) { if (st.dirty[id] === mark) delete st.dirty[id]; return; }
        return call('DELETE', 'home', undefined, '&id=' + encodeURIComponent(id)).then(function () { delete st.homes[id]; if (st.dirty[id] === mark) delete st.dirty[id]; });
      }
      var restore = st.restore && st.restore[id];
      return uploadPhotos(homePhotoIds(home)).then(function () {
        return call('PUT', 'home', { base: st.homes[id] || 0, data: home, restore: !!restore }, '&id=' + encodeURIComponent(id));
      }).then(function (r) {
        st.homes[id] = r.rev; if (st.restore) delete st.restore[id];
        if (st.dirty[id] === mark) delete st.dirty[id];
      }, function (err) {
        if (err.status === 404 && err.code === 'not_found' && st.homes[id]) { U.toast('A home was no longer shared with you, so it was removed from this browser.', 'warn'); return loseHome(id); }
        if (err.status !== 409) throw err;
        var d = err.data || {};
        if (d.deleted) { st.homes[id] = d.rev; st.restore = st.restore || {}; st.restore[id] = 1; return; }
        /* someone saved this home first: keep ours as a copy and take theirs */
        return keepCopy(home).then(function () { delete st.dirty[id]; return takeHome({ id: id, rev: d.rev, data: d.data }); });
      });
    });
  }
  function pushLibrary() {
    var mark = st.libDirty, lib = RC.store.library;
    return uploadPhotos(libPhotoIds(lib)).then(function () {
      return call('PUT', 'library', { base: st.lib || 0, data: lib });
    }).then(function (r) {
      st.lib = r.rev; if (st.libDirty === mark) st.libDirty = 0;
    }, function (err) {
      if (err.status !== 409) throw err;
      return mergeLibrary({ rev: err.data.rev, data: err.data.data });
    });
  }
  function push() {
    if (C.isClient()) { st.dirty = {}; st.libDirty = 0; return Promise.resolve(); }
    var ids = Object.keys(st.dirty);
    var p = ids.reduce(function (acc, id) { return acc.then(function () { return pushHome(id); }).then(saveSt); }, Promise.resolve());
    return p.then(function () { if (st.libDirty) return pushLibrary().then(saveSt); }).then(function () {
      if (Object.keys(st.dirty).length || st.libDirty) return push(); /* more came in while sending, or a conflict was resolved */
    });
  }

  /* ---------- the sync loop ---------- */
  var running = null, again = false, failures = 0, retryTimer = null;
  C.sync = function () {
    if (!me || !st) return Promise.resolve();
    if (running) { again = true; return running; }
    show('busy');
    running = RC.store.flush().then(pull).then(push).then(function () {
      failures = 0; show('idle');
      refreshHomes();
    }, function (err) {
      if (err.status === 401) { signedOut(); return; }
      failures++;
      show(err.offline ? 'offline' : 'error');
      clearTimeout(retryTimer);
      retryTimer = setTimeout(C.sync, Math.min(120000, 5000 * Math.pow(2, failures - 1)));
      if (!err.offline && window.console) console.warn('Design Desk sync:', err.message);
    }).then(function () {
      running = null;
      if (again) { again = false; return C.sync(); }
    });
    return running;
  };

  /* ---------- signing in and out ---------- */
  function signedIn(data) {
    me = data;
    setRole(me.user.role);
    document.body.classList.add('is-signed-in');
    document.body.classList.toggle('is-owner', me.user.role === 'owner');
    paintAccount();
  }
  function signedOut() {
    var was = me; me = null;
    document.body.classList.remove('is-signed-in', 'is-owner');
    paintAccount();
    if (was) {
      var s = document.getElementById('saveState');
      if (s) { s.querySelector('.txt').textContent = 'Signed out'; s.className = 'save-state warn'; }
      reauth('Your session ended. Sign in again to keep working. Changes you made are kept in this browser until then.');
    }
  }
  /* first sign-in in this browser: the homes already here join your account */
  function adopt(data) {
    return RC.db.getMeta('cloud').then(function (old) {
      var sameAccount = old && old.user && old.user.id === data.user.id && old.studio && old.studio.id === data.studio.id;
      if (old && old.user && !sameAccount) {
        /* a different designer used this browser before: start clean */
        return RC.db.wipe().then(function () { return 'reload'; });
      }
      if (sameAccount) { st = old; return null; }
      st = fresh(); st.user = data.user; st.studio = data.studio;
      return Promise.all([RC.db.allHomes(), RC.db.getMeta('autoSample'), call('GET', 'sync', undefined, '&since=0')]).then(function (res) {
        var homes = res[0], auto = res[1], server = res[2];
        var serverHas = server.homes.some(function (h) { return !h.deleted; });
        homes.forEach(function (h) {
          if (h.id === auto && serverHas) { st.dropSample = h.id; return; }
          st.n++; st.dirty[h.id] = st.n;
        });
        st.n++; st.libDirty = st.n;
        return saveSt();
      });
    });
  }
  function begin(data) {
    return adopt(data).then(function (r) {
      if (r === 'reload') { location.reload(); return; }
      signedIn(data);
      return C.sync().then(function () {
        if (C.isClient()) return clientHomes();
        if (!st.dropSample) return;
        var id = st.dropSample; delete st.dropSample; saveSt();
        return RC.store.allHomes().then(function (list) {
          if (list.length < 2) return;
          if (RC.store.project && RC.store.project.id === id) {
            var next = sortRecent(list.filter(function (h) { return h.id !== id; }))[0];
            return RC.store.openHome(next.id).then(function () { return RC.db.deleteHome(id, true); }).then(function () { RC.app.setView(RC.app.view()); refreshHomes(); });
          }
          return RC.db.deleteHome(id, true).then(refreshHomes);
        });
      });
    });
  }

  /* a client keeps only the homes shared with them (a fresh browser starts with a sample home), and lands on the review page */
  function clientHomes() {
    return RC.store.allHomes().then(function (list) {
      var shared = list.filter(function (h) { return st.homes[h.id]; });
      var open = RC.store.project && st.homes[RC.store.project.id];
      var next = open ? null : shared[0];
      /* with nothing shared yet, the open sample stays (hidden from the Homes list) so the app has a home to hold */
      var gone = list.filter(function (h) { return !st.homes[h.id] && (next || open || h.id !== (RC.store.project && RC.store.project.id)); });
      var go = next ? RC.store.openHome(next.id) : Promise.resolve();
      return go.then(function () {
        return gone.reduce(function (p, h) { return p.then(function () { return RC.db.deleteHome(h.id, true); }); }, Promise.resolve());
      }).then(function () {
        if (shared.length === 1 || (open && RC.app.view() !== 'homes')) RC.app.setView('review');
        else RC.app.setView('homes');
      });
    });
  }

  C.signOut = function () {
    return U.confirm('Sign out?', 'Your homes stay in your account. This browser forgets its copy, so the next person here starts fresh.', 'Sign out').then(function (ok) {
      if (!ok) return;
      return C.sync().catch(function () {}).then(function () {
        if (st && (Object.keys(st.dirty).length || st.libDirty)) {
          return U.confirm('Some changes have not reached your account', 'You look to be offline. Signing out now loses the changes that have not synced yet. Sign out anyway?', 'Sign out anyway');
        }
        return true;
      }).then(function (go) {
        if (!go) return;
        return call('POST', 'logout', {}).catch(function () {}).then(function () { return RC.db.wipe(); }).then(function () {
          try { history.replaceState(null, '', location.pathname + '#homes'); } catch (e) { /* ignore */ }
          location.reload();
        });
      });
    });
  };

  /* ---------- the sign-in wall ---------- */
  function el(id) { return document.getElementById(id); }
  var authMode = 'signin', gateResolve = null, again401 = '';
  function gateView(view) {
    el('gate').hidden = false; document.body.classList.add('gated');
    el('gateWait').hidden = view !== 'wait';
    el('authForm').hidden = view !== 'form';
    el('gateMsg').hidden = view !== 'msg';
    /* the demo is offered only before the app has opened */
    el('gateDemoRow').hidden = !gateResolve || view === 'wait';
  }
  function passGate(result) {
    el('gate').hidden = true; document.body.classList.remove('gated');
    var r = gateResolve; gateResolve = null;
    if (r) r(result);
  }
  function gateMessage(title, text, offline) {
    el('gateMsgTitle').textContent = title; el('gateMsgText').textContent = text;
    el('gateOffline').hidden = !offline; el('gateRetry').hidden = location.protocol === 'file:';
    gateView('msg');
  }
  function setAuthMode(mode, info) {
    authMode = mode; info = info || {};
    var titles = { signin: 'Sign in', setup: 'Create the owner account', invite: 'Join ' + (info.studio || 'the studio'), reset: 'Set a new password', forgot: 'Reset your password' };
    var notes = {
      signin: again401 || 'Sign in to open your homes, catalogs, and client work.',
      setup: 'This is the first account on this server. It becomes the studio owner, who can invite designers.',
      invite: 'You were invited to Design Desk. Choose a password to finish setting up your account.',
      reset: 'Choose a new password for your account.',
      forgot: 'Enter the email you sign in with. We will send you a link to choose a new password.'
    };
    el('authTitle').textContent = titles[mode];
    el('authNote').textContent = notes[mode];
    el('authErr').hidden = true;
    var show = { name: mode === 'setup' || mode === 'invite', studio: mode === 'setup', email: mode === 'signin' || mode === 'setup' || mode === 'forgot', code: mode === 'setup', fixed: mode === 'invite' || mode === 'reset' };
    el('authNameRow').hidden = !show.name; el('authStudioRow').hidden = !show.studio; el('authEmailRow').hidden = !show.email; el('authCodeRow').hidden = !show.code;
    el('authPassRow').hidden = mode === 'forgot';
    el('authFixed').hidden = !show.fixed; el('authFixed').textContent = info.email ? 'Account: ' + info.email : '';
    el('authName').value = info.name || ''; el('authPass').value = '';
    el('authPass').setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
    el('authPassHint').hidden = mode === 'signin' || mode === 'forgot';
    el('authSubmit').textContent = { signin: 'Sign in', setup: 'Create account', invite: 'Join', reset: 'Save password', forgot: 'Email me a link' }[mode];
    el('authSwitch').hidden = mode !== 'forgot' && (!(health && health.needs_setup) || mode === 'invite' || mode === 'reset');
    el('authSwitch').textContent = mode === 'forgot' ? 'Back to sign in' : mode === 'setup' ? 'I already have an account' : 'First time here? Create the owner account';
    el('authForgot').hidden = mode !== 'signin';
    if (mode !== 'invite' && mode !== 'reset') delete el('authForm').dataset.token;
    gateView('form');
    setTimeout(function () { var f = mode === 'setup' || mode === 'invite' ? el('authName') : mode === 'reset' ? el('authPass') : el('authEmail'); if (f && !f.closest('[hidden]')) f.focus(); }, 30);
  }
  /* the app is already open and the session ended: cover it until you sign in again */
  function reauth(note) {
    again401 = note || '';
    setAuthMode('signin');
    if (st && st.user && st.user.email) el('authEmail').value = st.user.email;
  }
  C.openSignIn = function () {
    if (!available) { U.toast('Sign-in needs the Design Desk server. Open the app from its web address.', 'warn'); return; }
    reauth('');
  };
  function openJoin(tok) {
    return call('GET', 'join', undefined, '&t=' + encodeURIComponent(tok)).then(function (info) {
      setAuthMode(info.kind === 'reset' ? 'reset' : 'invite', info);
      if (info.kind === 'client') {
        el('authTitle').textContent = info.home ? 'Review ' + info.home : 'Review your design';
        el('authNote').textContent = (info.studio || 'Your designer') + ' shared ' + (info.home ? 'the design for ' + info.home : 'a design') + ' with you. Choose a password so you can come back to it any time.';
        el('authSubmit').textContent = 'Open my design';
      }
      el('authForm').dataset.token = tok;
    }, function (err) {
      setAuthMode(health && health.needs_setup ? 'setup' : 'signin');
      el('authErr').textContent = err.message || 'This link could not be used.'; el('authErr').hidden = false;
    });
  }
  /* first thing on every page load: who is this? The app opens only once this resolves. */
  C.gate = function () {
    return new Promise(function (resolve) { gateResolve = resolve; check(); });
  };
  function check() {
    gateView('wait');
    if (location.protocol === 'file:') { gateMessage('Design Desk needs its server', 'Open Design Desk from its web address to sign in. You can still explore the demo here.', false); return; }
    call('GET', 'health').then(function (h) {
      if (!h || h.ok !== true) throw new Error('no server');
      health = h; available = true;
      return call('GET', 'me').then(function (data) {
        if (data.user && joinToken) { joinToken = null; U.toast('You are already signed in. Sign out first to use that link.', 'warn'); }
        if (data.user) { passGate({ mode: 'user', data: data }); return; }
        if (joinToken) { var t = joinToken; joinToken = null; return openJoin(t); }
        setAuthMode(health.needs_setup ? 'setup' : 'signin');
      });
    }).catch(function (err) {
      /* the server is out of reach. A browser that was signed in before may keep working on its own copy. */
      return RC.db.open().then(function () { return RC.db.getMeta('cloud'); }).catch(function () { return null; }).then(function (old) {
        var can = !!(old && old.user);
        gateMessage('Can’t reach Design Desk', (err && err.offline ? 'You look to be offline.' : 'The server did not answer.') +
          (can ? ' You can keep working on the copy in this browser; it syncs when you are back online.' : ' Check your connection and try again.'), can);
      });
    });
  }
  function submitAuth(e) {
    e.preventDefault();
    var b = { password: el('authPass').value }, route;
    if (authMode === 'forgot') { forgot(); return; }
    if (authMode === 'signin') { route = 'login'; b.email = el('authEmail').value.trim(); }
    else if (authMode === 'setup') { route = 'setup'; b.email = el('authEmail').value.trim(); b.name = el('authName').value.trim(); b.studio = el('authStudio').value.trim(); b.code = el('authCode').value.trim(); }
    else { route = 'join'; b.t = el('authForm').dataset.token; b.name = el('authName').value.trim(); }
    el('authSubmit').disabled = true; el('authErr').hidden = true;
    call('POST', route, b).then(function (data) {
      delete el('authForm').dataset.token; el('authPass').value = ''; again401 = '';
      if (health) health.needs_setup = false;
      if (gateResolve) { passGate({ mode: 'user', data: data }); return; }
      passGate(null);
      U.toast('Signed in as ' + data.user.name);
      return begin(data);
    }, function (err) {
      el('authErr').textContent = err.offline ? 'Could not reach the server. Check your connection.' : err.message || 'That did not work';
      el('authErr').hidden = false;
    }).then(function () { el('authSubmit').disabled = false; });
  }
  function forgot() {
    var email = el('authEmail').value.trim();
    el('authSubmit').disabled = true; el('authErr').hidden = true;
    call('POST', 'forgot', { email: email }).then(function () {
      setAuthMode('signin');
      el('authEmail').value = email;
      el('authNote').textContent = 'If ' + email + ' has a Design Desk account, a link to choose a new password is on its way. Check your inbox and spam folder. The link works once, for 7 days.';
    }, function (err) {
      el('authErr').textContent = err.offline ? 'Could not reach the server. Check your connection.' : err.message || 'That did not work';
      el('authErr').hidden = false;
    }).then(function () { el('authSubmit').disabled = false; });
  }
  /* back online after working offline: pick the session back up, or ask to sign in */
  function resume() {
    if (me || !st || !available) return;
    call('GET', 'me').then(function (data) {
      if (data.user) return begin(data);
      reauth('Sign in again to sync the changes you made offline.');
    }, function () { /* still out of reach */ });
  }

  /* ---------- sharing a home with designers (owners) ---------- */
  var shareId = null;
  function renderShare() {
    el('shareList').innerHTML = '<p class="muted">Loading...</p>';
    call('GET', 'home/access', undefined, '&id=' + encodeURIComponent(shareId)).then(function (r) {
      if (!r.saved) { el('shareList').innerHTML = '<p class="warn-text">This home has not reached your account yet. Try again in a moment.</p>'; return; }
      var designers = r.people.filter(function (p) { return p.role === 'designer'; });
      var creator = r.people.filter(function (p) { return p.id === r.created_by; })[0];
      var rows = designers.filter(function (p) { return p.id !== r.created_by; }).map(function (p) {
        return '<li><label class="share-row"><input type="checkbox" data-share="' + p.id + '"' + (p.access ? ' checked' : '') + '><span><strong>' + U.esc(p.name) + '</strong><small>' + U.esc(p.email) + '</small></span></label></li>';
      });
      var head = creator ? '<li class="share-row is-fixed"><span><strong>' + U.esc(creator.name) + '</strong><small>Created this home' + (creator.role === 'owner' ? ', owner' : '') + '</small></span></li>' : '';
      el('shareList').innerHTML = '<ul class="share-list">' + head + (rows.join('') || '<li class="muted">No other designers on your team yet. Invite one from Team and invites.</li>') + '</ul>';
    }, function (err) { el('shareList').innerHTML = '<p class="warn-text">' + U.esc(err.message) + '</p>'; });
  }
  C.openShare = function (id, name) {
    shareId = id; el('shareHome').textContent = name || 'this home';
    el('dlgShare').showModal(); renderShare();
  };
  function shareToggle(e) {
    var b = e.target.closest('[data-share]'); if (!b) return;
    b.disabled = true;
    call('POST', 'home/access', { id: shareId, user_id: Number(b.getAttribute('data-share')), access: b.checked }).then(function () {
      U.toast(b.checked ? 'Shared' : 'No longer shared');
      C.sync();
    }, function (err) { b.checked = !b.checked; U.toast(err.message, 'warn'); }).then(function () { b.disabled = false; });
  }

  /* ---------- account menu ---------- */
  function initials(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join(''); }
  function paintAccount() {
    var btn = el('btnAccount');
    if (!btn) return;
    btn.hidden = !available;
    if (me) {
      el('accountLabel').textContent = initials(me.user.name);
      btn.classList.add('is-in'); btn.title = me.user.name + ', ' + me.studio.name;
      el('acctName').textContent = me.user.name; el('acctEmail').textContent = me.user.email; el('acctStudio').textContent = me.studio.name + (me.user.role === 'owner' ? ', owner' : me.user.role === 'client' ? ', client' : ', designer');
    } else {
      el('accountLabel').textContent = 'Sign in';
      btn.classList.remove('is-in'); btn.title = 'Sign in to sync your homes';
    }
  }
  function toggleMenu(open) {
    var m = el('accountMenu');
    if (open == null) open = m.hidden;
    m.hidden = !open; el('btnAccount').setAttribute('aria-expanded', String(open));
  }

  /* ---------- team: invites and sign-in links ---------- */
  function fmtDate(t) { return t ? new Date(t * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'never'; }
  function showLink(link, what) {
    el('teamLinkWhat').textContent = what;
    el('teamLink').value = link; el('teamLinkBox').hidden = false;
    el('teamLink').focus(); el('teamLink').select();
  }
  function renderTeam() {
    el('teamList').innerHTML = '<p class="muted">Loading...</p>';
    return call('GET', 'team').then(function (t) {
      var rows = t.users.map(function (u) {
        var self = u.id === me.user.id;
        return '<li class="team-row' + (u.active ? '' : ' is-off') + '"><div><strong>' + U.esc(u.name) + (self ? ' (you)' : '') + '</strong><small>' + U.esc(u.email) + ' · ' + (u.role === 'owner' ? 'Owner' : 'Designer') + (u.active ? ' · last sign-in ' + fmtDate(u.last_login) : ' · removed') + '</small></div>' +
          '<div class="team-acts">' + (u.active ? '<button class="btn btn-sm btn-ghost" type="button" data-tact="role" data-role="' + (u.role === 'owner' ? 'designer' : 'owner') + '" data-id="' + u.id + '">' + (u.role === 'owner' ? (self ? 'Step down to designer' : 'Make designer') : 'Make owner') + '</button>' : '') +
          (self ? '' : '<button class="btn btn-sm" type="button" data-tact="reset" data-id="' + u.id + '" title="' + (u.active ? 'Email them a fresh link to set a password and sign in' : 'Restore access and send a sign-in link') + '">' + (u.active ? 'Send sign-in link' : 'Restore') + '</button>' + (u.active ? '<button class="btn btn-sm btn-ghost danger" type="button" data-tact="remove" data-id="' + u.id + '">Remove</button>' : '')) + '</div></li>';
      });
      t.invites.forEach(function (i) {
        rows.push('<li class="team-row is-pending"><div><strong>' + U.esc(i.name || i.email) + '</strong><small>' + U.esc(i.email) + ' · invited, link expires ' + fmtDate(i.expires) + '</small></div><div class="team-acts"><button class="btn btn-sm" type="button" data-tact="resend" data-email="' + U.esc(i.email) + '" data-name="' + U.esc(i.name || '') + '">Resend invite</button><button class="btn btn-sm btn-ghost" type="button" data-tact="revoke" data-id="' + U.esc(i.id) + '">Cancel invite</button></div></li>');
      });
      el('teamList').innerHTML = '<ul class="team-list">' + rows.join('') + '</ul>';
    }, function (err) { el('teamList').innerHTML = '<p class="warn-text">' + U.esc(err.message) + '</p>'; });
  }
  C.openTeam = function () {
    el('teamLinkBox').hidden = true; el('teamEmail').value = ''; el('teamName').value = '';
    el('dlgTeam').showModal();
    renderTeam();
  };
  function teamAct(e) {
    var b = e.target.closest('[data-tact]'); if (!b) return;
    var a = b.getAttribute('data-tact'), id = b.getAttribute('data-id');
    if (a === 'reset') call('POST', 'team/reset-link', { user_id: Number(id) }).then(function (r) { showLink(r.link, r.emailed ? 'Sign-in link emailed. You can also copy it below. It lets this person set a new password and works once, for 7 days.' : 'Sign-in link. It lets this person set a new password and works once, for 7 days.'); renderTeam(); }, function (err) { U.toast(err.message, 'warn'); });
    if (a === 'remove') U.confirm('Remove this designer?', 'They are signed out everywhere and can no longer open your homes. Their work stays in your account.', 'Remove').then(function (ok) { if (ok) call('POST', 'team/remove', { user_id: Number(id) }).then(renderTeam, function (err) { U.toast(err.message, 'warn'); }); });
    if (a === 'role') {
      var role = b.getAttribute('data-role'), self = Number(id) === me.user.id;
      var ask = role === 'owner' ? U.confirm('Make this person an owner?', 'Owners can invite and remove designers, create sign-in links, and change roles, including yours.', 'Make owner')
        : U.confirm(self ? 'Step down to designer?' : 'Make this owner a designer?', self ? 'You keep working on every home, but you can no longer manage the team.' : 'They keep working on every home, but can no longer manage the team.', self ? 'Step down' : 'Make designer');
      ask.then(function (ok) {
        if (!ok) return;
        call('POST', 'team/role', { user_id: Number(id), role: role }).then(function (r) {
          if (!r.self) { renderTeam(); U.toast(role === 'owner' ? 'They are now an owner' : 'They are now a designer'); return; }
          me.user.role = role; signedIn(me);
          el('dlgTeam').close(); U.toast('You are now a designer on this studio');
        }, function (err) { U.toast(err.message, 'warn'); });
      });
    }
    if (a === 'resend') {
      /* a new link replaces the old one, so the earlier email stops working */
      var em = b.getAttribute('data-email'); b.disabled = true;
      call('POST', 'invite', { email: em, name: b.getAttribute('data-name') || '' }).then(function (r) {
        showLink(r.link, r.emailed ? 'Invite emailed again to ' + em + '. The earlier link no longer works. This one works once, for 7 days.' : 'New invite link for ' + em + '. The email did not go out, so copy this and send it yourself. It works once, for 7 days.');
        U.toast(r.emailed ? 'Invite sent again' : 'New invite link ready');
        renderTeam();
      }, function (err) { b.disabled = false; U.toast(err.message, 'warn'); });
    }
    if (a === 'revoke') call('POST', 'invite/revoke', { id: id }).then(renderTeam, function (err) { U.toast(err.message, 'warn'); });
  }
  function invite(e) {
    e.preventDefault();
    call('POST', 'invite', { email: el('teamEmail').value.trim(), name: el('teamName').value.trim() }).then(function (r) {
      var who = el('teamEmail').value.trim();
      showLink(r.link, r.emailed ? 'Invite emailed to ' + who + '. You can also copy the link below. It works once, for 7 days.' : 'Invite link for ' + who + '. The email did not go out, so copy this and send it yourself. It works once, for 7 days.');
      el('teamEmail').value = ''; el('teamName').value = '';
      renderTeam();
    }, function (err) { U.toast(err.message, 'warn'); });
  }

  function changePassword(e) {
    e.preventDefault();
    call('POST', 'password', { current: el('pwCurrent').value, password: el('pwNew').value }).then(function () {
      el('dlgPassword').close(); U.toast('Password changed. Other devices were signed out.');
    }, function (err) { el('pwErr').textContent = err.message; el('pwErr').hidden = false; });
  }

  /* ---------- storage line on the Homes screen ---------- */
  C.storageNote = function (count) {
    if (!me) return null;
    var pending = st ? Object.keys(st.dirty).length : 0;
    return count + (count === 1 ? ' home' : ' homes') + ' in ' + me.studio.name + '. ' +
      (state === 'offline' ? 'You are offline; ' + pending + ' change' + (pending === 1 ? '' : 's') + ' will sync when you reconnect.' : 'Saved to your account and kept in this browser for offline use.');
  };

  /* ---------- start: runs once the wall has let you in ---------- */
  var mode = 'user';
  C.demo = function () { return mode === 'demo'; };
  C.bindGate = function () {
    el('authForm').addEventListener('submit', submitAuth);
    el('authSwitch').addEventListener('click', function () { setAuthMode(authMode === 'setup' || authMode === 'forgot' ? 'signin' : 'setup'); });
    el('authForgot').addEventListener('click', function () {
      if (health && health.mail) { var em = el('authEmail').value; setAuthMode('forgot'); el('authEmail').value = em; return; }
      U.toast('Ask your studio owner for a sign-in link.');
    });
    el('gateRetry').addEventListener('click', check);
    el('gateOffline').addEventListener('click', function () { passGate({ mode: 'offline' }); });
    el('gateDemo').addEventListener('click', function () { RC.db.demo = true; passGate({ mode: 'demo' }); });
  };
  C.init = function (g) {
    g = g || { mode: 'demo' };
    mode = g.mode;
    if (g.mode === 'user' && g.data && g.data.user) setRole(g.data.user.role);
    RC.db.onWrite(onWrite);
    el('btnAccount').addEventListener('click', function (e) {
      e.stopPropagation();
      if (mode === 'demo') { try { history.replaceState(null, '', location.pathname + '#homes'); } catch (x) { /* ignore */ } location.reload(); return; }
      if (!me) { C.openSignIn(); return; }
      toggleMenu();
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('#accountMenu')) toggleMenu(false); });
    el('accountMenu').addEventListener('click', function (e) {
      var b = e.target.closest('[data-acct]'); if (!b) return;
      toggleMenu(false);
      var a = b.getAttribute('data-acct');
      if (a === 'sync') C.sync().then(function () { if (state === 'idle') U.toast('Everything is synced'); });
      if (a === 'team') C.openTeam();
      if (a === 'password') { el('pwCurrent').value = ''; el('pwNew').value = ''; el('pwErr').hidden = true; el('dlgPassword').showModal(); }
      if (a === 'signout') C.signOut();
    });
    el('teamForm').addEventListener('submit', invite);
    el('teamList').addEventListener('click', teamAct);
    el('shareList').addEventListener('change', shareToggle);
    el('teamCopy').addEventListener('click', function () {
      var v = el('teamLink').value;
      (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { U.toast('Link copied'); }, function () { el('teamLink').select(); document.execCommand('copy'); U.toast('Link copied'); });
    });
    el('pwForm').addEventListener('submit', changePassword);
    window.addEventListener('online', function () { if (me) C.sync(); else resume(); });
    document.addEventListener('visibilitychange', function () { if (me && document.visibilityState === 'visible') soon(300); });
    setInterval(function () { if (me && document.visibilityState === 'visible') C.sync(); }, 45000);

    if (mode === 'demo') {
      document.body.classList.add('is-demo');
      el('btnAccount').hidden = false; el('accountLabel').textContent = 'Sign in'; el('btnAccount').title = 'Leave the demo and sign in';
      RC.store.setSaveState('Demo', 'warn');
      return Promise.resolve();
    }
    if (mode === 'offline') {
      return RC.db.getMeta('cloud').then(function (old) {
        st = old; available = true; paintAccount();
        if (old && old.user) setRole(old.user.role);
        var s = el('saveState'); if (s) { s.querySelector('.txt').textContent = 'Offline, will sync'; s.className = 'save-state warn'; }
      });
    }
    return begin(g.data).catch(function (err) {
      if (err && err.status === 401) { reauth('Your session ended. Sign in again to keep working.'); return; }
      show(err && err.offline ? 'offline' : 'error');
    });
  };
})();
