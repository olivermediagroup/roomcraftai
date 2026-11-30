/* RoomCraft AI: your own color palettes. Import from swatch files, images, pasted colors, share links, or a palette API.
   Palettes belong to the project (every room can use them) and travel in the exported project file.
   API keys stay in this browser only and are never written to the project file. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var P = (RC.palettes = {});
  var MAX = 24, KEYS = 'roomcraft.palettekeys';
  var applyTo = 'wall';            /* wall | floor | mood */
  var draft = null;                /* palette being previewed in the dialog */

  /* ---------- color helpers ---------- */
  function validHex(h) { return typeof h === 'string' && /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h.trim()); }
  function hex(h) { h = h.trim(); return U.normHex(h.charAt(0) === '#' ? h : '#' + h); }
  function rgbHex(r, g, b) { return U.normHex(U.rgbToHex(r, g, b)); }
  function hsl(h) {
    var c = U.hexToRgb(h).map(function (v) { return v / 255; }), mx = Math.max.apply(null, c), mn = Math.min.apply(null, c), l = (mx + mn) / 2, d = mx - mn, s = 0, hu = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (mx === c[0]) hu = 60 * (((c[1] - c[2]) / d) % 6); else if (mx === c[1]) hu = 60 * ((c[2] - c[0]) / d + 2); else hu = 60 * ((c[0] - c[1]) / d + 4);
    }
    return [(hu + 360) % 360, s, l];
  }
  function dist(a, b) { var x = U.hexToRgb(a), y = U.hexToRgb(b); return Math.sqrt(Math.pow(x[0] - y[0], 2) * 0.3 + Math.pow(x[1] - y[1], 2) * 0.59 + Math.pow(x[2] - y[2], 2) * 0.11); }

  /* a readable name for an unnamed color, e.g. "Soft Sage" or "Deep Navy" */
  var HUES = [[12, 'Red'], [24, 'Brick'], [40, 'Terracotta'], [52, 'Amber'], [64, 'Mustard'], [80, 'Olive'], [150, 'Green'], [175, 'Teal'], [200, 'Sky'], [235, 'Blue'], [255, 'Navy'], [280, 'Indigo'], [310, 'Violet'], [340, 'Plum'], [361, 'Rose']];
  P.describe = function (h) {
    var t = hsl(h), hu = t[0], s = t[1], l = t[2], base;
    if (s < 0.12 || (l > 0.9 && s < 0.35)) {
      base = l > 0.93 ? 'White' : l > 0.82 ? (hu > 20 && hu < 70 && s > 0.04 ? 'Ivory' : 'Mist') : l > 0.62 ? (hu > 15 && hu < 60 && s > 0.05 ? 'Taupe' : 'Stone') : l > 0.35 ? 'Gray' : l > 0.15 ? 'Charcoal' : 'Black';
      return base;
    }
    for (var i = 0; i < HUES.length; i++) if (hu < HUES[i][0]) { base = HUES[i][1]; break; }
    if (base === 'Green' && s < 0.35) base = 'Sage';
    if ((base === 'Terracotta' || base === 'Brick') && l > 0.7) base = 'Peach';
    if (base === 'Amber' && l < 0.35) base = 'Bronze';
    var pre = l > 0.8 ? 'Pale' : l > 0.64 ? 'Soft' : l < 0.22 ? 'Deep' : l < 0.36 ? 'Dark' : '';
    return (pre ? pre + ' ' : '') + base;
  };

  function cleanName(s) {
    s = String(s || '').replace(/^[\s\-_:;,.|=>"'`(){}\[\]#*]+|[\s\-_:;,.|=>"'`(){}\[\]#*]+$/g, '').replace(/^--/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || /^(color|colour|hex|rgb|value)$/i.test(s) || /^\d+$/.test(s)) return '';
    if (s === s.toLowerCase() && s.indexOf('.') < 0) s = s.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
    return s.slice(0, 40);
  }

  function finish(list) {
    var out = [], seen = {};
    list.forEach(function (c) {
      if (!c || !validHex(c.hex)) return;
      var h = hex(c.hex); if (seen[h]) return; seen[h] = 1;
      out.push({ hex: h, name: cleanName(c.name) || P.describe(h) });
    });
    return out.slice(0, MAX);
  }

  /* ---------- parsers ---------- */
  function fromJson(o) {
    var found = [], title = '';
    function val(x) { return typeof x === 'string' ? x : x && typeof x === 'object' ? (x.value || x.hex || x.clean || '') : ''; }
    function walk(x, depth, key) {
      if (depth > 8 || found.length >= MAX * 2 || x == null) return;
      var hint = key && !/^\d+$/.test(key) && !/^(value|hex|color|colors|colour|swatches|palette|result|data)$/i.test(key) ? key : '';
      if (typeof x === 'string') { if (validHex(x) && (x.charAt(0) === '#' || x.length === 6)) found.push({ hex: x, name: hint }); return; }
      if (Array.isArray(x)) {
        if (x.length >= 3 && x.length <= 4 && x.slice(0, 3).every(function (n) { return typeof n === 'number' && n >= 0 && n <= 255; })) { found.push({ hex: rgbHex(x[0], x[1], x[2]) }); return; }
        x.forEach(function (v) { walk(v, depth + 1, ''); }); return;
      }
      if (typeof x === 'object') {
        var h = val(x.hex) || val(x.color) || val(x.colour) || val(x.code) || (typeof x.value === 'string' ? x.value : '');
        if (!validHex(h) && x.rgb && typeof x.rgb === 'object' && 'r' in x.rgb) h = rgbHex(x.rgb.r, x.rgb.g, x.rgb.b);
        if (!validHex(h) && 'r' in x && 'g' in x && 'b' in x && typeof x.r === 'number') h = x.r <= 1 && x.g <= 1 && x.b <= 1 ? rgbHex(x.r * 255, x.g * 255, x.b * 255) : rgbHex(x.r, x.g, x.b);
        if (validHex(h)) { found.push({ hex: h, name: val(x.name) || val(x.title) || val(x.label) || hint }); return; }
        Object.keys(x).forEach(function (k) {
          walk(x[k], depth + 1, k);
        });
      }
    }
    function titleOf(x) { return x && typeof x === 'object' && !Array.isArray(x) ? (typeof x.name === 'string' && !validHex(x.name) && x.name) || (typeof x.title === 'string' && x.title) || '' : ''; }
    title = titleOf(o);
    if (!title && o && typeof o === 'object') Object.keys(o).some(function (k) { title = titleOf(o[k]); return !!title; });
    walk(o, 0, '');
    return { name: title, colors: finish(found) };
  }

  function fromText(text) {
    text = String(text || '');
    var t = text.trim();
    if (/^[\[{]/.test(t)) { try { return fromJson(JSON.parse(t)); } catch (e) { /* fall through to text */ } }
    if (/^GIMP Palette/i.test(t)) return fromGpl(t);
    /* Coolors share links: coolors.co/palette/264653-2a9d8f-e9c46a or coolors.co/264653-2a9d8f */
    var co = t.match(/coolors\.co\/(?:palette\/)?([0-9a-f]{6}(?:-[0-9a-f]{6})+)/i);
    if (co) return { name: 'Coolors palette', colors: finish(co[1].split('-').map(function (h) { return { hex: h }; })) };
    if (/color\.adobe\.com/i.test(t)) throw new Error('Adobe Color links do not include the colors. In Adobe Color, use Download (.ase) or copy the hex codes, then add them here.');

    var out = [], re = /#([0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi;
    t.split(/\r?\n/).forEach(function (line) {
      var hits = [], m; re.lastIndex = 0;
      while ((m = re.exec(line))) hits.push({ hex: m[1] ? '#' + m[1] : rgbHex(+m[2], +m[3], +m[4]), at: m.index, len: m[0].length });
      if (!hits.length) {
        /* bare hex lists like "264653, 2a9d8f" or "264653 Deep Teal" */
        var toks = line.split(/[\s,;|\t]+/).filter(Boolean), bare = toks.filter(function (x) { return /^[0-9a-f]{6}$/i.test(x); });
        if (bare.length && bare.length === toks.filter(function (x) { return /^[0-9a-f]+$/i.test(x); }).length) {
          if (bare.length === 1) out.push({ hex: bare[0], name: line.replace(bare[0], '') });
          else bare.forEach(function (b) { out.push({ hex: b }); });
        }
        return;
      }
      if (hits.length === 1) {
        var h = hits[0], rest = (line.slice(0, h.at) + ' ' + line.slice(h.at + h.len)).replace(/\)/g, ' ').replace(/background|color|colour|fill|stroke|\$|@/gi, ' ');
        if (/^\s*\d+(\s*,\s*\d+)*\s*$/.test(rest)) rest = '';
        out.push({ hex: h.hex, name: rest });
      } else hits.forEach(function (x) { out.push({ hex: x.hex }); });
    });
    return { name: '', colors: finish(out) };
  }

  function fromGpl(t) {
    var name = '', out = [];
    t.split(/\r?\n/).forEach(function (line) {
      var m = line.match(/^Name:\s*(.+)/i); if (m) { name = m[1].trim(); return; }
      m = line.match(/^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*(.*)$/);
      if (m) out.push({ hex: rgbHex(+m[1], +m[2], +m[3]), name: /^untitled$/i.test(m[4].trim()) ? '' : m[4] });
    });
    return { name: name, colors: finish(out) };
  }

  function cmyk(c, m, y, k) { return rgbHex(255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)); }
  function lab(L, a, b) {
    var y = (L + 16) / 116, x = a / 500 + y, z = y - b / 200;
    function f(t) { return t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787; }
    x = 0.95047 * f(x); y = f(y); z = 1.08883 * f(z);
    var r = x * 3.2406 + y * -1.5372 + z * -0.4986, g = x * -0.9689 + y * 1.8758 + z * 0.0415, bb = x * 0.0557 + y * -0.204 + z * 1.057;
    function gam(v) { return 255 * (v > 0.0031308 ? 1.055 * Math.pow(v, 1 / 2.4) - 0.055 : 12.92 * v); }
    return rgbHex(gam(r), gam(g), gam(bb));
  }

  /* Adobe Swatch Exchange (.ase), as exported by Adobe Color, Illustrator, Photoshop, InDesign */
  function fromAse(buf) {
    var v = new DataView(buf), p = 12, out = [], group = '';
    if (v.getUint32(0) !== 0x41534546) throw new Error('Not an Adobe swatch file');
    var n = v.getUint32(8);
    for (var i = 0; i < n && p + 6 <= buf.byteLength; i++) {
      var type = v.getUint16(p), len = v.getUint32(p + 2), q = p + 6, end = q + len;
      if (type === 0x0001 || type === 0xC001) {
        var nl = v.getUint16(q), name = ''; q += 2;
        for (var j = 0; j < nl - 1; j++) name += String.fromCharCode(v.getUint16(q + j * 2));
        q += nl * 2;
        if (type === 0xC001) { if (!group) group = name; }
        else {
          var model = String.fromCharCode(v.getUint8(q), v.getUint8(q + 1), v.getUint8(q + 2), v.getUint8(q + 3)).trim(); q += 4;
          var f = function (k) { return v.getFloat32(q + k * 4); };
          var h = model === 'RGB' ? rgbHex(f(0) * 255, f(1) * 255, f(2) * 255) : model === 'CMYK' ? cmyk(f(0), f(1), f(2), f(3)) : model === 'LAB' ? lab(f(0) * 100, f(1), f(2)) : model === 'Gray' ? rgbHex(f(0) * 255, f(0) * 255, f(0) * 255) : null;
          if (h) out.push({ hex: h, name: name });
        }
      }
      p = end;
    }
    return { name: group, colors: finish(out) };
  }

  /* Photoshop swatches (.aco), version 1 and 2 */
  function fromAco(buf) {
    var v = new DataView(buf), p = 0, out = [];
    function read(withNames) {
      var ver = v.getUint16(p), n = v.getUint16(p + 2), list = []; p += 4;
      if (ver !== 1 && ver !== 2) throw new Error('Not a Photoshop swatch file');
      for (var i = 0; i < n; i++) {
        var sp = v.getUint16(p), w = v.getUint16(p + 2), x = v.getUint16(p + 4), y = v.getUint16(p + 6), z = v.getUint16(p + 8), name = '', h = null; p += 10;
        if (withNames) { var nl = v.getUint32(p); p += 4; for (var j = 0; j < nl - 1; j++) name += String.fromCharCode(v.getUint16(p + j * 2)); p += nl * 2; }
        if (sp === 0) h = rgbHex(w / 257, x / 257, y / 257);
        else if (sp === 2) h = cmyk(1 - w / 65535, 1 - x / 65535, 1 - y / 65535, 1 - z / 65535);
        else if (sp === 8) h = rgbHex(255 - w / 10000 * 255, 255 - w / 10000 * 255, 255 - w / 10000 * 255);
        else if (sp === 1) { var hh = w / 65535 * 360, s = x / 65535, b = y / 65535, c = b * s, X = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = b - c, rgb = hh < 60 ? [c, X, 0] : hh < 120 ? [X, c, 0] : hh < 180 ? [0, c, X] : hh < 240 ? [0, X, c] : hh < 300 ? [X, 0, c] : [c, 0, X]; h = rgbHex((rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255); }
        if (h) list.push({ hex: h, name: name });
      }
      return { ver: ver, list: list };
    }
    var first = read(false);
    out = first.list;
    if (p < buf.byteLength - 4) { try { var second = read(true); if (second.ver === 2 && second.list.length) out = second.list; } catch (e) { /* version 1 only */ } }
    return { name: '', colors: finish(out) };
  }

  /* main colors of a photo or mood image, by k-means on a small copy */
  function fromImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = 6, sz = 96, sc = Math.min(1, sz / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
        var d = ctx.getImageData(0, 0, w, h).data, px = [];
        for (var i = 0; i < d.length; i += 4) if (d[i + 3] > 200) px.push([d[i], d[i + 1], d[i + 2]]);
        if (!px.length) { reject(new Error('That image has no visible colors')); return; }
        var rnd = U.rng(5), cent = [];
        /* spread the starting centers: pick the farthest pixel each time */
        cent.push(px[Math.floor(rnd() * px.length)].slice());
        while (cent.length < k) {
          var best = null, bd = -1;
          for (var s = 0; s < px.length; s += 3) {
            var md = Infinity;
            cent.forEach(function (c) { var dd = Math.pow(px[s][0] - c[0], 2) + Math.pow(px[s][1] - c[1], 2) + Math.pow(px[s][2] - c[2], 2); if (dd < md) md = dd; });
            if (md > bd) { bd = md; best = px[s]; }
          }
          cent.push(best.slice());
        }
        var counts;
        for (var it = 0; it < 10; it++) {
          var sum = cent.map(function () { return [0, 0, 0]; }); counts = cent.map(function () { return 0; });
          px.forEach(function (p) {
            var bi = 0, md = Infinity;
            cent.forEach(function (c, ci) { var dd = Math.pow(p[0] - c[0], 2) + Math.pow(p[1] - c[1], 2) + Math.pow(p[2] - c[2], 2); if (dd < md) { md = dd; bi = ci; } });
            sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; counts[bi]++;
          });
          cent = cent.map(function (c, ci) { return counts[ci] ? [sum[ci][0] / counts[ci], sum[ci][1] / counts[ci], sum[ci][2] / counts[ci]] : c; });
        }
        var list = cent.map(function (c, ci) { return { hex: rgbHex(c[0], c[1], c[2]), n: counts[ci] }; })
          .filter(function (c) { return c.n > px.length * 0.01; })
          .sort(function (a, b) { return b.n - a.n; });
        var keep = [];
        list.forEach(function (c) { if (!keep.some(function (x) { return dist(x.hex, c.hex) < 18; })) keep.push(c); });
        resolve({ name: cleanName(file.name.replace(/\.[^.]+$/, '')) || 'Image palette', colors: finish(keep) });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That image could not be read')); };
      img.src = url;
    });
  }

  P.parseFile = function (file) {
    var n = (file.name || '').toLowerCase();
    if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/.test(n)) return fromImage(file).then(function (r) { r.source = 'image'; return r; });
    return new Promise(function (resolve, reject) {
      var fr = new FileReader(), bin = /\.(ase|aco)$/.test(n);
      fr.onerror = function () { reject(new Error('That file could not be read')); };
      fr.onload = function () {
        try {
          var r = /\.ase$/.test(n) ? fromAse(fr.result) : /\.aco$/.test(n) ? fromAco(fr.result) : fromText(fr.result);
          if (!r.name) r.name = cleanName(file.name.replace(/\.[^.]+$/, ''));
          r.source = 'file'; r.note = file.name; resolve(r);
        } catch (e) { reject(e); }
      };
      if (bin) fr.readAsArrayBuffer(file); else fr.readAsText(file);
    });
  };
  P.parseText = function (t) { var r = fromText(t); r.source = 'paste'; return r; };

  /* ---------- API connections ---------- */
  var MODES = [['analogic', 'Analogous'], ['monochrome', 'Monochrome'], ['monochrome-light', 'Monochrome light'], ['complement', 'Complementary'], ['analogic-complement', 'Analogous plus complement'], ['triad', 'Triad'], ['quad', 'Four tone']];
  function colorApiUrl(seed, mode, count) { return 'https://www.thecolorapi.com/scheme?hex=' + hex(seed).slice(1) + '&mode=' + encodeURIComponent(mode) + '&count=' + count + '&format=json'; }
  function keyStore() { try { return JSON.parse(localStorage.getItem(KEYS) || '{}') || {}; } catch (e) { return {}; } }
  function keySave(id, v) { try { var k = keyStore(); if (v) k[id] = v; else delete k[id]; localStorage.setItem(KEYS, JSON.stringify(k)); } catch (e) { /* storage blocked */ } }

  P.fetchApi = function (api, key) {
    if (!/^https:\/\//i.test(api.url || '')) return Promise.reject(new Error('Use an https:// link'));
    var headers = { Accept: 'application/json, text/plain, */*' };
    if (key && api.header) headers[api.header] = api.header.toLowerCase() === 'authorization' && !/\s/.test(key) ? 'Bearer ' + key : key;
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 12000);
    return fetch(api.url, { method: 'GET', headers: headers, signal: ctl ? ctl.signal : undefined, credentials: 'omit' }).then(function (res) {
      if (!res.ok) throw new Error('The palette service answered with error ' + res.status + (res.status === 401 || res.status === 403 ? '. Check the API key.' : '.'));
      return res.text();
    }, function (err) {
      throw new Error(err && err.name === 'AbortError' ? 'The palette service took too long to answer.' : 'Could not reach that link. The service may not allow requests from a browser (CORS). Download the palette and upload the file instead.');
    }).then(function (txt) {
      if (timer) clearTimeout(timer);
      var r = fromText(txt);
      if (!r.colors.length) throw new Error('The response did not include any colors this app can read.');
      r.source = 'api'; return r;
    });
  };

  /* ---------- project storage ---------- */
  function list() { var p = store.project; if (!Array.isArray(p.palettes)) p.palettes = []; return p.palettes; }
  P.list = list;
  P.sanitize = function (arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (p) { return p && Array.isArray(p.colors); }).map(function (p) {
      var o = { id: String(p.id || U.uid('pl')), name: cleanName(p.name) || 'My palette', source: /^(file|image|paste|api)$/.test(p.source) ? p.source : 'file', note: String(p.note || '').slice(0, 80), added: p.added || new Date().toISOString(), colors: finish(p.colors) };
      if (p.api && p.api.url) o.api = { url: String(p.api.url), header: String(p.api.header || '') };
      return o;
    }).filter(function (p) { return p.colors.length; });
  };
  function save() { store.persist(); store.emit('palettes'); }
  P.nameFor = function (h) {
    h = U.normHex(h);
    var pl = store.project ? list() : [];
    for (var i = 0; i < pl.length; i++) for (var j = 0; j < pl[i].colors.length; j++) if (pl[i].colors[j].hex === h) return pl[i].colors[j].name;
    return null;
  };
  P.allColors = function () { var out = []; list().forEach(function (p) { p.colors.forEach(function (c) { out.push(c); }); }); return out; };

  /* ---------- side panel ---------- */
  var SRC = { file: 'Swatch file', image: 'From an image', paste: 'Pasted colors', api: 'API' };
  P.render = function () {
    var host = document.getElementById('paletteList'); if (!host) return;
    var s = store.state, wall = U.normHex(s.colors.wall), tone = U.normHex(s.colors.floorTone), pl = list();
    document.getElementById('paletteApply').hidden = !pl.length;
    U.$$('[data-apply]', document.getElementById('paletteApply')).forEach(function (b) { var on = b.getAttribute('data-apply') === applyTo; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    if (!pl.length) { host.innerHTML = '<p class="hint pal-empty">No palettes yet. Bring in a brand palette, a client\'s paint picks, or colors pulled from a photo.</p>'; return; }
    host.innerHTML = pl.map(function (p) {
      return '<div class="upal" data-pal="' + p.id + '">' +
        '<div class="pal-head"><span class="pal-txt"><strong>' + U.esc(p.name) + '</strong><small>' + (SRC[p.source] || 'Palette') + (p.note ? '  |  ' + U.esc(p.note) : '') + '  |  ' + p.colors.length + ' colors</small></span>' +
        '<span class="pal-acts">' +
        (p.api ? '<button class="iconbtn sm" data-pact="refresh" title="Refresh from the API" aria-label="Refresh ' + U.esc(p.name) + ' from the API"><svg class="ic"><use href="#i-rotate"/></svg></button>' : '') +
        '<button class="iconbtn sm" data-pact="mood" title="Add all to the mood board" aria-label="Add ' + U.esc(p.name) + ' to the mood board"><svg class="ic"><use href="#i-image"/></svg></button>' +
        '<button class="iconbtn sm danger" data-pact="del" title="Remove palette" aria-label="Remove ' + U.esc(p.name) + '"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</span></div>' +
        '<div class="swatches pal-sw">' + p.colors.map(function (c) {
          var on = applyTo === 'floor' ? c.hex === tone : applyTo === 'wall' ? c.hex === wall : false;
          return '<button class="swatch' + (on ? ' is-on' : '') + '" style="--c:' + c.hex + '" data-phex="' + c.hex + '" data-pname="' + U.esc(c.name) + '" title="' + U.esc(c.name) + '  ' + c.hex + '" aria-label="' + U.esc(c.name) + ' ' + c.hex + '" aria-pressed="' + on + '"><span>' + U.esc(c.name) + '</span></button>';
        }).join('') + '</div></div>';
    }).join('');
  };

  function addToMood(colors) {
    store.update(function (s) {
      colors.slice().reverse().forEach(function (c) {
        if (s.mood.some(function (m) { return m.kind === 'color' && U.normHex(m.color) === c.hex; })) return;
        s.mood.unshift({ id: U.uid('m'), kind: 'color', color: c.hex, title: c.name, tag: 'Color' });
      });
    }, { reason: 'mood', history: false });
  }

  /* ---------- dialog ---------- */
  var tab = 'upload';
  function el(id) { return document.getElementById(id); }
  function setTab(t) {
    tab = t;
    U.$$('[data-ptab]', el('dlgPalette')).forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-ptab') === t)); });
    U.$$('[data-ppane]', el('dlgPalette')).forEach(function (p) { p.hidden = p.getAttribute('data-ppane') !== t; });
    status('');
  }
  function status(msg, kind) { var s = el('palStatus'); s.textContent = msg || ''; s.className = 'pal-status' + (kind ? ' is-' + kind : ''); }
  function setDraft(r) {
    if (!r || !r.colors || !r.colors.length) { draft = null; status('No colors found. Try hex codes like #C98E6B, an .ase or .aco swatch file, or an image.', 'warn'); renderDraft(); return; }
    draft = r;
    if (!el('palName').value.trim() || el('palName').getAttribute('data-auto') === '1') { el('palName').value = r.name || (r.source === 'api' ? 'API palette' : 'My palette'); el('palName').setAttribute('data-auto', '1'); }
    status(r.colors.length + (r.colors.length === 1 ? ' color' : ' colors') + ' found. Rename or remove any you do not want, then save.', 'ok');
    renderDraft();
  }
  function renderDraft() {
    var host = el('palPreview'), ok = !!(draft && draft.colors.length);
    el('palPreviewWrap').hidden = !ok; el('palSave').disabled = !ok;
    if (!ok) { host.innerHTML = ''; return; }
    host.innerHTML = draft.colors.map(function (c, i) {
      return '<div class="pal-pv"><span class="pal-chip" style="background:' + c.hex + '"></span>' +
        '<input type="text" value="' + U.esc(c.name) + '" data-pvname="' + i + '" maxlength="40" aria-label="Name for ' + c.hex + '">' +
        '<code>' + c.hex + '</code>' +
        '<button type="button" class="iconbtn sm" data-pvdel="' + i + '" aria-label="Remove ' + c.hex + '"><svg class="ic"><use href="#i-x"/></svg></button></div>';
    }).join('');
  }
  function fail(e) { draft = null; renderDraft(); status(e && e.message ? e.message : 'Something went wrong reading that palette.', 'warn'); }
  function busy(on, msg) { el('dlgPalette').classList.toggle('is-busy', !!on); if (on) status(msg || 'Working...'); }

  function handleFile(f) {
    if (!f) return;
    busy(true, 'Reading ' + f.name + '...');
    P.parseFile(f).then(function (r) { busy(false); setDraft(r); }, function (e) { busy(false); fail(e); });
  }
  function apiConfig() {
    var src = el('palApiSrc').value;
    if (src === 'colorapi') {
      var seed = el('palApiSeed').value, mode = el('palApiMode').value, n = U.clamp(Number(el('palApiCount').value) || 6, 3, 12);
      var label = (MODES.filter(function (m) { return m[0] === mode; })[0] || MODES[0])[1];
      return { api: { url: colorApiUrl(seed, mode, n), header: '' }, key: '', note: 'The Color API', name: label + ' from ' + (C.paintName(seed) === 'Custom mix' ? hex(seed) : C.paintName(seed)) };
    }
    return { api: { url: el('palApiUrl').value.trim(), header: el('palApiHeader').value.trim() }, key: el('palApiKey').value.trim(), note: hostOf(el('palApiUrl').value), name: '' };
  }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'API'; } }
  function syncApiFields() {
    var custom = el('palApiSrc').value === 'custom';
    el('palApiCustom').hidden = !custom; el('palApiPreset').hidden = custom;
  }

  P.open = function (startTab) {
    draft = null;
    el('palName').value = ''; el('palName').setAttribute('data-auto', '1');
    el('palPaste').value = ''; el('palApiKey').value = '';
    el('palApiSeed').value = U.normHex(store.state.colors.wall).toLowerCase();
    syncApiFields(); renderDraft(); setTab(startTab || 'upload');
    el('dlgPalette').returnValue = '';
    el('dlgPalette').showModal();
  };

  function saveDraft() {
    if (!draft) return;
    var p = { id: U.uid('pl'), name: el('palName').value.trim() || draft.name || 'My palette', source: draft.source, note: draft.note || '', added: new Date().toISOString(), colors: draft.colors };
    if (draft.api) { p.api = draft.api; if (draft.key && el('palApiRemember').checked) keySave(p.id, draft.key); }
    p = P.sanitize([p])[0]; if (!p) return;
    list().unshift(p); save();
    U.toast(p.name + ' saved with ' + p.colors.length + ' colors');
  }

  function refresh(p) {
    U.toast('Refreshing ' + p.name + '...');
    P.fetchApi(p.api, keyStore()[p.id]).then(function (r) {
      p.colors = r.colors; save(); U.toast(p.name + ' refreshed, ' + r.colors.length + ' colors');
    }, function (e) { U.toast(e.message, 'warn'); });
  }

  P.init = function () {
    var dlg = el('dlgPalette');
    el('palApiMode').innerHTML = MODES.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('');
    el('btnAddPalette').addEventListener('click', function () { P.open(); });
    dlg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-ptab]'); if (t) { setTab(t.getAttribute('data-ptab')); return; }
      var d = e.target.closest('[data-pvdel]');
      if (d && draft) { draft.colors.splice(Number(d.getAttribute('data-pvdel')), 1); if (!draft.colors.length) draft = null; renderDraft(); status(draft ? draft.colors.length + ' colors' : ''); }
    });
    el('palPreview').addEventListener('input', function (e) {
      var i = e.target.getAttribute('data-pvname'); if (i != null && draft) draft.colors[Number(i)].name = e.target.value;
    });
    el('palName').addEventListener('input', function () { el('palName').setAttribute('data-auto', '0'); });
    el('palFile').addEventListener('change', function (e) { handleFile(e.target.files[0]); e.target.value = ''; });
    var drop = el('palDrop');
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('is-over'); }); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });
    el('palRead').addEventListener('click', function () {
      try { setDraft(P.parseText(el('palPaste').value)); } catch (e) { fail(e); }
    });
    el('palApiSrc').addEventListener('change', syncApiFields);
    el('palFetch').addEventListener('click', function () {
      var cfg = apiConfig();
      if (!cfg.api.url) { status('Paste the API link first.', 'warn'); return; }
      busy(true, 'Connecting to ' + cfg.note + '...');
      P.fetchApi(cfg.api, cfg.key).then(function (r) {
        busy(false); r.api = cfg.api; r.key = cfg.key; r.note = cfg.note; if (cfg.name) r.name = cfg.name; else if (!r.name) r.name = cfg.note + ' palette';
        el('palName').setAttribute('data-auto', '1'); setDraft(r);
      }, function (e) { busy(false); fail(e); });
    });
    dlg.addEventListener('close', function () { if (dlg.returnValue === 'ok') saveDraft(); draft = null; });

    el('paletteApply').addEventListener('click', function (e) {
      var b = e.target.closest('[data-apply]'); if (!b) return;
      applyTo = b.getAttribute('data-apply'); P.render();
    });
    el('paletteList').addEventListener('click', function (e) {
      var card = e.target.closest('[data-pal]'); if (!card) return;
      var p = list().filter(function (x) { return x.id === card.getAttribute('data-pal'); })[0]; if (!p) return;
      var sw = e.target.closest('[data-phex]');
      if (sw) {
        var h = sw.getAttribute('data-phex'), nm = sw.getAttribute('data-pname');
        if (applyTo === 'wall') store.update(function (s) { s.colors.wall = h; }, { reason: 'colors' });
        else if (applyTo === 'floor') store.update(function (s) { s.colors.floorTone = h; }, { reason: 'colors' });
        else { addToMood([{ hex: h, name: nm }]); U.toast(nm + ' added to the mood board'); }
        return;
      }
      var a = e.target.closest('[data-pact]'); if (!a) return;
      var act = a.getAttribute('data-pact');
      if (act === 'mood') { addToMood(p.colors); U.toast(p.name + ' added to the mood board'); }
      if (act === 'refresh') refresh(p);
      if (act === 'del') U.confirm('Remove ' + p.name + '?', 'Rooms that already use these colors keep them. The palette is removed from every room in this project.', 'Remove palette').then(function (ok) {
        if (!ok) return;
        var l = list(), i = l.indexOf(p); if (i > -1) l.splice(i, 1); keySave(p.id, null); save(); U.toast(p.name + ' removed');
      });
    });
    store.subscribe(function (s, reason) { if (/^(colors|palettes|replace|rooms|history)$/.test(reason)) P.render(); });
    P.render();
  };
})();
