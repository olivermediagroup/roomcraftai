/* RoomCraft AI: state, persistence (localStorage), undo and redo */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U;
  var KEY = 'roomcraft.project.v1';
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
  /* store.state is the room being edited; store.project holds every room in the design book */
  var store = { state: null, project: null, firstRun: false };

  function bookDefaults() { return { title: 'Home Design Book', client: '', designer: 'RoomCraft Interior Design Studio', notes: '' }; }
  function hydrateProject(raw) {
    var rooms;
    if (raw && Array.isArray(raw.rooms) && raw.rooms.length) rooms = raw.rooms.map(hydrate);
    else rooms = [hydrate(raw)]; /* a single-room save from before design books */
    var seen = {};
    rooms.forEach(function (r) { if (seen[r.id]) r.id = U.uid('rm'); seen[r.id] = 1; });
    var active = raw && raw.active && rooms.some(function (r) { return r.id === raw.active; }) ? raw.active : rooms[0].id;
    var palettes = RC.palettes ? RC.palettes.sanitize(raw && raw.palettes) : (raw && raw.palettes) || [];
    return { version: 2, active: active, rooms: rooms, book: Object.assign(bookDefaults(), raw && raw.book || {}), palettes: palettes };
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
    el.querySelector('.txt').textContent = txt;
    el.className = 'save-state' + (kind ? ' ' + kind : '');
  }

  var writeNow = function () {
    try {
      localStorage.setItem(KEY, JSON.stringify(store.project));
      setSaveState('Saved locally');
    } catch (err) {
      setSaveState('Storage full', 'warn');
      U.toast('Browser storage is full. Remove a few large mood board images, or export your project file.', 'warn');
    }
  };
  var writeSoon = U.debounce(writeNow, 350);
  /* flush any pending save if the tab closes inside the debounce window */
  window.addEventListener('pagehide', function () { if (store.state) writeNow(); });

  store.load = function () {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    if (raw) { store.project = hydrateProject(raw); store.firstRun = false; }
    else { store.project = hydrateProject(sample()); store.firstRun = true; }
    store.state = activeRoom(store.project);
    if (!raw) writeNow();
    return store.state;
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
    setSaveState('Saving...', 'busy');
    writeSoon();
    if (!opts.silent) store.emit(opts.reason);
  };

  store.persist = function () { setSaveState('Saving...', 'busy'); writeSoon(); };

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
    writeNow();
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
    resetHistory(); writeNow(); store.emit('replace');
  };
  store.addRoom = function (room) {
    window.scrollTo(0, 0);
    var r = hydrate(room); r.id = U.uid('rm');
    shareUi(store.state, r); r.ui.sample = false;
    store.project.rooms.push(r);
    store.project.active = r.id; store.state = r;
    resetHistory(); writeNow(); store.emit('replace');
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
    resetHistory(); writeNow(); store.emit('replace');
    return true;
  };
  store.moveRoom = function (id, dir) {
    var r = store.project.rooms, i = r.findIndex(function (x) { return x.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= r.length) return;
    var t = r[i]; r[i] = r[j]; r[j] = t;
    writeNow(); store.emit('rooms');
  };
  store.updateBook = function (patch) {
    Object.assign(store.project.book, patch);
    setSaveState('Saving...', 'busy'); writeSoon(); store.emit('book');
  };
  store.blank = function () {
    var d = defaults(), cur = store.state;
    d.ui.bannerDismissed = true;
    d.mood = cur.mood; /* keep the mood board when clearing a layout */
    d.room = Object.assign({}, cur.room); d.colors = Object.assign({}, cur.colors);
    ['grid', 'snap', 'labels', 'tool'].forEach(function (k) { d.ui[k] = cur.ui[k]; });
    store.replace(d, 'replace');
  };

  store.exportJson = function () {
    return JSON.stringify({ app: 'RoomCraft AI', exported: new Date().toISOString(), project: store.project }, null, 2);
  };
  /* accepts a whole design book or an older single-room file */
  store.importJson = function (text) {
    var o = JSON.parse(text);
    var proj = o && o.project ? o.project : o;
    if (!proj || !(proj.room || (Array.isArray(proj.rooms) && proj.rooms.length))) throw new Error('Not a RoomCraft project file');
    var ui = store.state && store.state.ui, mine = store.project && store.project.palettes || [];
    store.project = hydrateProject(proj);
    /* palettes are your library: keep the ones you already had alongside any in the file */
    mine.forEach(function (p) { if (!store.project.palettes.some(function (x) { return x.id === p.id; })) store.project.palettes.push(p); });
    store.state = activeRoom(store.project);
    if (ui) shareUi({ ui: ui }, store.state);
    resetHistory(); writeNow(); store.emit('replace');
  };

  store.defaults = defaults;
  RC.store = store;
})();
