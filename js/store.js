/* Design Desk: state, homes, saving (through RC.db), undo and redo */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U;
  var HISTORY_MAX = 60;

  function defaults() {
    return {
      version: 2,
      id: U.uid('rm'),
      room: { name: 'Living room', preset: 'living', width: 192, length: 168, height: 108, style: 'japandi' },
      colors: { wall: '#EDE6DA', floor: 'oak', floorTone: '#CFAE86' },
      items: [],
      walls: [],
      mood: [],
      budget: {
        target: 8000, tax: 8.25, incPaint: true, incFloor: false, paintPrice: 52, floorPrice: null,
        prices: {}, extras: [{ id: U.uid('x'), label: 'Delivery and assembly', amount: 250 }]
      },
      ui: { grid: true, snap: true, labels: false, tool: 'furnish', bannerDismissed: false, moodFilter: 'All', sample: false }
    };
  }

  function sample() {
    var s = defaults();
    s.room.name = 'Living room';
    s.items = RC.assets.sampleItems();
    s.walls = RC.assets.sampleWalls();
    s.mood = RC.assets.sampleMood();
    s.budget.target = 9500;
    s.ui.sample = true;
    return s;
  }

  /* Merge saved data over defaults so older saves gain new fields */
  function hydrate(raw) {
    var d = defaults();
    if (!raw || typeof raw !== 'object') return d;
    ['room', 'colors', 'budget', 'ui'].forEach(function (k) { if (raw[k]) d[k] = Object.assign(d[k], raw[k]); });
    if (raw.id) d.id = raw.id;
    if (Array.isArray(raw.items)) d.items = raw.items.filter(function (it) { var c = RC.catalog.byType[it.type]; return c && !c.wall; });
    if (Array.isArray(raw.walls)) d.walls = raw.walls.filter(function (it) { var c = RC.catalog.byType[it.type]; return c && c.wall && /^[NESW]$/.test(it.wall); });
    if (Array.isArray(raw.mood)) d.mood = raw.mood;
    if (!d.budget.prices) d.budget.prices = {};
    if (!Array.isArray(d.budget.extras)) d.budget.extras = [];
    return d;
  }

  var listeners = [];
  var undoStack = [], redoStack = [];
  /* store.state is the room being edited; store.project is the open home (its rooms, design book, and client details);
     store.library holds what every home shares, like your color palettes */
  var store = { state: null, project: null, library: { palettes: [], catalogs: [], demoOn: true }, firstRun: false };
  var STATUSES = ['Concept', 'In progress', 'Presented', 'Approved', 'Archived'];
  store.STATUSES = STATUSES;

  function bookDefaults() { return { title: 'Home Design Book', designer: 'Design Desk Interior Design Studio', notes: '' }; }
  function infoDefaults() { return { name: 'New home', client: '', address: '', contact: '', notes: '', status: 'Concept', target: null }; }
  function nowIso() { return new Date().toISOString(); }

  /* a home: client details plus the rooms and design book that used to be the whole project */
  function hydrateHome(raw) {
    raw = raw || {};
    var rooms;
    if (Array.isArray(raw.rooms) && raw.rooms.length) rooms = raw.rooms.map(hydrate);
    else rooms = [hydrate(raw.room ? raw : null)]; /* a single-room save from before design books */
    var seen = {};
    rooms.forEach(function (r) { if (seen[r.id]) r.id = U.uid('rm'); seen[r.id] = 1; });
    var active = raw.active && rooms.some(function (r) { return r.id === raw.active; }) ? raw.active : rooms[0].id;
    var book = Object.assign(bookDefaults(), raw.book || {});
    var info = Object.assign(infoDefaults(), raw.info || {});
    if (!raw.info) { /* older project: lift the client out of the book */
      info.client = book.client || '';
      info.name = book.title && book.title !== 'Home Design Book' ? book.title : info.client ? info.client + ' home' : 'My first home';
    }
    delete book.client;
    if (STATUSES.indexOf(info.status) < 0) info.status = 'Concept';
    info.target = info.target === '' || info.target == null || isNaN(Number(info.target)) ? null : Math.max(0, Number(info.target));
    ['name', 'client', 'address', 'contact', 'notes'].forEach(function (k) { info[k] = String(info[k] == null ? '' : info[k]); });
    if (!info.name.trim()) info.name = 'Untitled home';
    return { id: raw.id && /^hm_/.test(raw.id) ? raw.id : U.uid('hm'), version: 3, created: raw.created || nowIso(), updated: raw.updated || nowIso(), info: info, active: active, rooms: rooms, book: book, docs: cleanDocs(raw.docs) };
  }
  store.hydrateHome = hydrateHome;
  /* proposals and invoices (js/proposals.js) */
  function cleanDocs(list) {
    return (Array.isArray(list) ? list : []).filter(function (d) { return d && d.id && (d.kind === 'proposal' || d.kind === 'invoice'); }).map(function (d) {
      return Object.assign({}, d, { rooms: Array.isArray(d.rooms) ? d.rooms : [], status: String(d.status || 'Draft'), number: String(d.number || '') });
    });
  }
  function activeRoom(p) { for (var i = 0; i < p.rooms.length; i++) if (p.rooms[i].id === p.active) return p.rooms[i]; return p.rooms[0]; }

  function snap() {
    var s = store.state;
    return JSON.stringify({ room: s.room, colors: s.colors, items: s.items, walls: s.walls, budget: s.budget });
  }
  function restore(json) {
    var o = JSON.parse(json);
    store.state.room = o.room; store.state.colors = o.colors; store.state.items = o.items; store.state.walls = o.walls || []; store.state.budget = o.budget;
  }

  function setSaveState(txt, kind) {
    var el = document.getElementById('saveState');
    if (!el) return;
    if (RC.db.demo) { txt = 'Demo, nothing is saved'; kind = 'warn'; el.title = 'You are exploring the demo. Sign in to save your work.'; }
    else if (RC.db.mode === 'memory') { txt = 'Not saved'; kind = 'warn'; el.title = 'This browser is blocking storage (often a private window). Export your homes before closing.'; }
    else if (RC.cloud && RC.cloud.on() && !kind) return; /* your account shows its own sync state */
    el.querySelector('.txt').textContent = txt;
    el.className = 'save-state' + (kind ? ' ' + kind : '');
  }

  /* each home is saved on its own, so one large home never crowds out the others */
  var dirty = false, saving = null;
  function writeNow() {
    if (!store.project) return Promise.resolve();
    dirty = false;
    store.project.updated = nowIso();
    var home = store.project;
    saving = RC.db.putHome(home).then(function () {
      if (!dirty) setSaveState('Saved in this browser');
      store.announce('saved', home.id);
    }).catch(function (err) {
      setSaveState('Not saved', 'warn');
      U.toast('This browser would not save your work' + (err && err.name === 'QuotaExceededError' ? ': storage is full. Export a home or remove large photos.' : '. Export your home to keep a copy.'), 'warn');
    });
    return saving;
  }
  var writeSoon = U.debounce(function () { if (dirty) writeNow(); }, 350);
  function touch() { dirty = true; setSaveState('Saving...', 'busy'); writeSoon(); }
  store.flush = function () { return dirty ? writeNow() : (saving || Promise.resolve()); };
  /* flush any pending save if the tab closes inside the debounce window */
  window.addEventListener('pagehide', function () { if (dirty) writeNow(); });

  /* ---------- tabs: warn when one home is open twice ---------- */
  var TAB = U.uid('tab'), chan = null, onTab = [];
  try { chan = new BroadcastChannel('roomcraft'); } catch (e) { chan = null; }
  store.announce = function (type, homeId) { if (chan) try { chan.postMessage({ type: type, home: homeId, tab: TAB }); } catch (e) { /* ignore */ } };
  store.onTab = function (fn) { onTab.push(fn); };
  if (chan) chan.onmessage = function (e) {
    var m = e.data || {};
    if (!m.home || m.tab === TAB || !store.project || m.home !== store.project.id) return;
    if (m.type === 'open') store.announce('here', m.home);
    onTab.forEach(function (fn) { fn(m); });
  };

  /* ---------- library shared by every home ---------- */
  function saveLibrary() { return RC.db.setMeta('library', store.library).catch(function () { U.toast('Could not save your palettes', 'warn'); }); }
  store.saveLibrary = saveLibrary;
  store.setSaveState = setSaveState;
  function mergePalettes(list) {
    var lib = store.library.palettes, added = 0;
    (RC.palettes ? RC.palettes.sanitize(list) : (list || [])).forEach(function (p) { if (!lib.some(function (x) { return x.id === p.id; })) { lib.push(p); added++; } });
    return added;
  }
  store.mergePalettes = function (list) { var n = mergePalettes(list); if (n) saveLibrary(); return n; };

  /* ---------- your furniture catalogs (shared by every home) ---------- */
  function cleanCatalogs(list) {
    var out = (Array.isArray(list) ? list : []).filter(function (c) { return c && c.id; }).map(function (c) {
      return { id: String(c.id), name: String(c.name || 'Catalog').slice(0, 60), brand: String(c.brand || '').slice(0, 60), on: c.on !== false, markup: Math.max(0, Number(c.markup) || 0),
        mapping: c.mapping && typeof c.mapping === 'object' ? c.mapping : null, items: (Array.isArray(c.items) ? c.items : []).filter(function (it) { return it && it.id; }) };
    });
    if (!out.some(function (c) { return c.id === 'cat_mine'; })) out.unshift({ id: 'cat_mine', name: 'My pieces', brand: '', on: true, markup: 0, mapping: null, items: [] });
    return out;
  }
  function useLibrary(lib) {
    lib = lib || {};
    store.library = { palettes: RC.palettes ? RC.palettes.sanitize(lib.palettes) : (lib.palettes || []), catalogs: cleanCatalogs(lib.catalogs), demoOn: lib.demoOn !== false,
      studio: lib.studio && typeof lib.studio === 'object' ? lib.studio : null }; /* business details for proposals and invoices */
    RC.catalog.setCustom(store.library.catalogs);
  }
  store.useLibrary = useLibrary;
  store.cleanCatalogs = cleanCatalogs;
  store.saveCatalogs = function () { RC.catalog.setCustom(store.library.catalogs); store.emit('catalog'); return saveLibrary(); };
  store.catalogById = function (id) { return store.library.catalogs.filter(function (c) { return c.id === id; })[0] || null; };
  /* add catalogs from a file; pieces you already have stay as they are */
  function mergeCatalogs(list) {
    var added = 0, jobs = [];
    cleanCatalogs(list).forEach(function (inc) {
      var mine = store.catalogById(inc.id);
      if (!mine) { mine = Object.assign({}, inc, { items: [] }); store.library.catalogs.push(mine); }
      inc.items.forEach(function (it) {
        if (mine.items.some(function (x) { return x.id === it.id; })) return;
        var copy = Object.assign({}, it); mine.items.push(copy); added++;
        if (copy.photo && copy.photo.indexOf('data:') === 0) {
          var blob = RC.db.dataUrlToBlob(copy.photo);
          if (blob) jobs.push(RC.db.putMedia(blob).then(function (id) { copy.photo = 'idb:' + id; }).catch(function () {}));
        }
        if (copy.model && copy.model.indexOf('data:') === 0) {
          var mb = RC.db.dataUrlToBlob(copy.model);
          if (mb) jobs.push(RC.db.putMedia(mb).then(function (id) { copy.model = 'idb:' + id; }).catch(function () { copy.model = ''; }));
          else copy.model = '';
        }
      });
    });
    return Promise.all(jobs).then(function () { if (added) RC.catalog.setCustom(store.library.catalogs); return added; });
  }
  function inlineCatalogs(cats) {
    var copy = JSON.parse(JSON.stringify(cats)), jobs = [];
    copy.forEach(function (c) { c.items.forEach(function (it) {
      if (it.photo && it.photo.indexOf('idb:') === 0) jobs.push(RC.db.getMedia(it.photo.slice(4)).then(function (r) { return r && r.blob ? RC.db.blobToDataUrl(r.blob) : ''; }).then(function (u) { it.photo = u; }).catch(function () { it.photo = ''; }));
      if (it.model && it.model.indexOf('idb:') === 0) jobs.push(RC.db.getMedia(it.model.slice(4)).then(function (r) { return r && r.blob ? RC.db.blobToDataUrl(r.blob) : ''; }).then(function (u) { it.model = u; }).catch(function () { it.model = ''; }));
    }); });
    return Promise.all(jobs).then(function () { return copy; });
  }
  /* only the catalog pieces a home actually uses travel with it */
  function catalogsFor(homes) {
    var used = {};
    homes.forEach(function (h) { h.rooms.forEach(function (r) { r.items.concat(r.walls || []).forEach(function (it) { if (/^cx_/.test(it.type)) used[it.type.slice(3)] = 1; }); }); });
    return store.library.catalogs.map(function (c) { return Object.assign({}, c, { items: c.items.filter(function (it) { return used[it.id]; }) }); }).filter(function (c) { return c.items.length; });
  }

  /* ---------- photos: data URLs become files in the browser database ---------- */
  function mediaIds(home) {
    var out = [];
    (home && home.rooms || []).forEach(function (r) { (r.mood || []).forEach(function (m) { if (m.src && m.src.indexOf('idb:') === 0) out.push(m.src.slice(4)); }); });
    return out;
  }
  store.mediaIds = mediaIds;
  function internImages(home) {
    var jobs = [];
    home.rooms.forEach(function (r) {
      (r.mood || []).forEach(function (m) {
        if (!m.src || m.src.indexOf('data:') !== 0) return;
        var blob = RC.db.dataUrlToBlob(m.src);
        if (!blob) return;
        jobs.push(RC.db.putMedia(blob).then(function (id) { m.src = 'idb:' + id; }).catch(function () { /* keep the data URL */ }));
      });
    });
    return Promise.all(jobs).then(function () { return home; });
  }
  store.internImages = internImages;
  function inlineImages(home) {
    var copy = JSON.parse(JSON.stringify(home)), jobs = [];
    copy.rooms.forEach(function (r) {
      (r.mood || []).forEach(function (m) {
        if (!m.src || m.src.indexOf('idb:') !== 0) return;
        jobs.push(RC.db.getMedia(m.src.slice(4)).then(function (rec) { return rec && rec.blob ? RC.db.blobToDataUrl(rec.blob) : ''; }).then(function (uri) { m.src = uri; }).catch(function () { m.src = ''; }));
      });
    });
    return Promise.all(jobs).then(function () { return copy; });
  }
  /* remove photo files no home points to any more */
  store.cleanMedia = function () {
    return Promise.all([RC.db.allHomes(), RC.db.allMediaIds()]).then(function (res) {
      var keep = {};
      res[0].concat(store.project ? [store.project] : []).forEach(function (h) { mediaIds(h).forEach(function (id) { keep[id] = 1; }); });
      store.library.catalogs.forEach(function (c) { c.items.forEach(function (it) { [it.photo, it.model].forEach(function (r) { if (r && r.indexOf('idb:') === 0) keep[r.slice(4)] = 1; }); }); });
      var drop = res[1].filter(function (id) { return !keep[id]; });
      return RC.db.deleteMedia(drop).then(function () { return drop.length; });
    }).catch(function () { return 0; });
  };

  /* ---------- boot and switching homes ---------- */
  var LEGACY = 'roomcraft.project.v1';
  function migrate() {
    return Promise.all([RC.db.getMeta('migrated'), RC.db.allHomes()]).then(function (res) {
      if (res[0] || res[1].length) return null;
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem(LEGACY) || 'null'); } catch (e) { raw = null; }
      if (!raw) return null;
      /* the old single project becomes your first home; its palettes move to the shared library */
      mergePalettes(raw.palettes);
      var home = hydrateHome(raw);
      return internImages(home).then(function (h) { return Promise.all([RC.db.putHome(h), saveLibrary()]); }).then(function () {
        try { localStorage.setItem(LEGACY + '.backup', localStorage.getItem(LEGACY)); localStorage.removeItem(LEGACY); } catch (e) { /* the copy stays where it was */ }
        return RC.db.setMeta('migrated', nowIso()).then(function () { return home; });
      });
    });
  }

  function sampleHome() {
    var h = hydrateHome({ rooms: [sample()], info: { name: 'Sample home', client: 'Demo client', address: '', status: 'Concept' } });
    return h;
  }
  store.sampleHome = sampleHome;
  store.blankHome = function (info) {
    var d = defaults(); d.ui.bannerDismissed = true; d.room.name = 'Living room';
    return hydrateHome({ rooms: [d], info: Object.assign(infoDefaults(), info || {}) });
  };

  function use(home, keepUi) {
    var ui = keepUi && store.state && store.state.ui;
    store.project = home;
    store.state = activeRoom(home);
    if (ui) shareUi({ ui: ui }, store.state);
    resetHistory();
    RC.db.setMeta('lastHome', home.id).catch(function () {});
    store.announce('open', home.id);
  }

  store.boot = function (wantId) {
    return RC.db.open().then(function () {
      RC.db.persist();
      return migrate().catch(function () { return null; });
    }).then(function () {
      return Promise.all([RC.db.getMeta('library'), RC.db.getMeta('lastHome'), RC.db.allHomes()]);
    }).then(function (res) {
      useLibrary(res[0]);
      var homes = res[2], pick = null;
      [wantId, res[1]].some(function (id) { pick = id && homes.filter(function (h) { return h.id === id; })[0]; return !!pick; });
      if (!pick && homes.length) pick = homes.slice().sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); })[0];
      store.firstRun = !homes.length;
      var home = pick ? hydrateHome(pick) : sampleHome(), catPhotos = [];
      store.library.catalogs.forEach(function (c) { c.items.forEach(function (it) { [it.photo, it.model].forEach(function (r) { if (r && r.indexOf('idb:') === 0) catPhotos.push(r.slice(4)); }); }); });
      return RC.db.warm(mediaIds(home).concat(catPhotos)).then(function () {
        use(home, false);
        /* remember the starter sample, so signing in on a new browser does not add another copy to your account */
        if (!pick) return writeNow().then(function () { return RC.db.setMeta('autoSample', home.id, true); });
      });
    }).then(function () { setSaveState('Saved in this browser'); return store.project; });
  };

  /* open another home; any pending save of the current one finishes first */
  store.openHome = function (id) {
    if (store.project && store.project.id === id) return Promise.resolve(store.project);
    return store.flush().then(function () { return RC.db.getHome(id); }).then(function (raw) {
      if (!raw) throw new Error('That home was not found');
      var home = hydrateHome(raw);
      return RC.db.warm(mediaIds(home)).then(function () { use(home, true); store.emit('replace'); store.emit('home'); return home; });
    });
  };
  /* re-read the open home after another tab saved it */
  store.reloadHome = function () {
    var id = store.project.id;
    return RC.db.getHome(id).then(function (raw) {
      if (!raw) return;
      var home = hydrateHome(raw);
      return RC.db.warm(mediaIds(home)).then(function () { dirty = false; use(home, true); store.emit('replace'); store.emit('home'); });
    });
  };
  store.allHomes = function () {
    return RC.db.allHomes().then(function (list) {
      return list.map(function (h) { return store.project && h.id === store.project.id ? store.project : hydrateHome(h); });
    });
  };
  store.createHome = function (home) {
    return store.flush().then(function () { return RC.db.putHome(home); }).then(function () { return home; });
  };
  store.duplicateHome = function (id) {
    var src = store.project && store.project.id === id ? Promise.resolve(store.project) : RC.db.getHome(id);
    return src.then(function (raw) {
      var copy = JSON.parse(JSON.stringify(raw));
      copy.id = null; copy.created = copy.updated = null; copy.docs = []; /* proposals and invoices stay with the original client */
      copy.info = Object.assign({}, copy.info, { name: (copy.info && copy.info.name || 'Home') + ' copy', status: 'Concept' });
      var h = hydrateHome(copy);
      return RC.db.putHome(h).then(function () { return h; });
    });
  };
  store.saveHomeInfo = function (id, patch) {
    if (store.project && store.project.id === id) { store.updateInfo(patch); return store.flush(); }
    return RC.db.getHome(id).then(function (raw) {
      var h = hydrateHome(raw); Object.assign(h.info, patch); h = hydrateHome(h); h.updated = nowIso();
      return RC.db.putHome(h);
    });
  };
  store.deleteHome = function (id) {
    return RC.db.deleteHome(id).then(function () { return RC.db.allHomes(); }).then(function (rest) {
      var next = null;
      if (store.project && store.project.id === id) {
        dirty = false;
        if (rest.length) next = hydrateHome(rest.sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); })[0]);
        else next = store.blankHome({ name: 'My home' });
        return RC.db.warm(mediaIds(next)).then(function () { use(next, true); return rest.length ? null : writeNow(); }).then(function () { store.emit('replace'); store.emit('home'); });
      }
    }).then(function () { return store.cleanMedia(); });
  };
  store.updateInfo = function (patch) {
    var info = Object.assign({}, store.project.info, patch);
    store.project.info = hydrateHome({ info: info, rooms: store.project.rooms }).info;
    touch(); store.emit('home');
  };

  /* ---------- files: one home, or a backup of every home ---------- */
  store.exportHome = function (id) {
    var src = !id || (store.project && store.project.id === id) ? store.flush().then(function () { return store.project; }) : RC.db.getHome(id);
    var home;
    return src.then(function (h) { return inlineImages(hydrateHome(h)); }).then(function (h) { home = h; return inlineCatalogs(catalogsFor([h])); }).then(function (cats) {
      return { name: home.info.name, text: JSON.stringify({ app: 'Design Desk', kind: 'home', version: 3, exported: nowIso(), home: home, palettes: store.library.palettes, catalogs: cats }, null, 2) };
    });
  };
  store.exportAll = function () {
    return store.flush().then(function () { return RC.db.allHomes(); }).then(function (list) {
      return Promise.all(list.map(function (h) { return inlineImages(hydrateHome(h)); }));
    }).then(function (homes) {
      return inlineCatalogs(store.library.catalogs).then(function (cats) {
        return JSON.stringify({ app: 'Design Desk', kind: 'backup', version: 3, exported: nowIso(), homes: homes, palettes: store.library.palettes, catalogs: cats, demoOn: store.library.demoOn }, null, 2);
      });
    });
  };
  /* a home file (or an older project or single-room file) adds a new home; a backup adds every home you do not already have */
  store.importFile = function (text) {
    var o = JSON.parse(text), list = [], isBackup = false;
    if (o && o.kind === 'backup' && Array.isArray(o.homes)) { list = o.homes; isBackup = true; }
    else if (o && o.kind === 'home' && o.home) list = [o.home];
    else {
      var proj = o && o.project ? o.project : o;
      if (!proj || !(proj.room || (Array.isArray(proj.rooms) && proj.rooms.length))) throw new Error('Not a Design Desk file');
      list = [proj];
    }
    var palAdded = mergePalettes(o.palettes || (o.project && o.project.palettes) || o.palettes), pieces = 0;
    /* catalog pieces first, so placed pieces are recognized when the homes load */
    return mergeCatalogs(o.catalogs).then(function (n) { pieces = n; return RC.db.allHomes(); }).then(function (existing) {
      var have = {}; existing.forEach(function (h) { have[h.id] = 1; });
      var added = [], skipped = 0;
      return list.reduce(function (p, raw) {
        return p.then(function () {
          if (!raw || typeof raw !== 'object') return;
          if (isBackup && raw.id && have[raw.id]) { skipped++; return; }
          var copy = JSON.parse(JSON.stringify(raw));
          if (!isBackup) { copy.id = null; copy.created = copy.updated = null; }
          var h = hydrateHome(copy);
          if (!isBackup && existing.some(function (x) { return x.info && x.info.name === h.info.name; })) h.info.name += ' (imported)';
          return internImages(h).then(function () { return RC.db.putHome(h); }).then(function () { added.push(h); have[h.id] = 1; });
        });
      }, Promise.resolve()).then(function () {
        if (palAdded || pieces) saveLibrary();
        if (pieces) store.emit('catalog');
        return { added: added, skipped: skipped, palettes: palAdded, pieces: pieces };
      });
    });
  };

  store.subscribe = function (fn) { listeners.push(fn); };
  store.emit = function (reason) { listeners.forEach(function (fn) { fn(store.state, reason || 'change'); }); };

  store.checkpoint = function () {
    undoStack.push(snap());
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
    redoStack.length = 0;
    store.updateHistoryButtons();
  };

  /* update(fn, {history:true, reason:'', silent:false}) */
  store.update = function (fn, opts) {
    opts = opts || {};
    if (opts.history !== false) store.checkpoint();
    fn(store.state);
    touch();
    if (!opts.silent) store.emit(opts.reason);
  };

  store.persist = function () { touch(); };

  store.undo = function () {
    if (!undoStack.length) return false;
    redoStack.push(snap()); restore(undoStack.pop());
    store.persist(); store.emit('history'); store.updateHistoryButtons();
    return true;
  };
  store.redo = function () {
    if (!redoStack.length) return false;
    undoStack.push(snap()); restore(redoStack.pop());
    store.persist(); store.emit('history'); store.updateHistoryButtons();
    return true;
  };
  store.updateHistoryButtons = function () {
    var u = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  };

  /* swap the active room for new content, keeping its place in the book */
  store.replace = function (next, reason) {
    store.checkpoint();
    var fresh = hydrate(next), i = store.project.rooms.indexOf(store.state);
    fresh.id = store.state.id;
    store.project.rooms[i] = fresh; store.state = fresh;
    touch();
    store.emit(reason || 'replace');
  };
  store.loadSample = function () { store.replace(sample(), 'replace'); };

  /* ---------- rooms in the design book ---------- */
  function shareUi(from, to) {
    ['grid', 'snap', 'labels', 'bannerDismissed', 'tool'].forEach(function (k) { if (from && from.ui) to.ui[k] = from.ui[k]; });
  }
  function resetHistory() { undoStack.length = 0; redoStack.length = 0; store.updateHistoryButtons(); }
  store.rooms = function () { return store.project.rooms; };
  store.switchRoom = function (id) {
    var p = store.project, next = p.rooms.filter(function (r) { return r.id === id; })[0];
    if (!next || next === store.state) return;
    shareUi(store.state, next);
    p.active = id; store.state = next;
    resetHistory(); touch(); store.emit('replace');
  };
  store.addRoom = function (room) {
    window.scrollTo(0, 0);
    var r = hydrate(room); r.id = U.uid('rm');
    shareUi(store.state, r); r.ui.sample = false;
    store.project.rooms.push(r);
    store.project.active = r.id; store.state = r;
    resetHistory(); touch(); store.emit('replace');
    return r;
  };
  store.duplicateRoom = function () {
    var copy = JSON.parse(JSON.stringify(store.state));
    copy.room.name = (copy.room.name || 'Room') + ' copy';
    copy.items.forEach(function (it) { it.id = U.uid('it'); });
    (copy.walls || []).forEach(function (it) { it.id = U.uid('wl'); });
    return store.addRoom(copy);
  };
  store.deleteRoom = function (id) {
    var p = store.project;
    if (p.rooms.length < 2) return false;
    var i = p.rooms.findIndex(function (r) { return r.id === id; });
    if (i < 0) return false;
    p.rooms.splice(i, 1);
    if (p.active === id) { var next = p.rooms[Math.max(0, i - 1)]; shareUi(store.state, next); p.active = next.id; store.state = next; }
    resetHistory(); touch(); store.emit('replace');
    return true;
  };
  store.moveRoom = function (id, dir) {
    var r = store.project.rooms, i = r.findIndex(function (x) { return x.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= r.length) return;
    var t = r[i]; r[i] = r[j]; r[j] = t;
    touch(); store.emit('rooms');
  };
  store.updateBook = function (patch) {
    if ('client' in patch) { store.project.info.client = String(patch.client || ''); delete patch.client; }
    Object.assign(store.project.book, patch);
    touch(); store.emit('book');
  };
  store.updateDocs = function (fn) { fn(store.project.docs); touch(); store.emit('docs'); };
  store.blank = function () {
    var d = defaults(), cur = store.state;
    d.ui.bannerDismissed = true;
    d.mood = cur.mood; /* keep the moodboard when clearing a layout */
    d.room = Object.assign({}, cur.room); d.colors = Object.assign({}, cur.colors);
    ['grid', 'snap', 'labels', 'tool'].forEach(function (k) { d.ui[k] = cur.ui[k]; });
    store.replace(d, 'replace');
  };

  store.defaults = defaults;
  RC.store = store;
})();
