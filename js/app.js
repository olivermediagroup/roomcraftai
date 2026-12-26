/* Design Desk: app shell, navigation, room setup, furniture panel, colors */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var app = (RC.app = {});
  var catFilter = 'All', catQuery = '';

  /* ---------- views ---------- */
  app.setView = function (v) {
    var main = document.getElementById('app');
    if (v === 'summary' && !window.matchMedia('(max-width: 760px)').matches) v = 'design';
    if (v === 'mood') v = 'book'; /* the moodboard now lives in the design book */
    if (['homes', 'design', 'budget', 'book', 'proposals', 'summary'].indexOf(v) < 0) v = 'design';
    main.setAttribute('data-view', v);
    document.body.setAttribute('data-view', v);
    app.writeHash(v);
    U.$$('[data-view]').forEach(function (b) {
      if (b === main) return;
      /* proposals open from the budget, so Budget stays lit */
      if (b.getAttribute('data-view') === (v === 'proposals' ? 'budget' : v)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    /* replay the entrance animation for the view that just opened */
    var target = v === 'summary' ? U.$('.dashboard') : U.$('.view-' + v);
    U.$$('.is-entering').forEach(function (el) { el.classList.toggle('is-entering', false); });
    if (target) { void target.offsetWidth; target.classList.add('is-entering'); }
    clearTimeout(app._enterT);
    app._enterT = setTimeout(function () { if (target) target.classList.toggle('is-entering', false); }, 1400);
    if (v === 'design') requestAnimationFrame(function () { RC.planner.render(); RC.walls.render(); });
    if (v === 'book') RC.book.render();
    if (v === 'proposals') RC.proposals.render();
    if (v === 'homes') { RC.homes.render(); document.title = 'Homes | Design Desk'; }
    else if (store.state) document.title = (store.state.room.name || 'Room') + ', ' + store.project.info.name + ' | Design Desk';
    requestAnimationFrame(app.moveNavIndicator);
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  };

  /* links: #homes, or #h/<home id>/<view>, so each tab can hold a different home */
  app.writeHash = function (v) {
    var h = v === 'homes' || !store.project ? '#homes' : '#h/' + store.project.id + '/' + v;
    if (location.hash !== h) try { history.replaceState(null, '', h); } catch (e) { /* file:// in some browsers */ }
  };
  app.readHash = function () {
    var m = /^#h\/([A-Za-z0-9_]+)(?:\/([a-z]+))?/.exec(location.hash || '');
    if (m) return { home: m[1], view: m[2] || 'design' };
    return { home: null, view: 'homes' };
  };
  function route() {
    var r = app.readHash();
    if (!r.home) { if (app.view() !== 'homes') app.setView('homes'); return; }
    if (store.project && r.home === store.project.id) { if (app.view() !== r.view) app.setView(r.view); return; }
    RC.homes.open(r.home, r.view);
  }
  app.view = function () { return document.getElementById('app').getAttribute('data-view'); };

  /* sliding pill behind the active nav item */
  app.moveNavIndicator = function () {
    var ind = U.$('.mainnav .nav-ind'), cur = U.$('.mainnav .navbtn[aria-current="page"]');
    if (!ind) return;
    if (!cur || !cur.offsetWidth) { ind.style.opacity = '0'; return; }
    ind.style.opacity = '1';
    ind.style.width = cur.offsetWidth + 'px';
    ind.style.transform = 'translateX(' + cur.offsetLeft + 'px)';
  };

  function setTool(t) {
    U.$$('.seg-btn[data-tool]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tool') === t)); });
    U.$$('.tool-pane').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== t; });
    store.state.ui.tool = t; store.persist();
  }

  /* ---------- room setup ---------- */
  function renderRoom() {
    var s = store.state, r = s.room;
    setVal('roomName', r.name);
    setVal('roomWidth', r.width / 12);
    setVal('roomLength', r.length / 12);
    setVal('roomHeight', r.height / 12);
    var area = (r.width / 12) * (r.length / 12);
    document.getElementById('roomStats').textContent = Math.round(area) + ' sq ft floor, ' + Math.round(2 * (r.width + r.length) / 12 * (r.height / 12)) + ' sq ft of wall';
    document.getElementById('roomPresets').innerHTML = C.roomPresets.map(function (p) {
      return '<button class="chip' + (r.preset === p.id ? ' is-on' : '') + '" data-preset="' + p.id + '">' + p.name + '</button>';
    }).join('');
    document.getElementById('styleGrid').innerHTML = C.styles.map(function (st) {
      return '<button class="style-card' + (r.style === st.id ? ' is-on' : '') + '" data-style="' + st.id + '" aria-pressed="' + (r.style === st.id) + '">' +
        '<span class="style-sw"><i style="background:' + st.wall + '"></i><i style="background:' + st.tone + '"></i>' + st.accents.map(function (a) { return '<i style="background:' + a + '"></i>'; }).join('') + '</span>' +
        '<strong>' + st.name + '</strong><small>' + st.desc + '</small></button>';
    }).join('');
    document.getElementById('stageTitle').textContent = r.name || 'Untitled room';
    var st2 = C.styleById[r.style];
    document.getElementById('stageStyle').textContent = st2 ? st2.name : 'Custom style';
    document.getElementById('stageMeta').textContent = U.ft(r.width) + ' by ' + U.ft(r.length) + ', ' + Math.round(area) + ' square feet, ' + U.ft(r.height) + ' ceiling';
    if (app.view() !== 'homes') document.title = (r.name || 'Room') + ', ' + store.project.info.name + ' | Design Desk';
  }
  function setVal(id, v) { var el = document.getElementById(id); if (document.activeElement !== el) el.value = v; }

  var DIM_IDS = { width: 'roomWidth', length: 'roomLength', height: 'roomHeight' };
  function setDim(key, feet) {
    var lim = key === 'height' ? [7, 20] : [6, 60], el = document.getElementById(DIM_IDS[key]);
    var label = key === 'height' ? 'Ceiling height' : key.charAt(0).toUpperCase() + key.slice(1);
    var raw = String(feet).trim(), num = Number(raw);
    if (raw === '' || isNaN(num)) {
      el.value = store.state.room[key] / 12;
      U.toast(label + ' needs a number between ' + lim[0] + ' and ' + lim[1] + ' ft', 'warn');
      return;
    }
    var next = U.clamp(Math.round(num * 2) / 2, lim[0], lim[1]);
    if (next !== num) U.toast(label + ' set to ' + next + ' ft (allowed range ' + lim[0] + ' to ' + lim[1] + ' ft)', next === lim[0] || next === lim[1] ? 'warn' : undefined);
    el.value = next;
    var moved = 0;
    store.update(function (s) {
      s.room[key] = next * 12; if (key !== 'height') s.room.preset = null;
      var before = s.items.map(function (it) { return it.x + ',' + it.y; });
      RC.planner.clampAll();
      s.items.forEach(function (it, i) { if (it.x + ',' + it.y !== before[i]) moved++; });
    }, { reason: 'room' });
    if (moved) setTimeout(function () { U.toast(moved + (moved === 1 ? ' piece was' : ' pieces were') + ' moved inside the new walls. Undo to restore.'); }, next !== num ? 1600 : 0);
  }

  /* ---------- furniture panel ---------- */
  function renderCatalogFilters() {
    document.getElementById('catalogFilters').innerHTML = C.categories.map(function (c) {
      return '<button class="chip' + (c === catFilter ? ' is-on' : '') + '" data-cat="' + c + '">' + c + '</button>';
    }).join('');
  }
  function renderCatalog() {
    var host = document.getElementById('catalog'), q = catQuery.toLowerCase();
    var list = C.items.filter(function (it) {
      return RC.catalogs.visible(it) && (catFilter === 'All' || it.cat === catFilter) && (!q || (it.name + ' ' + it.cat + ' ' + it.type + ' ' + it.desc + ' ' + (it.brand || '') + ' ' + (it.sku || '')).toLowerCase().indexOf(q) > -1);
    });
    /* your own pieces first */
    list.sort(function (a, b) { return (b.custom ? 1 : 0) - (a.custom ? 1 : 0); });
    if (!list.length) { host.innerHTML = '<p class="hint">' + (q || catFilter !== 'All' ? 'No pieces match that search.' : 'No catalogs are turned on. Open Catalogs to turn one on, or add a piece.') + '</p>'; return; }
    host.innerHTML = list.map(function (it, i) {
      return '<button class="fcard" style="--i:' + i + '" data-type="' + it.type + '" aria-label="Add ' + U.esc(it.name) + ' to the room">' +
        C.badge(it, 'fcard-badge') +
        '<span class="fcard-art' + (it.photo ? ' has-photo' : '') + '">' + (it.photo ? '<img src="' + U.esc(RC.catalogs.photoSrc(it)) + '" alt="" loading="lazy">' : C.thumb(it.type)) + '</span>' +
        '<span class="fcard-body"><strong>' + U.esc(it.name) + '</strong><small>' + U.ftin(it.w) + ' x ' + U.ftin(it.d) + '</small><em>' + U.money(RC.budget.unitPrice(it.type)) + '</em></span>' +
        '<span class="fcard-add" aria-hidden="true"><svg class="ic"><use href="#i-plus"/></svg></span>' +
        '</button>';
    }).join('');
    U.$$('.fcard', host).forEach(function (card) { RC.planner.bindPaletteCard(card, card.getAttribute('data-type')); });
  }

  /* ---------- colors and finishes ---------- */
  function renderFinish() {
    var s = store.state, wall = U.normHex(s.colors.wall), tone = U.normHex(s.colors.floorTone);
    document.getElementById('colorCombos').innerHTML = C.combos.map(function (c) {
      var on = U.normHex(c.wall) === wall && s.colors.floor === c.floor && U.normHex(c.tone) === tone;
      return '<button class="combo' + (on ? ' is-on' : '') + '" data-combo="' + c.id + '" aria-pressed="' + on + '">' +
        '<span class="combo-chip"><i style="background:' + c.wall + '"></i>' + C.floorSwatchSvg(c.floor, c.tone) + '</span>' +
        '<span class="combo-txt"><strong>' + c.name + '</strong><small>' + c.note + '</small></span></button>';
    }).join('');
    document.getElementById('wallSwatches').innerHTML = C.paints.map(function (p) {
      var on = U.normHex(p.hex) === wall;
      return '<button class="swatch' + (on ? ' is-on' : '') + '" style="--c:' + p.hex + '" data-wall="' + p.hex + '" title="' + p.name + '" aria-label="' + p.name + '" aria-pressed="' + on + '"><span>' + p.name + '</span></button>';
    }).join('');
    setVal('wallCustom', wall.toLowerCase());
    document.getElementById('wallName').textContent = C.paintName(wall);
    document.getElementById('wallHex').textContent = wall + '  |  ' + (C.paints.some(function (p) { return U.normHex(p.hex) === wall; }) ? 'Demo paint' : RC.palettes.nameFor(wall) ? 'Your palette' : 'Custom color');

    document.getElementById('floorMaterials').innerHTML = C.floors.map(function (f) {
      var on = s.colors.floor === f.id;
      return '<button class="mat' + (on ? ' is-on' : '') + '" data-floor="' + f.id + '" aria-pressed="' + on + '">' + C.floorSwatchSvg(f.id, on ? s.colors.floorTone : f.tone) +
        '<span><strong>' + f.name + '</strong><small>' + U.money(f.cost, true) + ' / sq ft</small></span></button>';
    }).join('');
    document.getElementById('floorSwatches').innerHTML = C.floorTones.map(function (t) {
      var on = U.normHex(t) === tone;
      return '<button class="swatch' + (on ? ' is-on' : '') + '" style="--c:' + t + '" data-tone="' + t + '" aria-label="Floor tone ' + t + '" aria-pressed="' + on + '"></button>';
    }).join('');
    setVal('floorCustom', tone.toLowerCase());
    document.getElementById('floorName').textContent = (C.floorById[s.colors.floor] || C.floors[0]).name;
    document.getElementById('floorHex').textContent = tone;
  }

  function renderToggles() {
    var ui = store.state.ui;
    document.getElementById('toggleGrid').setAttribute('aria-pressed', String(!!ui.grid));
    document.getElementById('toggleSnap').setAttribute('aria-pressed', String(!!ui.snap));
    document.getElementById('toggleLabels').setAttribute('aria-pressed', String(!!ui.labels));
  }

  function renderBanner() {
    var s = store.state;
    document.getElementById('demoBanner').hidden = !!s.ui.bannerDismissed;
  }

  function renderAll(reason) {
    if (reason === 'mood') return;
    renderRoom(); renderFinish(); renderToggles(); renderBanner();
    if (reason === 'budget' || reason === 'replace' || reason === 'history' || reason === 'catalog') renderCatalog();
  }

  /* ---------- init ---------- */
  app.init = function () {
    var first = app.readHash();
    /* the sign-in wall comes first: no saved data is opened until you are signed in, working offline on
       your own signed-in copy, or exploring the in-memory demo */
    RC.cloud.bindGate();
    RC.cloud.gate().then(function (g) {
      return store.boot(first.home).then(function () { start(first, g); });
    }).catch(function (err) {
      document.body.classList.add('is-ready');
      U.toast('Design Desk could not open its saved data in this browser', 'warn');
      if (window.console) console.error(err);
    });
  };
  function start(first, gate) {
    store.updateHistoryButtons();

    RC.planner.init();
    RC.walls.init();
    RC.view3d.init();
    RC.rooms.init();
    RC.palettes.init();
    RC.book.init();
    RC.budget.init();
    RC.proposals.init();
    RC.mood.init();
    RC.dashboard.init();
    RC.homes.init();
    RC.catalogs.init();
    RC.cloud.init(gate);

    renderCatalogFilters(); renderCatalog(); renderAll('init');
    store.subscribe(function (s, reason) { renderAll(reason); });
    setTool(store.state.ui.tool || 'furnish');

    /* a link to a home that is no longer here falls back to the Homes screen */
    var startView = first.home && first.home !== store.project.id ? 'homes' : first.view;
    app.setView(startView);
    window.addEventListener('hashchange', route);
    setTimeout(function () { store.cleanMedia(); }, 4000);

    /* nav */
    U.$$('.navbtn, .tabbar button').forEach(function (b) { b.addEventListener('click', function () { app.setView(b.getAttribute('data-view')); }); });
    U.$$('.seg-btn[data-tool]').forEach(function (b) { b.addEventListener('click', function () { setTool(b.getAttribute('data-tool')); }); });

    /* room setup */
    document.getElementById('roomName').addEventListener('change', function (e) {
      store.update(function (s) { s.room.name = e.target.value.trim() || 'Untitled room'; }, { reason: 'room' });
    });
    [['roomWidth', 'width'], ['roomLength', 'length'], ['roomHeight', 'height']].forEach(function (p) {
      document.getElementById(p[0]).addEventListener('change', function (e) { setDim(p[1], e.target.value); });
    });
    U.$$('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-step'), el = document.getElementById(id);
        var key = { roomWidth: 'width', roomLength: 'length', roomHeight: 'height' }[id];
        setDim(key, Number(el.value) + Number(b.getAttribute('data-delta')));
      });
    });
    document.getElementById('roomPresets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]'); if (!b) return;
      var p = C.roomPresets.filter(function (x) { return x.id === b.getAttribute('data-preset'); })[0];
      store.update(function (s) {
        var wasDefault = C.roomPresets.some(function (x) { return x.name === s.room.name; });
        s.room.preset = p.id; s.room.width = p.w * 12; s.room.length = p.l * 12;
        if (wasDefault || !s.room.name) s.room.name = p.name;
        RC.planner.clampAll();
      }, { reason: 'room' });
    });
    document.getElementById('styleGrid').addEventListener('click', function (e) {
      var b = e.target.closest('[data-style]'); if (!b) return;
      var st = C.styleById[b.getAttribute('data-style')], apply = document.getElementById('applyStylePalette').checked;
      store.update(function (s) {
        s.room.style = st.id;
        if (apply) { s.colors.wall = st.wall; s.colors.floor = st.floor; s.colors.floorTone = st.tone; }
      }, { reason: 'room' });
      U.toast(st.name + ' style applied');
    });

    /* furniture panel */
    document.getElementById('catalogFilters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      catFilter = b.getAttribute('data-cat'); renderCatalogFilters(); renderCatalog();
    });
    document.getElementById('catalogSearch').addEventListener('input', U.debounce(function (e) { catQuery = e.target.value.trim(); renderCatalog(); }, 120));

    /* colors */
    document.getElementById('wallSwatches').addEventListener('click', function (e) {
      var b = e.target.closest('[data-wall]'); if (!b) return;
      store.update(function (s) { s.colors.wall = b.getAttribute('data-wall'); }, { reason: 'colors' });
    });
    var wallLive = false, floorLive = false;
    document.getElementById('wallCustom').addEventListener('input', function (e) {
      store.update(function (s) { s.colors.wall = e.target.value; }, { reason: 'colors', history: !wallLive }); wallLive = true;
    });
    document.getElementById('wallCustom').addEventListener('change', function () { wallLive = false; });
    document.getElementById('floorMaterials').addEventListener('click', function (e) {
      var b = e.target.closest('[data-floor]'); if (!b) return;
      var f = C.floorById[b.getAttribute('data-floor')];
      store.update(function (s) {
        var keepTone = s.colors.floor === f.id;
        s.colors.floor = f.id; if (!keepTone) s.colors.floorTone = f.tone;
        s.budget.floorPrice = null;
      }, { reason: 'colors' });
    });
    document.getElementById('colorCombos').addEventListener('click', function (e) {
      var b = e.target.closest('[data-combo]'); if (!b) return;
      var c = C.combos.filter(function (x) { return x.id === b.getAttribute('data-combo'); })[0];
      store.update(function (s) {
        s.colors.wall = c.wall; s.colors.floor = c.floor; s.colors.floorTone = c.tone; s.budget.floorPrice = null;
      }, { reason: 'colors' });
      U.toast(c.name + ' applied');
    });
    document.getElementById('floorSwatches').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tone]'); if (!b) return;
      store.update(function (s) { s.colors.floorTone = b.getAttribute('data-tone'); }, { reason: 'colors' });
    });
    document.getElementById('floorCustom').addEventListener('input', function (e) {
      store.update(function (s) { s.colors.floorTone = e.target.value; }, { reason: 'colors', history: !floorLive }); floorLive = true;
    });
    document.getElementById('floorCustom').addEventListener('change', function () { floorLive = false; });

    /* planner toggles */
    [['toggleGrid', 'grid'], ['toggleSnap', 'snap'], ['toggleLabels', 'labels']].forEach(function (p) {
      document.getElementById(p[0]).addEventListener('click', function () {
        store.update(function (s) { s.ui[p[1]] = !s.ui[p[1]]; }, { reason: 'ui', history: false });
      });
    });

    /* undo and redo */
    document.getElementById('btnUndo').addEventListener('click', function () { store.undo(); });
    document.getElementById('btnRedo').addEventListener('click', function () { store.redo(); });
    document.addEventListener('keydown', function (e) {
      if (U.isTyping(e) || !(e.metaKey || e.ctrlKey) || app.view() === 'homes') return;
      var k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); store.undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); store.redo(); }
    });

    /* project menu */
    var menuBtn = document.getElementById('btnProject'), menu = document.getElementById('projectMenu');
    function closeMenu() { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
    menuBtn.addEventListener('click', function (e) {
      e.stopPropagation(); var open = menu.hidden; menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('[data-action]'); if (!b) return;
      closeMenu();
      var a = b.getAttribute('data-action');
      if (a === 'export-png') { app.setView('design'); setTimeout(RC.planner.exportPng, 60); }
      if (a === 'export-home') RC.homes.exportHome(store.project.id);
      if (a === 'backup') RC.homes.backup();
      if (a === 'new-home') RC.homes.openNew();
      if (a === 'catalogs') RC.catalogs.open();
      if (a === 'import-json') document.getElementById('importFile').click();
      if (a === 'add-room') RC.rooms.openAdd();
      if (a === 'import-palette') { app.setView('design'); RC.palettes.open(); }
      if (a === 'print-book') { app.setView('book'); setTimeout(function () { window.print(); }, 120); }
      if (a === 'proposals') app.setView('proposals');
      if (a === 'load-sample') U.confirm('Load the sample design into this room?', 'This replaces this room\'s layout, wall pieces, budget, and moodboard with the demo living room. Your other rooms are not touched. You can undo the layout changes.', 'Load sample').then(function (ok) { if (ok) { store.loadSample(); U.toast('Sample design loaded'); } });
      if (a === 'new-room') U.confirm('Clear this room?', 'This removes the furniture and wall pieces in this room. Its moodboard stays, and your other rooms are not touched. You can undo this.', 'Clear room').then(function (ok) { if (ok) { store.blank(); setTool('room'); app.setView('design'); U.toast('Room cleared'); } });
    });
    document.getElementById('importFile').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { RC.homes.importText(fr.result); };
      fr.readAsText(f); e.target.value = '';
    });

    document.getElementById('dismissBanner').addEventListener('click', function () {
      store.update(function (s) { s.ui.bannerDismissed = true; }, { history: false, reason: 'ui' });
    });

    /* header gains a soft shadow once the page scrolls */
    var topbar = U.$('.topbar');
    window.addEventListener('scroll', function () { topbar.classList.toggle('is-scrolled', window.scrollY > 4); }, { passive: true });
    window.addEventListener('resize', U.debounce(app.moveNavIndicator, 100));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(app.moveNavIndicator);
    document.body.classList.add('is-ready');

    /* keep the plan crisp after layout changes */
    window.addEventListener('resize', U.debounce(function () { if (document.getElementById('app').matches('[data-view="design"]')) RC.planner.render(); }, 150));
    window.addEventListener('resize', U.debounce(function () {
      var main = document.getElementById('app');
      if (main.getAttribute('data-view') === 'summary' && !window.matchMedia('(max-width: 760px)').matches) app.setView('design');
    }, 200));
  }

  document.addEventListener('DOMContentLoaded', app.init);
})();
