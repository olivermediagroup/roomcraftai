/* Design Desk: design book. A printable set of pages covering every room in the project. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var B = (RC.book = {});

  function label(it) { return (it.label && String(it.label).trim()) || C.byType[it.type].name; }

  /* static floor plan for any room, independent of the live planner */
  function planSvg(s) {
    var W = s.room.width, L = s.room.length, maxD = Math.max(W, L), T = U.clamp(maxD / 36, 4.5, 8), fs = U.clamp(maxD / 40, 3.2, 9), M = T + fs * 3.2;
    var pid = 'bk-floor-' + s.id, wall = s.colors.wall, dk = U.shade(wall, -0.22);
    var out = '<svg xmlns="http://www.w3.org/2000/svg" class="book-plan" viewBox="' + [-M, -M, W + M * 2, L + M * 2].map(function (v) { return v.toFixed(2); }).join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Floor plan of ' + U.esc(s.room.name) + '">';
    out += '<defs>' + C.floorPattern(pid, s.colors.floor, s.colors.floorTone) + '</defs>';
    var dy = -T - fs * 1.6, dx = -T - fs * 1.6;
    out += '<g class="bk-dim" font-size="' + fs.toFixed(2) + '"><line x1="0" y1="' + dy + '" x2="' + W + '" y2="' + dy + '"/><text x="' + W / 2 + '" y="' + (dy - fs * 0.5) + '" text-anchor="middle">' + U.ft(W) + '</text>' +
      '<line x1="' + dx + '" y1="0" x2="' + dx + '" y2="' + L + '"/><text transform="translate(' + (dx - fs * 0.5) + ' ' + L / 2 + ') rotate(-90)" text-anchor="middle">' + U.ft(L) + '</text></g>';
    out += '<rect x="' + (-T) + '" y="' + (-T) + '" width="' + (W + T * 2) + '" height="' + (L + T * 2) + '" rx="1" fill="' + wall + '" stroke="' + dk + '" stroke-width="0.6"/>';
    out += '<rect x="0" y="0" width="' + W + '" height="' + L + '" fill="url(#' + pid + ')" stroke="' + dk + '" stroke-opacity="0.5" stroke-width="0.5"/>';
    (s.walls || []).forEach(function (it) {
      var d = C.byType[it.type], z = RC.walls.size(it), a = it.x - z.w / 2, t = T * 0.62, o = (T - t) / 2, x, y, w, h;
      if (it.wall === 'N') { x = a; y = -T + o; w = z.w; h = t; } else if (it.wall === 'S') { x = W - a - z.w; y = L + o; w = z.w; h = t; }
      else if (it.wall === 'E') { x = W + o; y = a; w = t; h = z.w; } else { x = -T + o; y = L - a - z.w; w = t; h = z.w; }
      var fill = d.art === 'tv' || d.art === 'screen' ? '#1C2230' : d.type === 'window' ? '#CFE0E8' : d.type === 'doorway' ? '#FFFFFF' : (it.color || d.color);
      out += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="' + (t / 3).toFixed(2) + '" fill="' + fill + '" stroke="rgba(0,0,0,.25)" stroke-width="0.3"/>';
    });
    var items = s.items.slice().sort(function (a, b) { return C.byType[a.type].layer - C.byType[b.type].layer; });
    items.forEach(function (it) {
      var z = RC.planner.size(it);
      out += '<g transform="translate(' + it.x.toFixed(2) + ' ' + it.y.toFixed(2) + ') rotate(' + (it.rot || 0) + ')"><g transform="translate(' + (-z.w / 2) + ' ' + (-z.d / 2) + ')">' + C.art(it.type, z.w, z.d, it.color || C.byType[it.type].color) + '</g></g>';
    });
    out += '<g class="bk-labels" font-size="' + (fs * 0.72).toFixed(2) + '">' + items.filter(function (it) { return C.byType[it.type].layer > 0; }).map(function (it) {
      return '<text x="' + it.x.toFixed(2) + '" y="' + it.y.toFixed(2) + '" dy="0.35em" text-anchor="middle">' + U.esc(label(it)) + '</text>';
    }).join('') + '</g>';
    var nx = W - fs, ny = L + T + fs * 1.6;
    out += '<g class="bk-north"><circle cx="' + nx + '" cy="' + ny + '" r="' + fs * 0.8 + '"/><text x="' + nx + '" y="' + ny + '" dy="0.35em" text-anchor="middle" font-size="' + (fs * 0.8).toFixed(2) + '">N</text></g>';
    return out + '</svg>';
  }
  B.planSvg = planSvg;

  function palette(s) {
    var seen = {}, cols = [];
    function add(c, n) { var h = U.normHex(c); if (!seen[h] && cols.length < 8) { seen[h] = 1; cols.push({ c: h, n: n }); } }
    add(s.colors.wall, 'Walls: ' + C.paintName(s.colors.wall));
    add(s.colors.floorTone, 'Floor: ' + (C.floorById[s.colors.floor] || C.floors[0]).name);
    s.items.concat(s.walls || []).forEach(function (it) { var d = C.byType[it.type]; if (d.colorable && !d.ref) add(it.color || d.color, label(it)); });
    return cols;
  }

  function roomPage(s, n, total) {
    var r = RC.budget.compute(s), st = C.styleById[s.room.style], area = (s.room.width / 12) * (s.room.length / 12);
    var wallIds = RC.walls.list.map(function (w) { return w.id; }).filter(function (w) { return (s.walls || []).some(function (x) { return x.wall === w; }); });
    var note = (s.mood || []).filter(function (m) { return m.kind === 'note' && m.text; })[0];
    var rows = [];
    s.items.concat(s.walls || []).forEach(function (it) {
      var d = C.byType[it.type]; if (d.ref) return;
      var sub = d.name !== label(it) ? d.name : d.cat;
      if (d.custom || d.brand) sub = [d.brand, d.sku].filter(Boolean).join(', ') + (sub ? '  |  ' + sub : '');
      rows.push({ name: label(it), sub: sub, price: RC.budget.unitPrice(it.type, s), wall: !!d.wall, photo: d.photo ? RC.assets.resolveSrc(d.photo) : '', demo: d.demo });
    });
    rows.sort(function (a, b) { return b.price - a.price; });
    var html = '<article class="book-page room-page">' +
      '<header class="bp-head"><div><p class="eyebrow">Room ' + n + ' of ' + total + (st ? ' <span class="sep"></span> ' + st.name : '') + '</p><h2>' + U.esc(s.room.name || 'Untitled room') + '</h2>' +
      '<p class="bp-meta">' + RC.rooms.presetName(s.room.preset) + '  |  ' + U.ft(s.room.width) + ' x ' + U.ft(s.room.length) + ', ' + Math.round(area) + ' sq ft, ' + U.ft(s.room.height) + ' ceiling</p></div>' +
      '<div class="bp-total"><span>Room estimate</span><strong>' + U.money(r.total) + '</strong></div></header>';
    html += '<div class="bp-grid"><figure class="bp-plan">' + planSvg(s) + '<figcaption>Floor plan, drawn to scale. Bars along the walls mark wall pieces.</figcaption></figure>' +
      '<div class="bp-side"><h3>Palette</h3><ul class="bp-pal">' + palette(s).map(function (c) { return '<li><i style="background:' + c.c + '"></i><span>' + U.esc(c.n) + '</span><code>' + c.c + '</code></li>'; }).join('') + '</ul>' +
      (note ? '<h3>Design direction</h3><p class="bp-note">' + U.esc(note.text) + '</p>' : '') +
      '<h3>Budget</h3><dl class="bp-budget"><dt>Furniture and decor</dt><dd>' + U.money(r.furniture) + '</dd><dt>Finishes</dt><dd>' + U.money(r.finishes) + '</dd><dt>Other and tax</dt><dd>' + U.money(r.extras + r.tax) + '</dd><dt class="t">Total</dt><dd class="t">' + U.money(r.total) + '</dd>' +
      (r.target ? '<dt>Target</dt><dd>' + U.money(r.target) + '</dd>' : '') + '</dl></div></div>';
    var views = (s.mood || []).filter(function (m) { return m.tag === '3D view' && m.src; }).slice(0, 4);
    if (views.length) {
      html += '<section class="bp-3d"><h3>3D views</h3><div class="bp-3d-grid">' + views.map(function (m) {
        return '<figure><img src="' + U.esc(RC.assets.resolveSrc(m.src)) + '" alt="' + U.esc(m.title || '3D view') + '"><figcaption>' + U.esc(m.title || '3D view') + '</figcaption></figure>';
      }).join('') + '</div></section>';
    }
    if (wallIds.length) {
      html += '<section class="bp-walls"><h3>Wall elevations</h3><div class="bp-wall-grid">' + wallIds.map(function (w) {
        return '<figure>' + RC.walls.svg(s, w, { book: true, guides: true, cls: 'book-wall', uid: 'bk' + s.id }) + '<figcaption>' + RC.walls.name(w) + ', ' + U.ft(RC.walls.len(s, w)) + ' wide</figcaption></figure>';
      }).join('') + '</div></section>';
    }
    if (rows.length) {
      var anyDemo = rows.some(function (x) { return x.demo; }), anyPhoto = rows.some(function (x) { return x.photo; });
      html += '<section class="bp-items"><h3>Pieces' + (anyDemo ? ' <span class="pill pill-demo xs">Demo prices</span>' : '') + '</h3><table><thead><tr>' + (anyPhoto ? '<th class="bp-ph"></th>' : '') + '<th>Piece</th><th>Type</th><th class="num">Price</th></tr></thead><tbody>' +
        rows.map(function (x) { return '<tr>' + (anyPhoto ? '<td class="bp-ph">' + (x.photo ? '<img src="' + U.esc(x.photo) + '" alt="">' : '') + '</td>' : '') + '<td>' + U.esc(x.name) + (x.wall ? ' <small>wall</small>' : '') + '</td><td>' + U.esc(x.sub) + '</td><td class="num">' + U.money(x.price) + '</td></tr>'; }).join('') +
        '</tbody></table></section>';
    }
    return html + '</article>';
  }

  /* a printable moodboard page for one room */
  var KIND = { image: 'Inspiration', material: 'Material', color: 'Color', note: 'Style note' };
  function moodPage(s, n, total) {
    var mood = s.mood || [], seen = {}, cols = [];
    function addC(c, nm) { var h = U.normHex(c); if (!seen[h] && cols.length < 10) { seen[h] = 1; cols.push({ c: h, n: nm }); } }
    addC(s.colors.wall, 'Walls: ' + C.paintName(s.colors.wall));
    addC(s.colors.floorTone, 'Floor: ' + (C.floorById[s.colors.floor] || C.floors[0]).name);
    mood.filter(function (m) { return m.kind === 'color'; }).forEach(function (m) { addC(m.color, m.title || C.paintName(m.color)); });
    var notes = mood.filter(function (m) { return m.kind === 'note' && (m.text || '').trim(); });
    var visual = mood.filter(function (m) { return m.kind === 'image' || m.kind === 'material'; });
    var colorCards = mood.filter(function (m) { return m.kind === 'color'; });
    var counts = {}; mood.forEach(function (m) { counts[m.kind] = (counts[m.kind] || 0) + 1; });
    var sumTxt = ['image', 'material', 'color', 'note'].filter(function (k) { return counts[k]; }).map(function (k) { return counts[k] + ' ' + KIND[k].toLowerCase() + (counts[k] > 1 ? 's' : ''); }).join(', ');
    var st = C.styleById[s.room.style];
    var html = '<article class="book-page mood-page" data-room="' + s.id + '">' +
      '<header class="bp-head"><div><p class="eyebrow">Moodboard <span class="sep"></span> Room ' + n + ' of ' + total + (st ? ' <span class="sep"></span> ' + st.name : '') + '</p><h2>' + U.esc(s.room.name || 'Untitled room') + '</h2>' +
      '<p class="bp-meta">' + (sumTxt || 'No moodboard items yet') + '</p></div></header>';
    html += '<section class="mp-pal"><h3>Palette</h3><ul class="bp-pal mp-pal-row">' + cols.map(function (c) { return '<li><i style="background:' + c.c + '"></i><span>' + U.esc(c.n) + '</span><code>' + c.c + '</code></li>'; }).join('') + '</ul></section>';
    if (notes.length) html += '<section class="mp-notes"><h3>Design direction</h3>' + notes.map(function (m) { return '<div class="mp-note">' + (m.title ? '<strong>' + U.esc(m.title) + '</strong>' : '') + '<p>' + U.esc(m.text) + '</p></div>'; }).join('') + '</section>';
    if (visual.length) html += '<section class="mp-vis"><h3>Inspiration and materials</h3><div class="mp-grid">' + visual.map(function (m) {
      return '<figure class="mp-card mp-' + m.kind + '"><div class="mp-img"><img src="' + U.esc(RC.assets.resolveSrc(m.src)) + '" alt="' + U.esc(m.title || '') + '"></div><figcaption><strong>' + U.esc(m.title || KIND[m.kind]) + '</strong><small>' + (m.tag === '3D view' ? '3D view' : KIND[m.kind]) + (m.demo ? ', demo' : '') + '</small></figcaption></figure>';
    }).join('') + '</div></section>';
    if (colorCards.length) html += '<section class="mp-cols"><h3>Colors</h3><div class="mp-colgrid">' + colorCards.map(function (m) {
      return '<figure class="mp-col"><i style="background:' + m.color + '"></i><figcaption><strong>' + U.esc(m.title || C.paintName(m.color)) + '</strong><code>' + U.normHex(m.color) + '</code></figcaption></figure>';
    }).join('') + '</div></section>';
    return html + '</article>';
  }
  B.moodPage = moodPage;

  B.render = function () {
    var host = document.getElementById('bookPages'); if (!host) return;
    var p = store.project, rooms = p.rooms, bk = Object.assign({ client: p.info.client, address: p.info.address }, p.book), grand = 0, sums = rooms.map(function (s) { var r = RC.budget.compute(s); grand += r.total; return r; });
    ['bookTitle', 'bookClient', 'bookDesigner'].forEach(function (id) {
      var el = document.getElementById(id), key = { bookTitle: 'title', bookClient: 'client', bookDesigner: 'designer' }[id];
      if (document.activeElement !== el) el.value = bk[key] || '';
    });
    var anyDemo = rooms.some(function (s) { return s.items.concat(s.walls || []).some(function (it) { var d = C.byType[it.type]; return d && d.demo && !d.ref; }); });
    var date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    var cover = '<article class="book-page cover-page"><img class="cover-logo" src="assets/logo.png" alt="Design Desk Interior Design Studio">' +
      '<p class="eyebrow">Design book</p><h1>' + U.esc(bk.title || 'Home Design Book') + '</h1>' +
      (bk.client ? '<p class="cover-client">Prepared for ' + U.esc(bk.client) + '</p>' : '') +
      (bk.address ? '<p class="cover-address">' + U.esc(bk.address) + '</p>' : '') +
      '<p class="cover-meta">' + U.esc(bk.designer || '') + (bk.designer ? '  |  ' : '') + date + '</p>' +
      '<ol class="cover-rooms">' + rooms.map(function (s, i) { return '<li><span>' + U.esc(s.room.name || 'Untitled room') + '</span><em>' + U.money(sums[i].total) + '</em></li>'; }).join('') + '</ol>' +
      '<div class="cover-total"><span>Whole-home estimate</span><strong>' + U.money(grand) + '</strong><small>' + rooms.length + (rooms.length === 1 ? ' room' : ' rooms') + '</small></div>' +
      (anyDemo ? '<p class="cover-demo">Pieces marked as demo, their prices, and the demo paint colors and materials are for illustration only.</p>' : '') + '</article>';
    var summary = '<article class="book-page summary-page"><header class="bp-head"><div><p class="eyebrow">Summary</p><h2>Whole-home budget</h2></div><div class="bp-total"><span>Total</span><strong>' + U.money(grand) + '</strong></div></header>' +
      '<table class="bp-sum"><thead><tr><th>Room</th><th class="num">Furniture and decor</th><th class="num">Finishes</th><th class="num">Other and tax</th><th class="num">Total</th><th class="num">Target</th></tr></thead><tbody>' +
      rooms.map(function (s, i) { var r = sums[i]; return '<tr><td>' + U.esc(s.room.name) + '<small>' + r.count + ' pieces</small></td><td class="num">' + U.money(r.furniture) + '</td><td class="num">' + U.money(r.finishes) + '</td><td class="num">' + U.money(r.extras + r.tax) + '</td><td class="num"><strong>' + U.money(r.total) + '</strong></td><td class="num">' + (r.target ? U.money(r.target) : '') + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td>All rooms</td><td class="num">' + U.money(sums.reduce(function (a, r) { return a + r.furniture; }, 0)) + '</td><td class="num">' + U.money(sums.reduce(function (a, r) { return a + r.finishes; }, 0)) + '</td><td class="num">' + U.money(sums.reduce(function (a, r) { return a + r.extras + r.tax; }, 0)) + '</td><td class="num"><strong>' + U.money(grand) + '</strong></td><td class="num">' + U.money(sums.reduce(function (a, r) { return a + r.target; }, 0)) + '</td></tr></tfoot></table>' +
      '<p class="cover-demo">Estimates use ' + (anyDemo ? 'catalog and demo prices' : 'your catalog prices') + ', the paint and flooring assumptions on each room\'s Budget tab, and each room\'s sales tax.</p></article>';
    /* the active room's moodboard is edited live on screen and prints from its static page */
    var moods = rooms.filter(function (s) { return (s.mood || []).length || s.id === store.state.id; });
    document.getElementById('bookCover').innerHTML = cover;
    host.innerHTML = moods.map(function (s) { return moodPage(s, rooms.indexOf(s) + 1, rooms.length).replace('class="book-page mood-page"', 'class="book-page mood-page' + (s.id === store.state.id ? ' is-live' : '') + '"'); }).join('') +
      rooms.map(function (s, i) { return roomPage(s, i + 1, rooms.length); }).join('') + summary;
    var pages = 2 + rooms.length + moods.length;
    document.getElementById('bookCount').textContent = pages + ' pages, ' + rooms.length + (rooms.length === 1 ? ' room' : ' rooms');
    var nm = document.getElementById('moodRoomName'); if (nm) nm.textContent = (store.state.room.name || 'Untitled room') + (rooms.length > 1 ? ', room ' + (rooms.indexOf(store.state) + 1) + ' of ' + rooms.length : '');
  };

  B.init = function () {
    [['bookTitle', 'title'], ['bookClient', 'client'], ['bookDesigner', 'designer']].forEach(function (p) {
      document.getElementById(p[0]).addEventListener('input', U.debounce(function (e) { var o = {}; o[p[1]] = e.target.value; store.updateBook(o); }, 250));
    });
    document.getElementById('bookPrint').addEventListener('click', function () { B.render(); setTimeout(function () { window.print(); }, 50); });
    document.getElementById('bookAddRoom').addEventListener('click', function () { RC.rooms.openAdd(); });
    var later = U.debounce(function () { if (document.getElementById('app').getAttribute('data-view') === 'book') B.render(); }, 200);
    store.subscribe(function (s, reason) { if (reason === 'mood') later(); else if (document.getElementById('app').getAttribute('data-view') === 'book') B.render(); });
    window.addEventListener('beforeprint', function () { if (document.getElementById('app').getAttribute('data-view') === 'book') B.render(); });
  };
})();
