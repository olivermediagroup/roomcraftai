/* RoomCraft AI: dashboard side panel (summary, preview, items, assistant tips) */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var D = (RC.dashboard = {});

  function ext(it) {
    var d = RC.planner.size(it), a = (it.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return { x1: it.x - (d.w * c + d.d * s) / 2, x2: it.x + (d.w * c + d.d * s) / 2, y1: it.y - (d.w * s + d.d * c) / 2, y2: it.y + (d.w * s + d.d * c) / 2 };
  }
  function colorOf(it) { return it.color || C.byType[it.type].color; }

  function preview(s) {
    var wall = s.colors.wall, tone = s.colors.floorTone;
    var find = function (cats) { for (var i = 0; i < s.items.length; i++) if (cats.indexOf(C.byType[s.items[i].type].art) > -1) return s.items[i]; return null; };
    var seat = find(['sofa', 'sectional', 'bed', 'armchair']), rug = find(['rug', 'roundrug']), plant = find(['plant', 'succulent']), lamp = find(['floorlamp']);
    var out = '<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>' +
      C.floorPattern('floorPat-prev', s.colors.floor, tone, 1.6) +
      '<linearGradient id="pvFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="pvLight" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '</defs>';
    out += '<polygon points="0,0 320,0 262,34 58,34" fill="' + U.shade(wall, 0.35) + '"/>';
    out += '<polygon points="0,0 58,34 58,136 0,200" fill="' + U.shade(wall, -0.1) + '"/>';
    out += '<polygon points="320,0 262,34 262,136 320,200" fill="' + U.shade(wall, -0.05) + '"/>';
    out += '<rect x="58" y="34" width="204" height="102" fill="' + wall + '"/>';
    out += '<rect x="150" y="50" width="62" height="62" rx="2" fill="' + U.shade(wall, 0.45) + '" stroke="' + U.shade(wall, -0.15) + '" stroke-width="2"/><path d="M181 50v62M150 81h62" stroke="' + U.shade(wall, -0.15) + '" stroke-width="1.5"/>';
    out += '<polygon points="0,0 58,34 58,136 0,200" fill="url(#pvLight)"/>';
    out += '<g><clipPath id="pvClip"><polygon points="58,136 262,136 320,200 0,200"/></clipPath>' +
      '<g clip-path="url(#pvClip)"><g transform="translate(160 136) scale(1 .45) translate(-200 0)"><rect x="-200" y="0" width="800" height="200" fill="url(#floorPat-prev)"/></g><rect x="0" y="136" width="320" height="64" fill="url(#pvFloor)"/></g></g>';
    out += '<line x1="58" y1="136" x2="262" y2="136" stroke="' + U.shade(wall, -0.25) + '" stroke-width="1"/>';
    if (rug) out += '<ellipse cx="160" cy="166" rx="92" ry="16" fill="' + colorOf(rug) + '" stroke="' + U.shade(colorOf(rug), -0.2) + '" stroke-width="1"/>';
    if (seat) {
      var sc = colorOf(seat);
      out += '<rect x="86" y="112" width="148" height="34" rx="10" fill="' + U.shade(sc, -0.08) + '"/><rect x="92" y="100" width="136" height="26" rx="10" fill="' + sc + '"/>' +
        '<rect x="80" y="114" width="18" height="34" rx="8" fill="' + U.shade(sc, -0.14) + '"/><rect x="222" y="114" width="18" height="34" rx="8" fill="' + U.shade(sc, -0.14) + '"/>' +
        '<rect x="104" y="146" width="4" height="6" fill="#4A403A"/><rect x="212" y="146" width="4" height="6" fill="#4A403A"/>';
    }
    if (plant) {
      var pc = colorOf(plant);
      out += '<path d="M276 186h26l-4-26h-18z" fill="#B8876B"/><g fill="' + pc + '"><ellipse cx="282" cy="140" rx="16" ry="7" transform="rotate(-35 282 140)"/><ellipse cx="297" cy="128" rx="16" ry="7" transform="rotate(30 297 128)"/><ellipse cx="286" cy="116" rx="14" ry="6" transform="rotate(-20 286 116)"/><ellipse cx="300" cy="150" rx="13" ry="6" transform="rotate(25 300 150)"/></g>';
    }
    if (lamp) out += '<path d="M40 182V96" stroke="#3E3A35" stroke-width="2"/><path d="M24 96h32l-6-22H30z" fill="' + colorOf(lamp) + '"/><ellipse cx="40" cy="104" rx="28" ry="18" fill="#FFE7B8" opacity=".25"/>';
    out += '<text x="10" y="192" font-size="9" fill="' + (U.luma(tone) > 0.4 ? '#4A403A' : '#F4EFE6') + '" font-family="Helvetica, Arial, sans-serif" opacity=".75">Color preview</text>';
    return out + '</svg>';
  }

  function tips(s, r) {
    var out = [], types = {}, cats = {}, arts = {};
    s.items.forEach(function (it) { var d = C.byType[it.type]; types[it.type] = 1; cats[d.cat] = (cats[d.cat] || 0) + 1; arts[d.art] = 1; });
    var area = s.room.width * s.room.length, foot = 0;
    s.items.forEach(function (it) { var d = C.byType[it.type], z = RC.planner.size(it); if (d.layer !== 0) foot += z.w * z.d; });
    var cover = area ? foot / area : 0;

    if (!s.items.length) out.push(['info', 'Start with the anchor piece, such as a sofa or bed, then build the layout around it.']);
    if (cats.Seating && !cats.Rugs) out.push(['info', 'Add a rug under the front legs of your seating to anchor the group.']);
    if (s.items.length && !cats.Lighting) out.push(['info', 'Layer in a floor or table lamp for warm evening light.']);
    if (s.items.length >= 3 && !cats.Decor) out.push(['info', 'A plant in an empty corner will soften the room.']);
    if (cover > 0.45) out.push(['warn', 'Furniture covers ' + Math.round(cover * 100) + ' percent of the floor. Aim for 30 to 40 percent so the room can breathe.']);
    else if (s.items.length >= 3 && cover < 0.12) out.push(['info', 'The room reads sparse. A larger anchor piece could ground the space.']);

    /* overlap check, ignoring rugs and small decor */
    var solid = s.items.filter(function (it) { var d = C.byType[it.type]; return d.layer === 1 && d.art !== 'tablelamp'; });
    var hit = null;
    for (var i = 0; i < solid.length && !hit; i++) for (var j = i + 1; j < solid.length && !hit; j++) {
      var a = ext(solid[i]), b = ext(solid[j]);
      var ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
      if (ox > 3 && oy > 3) hit = [solid[i], solid[j]];
    }
    if (hit) out.push(['warn', RC.planner.label(hit[0]) + ' overlaps ' + RC.planner.label(hit[1]) + '. Give pieces some space.']);

    if (Math.abs(U.luma(s.colors.wall) - U.luma(s.colors.floorTone)) < 0.06) out.push(['info', 'Walls and floor are close in value. A darker floor or lighter wall adds depth.']);

    if (r.target && r.remaining < 0) out.push(['warn', 'You are ' + U.money(-r.remaining) + ' over your target. Try repricing big items in the Budget view.']);
    else if (r.target && s.items.length) out.push(['good', 'On budget with ' + U.money(r.remaining) + ' to spare.']);

    if (!out.length) out.push(['good', 'Nicely balanced. Try a mood board to lock in materials.']);
    return out.slice(0, 4);
  }

  /* smooth count-up for money figures */
  var tweens = {};
  function countTo(el, value) {
    if (!el) return;
    var key = el.id, from = tweens[key] != null ? tweens[key] : value, t0 = performance.now(), dur = 520;
    tweens[key] = value;
    if (from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = U.money(value); return; }
    (function step(now) {
      if (tweens[key] !== value) return;
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = U.money(from + (value - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  var lastTotal = null, deltaTimer = null;
  D.render = function (reason) {
    var s = store.state, r = RC.budget.compute(s), st = C.styleById[s.room.style];
    document.getElementById('dashRoom').textContent = s.room.name || 'Untitled room';
    document.getElementById('dashTags').innerHTML =
      (st ? '<span class="pill pill-accent">' + st.name + '</span>' : '') +
      '<span class="pill pill-soft">' + U.ft(s.room.width) + ' x ' + U.ft(s.room.length) + '</span>' +
      (s.ui.sample ? '<span class="pill pill-demo">Sample</span>' : '');
    document.getElementById('roomPreview').innerHTML = preview(s);

    var area = (s.room.width / 12) * (s.room.length / 12), foot = 0;
    s.items.forEach(function (it) { var d = C.byType[it.type], z = RC.planner.size(it); if (d.layer !== 0) foot += z.w * z.d; });
    var cover = Math.round(foot / (s.room.width * s.room.length) * 100);
    document.getElementById('dashMetrics').innerHTML =
      '<div><strong>' + Math.round(area) + '</strong><span>sq ft</span></div>' +
      '<div><strong>' + s.items.length + '</strong><span>items</span></div>' +
      '<div><strong>' + cover + '%</strong><span>floor used</span></div>';

    countTo(document.getElementById('dashTotal'), r.total);

    /* change since the last render, shown as a small floating chip */
    if (lastTotal != null && reason !== 'replace' && Math.round(r.total) !== Math.round(lastTotal)) {
      var dEl = document.getElementById('dashDelta'), diff = r.total - lastTotal;
      dEl.textContent = (diff > 0 ? '+' : '-') + U.money(Math.abs(diff));
      dEl.className = 'dash-delta ' + (diff > 0 ? 'is-up' : 'is-down');
      void dEl.offsetWidth; dEl.classList.add('show');
      clearTimeout(deltaTimer); deltaTimer = setTimeout(function () { dEl.classList.remove('show'); }, 1800);
    }
    lastTotal = r.total;

    var tIn = document.getElementById('dashTarget');
    if (document.activeElement !== tIn) tIn.value = r.target || '';

    /* running budget by category */
    var cats = {}, catOrder = [];
    r.lines.forEach(function (l) { if (!cats[l.cat]) { cats[l.cat] = { name: l.cat, total: 0, qty: 0 }; catOrder.push(l.cat); } cats[l.cat].total += l.total; cats[l.cat].qty += l.qty; });
    var rows = catOrder.map(function (k) { return cats[k]; }).sort(function (a, b) { return b.total - a.total; });
    if (r.finishes) rows.push({ name: 'Finishes', total: r.finishes, sub: [r.paint.on ? 'Paint' : '', r.floor.on ? 'Flooring' : ''].filter(Boolean).join(' and ') });
    if (r.extras + r.tax) rows.push({ name: 'Other and tax', total: r.extras + r.tax, sub: 'Tax ' + (Number(s.budget.tax) || 0) + '%' + (r.extras ? ' plus extras' : '') });
    var peak = rows.reduce(function (a, x) { return Math.max(a, x.total); }, 0) || 1;
    document.getElementById('dashCats').innerHTML = rows.length ? rows.map(function (x) {
      var sub = x.sub != null ? x.sub : x.qty + ' piece' + (x.qty === 1 ? '' : 's');
      return '<li><div class="cat-row"><span><strong>' + U.esc(x.name) + '</strong><small>' + U.esc(sub) + '</small></span><em>' + U.money(x.total) + '</em></div>' +
        '<div class="cat-bar"><span style="width:' + (x.total / peak * 100).toFixed(1) + '%"></span></div></li>';
    }).join('') : '<li class="empty">Add furniture to see where the budget goes.</li>';
    document.getElementById('stageStats').innerHTML =
      '<div class="stat"><span>Pieces</span><strong>' + s.items.length + '</strong></div>' +
      '<div class="stat"><span>Floor used</span><strong>' + cover + '%</strong></div>' +
      '<div class="stat stat-total"><span>Estimated total</span><strong id="stageTotal">' + U.money(tweens.stageTotal != null ? tweens.stageTotal : r.total) + '</strong></div>';
    countTo(document.getElementById('stageTotal'), r.total);
    var meter = document.getElementById('dashMeter'), pct = r.target ? Math.min(1, r.pct) : 0;
    meter.firstElementChild.style.width = (pct * 100).toFixed(1) + '%';
    meter.classList.toggle('is-over', r.target && r.remaining < 0);
    meter.classList.toggle('is-near', r.target && r.remaining >= 0 && r.pct > 0.85);
    document.getElementById('dashBudgetNote').textContent = r.target
      ? (r.remaining < 0 ? U.money(-r.remaining) + ' over a ' + U.money(r.target) + ' target' : U.money(r.remaining) + ' remaining of ' + U.money(r.target))
      : 'Set a target below to track what is left';

    /* palette */
    var cols = [{ c: s.colors.wall, n: 'Walls: ' + C.paintName(s.colors.wall) }, { c: s.colors.floorTone, n: 'Floor: ' + (C.floorById[s.colors.floor] || {}).name }];
    var seen = {}; seen[U.normHex(s.colors.wall)] = 1; seen[U.normHex(s.colors.floorTone)] = 1;
    s.items.forEach(function (it) {
      var h = U.normHex(colorOf(it));
      if (!seen[h] && cols.length < 7) { seen[h] = 1; cols.push({ c: h, n: C.byType[it.type].name }); }
    });
    document.getElementById('dashPalette').innerHTML = cols.map(function (x) { return '<span class="pal" style="--c:' + x.c + '" title="' + U.esc(x.n) + ' ' + U.normHex(x.c) + '"></span>'; }).join('');

    /* items */
    document.getElementById('dashCount').textContent = s.items.length ? s.items.length + ' in room' : '';
    var list = document.getElementById('dashItems'), sel = RC.planner.selected();
    if (!s.items.length) list.innerHTML = '<li class="empty">No items yet. Drag furniture into the room.</li>';
    else list.innerHTML = s.items.slice().sort(function (a, b) { return RC.budget.unitPrice(b.type) - RC.budget.unitPrice(a.type); }).map(function (it) {
      var d = C.byType[it.type];
      return '<li data-id="' + it.id + '"' + (it.id === sel ? ' class="is-active"' : '') + '><button class="di-main" data-pick>' + C.thumb(it.type, colorOf(it)) +
        '<span><strong>' + U.esc(RC.planner.label(it)) + '</strong><small>' + (it.label ? U.esc(d.name) + ' | ' : '') + d.cat + ' <span class="pill pill-demo xs">Demo</span></small></span></button>' +
        '<span class="di-price">' + U.money(RC.budget.unitPrice(it.type)) + '</span>' +
        '<button class="iconbtn sm" data-del aria-label="Remove ' + U.esc(RC.planner.label(it)) + '"><svg class="ic"><use href="#i-x"/></svg></button></li>';
    }).join('');

    document.getElementById('dashTips').innerHTML = tips(s, r).map(function (t) {
      return '<li class="tip tip-' + t[0] + '"><span class="tip-dot"></span><span>' + U.esc(t[1]) + '</span></li>';
    }).join('');
  };

  D.init = function () {
    var list = document.getElementById('dashItems');
    list.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-id]'); if (!li) return;
      var id = li.getAttribute('data-id');
      if (e.target.closest('[data-del]')) { RC.planner.removeItem(id); return; }
      if (e.target.closest('[data-pick]')) {
        RC.app.setView('design');
        RC.planner.select(id);
        if (window.matchMedia('(max-width: 760px)').matches) document.getElementById('stage').scrollIntoView({ behavior: 'smooth' });
      }
    });
    document.addEventListener('rc:select', function (e) {
      U.$$('#dashItems li[data-id]').forEach(function (li) { li.classList.toggle('is-active', li.getAttribute('data-id') === e.detail); });
    });
    var tIn = document.getElementById('dashTarget');
    tIn.addEventListener('change', function () {
      store.update(function (s) { s.budget.target = tIn.value === '' ? null : Math.max(0, Number(tIn.value)); }, { reason: 'budget' });
    });
    tIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') tIn.blur(); });
    document.getElementById('dashBudgetLink').addEventListener('click', function () { RC.app.setView('budget'); });
    store.subscribe(function (s, reason) { if (reason !== 'mood') D.render(reason); });
    D.render();
  };
})();
