/* RoomCraft AI: shared helpers */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});

  var U = {};

  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.uid = function (p) { return (p || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); };
  U.round = function (v, step) { return Math.round(v / step) * step; };

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var money0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var money2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  U.money = function (v, cents) { return (cents ? money2 : money0).format(Math.round((v || 0) * 100) / 100); };

  /* Inches to a friendly feet and inches string, e.g. 7' 6" */
  U.ftin = function (inches) {
    var neg = inches < 0; inches = Math.abs(Math.round(inches));
    var ft = Math.floor(inches / 12), inch = inches % 12;
    var s = ft ? ft + "'" + (inch ? ' ' + inch + '"' : '') : inch + '"';
    return (neg ? '-' : '') + s;
  };
  U.ft = function (inches) { var f = inches / 12; return (Math.round(f * 10) / 10).toString().replace(/\.0$/, '') + ' ft'; };

  U.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); };
  };

  /* Color helpers */
  function hexToRgb(h) {
    h = String(h || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join('');
    var n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(function (v) { return U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'); }).join('');
  }
  U.hexToRgb = hexToRgb;
  U.rgbToHex = rgbToHex;
  /* amt in -1..1. Positive mixes toward white, negative toward black */
  U.shade = function (h, amt) {
    var c = hexToRgb(h), r = c[0], g = c[1], b = c[2];
    if (amt >= 0) return rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
    return rgbToHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
  };
  U.mix = function (a, b, t) {
    var x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
  };
  U.luma = function (h) {
    var c = hexToRgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  U.normHex = function (h) { return rgbToHex.apply(null, hexToRgb(h)).toUpperCase(); };

  /* Seeded pseudo random, so demo textures render the same every time */
  U.rng = function (seed) {
    var s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  };

  U.svgDataUri = function (svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  U.download = function (filename, content, type) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: type || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  };

  U.slug = function (s) { return String(s || 'room').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'room'; };

  /* Toasts */
  U.toast = function (msg, kind) {
    var host = document.getElementById('toasts');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' toast-' + kind : '');
    el.textContent = msg;
    host.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 300); }, 2600);
  };

  /* Promise based confirm using the styled dialog */
  U.confirm = function (title, text, okLabel) {
    var dlg = document.getElementById('dlgConfirm');
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmText').textContent = text || '';
    document.getElementById('confirmOk').textContent = okLabel || 'Continue';
    return new Promise(function (resolve) {
      dlg.returnValue = '';
      dlg.addEventListener('close', function h() { dlg.removeEventListener('close', h); resolve(dlg.returnValue === 'ok'); });
      dlg.showModal();
    });
  };

  U.isTyping = function (e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  };

  RC.U = U;
})();
