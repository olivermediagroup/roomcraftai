/* Design Desk: demo furniture catalog, paint colors, floor finishes, styles.
   Everything in this file is DEMO data. Names, prices, and sizes are illustrative
   estimates and do not represent real products or retailers. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U;
  var sh = U.shade;

  var OAK = '#C9A27A', WALNUT = '#7A5236', BLACK = '#3A3531', BRASS = '#C2A160';

  /* ---------- Top-down vector art. Local coords: 0..w by 0..d inches ---------- */
  function r(x, y, w, h, rx, fill, stroke, sw, extra) {
    return '<rect x="' + x + '" y="' + y + '" width="' + Math.max(0, w) + '" height="' + Math.max(0, h) + '" rx="' + (rx || 0) +
      '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.8) + '"' : '') + (extra || '') + '/>';
  }
  function c(cx, cy, rad, fill, stroke, sw, extra) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + rad + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.8) + '"' : '') + (extra || '') + '/>';
  }
  function e(cx, cy, rx, ry, fill, stroke, sw, extra) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.8) + '"' : '') + (extra || '') + '/>';
  }
  function line(x1, y1, x2, y2, stroke, sw, extra) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-width="' + (sw || 0.6) + '" stroke-linecap="round"' + (extra || '') + '/>';
  }

  var ART = {
    sofa: function (w, d, col) {
      var s = sh(col, -0.3), base = sh(col, -0.08), hi = sh(col, 0.16);
      var arm = Math.min(9, w * 0.11), back = d * 0.3, n = w > 76 ? 3 : 2;
      var cw = (w - 2 * arm) / n, out = r(0, 0, w, d, 6, base, s, 0.9);
      out += r(0.8, 0.8, w - 1.6, back, 5, sh(col, -0.02));
      out += r(0, 0, arm, d, 5, sh(col, -0.04), s, 0.7) + r(w - arm, 0, arm, d, 5, sh(col, -0.04), s, 0.7);
      for (var i = 0; i < n; i++) {
        out += r(arm + i * cw + 1, back + 0.5, cw - 2, d - back - 2.5, 4, hi, s, 0.5);
        out += r(arm + i * cw + 2.5, 2.2, cw - 5, back - 3.5, 4, sh(col, 0.08), s, 0.4);
      }
      return out;
    },
    sectional: function (w, d, col) {
      var s = sh(col, -0.3), base = sh(col, -0.08), hi = sh(col, 0.16), depth = 36, back = 10, arm = 8;
      var out = '<path d="M6 0H' + (w - 6) + 'Q' + w + ' 0 ' + w + ' 6V' + (depth - 6) + 'Q' + w + ' ' + depth + ' ' + (w - 6) + ' ' + depth +
        'H' + depth + 'V' + (d - 6) + 'Q' + depth + ' ' + d + ' ' + (depth - 6) + ' ' + d + 'H6Q0 ' + d + ' 0 ' + (d - 6) + 'V6Q0 0 6 0Z" fill="' + base + '" stroke="' + s + '" stroke-width="0.9"/>';
      out += r(0.8, 0.8, w - 1.6, back, 5, sh(col, -0.02));
      out += r(0.8, 0.8, back, d - 1.6, 5, sh(col, -0.02));
      out += r(w - arm, 0, arm, depth, 5, sh(col, -0.04), s, 0.7);
      var seatW = (w - back - arm) / 3;
      for (var i = 0; i < 3; i++) out += r(back + i * seatW + 1, back + 0.5, seatW - 2, depth - back - 2.5, 4, hi, s, 0.5);
      out += r(back + 1, depth - 1, depth - back - 2, d - depth - 1.5, 4, hi, s, 0.5);
      return out;
    },
    armchair: function (w, d, col) {
      var s = sh(col, -0.3), arm = w * 0.2, back = d * 0.3;
      return r(0, 0, w, d, 7, sh(col, -0.08), s, 0.9) + r(0.8, 0.8, w - 1.6, back, 6, sh(col, -0.02)) +
        r(0, 0, arm, d, 6, sh(col, -0.04), s, 0.6) + r(w - arm, 0, arm, d, 6, sh(col, -0.04), s, 0.6) +
        r(arm + 0.8, back + 0.4, w - 2 * arm - 1.6, d - back - 2, 5, sh(col, 0.16), s, 0.5);
    },
    diningchair: function (w, d, col) {
      var s = sh(col, -0.35);
      return r(0, d * 0.18, w, d * 0.82, 3, sh(col, 0.1), s, 0.8) + r(0.5, 0, w - 1, d * 0.2, 2, sh(col, -0.15), s, 0.7) +
        r(2.5, d * 0.32, w - 5, d * 0.56, 3, sh(col, 0.22), null);
    },
    /* barrel back swivel dining chair (Modani Rune): curved shell with arms wrapping a round seat */
    barrelchair: function (w, d, col) {
      var s = sh(col, -0.32), shell = sh(col, -0.1), seat = sh(col, 0.12), t = Math.min(w, d) * 0.16, cx = w / 2;
      var outer = 'M0.4 ' + (d * 0.43) + 'C0.4 ' + (d * 0.17) + ' ' + (w * 0.21) + ' 0.4 ' + cx + ' 0.4C' + (w * 0.79) + ' 0.4 ' + (w - 0.4) + ' ' + (d * 0.17) + ' ' + (w - 0.4) + ' ' + (d * 0.43) +
        'V' + (d - 2.5) + 'Q' + (w - 0.4) + ' ' + (d - 0.4) + ' ' + (w - 2.5) + ' ' + (d - 0.4) + 'H2.5Q0.4 ' + (d - 0.4) + ' 0.4 ' + (d - 2.5) + 'Z';
      var inner = 'M' + t + ' ' + (d * 0.47) + 'C' + t + ' ' + (d * 0.3) + ' ' + (w * 0.3) + ' ' + (d * 0.24) + ' ' + cx + ' ' + (d * 0.24) + 'C' + (w * 0.7) + ' ' + (d * 0.24) + ' ' + (w - t) + ' ' + (d * 0.3) + ' ' + (w - t) + ' ' + (d * 0.47) +
        'V' + (d - 2.2) + 'Q' + (w - t) + ' ' + (d - 1.2) + ' ' + (w - t - 1) + ' ' + (d - 1.2) + 'H' + (t + 1) + 'Q' + t + ' ' + (d - 1.2) + ' ' + t + ' ' + (d - 2.2) + 'Z';
      return '<path d="' + outer + '" fill="' + shell + '" stroke="' + s + '" stroke-width="0.7"/>' +
        '<path d="' + inner + '" fill="' + seat + '" stroke="' + sh(col, -0.2) + '" stroke-width="0.4"/>' +
        '<path d="M' + (w * 0.2) + ' ' + (d * 0.12) + 'Q' + cx + ' ' + (d * 0.04) + ' ' + (w * 0.8) + ' ' + (d * 0.12) + '" stroke="' + sh(col, 0.3) + '" stroke-width="0.6" fill="none" opacity="0.7"/>' +
        c(cx, d * 0.62, 1.3, 'none', sh(col, -0.25), 0.35, ' stroke-dasharray="0.9 0.7"');
    },
    coffeetable: function (w, d, col) {
      var s = sh(col, -0.32);
      return e(w / 2, d / 2, w / 2, d / 2, col, s, 0.9) + e(w / 2, d / 2, w / 2 - 3, d / 2 - 3, sh(col, 0.08), sh(col, -0.1), 0.4) +
        e(w * 0.36, d * 0.38, w * 0.12, d * 0.08, sh(col, 0.3), null, 0, ' opacity="0.5"') +
        r(w * 0.58, d * 0.42, 9, 6, 1, '#EFE6D6', sh('#EFE6D6', -0.3), 0.4) + c(w * 0.3, d * 0.6, 2.4, '#8C9A84', sh('#8C9A84', -0.3), 0.4);
    },
    diningtable: function (w, d, col) {
      var s = sh(col, -0.32), out = r(0, 0, w, d, 2.5, col, s, 1);
      for (var i = 1; i < 6; i++) out += line(2, (d / 6) * i, w - 2, (d / 6) * i + (i % 2 ? 1 : -1), sh(col, -0.12), 0.35);
      out += c(w / 2, d / 2, 4, '#EFE6D6', sh('#EFE6D6', -0.3), 0.5) + c(w / 2, d / 2, 2, '#8C9A84');
      return out;
    },
    sidetable: function (w, d, col) {
      var s = sh(col, -0.32);
      return c(w / 2, d / 2, w / 2, col, s, 0.9) + c(w / 2, d / 2, w / 2 - 2.2, sh(col, 0.1), sh(col, -0.1), 0.4) + c(w * 0.6, d * 0.42, 2.6, '#EFE6D6', sh('#EFE6D6', -0.3), 0.4);
    },
    desk: function (w, d, col) {
      var s = sh(col, -0.32);
      return r(0, 0, w, d, 2, col, s, 1) + r(w * 0.3, d * 0.2, w * 0.32, d * 0.5, 1.5, '#4A4643', '#2E2A27', 0.5) +
        r(w * 0.32, d * 0.24, w * 0.28, d * 0.38, 1, '#8D96A0') + c(w * 0.82, d * 0.35, 3, sh(BRASS, 0.2), sh(BRASS, -0.3), 0.5);
    },
    floorlamp: function (w, d, col) {
      return '<circle cx="' + w / 2 + '" cy="' + d / 2 + '" r="' + w * 0.75 + '" fill="#FFE7B8" opacity="0.28"/>' +
        c(w / 2, d / 2, w / 2, sh(col, 0.15), sh(col, -0.3), 0.9) + c(w / 2, d / 2, w * 0.32, sh(col, 0.32), sh(col, -0.15), 0.5) + c(w / 2, d / 2, 1.6, BLACK);
    },
    tablelamp: function (w, d, col) {
      return c(w / 2, d / 2, w * 0.7, '#FFE7B8', null, 0, ' opacity="0.25"') + c(w / 2, d / 2, w / 2, sh(col, 0.2), sh(col, -0.3), 0.8) + c(w / 2, d / 2, 1.4, BRASS);
    },
    rug: function (w, d, col) {
      var s = sh(col, -0.2), acc = sh(col, -0.18), out = r(0, 0, w, d, 2, col, s, 0.8);
      out += r(4, 4, w - 8, d - 8, 1.5, 'none', acc, 1.2) + r(8, 8, w - 16, d - 16, 1, 'none', acc, 0.5);
      for (var x = 14; x < w - 12; x += 12) out += '<path d="M' + x + ' ' + d / 2 + 'l4-6 4 6-4 6z" fill="none" stroke="' + acc + '" stroke-width="0.6"/>';
      for (var f = 2; f < w; f += 3) out += line(f, -1.5, f, 0, s, 0.4) + line(f, d, f, d + 1.5, s, 0.4);
      return out;
    },
    roundrug: function (w, d, col) {
      var s = sh(col, -0.2);
      return e(w / 2, d / 2, w / 2, d / 2, col, s, 0.8) + e(w / 2, d / 2, w / 2 - 5, d / 2 - 5, 'none', s, 1) + e(w / 2, d / 2, w / 2 - 14, d / 2 - 14, 'none', s, 0.5);
    },
    bed: function (w, d, col) {
      var frame = WALNUT, s = sh(frame, -0.3), linen = '#F4EFE6', duvet = col, out = '';
      out += r(0, 0, w, d, 3, frame, s, 1);
      out += r(0, 0, w, 5, 2, sh(frame, -0.12));
      out += r(2.5, 5, w - 5, d - 7.5, 3, linen, sh(linen, -0.18), 0.5);
      var pw = (w - 12) / 2;
      out += r(4, 8, pw, 14, 4, '#FFFFFF', sh(linen, -0.22), 0.6) + r(8 + pw, 8, pw, 14, 4, '#FFFFFF', sh(linen, -0.22), 0.6);
      out += r(2.5, d * 0.36, w - 5, d * 0.64 - 2.5, 3, duvet, sh(duvet, -0.25), 0.6);
      out += r(2.5, d * 0.36, w - 5, 7, 2, sh(duvet, 0.18), sh(duvet, -0.25), 0.5);
      out += line(6, d * 0.72, w - 6, d * 0.72, sh(duvet, -0.12), 0.4);
      return out;
    },
    nightstand: function (w, d, col) {
      var s = sh(col, -0.32);
      return r(0, 0, w, d, 2, col, s, 0.9) + line(2, d * 0.5, w - 2, d * 0.5, sh(col, -0.15), 0.4) + c(w * 0.62, d * 0.42, 4.5, '#FFE7B8', null, 0, ' opacity="0.5"') +
        c(w * 0.62, d * 0.42, 3.4, '#F2E8D8', sh('#F2E8D8', -0.3), 0.4) + r(w * 0.18, d * 0.3, 5, 6.5, 0.6, '#8C6A55');
    },
    dresser: function (w, d, col) {
      var s = sh(col, -0.32), out = r(0, 0, w, d, 2, col, s, 1);
      for (var i = 1; i < 3; i++) out += line((w / 3) * i, 1.5, (w / 3) * i, d - 1.5, sh(col, -0.15), 0.5);
      out += r(w * 0.08, d * 0.25, 10, 8, 1, '#D9CDB8', sh('#D9CDB8', -0.3), 0.4) + c(w * 0.86, d * 0.5, 3, '#8C9A84', sh('#8C9A84', -0.3), 0.4);
      return out;
    },
    bookshelf: function (w, d, col) {
      var s = sh(col, -0.32), out = r(0, 0, w, d, 1.5, col, s, 1), books = ['#A8643E', '#8C9A84', '#D8C3A5', '#6F7C80', '#C9942F', '#E9E1D3', '#7A5236'];
      var x = 2, i = 0, rnd = U.rng(Math.round(w * 7 + d));
      while (x < w - 3) {
        var bw = 1.6 + rnd() * 2.2;
        out += r(x, 1.5, bw, d - 3 - rnd() * 3, 0.3, books[i % books.length]);
        x += bw + 0.4 + (rnd() > 0.85 ? 3 : 0); i++;
      }
      return out;
    },
    media: function (w, d, col) {
      var s = sh(col, -0.32), out = r(0, 0, w, d, 2, col, s, 1);
      for (var i = 1; i < 4; i++) out += line((w / 4) * i, 1.5, (w / 4) * i, d - 1.5, sh(col, -0.15), 0.5);
      out += r(w * 0.25, d * 0.62, w * 0.5, 2, 1, '#2E2A27') + c(w * 0.1, d * 0.45, 3, '#8C9A84', sh('#8C9A84', -0.3), 0.4);
      return out;
    },
    plant: function (w, d, col) {
      var cx = w / 2, cy = d / 2, rad = w / 2, out = '', rnd = U.rng(Math.round(w * 13));
      var leaf = col, dark = sh(col, -0.3), light = sh(col, 0.22);
      for (var i = 0; i < 9; i++) {
        var a = (i / 9) * Math.PI * 2 + rnd() * 0.4, len = rad * (0.62 + rnd() * 0.36);
        var lx = cx + Math.cos(a) * len * 0.55, ly = cy + Math.sin(a) * len * 0.55;
        out += '<ellipse cx="' + lx.toFixed(2) + '" cy="' + ly.toFixed(2) + '" rx="' + (len * 0.5).toFixed(2) + '" ry="' + (len * 0.24).toFixed(2) +
          '" transform="rotate(' + (a * 180 / Math.PI).toFixed(1) + ' ' + lx.toFixed(2) + ' ' + ly.toFixed(2) + ')" fill="' + (i % 2 ? leaf : light) + '" stroke="' + dark + '" stroke-width="0.5"/>';
      }
      return c(cx, cy, rad * 0.42, '#C4A58A', sh('#C4A58A', -0.3), 0.6) + out + c(cx, cy, rad * 0.16, dark);
    },
    succulent: function (w, d, col) {
      var cx = w / 2, cy = d / 2, rad = w / 2, out = c(cx, cy, rad, '#E7DED0', sh('#E7DED0', -0.3), 0.7);
      for (var i = 0; i < 7; i++) {
        var a = (i / 7) * Math.PI * 2;
        out += '<path d="M' + cx + ' ' + cy + 'L' + (cx + Math.cos(a - 0.18) * rad * 0.85).toFixed(2) + ' ' + (cy + Math.sin(a - 0.18) * rad * 0.85).toFixed(2) +
          'L' + (cx + Math.cos(a + 0.18) * rad * 0.85).toFixed(2) + ' ' + (cy + Math.sin(a + 0.18) * rad * 0.85).toFixed(2) + 'Z" fill="' + (i % 2 ? col : sh(col, 0.2)) + '" stroke="' + sh(col, -0.3) + '" stroke-width="0.4"/>';
      }
      return out;
    },
    ottoman: function (w, d, col) {
      return c(w / 2, d / 2, w / 2, sh(col, -0.05), sh(col, -0.3), 0.9) + c(w / 2, d / 2, w / 2 - 2.5, sh(col, 0.14), sh(col, -0.15), 0.4) + c(w / 2, d / 2, 1, sh(col, -0.25));
    },
    /* generic outlines for imported pieces that match no drawn shape */
    box: function (w, d, col) {
      var k = Math.min(w, d), in1 = Math.max(1, k * 0.1);
      return r(0, 0, w, d, Math.min(3, k * 0.12), sh(col, -0.04), sh(col, -0.32), 0.8) + r(in1, in1, w - in1 * 2, d - in1 * 2, Math.min(2, k * 0.08), sh(col, 0.1), sh(col, -0.15), 0.4);
    },
    roundbox: function (w, d, col) {
      return e(w / 2, d / 2, w / 2 - 0.4, d / 2 - 0.4, sh(col, -0.04), sh(col, -0.32), 0.8) + e(w / 2, d / 2, w * 0.4, d * 0.4, sh(col, 0.1), sh(col, -0.15), 0.4);
    },
    mirror: function (w, d, col) {
      return r(0, 0, w, d, 1, col, sh(col, -0.3), 0.8) + r(1.5, 0.6, w - 3, d - 1.2, 0.5, '#DDE3E4');
    },
    recliner: function (w, d, col) {
      var s = sh(col, -0.32), arm = w * 0.18, back = d * 0.26, foot = d * 0.2;
      return r(0, 0, w, d - foot, 7, sh(col, -0.1), s, 0.9) + r(0.8, 0.8, w - 1.6, back, 6, sh(col, -0.02)) +
        r(0, 0, arm, d - foot, 6, sh(col, -0.06), s, 0.6) + r(w - arm, 0, arm, d - foot, 6, sh(col, -0.06), s, 0.6) +
        r(arm + 0.8, back + 0.4, w - 2 * arm - 1.6, d - foot - back - 2, 5, sh(col, 0.14), s, 0.5) +
        r(arm + 1.5, d - foot - 0.5, w - 2 * arm - 3, foot, 4, sh(col, 0.06), s, 0.6) +
        c(arm / 2, d * 0.3, Math.min(2.4, arm * 0.3), '#2E2A27') + c(w - arm / 2, d * 0.3, Math.min(2.4, arm * 0.3), '#2E2A27');
    },
    theaterrow: function (w, d, col) {
      var n = 3, con = 7, seat = (w - con * (n - 1)) / n, out = '', s = sh(col, -0.32);
      for (var i = 0; i < n; i++) {
        var x = i * (seat + con);
        out += '<g transform="translate(' + x.toFixed(2) + ' 0)">' + ART.recliner(seat, d, col) + '</g>';
        if (i < n - 1) out += r(x + seat - 1, 2, con + 2, d * 0.62, 3, sh(col, -0.22), s, 0.6) + c(x + seat + con / 2, d * 0.16, 2, '#2E2A27') + c(x + seat + con / 2, d * 0.32, 2, '#2E2A27');
      }
      return out;
    },
    projector: function (w, d, col) {
      var s = sh(col, -0.35);
      return r(0, d * 0.08, w, d * 0.84, 2.5, col, s, 0.8) + r(w * 0.1, d * 0.2, w * 0.45, d * 0.15, 1, sh(col, -0.12)) +
        c(w * 0.72, d * 0.5, d * 0.24, '#2E2A27', '#111', 0.5) + c(w * 0.72, d * 0.5, d * 0.13, '#6F8FB8') + c(w * 0.69, d * 0.46, d * 0.04, '#DCE8F5');
    },
    speaker: function (w, d, col) {
      var s = sh(col, -0.35);
      return r(0, 0, w, d, 1.5, col, s, 0.9) + r(1, 0.6, w - 2, d * 0.22, 1, sh(col, -0.2)) + c(w / 2, d * 0.55, w * 0.28, sh(col, -0.25), s, 0.5) + c(w / 2, d * 0.55, w * 0.1, sh(col, 0.15));
    },
    subwoofer: function (w, d, col) {
      var s = sh(col, -0.35);
      return r(0, 0, w, d, 2, col, s, 0.9) + c(w / 2, d / 2, w * 0.36, sh(col, -0.25), s, 0.5) + c(w / 2, d / 2, w * 0.2, sh(col, -0.1)) + c(w / 2, d / 2, w * 0.07, sh(col, 0.2));
    },
    avrack: function (w, d, col) {
      var s = sh(col, -0.35), out = r(0, 0, w, d, 1.5, col, s, 1);
      for (var i = 1; i < 4; i++) out += line(1.5, (d / 4) * i, w - 1.5, (d / 4) * i, sh(col, -0.2), 0.5);
      return out + c(w * 0.82, d * 0.14, 1, '#7CC48A') + c(w * 0.82, d * 0.39, 1, '#6F8FB8');
    },
    /* ---------- wall pieces: front elevation, local coords 0..w by 0..h ---------- */
    panel: function (w, h, col) {
      return r(0, 0, w, h, 0.8, col, sh(col, -0.35), 0.6) + r(Math.min(2, w * 0.08), Math.min(2, h * 0.08), w - Math.min(4, w * 0.16), h - Math.min(4, h * 0.16), 0.5, sh(col, 0.12));
    },
    frame: function (w, h, col) {
      var m = Math.max(1.2, Math.min(w, h) * 0.08), mat = Math.max(1.5, Math.min(w, h) * 0.1), rnd = U.rng(Math.round(w * 31 + h));
      var hues = ['#C98E6B', '#8C9A84', '#D8C3A5', '#6F7C80', '#B9A58A'], a = hues[Math.floor(rnd() * hues.length)], b = hues[Math.floor(rnd() * hues.length)];
      var ix = m + mat, iy = m + mat, iw = w - 2 * ix, ih = h - 2 * iy;
      return r(0, 0, w, h, 0.6, col, sh(col, -0.35), 0.6) + r(m, m, w - 2 * m, h - 2 * m, 0, '#FBF9F5') +
        r(ix, iy, iw, ih, 0, sh(a, 0.35)) + '<path d="M' + ix + ' ' + (iy + ih) + 'Q' + (ix + iw * 0.35) + ' ' + (iy + ih * 0.35) + ' ' + (ix + iw * 0.62) + ' ' + (iy + ih * 0.66) + 'T' + (ix + iw) + ' ' + (iy + ih * 0.5) + 'V' + (iy + ih) + 'Z" fill="' + a + '" opacity="0.85"/>' +
        c(ix + iw * 0.74, iy + ih * 0.28, Math.min(iw, ih) * 0.12, b, null, 0, ' opacity="0.9"');
    },
    canvas: function (w, h, col) {
      var rnd = U.rng(Math.round(w * 17 + h)), out = r(0, 0, w, h, 0.5, '#F3EEE6', sh(col, -0.3), 0.6);
      var cols = ['#C98E6B', '#4A403A', '#D8C3A5', '#8C9A84', col];
      for (var i = 0; i < 4; i++) out += e(w * (0.2 + rnd() * 0.6), h * (0.25 + rnd() * 0.5), w * (0.12 + rnd() * 0.2), h * (0.1 + rnd() * 0.2), cols[i], null, 0, ' opacity="0.8"');
      return out;
    },
    gallery: function (w, h, col) {
      var g = 3, cw = (w - g * 2) / 3, ch = (h - g) / 2, out = '';
      for (var i = 0; i < 3; i++) for (var j = 0; j < 2; j++) out += '<g transform="translate(' + (i * (cw + g)).toFixed(2) + ' ' + (j * (ch + g)).toFixed(2) + ')">' + ART.frame(cw, ch, col) + '</g>';
      return out;
    },
    roundmirror: function (w, h, col) {
      return e(w / 2, h / 2, w / 2, h / 2, col, sh(col, -0.3), 0.8) + e(w / 2, h / 2, w / 2 - 2.2, h / 2 - 2.2, '#DDE5E8') +
        '<path d="M' + (w * 0.28) + ' ' + (h * 0.36) + 'L' + (w * 0.44) + ' ' + (h * 0.22) + '" stroke="#FFFFFF" stroke-width="' + Math.max(0.8, w * 0.04) + '" stroke-linecap="round" opacity="0.8"/>';
    },
    tv: function (w, h, col) {
      var b = Math.max(0.6, w * 0.012);
      return r(0, 0, w, h, 1, col, '#111', 0.5) + r(b, b, w - 2 * b, h - 2 * b, 0.4, '#1C2230') +
        '<path d="M' + b + ' ' + (h - b) + 'L' + (w * 0.42) + ' ' + b + 'H' + (w * 0.62) + 'L' + (w * 0.22) + ' ' + (h - b) + 'Z" fill="#FFFFFF" opacity="0.06"/>' + c(w / 2, h - b / 2, Math.max(0.3, b * 0.35), '#6F8FB8');
    },
    screen: function (w, h, col) {
      var bd = Math.max(1.5, w * 0.03);
      return r(0, 0, w, h, 0.5, col, '#111', 0.5) + r(bd, bd, w - 2 * bd, h - 2 * bd, 0, '#F4F4F6') +
        r(-2, -3, w + 4, 3, 1.5, '#3A3531');
    },
    shelf: function (w, h, col) {
      var books = ['#A8643E', '#8C9A84', '#D8C3A5', '#6F7C80', '#E9E1D3'], out = '', x = w * 0.08, i = 0;
      while (x < w * 0.55) { var bh = 7 + (i % 3) * 1.5; out += r(x, -bh, 1.6, bh, 0.2, books[i % books.length]); x += 2; i++; }
      out += e(w * 0.78, -3, 3, 3, '#7C9567') + r(w * 0.74, -2, 4, 2.5, 0.6, '#E7DED0');
      return out + r(0, 0, w, h, 0.4, col, sh(col, -0.3), 0.5);
    },
    sconce: function (w, h, col) {
      return e(w / 2, h * 0.45, w * 1.6, h * 0.9, '#FFE7B8', null, 0, ' opacity="0.25"') + r(w * 0.3, h * 0.55, w * 0.4, h * 0.45, 0.6, sh(col, -0.15)) +
        '<path d="M0 ' + h * 0.55 + 'L' + w * 0.18 + ' 0H' + w * 0.82 + 'L' + w + ' ' + h * 0.55 + 'Z" fill="' + sh(col, 0.2) + '" stroke="' + sh(col, -0.3) + '" stroke-width="0.4"/>';
    },
    acoustic: function (w, h, col) {
      var out = r(0, 0, w, h, 1, col, sh(col, -0.3), 0.6);
      for (var y = 4; y < h - 2; y += 4) out += line(2, y, w - 2, y, sh(col, -0.12), 0.5);
      return out;
    },
    soundbar: function (w, h, col) {
      var out = r(0, 0, w, h, h / 2, col, '#111', 0.4);
      for (var x = 3; x < w - 2; x += 1.6) out += c(x, h / 2, Math.max(0.25, h * 0.12), sh(col, 0.25));
      return out;
    },
    window: function (w, h, col) {
      return r(0, 0, w, h, 0.5, col, sh(col, -0.3), 0.8) + r(2, 2, w - 4, h - 4, 0, '#DCE8EE') +
        line(w / 2, 2, w / 2, h - 2, col, 1.5) + line(2, h / 2, w - 2, h / 2, col, 1.5) + r(-2, h - 1, w + 4, 2.5, 0.5, sh(col, -0.05), sh(col, -0.3), 0.4);
    },
    door: function (w, h, col) {
      return r(0, 0, w, h, 0.5, sh(col, -0.1), sh(col, -0.35), 0.8) + r(2.5, 2.5, w - 5, h - 2.5, 0.3, col) +
        r(5, 6, w - 10, h * 0.38, 0.3, 'none', sh(col, -0.18), 0.5) + r(5, h * 0.5, w - 10, h * 0.44, 0.3, 'none', sh(col, -0.18), 0.5) + c(w - 6, h * 0.5, 1, BRASS);
    }
  };

  /* ---------- Catalog ---------- */
  var ITEMS = [
    { type: 'sofa', name: 'Linen Sofa', cat: 'Seating', art: 'sofa', w: 84, d: 36, price: 1450, color: '#D4C3AA', colorable: true, desc: 'Three-seat, deep cushions' },
    { type: 'loveseat', name: 'Boucle Loveseat', cat: 'Seating', art: 'sofa', w: 62, d: 34, price: 980, color: '#EAE2D4', colorable: true, desc: 'Two-seat, curved arms' },
    { type: 'sectional', name: 'Modular Sectional', cat: 'Seating', art: 'sectional', w: 112, d: 80, price: 2650, color: '#BFAE96', colorable: true, desc: 'L-shape with chaise' },
    { type: 'armchair', name: 'Lounge Chair', cat: 'Seating', art: 'armchair', w: 32, d: 33, price: 620, color: '#A8643E', colorable: true, desc: 'Leather look, low back' },
    { type: 'diningchair', name: 'Dining Chair', cat: 'Seating', art: 'diningchair', w: 19, d: 21, price: 185, color: OAK, colorable: true, desc: 'Solid oak frame' },
    { type: 'modani-rune', name: 'Rune Swivel Dining Chair', cat: 'Seating', art: 'barrelchair', w: 23.625, d: 22.0625, h: 30, price: 299, color: '#E3D7C4', colorable: false, brand: 'Modani', sku: 'DIC-DUNE-BE', url: 'https://modani.com/products/rune-swivel-dining-chair-beige', desc: 'Modani | Beige velvet, metal swivel base' },
    { type: 'ottoman', name: 'Pouf Ottoman', cat: 'Seating', art: 'ottoman', w: 22, d: 22, price: 160, color: '#C9B79C', colorable: true, desc: 'Woven jute' },

    { type: 'coffeetable', name: 'Oval Coffee Table', cat: 'Tables', art: 'coffeetable', w: 48, d: 26, price: 480, color: OAK, colorable: true, desc: 'Oak veneer top' },
    { type: 'diningtable', name: 'Oak Dining Table', cat: 'Tables', art: 'diningtable', w: 72, d: 38, price: 1250, color: OAK, colorable: true, desc: 'Seats six' },
    { type: 'sidetable', name: 'Round Side Table', cat: 'Tables', art: 'sidetable', w: 18, d: 18, price: 165, color: WALNUT, colorable: true, desc: 'Walnut finish' },
    { type: 'desk', name: 'Writing Desk', cat: 'Tables', art: 'desk', w: 48, d: 24, price: 440, color: '#B48B64', colorable: true, desc: 'Compact workspace' },

    { type: 'bed', name: 'Queen Bed', cat: 'Bedroom', art: 'bed', w: 64, d: 86, price: 1850, color: '#C9B79C', colorable: true, desc: 'Walnut frame, linen bedding' },
    { type: 'kingbed', name: 'King Bed', cat: 'Bedroom', art: 'bed', w: 80, d: 88, price: 2300, color: '#A9B29A', colorable: true, desc: 'Upholstered headboard' },
    { type: 'nightstand', name: 'Nightstand', cat: 'Bedroom', art: 'nightstand', w: 22, d: 18, price: 215, color: OAK, colorable: true, desc: 'With table lamp' },
    { type: 'dresser', name: 'Six-Drawer Dresser', cat: 'Storage', art: 'dresser', w: 62, d: 20, price: 890, color: WALNUT, colorable: true, desc: 'Soft-close drawers' },
    { type: 'bookshelf', name: 'Open Bookshelf', cat: 'Storage', art: 'bookshelf', w: 36, d: 14, price: 390, color: OAK, colorable: true, desc: 'Five shelves' },
    { type: 'media', name: 'Media Console', cat: 'Storage', art: 'media', w: 72, d: 18, price: 680, color: WALNUT, colorable: true, desc: 'Fluted doors' },

    { type: 'floorlamp', name: 'Arc Floor Lamp', cat: 'Lighting', art: 'floorlamp', w: 18, d: 18, price: 245, color: '#E9DFCF', colorable: true, desc: 'Linen shade' },
    { type: 'tablelamp', name: 'Ceramic Table Lamp', cat: 'Lighting', art: 'tablelamp', w: 12, d: 12, price: 120, color: '#D8C3A5', colorable: true, desc: 'Place on a table' },

    { type: 'rug', name: 'Wool Area Rug', cat: 'Rugs', art: 'rug', w: 96, d: 64, price: 540, color: '#E4D6C3', colorable: true, desc: '8 x 5.3 ft, hand loomed', layer: 0 },
    { type: 'runner', name: 'Jute Runner', cat: 'Rugs', art: 'rug', w: 30, d: 96, price: 165, color: '#CDB68E', colorable: true, desc: '2.5 x 8 ft', layer: 0 },
    { type: 'roundrug', name: 'Round Rug', cat: 'Rugs', art: 'roundrug', w: 72, d: 72, price: 360, color: '#D9C9B2', colorable: true, desc: '6 ft diameter', layer: 0 },

    { type: 'plant', name: 'Fiddle Leaf Fig', cat: 'Decor', art: 'plant', w: 26, d: 26, price: 95, color: '#6E8B5E', colorable: true, desc: 'Tall, in clay pot', layer: 2 },
    { type: 'snakeplant', name: 'Snake Plant', cat: 'Decor', art: 'succulent', w: 14, d: 14, price: 55, color: '#7C9567', colorable: true, desc: 'Low maintenance', layer: 2 },
    { type: 'olive', name: 'Olive Tree', cat: 'Decor', art: 'plant', w: 30, d: 30, price: 165, color: '#8C9A84', colorable: true, desc: 'Silvery foliage', layer: 2 },
    { type: 'mirror', name: 'Floor Mirror', cat: 'Decor', art: 'mirror', w: 30, d: 3, price: 285, color: BRASS, colorable: true, desc: 'Leans on a wall' },

    /* media room */
    { type: 'recliner', name: 'Media Recliner', cat: 'Media', art: 'recliner', w: 36, d: 40, h: 40, price: 890, color: '#4A4049', colorable: true, desc: 'Power recline, cup holders' },
    { type: 'theaterrow', name: 'Theater Seating Row', cat: 'Media', art: 'theaterrow', w: 118, d: 40, h: 40, price: 3290, color: '#3E3A44', colorable: true, desc: 'Three recliners with consoles' },
    { type: 'projector', name: 'Ceiling Projector', cat: 'Media', art: 'projector', w: 16, d: 13, h: 6, price: 1490, color: '#E9E7E4', colorable: true, desc: '4K laser, ceiling mount', layer: 2, overhead: true },
    { type: 'speaker', name: 'Tower Speaker', cat: 'Media', art: 'speaker', w: 10, d: 13, h: 42, price: 540, color: '#2E2A27', colorable: true, desc: 'Floor-standing, pair sold singly' },
    { type: 'subwoofer', name: 'Subwoofer', cat: 'Media', art: 'subwoofer', w: 15, d: 16, h: 16, price: 620, color: '#2E2A27', colorable: true, desc: '12 in driver' },
    { type: 'avrack', name: 'AV Equipment Rack', cat: 'Media', art: 'avrack', w: 22, d: 20, h: 36, price: 480, color: '#3A3531', colorable: true, desc: 'Receiver, streamer, consoles' },

    /* wall pieces: w is width, h is height, y is the height of the center off the floor */
    { type: 'print-sm', name: 'Framed Print 16 x 20', cat: 'Wall', art: 'frame', wall: true, w: 16, h: 20, d: 1, y: 57, price: 95, color: '#2E2A27', colorable: true, desc: 'Black frame, white mat' },
    { type: 'print-lg', name: 'Framed Print 24 x 36', cat: 'Wall', art: 'frame', wall: true, w: 24, h: 36, d: 1.5, y: 57, price: 210, color: OAK, colorable: true, desc: 'Oak frame, white mat' },
    { type: 'canvas', name: 'Abstract Canvas 40 x 30', cat: 'Wall', art: 'canvas', wall: true, w: 40, h: 30, d: 1.5, y: 57, price: 320, color: '#B9A58A', colorable: true, desc: 'Gallery wrapped' },
    { type: 'gallery', name: 'Gallery Wall Set', cat: 'Wall', art: 'gallery', wall: true, w: 60, h: 36, d: 1, y: 57, price: 380, color: '#2E2A27', colorable: true, desc: 'Six frames, 2 in spacing' },
    { type: 'wallmirror', name: 'Round Wall Mirror', cat: 'Wall', art: 'roundmirror', wall: true, w: 30, h: 30, d: 1.5, y: 60, price: 260, color: BRASS, colorable: true, desc: 'Brass rim, 30 in' },
    { type: 'tv55', name: '55 in TV', cat: 'Wall', art: 'tv', wall: true, w: 48.5, h: 28, d: 2, y: 42, price: 650, color: '#1A1A1A', colorable: false, desc: 'Wall mounted, 4K' },
    { type: 'tv65', name: '65 in TV', cat: 'Wall', art: 'tv', wall: true, w: 57, h: 33, d: 2, y: 42, price: 980, color: '#1A1A1A', colorable: false, desc: 'Wall mounted, 4K' },
    { type: 'tv75', name: '75 in TV', cat: 'Wall', art: 'tv', wall: true, w: 66, h: 38, d: 2, y: 44, price: 1450, color: '#1A1A1A', colorable: false, desc: 'Wall mounted, 4K' },
    { type: 'tv85', name: '85 in TV', cat: 'Wall', art: 'tv', wall: true, w: 75, h: 43, d: 2.5, y: 46, price: 2290, color: '#1A1A1A', colorable: false, desc: 'Wall mounted, 4K' },
    { type: 'screen', name: 'Projection Screen 120 in', cat: 'Wall', art: 'screen', wall: true, w: 105, h: 59, d: 3, y: 54, price: 790, color: '#1E1E22', colorable: false, desc: '16:9, fixed frame' },
    { type: 'soundbar', name: 'Soundbar', cat: 'Wall', art: 'soundbar', wall: true, w: 40, h: 3, d: 4, y: 22, price: 420, color: '#2E2A27', colorable: false, desc: 'Mounts below the TV' },
    { type: 'acoustic', name: 'Acoustic Panel', cat: 'Wall', art: 'acoustic', wall: true, w: 24, h: 48, d: 2, y: 54, price: 140, color: '#5E5A66', colorable: true, desc: 'Fabric wrapped' },
    { type: 'shelf', name: 'Floating Shelf', cat: 'Wall', art: 'shelf', wall: true, w: 36, h: 2, d: 9, y: 60, price: 85, color: WALNUT, colorable: true, desc: 'Walnut, 36 in' },
    { type: 'sconce', name: 'Wall Sconce', cat: 'Wall', art: 'sconce', wall: true, w: 7, h: 12, d: 6, y: 66, price: 135, color: '#E9DFCF', colorable: true, desc: 'Plug-in, linen shade' },
    { type: 'window', name: 'Window (reference)', cat: 'Wall', art: 'window', wall: true, w: 36, h: 48, d: 4, y: 54, price: 0, color: '#F4F1EC', colorable: true, desc: 'Marks an existing window', ref: true },
    { type: 'doorway', name: 'Doorway (reference)', cat: 'Wall', art: 'door', wall: true, w: 32, h: 80, d: 4, y: 40, price: 0, color: '#EFE9E0', colorable: true, desc: 'Marks an existing door', ref: true }
  ];
  /* typical heights in inches, used for wall elevations */
  var HEIGHTS = { sofa: 32, loveseat: 32, sectional: 32, armchair: 30, diningchair: 32, ottoman: 17, coffeetable: 16, diningtable: 30, sidetable: 22, desk: 30,
    bed: 44, kingbed: 50, nightstand: 24, dresser: 34, bookshelf: 72, media: 24, floorlamp: 64, tablelamp: 24, rug: 0.5, runner: 0.5, roundrug: 0.5,
    plant: 64, snakeplant: 30, olive: 72, mirror: 66 };
  var byType = {};
  ITEMS.forEach(function (it) { if (it.layer == null) it.layer = 1; if (it.h == null) it.h = HEIGHTS[it.type] || 30; it.demo = !it.brand; byType[it.type] = it; });

  function art(type, w, d, color) {
    var def = byType[type]; if (!def) return '';
    return ART[def.art](w || def.w, d || def.d, color || def.color);
  }
  function thumb(type, color, cls) {
    var def = byType[type]; if (!def) return '';
    var w = def.w, d = def.wall ? def.h : def.d, pad = Math.max(4, Math.max(w, d) * 0.06), top = def.art === 'shelf' ? 12 : 0;
    var src = def.photo && RC.assets ? RC.assets.resolveSrc(def.photo) : '';
    if (src) return '<svg class="' + (cls || 'thumb') + ' is-photo" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><image href="' + U.esc(src) + '" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid meet"/></svg>';
    return '<svg class="' + (cls || 'thumb') + '" viewBox="' + (-pad) + ' ' + (-pad - top) + ' ' + (w + pad * 2) + ' ' + (d + pad * 2 + top) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + art(type, w, d, color) + '</svg>';
  }

  /* ---------- your catalogs: pieces are added to the same list the demo uses, with types starting cx_ ---------- */
  var ART_H = { sofa: 32, sectional: 32, armchair: 31, diningchair: 32, barrelchair: 30, ottoman: 17, coffeetable: 16, diningtable: 30, sidetable: 22, desk: 30, bed: 46,
    nightstand: 24, dresser: 34, bookshelf: 72, media: 24, floorlamp: 64, tablelamp: 24, rug: 0.5, roundrug: 0.5, plant: 60, succulent: 30, mirror: 66, recliner: 40,
    speaker: 42, subwoofer: 16, avrack: 36, box: 30, roundbox: 30 };
  var WALL_Y = { sconce: 66, shelf: 60, tv: 42, soundbar: 22, frame: 57, canvas: 57, roundmirror: 60, acoustic: 54, panel: 57 };
  /* pick a drawn shape from the category and the name, so a 23 in swivel chair looks like a chair at 23 in */
  function guessArt(cat, name) {
    var t = (String(name || '') + ' ' + String(cat || '')).toLowerCase(), has = function (re) { return re.test(t); };
    if (cat === 'Wall') {
      if (has(/sconce|wall light|wall lamp/)) return 'sconce';
      if (has(/mirror/)) return 'roundmirror';
      if (has(/shelf|ledge/)) return 'shelf';
      if (has(/\btv\b|television/)) return 'tv';
      if (has(/canvas|painting/)) return 'canvas';
      if (has(/print|frame|art|photo|poster/)) return 'frame';
      return 'panel';
    }
    if (has(/sectional/)) return 'sectional';
    if (has(/sofa|couch|loveseat|settee|daybed/)) return 'sofa';
    if (has(/recliner/)) return 'recliner';
    if (has(/swivel|barrel|tub chair/)) return 'barrelchair';
    if (has(/ottoman|pouf|footstool/)) return 'ottoman';
    if (has(/dining chair|side chair|bar stool|counter stool|stool|dining arm/)) return 'diningchair';
    if (has(/armchair|lounge chair|accent chair|club chair|chair/)) return 'armchair';
    if (has(/bench/)) return 'box';
    if (has(/dining table|kitchen table/)) return 'diningtable';
    if (has(/coffee table|cocktail table/)) return 'coffeetable';
    if (has(/side table|end table|accent table|drink table|nightstand|bedside/)) return has(/nightstand|bedside/) ? 'nightstand' : 'sidetable';
    if (has(/desk|writing table|console table/)) return 'desk';
    if (has(/\bbed\b|bed frame|headboard/)) return 'bed';
    if (has(/dresser|chest|sideboard|credenza|buffet|cabinet/)) return 'dresser';
    if (has(/bookcase|bookshelf|etagere|shelving/)) return 'bookshelf';
    if (has(/media|tv stand|tv console|entertainment/)) return 'media';
    if (has(/floor lamp|arc lamp/)) return 'floorlamp';
    if (has(/lamp|pendant|chandelier|light/)) return 'tablelamp';
    if (has(/round rug|circle rug/)) return 'roundrug';
    if (has(/rug|runner|carpet/)) return 'rug';
    if (has(/plant|tree|fig|palm|planter/)) return 'plant';
    if (has(/mirror/)) return 'mirror';
    if (has(/round/)) return 'roundbox';
    if (cat === 'Tables') return 'coffeetable';
    if (cat === 'Seating') return 'armchair';
    if (cat === 'Storage') return 'dresser';
    if (cat === 'Lighting') return 'tablelamp';
    if (cat === 'Rugs') return 'rug';
    if (cat === 'Bedroom') return 'bed';
    return 'box';
  }
  var CATS = ['Seating', 'Tables', 'Bedroom', 'Storage', 'Lighting', 'Rugs', 'Decor', 'Media', 'Wall'];
  function guessCat(text) {
    var t = String(text || '').toLowerCase();
    for (var i = 0; i < CATS.length; i++) if (t === CATS[i].toLowerCase()) return CATS[i];
    if (/\bwall\b|sconce|mirror|print|canvas|frame|shelf|\btv\b/.test(t) && !/floor mirror|wall unit/.test(t)) return 'Wall';
    if (/sofa|couch|chair|stool|bench|ottoman|pouf|sectional|loveseat|seating|recliner|settee/.test(t)) return 'Seating';
    if (/bed\b|beds|nightstand|bedroom|headboard/.test(t)) return 'Bedroom';
    if (/table|desk/.test(t)) return 'Tables';
    if (/dresser|chest|cabinet|sideboard|credenza|buffet|storage|bookcase|shelving|console/.test(t)) return 'Storage';
    if (/lamp|light|lighting|pendant|chandelier/.test(t)) return 'Lighting';
    if (/rug|runner|carpet/.test(t)) return 'Rugs';
    if (/media|speaker|theater|audio/.test(t)) return 'Media';
    return '';
  }
  /* catalogs: [{id, name, brand, on, markup, items:[{id, name, cat, w, d, h, cost, price, sku, url, photo, color, desc, art}]}] */
  function retail(item, cat) {
    if (item.price != null && item.price !== '' && !isNaN(item.price)) return Number(item.price);
    var c = Number(item.cost) || 0, m = Number(cat && cat.markup) || 0;
    return Math.round(c * (1 + m / 100) * 100) / 100;
  }
  function setCustom(catalogs) {
    for (var i = ITEMS.length - 1; i >= 0; i--) if (ITEMS[i].custom) { delete byType[ITEMS[i].type]; ITEMS.splice(i, 1); }
    (catalogs || []).forEach(function (cat) {
      (cat.items || []).forEach(function (it) {
        var wall = it.cat === 'Wall', a = it.art && ART[it.art] ? it.art : guessArt(it.cat, it.name);
        var w = Number(it.w) || 24, d = Number(it.d) || 24, h = Number(it.h) || (wall ? 24 : ART_H[a] || 30);
        var def = { type: 'cx_' + it.id, name: it.name || 'Untitled piece', cat: CATS.indexOf(it.cat) > -1 ? it.cat : 'Decor', art: a, w: w, d: wall ? Math.max(1, Math.min(d, 12)) : d, h: h,
          price: retail(it, cat), cost: Number(it.cost) || 0, color: it.color && /^#[0-9a-f]{3,8}$/i.test(it.color) ? it.color : '#C9B79C', colorable: !it.photo,
          brand: cat.brand || cat.name, sku: it.sku || '', url: it.url || '', photo: it.photo || '', model: it.model || '', desc: it.desc || '', custom: true, catalog: cat.id, on: cat.on !== false,
          layer: a === 'rug' || a === 'roundrug' ? 0 : a === 'plant' || a === 'succulent' ? 2 : 1, demo: false, check: !!it.check };
        if (wall) { def.wall = true; def.y = WALL_Y[a] || 57; }
        ITEMS.push(def); byType[def.type] = def;
      });
    });
  }
  /* the small label on a furniture card: the brand, Mine, or Demo */
  function badge(def, cls) {
    if (!def) return '';
    if (def.custom) return '<span class="pill pill-brand xs' + (cls ? ' ' + cls : '') + '">' + U.esc(def.brand || 'Mine') + '</span>';
    if (def.brand) return '<span class="pill pill-brand xs' + (cls ? ' ' + cls : '') + '">' + U.esc(def.brand) + '</span>';
    return '<span class="pill pill-demo xs' + (cls ? ' ' + cls : '') + '">Demo</span>';
  }

  /* ---------- Demo paint colors (not tied to any real paint brand) ---------- */
  var PAINTS = [
    { name: 'Ivory Linen', hex: '#F4EEE4' }, { name: 'Rice Paper', hex: '#EDE6DA' }, { name: 'Oat Milk', hex: '#E4D6C3' },
    { name: 'Sandstone', hex: '#D8C3A5' }, { name: 'Warm Taupe', hex: '#C9B79C' }, { name: 'Clay Dust', hex: '#B9A58A' },
    { name: 'Sage Mist', hex: '#B7BEA6' }, { name: 'Olive Grove', hex: '#8C9A84' }, { name: 'Terracotta', hex: '#C98E6B' },
    { name: 'Cinnamon', hex: '#9B6A4F' }, { name: 'Harbor Slate', hex: '#7D8B8E' }, { name: 'Espresso', hex: '#4A403A' }, { name: 'Screening Room', hex: '#34303A' }
  ];

  /* ---------- Floor finishes, with installed cost per sq ft (demo estimates) ---------- */
  var FLOORS = [
    { id: 'oak', name: 'Oak planks', cost: 9.5, tone: '#CFAE86' },
    { id: 'parquet', name: 'Parquet', cost: 13, tone: '#B8875C' },
    { id: 'tile', name: 'Stone tile', cost: 11, tone: '#DDD3C4' },
    { id: 'terrazzo', name: 'Terrazzo', cost: 16, tone: '#E9E3D8' },
    { id: 'concrete', name: 'Polished concrete', cost: 7, tone: '#BDB5A9' },
    { id: 'carpet', name: 'Wool carpet', cost: 6, tone: '#D9CDBB' }
  ];
  var floorById = {}; FLOORS.forEach(function (f) { floorById[f.id] = f; });
  /* ---------- Curated wall and floor pairings (demo) ---------- */
  var COMBOS = [
    { id: 'linen-oak', name: 'Linen and Oak', note: 'Warm, bright, timeless', wall: '#F4EEE4', floor: 'oak', tone: '#CFAE86' },
    { id: 'rice-concrete', name: 'Rice Paper and Concrete', note: 'Soft gallery minimal', wall: '#EDE6DA', floor: 'concrete', tone: '#BDB5A9' },
    { id: 'sage-parquet', name: 'Sage and Walnut Parquet', note: 'Grounded, organic', wall: '#B7BEA6', floor: 'parquet', tone: '#9C6B43' },
    { id: 'terracotta-terrazzo', name: 'Terracotta and Terrazzo', note: 'Sunny, modern Mediterranean', wall: '#C98E6B', floor: 'terrazzo', tone: '#E9E3D8' },
    { id: 'slate-tile', name: 'Harbor Slate and Stone', note: 'Cool, calm, coastal', wall: '#7D8B8E', floor: 'tile', tone: '#DDD3C4' },
    { id: 'espresso-oak', name: 'Espresso and Pale Oak', note: 'Moody, high contrast', wall: '#4A403A', floor: 'oak', tone: '#EFE3CF' },
    { id: 'cinema', name: 'Screening Room and Carpet', note: 'Dark walls for a brighter picture', wall: '#34303A', floor: 'carpet', tone: '#5A5260' }
  ];

  var FLOOR_TONES = ['#EFE3CF', '#DCC6A6', '#CFAE86', '#B8875C', '#9C6B43', '#6E4A32', '#E9E3D8', '#CBC3B7', '#9E978D', '#6B6560', '#5A5260'];

  /* SVG <pattern> for a floor. Units are inches when patternUnits=userSpaceOnUse */
  function floorPattern(id, material, tone, scale) {
    var t = tone, dk = sh(t, -0.14), lt = sh(t, 0.08), body = '', w, h, s = scale || 1, rnd;
    switch (material) {
      case 'parquet':
        w = h = 24;
        for (var q = 0; q < 4; q++) {
          var ox = (q % 2) * 12, oy = Math.floor(q / 2) * 12, horiz = (q === 0 || q === 3);
          for (var k = 0; k < 3; k++) {
            var fill = k % 2 ? lt : t;
            body += horiz ? r(ox, oy + k * 4, 12, 4, 0, fill, dk, 0.35) : r(ox + k * 4, oy, 4, 12, 0, fill, dk, 0.35);
          }
        }
        break;
      case 'tile':
        w = h = 24;
        body = r(0, 0, 24, 24, 0, t) + r(0.4, 0.4, 23.2, 23.2, 0.6, lt, dk, 0.4) + '<path d="M3 16c5-3 10 2 18-3" stroke="' + sh(t, -0.06) + '" stroke-width="0.5" fill="none"/>';
        break;
      case 'terrazzo':
        w = h = 40; rnd = U.rng(7);
        body = r(0, 0, 40, 40, 0, t);
        var chips = [sh(t, -0.25), '#C98E6B', '#8C9A84', sh(t, -0.4), '#FFFFFF'];
        for (var i = 0; i < 26; i++) body += c((rnd() * 40).toFixed(1), (rnd() * 40).toFixed(1), (0.4 + rnd() * 1.3).toFixed(2), chips[i % chips.length], null, 0, ' opacity="0.8"');
        break;
      case 'concrete':
        w = h = 60; rnd = U.rng(11);
        body = r(0, 0, 60, 60, 0, t);
        for (var j = 0; j < 18; j++) body += c((rnd() * 60).toFixed(1), (rnd() * 60).toFixed(1), (2 + rnd() * 7).toFixed(1), rnd() > 0.5 ? lt : dk, null, 0, ' opacity="0.12"');
        break;
      case 'carpet':
        w = h = 6;
        body = r(0, 0, 6, 6, 0, t) + line(0, 6, 6, 0, sh(t, -0.07), 0.5) + line(-1, 1, 1, -1, sh(t, -0.07), 0.5) + line(5, 7, 7, 5, sh(t, -0.07), 0.5);
        break;
      default: /* oak planks: 6in wide, 48in long, offset rows */
        w = 96; h = 24;
        body = r(0, 0, 96, 24, 0, t);
        var rows = [[0, 48], [24, 72], [12, 60], [36, 84]], tones = [t, lt, sh(t, -0.05), sh(t, 0.04)];
        rows.forEach(function (row, ri) {
          var y = ri * 6;
          body += r(0, y, 96, 6, 0, tones[ri]);
          body += line(0, y, 96, y, dk, 0.35);
          row.forEach(function (x) { body += line(x, y, x, y + 6, dk, 0.4); });
          body += '<path d="M' + (row[0] + 6) + ' ' + (y + 3) + 'q10 -1.2 20 0" stroke="' + sh(t, -0.07) + '" stroke-width="0.3" fill="none"/>';
        });
    }
    return '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + w + '" height="' + h + '"' + (s !== 1 ? ' patternTransform="scale(' + s + ')"' : '') + '>' + body + '</pattern>';
  }

  function floorSwatchSvg(material, tone) {
    var id = 'fs_' + material + '_' + tone.replace('#', '');
    return '<svg viewBox="0 0 48 48" aria-hidden="true"><defs>' + floorPattern(id, material, tone, 0.9) + '</defs><rect width="48" height="48" fill="url(#' + id + ')"/></svg>';
  }

  /* ---------- Design styles ---------- */
  var STYLES = [
    { id: 'japandi', name: 'Japandi', desc: 'Calm, low, natural', wall: '#EDE6DA', floor: 'oak', tone: '#CFAE86', accents: ['#3E3A35', '#A68A64', '#8C9A84'] },
    { id: 'warm-minimal', name: 'Warm Minimal', desc: 'Soft neutrals, clean lines', wall: '#F4EEE4', floor: 'concrete', tone: '#CBC3B7', accents: ['#C9B79C', '#7A5236', '#E4D6C3'] },
    { id: 'modern-organic', name: 'Modern Organic', desc: 'Earthy, textural, curved', wall: '#E4D6C3', floor: 'oak', tone: '#B8875C', accents: ['#C98E6B', '#8C9A84', '#EAE2D4'] },
    { id: 'mid-century', name: 'Mid-Century', desc: 'Warm wood, bold accents', wall: '#EFE3CC', floor: 'parquet', tone: '#9C6B43', accents: ['#C9942F', '#2F6B6B', '#A8643E'] },
    { id: 'coastal', name: 'Coastal Calm', desc: 'Airy, washed, light', wall: '#EEF0EA', floor: 'oak', tone: '#E3D3BA', accents: ['#7F9CA8', '#D9C9B2', '#F4EFE6'] },
    { id: 'soft-industrial', name: 'Soft Industrial', desc: 'Concrete, iron, leather', wall: '#D9D4CC', floor: 'concrete', tone: '#9E978D', accents: ['#4A4643', '#A8643E', '#BDB5A9'] }
  ];
  var styleById = {}; STYLES.forEach(function (s) { styleById[s.id] = s; });

  var ROOM_PRESETS = [
    { id: 'living', name: 'Living room', w: 16, l: 14 },
    { id: 'bedroom', name: 'Bedroom', w: 13, l: 12 },
    { id: 'dining', name: 'Dining room', w: 12, l: 11 },
    { id: 'office', name: 'Home office', w: 11, l: 10 },
    { id: 'studio', name: 'Studio', w: 22, l: 16 },
    { id: 'media', name: 'Media room', w: 18, l: 15 }
  ];

  RC.catalog = {
    items: ITEMS, byType: byType, art: art, thumb: thumb,
    setCustom: setCustom, guessArt: guessArt, guessCat: guessCat, retail: retail, badge: badge, cats: CATS, artH: ART_H, artKinds: function () { return Object.keys(ART); },
    paints: PAINTS, floors: FLOORS, floorById: floorById, floorTones: FLOOR_TONES, combos: COMBOS,
    floorPattern: floorPattern, floorSwatchSvg: floorSwatchSvg,
    styles: STYLES, styleById: styleById, roomPresets: ROOM_PRESETS,
    categories: ['All', 'Seating', 'Tables', 'Bedroom', 'Storage', 'Lighting', 'Rugs', 'Decor', 'Media', 'Wall'],
    paintName: function (hex) {
      hex = U.normHex(hex);
      for (var i = 0; i < PAINTS.length; i++) if (U.normHex(PAINTS[i].hex) === hex) return PAINTS[i].name;
      var mine = RC.palettes && RC.palettes.nameFor(hex);
      return mine || 'Custom mix';
    }
  };
})();
