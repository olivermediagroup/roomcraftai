/* RoomCraft AI: moodboard (images, materials, colors, notes) */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, A = RC.assets, store = RC.store;
  var M = (RC.mood = {});
  var FILTERS = ['All', 'Inspiration', '3D view', 'Material', 'Color', 'Note'];
  var board;

  function upd(fn) { store.update(fn, { history: false, reason: 'mood' }); }
  function add(card) {
    card.id = U.uid('m');
    upd(function (s) { s.mood.unshift(card); });
    U.toast('Added to moodboard');
  }

  function cardHtml(m, i) {
    var head = '<div class="mcard-tools"><button class="mtool grip" data-grip aria-label="Drag to reorder" title="Drag to reorder"><svg class="ic"><use href="#i-grip"/></svg></button>' +
      '<button class="mtool" data-remove aria-label="Remove from board" title="Remove"><svg class="ic"><use href="#i-x"/></svg></button></div>';
    var demo = m.demo ? '<span class="pill pill-demo xs">Demo</span>' : '';
    var cap = '<div class="mcap"><input class="mtitle" value="' + U.esc(m.title || '') + '" placeholder="Add a caption" maxlength="60" aria-label="Caption"><div class="mmeta"><span class="mtag">' + U.esc(m.tag || '') + '</span>' + demo + '</div></div>';
    var st = ' style="--i:' + Math.min(i, 14) + '"';
    if (m.kind === 'image' || m.kind === 'material') {
      return '<figure class="mcard mcard-' + m.kind + '" data-id="' + m.id + '"' + st + '>' + head +
        '<div class="mimg"><img src="' + U.esc(A.resolveSrc(m.src)) + '" alt="' + U.esc(m.title || 'Moodboard image') + '" loading="lazy" draggable="false"></div>' + cap + '</figure>';
    }
    if (m.kind === 'color') {
      var light = U.luma(m.color) > 0.45;
      return '<figure class="mcard mcard-color' + (light ? ' is-light' : ' is-dark') + '" data-id="' + m.id + '"' + st + '>' + head +
        '<div class="mswatch" style="background:' + m.color + '"><span class="hex">' + U.normHex(m.color) + '</span>' +
        '<button class="btn btn-sm btn-glass" data-apply="wall">Use on walls</button></div>' + cap + '</figure>';
    }
    return '<figure class="mcard mcard-note" data-id="' + m.id + '"' + st + '>' + head +
      '<div class="mnote"><span class="mnote-mark">Style note</span><textarea class="mtext" rows="6" placeholder="Describe the mood, materials, and details to keep..." aria-label="Style note">' + U.esc(m.text || '') + '</textarea></div>' + cap + '</figure>';
  }

  /* Placeholder tiles that invite the next addition */
  function slots(f) {
    var out = '';
    if (f === 'All' || f === 'Inspiration') out += '<button class="mslot mslot-image" data-slot="upload"><span class="mslot-art"><svg class="ic"><use href="#i-image"/></svg></span><strong>Add inspiration</strong><small>Upload, drop, or paste an image</small></button>';
    if (f === 'All' || f === 'Material') out += '<button class="mslot mslot-material" data-slot="material"><span class="mslot-chips"><i></i><i></i><i></i></span><strong>Add a material</strong><small>Wood, stone, textile, metal</small></button>';
    if (f === 'All' || f === 'Color') out += '<button class="mslot mslot-color" data-slot="color"><span class="mslot-fan"><i></i><i></i><i></i><i></i></span><strong>Add a color</strong><small>Paint or accent</small></button>';
    if (f === 'All' || f === 'Note') out += '<button class="mslot mslot-note" data-slot="note"><span class="mslot-art"><svg class="ic"><use href="#i-note"/></svg></span><strong>Add a style note</strong><small>Capture the design intent</small></button>';
    return out;
  }

  function visible(s) {
    var f = s.ui.moodFilter || 'All';
    return s.mood.filter(function (m) { return f === 'All' || m.tag === f; });
  }

  function renderStrips(s) {
    var seen = {}, cols = [];
    [s.colors.wall, s.colors.floorTone].concat(s.mood.filter(function (m) { return m.kind === 'color'; }).map(function (m) { return m.color; })).forEach(function (c) {
      var h = U.normHex(c); if (!seen[h] && cols.length < 8) { seen[h] = 1; cols.push(h); }
    });
    document.getElementById('moodPalette').innerHTML = cols.map(function (c, i) { return '<span class="sdot" style="--c:' + c + ';--i:' + i + '" title="' + c + '"></span>'; }).join('');
    var mats = s.mood.filter(function (m) { return m.kind === 'material'; }).slice(0, 6);
    document.getElementById('moodMaterials').innerHTML = mats.length
      ? mats.map(function (m, i) { return '<span class="smat" style="--i:' + i + '" title="' + U.esc(m.title) + '"><img src="' + U.esc(A.resolveSrc(m.src)) + '" alt=""></span>'; }).join('')
      : '<span class="strip-empty">None yet</span>';
  }

  M.render = function () {
    var s = store.state, f = s.ui.moodFilter || 'All';
    var counts = {}; s.mood.forEach(function (m) { counts[m.tag] = (counts[m.tag] || 0) + 1; });
    document.getElementById('moodFilters').innerHTML = FILTERS.filter(function (x) { return x !== '3D view' || counts[x] || f === x; }).map(function (x) {
      var n = x === 'All' ? s.mood.length : (counts[x] || 0);
      return '<button class="chip' + (x === f ? ' is-on' : '') + '" data-filter="' + x + '">' + (x === 'Note' ? 'Style notes' : x) + ' <span>' + n + '</span></button>';
    }).join('');
    renderStrips(s);
    var list = visible(s);
    var empty = !s.mood.length ? '<div class="mood-empty"><h3>Start your board</h3><p>Collect the photos, materials, and colors that define this room, or begin with the demo set.</p><button class="btn btn-primary" data-sample-mood>Add sample inspiration</button></div>' : '';
    board.innerHTML = empty + list.map(cardHtml).join('') + slots(f);
  };

  /* Downscale uploads, then keep each photo as a file in the browser database (not as text inside the home) */
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error('Not an image'));
      if (file.type === 'image/svg+xml' || file.type === 'image/gif') return resolve(file);
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var max = 1400, k = Math.min(1, max / Math.max(img.width, img.height));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        if (cv.toBlob) cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('Unsupported image')); }, 'image/jpeg', 0.84);
        else resolve(RC.db.dataUrlToBlob(cv.toDataURL('image/jpeg', 0.84)));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Unsupported image')); };
      img.src = url;
    });
  }

  M.addFiles = function (files) {
    files = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type); });
    if (!files.length) { U.toast('Choose image files (JPG, PNG, WebP)', 'warn'); return; }
    Promise.all(files.map(function (f) {
      return readImage(f).then(function (blob) { return RC.db.putMedia(blob); }).then(function (id) {
        return { kind: 'image', src: 'idb:' + id, title: f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').slice(0, 60), tag: 'Inspiration' };
      }).catch(function () { return null; });
    })).then(function (cards) {
      cards = cards.filter(Boolean);
      if (!cards.length) { U.toast('Those images could not be read', 'warn'); return; }
      upd(function (s) { cards.reverse().forEach(function (c) { c.id = U.uid('m'); s.mood.unshift(c); }); s.ui.moodFilter = 'All'; });
      U.toast(cards.length + ' image' + (cards.length > 1 ? 's' : '') + ' added');
    });
  };

  /* ---------- reorder with pointer events (mouse and touch) ---------- */
  var rd = null;
  function startReorder(e, card) {
    e.preventDefault();
    var r = card.getBoundingClientRect();
    var ghost = card.cloneNode(true);
    ghost.classList.add('mcard-ghost');
    ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
    document.body.appendChild(ghost);
    card.classList.add('is-moving');
    rd = { card: card, ghost: ghost, pid: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    moveGhost(e);
  }
  function moveGhost(e) { rd.ghost.style.transform = 'translate(' + (e.clientX - rd.dx) + 'px,' + (e.clientY - rd.dy) + 'px) rotate(1.5deg)'; }
  function onMove(e) {
    if (!rd || e.pointerId !== rd.pid) return;
    e.preventDefault();
    moveGhost(e);
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var over = el && el.closest && el.closest('#moodBoard .mcard');
    if (over && over !== rd.card) {
      var rr = over.getBoundingClientRect();
      var after = (e.clientY - rr.top) > rr.height / 2 || ((e.clientX - rr.left) > rr.width / 2 && (e.clientY - rr.top) > rr.height * 0.25);
      board.insertBefore(rd.card, after ? over.nextSibling : over);
    }
    /* gentle auto scroll near viewport edges */
    if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 12);
  }
  function onUp(e) {
    if (!rd || e.pointerId !== rd.pid) return;
    var d = rd; rd = null;
    d.ghost.remove(); d.card.classList.remove('is-moving');
    var ids = U.$$('.mcard', board).map(function (c) { return c.getAttribute('data-id'); });
    upd(function (s) {
      var vis = visible(s), set = {}; vis.forEach(function (m) { set[m.id] = true; });
      var byId = {}; s.mood.forEach(function (m) { byId[m.id] = m; });
      var queue = ids.map(function (id) { return byId[id]; }).filter(Boolean), qi = 0;
      s.mood = s.mood.map(function (m) { return set[m.id] ? queue[qi++] : m; });
    });
  }

  M.init = function () {
    board = document.getElementById('moodBoard');

    document.getElementById('moodFiles').addEventListener('change', function (e) { M.addFiles(e.target.files); e.target.value = ''; });

    document.getElementById('moodFilters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]'); if (!b) return;
      upd(function (s) { s.ui.moodFilter = b.getAttribute('data-filter'); });
    });

    /* Image link */
    var dlgUrl = document.getElementById('dlgUrl');
    document.getElementById('moodAddUrl').addEventListener('click', function () {
      document.getElementById('urlInput').value = ''; document.getElementById('urlCaption').value = '';
      dlgUrl.showModal();
    });
    dlgUrl.addEventListener('close', function () {
      if (dlgUrl.returnValue !== 'ok') return;
      var url = document.getElementById('urlInput').value.trim();
      if (!/^https?:\/\//i.test(url)) { U.toast('Enter a link that starts with https://', 'warn'); return; }
      add({ kind: 'image', src: url, title: document.getElementById('urlCaption').value.trim() || 'Linked image', tag: 'Inspiration' });
    });

    /* Material library */
    var dlgMat = document.getElementById('dlgMaterial'), lib = document.getElementById('materialLib');
    lib.innerHTML = A.materials.map(function (m) {
      return '<button type="button" class="mat-item" data-mat="' + m.id + '"><img src="' + A.materialUri(m.id) + '" alt=""><span><strong>' + m.name + '</strong><small>' + m.note + '</small></span></button>';
    }).join('') + A.inspiration.map(function (m) {
      return '<button type="button" class="mat-item insp" data-insp="' + m.id + '"><img src="' + A.inspirationUri(m.id) + '" alt=""><span><strong>' + m.name + '</strong><small>Demo inspiration</small></span></button>';
    }).join('');
    function openLib(mode) {
      dlgMat.setAttribute('data-mode', mode);
      document.getElementById('matLibTitle').textContent = mode === 'inspiration' ? 'Inspiration cards' : 'Material library';
      document.getElementById('matLibNote').textContent = mode === 'inspiration'
        ? 'Sample room illustrations drawn for this demo. Tap any to pin it, or upload your own images from the board.'
        : 'Sample material swatches drawn for this demo. Tap any to add it to your board.';
      dlgMat.showModal();
    }
    document.getElementById('moodAddMaterial').addEventListener('click', function () { openLib('material'); });
    document.getElementById('moodAddInspiration').addEventListener('click', function () { openLib('inspiration'); });
    lib.addEventListener('click', function (e) {
      var b = e.target.closest('.mat-item'); if (!b) return;
      var mat = b.getAttribute('data-mat'), insp = b.getAttribute('data-insp');
      if (mat) {
        var md = A.materials.filter(function (m) { return m.id === mat; })[0];
        add({ kind: 'material', src: 'demo:mat:' + mat, title: md.name, tag: 'Material', demo: true });
      } else {
        var idf = A.inspiration.filter(function (m) { return m.id === insp; })[0];
        add({ kind: 'image', src: 'demo:insp:' + insp, title: idf.name, tag: 'Inspiration', demo: true });
      }
      b.classList.add('added'); setTimeout(function () { b.classList.remove('added'); }, 900);
    });

    /* Color */
    var dlgColor = document.getElementById('dlgColor'), ci = document.getElementById('colorInput'), cn = document.getElementById('colorName');
    var sugg = document.getElementById('colorSuggest');
    function renderSugg() {
      var mine = RC.palettes ? RC.palettes.allColors() : [], seen = {};
      sugg.innerHTML = mine.concat(C.paints).filter(function (p) { var h = U.normHex(p.hex); if (seen[h]) return false; seen[h] = 1; return true; }).slice(0, 36).map(function (p) { return '<button type="button" class="swatch" style="--c:' + p.hex + '" data-hex="' + p.hex + '" data-name="' + U.esc(p.name) + '" title="' + U.esc(p.name) + '" aria-label="' + U.esc(p.name) + '"></button>'; }).join('');
    }
    renderSugg();
    sugg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-hex]'); if (!b) return;
      ci.value = b.getAttribute('data-hex').toLowerCase(); cn.value = b.getAttribute('data-name');
    });
    document.getElementById('moodAddColor').addEventListener('click', function () { cn.value = ''; renderSugg(); dlgColor.showModal(); });
    dlgColor.addEventListener('close', function () {
      if (dlgColor.returnValue !== 'ok') return;
      add({ kind: 'color', color: ci.value, title: cn.value.trim() || C.paintName(ci.value), tag: 'Color' });
    });

    /* Note */
    document.getElementById('moodAddNote').addEventListener('click', function () {
      var st = C.styleById[store.state.room.style];
      add({ kind: 'note', title: st ? st.name + ' direction' : 'Style note', text: st ? st.name + ': ' + st.desc.toLowerCase() + '. ' : '', tag: 'Note' });
      setTimeout(function () { var t = board.querySelector('.mtext'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, 30);
    });

    /* Card interactions */
    board.addEventListener('click', function (e) {
      var card = e.target.closest('.mcard');
      var slot = e.target.closest('[data-slot]');
      if (slot) {
        var k = slot.getAttribute('data-slot');
        if (k === 'upload') document.getElementById('moodFiles').click();
        if (k === 'material') document.getElementById('moodAddMaterial').click();
        if (k === 'color') document.getElementById('moodAddColor').click();
        if (k === 'note') document.getElementById('moodAddNote').click();
        return;
      }
      if (e.target.closest('[data-sample-mood]')) { upd(function (s) { s.mood = A.sampleMood(); s.ui.moodFilter = 'All'; }); return; }
      if (!card) return;
      var id = card.getAttribute('data-id');
      if (e.target.closest('[data-remove]')) {
        card.classList.add('is-leaving');
        setTimeout(function () { upd(function (s) { s.mood = s.mood.filter(function (m) { return m.id !== id; }); }); }, 180);
      }
      var ap = e.target.closest('[data-apply]');
      if (ap) {
        var m = store.state.mood.filter(function (x) { return x.id === id; })[0];
        store.update(function (s) { s.colors.wall = m.color; }, { reason: 'colors' });
        U.toast('Wall color updated');
      }
    });
    var saveText = U.debounce(function (id, field, val) {
      store.update(function (s) { s.mood.forEach(function (m) { if (m.id === id) m[field] = val; }); }, { history: false, reason: 'mood', silent: true });
    }, 400);
    board.addEventListener('input', function (e) {
      var card = e.target.closest('.mcard'); if (!card) return;
      if (e.target.classList.contains('mtitle')) saveText(card.getAttribute('data-id'), 'title', e.target.value);
      if (e.target.classList.contains('mtext')) saveText(card.getAttribute('data-id'), 'text', e.target.value);
    });
    board.addEventListener('pointerdown', function (e) {
      var g = e.target.closest('[data-grip]'); if (!g) return;
      startReorder(e, g.closest('.mcard'));
    });
    board.addEventListener('error', function (e) {
      if (e.target.tagName === 'IMG') { e.target.closest('.mimg').classList.add('broken'); }
    }, true);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    /* File drop (desktop) */
    var view = document.getElementById('moodPanel'), depth = 0;
    view.addEventListener('dragenter', function (e) { if (hasFiles(e)) { depth++; view.classList.add('is-dropping'); e.preventDefault(); } });
    view.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
    view.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) view.classList.remove('is-dropping'); });
    view.addEventListener('drop', function (e) {
      depth = 0; view.classList.remove('is-dropping');
      if (!hasFiles(e)) return;
      e.preventDefault(); M.addFiles(e.dataTransfer.files);
    });
    function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1; }

    /* Paste an image while on the moodboard */
    document.addEventListener('paste', function (e) {
      if (!document.getElementById('app').matches('[data-view="book"]') || U.isTyping(e)) return;
      var files = Array.prototype.slice.call((e.clipboardData && e.clipboardData.files) || []);
      if (files.length) { e.preventDefault(); M.addFiles(files); }
    });

    store.subscribe(function (s, reason) { if (reason === 'mood' || reason === 'replace' || reason === 'colors' || reason === 'history') M.render(); });
    M.render();
  };
})();
