/* RoomCraft AI: 2D room planner. SVG based, units are inches.
   Uses Pointer Events so mouse, pen, and touch share one code path. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;

  var P = (RC.planner = {});
  var svg, wrap, geo = {};
  var selectedId = null;
  var drag = null;       /* active move or rotate on the plan */
  var pdrag = null;      /* active drag from the furniture panel */
  var cascade = 0;
  var justAdded = null; /* id of the piece that should play the drop-in animation */

  /* ---------- geometry ---------- */
  function def(it) { return C.byType[it.type]; }
  function ext(w, d, rot) {
    var a = (rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return { hx: (w * c + d * s) / 2, hy: (w * s + d * c) / 2 };
  }
  function clampItem(it) {
    var room = store.state.room, d = def(it), h = ext(d.w, d.d, it.rot);
    it.x = h.hx * 2 >= room.width ? room.width / 2 : U.clamp(it.x, h.hx, room.width - h.hx);
    it.y = h.hy * 2 >= room.length ? room.length / 2 : U.clamp(it.y, h.hy, room.length - h.hy);
  }
  P.clampAll = function () { store.state.items.forEach(clampItem); };

  function toSvg(cx, cy) {
    var pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    var m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  }
  function pxPerInch() { var m = svg.getScreenCTM(); return m ? m.a : 2; }
  function findItem(id) {
    var list = store.state.items;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function itemColor(it) { return it.color || def(it).color; }

  /* ---------- rendering ---------- */
  P.render = function () {
    var s = store.state, W = s.room.width, L = s.room.length, maxD = Math.max(W, L);
    var T = U.clamp(maxD / 36, 4.5, 8);
    var fs = U.clamp(maxD / 40, 3.2, 9);
    var M = T + fs * 4.2;
    geo = { W: W, L: L, T: T, fs: fs, M: M };

    svg.setAttribute('viewBox', [-M, -M, W + M * 2, L + M * 2].map(function (v) { return v.toFixed(2); }).join(' '));
    wrap.style.setProperty('--plan-ar', ((W + M * 2) / (L + M * 2)).toFixed(4));

    var wall = s.colors.wall, wallDk = U.shade(wall, -0.22);
    var html = '<defs>' + C.floorPattern('floorPat-plan', s.colors.floor, s.colors.floorTone) +
      '<pattern id="gridPat" patternUnits="userSpaceOnUse" width="12" height="12"><path d="M12 0H0V12" fill="none" stroke="#3A2E22" stroke-opacity="0.13" stroke-width="0.35"/></pattern>' +
      '<filter id="itemShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.3" flood-color="#4A3824" flood-opacity="0.28"/></filter>' +
      '<filter id="roomShadow" x="-15%" y="-15%" width="130%" height="135%"><feDropShadow dx="0" dy="' + (T * 0.9).toFixed(2) + '" stdDeviation="' + (T * 1.5).toFixed(2) + '" flood-color="#5A4430" flood-opacity="0.2"/></filter>' +
      '<linearGradient id="wallShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.10"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '</defs>';

    /* dimension lines */
    html += '<g class="dims" font-size="' + fs.toFixed(2) + '">' + dimLine(0, -T - fs * 2, W, -T - fs * 2, U.ft(W), false) + dimLine(-T - fs * 2, 0, -T - fs * 2, L, U.ft(L), true) + '</g>';

    /* walls and floor */
    html += '<rect class="wall" x="' + (-T) + '" y="' + (-T) + '" width="' + (W + T * 2) + '" height="' + (L + T * 2) + '" rx="1" fill="' + wall + '" stroke="' + wallDk + '" stroke-width="0.6" filter="url(#roomShadow)"/>';
    html += '<rect class="floor" x="0" y="0" width="' + W + '" height="' + L + '" fill="url(#floorPat-plan)"/>';
    html += '<rect x="0" y="0" width="' + W + '" height="' + L + '" fill="none" stroke="' + wallDk + '" stroke-opacity="0.55" stroke-width="0.5" pointer-events="none"/>';
    html += '<rect x="0" y="0" width="' + W + '" height="' + Math.min(10, L / 10) + '" fill="url(#wallShade)" pointer-events="none"/>';
    if (s.ui.grid) html += '<rect class="grid" x="0" y="0" width="' + W + '" height="' + L + '" fill="url(#gridPat)" pointer-events="none"/>';

    html += scaleBar();
    html += '<g id="itemsLayer"></g><g id="guideLayer" pointer-events="none"></g><g id="selLayer"></g>';
    svg.innerHTML = html;
    renderItems();
    renderSelection();
    document.getElementById('emptyHint').hidden = s.items.length > 0;
  };

  function dimLine(x1, y1, x2, y2, label, vertical) {
    var fs = geo.fs, tk = fs * 0.6, out = '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="dim-line"/>';
    if (vertical) {
      out += '<line x1="' + (x1 - tk) + '" y1="' + y1 + '" x2="' + (x1 + tk) + '" y2="' + y1 + '" class="dim-line"/><line x1="' + (x1 - tk) + '" y1="' + y2 + '" x2="' + (x1 + tk) + '" y2="' + y2 + '" class="dim-line"/>';
      for (var y = 12; y < y2; y += 12) out += '<line x1="' + (x1 - tk * 0.5) + '" y1="' + y + '" x2="' + (x1 + tk * 0.5) + '" y2="' + y + '" class="dim-tick"/>';
      var my = (y1 + y2) / 2;
      out += '<g transform="translate(' + x1 + ' ' + my + ') rotate(-90)"><rect x="' + (-fs * 2.4) + '" y="' + (-fs * 0.75) + '" width="' + (fs * 4.8) + '" height="' + (fs * 1.5) + '" rx="' + (fs * 0.75) + '" class="dim-bg"/><text class="dim-text" text-anchor="middle" dy="0.35em">' + label + '</text></g>';
    } else {
      out += '<line x1="' + x1 + '" y1="' + (y1 - tk) + '" x2="' + x1 + '" y2="' + (y1 + tk) + '" class="dim-line"/><line x1="' + x2 + '" y1="' + (y1 - tk) + '" x2="' + x2 + '" y2="' + (y1 + tk) + '" class="dim-line"/>';
      for (var x = 12; x < x2; x += 12) out += '<line x1="' + x + '" y1="' + (y1 - tk * 0.5) + '" x2="' + x + '" y2="' + (y1 + tk * 0.5) + '" class="dim-tick"/>';
      var mx = (x1 + x2) / 2;
      out += '<rect x="' + (mx - fs * 2.4) + '" y="' + (y1 - fs * 0.75) + '" width="' + (fs * 4.8) + '" height="' + (fs * 1.5) + '" rx="' + (fs * 0.75) + '" class="dim-bg"/><text class="dim-text" x="' + mx + '" y="' + y1 + '" text-anchor="middle" dy="0.35em">' + label + '</text>';
    }
    return out;
  }

  /* architectural scale bar and north mark below the room */
  function scaleBar() {
    var fs = geo.fs, seg = Math.max(geo.W, geo.L) > 320 ? 24 : 12, y = geo.L + geo.T + fs * 1.9, h = fs * 0.42, out = '<g class="scalebar" pointer-events="none">';
    for (var i = 0; i < 4; i++) out += '<rect x="' + (i * seg) + '" y="' + y + '" width="' + seg + '" height="' + h + '" class="' + (i % 2 ? 'sb-light' : 'sb-dark') + '"/>';
    [0, 2, 4].forEach(function (n) {
      out += '<text x="' + (n * seg) + '" y="' + (y + h + fs * 0.95) + '" text-anchor="' + (n === 0 ? 'start' : 'middle') + '" font-size="' + (fs * 0.7).toFixed(2) + '" class="sb-text">' + (n * seg / 12) + (n === 4 ? ' ft' : '') + '</text>';
    });
    var nx = geo.W - fs * 0.9, ny = y + h / 2 + fs * 0.2, r = fs * 0.85;
    out += '<circle cx="' + nx + '" cy="' + ny + '" r="' + r + '" class="sb-north"/><path d="M' + nx + ' ' + (ny - r * 0.7) + 'L' + (nx + r * 0.35) + ' ' + (ny + r * 0.35) + 'L' + nx + ' ' + (ny + r * 0.1) + 'L' + (nx - r * 0.35) + ' ' + (ny + r * 0.35) + 'Z" class="sb-arrow"/>';
    out += '<text x="' + (nx - r * 1.5) + '" y="' + ny + '" dy="0.35em" text-anchor="end" font-size="' + (fs * 0.7).toFixed(2) + '" class="sb-text">N</text>';
    return out + '</g>';
  }

  function sortedItems() {
    return store.state.items.slice().sort(function (a, b) { return def(a).layer - def(b).layer; });
  }

  function itemMarkup(it) {
    var d = def(it), fs = geo.fs, rot = it.rot || 0;
    var out = '<g class="item' + (it.id === selectedId ? ' is-selected' : '') + (it.id === justAdded ? ' is-new' : '') + '" data-id="' + it.id + '" transform="translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + rot + ')" tabindex="0" role="button" aria-label="' + U.esc(d.name) + '">';
    out += '<rect class="hit" x="' + (-d.w / 2) + '" y="' + (-d.d / 2) + '" width="' + d.w + '" height="' + d.d + '" fill="transparent"/>';
    out += '<g class="pop"><g filter="url(#itemShadow)" transform="translate(' + (-d.w / 2) + ' ' + (-d.d / 2) + ')">' + C.art(it.type, d.w, d.d, itemColor(it)) + '</g></g>';
    if (store.state.ui.labels) {
      out += '<g class="item-label" transform="rotate(' + (-rot) + ')"><text text-anchor="middle" dy="0.35em" font-size="' + (fs * 0.78).toFixed(2) + '">' + U.esc(d.name) + '</text></g>';
    }
    return out + '</g>';
  }

  function renderItems() {
    var layer = svg.querySelector('#itemsLayer');
    layer.innerHTML = sortedItems().map(itemMarkup).join('');
  }

  function renderSelection() {
    var layer = svg.querySelector('#selLayer');
    var it = selectedId && findItem(selectedId);
    if (!it) { layer.innerHTML = ''; selectedId = null; updateSelbar(); return; }
    var d = def(it), fs = geo.fs, pad = 1.6, hw = d.w / 2 + pad, hd = d.d / 2 + pad, hy = -hd - fs * 2.6;
    var html = '<g class="sel" transform="translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + (it.rot || 0) + ')">' +
      '<rect class="sel-box" x="' + (-hw) + '" y="' + (-hd) + '" width="' + hw * 2 + '" height="' + hd * 2 + '" rx="1.5"/>' +
      [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(function (p) { return '<circle class="sel-corner" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (fs * 0.32) + '"/>'; }).join('') +
      '<line class="sel-stem" x1="0" y1="' + (-hd) + '" x2="0" y2="' + hy + '"/>' +
      '<g class="rot-handle" data-handle="rotate"><circle class="rot-hit" cx="0" cy="' + hy + '" r="' + (fs * 2) + '"/><circle class="rot-dot" cx="0" cy="' + hy + '" r="' + (fs * 0.85) + '"/>' +
      '<path class="rot-icon" d="M' + (-fs * 0.4) + ' ' + (hy - fs * 0.1) + 'a' + fs * 0.4 + ' ' + fs * 0.4 + ' 0 1 1 ' + fs * 0.4 + ' ' + fs * 0.4 + '"/></g>' +
      '<g transform="translate(0 ' + (hd + fs * 1.5) + ') rotate(' + (-(it.rot || 0)) + ')"><rect class="sel-tag" x="' + (-fs * 3.4) + '" y="' + (-fs * 0.8) + '" width="' + fs * 6.8 + '" height="' + fs * 1.6 + '" rx="' + fs * 0.8 + '"/>' +
      '<text class="sel-tag-text" text-anchor="middle" dy="0.35em" font-size="' + (fs * 0.8).toFixed(2) + '">' + U.ftin(d.w) + ' x ' + U.ftin(d.d) + '</text></g>' +
      '</g>';
    layer.innerHTML = html;
    U.$$('.item', svg).forEach(function (g) { g.classList.toggle('is-selected', g.getAttribute('data-id') === selectedId); });
    updateSelbar();
  }

  function moveDom(it) {
    var t = 'translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + (it.rot || 0) + ')';
    var g = svg.querySelector('.item[data-id="' + it.id + '"]');
    if (g) {
      g.setAttribute('transform', t);
      var lbl = g.querySelector('.item-label'); if (lbl) lbl.setAttribute('transform', 'rotate(' + (-(it.rot || 0)) + ')');
    }
    var sel = svg.querySelector('#selLayer .sel');
    if (sel) {
      sel.setAttribute('transform', t);
      var tag = sel.lastElementChild; if (tag) tag.setAttribute('transform', tag.getAttribute('transform').replace(/rotate\([^)]*\)/, 'rotate(' + (-(it.rot || 0)) + ')'));
    }
  }

  function drawGuides(it) {
    var layer = svg.querySelector('#guideLayer');
    if (!it) { layer.innerHTML = ''; return; }
    var d = def(it), h = ext(d.w, d.d, it.rot), fs = geo.fs, out = '';
    var segs = [
      [0, it.y, it.x - h.hx, it.y], [it.x + h.hx, it.y, geo.W, it.y],
      [it.x, 0, it.x, it.y - h.hy], [it.x, it.y + h.hy, it.x, geo.L]
    ];
    segs.forEach(function (sg) {
      var len = Math.abs(sg[2] - sg[0]) + Math.abs(sg[3] - sg[1]);
      if (len < 1) return;
      var mx = (sg[0] + sg[2]) / 2, my = (sg[1] + sg[3]) / 2, txt = U.ftin(len), tw = fs * (0.55 * txt.length + 1);
      out += '<line class="guide" x1="' + sg[0] + '" y1="' + sg[1] + '" x2="' + sg[2] + '" y2="' + sg[3] + '"/>';
      if (len > fs * 2.2) out += '<rect class="guide-bg" x="' + (mx - tw / 2) + '" y="' + (my - fs * 0.7) + '" width="' + tw + '" height="' + fs * 1.4 + '" rx="' + fs * 0.7 + '"/><text class="guide-text" x="' + mx + '" y="' + my + '" dy="0.35em" text-anchor="middle" font-size="' + (fs * 0.75).toFixed(2) + '">' + txt + '</text>';
    });
    layer.innerHTML = out;
  }

  /* ---------- selection bar ---------- */
  function updateSelbar() {
    var bar = document.getElementById('selbar');
    var it = selectedId && findItem(selectedId);
    if (!it) { bar.hidden = true; document.dispatchEvent(new CustomEvent('rc:select', { detail: null })); return; }
    var d = def(it), price = RC.budget.unitPrice(it.type), col = itemColor(it);
    bar.hidden = false;
    document.getElementById('selThumb').innerHTML = C.thumb(it.type, col);
    document.getElementById('selName').textContent = d.name;
    document.getElementById('selMeta').textContent = U.ftin(d.w) + ' x ' + U.ftin(d.d) + '  |  ' + U.money(price) + '  |  Demo item';
    var ci = document.getElementById('selColor');
    ci.value = U.normHex(col).toLowerCase();
    document.getElementById('selColorDot').style.background = col;
    document.dispatchEvent(new CustomEvent('rc:select', { detail: it.id }));
  }

  P.select = function (id) {
    selectedId = id;
    if (svg.querySelector('#selLayer')) renderSelection();
  };
  P.selected = function () { return selectedId; };

  /* ---------- item actions ---------- */
  P.addItem = function (type, x, y) {
    var d = C.byType[type]; if (!d) return;
    var room = store.state.room;
    if (x == null) {
      var off = (cascade++ % 6) * 6 - 15;
      x = room.width / 2 + off; y = room.length / 2 + off;
    }
    var it = { id: U.uid('it'), type: type, x: x, y: y, rot: 0, color: null };
    if (store.state.ui.snap) { it.x = U.round(it.x, 3); it.y = U.round(it.y, 3); }
    clampItem(it);
    justAdded = it.id;
    store.update(function (s) { s.items.push(it); s.ui.sample = false; }, { reason: 'items' });
    setTimeout(function () { if (justAdded === it.id) justAdded = null; }, 700);
    P.select(it.id);
    U.toast(d.name + ' added at ' + U.money(RC.budget ? RC.budget.unitPrice(type) : d.price));
    return it;
  };
  P.removeItem = function (id) {
    var it = findItem(id); if (!it) return;
    if (selectedId === id) selectedId = null;
    store.update(function (s) { s.items = s.items.filter(function (x) { return x.id !== id; }); }, { reason: 'items' });
  };
  P.duplicate = function (id) {
    var it = findItem(id); if (!it) return;
    var copy = Object.assign({}, it, { id: U.uid('it'), x: it.x + 12, y: it.y + 12 });
    clampItem(copy);
    store.update(function (s) { s.items.push(copy); }, { reason: 'items' });
    P.select(copy.id);
  };
  P.rotate = function (id, deg) {
    var it = findItem(id); if (!it) return;
    store.update(function () { it.rot = (((it.rot || 0) + deg) % 360 + 360) % 360; clampItem(it); }, { reason: 'items' });
  };
  P.recolor = function (id, color, history) {
    var it = findItem(id); if (!it) return;
    store.update(function () { it.color = color; }, { reason: 'items', history: history });
  };
  P.nudge = function (id, dx, dy) {
    var it = findItem(id); if (!it) return;
    store.update(function () { it.x += dx; it.y += dy; clampItem(it); }, { reason: 'items' });
  };

  /* ---------- pointer interactions on the plan ---------- */
  function onDown(e) {
    if (drag || pdrag) return;
    if (e.button != null && e.button > 0) return;
    var handle = e.target.closest('[data-handle="rotate"]');
    var g = e.target.closest('.item');
    var p = toSvg(e.clientX, e.clientY);

    if (handle && selectedId) {
      var it = findItem(selectedId);
      drag = { mode: 'rotate', id: it.id, pid: e.pointerId, started: false, it: it };
    } else if (g) {
      var id = g.getAttribute('data-id'), it2 = findItem(id);
      if (!it2) return;
      if (selectedId !== id) P.select(id);
      drag = { mode: 'move', id: id, pid: e.pointerId, sx: p.x, sy: p.y, ox: it2.x, oy: it2.y, started: false, it: it2, cx: e.clientX, cy: e.clientY };
    } else {
      if (selectedId) P.select(null);
      return;
    }
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var p = toSvg(e.clientX, e.clientY), it = drag.it, snap = store.state.ui.snap;
    if (!drag.started) {
      if (drag.mode === 'move' && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 3) return;
      drag.started = true;
      store.checkpoint();
      wrap.classList.add('is-dragging');
    }
    if (drag.mode === 'move') {
      var nx = drag.ox + (p.x - drag.sx), ny = drag.oy + (p.y - drag.sy);
      if (snap) { nx = U.round(nx, 3); ny = U.round(ny, 3); }
      it.x = nx; it.y = ny; clampItem(it);
      drawGuides(it);
    } else {
      var ang = Math.atan2(p.y - it.y, p.x - it.x) * 180 / Math.PI + 90;
      ang = snap ? U.round(ang, 15) : Math.round(ang);
      it.rot = ((ang % 360) + 360) % 360;
      clampItem(it);
    }
    moveDom(it);
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var was = drag; drag = null;
    wrap.classList.remove('is-dragging');
    drawGuides(null);
    try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (was.started) { store.persist(); store.emit('items'); }
  }

  /* ---------- drag from the furniture panel ---------- */
  P.bindPaletteCard = function (card, type) {
    card.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button > 0) return;
      if (e.pointerType === 'mouse') e.preventDefault(); /* stop text selection while dragging */
      pdrag = { type: type, pid: e.pointerId, sx: e.clientX, sy: e.clientY, active: false, ghost: null, card: card };
    });
    card.addEventListener('click', function (e) {
      if (card._suppressClick) { card._suppressClick = false; e.preventDefault(); return; }
      P.addItem(type);
      if (window.matchMedia('(max-width: 760px)').matches) document.getElementById('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    card.addEventListener('dragstart', function (e) { e.preventDefault(); });
  };

  function overPlan(cx, cy) {
    var r = wrap.getBoundingClientRect();
    return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
  }

  function paletteMove(e) {
    if (!pdrag || e.pointerId !== pdrag.pid) return;
    if (!pdrag.active) {
      if (Math.hypot(e.clientX - pdrag.sx, e.clientY - pdrag.sy) < 7) return;
      pdrag.active = true;
      var d = C.byType[pdrag.type], k = pxPerInch();
      var gw = Math.max(44, d.w * k), gh = Math.max(44, d.d * k);
      var ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.style.width = gw + 'px'; ghost.style.height = gh + 'px';
      ghost.innerHTML = C.thumb(pdrag.type, null, 'ghost-art') + '<span>' + U.esc(d.name) + '</span>';
      document.body.appendChild(ghost);
      pdrag.ghost = ghost; pdrag.gw = gw; pdrag.gh = gh;
      document.body.classList.add('is-palette-dragging');
      pdrag.card.classList.add('is-source');
    }
    e.preventDefault();
    pdrag.ghost.style.transform = 'translate(' + (e.clientX - pdrag.gw / 2) + 'px,' + (e.clientY - pdrag.gh / 2) + 'px)';
    var over = overPlan(e.clientX, e.clientY);
    wrap.classList.toggle('drop-active', over);
    pdrag.ghost.classList.toggle('over', over);
  }

  function paletteEnd(e, cancelled) {
    if (!pdrag || e.pointerId !== pdrag.pid) return;
    var pd = pdrag; pdrag = null;
    if (!pd.active) return;
    pd.card._suppressClick = true;
    setTimeout(function () { pd.card._suppressClick = false; }, 400);
    if (pd.ghost) pd.ghost.remove();
    pd.card.classList.remove('is-source');
    document.body.classList.remove('is-palette-dragging');
    wrap.classList.remove('drop-active');
    if (!cancelled && overPlan(e.clientX, e.clientY)) {
      var p = toSvg(e.clientX, e.clientY);
      P.addItem(pd.type, p.x, p.y);
    }
  }

  /* ---------- keyboard ---------- */
  function onKey(e) {
    if (U.isTyping(e) || !selectedId) return;
    if (!document.getElementById('app').matches('[data-view="design"]')) return;
    if (document.querySelector('dialog[open]')) return;
    var step = e.shiftKey ? 12 : 1, k = e.key;
    if (k === 'ArrowLeft') { P.nudge(selectedId, -step, 0); }
    else if (k === 'ArrowRight') { P.nudge(selectedId, step, 0); }
    else if (k === 'ArrowUp') { P.nudge(selectedId, 0, -step); }
    else if (k === 'ArrowDown') { P.nudge(selectedId, 0, step); }
    else if (k === 'Delete' || k === 'Backspace') { P.removeItem(selectedId); }
    else if (k === 'r' || k === 'R') { if (e.metaKey || e.ctrlKey) return; P.rotate(selectedId, e.shiftKey ? -45 : 45); }
    else if ((k === 'd' || k === 'D') && (e.metaKey || e.ctrlKey)) { P.duplicate(selectedId); }
    else if (k === 'Escape') { P.select(null); }
    else return;
    e.preventDefault();
  }

  /* ---------- export ---------- */
  P.exportPng = function () {
    var s = store.state, vb = svg.getAttribute('viewBox').split(' ').map(Number);
    var scale = 5, foot = 28, W = vb[2] * scale, H = vb[3] * scale + foot * 2;
    var clone = svg.cloneNode(true);
    clone.querySelector('#selLayer').innerHTML = '';
    clone.querySelector('#guideLayer').innerHTML = '';
    clone.setAttribute('width', vb[2] * scale); clone.setAttribute('height', vb[3] * scale);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    var style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.dim-line,.dim-tick{stroke:#8A7C6C;stroke-width:.45}.dim-bg{fill:#FBF8F3}.dim-text{fill:#5B5148;font-family:Georgia,serif}.item-label text{fill:#2E2A25;font-family:Helvetica,Arial,sans-serif;paint-order:stroke;stroke:#FBF8F3;stroke-width:1.2px}';
    clone.insertBefore(style, clone.firstChild);
    var data = new XMLSerializer().serializeToString(clone);
    var img = new Image();
    img.onload = function () {
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#FBF8F3'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img, 0, foot);
      ctx.fillStyle = '#2E2A25'; ctx.font = '600 22px Georgia, serif';
      ctx.fillText(s.room.name + '  |  ' + U.ft(s.room.width) + ' x ' + U.ft(s.room.length), 24, 30);
      ctx.fillStyle = '#7A7065'; ctx.font = '15px Helvetica, Arial, sans-serif';
      ctx.fillText('RoomCraft AI  |  Demo furniture shown for illustration', 24, H - 18);
      cv.toBlob(function (b) { U.download(U.slug(s.room.name) + '-floor-plan.png', b); U.toast('Floor plan exported'); }, 'image/png');
    };
    img.onerror = function () { U.toast('Could not export the image in this browser', 'warn'); };
    img.src = U.svgDataUri(data);
  };

  /* ---------- init ---------- */
  P.init = function () {
    svg = document.getElementById('plan');
    wrap = document.getElementById('planWrap');
    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    svg.addEventListener('lostpointercapture', onUp);
    svg.addEventListener('focusin', function (e) {
      var g = e.target.closest && e.target.closest('.item');
      if (g && g.getAttribute('data-id') !== selectedId) P.select(g.getAttribute('data-id'));
    });
    window.addEventListener('pointermove', paletteMove, { passive: false });
    window.addEventListener('pointerup', function (e) { paletteEnd(e, false); });
    window.addEventListener('pointercancel', function (e) { paletteEnd(e, true); });
    document.addEventListener('keydown', onKey);

    U.$$('#selbar [data-sel]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!selectedId) return;
        var a = b.getAttribute('data-sel');
        if (a === 'rotl') P.rotate(selectedId, -45);
        if (a === 'rotr') P.rotate(selectedId, 45);
        if (a === 'dup') P.duplicate(selectedId);
        if (a === 'del') P.removeItem(selectedId);
      });
    });
    var ci = document.getElementById('selColor'), colorStarted = false;
    ci.addEventListener('input', function () {
      if (!selectedId) return;
      P.recolor(selectedId, ci.value, !colorStarted);
      colorStarted = true;
    });
    ci.addEventListener('change', function () { colorStarted = false; });

    store.subscribe(function (s, reason) {
      if (reason === 'mood') return;
      if (selectedId && !findItem(selectedId)) selectedId = null;
      P.render();
    });
    P.render();
  };
})();
