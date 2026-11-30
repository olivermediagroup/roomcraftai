/* RoomCraft AI: demo design assets (material swatches, inspiration illustrations,
   sample room). All artwork is generated vector art made for this demo. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, sh = U.shade;

  function svgWrap(w, h, inner, defs) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + (defs ? '<defs>' + defs + '</defs>' : '') + inner + '</svg>';
  }

  /* ---------- Material swatches (400 x 400) ---------- */
  var MAT = {};
  MAT.oak = function () {
    var rnd = U.rng(3), base = '#C9A27A', out = '<rect width="400" height="400" fill="' + base + '"/>';
    for (var i = 0; i < 46; i++) {
      var y = i * 9 + rnd() * 4, amp = 4 + rnd() * 10;
      out += '<path d="M0 ' + y.toFixed(1) + ' C120 ' + (y - amp).toFixed(1) + ' 260 ' + (y + amp).toFixed(1) + ' 400 ' + (y + rnd() * 4).toFixed(1) + '" stroke="' + (rnd() > 0.5 ? sh(base, -0.16) : sh(base, 0.12)) + '" stroke-width="' + (0.6 + rnd() * 1.6).toFixed(1) + '" fill="none" opacity="0.7"/>';
    }
    out += '<ellipse cx="270" cy="210" rx="26" ry="9" fill="none" stroke="' + sh(base, -0.25) + '" stroke-width="2" opacity="0.5"/>';
    return svgWrap(400, 400, out);
  };
  MAT.walnut = function () {
    var rnd = U.rng(5), base = '#6F4A31', out = '<rect width="400" height="400" fill="' + base + '"/>';
    for (var i = 0; i < 40; i++) {
      var x = i * 10 + rnd() * 5;
      out += '<path d="M' + x.toFixed(1) + ' 0 C' + (x + 14 * rnd()).toFixed(1) + ' 140 ' + (x - 14 * rnd()).toFixed(1) + ' 260 ' + (x + 6).toFixed(1) + ' 400" stroke="' + (rnd() > 0.5 ? sh(base, -0.25) : sh(base, 0.14)) + '" stroke-width="' + (0.8 + rnd() * 2).toFixed(1) + '" fill="none" opacity="0.75"/>';
    }
    return svgWrap(400, 400, out);
  };
  MAT.travertine = function () {
    var rnd = U.rng(9), base = '#E6D8C2', out = '<rect width="400" height="400" fill="' + base + '"/>';
    for (var i = 0; i < 22; i++) {
      var y = i * 19 + rnd() * 8;
      out += '<path d="M0 ' + y.toFixed(1) + ' Q200 ' + (y + (rnd() - 0.5) * 16).toFixed(1) + ' 400 ' + y.toFixed(1) + '" stroke="' + sh(base, rnd() > 0.5 ? -0.08 : 0.06) + '" stroke-width="' + (2 + rnd() * 6).toFixed(1) + '" fill="none" opacity="0.8"/>';
    }
    for (var j = 0; j < 40; j++) out += '<ellipse cx="' + (rnd() * 400).toFixed(0) + '" cy="' + (rnd() * 400).toFixed(0) + '" rx="' + (1 + rnd() * 5).toFixed(1) + '" ry="' + (0.6 + rnd() * 1.5).toFixed(1) + '" fill="' + sh(base, -0.22) + '" opacity="0.55"/>';
    return svgWrap(400, 400, out);
  };
  MAT.marble = function () {
    var rnd = U.rng(21), out = '<rect width="400" height="400" fill="#F3F0EA"/>';
    for (var i = 0; i < 7; i++) {
      var x = rnd() * 400, d = 'M' + x.toFixed(0) + ' -10';
      for (var k = 1; k <= 6; k++) d += ' L' + (x + (rnd() - 0.4) * 120 + k * 20).toFixed(0) + ' ' + (k * 70).toFixed(0);
      out += '<path d="' + d + '" stroke="#A9A39A" stroke-width="' + (0.6 + rnd() * 2.2).toFixed(1) + '" fill="none" opacity="' + (0.3 + rnd() * 0.5).toFixed(2) + '"/>';
    }
    return svgWrap(400, 400, out);
  };
  MAT.boucle = function () {
    var rnd = U.rng(13), base = '#F1EBE1', out = '<rect width="400" height="400" fill="' + base + '"/>';
    for (var i = 0; i < 520; i++) out += '<circle cx="' + (rnd() * 400).toFixed(0) + '" cy="' + (rnd() * 400).toFixed(0) + '" r="' + (3 + rnd() * 5).toFixed(1) + '" fill="none" stroke="' + sh(base, -0.08 - rnd() * 0.1) + '" stroke-width="1.6" opacity="0.8"/>';
    return svgWrap(400, 400, out);
  };
  MAT.linen = function () {
    var base = '#DCCFBC', out = '<rect width="400" height="400" fill="' + base + '"/>', rnd = U.rng(17);
    for (var i = 0; i < 400; i += 3) {
      out += '<line x1="0" y1="' + i + '" x2="400" y2="' + (i + rnd() * 2) + '" stroke="' + sh(base, rnd() > 0.5 ? -0.08 : 0.08) + '" stroke-width="1.3" opacity="0.7"/>';
      out += '<line x1="' + i + '" y1="0" x2="' + (i + rnd() * 2) + '" y2="400" stroke="' + sh(base, rnd() > 0.5 ? -0.06 : 0.06) + '" stroke-width="1" opacity="0.6"/>';
    }
    return svgWrap(400, 400, out);
  };
  MAT.brass = function () {
    var out = '<rect width="400" height="400" fill="url(#g)"/>', rnd = U.rng(23);
    for (var i = 0; i < 400; i += 2) out += '<line x1="0" y1="' + i + '" x2="400" y2="' + i + '" stroke="' + (rnd() > 0.5 ? '#FFF3CF' : '#8E7038') + '" stroke-width="0.6" opacity="' + (0.08 + rnd() * 0.15).toFixed(2) + '"/>';
    return svgWrap(400, 400, out, '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E5C98A"/><stop offset=".45" stop-color="#C2A160"/><stop offset=".7" stop-color="#E9D29C"/><stop offset="1" stop-color="#9C7C42"/></linearGradient>');
  };
  MAT.terracotta = function () {
    var base = '#C27A52', rnd = U.rng(29), out = '<rect width="400" height="400" fill="' + base + '"/>';
    for (var y = 0; y < 400; y += 100) for (var x = 0; x < 400; x += 100) out += '<rect x="' + (x + 3) + '" y="' + (y + 3) + '" width="94" height="94" rx="3" fill="' + sh(base, (rnd() - 0.5) * 0.18) + '"/>';
    for (var i = 0; i < 300; i++) out += '<circle cx="' + (rnd() * 400).toFixed(0) + '" cy="' + (rnd() * 400).toFixed(0) + '" r="' + (0.6 + rnd() * 1.4).toFixed(1) + '" fill="' + sh(base, -0.3) + '" opacity="0.4"/>';
    return svgWrap(400, 400, '<rect width="400" height="400" fill="#E9DFD1"/>' + out.replace('<rect width="400" height="400" fill="' + base + '"/>', ''));
  };
  MAT.plaster = function () {
    var base = '#A9B29A', rnd = U.rng(31), out = '<rect width="400" height="400" fill="' + base + '"/><g filter="url(#b)">';
    for (var i = 0; i < 30; i++) out += '<circle cx="' + (rnd() * 400).toFixed(0) + '" cy="' + (rnd() * 400).toFixed(0) + '" r="' + (20 + rnd() * 50).toFixed(0) + '" fill="' + sh(base, (rnd() - 0.5) * 0.25) + '" opacity="0.6"/>';
    return svgWrap(400, 400, out + '</g>', '<filter id="b"><feGaussianBlur stdDeviation="18"/></filter>');
  };
  MAT.rattan = function () {
    var base = '#D2B48C', out = '<rect width="400" height="400" fill="#7A5A3A"/>';
    for (var y = 0; y < 400; y += 40) for (var x = 0; x < 400; x += 40) {
      out += '<path d="M' + x + ' ' + (y + 20) + 'L' + (x + 20) + ' ' + y + 'L' + (x + 40) + ' ' + (y + 20) + 'L' + (x + 20) + ' ' + (y + 40) + 'Z" fill="none" stroke="' + base + '" stroke-width="6"/>';
      out += '<circle cx="' + (x + 20) + '" cy="' + (y + 20) + '" r="5" fill="none" stroke="' + sh(base, 0.15) + '" stroke-width="3"/>';
    }
    return svgWrap(400, 400, out);
  };

  var MATERIALS = [
    { id: 'oak', name: 'White oak veneer', note: 'Warm, light grain' },
    { id: 'walnut', name: 'American walnut', note: 'Deep, rich tone' },
    { id: 'travertine', name: 'Honed travertine', note: 'Soft stone with pores' },
    { id: 'marble', name: 'Calacatta marble', note: 'Fine grey veining' },
    { id: 'boucle', name: 'Cream boucle', note: 'Looped, tactile textile' },
    { id: 'linen', name: 'Stone washed linen', note: 'Relaxed natural weave' },
    { id: 'brass', name: 'Brushed brass', note: 'Warm metal accent' },
    { id: 'terracotta', name: 'Terracotta tile', note: 'Handmade clay' },
    { id: 'plaster', name: 'Sage lime plaster', note: 'Mottled wall finish' },
    { id: 'rattan', name: 'Cane and rattan', note: 'Woven natural fiber' }
  ];
  var matCache = {};
  function materialUri(id) {
    if (!matCache[id]) matCache[id] = U.svgDataUri(MAT[id]());
    return matCache[id];
  }

  /* ---------- Inspiration illustrations (600 x 450) ---------- */
  var INSP = {};
  INSP.nook = function () {
    var wall = '#E8DCCB', floor = '#C9A27A';
    return svgWrap(600, 450,
      '<rect width="600" height="450" fill="' + wall + '"/>' +
      '<path d="M380 70h120v220H380z" fill="#F7F1E6"/><path d="M380 130a60 60 0 0 1 120 0" fill="#F7F1E6"/>' +
      '<path d="M380 130a60 60 0 0 1 120 0v160H380z" fill="#DCE6E3"/><path d="M440 70v220M380 200h120" stroke="#E8DCCB" stroke-width="5"/>' +
      '<rect y="330" width="600" height="120" fill="' + floor + '"/><path d="M0 330h600" stroke="' + sh(floor, -0.2) + '" stroke-width="2"/>' +
      '<ellipse cx="250" cy="395" rx="200" ry="34" fill="#EFE5D6"/>' +
      '<rect x="80" y="250" width="300" height="80" rx="30" fill="#D9C8AE"/><rect x="95" y="215" width="270" height="60" rx="26" fill="#E6D7C0"/>' +
      '<rect x="70" y="260" width="36" height="78" rx="16" fill="#CDBA9C"/><rect x="354" y="260" width="36" height="78" rx="16" fill="#CDBA9C"/>' +
      '<rect x="130" y="230" width="60" height="44" rx="12" fill="#A8643E"/><rect x="270" y="232" width="56" height="40" rx="12" fill="#8C9A84"/>' +
      '<path d="M520 330c-6-60 6-120 4-170" stroke="#6E5641" stroke-width="4" fill="none"/>' +
      '<g fill="#6E8B5E"><ellipse cx="505" cy="170" rx="30" ry="14" transform="rotate(-30 505 170)"/><ellipse cx="545" cy="200" rx="30" ry="14" transform="rotate(30 545 200)"/><ellipse cx="500" cy="230" rx="28" ry="13" transform="rotate(-20 500 230)"/><ellipse cx="540" cy="140" rx="26" ry="12" transform="rotate(20 540 140)"/></g>' +
      '<path d="M498 290h52l-8 44h-36z" fill="#B8876B"/>' +
      '<path d="M40 60v120" stroke="#3E3A35" stroke-width="2"/><path d="M14 180h52l-10-34H24z" fill="#F2E8D8"/>' +
      '<rect x="180" y="345" width="140" height="18" rx="9" fill="#7A5236"/>' +
      '<text x="576" y="36" text-anchor="end" font-family="Georgia, serif" font-size="16" fill="#6E6258" opacity=".8">Demo inspiration</text>');
  };
  INSP.bedroom = function () {
    var wall = '#D9D2C3';
    return svgWrap(600, 450,
      '<rect width="600" height="450" fill="' + wall + '"/>' +
      '<rect x="0" y="0" width="600" height="250" fill="#E4DDD0"/>' +
      '<rect y="340" width="600" height="110" fill="#B8875C"/>' +
      '<rect x="150" y="150" width="300" height="120" rx="18" fill="#8C9A84"/>' +
      '<rect x="130" y="250" width="340" height="100" rx="10" fill="#F4EFE6"/><rect x="130" y="290" width="340" height="60" rx="8" fill="#C9B79C"/>' +
      '<rect x="170" y="225" width="110" height="44" rx="16" fill="#FFFFFF"/><rect x="320" y="225" width="110" height="44" rx="16" fill="#FFFFFF"/>' +
      '<rect x="60" y="270" width="60" height="70" rx="6" fill="#7A5236"/><rect x="480" y="270" width="60" height="70" rx="6" fill="#7A5236"/>' +
      '<path d="M90 270v-44" stroke="#3E3A35" stroke-width="2"/><path d="M70 226h40l-6-30H76z" fill="#F2E8D8"/>' +
      '<path d="M300 0v70" stroke="#3E3A35" stroke-width="2"/><ellipse cx="300" cy="90" rx="44" ry="22" fill="#E9DFCF"/>' +
      '<circle cx="510" cy="248" r="16" fill="#6E8B5E"/>' +
      '<text x="576" y="36" text-anchor="end" font-family="Georgia, serif" font-size="16" fill="#F4EFE6" opacity=".9">Demo inspiration</text>');
  };
  INSP.dining = function () {
    return svgWrap(600, 450,
      '<rect width="600" height="450" fill="#EFE3CC"/>' +
      '<rect y="330" width="600" height="120" fill="#9C6B43"/>' +
      '<rect x="60" y="60" width="160" height="200" rx="80" fill="#C98E6B" opacity=".9"/>' +
      '<path d="M300 0v120M420 0v120" stroke="#3E3A35" stroke-width="2"/>' +
      '<path d="M270 120h60l-12 26h-36zM390 120h60l-12 26h-36z" fill="#C2A160"/>' +
      '<rect x="200" y="250" width="320" height="18" rx="4" fill="#C9A27A"/><rect x="220" y="268" width="12" height="90" fill="#7A5236"/><rect x="488" y="268" width="12" height="90" fill="#7A5236"/>' +
      '<g fill="#6F4A31"><rect x="160" y="230" width="14" height="130" rx="4"/><rect x="160" y="290" width="70" height="12" rx="4"/><rect x="546" y="230" width="14" height="130" rx="4"/><rect x="490" y="290" width="70" height="12" rx="4"/></g>' +
      '<ellipse cx="360" cy="244" rx="26" ry="8" fill="#F4EFE6"/><path d="M352 244c0-30 16-30 16 0" fill="#8C9A84"/>' +
      '<text x="576" y="36" text-anchor="end" font-family="Georgia, serif" font-size="16" fill="#F4EFE6" opacity=".9">Demo inspiration</text>');
  };
  INSP.palette = function () {
    var cols = ['#EDE6DA', '#D8C3A5', '#C98E6B', '#8C9A84', '#4A403A'];
    var out = '<rect width="600" height="450" fill="#F6F1E9"/>';
    cols.forEach(function (c, i) { out += '<rect x="' + (40 + i * 106) + '" y="70" width="96" height="300" rx="48" fill="' + c + '"/>'; });
    out += '<text x="576" y="36" text-anchor="end" font-family="Georgia, serif" font-size="16" fill="#7A7065">Demo palette study</text>';
    return svgWrap(600, 450, out);
  };
  var INSPIRATION = [
    { id: 'nook', name: 'Sunlit reading nook' },
    { id: 'bedroom', name: 'Quiet sage bedroom' },
    { id: 'dining', name: 'Warm dining corner' },
    { id: 'palette', name: 'Earth and linen palette' }
  ];
  var inspCache = {};
  function inspirationUri(id) {
    if (!inspCache[id]) inspCache[id] = U.svgDataUri(INSP[id]());
    return inspCache[id];
  }

  /* ---------- Sample project ---------- */
  function sampleItems() {
    var list = [
      ['rug', 96, 92, 0], ['sofa', 96, 146, 180], ['coffeetable', 96, 94, 0],
      ['armchair', 30, 90, 270], ['armchair', 162, 90, 90], ['media', 96, 12, 0],
      ['floorlamp', 172, 150, 0], ['sidetable', 38, 148, 0], ['plant', 18, 18, 0],
      ['olive', 172, 20, 0], ['ottoman', 140, 118, 0]
    ];
    return list.map(function (l) {
      return { id: U.uid('it'), type: l[0], x: l[1], y: l[2], rot: l[3], color: null };
    });
  }
  function sampleWalls() {
    return [['tv65', 'N', 96, 50], ['canvas', 'S', 96, 56], ['window', 'E', 84, 54], ['print-lg', 'W', 60, 57], ['print-lg', 'W', 108, 57]].map(function (l) {
      return { id: U.uid('wl'), type: l[0], wall: l[1], x: l[2], y: l[3], color: null };
    });
  }
  /* suggested starting layouts for new rooms, positions in inches from the top left corner */
  var STARTERS = {
    media: {
      note: 'Screen on the north wall, theater row and two recliners facing it, projector between the rows.',
      colors: { wall: '#34303A', floor: 'carpet', floorTone: '#5A5260' },
      target: 18000,
      items: [['theaterrow', 108, 100, 180], ['recliner', 86, 154, 180], ['recliner', 130, 154, 180], ['projector', 108, 128, 0],
        ['speaker', 34, 12, 0], ['speaker', 182, 12, 0], ['subwoofer', 200, 14, 0], ['avrack', 16, 168, 0], ['sidetable', 160, 154, 0]],
      walls: [['screen', 'N', 108, 56], ['acoustic', 'E', 54, 54], ['acoustic', 'E', 126, 54], ['acoustic', 'W', 54, 54], ['acoustic', 'W', 126, 54],
        ['sconce', 'S', 92, 66], ['sconce', 'S', 152, 66], ['doorway', 'S', 34, 40]]
    }
  };
  function starter(preset) {
    var st = STARTERS[preset]; if (!st) return null;
    return {
      note: st.note, colors: Object.assign({}, st.colors), target: st.target,
      items: st.items.map(function (l) { return { id: U.uid('it'), type: l[0], x: l[1], y: l[2], rot: l[3], color: null }; }),
      walls: st.walls.map(function (l) { return { id: U.uid('wl'), type: l[0], wall: l[1], x: l[2], y: l[3], color: null }; })
    };
  }

  function sampleMood() {
    return [
      { id: U.uid('m'), kind: 'image', src: 'demo:insp:nook', title: 'Sunlit reading nook', tag: 'Inspiration', demo: true },
      { id: U.uid('m'), kind: 'material', src: 'demo:mat:oak', title: 'White oak veneer', tag: 'Material', demo: true },
      { id: U.uid('m'), kind: 'color', color: '#EDE6DA', title: 'Rice Paper (walls)', tag: 'Color' },
      { id: U.uid('m'), kind: 'material', src: 'demo:mat:boucle', title: 'Cream boucle', tag: 'Material', demo: true },
      { id: U.uid('m'), kind: 'image', src: 'demo:insp:palette', title: 'Earth and linen palette', tag: 'Inspiration', demo: true },
      { id: U.uid('m'), kind: 'note', title: 'Design intent', text: 'Low, grounded seating. Layer warm wood with soft textiles. Keep the window wall clear for light. One sculptural plant per corner.', tag: 'Note' },
      { id: U.uid('m'), kind: 'color', color: '#A8643E', title: 'Cognac leather accent', tag: 'Color' },
      { id: U.uid('m'), kind: 'material', src: 'demo:mat:travertine', title: 'Honed travertine', tag: 'Material', demo: true },
      { id: U.uid('m'), kind: 'image', src: 'demo:insp:bedroom', title: 'Quiet sage bedroom', tag: 'Inspiration', demo: true },
      { id: U.uid('m'), kind: 'color', color: '#8C9A84', title: 'Olive Grove', tag: 'Color' },
      { id: U.uid('m'), kind: 'material', src: 'demo:mat:brass', title: 'Brushed brass', tag: 'Material', demo: true },
      { id: U.uid('m'), kind: 'image', src: 'demo:insp:dining', title: 'Warm dining corner', tag: 'Inspiration', demo: true }
    ];
  }

  /* Resolve a stored src (demo reference, data URI, or URL) into a usable image URL */
  function resolveSrc(src) {
    if (!src) return '';
    if (src.indexOf('demo:mat:') === 0) return materialUri(src.slice(9));
    if (src.indexOf('demo:insp:') === 0) return inspirationUri(src.slice(10));
    if (src.indexOf('idb:') === 0) return RC.db ? RC.db.mediaUrl(src.slice(4)) : '';
    return src;
  }

  RC.assets = {
    materials: MATERIALS, materialUri: materialUri,
    inspiration: INSPIRATION, inspirationUri: inspirationUri,
    sampleItems: sampleItems, sampleWalls: sampleWalls, starter: starter, hasStarter: function (p) { return !!STARTERS[p]; }, sampleMood: sampleMood, resolveSrc: resolveSrc
  };
})();
