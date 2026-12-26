/* Design Desk: your furniture catalogs. "My pieces" plus one catalog per brand, shared by every home.
   Pieces come from a spreadsheet (CSV or Excel), from a product page link, or are added by hand. Each one gets a floor plan outline
   drawn from its category at its real size, and an optional product photo for the wall view and the book.
   Trade cost stays with you; rooms, budgets, and the design book use the client price. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var K = (RC.catalogs = {});
  var current = 'cat_mine', itemQuery = '';

  function el(id) { return document.getElementById(id); }
  function cats() { return store.library.catalogs; }
  function catById(id) { return store.catalogById(id); }
  function round(v, n) { var k = Math.pow(10, n || 3); return Math.round(v * k) / k; }
  function cm2in(v) { return round(v / 2.54, 3); }

  /* ---------- numbers and sizes from messy spreadsheet text ---------- */
  function num(v) {
    if (v == null) return NaN;
    if (typeof v === 'number') return v;
    var t = String(v).replace(/[$, ]/g, ' ').replace(/\s+/g, ' ').trim();
    var m = /(-?\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+))?|(\d+)\/(\d+)/.exec(t);
    if (!m) return NaN;
    if (m[4]) return Number(m[4]) / Number(m[5]);
    return Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
  }
  function money(v) { var n = num(v); return isNaN(n) ? null : Math.round(n * 100) / 100; }
  /* "23.6"W x 22.1"D x 30"H", "W 60 x D 90 x H 75 cm", "84 x 36 x 32", "Dia 30 x H 18" */
  function parseDims(text, unit) {
    var t = String(text || ''), out = {}, order = ['w', 'd', 'h'], k = 0;
    var isCm = /\bcm\b|centim/i.test(t) || unit === 'cm';
    t.split(/\s*(?:x|×|\*|,|;|\|)\s*/i).forEach(function (part) {
      if (!part.trim()) return;
      var n = num(part); if (isNaN(n)) return;
      var key = null, p = part.toLowerCase();
      if (/dia|diam|ø/.test(p)) key = 'dia';
      else if (/(^|[^a-z])(w|wd|wide|width)([^a-z]|$)/.test(p)) key = 'w';
      else if (/(^|[^a-z])(d|dp|deep|depth|l|len|length)([^a-z]|$)/.test(p)) key = 'd';
      else if (/(^|[^a-z])(h|ht|high|height|tall)([^a-z]|$)/.test(p)) key = 'h';
      if (key === 'dia') { out.w = out.d = n; return; }
      if (!key) { while (k < 3 && out[order[k]] != null) k++; key = order[k] || 'h'; }
      out[key] = n;
    });
    if (isCm) ['w', 'd', 'h'].forEach(function (x) { if (out[x] != null) out[x] = cm2in(out[x]); });
    return out;
  }
  K.parseDims = parseDims;

  /* ---------- CSV and Excel ---------- */
  function parseCsv(text) {
    text = String(text || '').replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '', delim = ',';
    [['\t', (first.match(/\t/g) || []).length], [';', (first.match(/;/g) || []).length], [',', (first.match(/,/g) || []).length]].sort(function (a, b) { return b[1] - a[1]; }).some(function (d) { if (d[1]) { delim = d[0]; return true; } return false; });
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }
  K.parseCsv = parseCsv;

  /* .xlsx is a zip of XML files: read the first sheet with the browser's own unzip */
  function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser cannot open Excel files. Save the sheet as CSV.'));
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(buf) {
    var v = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error('Not an Excel file'));
    var n = v.getUint16(eocd + 10, true), off = v.getUint32(eocd + 16, true), files = {}, dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      var method = v.getUint16(off + 10, true), csize = v.getUint32(off + 20, true), nlen = v.getUint16(off + 28, true), xlen = v.getUint16(off + 30, true), clen = v.getUint16(off + 32, true), loc = v.getUint32(off + 42, true);
      var name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      var start = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true);
      files[name] = { method: method, data: u8.subarray(start, start + csize) };
      off += 46 + nlen + xlen + clen;
    }
    return Promise.resolve(files);
  }
  function readEntry(files, name) {
    var f = files[name]; if (!f) return Promise.resolve(null);
    var p = f.method === 0 ? Promise.resolve(f.data) : inflate(f.data);
    return p.then(function (b) { return new TextDecoder().decode(b); });
  }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref || ''), n = 0; if (!m) return -1; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }
  function parseXlsx(buf) {
    return unzip(buf).then(function (files) {
      var sheetName = Object.keys(files).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort(function (a, b) { return num(a.slice(19)) - num(b.slice(19)); })[0];
      if (!sheetName) throw new Error('No sheet found in that workbook');
      return Promise.all([readEntry(files, 'xl/sharedStrings.xml'), readEntry(files, sheetName)]);
    }).then(function (res) {
      var P = new DOMParser(), shared = [];
      if (res[0]) {
        var sd = P.parseFromString(res[0], 'application/xml');
        Array.prototype.forEach.call(sd.getElementsByTagName('si'), function (si) { shared.push(Array.prototype.map.call(si.getElementsByTagName('t'), function (t) { return t.textContent; }).join('')); });
      }
      var doc = P.parseFromString(res[1], 'application/xml'), rows = [];
      Array.prototype.forEach.call(doc.getElementsByTagName('row'), function (rw) {
        var row = [];
        Array.prototype.forEach.call(rw.getElementsByTagName('c'), function (c) {
          var idx = colIndex(c.getAttribute('r')), t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0], val = '';
          if (t === 's') val = shared[Number(vEl && vEl.textContent)] || '';
          else if (t === 'inlineStr') val = Array.prototype.map.call(c.getElementsByTagName('t'), function (x) { return x.textContent; }).join('');
          else val = vEl ? vEl.textContent : '';
          if (idx < 0) idx = row.length;
          while (row.length < idx) row.push('');
          row[idx] = val;
        });
        rows.push(row);
      });
      return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
    });
  }
  K.parseXlsx = parseXlsx;

  /* ---------- photos: keep a copy, and lift a white studio background off ---------- */
  function removeWhite(blob) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var max = 1000, k = Math.min(1, max / Math.max(img.width, img.height)), W = Math.max(1, Math.round(img.width * k)), H = Math.max(1, Math.round(img.height * k));
        var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        var g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H);
        var data; try { data = g.getImageData(0, 0, W, H); } catch (e) { resolve(blob); return; }
        var px = data.data, white = function (i) { if (px[i + 3] < 16) return false; var r = px[i], gg = px[i + 1], b = px[i + 2]; return r > 232 && gg > 232 && b > 232 && Math.max(r, gg, b) - Math.min(r, gg, b) < 18; };
        /* only studio shots: most of the border has to be white */
        var edge = 0, wEdge = 0;
        for (var x = 0; x < W; x++) { edge += 2; if (white((x) * 4)) wEdge++; if (white(((H - 1) * W + x) * 4)) wEdge++; }
        for (var y = 0; y < H; y++) { edge += 2; if (white((y * W) * 4)) wEdge++; if (white((y * W + W - 1) * 4)) wEdge++; }
        if (wEdge / edge < 0.6) { resolve(blob); return; } /* a lifestyle photo, or already cut out: keep it as it is */
        var seen = new Uint8Array(W * H), stack = [];
        function push(x, y) { var p = y * W + x; if (x < 0 || y < 0 || x >= W || y >= H || seen[p]) return; seen[p] = 1; if (white(p * 4)) stack.push(p); }
        for (x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
        for (y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
        var cleared = new Uint8Array(W * H);
        while (stack.length) {
          var p = stack.pop(), px0 = p % W, py0 = (p - px0) / W;
          px[p * 4 + 3] = 0; cleared[p] = 1;
          push(px0 + 1, py0); push(px0 - 1, py0); push(px0, py0 + 1); push(px0, py0 - 1);
        }
        /* soften the cut edge so it does not look jagged */
        for (var q = 0; q < W * H; q++) {
          if (cleared[q]) continue;
          var qx = q % W, qy = (q - qx) / W, near = 0;
          if (qx > 0 && cleared[q - 1]) near++; if (qx < W - 1 && cleared[q + 1]) near++; if (qy > 0 && cleared[q - W]) near++; if (qy < H - 1 && cleared[q + W]) near++;
          if (near) { var i4 = q * 4, lum = (px[i4] + px[i4 + 1] + px[i4 + 2]) / 3; if (lum > 200) px[i4 + 3] = Math.round(px[i4 + 3] * Math.max(0.25, 1 - near * 0.2)); }
        }
        g.putImageData(data, 0, 0);
        resolveCanvas(cv, blob, resolve, false);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(blob); };
      img.src = url;
    });
  }
  function resolveCanvas(cv, fallback, resolve, jpeg) {
    if (!cv.toBlob) { resolve(fallback); return; }
    cv.toBlob(function (b) { resolve(b || fallback); }, jpeg ? 'image/jpeg' : 'image/png', 0.88);
  }
  K.removeWhite = removeWhite;
  function storePhoto(blob, clean) {
    var go = clean ? removeWhite(blob) : Promise.resolve(blob);
    return go.then(function (b) { return RC.db.putMedia(b); }).then(function (id) { return 'idb:' + id; });
  }
  /* a photo from a store: straight from the brand when it allows that, otherwise copied through the server */
  function grabPhoto(url) {
    return directPhoto(url).catch(function (err) {
      if (!RC.cloud || !RC.cloud.on()) throw err;
      return RC.cloud.copyPhoto(url);
    }).then(function (b) { if (!b || !/^image\//.test(b.type)) throw new Error('Not an image'); return b; });
  }
  function fetchPhoto(url, clean) { return grabPhoto(url).then(function (b) { return storePhoto(b, clean); }); }
  function directPhoto(url) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : 0;
    return fetch(url, { mode: 'cors', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (b) {
      if (!/^image\//.test(b.type)) throw new Error('Not an image');
      return b;
    });
  }

  /* ---------- furniture panel helpers ---------- */
  K.visible = function (def) {
    if (def.custom) { var c = catById(def.catalog); return !c || c.on !== false; }
    return store.library.demoOn !== false;
  };
  K.photoSrc = function (def) { return def && def.photo ? RC.assets.resolveSrc(def.photo) : ''; };
  K.warm = function () {
    var ids = [];
    cats().forEach(function (c) { c.items.forEach(function (it) { [it.photo, it.model].forEach(function (r) { if (r && r.indexOf('idb:') === 0) ids.push(r.slice(4)); }); }); });
    return RC.db.warm(ids);
  };

  /* ---------- the catalogs dialog ---------- */
  function catCount(c) { return c.items.length + (c.items.length === 1 ? ' piece' : ' pieces'); }
  function renderList() {
    var demoN = C.items.filter(function (d) { return !d.custom; }).length;
    el('catList').innerHTML = cats().map(function (c) {
      return '<li class="' + (c.id === current ? 'is-on' : '') + '"><button type="button" class="cat-pick" data-cat="' + c.id + '"><strong>' + U.esc(c.name) + '</strong><small>' + catCount(c) + (c.markup ? ', ' + c.markup + '% markup' : '') + '</small></button>' +
        '<button type="button" class="toggle-sw" role="switch" aria-checked="' + (c.on !== false) + '" data-ctoggle="' + c.id + '" aria-label="Show ' + U.esc(c.name) + ' in the furniture panel"><i></i></button></li>';
    }).join('') +
      '<li class="cat-demo' + (current === 'demo' ? ' is-on' : '') + '"><button type="button" class="cat-pick" data-cat="demo"><strong>Demo pieces</strong><small>' + demoN + ' pieces, sample prices</small></button>' +
      '<button type="button" class="toggle-sw" role="switch" aria-checked="' + (store.library.demoOn !== false) + '" data-ctoggle="demo" aria-label="Show demo pieces in the furniture panel"><i></i></button></li>';
  }
  function itemRow(c, it) {
    var def = C.byType['cx_' + it.id] || {}, src = K.photoSrc(def);
    var size = U.ftin(def.w) + ' x ' + U.ftin(def.wall ? def.h : def.d) + (def.wall ? '' : ' x ' + U.ftin(def.h) + ' h');
    return '<li data-item="' + it.id + '"><span class="ci-img">' + (src ? '<img src="' + U.esc(src) + '" alt="">' : C.thumb(def.type)) + '</span>' +
      '<span class="ci-txt"><strong>' + U.esc(it.name) + (it.check ? ' <span class="pill pill-warn xs" title="Size was missing in the file, check it">Check size</span>' : '') + '</strong><small>' + U.esc(def.cat || '') + '  |  ' + size + (it.sku ? '  |  ' + U.esc(it.sku) : '') + '</small></span>' +
      '<span class="ci-price"><b>' + U.money(def.price) + '</b>' + (it.cost ? '<small>cost ' + U.money(it.cost) + '</small>' : '') + '</span>' +
      '<button type="button" class="iconbtn xs" data-iedit="' + it.id + '" aria-label="Edit ' + U.esc(it.name) + '"><svg class="ic"><use href="#i-pen"/></svg></button></li>';
  }
  function renderMain() {
    var host = el('catMain');
    if (current === 'demo') {
      host.innerHTML = '<div class="cat-head"><div><h4>Demo pieces</h4><p class="hint">Drawn sample furniture with sample prices, handy for mockups. Turn it off once your own catalogs cover what you need. Pieces already placed in rooms stay put.</p></div></div>';
      return;
    }
    var c = catById(current); if (!c) { current = 'cat_mine'; c = catById(current); }
    var q = itemQuery.toLowerCase(), list = c.items.filter(function (it) { return !q || (it.name + ' ' + (it.sku || '') + ' ' + (it.cat || '')).toLowerCase().indexOf(q) > -1; });
    var checks = c.items.filter(function (it) { return it.check; }).length;
    host.innerHTML = '<div class="cat-head">' +
      '<label class="field"><span>Catalog name</span><input type="text" id="catName" maxlength="60" value="' + U.esc(c.name) + '"' + (c.id === 'cat_mine' ? '' : '') + '></label>' +
      '<label class="field cat-mk"><span>Markup on trade cost (%)</span><input type="number" id="catMarkup" min="0" step="any" value="' + (c.markup || '') + '" placeholder="0"></label></div>' +
      '<p class="hint">Clients see the client price. When a piece has only a trade cost, the client price is cost plus this markup.' + (checks ? ' <strong>' + checks + ' ' + (checks === 1 ? 'piece needs' : 'pieces need') + ' a size check.</strong>' : '') + '</p>' +
      '<div class="cat-actions"><button type="button" class="btn btn-sm btn-primary" data-cact="add"><svg class="ic"><use href="#i-plus"/></svg>Add a piece</button>' +
      '<button type="button" class="btn btn-sm" data-cact="link"><svg class="ic"><use href="#i-link"/></svg>From a link</button>' +
      '<button type="button" class="btn btn-sm" data-cact="import"><svg class="ic"><use href="#i-upload"/></svg>Import spreadsheet</button>' +
      (c.id === 'cat_mine' ? '' : '<button type="button" class="btn btn-sm danger-text" data-cact="del"><svg class="ic"><use href="#i-trash"/></svg>Delete catalog</button>') + '</div>' +
      (c.items.length > 6 ? '<label class="search cat-search"><svg class="ic"><use href="#i-search"/></svg><input type="search" id="catItemSearch" value="' + U.esc(itemQuery) + '" placeholder="Search this catalog" aria-label="Search this catalog"></label>' : '') +
      (c.items.length ? '<ul class="cat-items">' + list.map(function (it) { return itemRow(c, it); }).join('') + '</ul>' : '<div class="cat-empty"><p>No pieces yet. Paste a product link, add one by hand, or import a brand\'s spreadsheet.</p></div>');
  }
  K.render = function () { if (!el('dlgCatalogs').open) return; renderList(); renderMain(); };
  K.open = function (catId) {
    if (catId) current = catId;
    itemQuery = '';
    K.warm().then(function () { var d = el('dlgCatalogs'); if (!d.open) d.showModal(); K.render(); });
  };

  function saveCat(fn, quiet) { fn(); store.saveCatalogs(); if (!quiet) K.render(); }
  function newCatalog(name) {
    var c = { id: U.uid('cat'), name: name || 'New brand', brand: name || '', on: true, markup: 0, mapping: null, items: [] };
    cats().push(c); store.saveCatalogs(); return c;
  }
  function inUse(type) {
    return store.allHomes().then(function (homes) {
      var n = 0;
      homes.forEach(function (h) { h.rooms.forEach(function (r) { r.items.concat(r.walls || []).forEach(function (it) { if (it.type === type) n++; }); }); });
      return n;
    });
  }

  /* ---------- add or edit one piece ---------- */
  var pc = { id: null, cat: null, unit: 'in', photo: '', file: null, fileUrl: '', model: '', modelName: '', modelFile: null };
  var MODEL_MAX = 15 * 1024 * 1024;
  function pcShowModel() {
    var name = pc.modelFile ? pc.modelFile.name : pc.model ? (pc.modelName || '3D model') : '';
    el('pcModelName').textContent = name || 'None. The 3D view draws a shape at this size.';
    el('pcModelName').classList.toggle('muted', !name);
    el('pcModelClear').hidden = !name;
  }
  function pcUnits() { U.$$('#dlgPiece [data-unit]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-unit') === pc.unit)); }); }
  function pcVal(id) { var v = Number(el(id).value); return el(id).value === '' || isNaN(v) ? null : v; }
  function pcInches(id) { var v = pcVal(id); return v == null ? null : pc.unit === 'cm' ? cm2in(v) : v; }
  function pcPreview() {
    var cat = el('pcCat').value, name = el('pcName').value, a = C.guessArt(cat, name), wall = cat === 'Wall';
    var w = pcInches('pcW') || 24, d = pcInches('pcD') || (wall ? 2 : 24), h = pcInches('pcH') || (wall ? 24 : C.artH[a] || 30);
    var dd = wall ? h : d, pad = Math.max(4, Math.max(w, dd) * 0.08);
    el('pcPlan').innerHTML = '<svg viewBox="' + (-pad) + ' ' + (-pad) + ' ' + (w + pad * 2) + ' ' + (dd + pad * 2) + '" preserveAspectRatio="xMidYMid meet">' + artFor(a, w, dd, el('pcColor').value) + '</svg><small>' + (wall ? 'Wall piece, ' + round(w, 2) + ' x ' + round(h, 2) + ' in' : round(w, 2) + ' x ' + round(d, 2) + ' in, drawn as ' + a.replace(/box$/, ' outline')) + '</small>';
    el('pcDLabel').textContent = wall ? 'Depth off wall' : 'Depth';
    var catObj = catById(el('pcCatalog').value), cost = pcVal('pcCost');
    el('pcPrice').placeholder = cost != null ? String(C.retail({ cost: cost }, catObj)) + (catObj && catObj.markup ? ' (cost + ' + catObj.markup + '%)' : '') : 'Cost plus markup';
    el('pcPriceNote').textContent = 'Clients see the client price in rooms, the budget, and the design book. Leave it blank to use trade cost plus the catalog markup' + (catObj && catObj.markup ? ' (' + catObj.markup + '%)' : '') + '.';
  }
  /* draw a shape by its art key, through a temporary definition */
  function artFor(a, w, d, col) {
    var tmp = 'cx__preview'; C.byType[tmp] = { type: tmp, art: a, w: w, d: d, color: col };
    var out = C.art(tmp, w, d, col); delete C.byType[tmp]; return out;
  }
  function pcShowPhoto() {
    var src = pc.fileUrl || (pc.photo ? RC.assets.resolveSrc(pc.photo) : '') || el('pcPhotoUrl').value.trim();
    el('pcPhoto').innerHTML = src ? '<img src="' + U.esc(src) + '" alt="">' : '<span>No photo</span>';
    el('pcPhoto').classList.toggle('has-photo', !!src);
  }

  /* ---------- fill in from a product page link ---------- */
  var ln = { run: 0, photoRun: 0, p: null, busy: false, autoCat: '' };
  function lnNote(msg, warn) { var n = el('pcLinkNote'); n.textContent = msg || ''; n.hidden = !msg; n.classList.toggle('is-warn', !!warn); }
  function lnBusy(on) { ln.busy = on; el('pcRead').disabled = on; el('pcReadTxt').textContent = on ? 'Reading...' : pc.id ? 'Refresh' : 'Fill in'; }
  function lnReset() {
    ln.run++; ln.photoRun++; ln.p = null; ln.autoCat = ''; lnBusy(false); lnNote('');
    el('pcVarRow').hidden = true; el('pcVar').innerHTML = ''; el('pcPicks').hidden = true; el('pcPicks').innerHTML = '';
    el('pcSave').disabled = false;
  }
  function lnPicks(on) {
    var list = ln.p ? ln.p.photos : [];
    el('pcPicks').hidden = list.length < 2;
    el('pcPicks').innerHTML = list.length < 2 ? '' : list.map(function (u, i) { return '<button type="button" data-pick="' + i + '" aria-pressed="' + (u === on) + '" aria-label="Use photo ' + (i + 1) + '"><img src="' + U.esc(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></button>'; }).join('');
  }
  /* copy the photo now, so the preview shows what will be saved. If it cannot be copied the link is kept. */
  function lnPhoto(url) {
    var run = ++ln.photoRun;
    lnPicks(url);
    if (pc.fileUrl) URL.revokeObjectURL(pc.fileUrl);
    pc.file = null; pc.fileUrl = ''; pc.photo = ''; pc.cleaned = false;
    el('pcPhotoUrl').value = url; pcShowPhoto();
    el('pcPhoto').classList.add('is-busy');
    /* saving waits for the copy, or the piece would lose its photo */
    el('pcSave').disabled = true;
    var clean = el('pcBg').checked;
    return grabPhoto(url).then(function (b) { return clean ? removeWhite(b) : b; }).then(function (b) {
      if (run !== ln.photoRun) return;
      pc.file = b; pc.cleaned = clean; pc.fileUrl = URL.createObjectURL(b); pcShowPhoto();
    }).catch(function () { /* the link stays in the photo field */ }).then(function () {
      if (run === ln.photoRun) { el('pcPhoto').classList.remove('is-busy'); el('pcSave').disabled = false; }
    });
  }
  /* another photo was chosen by hand: forget the one still on its way */
  function lnStopPhoto() { ln.photoRun++; el('pcPhoto').classList.remove('is-busy'); el('pcSave').disabled = false; lnPicks(''); }
  function lnSize(s) {
    if (pc.unit !== 'in') { pc.unit = 'in'; pcUnits(); }
    [['pcW', 'w'], ['pcD', 'd'], ['pcH', 'h']].forEach(function (f) { el(f[0]).value = s[f[1]] ? round(s[f[1]], 3) : ''; });
  }
  function lnFill(p) {
    ln.p = p;
    el('pcUrl').value = p.url; el('pcName').value = p.name;
    /* a wall piece can only be told from its name: "Wall" in a store's category is often a room or a collection */
    var cat = C.guessCat(p.name) === 'Wall' ? 'Wall' : C.guessCat(p.name) || C.guessCat(p.category);
    if (cat) el('pcCat').value = cat;
    if (p.w) lnSize(p); else if (!pc.id) lnSize({});
    var usd = p.currency === 'USD';
    if (usd && p.price != null) el('pcPrice').value = p.price; else if (!pc.id) el('pcPrice').value = '';
    if (p.sku) el('pcSku').value = p.sku;
    if (p.finish) el('pcDesc').value = p.finish; else if (!pc.id) el('pcDesc').value = '';
    /* the catalog: this brand's own one when there is one, otherwise offer to start it */
    if (!pc.id && p.brand) {
      var key = p.brand.toLowerCase(), sel = el('pcCatalog'), hit = cats().filter(function (c) { return c.id !== 'cat_mine' && [c.name, c.brand].some(function (n) { return n && n.toLowerCase() === key; }); })[0];
      var o = sel.querySelector('option[value="__brand"]'); if (o) o.remove();
      /* a second link may be another brand: undo the catalog picked for the first one, not one picked by hand */
      if (ln.autoCat && sel.value === ln.autoCat) sel.value = pc.cat;
      ln.autoCat = '';
      if (hit) { if (pc.cat === 'cat_mine' && sel.value === 'cat_mine') sel.value = ln.autoCat = hit.id; }
      else { o = document.createElement('option'); o.value = '__brand'; o.textContent = 'New catalog: ' + p.brand; sel.insertBefore(o, sel.lastElementChild); }
      if (!sel.value) sel.value = pc.cat;
    }
    el('pcVarRow').hidden = !p.variants.length;
    el('pcVar').innerHTML = p.variants.map(function (v, i) { return '<option value="' + i + '">' + U.esc(v.title || 'Option ' + (i + 1)) + (v.price != null && usd ? ', ' + U.money(v.price, true) : '') + '</option>'; }).join('');
    if (p.variants.length) el('pcVar').value = String(p.variant || 0);
    lnTell(); pcPreview();
    if (p.photos.length) lnPhoto(p.photos[0]); else lnPicks('');
  }
  function lnTell() {
    var p = ln.p, warn = [], wall = el('pcCat').value === 'Wall', w = pcVal('pcW'), d = pcVal('pcD'), h = pcVal('pcH');
    if (!w || (!d && !wall)) warn.push('The size is not on that page in a form that can be read. Add it from the brand\'s spec sheet.');
    else if (p.many_sizes) warn.push('That page lists more than one size. Check that this is the right one.');
    else if (!h) warn.push('No height was found. Add it if you know it.');
    if (p.currency !== 'USD' && p.price != null) warn.push('The price there is ' + p.price.toLocaleString('en-US') + ' ' + p.currency + ', so add the dollar price yourself.');
    else if (p.price == null) warn.push('No price was found.');
    else if (p.price_from) warn.push('The price is the lowest one on that page.');
    var dup = null;
    if (!pc.id) cats().forEach(function (c) { c.items.forEach(function (it) { if (!dup && ((it.url && it.url === el('pcUrl').value) || (p.sku && it.sku === el('pcSku').value && it.name.toLowerCase() === p.name.toLowerCase()))) dup = c; }); });
    if (dup) warn.push('You already have this piece in ' + dup.name + '.');
    lnNote('Filled in from ' + p.site + '. ' + (warn.length ? warn.join(' ') : 'Check the details, then save.'), warn.length > 0);
  }
  /* a new link could not be read: do not leave the last product's details sitting beside it */
  function lnForget() {
    if (pc.id || !ln.p) return;
    ln.p = null; el('pcVarRow').hidden = true; lnPicks('');
    ['pcName', 'pcW', 'pcD', 'pcH', 'pcPrice', 'pcSku', 'pcDesc', 'pcPhotoUrl'].forEach(function (id) { el(id).value = ''; });
    if (pc.fileUrl) URL.revokeObjectURL(pc.fileUrl);
    pc.file = null; pc.fileUrl = ''; pc.photo = ''; pcShowPhoto(); pcPreview();
  }
  function lnRead() {
    var url = el('pcUrl').value.trim(); if (ln.busy) return;
    if (!url) { lnNote('Paste the link to a product page first.', true); el('pcUrl').focus(); return; }
    if (!RC.cloud || !RC.cloud.on()) { lnNote('Sign in to fill in a piece from its link. You can still add it by hand here.', true); return; }
    var run = ++ln.run; ln.photoRun++; el('pcSave').disabled = false; el('pcPhoto').classList.remove('is-busy');
    lnBusy(true); lnNote('Reading the product page...');
    RC.cloud.readProduct(url).then(function (p) { if (run === ln.run) { lnBusy(false); lnFill(p); } }).catch(function (e) {
      if (run !== ln.run) return;
      lnForget();
      lnBusy(false); lnNote(e.offline ? 'You are offline. Try again when the connection is back.' : e.message || 'That page could not be read.', true);
    });
  }

  K.openPiece = function (itemId, catId, fromLink) {
    var c = catById(catId || current) || catById('cat_mine'), it = itemId ? c.items.filter(function (x) { return x.id === itemId; })[0] : null;
    pc = { id: it ? it.id : null, cat: c.id, unit: 'in', photo: it && it.photo || '', file: null, fileUrl: '', model: it && it.model || '', modelName: it && it.modelName || '', modelFile: null };
    el('pcTitle').textContent = it ? 'Edit piece' : fromLink ? 'Add a piece from a link' : 'Add a piece';
    el('pcSave').textContent = it ? 'Save piece' : 'Add piece';
    el('pcDelete').hidden = !it;
    el('pcCatalog').innerHTML = cats().map(function (x) { return '<option value="' + x.id + '">' + U.esc(x.name) + '</option>'; }).join('') + '<option value="__new">New brand catalog...</option>';
    el('pcCatalog').value = c.id;
    el('pcCat').innerHTML = C.cats.map(function (x) { return '<option>' + x + '</option>'; }).join('');
    el('pcName').value = it ? it.name : ''; el('pcCat').value = it ? it.cat || 'Seating' : 'Seating';
    el('pcW').value = it ? round(it.w, 3) : ''; el('pcD').value = it ? round(it.d, 3) : ''; el('pcH').value = it && it.h ? round(it.h, 3) : '';
    el('pcCost').value = it && it.cost != null ? it.cost : ''; el('pcPrice').value = it && it.price != null ? it.price : '';
    el('pcSku').value = it ? it.sku || '' : ''; el('pcUrl').value = it ? it.url || '' : ''; el('pcDesc').value = it ? it.desc || '' : '';
    el('pcColor').value = it && it.color ? it.color : '#c9b79c';
    el('pcPhotoUrl').value = it && it.photo && !/^idb:/.test(it.photo) ? it.photo : '';
    el('pcBg').checked = true;
    lnReset();
    pcUnits(); pcShowPhoto(); pcShowModel(); pcPreview();
    var d = el('dlgPiece'); d.returnValue = ''; d.showModal();
    setTimeout(function () { el(fromLink ? 'pcUrl' : 'pcName').focus(); }, 30);
  };
  function pcSave() {
    var name = el('pcName').value.trim();
    if (!name) { U.toast('Give the piece a name', 'warn'); return; }
    var catId = el('pcCatalog').value, c = catId === '__new' || catId === '__brand' ? null : catById(catId);
    var w = pcInches('pcW'), d = pcInches('pcD'), h = pcInches('pcH'), cat = el('pcCat').value;
    if (!w || (!d && cat !== 'Wall')) { U.toast('Add the width and depth so the piece draws to scale', 'warn'); return; }
    if (!c) c = newCatalog(catId === '__brand' && ln.p ? ln.p.brand : 'New brand');
    var photoJob;
    if (pc.file) photoJob = storePhoto(pc.file, el('pcBg').checked && !pc.cleaned);
    else if (el('pcPhotoUrl').value.trim() && el('pcPhotoUrl').value.trim() !== pc.photo) {
      var url = el('pcPhotoUrl').value.trim();
      photoJob = fetchPhoto(url, el('pcBg').checked).catch(function () { return url; });
    } else if (!el('pcPhotoUrl').value.trim() && pc.photo && !/^idb:/.test(pc.photo)) photoJob = Promise.resolve('');
    else photoJob = Promise.resolve(pc.photo);
    var modelJob = pc.modelFile ? RC.db.putMedia(new Blob([pc.modelFile], { type: 'model/gltf-binary' })).then(function (id) { return { model: 'idb:' + id, modelName: pc.modelFile.name.slice(0, 80) }; })
      : Promise.resolve({ model: pc.model || '', modelName: pc.model ? pc.modelName || '' : '' });
    Promise.all([photoJob, modelJob]).then(function (res) {
      var photo = res[0], mdl = res[1];
      var rec = { name: name.slice(0, 80), cat: cat, w: w, d: d || 2, h: h, cost: pcVal('pcCost'), price: pcVal('pcPrice'), sku: el('pcSku').value.trim(), url: el('pcUrl').value.trim(),
        desc: el('pcDesc').value.trim(), color: el('pcColor').value, photo: photo || '', model: mdl.model, modelName: mdl.modelName, art: C.guessArt(cat, name), check: false };
      var old = pc.id && catById(pc.cat), idx = old ? old.items.findIndex(function (x) { return x.id === pc.id; }) : -1;
      if (idx > -1 && old.id !== c.id) old.items.splice(idx, 1);
      if (idx > -1 && old.id === c.id) Object.assign(old.items[idx], rec);
      else c.items.push(Object.assign({ id: pc.id || U.uid('pc') }, rec));
      current = c.id;
      store.saveCatalogs();
      K.warm().then(function () { store.emit('catalog'); K.render(); });
      U.toast(name + (pc.id ? ' saved' : ' added to ' + c.name));
    }).catch(function () { U.toast('That photo or 3D model could not be saved', 'warn'); });
  }

  /* ---------- spreadsheet import ---------- */
  var FIELDS = [
    ['name', 'Name', /^(product|item)?\s*(name|title)$|^product$|^item$|^description$/],
    ['sku', 'SKU', /sku|item\s*(#|no|number)|model|style\s*(#|no)|^code$|product\s*code|part/],
    ['cat', 'Category', /categ|^type$|product\s*type|class|department/],
    ['w', 'Width', /^w$|width|\bwide\b|\bw\s*\(/],
    ['d', 'Depth', /^d$|depth|\bdeep\b|\bd\s*\(|^length$|^l$/],
    ['h', 'Height', /^h$|height|\btall\b|\bh\s*\(/],
    ['dims', 'Dimensions (one column)', /dimension|^size$|measure|overall/],
    ['cost', 'Trade cost', /cost|trade|wholesale|dealer|\bnet\b|designer\s*price/],
    ['price', 'Client price', /retail|msrp|map\b|list\s*price|^price$|sale\s*price/],
    ['url', 'Product link', /url|link|web|page/],
    ['photo', 'Photo link', /image|photo|picture|img|thumbnail/],
    ['finish', 'Finish or color', /color|colour|finish|fabric|material|upholster/],
    ['desc', 'Details', /desc|detail|notes?|feature/]
  ];
  var im = { rows: [], head: [], map: {}, file: '' };
  function guessMap(head, saved) {
    var map = {}, used = {};
    if (saved && saved.map) Object.keys(saved.map).forEach(function (f) { var i = head.indexOf(saved.map[f]); if (i > -1) { map[f] = i; used[i] = 1; } });
    FIELDS.forEach(function (f) {
      if (map[f[0]] != null) return;
      for (var i = 0; i < head.length; i++) {
        if (used[i]) continue;
        var h = String(head[i] || '').toLowerCase().trim();
        if (f[0] === 'url' && /image|photo|img/.test(h)) continue;
        if (f[0] === 'name' && /brand|vendor|categ/.test(h)) continue;
        if (f[2].test(h)) { map[f[0]] = i; used[i] = 1; return; }
      }
    });
    return map;
  }
  function cell(row, f) { var i = im.map[f]; return i == null || i < 0 ? '' : String(row[i] == null ? '' : row[i]).trim(); }
  function rowToPiece(row, unit) {
    var name = cell(row, 'name'); if (!name) return null;
    var conv = function (v) { var n = num(v); if (isNaN(n) || n <= 0) return null; return unit === 'cm' || /cm/i.test(v) ? cm2in(n) : n; };
    var w = conv(cell(row, 'w')), d = conv(cell(row, 'd')), h = conv(cell(row, 'h'));
    if ((!w || !d || !h) && cell(row, 'dims')) { var p = parseDims(cell(row, 'dims'), unit); w = w || p.w; d = d || p.d; h = h || p.h; }
    var rawCat = cell(row, 'cat'), cat = C.guessCat(name) === 'Wall' ? 'Wall' : C.guessCat(rawCat) || C.guessCat(name) || 'Decor';
    var art = C.guessArt(cat, name + ' ' + rawCat), check = false;
    if (!w || (!d && cat !== 'Wall')) {
      check = true;
      var like = C.items.filter(function (x) { return !x.custom && x.art === art; })[0];
      w = w || (like ? like.w : 24); d = d || (like ? (like.wall ? like.d : like.d) : 24);
    }
    var finish = cell(row, 'finish'), color = /^#[0-9a-f]{6}$/i.test(finish) ? finish : null;
    var desc = [finish && !color ? finish : '', cell(row, 'desc')].filter(Boolean).join(' | ').slice(0, 140);
    return { name: name.slice(0, 80), cat: cat, art: art, w: round(w, 3), d: round(d || 2, 3), h: h ? round(h, 3) : null, cost: money(cell(row, 'cost')), price: money(cell(row, 'price')),
      sku: cell(row, 'sku').slice(0, 60), url: /^https?:\/\//i.test(cell(row, 'url')) ? cell(row, 'url') : '', photoUrl: /^https?:\/\//i.test(cell(row, 'photo')) ? cell(row, 'photo').split(/[\s,|]+/)[0] : '',
      desc: desc, color: color, check: check };
  }
  function imTargetCat() { var v = el('imTarget').value; return v === '__new' ? null : catById(v); }
  function renderMap() {
    var head = im.head, opts = '<option value="-1">Not in this file</option>' + head.map(function (h, i) { return '<option value="' + i + '">' + U.esc(h || ('Column ' + (i + 1))) + '</option>'; }).join('');
    el('imMap').innerHTML = FIELDS.map(function (f) {
      return '<label class="field"><span>' + f[1] + (f[0] === 'name' ? ' *' : '') + '</span><select data-map="' + f[0] + '">' + opts + '</select></label>';
    }).join('');
    U.$$('#imMap [data-map]').forEach(function (s) { var v = im.map[s.getAttribute('data-map')]; s.value = v == null ? '-1' : String(v); });
  }
  function renderPreview() {
    var unit = el('imUnit').value, pieces = im.rows.map(function (r) { return rowToPiece(r, unit); });
    var ok = pieces.filter(Boolean), checks = ok.filter(function (p) { return p.check; }).length, skipped = pieces.length - ok.length;
    var c = imTargetCat(), mk = Number(el('imMarkup').value) || 0, existing = c ? c.items : [];
    var updates = ok.filter(function (p) { return existing.some(function (x) { return (p.sku && x.sku === p.sku) || x.name.toLowerCase() === p.name.toLowerCase(); }); }).length;
    el('imSummary').textContent = ok.length + (ok.length === 1 ? ' piece' : ' pieces') + (updates ? ', ' + updates + ' already in this catalog (prices and sizes update)' : '') + (checks ? ', ' + checks + ' missing a size (flagged)' : '') + (skipped ? ', ' + skipped + ' rows without a name skipped' : '');
    el('imPreview').innerHTML = '<table><thead><tr><th></th><th>Piece</th><th>Category</th><th>Size (in)</th><th class="num">Cost</th><th class="num">Client price</th></tr></thead><tbody>' +
      ok.slice(0, 8).map(function (p) {
        var retail = C.retail(p, { markup: mk }), pad = Math.max(3, Math.max(p.w, p.d) * 0.08), wall = p.cat === 'Wall', dd = wall ? (p.h || 24) : p.d;
        return '<tr' + (p.check ? ' class="is-check"' : '') + '><td class="im-art"><svg viewBox="' + (-pad) + ' ' + (-pad) + ' ' + (p.w + pad * 2) + ' ' + (dd + pad * 2) + '">' + artFor(p.art, p.w, dd, p.color || '#C9B79C') + '</svg></td>' +
          '<td><strong>' + U.esc(p.name) + '</strong><small>' + U.esc(p.sku || '') + '</small></td><td>' + p.cat + '</td>' +
          '<td>' + (p.check ? '<span class="pill pill-warn xs">Check size</span>' : round(p.w, 1) + ' x ' + round(wall ? p.h || 0 : p.d, 1) + (p.h && !wall ? ' x ' + round(p.h, 1) : '')) + '</td>' +
          '<td class="num">' + (p.cost != null ? U.money(p.cost) : '') + '</td><td class="num">' + (retail ? U.money(retail) : '') + '</td></tr>';
      }).join('') + '</tbody></table>' + (ok.length > 8 ? '<p class="hint">and ' + (ok.length - 8) + ' more</p>' : '');
    el('imGo').disabled = !ok.length || im.map.name == null || im.map.name < 0;
    el('imGo').textContent = ok.length ? 'Import ' + ok.length + (ok.length === 1 ? ' piece' : ' pieces') : 'Import pieces';
  }
  function onTarget() {
    var c = imTargetCat();
    el('imNewWrap').hidden = !!c;
    if (c) {
      el('imMarkup').value = c.markup || '';
      if (c.mapping) { im.map = guessMap(im.head, c.mapping); if (c.mapping.unit) el('imUnit').value = c.mapping.unit; renderMap(); }
    }
    renderPreview();
  }
  K.openImport = function (catId) {
    im = { rows: [], head: [], map: {}, file: '' };
    el('imStep1').hidden = false; el('imStep2').hidden = true; el('imGo').disabled = true; el('imGo').textContent = 'Import pieces';
    el('imTarget').innerHTML = '<option value="__new">New brand catalog</option>' + cats().map(function (c) { return '<option value="' + c.id + '">' + U.esc(c.name) + '</option>'; }).join('');
    el('imTarget').value = catId && catById(catId) ? catId : '__new';
    el('imBrand').value = '';
    var d = el('dlgImport'); d.returnValue = ''; d.showModal();
  };
  function loadFile(f) {
    var isX = /\.xlsx$/i.test(f.name) || /spreadsheetml/.test(f.type);
    if (/\.xls$/i.test(f.name)) { U.toast('Older .xls files are not supported. Open it and save as .xlsx or CSV.', 'warn'); return; }
    var job = isX ? f.arrayBuffer().then(parseXlsx) : f.text().then(parseCsv);
    job.then(function (rows) {
      /* the header is the first row with at least two filled cells */
      var hi = rows.findIndex(function (r) { return r.filter(function (c) { return String(c).trim(); }).length >= 2; });
      if (hi < 0 || rows.length < hi + 2) throw new Error('That sheet needs a header row and at least one product.');
      im.head = rows[hi].map(function (h) { return String(h || '').trim(); }); im.rows = rows.slice(hi + 1); im.file = f.name;
      var c = imTargetCat();
      im.map = guessMap(im.head, c && c.mapping);
      el('imUnit').value = c && c.mapping && c.mapping.unit ? c.mapping.unit : im.head.some(function (h) { return /\(cm\)|\bcm\b/i.test(h); }) ? 'cm' : 'in';
      if (!c && !el('imBrand').value) {
        var bi = im.head.findIndex(function (h) { return /brand|vendor|manufacturer/i.test(h); });
        el('imBrand').value = bi > -1 && im.rows[0] ? String(im.rows[0][bi] || '').trim() : f.name.replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b(price ?list|catalog|products?|export)\b/ig, '').trim().slice(0, 40);
      }
      el('imFileName').textContent = f.name + ', ' + im.rows.length + ' rows';
      el('imStep1').hidden = true; el('imStep2').hidden = false;
      renderMap(); onTarget();
    }).catch(function (err) { U.toast(err && err.message ? err.message : 'That file could not be read', 'warn'); });
  }
  function runImport() {
    var unit = el('imUnit').value, c = imTargetCat();
    if (!c) c = newCatalog((el('imBrand').value || 'New brand').trim());
    c.markup = Math.max(0, Number(el('imMarkup').value) || 0);
    var mapByName = {}; Object.keys(im.map).forEach(function (f) { if (im.map[f] > -1) mapByName[f] = im.head[im.map[f]]; });
    c.mapping = { map: mapByName, unit: unit };
    var pieces = im.rows.map(function (r) { return rowToPiece(r, unit); }).filter(Boolean), added = 0, updated = 0, wantPhotos = el('imPhotos').checked, photoJobs = [];
    pieces.forEach(function (p) {
      var found = c.items.filter(function (x) { return (p.sku && x.sku === p.sku) || x.name.toLowerCase() === p.name.toLowerCase(); })[0];
      var rec = { name: p.name, cat: p.cat, art: p.art, w: p.w, d: p.d, h: p.h, cost: p.cost, price: p.price, sku: p.sku, url: p.url, desc: p.desc, color: p.color, check: p.check };
      if (found) { if (p.check) { delete rec.w; delete rec.d; delete rec.check; } Object.assign(found, rec); updated++; }
      else { found = Object.assign({ id: U.uid('pc'), photo: p.photoUrl }, rec); c.items.push(found); added++; }
      if (p.photoUrl && (!found.photo || !/^idb:/.test(found.photo))) { found.photo = p.photoUrl; if (wantPhotos) photoJobs.push({ it: found, url: p.photoUrl }); }
    });
    current = c.id;
    store.saveCatalogs();
    U.toast(added + ' added' + (updated ? ', ' + updated + ' updated' : '') + ' in ' + c.name);
    K.open(c.id);
    /* product photos: a few at a time; brands that block this keep the photo link instead */
    if (photoJobs.length) {
      var saved = 0, i = 0;
      var next = function () {
        if (i >= photoJobs.length) return Promise.resolve();
        var j = photoJobs[i++];
        return fetchPhoto(j.url, true).then(function (src) { j.it.photo = src; saved++; }).catch(function () {}).then(next);
      };
      Promise.all([next(), next(), next(), next()]).then(function () {
        if (saved) { store.saveCatalogs(); K.warm().then(function () { store.emit('catalog'); K.render(); }); }
        U.toast(saved ? saved + ' product ' + (saved === 1 ? 'photo' : 'photos') + ' saved' + (saved < photoJobs.length ? ', ' + (photoJobs.length - saved) + ' kept as links' : '') : 'Product photos kept as links (the brand\'s site does not allow copies)');
      });
    }
  }
  function sampleSheet() {
    var rows = [['Product Name', 'SKU', 'Category', 'Width (in)', 'Depth (in)', 'Height (in)', 'Trade Cost', 'Retail Price', 'Finish', 'Product URL', 'Image URL'],
      ['Rune Swivel Dining Chair', 'DIC-DUNE-BE', 'Dining Chairs', '23.625', '22.0625', '30', '210', '299', 'Beige velvet', 'https://modani.com/products/rune-swivel-dining-chair-beige', ''],
      ['Harper Sofa 3-Seat', 'SOF-HARP-3', 'Sofas', '86', '38', '33', '1180', '1695', 'Ivory performance linen', '', ''],
      ['Oval Travertine Coffee Table', 'TBL-OVL-TR', 'Coffee Tables', '52', '30', '15', '640', '920', 'Honed travertine', '', ''],
      ['Arc Floor Lamp', 'LMP-ARC-BR', 'Lighting', '16', '40', '78', '165', '245', 'Brass', '', ''],
      ['Brass Wall Sconce', 'SCN-BR-01', 'Wall Lighting', '6', '7', '12', '58', '95', 'Brass, linen shade', '', ''],
      ['Hand Knotted Rug 8x10', 'RUG-HK-810', 'Rugs', '96', '120', '0.5', '890', '1290', 'Ivory wool', '', '']];
    U.download('designdesk-catalog-sample.csv', rows.map(function (r) { return r.map(function (c) { return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n'), 'text/csv');
  }

  K.init = function () {
    el('btnCatalogs').addEventListener('click', function () { K.open(); });
    el('btnAddPiece').addEventListener('click', function () { K.openPiece(null, 'cat_mine'); });
    el('btnAddLink').addEventListener('click', function () { K.openPiece(null, 'cat_mine', true); });
    el('btnImportCatalog').addEventListener('click', function () { K.openImport(); });
    el('catList').addEventListener('click', function (e) {
      var t = e.target.closest('[data-ctoggle]');
      if (t) {
        var id = t.getAttribute('data-ctoggle');
        if (id === 'demo') { store.library.demoOn = store.library.demoOn === false; store.saveLibrary(); store.emit('catalog'); }
        else saveCat(function () { var c = catById(id); c.on = c.on === false; }, true);
        K.render(); return;
      }
      var p = e.target.closest('[data-cat]'); if (p) { current = p.getAttribute('data-cat'); itemQuery = ''; K.render(); }
    });
    el('catNew').addEventListener('click', function () { var c = newCatalog('New brand'); current = c.id; K.render(); setTimeout(function () { var n = el('catName'); if (n) { n.focus(); n.select(); } }, 30); });
    el('catMain').addEventListener('change', function (e) {
      var c = catById(current); if (!c) return;
      if (e.target.id === 'catName') saveCat(function () { var v = e.target.value.trim() || 'Untitled catalog'; c.name = v; if (c.id !== 'cat_mine') c.brand = v; });
      if (e.target.id === 'catMarkup') saveCat(function () { c.markup = Math.max(0, Number(e.target.value) || 0); });
    });
    el('catMain').addEventListener('input', function (e) {
      if (e.target.id === 'catItemSearch') { itemQuery = e.target.value; var pos = e.target.selectionStart; renderMain(); var s = el('catItemSearch'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }
    });
    el('catMain').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-iedit]'); if (ed) { K.openPiece(ed.getAttribute('data-iedit'), current); return; }
      var a = e.target.closest('[data-cact]'); if (!a) return;
      var act = a.getAttribute('data-cact'), c = catById(current);
      if (act === 'add') K.openPiece(null, current);
      if (act === 'link') K.openPiece(null, current, true);
      if (act === 'import') K.openImport(current);
      if (act === 'del') {
        Promise.all(c.items.map(function (it) { return inUse('cx_' + it.id); })).then(function (ns) {
          var n = ns.reduce(function (a2, b) { return a2 + b; }, 0);
          return U.confirm('Delete ' + c.name + '?', 'This removes ' + catCount(c) + ' from your catalogs.' + (n ? ' ' + n + (n === 1 ? ' piece is' : ' pieces are') + ' placed in your rooms and will be removed from them.' : '') + ' Turning the catalog off hides it without deleting.', 'Delete catalog');
        }).then(function (ok) {
          if (!ok) return;
          var i = cats().indexOf(c); cats().splice(i, 1); current = 'cat_mine';
          store.saveCatalogs(); K.render(); U.toast(c.name + ' deleted');
        });
      }
    });
    /* piece dialog */
    el('pcRead').addEventListener('click', lnRead);
    el('pcUrl').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); lnRead(); } });
    /* pasting a link into an empty new piece reads it right away */
    el('pcUrl').addEventListener('paste', function () {
      setTimeout(function () { if (!pc.id && !el('pcName').value.trim() && /^https?:\/\/\S+$/i.test(el('pcUrl').value.trim()) && RC.cloud && RC.cloud.on()) lnRead(); }, 0);
    });
    el('pcVar').addEventListener('change', function () {
      var v = ln.p && ln.p.variants[Number(el('pcVar').value)]; if (!v) return;
      if (v.price != null && ln.p.currency === 'USD') { el('pcPrice').value = v.price; ln.p.price_from = false; }
      if (v.sku) el('pcSku').value = v.sku;
      if (v.title) el('pcDesc').value = v.title.slice(0, 140);
      if (v.url) el('pcUrl').value = v.url;
      if (v.size && v.size.w) { lnSize({ w: v.size.w, d: v.size.d || pcVal('pcD'), h: v.size.h || pcVal('pcH') }); ln.p.many_sizes = false; }
      lnTell(); pcPreview();
      if (v.photo && v.photo !== el('pcPhotoUrl').value) lnPhoto(v.photo);
    });
    /* a store that refuses to show its photos elsewhere: drop the broken thumbnail */
    el('pcPicks').addEventListener('error', function (e) { var b = e.target.closest && e.target.closest('[data-pick]'); if (b) b.remove(); }, true);
    el('pcPicks').addEventListener('click', function (e) { var b = e.target.closest('[data-pick]'); if (b && ln.p) lnPhoto(ln.p.photos[Number(b.getAttribute('data-pick'))]); });
    ['pcName', 'pcW', 'pcD', 'pcH', 'pcCost', 'pcColor'].forEach(function (id) { el(id).addEventListener('input', pcPreview); });
    ['pcCat', 'pcCatalog'].forEach(function (id) { el(id).addEventListener('change', pcPreview); });
    U.$$('#dlgPiece [data-unit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var to = b.getAttribute('data-unit'); if (to === pc.unit) return;
        /* the numbers stay as typed and are read in the new unit; the outline below shows the result in inches */
        pc.unit = to; pcUnits(); pcPreview();
      });
    });
    el('pcPhotoFile').addEventListener('change', function (e) {
      var f = e.target.files[0]; e.target.value = ''; if (!f || !/^image\//.test(f.type)) return;
      lnStopPhoto();
      pc.file = f; pc.cleaned = false; if (pc.fileUrl) URL.revokeObjectURL(pc.fileUrl);
      if (el('pcBg').checked) removeWhite(f).then(function (b) { pc.file = b; pc.cleaned = true; pc.fileUrl = URL.createObjectURL(b); pcShowPhoto(); });
      else { pc.fileUrl = URL.createObjectURL(f); pcShowPhoto(); }
    });
    el('pcPhotoUrl').addEventListener('change', function () { lnStopPhoto(); pc.file = null; pc.fileUrl = ''; if (el('pcPhotoUrl').value.trim()) pc.photo = pc.photo && /^idb:/.test(pc.photo) ? '' : pc.photo; pcShowPhoto(); });
    el('pcPhotoClear').addEventListener('click', function () { lnStopPhoto(); pc.file = null; pc.fileUrl = ''; pc.photo = ''; el('pcPhotoUrl').value = ''; pcShowPhoto(); });
    el('pcModelFile').addEventListener('change', function (e) {
      var f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (f.size > MODEL_MAX) { U.toast('That 3D model is over 15 MB. Ask the brand for a lighter .glb.', 'warn'); return; }
      f.slice(0, 4).arrayBuffer().then(function (b) {
        if (String.fromCharCode.apply(null, new Uint8Array(b)) !== 'glTF') { U.toast('Use a .glb file (binary glTF). Other 3D formats are not supported yet.', 'warn'); return; }
        pc.modelFile = f; pcShowModel();
      });
    });
    el('pcModelClear').addEventListener('click', function () { pc.modelFile = null; pc.model = ''; pc.modelName = ''; pcShowModel(); });
    el('pcDelete').addEventListener('click', function () {
      var c = catById(pc.cat), it = c && c.items.filter(function (x) { return x.id === pc.id; })[0]; if (!it) return;
      inUse('cx_' + it.id).then(function (n) {
        return U.confirm('Delete ' + it.name + '?', n ? 'It is placed ' + n + (n === 1 ? ' time' : ' times') + ' in your rooms and will be removed from them.' : 'It is not placed in any room.', 'Delete piece');
      }).then(function (ok) {
        if (!ok) return;
        el('dlgPiece').close('cancel');
        c.items.splice(c.items.indexOf(it), 1); store.saveCatalogs(); K.render(); U.toast(it.name + ' deleted');
      });
    });
    el('dlgPiece').addEventListener('close', function () { if (el('dlgPiece').returnValue === 'ok') pcSave(); });
    /* import dialog */
    el('imFile').addEventListener('change', function (e) { var f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); });
    el('imSample').addEventListener('click', function (e) { e.preventDefault(); sampleSheet(); });
    el('imTarget').addEventListener('change', onTarget);
    el('imUnit').addEventListener('change', renderPreview);
    el('imMarkup').addEventListener('input', renderPreview);
    el('imMap').addEventListener('change', function (e) { var s = e.target.closest('[data-map]'); if (!s) return; im.map[s.getAttribute('data-map')] = Number(s.value); renderPreview(); });
    var drop = U.$('#imStep1 .drop-zone');
    ['dragover', 'dragenter'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
    ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('is-over'); }); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) loadFile(f); });
    el('dlgImport').addEventListener('close', function () { if (el('dlgImport').returnValue === 'ok') runImport(); });
    store.subscribe(function (s, reason) { if (reason === 'catalog' || reason === 'replace') K.render(); });
    K.warm();
  };
})();
