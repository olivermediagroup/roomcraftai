/* Design Desk: wall elevations. Each wall is drawn head-on, to scale, in inches.
   Wall pieces (art, TVs, screens, shelves) store: wall (N, E, S, W), x (center along the wall,
   measured from the viewer's left), y (center height off the floor), optional w and h. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var W = (RC.walls = {});

  var WALLS = [
    { id: 'N', name: 'North wall' }, { id: 'E', name: 'East wall' },
    { id: 'S', name: 'South wall' }, { id: 'W', name: 'West wall' }
  ];
  var EYE = 57, NEAR = 30, MIN = 3;
  W.list = WALLS;
  W.name = function (id) { for (var i = 0; i < WALLS.length; i++) if (WALLS[i].id === id) return WALLS[i].name; return 'Wall'; };

  function def(it) { return C.byType[it.type]; }
  function size(it) { var d = def(it); return { w: it.w || d.w, h: it.h || d.h }; }
  W.size = size;
  function wallLen(s, wall) { return wall === 'N' || wall === 'S' ? s.room.width : s.room.length; }
  W.len = wallLen;
  function label(it) { return (it.label && String(it.label).trim()) || def(it).name; }
  W.label = label;
  function isScreen(d) { return d.art === 'tv' || d.art === 'screen'; }
  function keepsRatio(d) { return ['tv', 'screen', 'roundmirror', 'frame', 'canvas'].indexOf(d.art) > -1; }

  /* floor pieces near a wall, projected onto it: u1..u2 along the wall, h tall */
  W.project = function (s, wall) {
    var R = s.room, out = [];
    s.items.forEach(function (it) {
      var d = def(it); if (!d || d.layer === 0 || d.overhead) return;
      var z = RC.planner.size(it), a = (it.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
      var hx = (z.w * c + z.d * sn) / 2, hy = (z.w * sn + z.d * c) / 2;
      var x1 = it.x - hx, x2 = it.x + hx, y1 = it.y - hy, y2 = it.y + hy, dist, u1, u2;
      if (wall === 'N') { dist = y1; u1 = x1; u2 = x2; }
      else if (wall === 'E') { dist = R.width - x2; u1 = y1; u2 = y2; }
      else if (wall === 'S') { dist = R.length - y2; u1 = R.width - x2; u2 = R.width - x1; }
      else { dist = x1; u1 = R.length - y2; u2 = R.length - y1; }
      if (dist > NEAR) return;
      out.push({ it: it, d: d, u1: u1, u2: u2, h: it.h || d.h || 30, dist: Math.max(0, dist) });
    });
    return out.sort(function (a, b) { return b.dist - a.dist; });
  };

  /* a product photo stands in for the drawn shape, sitting on the floor and scaled to the piece's real size */
  function photoOf(d) { return d && d.photo ? RC.assets.resolveSrc(d.photo) : ''; }
  W.photoOf = photoOf;
  function silhouette(p, H, col) {
    var w = p.u2 - p.u1, x = p.u1, h = p.h, y = H - h, k = p.d.art, op = (0.78 - Math.min(p.dist, NEAR) / NEAR * 0.35).toFixed(2);
    var src = photoOf(p.d);
    if (src) return '<g class="wv-sil wv-photo" opacity="' + Math.min(1, Number(op) + 0.2).toFixed(2) + '"><image href="' + U.esc(src) + '" x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" preserveAspectRatio="xMidYMax meet"/></g>';
    var fill = U.mix(col, '#FFFFFF', 0.18), stroke = U.shade(col, -0.3), out = '<g class="wv-sil" opacity="' + op + '">';
    if (k === 'floorlamp') {
      out += '<line x1="' + (x + w / 2) + '" y1="' + (H - 1) + '" x2="' + (x + w / 2) + '" y2="' + (y + 10) + '" stroke="' + stroke + '" stroke-width="1.2"/>' +
        '<ellipse cx="' + (x + w / 2) + '" cy="' + (H - 0.8) + '" rx="' + (w * 0.4) + '" ry="1" fill="' + stroke + '"/>' +
        '<path d="M' + (x + w * 0.15) + ' ' + (y + 11) + 'L' + (x + w * 0.3) + ' ' + y + 'H' + (x + w * 0.7) + 'L' + (x + w * 0.85) + ' ' + (y + 11) + 'Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="0.5"/>';
    } else if (k === 'plant' || k === 'succulent') {
      var pot = Math.min(14, h * 0.25);
      out += '<path d="M' + (x + w * 0.3) + ' ' + (H - pot) + 'H' + (x + w * 0.7) + 'L' + (x + w * 0.64) + ' ' + H + 'H' + (x + w * 0.36) + 'Z" fill="#C4A58A" stroke="' + U.shade('#C4A58A', -0.3) + '" stroke-width="0.5"/>' +
        '<ellipse cx="' + (x + w / 2) + '" cy="' + (y + (h - pot) / 2) + '" rx="' + (w / 2) + '" ry="' + ((h - pot) / 2) + '" fill="' + U.mix(col, '#FFFFFF', 0.1) + '" stroke="' + stroke + '" stroke-width="0.5"/>';
    } else {
      out += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="' + Math.min(4, h / 5).toFixed(2) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="0.6"/>';
      if (h > 12) out += '<rect x="' + (x + 2).toFixed(2) + '" y="' + (H - 3) + '" width="' + Math.max(0, w - 4).toFixed(2) + '" height="3" fill="' + stroke + '" opacity="0.35"/>';
    }
    return out + '</g>';
  }

  /* pure render: used by the live view and the design book */
  W.svg = function (s, wall, opt) {
    opt = opt || {};
    var L = wallLen(s, wall), H = s.room.height, fs = U.clamp(Math.max(L, H) / 34, 3, 8), M = fs * 4.6, side = fs * 1.2;
    var K = (opt.uid || 'live') + '-' + wall; /* ids must be unique per drawing: a hidden copy would break filters */
    var col = s.colors.wall, dk = U.shade(col, -0.22), floorTone = s.colors.floorTone;
    var html = '<svg xmlns="http://www.w3.org/2000/svg" class="' + (opt.cls || 'wall-svg') + '" viewBox="' + [-M, -M, L + M * 1.6, H + M * 1.8].map(function (v) { return v.toFixed(2); }).join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + W.name(wall) + ' elevation">';
    html += '<defs><linearGradient id="wvShade-' + K + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.10"/><stop offset="0.35" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="wvSide-' + K + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.12"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<filter id="wvDrop-' + K + '" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="0.9" stdDeviation="0.9" flood-color="#2A1E14" flood-opacity="0.3"/></filter></defs>';
    /* dimension: wall length on top, ceiling on the left */
    var dy = -fs * 2.2;
    html += '<g class="wv-dim" font-size="' + fs.toFixed(2) + '"><line x1="0" y1="' + dy + '" x2="' + L + '" y2="' + dy + '"/><line x1="0" y1="' + (dy - fs * 0.5) + '" x2="0" y2="' + (dy + fs * 0.5) + '"/><line x1="' + L + '" y1="' + (dy - fs * 0.5) + '" x2="' + L + '" y2="' + (dy + fs * 0.5) + '"/>' +
      '<rect x="' + (L / 2 - fs * 2.6) + '" y="' + (dy - fs * 0.75) + '" width="' + fs * 5.2 + '" height="' + fs * 1.5 + '" rx="' + fs * 0.75 + '" class="wv-dim-bg"/><text x="' + L / 2 + '" y="' + dy + '" dy="0.35em" text-anchor="middle">' + U.ft(L) + '</text>';
    var dx = -fs * 2.2;
    html += '<line x1="' + dx + '" y1="0" x2="' + dx + '" y2="' + H + '"/><line x1="' + (dx - fs * 0.5) + '" y1="0" x2="' + (dx + fs * 0.5) + '" y2="0"/><line x1="' + (dx - fs * 0.5) + '" y1="' + H + '" x2="' + (dx + fs * 0.5) + '" y2="' + H + '"/>' +
      '<g transform="translate(' + dx + ' ' + H / 2 + ') rotate(-90)"><rect x="' + (-fs * 2.6) + '" y="' + (-fs * 0.75) + '" width="' + fs * 5.2 + '" height="' + fs * 1.5 + '" rx="' + fs * 0.75 + '" class="wv-dim-bg"/><text dy="0.35em" text-anchor="middle">' + U.ft(H) + '</text></g></g>';
    /* wall, ceiling, floor, side returns */
    html += '<rect x="' + (-side) + '" y="' + (-side * 0.6) + '" width="' + (L + side * 2) + '" height="' + (H + side * 0.6 + fs * 1.4) + '" rx="1.5" fill="' + U.shade(col, -0.08) + '" class="wv-frame"/>';
    html += '<rect class="wv-wall" x="0" y="0" width="' + L + '" height="' + H + '" fill="' + col + '" stroke="' + dk + '" stroke-width="0.5"/>';
    html += '<rect x="0" y="0" width="' + L + '" height="' + H + '" fill="url(#wvShade-' + K + ')" pointer-events="none"/>';
    html += '<rect x="0" y="0" width="' + Math.min(14, L / 10) + '" height="' + H + '" fill="url(#wvSide-' + K + ')" pointer-events="none"/>';
    html += '<rect x="' + (L - Math.min(14, L / 10)) + '" y="0" width="' + Math.min(14, L / 10) + '" height="' + H + '" fill="url(#wvSide-' + K + ')" transform="rotate(180 ' + (L - Math.min(14, L / 10) / 2) + ' ' + H / 2 + ')" pointer-events="none"/>';
    html += '<rect x="0" y="' + (H - 4) + '" width="' + L + '" height="4" fill="' + U.mix(col, '#FFFFFF', 0.55) + '" stroke="' + dk + '" stroke-width="0.3" pointer-events="none"/>';
    html += '<rect x="' + (-side) + '" y="' + H + '" width="' + (L + side * 2) + '" height="' + (fs * 1.4) + '" fill="' + floorTone + '" stroke="' + U.shade(floorTone, -0.25) + '" stroke-width="0.4"/>';
    if (opt.grid) html += '<g class="wv-grid" pointer-events="none">' + (function () { var g = ''; for (var x = 12; x < L; x += 12) g += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '"/>'; for (var y = 12; y < H; y += 12) g += '<line x1="0" y1="' + (H - y) + '" x2="' + L + '" y2="' + (H - y) + '"/>'; return g; })() + '</g>';
    /* eye level guide */
    if (opt.guides !== false && H > EYE + 6) {
      var ew = fs * 0.72 * 0.56 * 23 + fs * 1.2, ex = L - fs * 0.5 - ew, ey = H - EYE - fs * 1.75;
      html += '<g class="wv-eye" pointer-events="none"><line x1="0" y1="' + (H - EYE) + '" x2="' + L + '" y2="' + (H - EYE) + '"/><rect x="' + ex.toFixed(2) + '" y="' + ey.toFixed(2) + '" width="' + ew.toFixed(2) + '" height="' + (fs * 1.25).toFixed(2) + '" rx="' + (fs * 0.62).toFixed(2) + '"/><text x="' + (ex + ew / 2).toFixed(2) + '" y="' + (ey + fs * 0.625).toFixed(2) + '" dy="0.35em" text-anchor="middle" font-size="' + (fs * 0.72).toFixed(2) + '">57 in eye level for art</text></g>';
    }
    /* furniture against this wall */
    var sil = W.project(s, wall);
    html += '<g class="wv-floor" pointer-events="none">' + sil.map(function (p) { return silhouette(p, H, p.it.color || p.d.color); }).join('') + '</g>';
    if (opt.labels) html += '<g class="wv-sil-labels" pointer-events="none" font-size="' + (fs * 0.66).toFixed(2) + '">' + sil.map(function (p) { return '<text x="' + ((p.u1 + p.u2) / 2).toFixed(2) + '" y="' + (H - p.h / 2).toFixed(2) + '" dy="0.35em" text-anchor="middle">' + U.esc(RC.planner.label(p.it)) + '</text>'; }).join('') + '</g>';
    /* wall pieces */
    var pieces = (s.walls || []).filter(function (it) { return it.wall === wall; });
    html += '<g class="wv-items">' + pieces.map(function (it) {
      var d = def(it), z = size(it), x = it.x - z.w / 2, y = H - it.y - z.h / 2;
      return '<g class="wv-item' + (it.id === opt.selectedId ? ' is-selected' : '') + '" data-wid="' + it.id + '" transform="translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')" tabindex="' + (opt.interactive ? 0 : -1) + '" role="button" aria-label="' + U.esc(label(it)) + '">' +
        '<rect class="hit" x="-1" y="-1" width="' + (z.w + 2) + '" height="' + (z.h + 2) + '" fill="transparent"/>' +
        (photoOf(d) ? '<image href="' + U.esc(photoOf(d)) + '" x="0" y="0" width="' + z.w + '" height="' + z.h + '" preserveAspectRatio="xMidYMid meet"/>' : '<g filter="url(#wvDrop-' + K + ')">' + C.art(it.type, z.w, z.h, it.color || d.color) + '</g>') + '</g>';
    }).join('') + '</g>';
    if (opt.labels || opt.book) {
      html += '<g class="wv-labels" pointer-events="none" font-size="' + (fs * 0.68).toFixed(2) + '">' + pieces.map(function (it) {
        var z = size(it); return '<text x="' + it.x.toFixed(2) + '" y="' + (H - it.y + z.h / 2 + fs * 0.9).toFixed(2) + '" text-anchor="middle">' + U.esc(label(it)) + '</text>';
      }).join('') + '</g>';
    }
    if (!pieces.length && !opt.book) {
      html += '<text class="wv-empty" x="' + L / 2 + '" y="' + (H * 0.38) + '" text-anchor="middle" font-size="' + (fs * 1.1).toFixed(2) + '">Add art, a TV, or shelves from the Wall category</text>';
    }
    html += '<g class="wv-sel"></g><g class="wv-guide" pointer-events="none"></g>';
    return html + '</svg>';
  };

  /* ---------- live view ---------- */
  var host, svg, selectedId = null, drag = null;

  function state() { return store.state; }
  function curWall() { return state().ui.wall || 'N'; }
  function find(id) { var l = state().walls || []; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  W.find = find;
  W.active = function () { return state().ui.mode === 'walls'; };
  W.selected = function () { return selectedId; };

  function clamp(it) {
    var s = state(), L = wallLen(s, it.wall), H = s.room.height, z = size(it), d = def(it);
    it.x = z.w >= L ? L / 2 : U.clamp(it.x, z.w / 2, L - z.w / 2);
    it.y = d.type === 'doorway' ? z.h / 2 : (z.h >= H ? H / 2 : U.clamp(it.y, z.h / 2, H - z.h / 2));
  }
  W.clampAll = function () { (state().walls || []).forEach(clamp); };

  function toSvg(cx, cy) {
    var pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    var m = svg.getScreenCTM(); return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  }

  W.setMode = function (mode, wall) {
    store.update(function (s) { s.ui.mode = mode; if (wall) s.ui.wall = wall; }, { reason: 'ui', history: false });
  };
  W.select = function (id) { selectedId = id; W.render(); };

  W.add = function (type, wall, x, y) {
    var d = C.byType[type], s = state();
    wall = wall || curWall();
    var L = wallLen(s, wall), H = s.room.height;
    var y0 = d.y;
    if (isScreen(d)) {
      /* center screens over a console if one is on this wall */
      var under = W.project(s, wall).filter(function (p) { return p.d.type === 'media' || p.d.type === 'avrack'; })[0];
      if (under && x == null) { x = (under.u1 + under.u2) / 2; y0 = Math.max(d.y, under.h + 8 + d.h / 2); }
    }
    var it = { id: U.uid('wl'), type: type, wall: wall, x: x == null ? L / 2 + (s.walls.filter(function (w) { return w.wall === wall; }).length % 4) * 6 : x, y: y == null ? Math.min(y0, H - d.h / 2 - 2) : y, color: null };
    clamp(it);
    selectedId = it.id;
    store.update(function (st) { st.walls.push(it); if (st.ui.mode !== '3d') st.ui.mode = 'walls'; st.ui.wall = wall; st.ui.sample = false; }, { reason: 'items' });
    U.toast(d.name + ' added to the ' + W.name(wall).toLowerCase() + (d.price ? ' at ' + U.money(RC.budget.unitPrice(type)) : ''));
    return it;
  };
  W.remove = function (id) {
    if (selectedId === id) selectedId = null;
    store.update(function (s) { s.walls = s.walls.filter(function (x) { return x.id !== id; }); }, { reason: 'items' });
  };
  W.duplicate = function (id) {
    var it = find(id); if (!it) return;
    var copy = Object.assign({}, it, { id: U.uid('wl'), x: it.x + size(it).w + 4 });
    clamp(copy); selectedId = copy.id;
    store.update(function (s) { s.walls.push(copy); }, { reason: 'items' });
  };
  W.center = function (id) {
    var it = find(id); if (!it) return;
    store.update(function (s) { it.x = wallLen(s, it.wall) / 2; clamp(it); }, { reason: 'items' });
    U.toast(label(it) + ' centered on the wall');
  };
  W.rename = function (id, text, history) {
    var it = find(id); if (!it) return;
    var v = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    store.update(function () { if (v && v !== def(it).name) it.label = v; else delete it.label; }, { reason: 'items', history: history });
  };
  W.recolor = function (id, color, history) {
    var it = find(id); if (!it) return;
    store.update(function () { it.color = color; }, { reason: 'items', history: history });
  };
  /* live move used by the 3D view while dragging: no history, no redraw */
  W.place = function (id, x, y) {
    var it = find(id); if (!it) return null;
    if (state().ui.snap) {
      var L = wallLen(state(), it.wall);
      x = Math.round(x); y = Math.round(y);
      if (Math.abs(x - L / 2) < 3) x = L / 2;
      if (!isScreen(def(it)) && Math.abs(y - EYE) < 2.5) y = EYE;
    }
    it.x = x; it.y = y; clamp(it);
    return it;
  };
  W.keepsRatio = function (it) { return keepsRatio(def(it)); };
  /* live resize used by the 3D view */
  W.setBox = function (id, x, y, w, h) {
    var it = find(id); if (!it) return null;
    var d = def(it), s = state(), L = wallLen(s, it.wall), H = s.room.height;
    w = U.clamp(w, MIN, L); h = U.clamp(h, d.art === 'shelf' || d.art === 'soundbar' ? 1 : MIN, H);
    it.w = Math.round(w * 10) / 10; it.h = Math.round(h * 10) / 10;
    if (Math.abs(it.w - d.w) < 0.3 && Math.abs(it.h - d.h) < 0.3) { delete it.w; delete it.h; }
    it.x = x; it.y = y; clamp(it);
    return it;
  };
  W.nudge = function (id, dx, dy) {
    var it = find(id); if (!it) return;
    store.update(function () { it.x += dx; it.y += dy; clamp(it); }, { reason: 'items' });
  };

  /* what is below a wall piece: the gap to the furniture under it */
  function below(s, it) {
    var z = size(it), a = it.x - z.w / 2, b = it.x + z.w / 2, best = null;
    W.project(s, it.wall).forEach(function (p) {
      if (p.u2 <= a || p.u1 >= b) return;
      if (p.h >= it.y - z.h / 2) return;
      if (!best || p.h > best.h) best = p;
    });
    return best;
  }
  W.below = below;

  function renderSelection() {
    var g = svg.querySelector('.wv-sel'), guide = svg.querySelector('.wv-guide'), it = selectedId && find(selectedId), s = state();
    if (!it || it.wall !== curWall()) { if (g) g.innerHTML = ''; if (guide) guide.innerHTML = ''; updateBar(null); return; }
    var z = size(it), H = s.room.height, x = it.x - z.w / 2, y = H - it.y - z.h / 2, fs = U.clamp(Math.max(wallLen(s, it.wall), H) / 34, 3, 8), p = 1.5;
    var html = '<rect class="sel-box" x="' + (x - p) + '" y="' + (y - p) + '" width="' + (z.w + p * 2) + '" height="' + (z.h + p * 2) + '" rx="1"/>';
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (k) {
      var cx = it.x + k[0] * (z.w / 2 + p), cy = H - it.y + k[1] * (z.h / 2 + p), cur = (k[0] * k[1] > 0) ? 'nwse' : 'nesw';
      html += '<g class="rs-handle" data-whandle="1" data-sx="' + k[0] + '" data-sy="' + k[1] + '" style="--rs-cursor:' + cur + '-resize"><circle class="rs-hit" cx="' + cx + '" cy="' + cy + '" r="' + (fs * 1.2) + '"/><circle class="sel-corner" cx="' + cx + '" cy="' + cy + '" r="' + (fs * 0.4) + '"/></g>';
    });
    g.innerHTML = html;
    /* height guide from the floor to the center, and the gap above furniture */
    var gx = x + z.w + fs * 1.6, b = below(s, it), gl = '';
    if (gx > wallLen(s, it.wall) - fs) gx = x - fs * 1.6;
    gl += '<line class="wv-hline" x1="' + gx + '" y1="' + H + '" x2="' + gx + '" y2="' + (H - it.y) + '"/><circle cx="' + gx + '" cy="' + (H - it.y) + '" r="' + fs * 0.25 + '" class="wv-hdot"/>' +
      '<g transform="translate(' + gx + ' ' + (H - it.y / 2) + ')"><rect x="' + (-fs * 2.4) + '" y="' + (-fs * 0.7) + '" width="' + fs * 4.8 + '" height="' + fs * 1.4 + '" rx="' + fs * 0.7 + '" class="wv-tag"/><text dy="0.35em" text-anchor="middle" font-size="' + (fs * 0.7).toFixed(2) + '" class="wv-tag-text">' + U.ftin(Math.round(it.y)) + '</text></g>';
    if (b) {
      var top = H - b.h, bot = H - (it.y - z.h / 2), mx = it.x;
      gl += '<line class="wv-gap" x1="' + mx + '" y1="' + top + '" x2="' + mx + '" y2="' + bot + '"/>' +
        '<text x="' + (mx + fs * 0.6) + '" y="' + ((top + bot) / 2) + '" dy="0.35em" font-size="' + (fs * 0.66).toFixed(2) + '" class="wv-gap-text">' + U.ftin(Math.round(it.y - z.h / 2 - b.h)) + ' gap</text>';
    }
    guide.innerHTML = gl;
    updateBar(it);
  }

  function updateBar(it) {
    var bar = document.getElementById('wallbar');
    if (!bar) return;
    if (!it || !(W.active() || state().ui.mode === '3d')) { bar.hidden = true; return; }
    var d = def(it), z = size(it), s = state(), b = below(s, it), tips = [];
    bar.hidden = false;
    document.getElementById('wbThumb').innerHTML = C.thumb(it.type, it.color || d.color);
    var nm = document.getElementById('wbName');
    nm.placeholder = d.name;
    if (document.activeElement !== nm || nm.getAttribute('data-for') !== it.id) { nm.value = label(it); nm.setAttribute('data-for', it.id); }
    var bottom = it.y - z.h / 2;
    if (isScreen(d)) tips.push('Center ' + U.ftin(Math.round(it.y)) + ' (seated eye level is about 40 to 44 in)');
    else if (d.type !== 'doorway' && d.type !== 'window') tips.push('Center ' + U.ftin(Math.round(it.y)) + (Math.abs(it.y - EYE) <= 3 ? ', at eye level' : ''));
    if (b) tips.push(U.ftin(Math.round(bottom - b.h)) + ' above ' + RC.planner.label(b.it));
    document.getElementById('wbMeta').textContent = U.ftin(z.w) + ' x ' + U.ftin(z.h) + '  |  ' + (d.ref ? 'Reference' : U.money(RC.budget.unitPrice(it.type))) + (tips.length ? '  |  ' + tips.join(', ') : '');
    var chip = document.getElementById('wbColorWrap');
    chip.hidden = !d.colorable;
    if (d.colorable) { var col = it.color || d.color; document.getElementById('wbColor').value = U.normHex(col).toLowerCase(); document.getElementById('wbColorDot').style.background = col; }
  }

  W.render = function () {
    if (!host) return;
    var s = state(), on = W.active();
    document.getElementById('app').classList.toggle('is-walls', on);
    U.$$('[data-mode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === (s.ui.mode === 'walls' || s.ui.mode === '3d' ? s.ui.mode : 'plan'))); });
    U.$$('[data-wall]', document.getElementById('wallPicker')).forEach(function (b) {
      var w = b.getAttribute('data-wall'), n = (s.walls || []).filter(function (x) { return x.wall === w; }).length;
      b.setAttribute('aria-pressed', String(w === curWall()));
      b.querySelector('em').textContent = n ? n : '';
    });
    if (!on) { updateBar(s.ui.mode === '3d' && selectedId ? find(selectedId) : null); return; }
    if (selectedId && !find(selectedId)) selectedId = null;
    host.innerHTML = W.svg(s, curWall(), { interactive: true, selectedId: selectedId, grid: s.ui.grid, labels: s.ui.labels, cls: 'wall-svg' });
    svg = host.querySelector('svg');
    svg.setAttribute('tabindex', '-1');
    document.getElementById('wallCaption').textContent = W.name(curWall()) + ', ' + U.ft(wallLen(s, curWall())) + ' wide. Viewed from inside the room.';
    renderSelection();
  };

  /* ---------- pointer interactions ---------- */
  function onDown(e) {
    if (drag || (e.button != null && e.button > 0)) return;
    var rs = e.target.closest('[data-whandle]'), g = e.target.closest('.wv-item'), p = toSvg(e.clientX, e.clientY), H = state().room.height;
    if (rs && selectedId) {
      var it0 = find(selectedId), z0 = size(it0), sx = Number(rs.getAttribute('data-sx')), sy = Number(rs.getAttribute('data-sy'));
      drag = { mode: 'resize', it: it0, pid: e.pointerId, started: false, cx: e.clientX, cy: e.clientY, sx: sx, sy: sy,
        fx: it0.x - sx * z0.w / 2, fy: it0.y + sy * z0.h / 2, ratio: z0.w / z0.h };
    } else if (g) {
      var id = g.getAttribute('data-wid'), it = find(id);
      if (!it) return;
      if (selectedId !== id) { selectedId = id; renderSelection(); U.$$('.wv-item', svg).forEach(function (n) { n.classList.toggle('is-selected', n.getAttribute('data-wid') === id); }); }
      drag = { mode: 'move', it: it, pid: e.pointerId, started: false, cx: e.clientX, cy: e.clientY, sx: p.x, sy: H - p.y, ox: it.x, oy: it.y };
    } else {
      if (selectedId) { selectedId = null; W.render(); }
      return;
    }
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var s = state(), H = s.room.height, L = wallLen(s, drag.it.wall), p = toSvg(e.clientX, e.clientY), py = H - p.y, snapOn = s.ui.snap;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 3) return;
      drag.started = true; store.checkpoint();
    }
    var it = drag.it, d = def(it);
    if (drag.mode === 'move') {
      var nx = drag.ox + (p.x - drag.sx), ny = drag.oy + (py - drag.sy);
      if (snapOn) {
        nx = Math.round(nx); ny = Math.round(ny);
        if (Math.abs(nx - L / 2) < 3) nx = L / 2;
        if (!isScreen(d) && Math.abs(ny - EYE) < 2.5) ny = EYE;
        (s.walls || []).forEach(function (o) { if (o !== it && o.wall === it.wall) { if (Math.abs(nx - o.x) < 2) nx = o.x; if (Math.abs(ny - o.y) < 2) ny = o.y; } });
      }
      it.x = nx; it.y = ny; clamp(it);
    } else {
      var w = Math.abs(p.x - drag.fx), h = Math.abs(py - drag.fy);
      if (keepsRatio(d) || e.shiftKey) { if (w / h > drag.ratio) h = w / drag.ratio; else w = h * drag.ratio; }
      if (snapOn && !keepsRatio(d)) { w = Math.round(w); h = Math.round(h); }
      w = U.clamp(w, MIN, L); h = U.clamp(h, d.art === 'shelf' || d.art === 'soundbar' ? 1 : MIN, H);
      it.w = Math.round(w * 10) / 10; it.h = Math.round(h * 10) / 10;
      it.x = drag.fx + drag.sx * w / 2; it.y = drag.fy - drag.sy * h / 2;
      if (Math.abs(it.w - d.w) < 0.3 && Math.abs(it.h - d.h) < 0.3) { delete it.w; delete it.h; }
      clamp(it);
    }
    var z = size(it), node = svg.querySelector('[data-wid="' + it.id + '"]');
    if (drag.mode === 'move' && node) node.setAttribute('transform', 'translate(' + (it.x - z.w / 2).toFixed(2) + ' ' + (H - it.y - z.h / 2).toFixed(2) + ')');
    else W.render();
    renderSelection();
  }
  function onUp(e) {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.pid)) return;
    var was = drag; drag = null;
    if (was.started) {
      store.persist(); store.emit('items');
      if (was.mode === 'resize') { var z = size(was.it); U.toast(label(was.it) + ' resized to ' + U.ftin(z.w) + ' x ' + U.ftin(z.h)); }
    }
  }

  function onKey(e) {
    if (U.isTyping(e) || !selectedId || !(W.active() || state().ui.mode === '3d')) return;
    if (!document.getElementById('app').matches('[data-view="design"]') || document.querySelector('dialog[open]')) return;
    var step = e.shiftKey ? 12 : 1, k = e.key;
    if (k === 'ArrowLeft') W.nudge(selectedId, -step, 0);
    else if (k === 'ArrowRight') W.nudge(selectedId, step, 0);
    else if (k === 'ArrowUp') W.nudge(selectedId, 0, step);
    else if (k === 'ArrowDown') W.nudge(selectedId, 0, -step);
    else if (k === 'Delete' || k === 'Backspace') W.remove(selectedId);
    else if (k === 'Escape') { selectedId = null; W.render(); return; }
    else return;
    e.preventDefault();
  }

  W.init = function () {
    host = document.getElementById('wallView');
    host.addEventListener('pointerdown', function (e) { if (svg && svg.contains(e.target)) onDown(e); });
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
    host.addEventListener('lostpointercapture', onUp);
    host.addEventListener('dblclick', function (e) {
      var g = e.target.closest && e.target.closest('.wv-item');
      if (g) { var nm = document.getElementById('wbName'); selectedId = g.getAttribute('data-wid'); renderSelection(); nm.focus(); nm.select(); }
    });
    document.addEventListener('keydown', onKey);
    U.$$('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { W.setMode(b.getAttribute('data-mode')); }); });
    document.getElementById('wallPicker').addEventListener('click', function (e) {
      var b = e.target.closest('[data-wall]'); if (!b) return;
      if (selectedId) { var it = find(selectedId); if (it && it.wall !== b.getAttribute('data-wall')) selectedId = null; }
      W.setMode('walls', b.getAttribute('data-wall'));
    });
    U.$$('#wallbar [data-wsel]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!selectedId) return;
        var a = b.getAttribute('data-wsel');
        if (a === 'center') W.center(selectedId);
        if (a === 'dup') W.duplicate(selectedId);
        if (a === 'del') W.remove(selectedId);
      });
    });
    var ci = document.getElementById('wbColor'), cStarted = false;
    ci.addEventListener('input', function () { if (selectedId) { W.recolor(selectedId, ci.value, !cStarted); cStarted = true; } });
    ci.addEventListener('change', function () { cStarted = false; });
    var nm = document.getElementById('wbName'), nStarted = false, before = '';
    nm.addEventListener('focus', function () { nStarted = false; before = nm.value; });
    nm.addEventListener('input', function () { var id = nm.getAttribute('data-for'); if (id) { W.rename(id, nm.value, !nStarted); nStarted = true; } });
    nm.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); nm.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (nStarted) W.rename(nm.getAttribute('data-for'), before, false); nm.blur(); }
    });
    nm.addEventListener('blur', function () { var it = find(nm.getAttribute('data-for')); if (it) nm.value = label(it); nStarted = false; });

    store.subscribe(function (s, reason) {
      if (reason === 'mood' || reason === 'book') return;
      if (reason === 'replace') selectedId = null;
      if (reason === 'room') W.clampAll();
      W.render();
    });
    W.render();
  };
})();
