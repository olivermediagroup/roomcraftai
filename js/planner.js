/* Design Desk: 2D room planner. SVG based, units are inches.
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
  /* per-piece size: a resized piece stores its own w and d (inches), otherwise the catalog size applies */
  function size(it) { var d = def(it); return { w: it.w || d.w, d: it.d || d.d }; }
  P.size = size;
  var MIN_SIZE = 6;
  function ext(w, d, rot) {
    var a = (rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return { hx: (w * c + d * s) / 2, hy: (w * s + d * c) / 2 };
  }
  function clampItem(it) {
    var room = store.state.room, d = size(it), h = ext(d.w, d.d, it.rot);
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
    html += wallMarks(s, T);
    html += '<g id="itemsLayer"></g><g id="labelLayer" pointer-events="none"></g><g id="guideLayer" pointer-events="none"></g><g id="selLayer"></g>';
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

  function label(it) { return (it.label && String(it.label).trim()) || def(it).name; }
  P.label = function (it) { return label(it); };

  /* wall pieces show as slim bars on the wall they hang on; click one to open that wall */
  function wallMarks(s, T) {
    var W = s.room.width, L = s.room.length, out = '<g class="wall-marks">';
    (s.walls || []).forEach(function (it) {
      var d = C.byType[it.type], z = RC.walls.size(it), a = it.x - z.w / 2, t = T * 0.62, o = (T - t) / 2, x, y, w, h;
      if (it.wall === 'N') { x = a; y = -T + o; w = z.w; h = t; }
      else if (it.wall === 'S') { x = W - a - z.w; y = L + o; w = z.w; h = t; }
      else if (it.wall === 'E') { x = W + o; y = a; w = t; h = z.w; }
      else { x = -T + o; y = L - a - z.w; w = t; h = z.w; }
      var fill = d.art === 'tv' || d.art === 'screen' ? '#1C2230' : d.type === 'window' ? '#CFE0E8' : d.type === 'doorway' ? '#FFFFFF' : (it.color || d.color);
      out += '<rect class="wall-mark" data-wmark="' + it.id + '" x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="' + (t / 3).toFixed(2) + '" fill="' + fill + '"><title>' + U.esc(RC.walls.label(it)) + ', ' + RC.walls.name(it.wall) + '</title></rect>';
    });
    return out + '</g>';
  }

  function sortedItems() {
    return store.state.items.slice().sort(function (a, b) { return def(a).layer - def(b).layer; });
  }

  function itemMarkup(it) {
    var d = def(it), z = size(it), fs = geo.fs, rot = it.rot || 0;
    var out = '<g class="item' + (it.id === selectedId ? ' is-selected' : '') + (it.id === justAdded ? ' is-new' : '') + '" data-id="' + it.id + '" transform="translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + rot + ')" tabindex="0" role="button" aria-label="' + U.esc(label(it)) + '">';
    out += '<rect class="hit" x="' + (-z.w / 2) + '" y="' + (-z.d / 2) + '" width="' + z.w + '" height="' + z.d + '" fill="transparent"/>';
    out += '<g class="pop"><g filter="url(#itemShadow)" transform="translate(' + (-z.w / 2) + ' ' + (-z.d / 2) + ')">' + C.art(it.type, z.w, z.d, itemColor(it)) + '</g></g>';
    return out + '</g>';
  }

  function renderItems() {
    var layer = svg.querySelector('#itemsLayer');
    var items = sortedItems();
    layer.innerHTML = items.map(itemMarkup).join('');
    /* labels sit above every piece so a rug's name is never hidden under the table on it */
    svg.querySelector('#labelLayer').innerHTML = items.filter(function (it) { return store.state.ui.labels || it.label; }).map(labelMarkup).join('');
  }
  /* floor-layer pieces (rugs) put their name in the upper left corner, clear of whatever sits on them */
  function labelPos(it) {
    var x = it.x, y = it.y;
    if (def(it).layer === 0) {
      var z = size(it), a = (it.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
      var hx = z.w / 2 * c + z.d / 2 * sn, hy = z.d / 2 * c + z.w / 2 * sn;
      x = it.x - Math.max(0, hx - geo.fs * 0.9); y = it.y - Math.max(0, hy - geo.fs * 1.1);
    }
    return 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')';
  }
  function labelMarkup(it) {
    return '<g class="item-label' + (it.label ? ' is-custom' : '') + '" data-for="' + it.id + '" transform="' + labelPos(it) + '"><text text-anchor="' + (def(it).layer === 0 ? 'start' : 'middle') + '" dy="0.35em" font-size="' + (geo.fs * 0.78).toFixed(2) + '">' + U.esc(label(it)) + '</text></g>';
  }

  function renderSelection() {
    var layer = svg.querySelector('#selLayer');
    var it = selectedId && findItem(selectedId);
    if (!it) { layer.innerHTML = ''; selectedId = null; updateSelbar(); return; }
    var d = size(it), fs = geo.fs, pad = 1.6, hw = d.w / 2 + pad, hd = d.d / 2 + pad, hy = -hd - fs * 2.6;
    var html = '<g class="sel" transform="translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + (it.rot || 0) + ')">' +
      '<rect class="sel-box" x="' + (-hw) + '" y="' + (-hd) + '" width="' + hw * 2 + '" height="' + hd * 2 + '" rx="1.5"/>' +
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (k) {
        var cx = k[0] * hw, cy = k[1] * hd, cur = (k[0] * k[1] > 0) ? 'nwse' : 'nesw';
        return '<g class="rs-handle" data-handle="resize" data-sx="' + k[0] + '" data-sy="' + k[1] + '" style="--rs-cursor:' + cur + '-resize">' +
          '<circle class="rs-hit" cx="' + cx + '" cy="' + cy + '" r="' + (fs * 1.3) + '"/>' +
          '<circle class="sel-corner" cx="' + cx + '" cy="' + cy + '" r="' + (fs * 0.42) + '"/></g>';
      }).join('') +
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
    }
    var lbl = svg.querySelector('#labelLayer [data-for="' + it.id + '"]');
    if (lbl) lbl.setAttribute('transform', labelPos(it));
    var sel = svg.querySelector('#selLayer .sel');
    if (sel) {
      sel.setAttribute('transform', t);
      var tag = sel.lastElementChild; if (tag) tag.setAttribute('transform', tag.getAttribute('transform').replace(/rotate\([^)]*\)/, 'rotate(' + (-(it.rot || 0)) + ')'));
    }
  }

  function drawGuides(it) {
    var layer = svg.querySelector('#guideLayer');
    if (!it) { layer.innerHTML = ''; return; }
    var d = size(it), h = ext(d.w, d.d, it.rot), fs = geo.fs, out = '';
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
    var d = def(it), z = size(it), price = RC.budget.unitPrice(it.type), col = itemColor(it);
    bar.hidden = false;
    document.getElementById('selThumb').innerHTML = C.thumb(it.type, col);
    var nm = document.getElementById('selName');
    nm.placeholder = d.name;
    if (document.activeElement !== nm || nm.getAttribute('data-for') !== it.id) { nm.value = label(it); nm.setAttribute('data-for', it.id); }
    var resized = !!(it.w || it.d || it.h);
    document.getElementById('selMeta').textContent = U.ftin(z.w) + ' x ' + U.ftin(z.d) + (it.h ? ', ' + U.ftin(it.h) + ' high' : '') + (resized ? ' (resized)' : '') + '  |  ' + U.money(price) + '  |  ' + (d.brand ? d.brand + (d.sku ? ' ' + d.sku : '') : 'Demo item');
    document.getElementById('selReset').hidden = !resized;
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
    if (d.wall) return RC.walls.add(type);
    if (RC.walls && RC.walls.active()) { RC.walls.setMode('plan'); x = null; }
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
  P.resetSize = function (id) {
    var it = findItem(id); if (!it) return;
    store.update(function () { delete it.w; delete it.d; delete it.h; clampItem(it); }, { reason: 'items' });
    U.toast(label(it) + ' back to catalog size');
  };
  P.rename = function (id, text, history) {
    var it = findItem(id); if (!it) return;
    var v = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    store.update(function () { if (v && v !== def(it).name) it.label = v; else delete it.label; }, { reason: 'items', history: history });
  };
  P.editLabel = function (id) {
    if (id) P.select(id);
    var nm = document.getElementById('selName');
    if (nm && !document.getElementById('selbar').hidden) { nm.focus(); nm.select(); }
  };
  /* live move used by the 3D view while dragging: no history, no redraw. The caller persists on release. */
  P.find = findItem;
  P.place = function (id, x, y) {
    var it = findItem(id); if (!it) return null;
    if (store.state.ui.snap) { x = U.round(x, 3); y = U.round(y, 3); }
    it.x = x; it.y = y; clampItem(it);
    return it;
  };
  /* live resize used by the 3D view: footprint, center and height. Catalog sizes are not stored. */
  P.setBox = function (id, x, y, w, d, h) {
    var it = findItem(id); if (!it) return null;
    var base = def(it), room = store.state.room, maxW = Math.max(room.width, room.length);
    w = U.clamp(w, MIN_SIZE, maxW); d = U.clamp(d, MIN_SIZE, maxW);
    if (w === base.w && d === base.d) { delete it.w; delete it.d; } else { it.w = w; it.d = d; }
    if (h != null) { h = U.clamp(Math.round(h), 1, room.height); if (h === base.h) delete it.h; else it.h = h; }
    it.x = x; it.y = y; clampItem(it);
    return it;
  };
  P.nudge = function (id, dx, dy) {
    var it = findItem(id); if (!it) return;
    store.update(function () { it.x += dx; it.y += dy; clampItem(it); }, { reason: 'items' });
  };

  /* ---------- pointer interactions on the plan ---------- */
  var lastTap = null;
  function onDown(e) {
    if (drag || pdrag) return;
    if (e.button != null && e.button > 0) return;
    var wm = e.target.closest && e.target.closest('[data-wmark]');
    if (wm) { var wi = RC.walls.find(wm.getAttribute('data-wmark')); if (wi) { e.preventDefault(); RC.walls.select(wi.id); RC.walls.setMode('walls', wi.wall); } return; }
    var handle = e.target.closest('[data-handle="rotate"]');
    var rs = e.target.closest('[data-handle="resize"]');
    var g = e.target.closest('.item');
    var p = toSvg(e.clientX, e.clientY);

    if (rs && selectedId) {
      var it0 = findItem(selectedId), z0 = size(it0);
      var sx = Number(rs.getAttribute('data-sx')), sy = Number(rs.getAttribute('data-sy'));
      /* the opposite corner stays put, in the piece's own rotated frame */
      drag = { mode: 'resize', id: it0.id, pid: e.pointerId, started: false, it: it0, cx: e.clientX, cy: e.clientY,
        sx: sx, sy: sy, fx: -sx * z0.w / 2, fy: -sy * z0.d / 2, ox: it0.x, oy: it0.y, ratio: z0.w / z0.d };
      /* remember where on the handle the pointer grabbed, so the size does not jump on the first move */
      var a0 = (it0.rot || 0) * Math.PI / 180, ddx = p.x - it0.x, ddy = p.y - it0.y;
      drag.gx = (ddx * Math.cos(a0) + ddy * Math.sin(a0)) - sx * z0.w / 2;
      drag.gy = (-ddx * Math.sin(a0) + ddy * Math.cos(a0)) - sy * z0.d / 2;
    } else if (handle && selectedId) {
      var it = findItem(selectedId);
      drag = { mode: 'rotate', id: it.id, pid: e.pointerId, started: false, it: it };
    } else if (g) {
      var id = g.getAttribute('data-id'), it2 = findItem(id);
      if (!it2) return;
      /* double click or double tap on a piece opens its name for editing */
      var now = Date.now();
      if (lastTap && lastTap.id === id && now - lastTap.t < 420) { lastTap = null; e.preventDefault(); setTimeout(function () { P.editLabel(id); }, 0); return; }
      lastTap = { id: id, t: now };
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
      drag.started = true; lastTap = null;
      store.checkpoint();
      wrap.classList.add('is-dragging');
    }
    if (drag.mode === 'resize') {
      resizeTo(it, p, snap, e.shiftKey);
      renderItems(); renderSelection(); drawGuides(it);
      return;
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

  /* corner resize: the dragged corner follows the pointer, the opposite corner is anchored */
  function resizeTo(it, p, snap, keepRatio) {
    var a = (it.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), room = store.state.room;
    var dx = p.x - drag.ox, dy = p.y - drag.oy;
    var lx = dx * c + dy * s - drag.gx, ly = -dx * s + dy * c - drag.gy;   /* dragged corner in the piece's local frame */
    var w = (lx - drag.fx) * drag.sx, d = (ly - drag.fy) * drag.sy;
    var step = snap ? 3 : 1, maxW = Math.max(room.width, room.length);
    w = U.clamp(Math.round(w / step) * step, MIN_SIZE, maxW);
    d = U.clamp(Math.round(d / step) * step, MIN_SIZE, maxW);
    if (keepRatio) { if (w / d > drag.ratio) d = Math.max(MIN_SIZE, Math.round(w / drag.ratio)); else w = Math.max(MIN_SIZE, Math.round(d * drag.ratio)); }
    var mx = drag.fx + drag.sx * w / 2, my = drag.fy + drag.sy * d / 2;   /* new center, local frame */
    it.x = drag.ox + mx * c - my * s; it.y = drag.oy + mx * s + my * c;
    var base = def(it);
    if (w === base.w && d === base.d) { delete it.w; delete it.d; } else { it.w = w; it.d = d; }
    clampItem(it);
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var was = drag; drag = null;
    wrap.classList.remove('is-dragging');
    drawGuides(null);
    try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (was.started) { store.persist(); store.emit('items'); }
    if (was.started && was.mode === 'resize') { var z = size(was.it); U.toast(label(was.it) + ' resized to ' + U.ftin(z.w) + ' x ' + U.ftin(z.d)); }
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

  function surface() { return RC.walls && RC.walls.active() ? document.getElementById('wallWrap') : wrap; }
  function overPlan(cx, cy) {
    var r = surface().getBoundingClientRect();
    return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
  }

  function paletteMove(e) {
    if (!pdrag || e.pointerId !== pdrag.pid) return;
    if (!pdrag.active) {
      if (Math.hypot(e.clientX - pdrag.sx, e.clientY - pdrag.sy) < 7) return;
      pdrag.active = true;
      var d = C.byType[pdrag.type], k = pxPerInch();
      var gw = Math.max(44, d.w * k), gh = Math.max(44, (d.wall ? d.h : d.d) * k);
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
    surface().classList.toggle('drop-active', over);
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
    wrap.classList.remove('drop-active'); document.getElementById('wallWrap').classList.remove('drop-active');
    if (!cancelled && overPlan(e.clientX, e.clientY)) {
      if (C.byType[pd.type].wall || RC.walls.active()) { P.addItem(pd.type); return; }
      var p = toSvg(e.clientX, e.clientY);
      P.addItem(pd.type, p.x, p.y);
    }
  }

  /* ---------- keyboard ---------- */
  function onKey(e) {
    if (U.isTyping(e) || !selectedId) return;
    if (RC.walls && RC.walls.active()) return;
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
      ctx.fillText('Design Desk  |  Demo furniture shown for illustration', 24, H - 18);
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
        if (a === 'reset') P.resetSize(selectedId);
      });
    });
    var nm = document.getElementById('selName'), nameStarted = false, nameBefore = '';
    nm.addEventListener('focus', function () { nameStarted = false; nameBefore = nm.value; });
    nm.addEventListener('input', function () {
      var id = nm.getAttribute('data-for'); if (!id) return;
      P.rename(id, nm.value, !nameStarted); nameStarted = true;
    });
    nm.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); nm.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (nameStarted) P.rename(nm.getAttribute('data-for'), nameBefore, false); nm.blur(); }
    });
    nm.addEventListener('blur', function () {
      var id = nm.getAttribute('data-for'), it = id && findItem(id);
      if (it) nm.value = label(it);
      if (nameStarted && it) U.toast(it.label ? 'Renamed to ' + it.label : 'Name reset to ' + def(it).name);
      nameStarted = false;
    });
    svg.addEventListener('dblclick', function (e) {
      var g = e.target.closest && e.target.closest('.item');
      if (g) { e.preventDefault(); P.editLabel(g.getAttribute('data-id')); }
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
