/* RoomCraft AI: state, persistence (localStorage), undo and redo */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U;
  var KEY = 'roomcraft.project.v1';
  var HISTORY_MAX = 60;

  function defaults() {
    return {
      version: 1,
      room: { name: 'Living room', preset: 'living', width: 192, length: 168, height: 108, style: 'japandi' },
      colors: { wall: '#EDE6DA', floor: 'oak', floorTone: '#CFAE86' },
      items: [],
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
    if (Array.isArray(raw.items)) d.items = raw.items.filter(function (it) { return RC.catalog.byType[it.type]; });
    if (Array.isArray(raw.mood)) d.mood = raw.mood;
    if (!d.budget.prices) d.budget.prices = {};
    if (!Array.isArray(d.budget.extras)) d.budget.extras = [];
    return d;
  }

  var listeners = [];
  var undoStack = [], redoStack = [];
  var store = { state: null, firstRun: false };

  function snap() {
    var s = store.state;
    return JSON.stringify({ room: s.room, colors: s.colors, items: s.items, budget: s.budget });
  }
  function restore(json) {
    var o = JSON.parse(json);
    store.state.room = o.room; store.state.colors = o.colors; store.state.items = o.items; store.state.budget = o.budget;
  }

  function setSaveState(txt, kind) {
    var el = document.getElementById('saveState');
    if (!el) return;
    el.querySelector('.txt').textContent = txt;
    el.className = 'save-state' + (kind ? ' ' + kind : '');
  }

  var writeNow = function () {
    try {
      localStorage.setItem(KEY, JSON.stringify(store.state));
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
    if (raw) { store.state = hydrate(raw); store.firstRun = false; }
    else { store.state = sample(); store.firstRun = true; writeNow(); }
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

  store.replace = function (next, reason) {
    store.checkpoint();
    store.state = hydrate(next);
    writeNow();
    store.emit(reason || 'replace');
  };
  store.loadSample = function () { store.replace(sample(), 'replace'); };
  store.blank = function () {
    var d = defaults();
    d.ui.bannerDismissed = true;
    d.mood = store.state.mood; /* keep the mood board when starting a new layout */
    store.replace(d, 'replace');
  };

  store.exportJson = function () {
    return JSON.stringify({ app: 'RoomCraft AI', exported: new Date().toISOString(), project: store.state }, null, 2);
  };
  store.importJson = function (text) {
    var o = JSON.parse(text);
    var proj = o && o.project ? o.project : o;
    if (!proj || !proj.room) throw new Error('Not a RoomCraft project file');
    store.replace(proj, 'replace');
  };

  store.defaults = defaults;
  RC.store = store;
})();
