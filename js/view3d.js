/* Design Desk: 3D view. Builds the active room in 3D from the floor plan and wall elevations:
   walls with door and window openings, paint, flooring, ceiling, and every piece as a simple shape at its real size.
   three.js loads only the first time the 3D view opens. Units are inches: x runs along the plan's width,
   z down the plan's length (north wall at z = 0), y is height off the floor. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var V = (RC.view3d = {});

  var T3, renderer, scene, camera, host, wrap, roomGroup, floorMesh, ceilMesh, wallGroups = {}, itemGroups = {}, loading = null, failed = false;
  var selHelper = null, handles = null, ray = null, moving = null;
  var orbit = { theta: 0, phi: 1, radius: 400, target: null };
  var preset = 'dollhouse', dirty = true, raf = 0, lastKey = '', floorKey = '', floorTex = null;
  var lightMode = 'day';
  try { if (localStorage.getItem('roomcraft.v3light') === 'evening') lightMode = 'evening'; } catch (e) { /* private mode */ }
  var WALL_T = 5, LITE = false, TILE = 18; /* TILE: inches covered by one repeat of a surface texture */

  function state() { return store.state; }
  V.active = function () { return state().ui.mode === '3d'; };

  /* ---------- loading ---------- */
  function load() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'lib/three.min.js?v=r187';
      s.onload = function () { window.THREE ? resolve(window.THREE) : reject(new Error('3D engine missing')); };
      s.onerror = function () { loading = null; reject(new Error('3D engine failed to load')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function setStatus(msg) {
    var el = document.getElementById('v3Status');
    if (!el) return;
    el.hidden = !msg; el.textContent = msg || '';
  }

  function setup() {
    if (renderer) return true;
    var THREE = T3 = window.THREE;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
    } catch (e) { failed = true; return false; }
    LITE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.hardwareConcurrency || 8) <= 4;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LITE ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    host.appendChild(renderer.domElement);
    renderer.domElement.className = 'v3-canvas';
    renderer.domElement.setAttribute('aria-label', '3D view of the room. Drag to orbit, scroll to zoom, right-drag to pan.');
    renderer.domElement.setAttribute('role', 'img');
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#ECEAF3');
    scene.environment = roomLight(THREE);
    scene.environmentIntensity = 0.5;
    camera = new THREE.PerspectiveCamera(50, 1, 4, 8000);
    orbit.target = new THREE.Vector3();
    bindControls(renderer.domElement);
    if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(host);
    window.addEventListener('resize', resize);
    return true;
  }

  function resize() {
    if (!renderer || !V.active()) return;
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    request();
  }

  function request() { dirty = true; if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    if (!dirty || !renderer || !V.active()) return;
    dirty = false;
    placeCamera();
    renderer.render(scene, camera);
  }

  /* ---------- soft room lighting: a small lit studio rendered once into an environment map ---------- */
  function roomLight(THREE) {
    var env = new THREE.Scene(), geo = new THREE.BoxGeometry(1, 1, 1);
    var shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#8C8780', side: THREE.BackSide }));
    shell.scale.set(30, 14, 30); shell.position.y = 6; env.add(shell);
    var floor = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#6E655B' }));
    floor.scale.set(30, 0.2, 30); floor.position.y = -0.9; env.add(floor);
    function panel(x, y, z, sx, sy, sz, c, k) { var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c })); m.material.color.multiplyScalar(k); m.position.set(x, y, z); m.scale.set(sx, sy, sz); env.add(m); }
    panel(0, 12.8, 0, 12, 0.1, 12, '#FFFFFF', 3);       /* ceiling glow */
    panel(-14.8, 6, 2, 0.1, 6, 9, '#FFF4E2', 6);        /* a big warm window */
    panel(14.8, 5, -4, 0.1, 4, 5, '#E8F0FF', 2.5);      /* cooler fill from the other side */
    panel(4, 6, -14.8, 8, 4, 0.1, '#FFFFFF', 1.6);
    var pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(env, 0.035);
    pm.dispose(); geo.dispose();
    return rt.texture;
  }

  /* ---------- surface textures, drawn once on small canvases so nothing extra is downloaded ---------- */
  var texCache = {};
  function noiseCanvas(n, fn) {
    var cv = document.createElement('canvas'); cv.width = cv.height = n;
    var g = cv.getContext('2d'), img = g.createImageData(n, n), d = img.data, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var v = fn(x, y, rnd); var i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    return cv;
  }
  var GRAIN = { /* each returns a brightness 0..255; values stay high so the piece keeps its chosen color */
    fabric: function (x, y, r) { var weave = ((x >> 1) + (y >> 1)) % 2 ? 6 : 0, thread = (x % 4 === 0 || y % 4 === 0) ? 10 : 0; return 238 - weave - thread + r() * 14; },
    rug: function (x, y, r) { var knot = ((x >> 2) + (y >> 2)) % 2 ? 12 : 0; return 228 - knot + r() * 26; },
    wood: function (x, y, r) { var ring = Math.sin((y * 2.2 + Math.sin(x / 31) * 5 + Math.sin(x / 9) * 1.2) / 2.3) * 0.5 + 0.5; return 236 + ring * 12 + r() * 7; },
    paint: function (x, y, r) { return 250 + r() * 5; },
    metal: function (x, y, r) { return 225 + Math.sin(y * 1.7) * 6 + r() * 20; }
  };
  function surface(kind, bump) {
    var key = kind + (bump ? ':b' : '');
    if (texCache[key]) return texCache[key];
    var src = texCache[kind + ':cv'] || (texCache[kind + ':cv'] = noiseCanvas(kind === 'wood' ? 256 : 128, GRAIN[kind]));
    var t = new T3.CanvasTexture(src);
    t.wrapS = t.wrapT = T3.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (!bump) t.colorSpace = T3.SRGBColorSpace;
    return (texCache[key] = t);
  }
  var KIND = { /* how each surface kind reflects light */
    fabric: { rough: 0.95, bump: 0.18 }, rug: { rough: 1, bump: 0.45 }, wood: { rough: 0.55, bump: 0.04 },
    paint: { rough: 0.92, bump: 0 }, metal: { rough: 0.35, metal: 0.75, bump: 0.05 }
  };

  /* ---------- materials ---------- */
  var matCache = {};
  function mat(color, opt) {
    opt = opt || {};
    var k = opt.tex && KIND[opt.tex];
    var rough = opt.rough != null ? opt.rough : k ? k.rough : 0.85, metal = opt.metal != null ? opt.metal : k && k.metal || 0;
    var key = color + '|' + rough + '|' + metal + '|' + (opt.opacity || 1) + '|' + (opt.emissive || '') + '|' + (opt.tex || '');
    if (matCache[key]) return matCache[key];
    var m = new T3.MeshStandardMaterial({ color: new T3.Color(U.normHex(color)), roughness: rough, metalness: metal });
    if (k) { m.map = surface(opt.tex); if (k.bump) { m.bumpMap = surface(opt.tex, true); m.bumpScale = k.bump; } }
    if (opt.opacity && opt.opacity < 1) { m.transparent = true; m.opacity = opt.opacity; m.depthWrite = false; }
    if (opt.emissive) { m.emissive = new T3.Color(opt.emissive); m.emissiveIntensity = lightMode === 'evening' ? 2.2 : 0.6; m.userData.glow = true; }
    return (matCache[key] = m);
  }
  /* texture coordinates in real inches, so a weave or grain is the same size on a chair and on a sofa */
  function boxUV(g, w, h, d) {
    var uv = g.attributes.uv, f = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var i = 0; i < uv.count; i++) { var s = f[Math.floor(i / 4)] || f[0]; uv.setXY(i, uv.getX(i) * s[0] / TILE, uv.getY(i) * s[1] / TILE); }
    return g;
  }
  function box(w, h, d, m, x, y, z) {
    w = Math.max(w, 0.1); h = Math.max(h, 0.1); d = Math.max(d, 0.1);
    var o = new T3.Mesh(boxUV(new T3.BoxGeometry(w, h, d), w, h, d), m);
    o.position.set(x || 0, y || 0, z || 0);
    o.castShadow = true; o.receiveShadow = true;
    return o;
  }
  /* a box with softly rounded edges, for cushions, arms, frames and tabletops */
  var rgeoCache = {};
  function rbox(w, h, d, m, x, y, z, r) {
    w = Math.max(w, 0.1); h = Math.max(h, 0.1); d = Math.max(d, 0.1);
    r = Math.min(r == null ? 1.5 : r, w / 2.2, h / 2.2, d / 2.2);
    if (r < 0.25) return box(w, h, d, m, x, y, z);
    var key = [w, h, d, r].map(function (v) { return v.toFixed(2); }).join('x'), g = rgeoCache[key];
    if (!g) {
      var iw = w / 2 - r, id = d / 2 - r, c = Math.min(r * 0.6, iw, id), sh = new T3.Shape();
      sh.moveTo(-iw + c, -id); sh.lineTo(iw - c, -id); sh.quadraticCurveTo(iw, -id, iw, -id + c); sh.lineTo(iw, id - c); sh.quadraticCurveTo(iw, id, iw - c, id);
      sh.lineTo(-iw + c, id); sh.quadraticCurveTo(-iw, id, -iw, id - c); sh.lineTo(-iw, -id + c); sh.quadraticCurveTo(-iw, -id, -iw + c, -id);
      g = new T3.ExtrudeGeometry(sh, { depth: Math.max(h - 2 * r, 0.01), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: LITE ? 2 : 3, curveSegments: LITE ? 3 : 5 });
      var uv = g.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TILE, uv.getY(i) / TILE);
      g.rotateX(-Math.PI / 2); g.translate(0, -(h - 2 * r) / 2, 0); g.computeVertexNormals();
      g.userData.keep = true; rgeoCache[key] = g;
    }
    var o = new T3.Mesh(g, m);
    o.position.set(x || 0, y || 0, z || 0);
    o.castShadow = true; o.receiveShadow = true;
    return o;
  }
  function cyl(rt, rb, h, m, x, y, z, seg) {
    var g = new T3.CylinderGeometry(rt, rb, Math.max(h, 0.1), seg || 24), uv = g.attributes.uv, cu = Math.PI * (rt + rb) / TILE, cv = Math.max(h, 0.1) / TILE;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cu, uv.getY(i) * cv);
    var o = new T3.Mesh(g, m);
    o.position.set(x || 0, y || 0, z || 0);
    o.castShadow = true; o.receiveShadow = true;
    return o;
  }

  /* ---------- soft contact shadows: a blurred dark patch under each piece and along the base of each wall ---------- */
  var blobMat = null, edgeMat = null;
  function fxMesh(geo, m) { var o = new T3.Mesh(geo, m); o.raycast = function () {}; o.userData.fx = true; o.renderOrder = 1; return o; }
  function contactShadow(w, d, strength) {
    if (!blobMat) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 128;
      var g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
      gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      var t = new T3.CanvasTexture(cv);
      blobMat = new T3.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: '#2A2118', polygonOffset: true, polygonOffsetFactor: -2 });
    }
    strength = strength * U.clamp(Math.sqrt(w * d) / 30, 0.35, 1); /* small things cast lighter patches */
    var m = blobMat.clone(); m.opacity = strength * 0.85;
    var o = fxMesh(new T3.PlaneGeometry(w * 1.3 + 6, d * 1.3 + 6), m);
    o.rotation.x = -Math.PI / 2; o.position.y = 0.45;
    return o;
  }
  function edgeShade(len, depth, opacity) {
    if (!edgeMat) {
      var cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
      var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
      edgeMat = new T3.MeshBasicMaterial({ map: new T3.CanvasTexture(cv), transparent: true, depthWrite: false, color: '#1E1812', polygonOffset: true, polygonOffsetFactor: -1 });
    }
    var m = edgeMat.clone(); m.opacity = opacity;
    return fxMesh(new T3.PlaneGeometry(len, depth), m);
  }

  /* ---------- product models: a small reader for binary glTF (.glb) files uploaded to a catalog piece ---------- */
  var models = {}; /* ref -> { group } once read, { wait: true } while loading, { failed: true } */
  function readGlb(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a glb');
    var json = null, bin = null, off = 12;
    while (off < buf.byteLength) {
      var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004E4942) bin = buf.slice(off + 8, off + 8 + len);
      off += 8 + len;
    }
    if (!json) throw new Error('no json');
    var req = json.extensionsUsed || [];
    if (req.indexOf('KHR_draco_mesh_compression') > -1 || req.indexOf('EXT_meshopt_compression') > -1) throw new Error('compressed');
    var SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    var TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
    var MAXV = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
    function accessor(i, asFloat) {
      var a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZE[a.type];
      var start = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || 0, el = T.BYTES_PER_ELEMENT, out;
      if (!stride || stride === n * el) out = new T(bin.slice(start, start + a.count * n * el));
      else {
        out = new T(a.count * n); var src = new DataView(bin), get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
        for (var k = 0; k < a.count; k++) for (var c = 0; c < n; c++) out[k * n + c] = src[get](start + k * stride + c * el, true);
      }
      if (asFloat && !(out instanceof Float32Array)) {
        var f = new Float32Array(out.length), mx = a.normalized ? MAXV[a.componentType] || 1 : 1;
        for (var q = 0; q < out.length; q++) f[q] = out[q] / mx;
        out = f;
      }
      return { array: out, size: n };
    }
    var texs = {};
    function texture(ref, srgb) {
      if (!ref || !json.textures || !json.textures[ref.index]) return null;
      var key = ref.index + (srgb ? 's' : 'l');
      if (texs[key]) return texs[key];
      var im = json.images[json.textures[ref.index].source]; if (!im || im.bufferView == null) return null;
      var bv = json.bufferViews[im.bufferView], url = URL.createObjectURL(new Blob([bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType || 'image/png' }));
      var t = new T3.TextureLoader().load(url, function () { request(); });
      t.flipY = false; if (srgb) t.colorSpace = T3.SRGBColorSpace;
      t.wrapS = t.wrapT = T3.RepeatWrapping;
      return (texs[key] = t);
    }
    var mats = (json.materials || []).map(function (m) {
      var pb = m.pbrMetallicRoughness || {}, f = pb.baseColorFactor || [1, 1, 1, 1];
      var mm = new T3.MeshStandardMaterial({ color: new T3.Color(f[0], f[1], f[2]), metalness: pb.metallicFactor == null ? 1 : pb.metallicFactor, roughness: pb.roughnessFactor == null ? 1 : pb.roughnessFactor });
      mm.map = texture(pb.baseColorTexture, true);
      var mr = texture(pb.metallicRoughnessTexture, false); if (mr) { mm.metalnessMap = mr; mm.roughnessMap = mr; }
      mm.normalMap = texture(m.normalTexture, false);
      if (m.emissiveFactor) mm.emissive = new T3.Color(m.emissiveFactor[0], m.emissiveFactor[1], m.emissiveFactor[2]);
      if (m.alphaMode === 'BLEND') { mm.transparent = true; mm.opacity = f[3]; mm.depthWrite = false; }
      if (m.alphaMode === 'MASK') mm.alphaTest = m.alphaCutoff == null ? 0.5 : m.alphaCutoff;
      if (m.doubleSided) mm.side = T3.DoubleSide;
      return mm;
    });
    var fallback = new T3.MeshStandardMaterial({ color: '#CCCCCC', roughness: 0.8 });
    function mesh(i) {
      var g = new T3.Group();
      json.meshes[i].primitives.forEach(function (pr) {
        if (pr.mode != null && pr.mode !== 4) return;
        var geo = new T3.BufferGeometry(), at = pr.attributes;
        var pos = accessor(at.POSITION, true); geo.setAttribute('position', new T3.BufferAttribute(pos.array, 3));
        if (at.NORMAL != null) geo.setAttribute('normal', new T3.BufferAttribute(accessor(at.NORMAL, true).array, 3));
        if (at.TEXCOORD_0 != null) geo.setAttribute('uv', new T3.BufferAttribute(accessor(at.TEXCOORD_0, true).array, 2));
        if (pr.indices != null) { var ix = accessor(pr.indices).array; geo.setIndex(new T3.BufferAttribute(ix instanceof Uint8Array ? new Uint16Array(ix) : ix, 1)); }
        if (at.NORMAL == null) geo.computeVertexNormals();
        var m = mats[pr.material] || fallback;
        if (at.COLOR_0 != null) { var col = accessor(at.COLOR_0, true); geo.setAttribute('color', new T3.BufferAttribute(col.array, col.size)); m = m.clone(); m.vertexColors = true; }
        var o = new T3.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o);
      });
      return g;
    }
    function node(i) {
      var nd = json.nodes[i], o = nd.mesh != null ? mesh(nd.mesh) : new T3.Group();
      if (nd.matrix) { o.matrix.fromArray(nd.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale); }
      else {
        if (nd.translation) o.position.fromArray(nd.translation);
        if (nd.rotation) o.quaternion.fromArray(nd.rotation);
        if (nd.scale) o.scale.fromArray(nd.scale);
      }
      (nd.children || []).forEach(function (c) { o.add(node(c)); });
      return o;
    }
    var root = new T3.Group(), sc = json.scenes ? json.scenes[json.scene || 0] : null;
    (sc ? sc.nodes : json.nodes.map(function (n, i) { return i; })).forEach(function (i) { root.add(node(i)); });
    return root;
  }
  function modelFor(ref) {
    var m = models[ref];
    if (m) return m.group || null;
    models[ref] = { wait: true };
    var url = RC.assets.resolveSrc(ref);
    var job = url ? fetch(url).then(function (r) { return r.arrayBuffer(); })
      : ref.indexOf('idb:') === 0 ? RC.db.getMedia(ref.slice(4)).then(function (r) { if (!r || !r.blob) throw new Error('missing'); return r.blob.arrayBuffer(); })
      : Promise.reject(new Error('missing'));
    job.then(function (buf) {
      var g = readGlb(buf);
      g.updateMatrixWorld(true);
      models[ref] = { group: g, box: new T3.Box3().setFromObject(g) };
      swapModels(ref);
    }).catch(function (e) {
      models[ref] = { failed: true };
      U.toast(e && e.message === 'compressed' ? 'A 3D model is compressed (Draco or meshopt), which Design Desk cannot read yet. Showing the shape instead.' : 'A 3D model could not be read. Showing the shape instead.', 'warn');
    });
    return null;
  }
  /* once a model has loaded, swap it in for the shapes already drawn */
  function swapModels(ref) {
    if (!roomGroup) return;
    state().items.forEach(function (it) {
      var d = C.byType[it.type]; if (!d || d.model !== ref || !itemGroups[it.id]) return;
      roomGroup.remove(itemGroups[it.id]); disposeTree(itemGroups[it.id]);
      var g = piece(it); itemGroups[it.id] = g; roomGroup.add(g);
    });
    highlight();
    request();
  }
  function placeModel(ref, it, w, dp, h) {
    var m = models[ref], src = m.group.clone(true), b = m.box, sz = new T3.Vector3(), c = new T3.Vector3();
    b.getSize(sz); b.getCenter(c);
    /* fit to the piece's real width, depth and height, standing on the floor */
    var inner = new T3.Group(); inner.add(src);
    src.position.set(-c.x, -b.min.y, -c.z);
    inner.scale.set(w / Math.max(sz.x, 1e-4), h / Math.max(sz.y, 1e-4), dp / Math.max(sz.z, 1e-4));
    src.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.geometry.userData.keep = true; } });
    var g = new T3.Group(); g.add(inner);
    g.add(contactShadow(w, dp, 1));
    g.position.set(it.x, 0, it.y);
    g.rotation.y = -(it.rot || 0) * Math.PI / 180;
    g.userData.itemId = it.id;
    return g;
  }

  var SOFT = { sofa: 1, theaterrow: 1, recliner: 1, sectional: 1, armchair: 1, barrelchair: 1, ottoman: 1 };
  var WOODY = { coffeetable: 1, diningtable: 1, desk: 1, diningchair: 1, nightstand: 1, dresser: 1, media: 1, avrack: 1, bookshelf: 1, sidetable: 1 };
  /* ---------- furniture as simple shapes. Local frame: x across the width, z from back (-d/2) to front (+d/2) ---------- */
  function piece(it) {
    var d = C.byType[it.type]; if (!d) return null;
    var z = RC.planner.size(it), w = z.w, dp = z.d, h = it.h || d.h || 30, col = it.color || d.color;
    if (d.model && modelFor(d.model)) return placeModel(d.model, it, w, dp, h);
    var art = d.art, kind = SOFT[art] ? 'fabric' : WOODY[art] ? 'wood' : art === 'rug' || art === 'roundrug' ? 'rug' : null;
    var g = new T3.Group(), base = mat(col, { tex: kind }), dark = mat(U.shade(col, -0.25), { tex: kind }), light = mat(U.mix(col, '#FFFFFF', 0.18), { tex: kind });
    var wood = mat('#8B6A4E', { tex: 'wood' }), ub = SOFT[art] ? rbox : box;
    var legH = 0, i;
    function legs(lh, inset, m, r) {
      r = r || 0.9;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) { g.add(cyl(r, r, lh, m, p[0] * (w / 2 - inset), lh / 2, p[1] * (dp / 2 - inset), 10)); });
    }
    switch (art) {
      case 'rug': g.add(box(w, 0.4, dp, base, 0, 0.2, 0)); g.children[0].castShadow = false;
        if (d.photo) { var rp = picture(RC.catalogs.photoSrc(d), w, dp, 0, 0.42, 0, true); rp.rotation.x = -Math.PI / 2; g.add(rp); }
        break;
      case 'roundrug': var rr = cyl(w / 2, w / 2, 0.4, base, 0, 0.2, 0, 48); rr.scale.z = dp / w; rr.castShadow = false; g.add(rr);
        if (d.photo) { var rc = picture(RC.catalogs.photoSrc(d), w, dp, 0, 0.42, 0, true, true); rc.rotation.x = -Math.PI / 2; g.add(rc); }
        break;
      case 'sofa': case 'theaterrow': case 'recliner':
        var arm = art === 'sofa' ? Math.min(9, w * 0.11) : Math.min(7, w * 0.12), seatH = h * 0.5, back = dp * 0.28;
        g.add(ub(w, seatH - 3, dp, dark, 0, (seatH - 3) / 2 + 3, 0, 1.2));
        var nc = art === 'sofa' && w - arm * 2 > 50 ? (w - arm * 2 > 90 ? 3 : 2) : 1, cw = (w - arm * 2 - 1) / nc;
        for (i = 0; i < nc; i++) g.add(ub(cw - 0.6, 5, dp - back - 1, light, -w / 2 + arm + 0.5 + cw * (i + 0.5), seatH + 0.5, back / 2 + 0.5, 2));
        g.add(ub(w, h - 3, back, base, 0, (h - 3) / 2 + 3, -dp / 2 + back / 2, 2.2));
        g.add(ub(arm, h * 0.72 - 3, dp, base, -w / 2 + arm / 2, (h * 0.72 - 3) / 2 + 3, 0, 2.4));
        g.add(ub(arm, h * 0.72 - 3, dp, base, w / 2 - arm / 2, (h * 0.72 - 3) / 2 + 3, 0, 2.4));
        if (art === 'theaterrow') for (i = 1; i < 3; i++) g.add(ub(4, h * 0.72 - 3, dp, base, -w / 2 + w * i / 3, (h * 0.72 - 3) / 2 + 3, 0, 1.5));
        legs(3, 3, wood, 0.8);
        break;
      case 'sectional':
        var sd = Math.min(36, dp), sb = 10, sh = h * 0.5;
        g.add(ub(w, sh - 3, sd, dark, 0, (sh - 3) / 2 + 3, -dp / 2 + sd / 2, 1.2));
        g.add(ub(sd, sh - 3, dp - sd, dark, -w / 2 + sd / 2, (sh - 3) / 2 + 3, sd / 2, 1.2));
        g.add(ub(w, h - 3, sb, base, 0, (h - 3) / 2 + 3, -dp / 2 + sb / 2, 2.2));
        g.add(ub(sb, h - 3, dp, base, -w / 2 + sb / 2, (h - 3) / 2 + 3, 0, 2.2));
        g.add(ub(8, h * 0.72 - 3, sd, base, w / 2 - 4, (h * 0.72 - 3) / 2 + 3, -dp / 2 + sd / 2, 2.4));
        g.add(ub(w - sb - 9, 5, sd - sb - 1, light, (sb - 8) / 2, sh + 0.5, -dp / 2 + sb + (sd - sb) / 2, 2));
        g.add(ub(sd - sb - 1, 5, dp - sd, light, -w / 2 + sb + (sd - sb) / 2, sh + 0.5, sd / 2, 2));
        break;
      case 'armchair': case 'barrelchair':
        var ah = h * 0.5, ab = dp * 0.28, aa = w * 0.18;
        g.add(ub(w, ah - 4, dp, dark, 0, (ah - 4) / 2 + 4, 0, 1.2));
        g.add(ub(w - aa * 2, 4, dp - ab, light, 0, ah + 1, ab / 2, 1.8));
        g.add(ub(w, h - 4, ab, base, 0, (h - 4) / 2 + 4, -dp / 2 + ab / 2, 2.2));
        g.add(ub(aa, h * 0.7 - 4, dp, base, -w / 2 + aa / 2, (h * 0.7 - 4) / 2 + 4, 0, 2.2));
        g.add(ub(aa, h * 0.7 - 4, dp, base, w / 2 - aa / 2, (h * 0.7 - 4) / 2 + 4, 0, 2.2));
        legs(4, 3, wood, 0.8);
        break;
      case 'diningchair':
        legs(17, 1.5, base, 0.7);
        g.add(rbox(w, 2, dp, base, 0, 18, 0, 0.7));
        g.add(rbox(w, h - 19, 1.5, base, 0, 19 + (h - 19) / 2, -dp / 2 + 0.75, 0.6));
        break;
      case 'ottoman': g.add(cyl(w / 2, w / 2 * 0.95, h, base, 0, h / 2, 0, 32)); g.children[0].scale.z = dp / w; break;
      case 'coffeetable': case 'diningtable': case 'desk':
        legH = h - 1.5;
        g.add(rbox(w, 1.5, dp, base, 0, h - 0.75, 0, 0.6));
        legs(legH, 3, dark, 1);
        if (art === 'desk') g.add(rbox(w - 6, 5, dp - 4, base, 0, h - 4, 0, 0.5));
        break;
      case 'sidetable':
        g.add(cyl(w / 2, w / 2, 1.2, base, 0, h - 0.6, 0, 32));
        g.add(cyl(1.4, 1.4, h - 1.2, dark, 0, (h - 1.2) / 2, 0, 12));
        g.add(cyl(w / 3, w / 3, 0.8, dark, 0, 0.4, 0, 24));
        break;
      case 'bed':
        var fh = 12, mh = 10, hb = Math.max(h, 40);
        g.add(rbox(w, fh, dp, mat('#7A5A40', { tex: 'wood' }), 0, fh / 2, 0, 0.8));
        g.add(rbox(w - 3, mh, dp - 8, mat('#F4EFE6', { tex: 'fabric' }), 0, fh + mh / 2, 3, 2.5));
        g.add(rbox(w - 1, 2.5, dp * 0.62, mat(col, { tex: 'fabric' }), 0, fh + mh + 1.25, dp / 2 - dp * 0.31 - 0.5, 1));
        g.add(rbox(w, hb, 4, mat(U.shade(col, -0.1), { tex: 'fabric' }), 0, hb / 2, -dp / 2 + 2, 1.8));
        var pw = (w - 12) / 2;
        g.add(rbox(pw, 5, 13, mat('#FFFFFF', { tex: 'fabric' }), -pw / 2 - 2, fh + mh + 2.5, -dp / 2 + 13, 2.2));
        g.add(rbox(pw, 5, 13, mat('#FFFFFF', { tex: 'fabric' }), pw / 2 + 2, fh + mh + 2.5, -dp / 2 + 13, 2.2));
        break;
      case 'nightstand': case 'dresser': case 'media': case 'avrack':
        g.add(rbox(w, h - 3, dp, base, 0, (h - 3) / 2 + 3, 0, 0.6));
        legs(3, 2, dark, 0.8);
        var rows = art === 'dresser' ? 3 : art === 'nightstand' ? 2 : 1;
        for (i = 1; i < rows; i++) g.add(box(w - 2, 0.4, 0.3, dark, 0, 3 + (h - 3) * i / rows, dp / 2 + 0.1));
        if (art === 'media' || art === 'dresser') g.add(box(0.4, h - 5, 0.3, dark, 0, (h - 3) / 2 + 3, dp / 2 + 0.1));
        if (art === 'nightstand') { g.add(cyl(2.5, 3.5, 10, mat('#D8C3A5'), 0, h + 5, 0, 16)); g.add(cyl(4, 5.5, 7, mat('#F3EDE2', { emissive: '#FFE7C2' }), 0, h + 13, 0, 20)); g.userData.lampY = h + 13; }
        break;
      case 'bookshelf':
        g.add(box(w, h, 1, base, 0, h / 2, -dp / 2 + 0.5));
        g.add(box(1, h, dp, base, -w / 2 + 0.5, h / 2, 0));
        g.add(box(1, h, dp, base, w / 2 - 0.5, h / 2, 0));
        for (i = 0; i <= 5; i++) g.add(box(w, 1, dp, base, 0, 0.5 + (h - 1) * i / 5, 0));
        for (i = 0; i < 5; i++) g.add(box(w * 0.5, 9, dp * 0.6, mat(['#7E6A8F', '#B78A5F', '#5D7A6A', '#C9B79C', '#8D5A4A'][i]), (i % 2 ? 1 : -1) * w * 0.15, 1 + (h - 1) * i / 5 + 5.5, 0));
        break;
      case 'floorlamp':
        g.add(cyl(w * 0.35, w * 0.4, 1, dark, 0, 0.5, 0, 24));
        g.add(cyl(0.6, 0.6, h - 10, dark, 0, (h - 10) / 2, 0, 8));
        g.add(cyl(w * 0.3, w * 0.45, 12, mat(col, { emissive: '#FFE7C2', tex: 'fabric' }), 0, h - 6, 0, 32));
        g.userData.lampY = h - 6;
        break;
      case 'tablelamp':
        g.add(cyl(w * 0.22, w * 0.3, h * 0.5, mat(col), 0, h * 0.25, 0, 16));
        g.add(cyl(w * 0.35, w * 0.5, h * 0.4, mat('#F3EDE2', { emissive: '#FFE7C2' }), 0, h * 0.72, 0, 20));
        g.userData.lampY = h * 0.72;
        break;
      case 'plant': case 'succulent':
        var pot = Math.min(16, h * 0.28);
        g.add(cyl(w * 0.28, w * 0.22, pot, mat('#C4A58A'), 0, pot / 2, 0, 20));
        if (art === 'succulent') {
          for (i = 0; i < 7; i++) { var lf = box(1.6, h - pot, 3, mat(U.shade(col, (i % 3 - 1) * 0.1)), Math.cos(i * 0.9) * w * 0.12, pot + (h - pot) / 2, Math.sin(i * 0.9) * w * 0.12); lf.rotation.y = i * 0.9; lf.rotation.z = (i % 2 ? 1 : -1) * 0.12; g.add(lf); }
        } else {
          g.add(cyl(0.8, 1, h * 0.5, wood, 0, pot + h * 0.25, 0, 8));
          var fol = new T3.Mesh(new T3.IcosahedronGeometry(1, LITE ? 2 : 3), mat(col, { rough: 0.8 }));
          fol.scale.set(w / 2, (h - pot) * 0.35, dp / 2); fol.position.y = h - (h - pot) * 0.35; fol.castShadow = true; g.add(fol);
        }
        break;
      case 'mirror':
        g.add(box(w, h, 1.5, mat(col, { rough: 0.4, metal: 0.6 }), 0, h / 2, 0));
        g.add(box(w - 3, h - 3, 0.3, mat('#DCE6EA', { rough: 0.05, metal: 0.9 }), 0, h / 2, 0.9));
        g.rotation.x = -0.08;
        break;
      case 'speaker': case 'subwoofer':
        g.add(box(w, h, dp, base, 0, h / 2, 0));
        var cone = cyl(w * 0.3, w * 0.3, 0.4, dark, 0, h * (art === 'speaker' ? 0.7 : 0.5), dp / 2 + 0.2, 20); cone.rotation.x = Math.PI / 2; g.add(cone);
        break;
      case 'projector':
        var ceil = state().room.height;
        g.add(box(w, h, dp, base, 0, ceil - 10 - h / 2, 0));
        g.add(cyl(0.8, 0.8, 10, dark, 0, ceil - 5, 0, 8));
        break;
      default:
        g.add(box(w, h, dp, base, 0, h / 2, 0));
    }
    if (art !== 'rug' && art !== 'roundrug' && art !== 'projector' && art !== 'mirror') g.add(contactShadow(w, dp, d.layer === 0 ? 0.5 : 1));
    g.position.set(it.x, 0, it.y);
    g.rotation.y = -(it.rot || 0) * Math.PI / 180;
    g.userData.itemId = it.id;
    return g;
  }

  /* ---------- pictures: moodboard images in frames, product photos on rugs ---------- */
  var picCache = {}, texLoader = null;
  function picTexture(src, aspect, cb) {
    var key = src + '|' + aspect.toFixed(2);
    if (picCache[key]) { if (picCache[key].image) cb(picCache[key]); else picCache[key].wait.push(cb); return; }
    var entry = picCache[key] = { wait: [cb] };
    if (!texLoader) texLoader = new T3.TextureLoader();
    texLoader.load(src, function (t) {
      t.colorSpace = T3.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      /* fill the frame without stretching: crop the long side, like object-fit: cover */
      var iw = t.image.width || 1, ih = t.image.height || 1, ia = iw / ih;
      if (ia > aspect) { t.repeat.set(aspect / ia, 1); t.offset.set((1 - aspect / ia) / 2, 0); }
      else { t.repeat.set(1, ia / aspect); t.offset.set(0, (1 - ia / aspect) / 2); }
      entry.image = t.image; entry.tex = t;
      entry.wait.forEach(function (f) { f(entry); }); entry.wait = [];
    }, undefined, function () { entry.failed = true; });
  }
  function picture(src, w, h, x, y, z, flat, round) {
    var m = new T3.MeshStandardMaterial({ color: '#D9CFC0', roughness: flat ? 1 : 0.55 });
    var o = new T3.Mesh(round ? new T3.CircleGeometry(0.5, 48) : new T3.PlaneGeometry(1, 1), m);
    o.scale.set(Math.max(w, 0.5), Math.max(h, 0.5), 1); o.position.set(x, y, z); o.receiveShadow = true;
    picTexture(src, w / Math.max(h, 0.5), function (e) { m.map = e.tex; m.color.set('#FFFFFF'); m.needsUpdate = true; request(); });
    return o;
  }
  /* which picture goes in which frame: a piece's own photo first, then the room's moodboard images in order */
  function artPool() {
    return (state().mood || []).filter(function (m) { return m.kind === 'image' && m.tag !== '3D view' && m.src; })
      .map(function (m) { return RC.assets.resolveSrc(m.src); }).filter(Boolean);
  }
  function artFor(pieceId, sub, def) {
    if (def && def.photo && !sub) { var own = RC.catalogs.photoSrc(def); if (own) return own; }
    var pool = artPool(); if (!pool.length) return '';
    var n = 0, s = state();
    for (var i = 0; i < (s.walls || []).length; i++) {
      var w = s.walls[i], d = C.byType[w.type]; if (!d) continue;
      if (w.id === pieceId) return pool[(n + sub) % pool.length];
      if (d.art === 'frame' || d.art === 'canvas') n += 1; else if (d.art === 'gallery') n += 6;
    }
    return pool[sub % pool.length];
  }

  var skyM = null, tvM = null;
  function skyMat() {
    if (skyM) return skyM;
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
    var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#8DB8E2'); gr.addColorStop(0.55, '#D6E7F3'); gr.addColorStop(0.72, '#EEF3EE'); gr.addColorStop(0.8, '#A9BF98'); gr.addColorStop(1, '#7E9A72');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace;
    return (skyM = new T3.MeshBasicMaterial({ map: t }));
  }
  function glassBlack() {
    /* a TV screen that is off: dark glass that picks up the room's light */
    if (tvM) return tvM;
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 128);
    gr.addColorStop(0, '#262B36'); gr.addColorStop(0.42, '#12151C'); gr.addColorStop(0.5, '#1F232D'); gr.addColorStop(0.58, '#0E1016'); gr.addColorStop(1, '#08090C');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    var t = new T3.CanvasTexture(cv); t.colorSpace = T3.SRGBColorSpace;
    return (tvM = new T3.MeshStandardMaterial({ color: '#FFFFFF', map: t, emissive: '#FFFFFF', emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.4 }));
  }

  /* ---------- walls: solid strips around door and window openings ---------- */
  var WALL_POSE = {
    N: function (R) { return { x: 0, z: -WALL_T, ry: 0 }; },
    S: function (R) { return { x: R.width, z: R.length + WALL_T, ry: Math.PI }; },
    E: function (R) { return { x: R.width + WALL_T, z: 0, ry: -Math.PI / 2 }; },
    W: function (R) { return { x: -WALL_T, z: R.length, ry: Math.PI / 2 }; }
  };
  function buildWall(s, id) {
    var R = s.room, L = RC.walls.len(s, id), H = R.height, pose = WALL_POSE[id](R);
    var g = new T3.Group(); g.position.set(pose.x, 0, pose.z); g.rotation.y = pose.ry;
    var paint = mat(s.colors.wall, { tex: 'paint' }), cap = mat(U.shade(s.colors.wall, -0.2));
    var pieces = (s.walls || []).filter(function (w) { return w.wall === id; });
    var holes = pieces.filter(function (w) { return w.type === 'window' || w.type === 'doorway'; }).map(function (w) {
      var z = RC.walls.size(w);
      return { u1: U.clamp(w.x - z.w / 2, 0, L), u2: U.clamp(w.x + z.w / 2, 0, L), v1: U.clamp(w.y - z.h / 2, 0, H), v2: U.clamp(w.y + z.h / 2, 0, H), it: w };
    }).filter(function (o) { return o.u2 - o.u1 > 0.5 && o.v2 - o.v1 > 0.5; });
    var cuts = [0, L]; holes.forEach(function (o) { cuts.push(o.u1, o.u2); });
    cuts = cuts.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var pad = WALL_T; /* walls run past the corners so they meet cleanly */
    for (var i = 0; i < cuts.length - 1; i++) {
      var a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
      if (b - a < 0.01) continue;
      var spans = [[0, H]];
      holes.forEach(function (o) {
        if (mid <= o.u1 || mid >= o.u2) return;
        var next = [];
        spans.forEach(function (sp) {
          if (o.v2 <= sp[0] || o.v1 >= sp[1]) { next.push(sp); return; }
          if (o.v1 > sp[0]) next.push([sp[0], o.v1]);
          if (o.v2 < sp[1]) next.push([o.v2, sp[1]]);
        });
        spans = next;
      });
      var a2 = i === 0 ? a - pad : a, b2 = i === cuts.length - 2 ? b + pad : b;
      spans.forEach(function (sp) { if (sp[1] - sp[0] > 0.01) g.add(box(b2 - a2, sp[1] - sp[0], WALL_T, paint, (a2 + b2) / 2, (sp[0] + sp[1]) / 2, WALL_T / 2)); });
    }
    /* a dark cap along the top shows the wall's thickness in the dollhouse view */
    g.add(box(L + pad * 2, 0.6, WALL_T, cap, L / 2, H + 0.3, WALL_T / 2));
    /* baseboard on the room side */
    var bb = mat('#FFFFFF', { rough: 0.6 });
    var base = [[0, L]];
    holes.filter(function (o) { return o.v1 < 4; }).forEach(function (o) {
      var next = []; base.forEach(function (sp) { if (o.u2 <= sp[0] || o.u1 >= sp[1]) next.push(sp); else { if (o.u1 > sp[0]) next.push([sp[0], o.u1]); if (o.u2 < sp[1]) next.push([o.u2, sp[1]]); } }); base = next;
    });
    base.forEach(function (sp) { if (sp[1] - sp[0] > 0.5) { var m = box(sp[1] - sp[0], 4, 0.6, bb, (sp[0] + sp[1]) / 2, 2, WALL_T + 0.3); m.castShadow = false; g.add(m); } });
    /* openings: glass and trim for windows, trim for doorways */
    function tag(from, id) { for (var k = from; k < g.children.length; k++) g.children[k].userData.wallId = id; }
    holes.forEach(function (o) {
      var n0 = g.children.length;
      var w = o.u2 - o.u1, h = o.v2 - o.v1, cx = (o.u1 + o.u2) / 2, cy = (o.v1 + o.v2) / 2, trim = mat(o.it.color || C.byType[o.it.type].color, { rough: 0.6 });
      if (o.it.type === 'window') {
        var glass = box(w, h, 0.4, mat('#DCEBF3', { rough: 0.04, metal: 0, opacity: 0.18 }), cx, cy, WALL_T / 2); glass.castShadow = false; g.add(glass);
        /* the view outside: only visible from inside the room, so the dollhouse view still looks in through the glass */
        var sky = new T3.Mesh(new T3.PlaneGeometry(w + 2, h + 2), skyMat()); sky.position.set(cx, cy, -3); sky.raycast = function () {}; g.add(sky);
        g.add(box(w, 1.2, 0.8, trim, cx, cy, WALL_T / 2));
        g.add(box(1.2, h, 0.8, trim, cx, cy, WALL_T / 2));
        g.add(box(w + 4, 1.5, 3, trim, cx, o.v1 - 0.75, WALL_T + 1));
      }
      g.add(box(w + 5, 2.5, 0.8, trim, cx, o.v2 + 1.25, WALL_T + 0.4));
      g.add(box(2.5, h, 0.8, trim, o.u1 - 1.25, cy, WALL_T + 0.4));
      g.add(box(2.5, h, 0.8, trim, o.u2 + 1.25, cy, WALL_T + 0.4));
      tag(n0, o.it.id);
    });
    /* art, TVs, shelves and lights hung on the room side */
    pieces.forEach(function (w) {
      if (w.type === 'window' || w.type === 'doorway') return;
      var d = C.byType[w.type]; if (!d) return;
      var n0 = g.children.length;
      var z = RC.walls.size(w), dep = Math.max(0.6, d.d || 1.5), col = w.color || d.color, art = d.art, m, k;
      var face = WALL_T + dep / 2;
      if (art === 'tv' || art === 'screen') {
        g.add(rbox(z.w, z.h, dep, mat(art === 'screen' ? '#2A2A30' : '#1A1A1D', { rough: 0.35, metal: 0.4 }), w.x, w.y, face, 0.4));
        var scr = new T3.Mesh(new T3.PlaneGeometry(z.w - 1.2, z.h - 1.2), art === 'screen' ? mat('#F2F2F0', { rough: 0.6 }) : glassBlack());
        scr.position.set(w.x, w.y, WALL_T + dep + 0.05); scr.receiveShadow = true; g.add(scr);
      } else if (art === 'roundmirror') {
        m = cyl(z.w / 2, z.w / 2, dep, mat(col, { rough: 0.35, metal: 0.7 }), w.x, w.y, face, 40); m.rotation.x = Math.PI / 2; g.add(m);
        m = cyl(z.w / 2 - 1.5, z.w / 2 - 1.5, 0.3, mat('#DCE6EA', { rough: 0.05, metal: 0.9 }), w.x, w.y, WALL_T + dep + 0.1, 40); m.rotation.x = Math.PI / 2; g.add(m);
      } else if (art === 'frame' || art === 'canvas') {
        g.add(rbox(z.w, z.h, dep, mat(col, { tex: art === 'frame' ? 'wood' : 'fabric' }), w.x, w.y, face, 0.35));
        if (art === 'frame') g.add(box(z.w - 3, z.h - 3, 0.2, mat('#FAF8F4'), w.x, w.y, WALL_T + dep + 0.1));
        var pw2 = z.w - (art === 'frame' ? 7 : 0.4), ph2 = z.h - (art === 'frame' ? 7 : 0.4), src = artFor(w.id, 0, d);
        if (src) g.add(picture(src, pw2, ph2, w.x, w.y, WALL_T + dep + 0.22));
        else g.add(box(pw2, ph2, 0.2, mat(art === 'frame' ? '#B9A58A' : U.mix(col, '#FFFFFF', 0.2)), w.x, w.y, WALL_T + dep + 0.2));
      } else if (art === 'gallery') {
        for (k = 0; k < 6; k++) {
          var gw = (z.w - 4) / 3, gh = (z.h - 2) / 2, gx = w.x - z.w / 2 + gw / 2 + (k % 3) * (gw + 2), gy = w.y + (k < 3 ? 1 : -1) * (gh / 2 + 1);
          g.add(box(gw, gh, dep, mat(col), gx, gy, face));
          var gs = artFor(w.id, k, d);
          if (gs) g.add(picture(gs, gw - 3, gh - 3, gx, gy, WALL_T + dep + 0.12));
          else g.add(box(gw - 3, gh - 3, 0.2, mat(['#B9A58A', '#9DAA92', '#C9A48E'][k % 3]), gx, gy, WALL_T + dep + 0.1));
        }
      } else if (art === 'sconce') {
        g.add(box(2, 5, 2, mat('#8A7B62', { metal: 0.5, rough: 0.4 }), w.x, w.y - 2, WALL_T + 1));
        m = cyl(z.w * 0.35, z.w * 0.5, z.h * 0.6, mat(col, { emissive: '#FFE7C2' }), w.x, w.y + 1, WALL_T + dep / 2 + 1, 20); g.add(m);
        m.userData.lamp = { u: w.x, v: w.y + 1, out: WALL_T + dep / 2 + 6 };
      } else {
        g.add(box(z.w, z.h, dep, mat(col), w.x, w.y, face));
      }
      tag(n0, w.id);
    });
    /* walls and what hangs on them do not throw the overhead light's shadow across the floor:
       in a real room that light comes from the ceiling and windows, and the hard wall shadow looked like a stain */
    g.children.forEach(function (c) { c.castShadow = false; });
    g.userData.wall = id;
    return g;
  }

  /* ---------- floor texture: the plan's own floor pattern, drawn to a canvas ---------- */
  function floorTexture(s, cb) {
    var R = s.room, key = s.colors.floor + '|' + s.colors.floorTone + '|' + R.width + 'x' + R.length;
    if (key === floorKey && floorTex) return cb(floorTex);
    var k = Math.min(4, 2048 / Math.max(R.width, R.length)), cw = Math.round(R.width * k), ch = Math.round(R.length * k);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + cw + '" height="' + ch + '" viewBox="0 0 ' + R.width + ' ' + R.length + '"><defs>' +
      C.floorPattern('f3d', s.colors.floor, s.colors.floorTone) + '</defs><rect width="' + R.width + '" height="' + R.length + '" fill="url(#f3d)"/></svg>';
    var img = new Image();
    img.onload = function () {
      var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      cv.getContext('2d').drawImage(img, 0, 0, cw, ch);
      if (floorTex) floorTex.dispose();
      floorTex = new T3.CanvasTexture(cv);
      floorTex.colorSpace = T3.SRGBColorSpace;
      floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      floorKey = key;
      cb(floorTex);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function disposeTree(o) {
    o.traverse(function (n) { if (n.geometry && !n.geometry.userData.keep) n.geometry.dispose(); });
  }

  /* ---------- day and evening ---------- */
  function addLampLights() {
    var spots = [];
    Object.keys(itemGroups).forEach(function (id) {
      var g = itemGroups[id]; if (g.userData.lampY == null) return;
      spots.push(new T3.Vector3(g.position.x, g.userData.lampY, g.position.z));
    });
    Object.keys(wallGroups).forEach(function (k) {
      var wg = wallGroups[k]; wg.updateMatrixWorld(true);
      wg.children.forEach(function (c) { var L = c.userData.lamp; if (L) spots.push(wg.localToWorld(new T3.Vector3(L.u, L.v, L.out))); });
    });
    spots.slice(0, LITE ? 3 : 6).forEach(function (p) {
      var l = new T3.PointLight('#FFC27A', 1.35, 260, 0);
      l.position.copy(p); l.userData.night = true;
      roomGroup.add(l);
    });
    /* a soft overall glow so a room with no lamps is still readable at night */
    var fill = new T3.PointLight('#FFD9A8', spots.length ? 0.25 : 0.6, 0, 0);
    var R = state().room; fill.position.set(R.width / 2, R.height - 6, R.length / 2); fill.userData.night = true;
    roomGroup.add(fill);
  }
  var skyNight = null, skyDay = null;
  function nightSky() {
    if (skyNight) return skyNight;
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
    var g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#0E1530'); gr.addColorStop(0.6, '#2A3456'); gr.addColorStop(0.78, '#3A3F55'); gr.addColorStop(0.82, '#1A2218'); gr.addColorStop(1, '#10160F');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    for (var i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + (i % 5) * 0.12) + ')'; g.fillRect((i * 37) % 64, (i * 53) % 140, 1, 1); }
    skyNight = new T3.CanvasTexture(cv); skyNight.colorSpace = T3.SRGBColorSpace;
    return skyNight;
  }
  function applyLight() {
    if (!scene || !scene.userData.sun) return;
    var night = lightMode === 'evening', sun = scene.userData.sun, hemi = scene.userData.hemi;
    sun.intensity = night ? 0.12 : 2.0;
    sun.color.set(night ? '#8FA3D9' : '#FFF3E2');
    if (hemi) hemi.intensity = night ? 0.1 : 0.5;
    scene.environmentIntensity = night ? 0.1 : 0.5;
    scene.background.set(night ? '#25232F' : '#ECEAF3');
    renderer.toneMappingExposure = night ? 1.05 : 0.92;
    var sky = skyMat(); if (!skyDay) skyDay = sky.map;
    sky.map = night ? nightSky() : skyDay; sky.needsUpdate = true;
    Object.keys(matCache).forEach(function (k) { var m = matCache[k]; if (m.userData.glow) m.emissiveIntensity = night ? 2.2 : 0.6; });
    if (roomGroup) roomGroup.children.forEach(function (o) {
      if (o.userData.night) o.visible = night;
      if (o.userData.day) o.visible = !night;
    });
    U.$$('[data-v3light]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v3light') === lightMode)); });
    request();
  }
  V.light = function (mode) {
    lightMode = mode === 'evening' ? 'evening' : 'day';
    try { localStorage.setItem('roomcraft.v3light', lightMode); } catch (e) { /* private mode */ }
    applyLight();
  };

  /* ---------- scene ---------- */
  function build() {
    var s = state(), R = s.room, THREE = T3;
    if (roomGroup) { scene.remove(roomGroup); disposeTree(roomGroup); }
    roomGroup = new THREE.Group();
    scene.add(roomGroup);
    if (!scene.userData.lit) {
      scene.add(new THREE.HemisphereLight('#FFFFFF', '#B8A992', 0.5));
      var sun = new THREE.DirectionalLight('#FFF3E2', 2.0);
      sun.castShadow = true;
      sun.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 1.2;
      sun.shadow.radius = 1;
      sun.shadow.blurSamples = LITE ? 8 : 16;
      scene.add(sun); scene.add(sun.target);
      scene.userData.sun = sun; scene.userData.lit = true;
      scene.traverse(function (o) { if (o.isHemisphereLight) scene.userData.hemi = o; });
    }
    var sun2 = scene.userData.sun, span = Math.max(R.width, R.length);
    sun2.position.set(R.width * 0.25, R.height * 3.2, R.length * 0.15 - span * 0.4);
    sun2.target.position.set(R.width / 2, 0, R.length / 2);
    var sc = sun2.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 6; sc.updateProjectionMatrix();

    var floorMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(U.normHex(s.colors.floorTone)), roughness: 0.72 });
    floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(R.width, R.length), floorMat);
    floorMesh.rotation.x = -Math.PI / 2; floorMesh.position.set(R.width / 2, 0, R.length / 2); floorMesh.receiveShadow = true;
    roomGroup.add(floorMesh);
    floorTexture(s, function (tex) { if (floorMesh && floorMesh.material === floorMat) { floorMat.map = tex; floorMat.color.set('#FFFFFF'); floorMat.needsUpdate = true; request(); } });
    /* ground plate under the room so the dollhouse sits on something */
    var plate = new THREE.Mesh(new THREE.BoxGeometry(R.width + WALL_T * 2 + 2, 2, R.length + WALL_T * 2 + 2), mat('#D9D4E2'));
    plate.position.set(R.width / 2, -1.6, R.length / 2); /* kept clear of the floor so the two never flicker through each other */ plate.receiveShadow = true;
    roomGroup.add(plate);
    ceilMesh = new THREE.Mesh(new THREE.PlaneGeometry(R.width, R.length), new THREE.MeshStandardMaterial({ color: '#FBFAF7', roughness: 1, side: THREE.DoubleSide, emissive: '#F4EFE8', emissiveIntensity: 0.32 }));
    ceilMesh.rotation.x = Math.PI / 2; ceilMesh.position.set(R.width / 2, R.height, R.length / 2);
    roomGroup.add(ceilMesh);
    wallGroups = {};
    RC.walls.list.forEach(function (w) { wallGroups[w.id] = buildWall(s, w.id); roomGroup.add(wallGroups[w.id]); });
    /* soft shading where the floor meets the walls, and where the walls meet the ceiling.
       Each band is a gradient, darkest against the wall. a: turn about the vertical axis for that wall. */
    [['N', R.width, R.width / 2, 0, 0, 1], ['S', R.width, R.width / 2, R.length, Math.PI, -1], ['W', R.length, 0, R.length / 2, Math.PI / 2, 1], ['E', R.length, R.width, R.length / 2, -Math.PI / 2, -1]].forEach(function (e) {
      var band = 16, a = e[4], k = e[5], ns = e[0] === 'N' || e[0] === 'S';
      var f = edgeShade(e[1], band, 0.34);
      f.rotation.order = 'YXZ'; f.rotation.y = a; f.rotation.x = -Math.PI / 2;
      f.position.set(e[2] + (ns ? 0 : k * band / 2), 0.12, e[3] + (ns ? k * band / 2 : 0));
      roomGroup.add(f);
      var c = edgeShade(e[1], band * 0.8, 0.18);
      c.rotation.order = 'YXZ'; c.rotation.y = a + Math.PI; c.rotation.x = Math.PI / 2;
      c.position.set(e[2] + (ns ? 0 : k * band * 0.4), R.height - 0.12, e[3] + (ns ? k * band * 0.4 : 0));
      c.userData.ceil = true; roomGroup.add(c);
    });
    /* daylight falling in through each window */
    (s.walls || []).filter(function (w) { return w.type === 'window'; }).slice(0, LITE ? 2 : 4).forEach(function (w) {
      var pose = WALL_POSE[w.wall](R), ry = pose.ry, along = w.x, cs = Math.cos(ry), sn = Math.sin(ry);
      var wx = pose.x + along * cs, wz = pose.z - along * sn, inx = sn, inz = cs; /* inward normal of that wall */
      var sp = new THREE.SpotLight('#FFF1DC', 0.7, Math.max(R.width, R.length) * 1.6, 0.75, 1, 0);
      sp.position.set(wx - inx * 30, w.y + 18, wz - inz * 30);
      sp.target.position.set(wx + inx * 70, 0, wz + inz * 70);
      sp.userData.day = true;
      roomGroup.add(sp); roomGroup.add(sp.target);
    });
    itemGroups = {};
    s.items.forEach(function (it) { var p = piece(it); if (p) { itemGroups[it.id] = p; roomGroup.add(p); } });
    addLampLights();
    applyLight();
    highlight();
    orbit.target.set(R.width / 2, Math.min(R.height * 0.35, 40), R.length / 2);
    request();
  }

  /* ---------- camera and controls ---------- */
  var PRESETS = {
    dollhouse: function (R) { var span = Math.max(R.width, R.length); return { theta: -0.55, phi: 0.85, radius: span * 1.05 + R.height * 0.8 }; },
    room: function (R) { return { theta: -0.75, phi: 1.42, radius: Math.hypot(R.width, R.length) * 0.42 }; }
  };
  V.view = function (name) {
    if (!PRESETS[name] || !renderer) return;
    preset = name;
    var R = state().room, p = PRESETS[name](R);
    orbit.theta = p.theta; orbit.phi = p.phi; orbit.radius = p.radius;
    orbit.target.set(R.width / 2, name === 'room' ? 56 : Math.min(R.height * 0.35, 40), R.length / 2);
    U.$$('[data-v3view]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v3view') === name)); });
    request();
  };

  function placeCamera() {
    var R = state().room, t = orbit.target, sp = Math.sin(orbit.phi);
    camera.position.set(t.x + orbit.radius * sp * Math.sin(orbit.theta), t.y + orbit.radius * Math.cos(orbit.phi), t.z + orbit.radius * sp * Math.cos(orbit.theta));
    if (camera.position.y < 6) camera.position.y = 6;
    camera.lookAt(t);
    /* hide whatever stands between the camera and the room */
    var p = camera.position, m = 2;
    if (wallGroups.N) wallGroups.N.visible = !(p.z < -m);
    if (wallGroups.S) wallGroups.S.visible = !(p.z > R.length + m);
    if (wallGroups.W) wallGroups.W.visible = !(p.x < -m);
    if (wallGroups.E) wallGroups.E.visible = !(p.x > R.width + m);
    if (ceilMesh) ceilMesh.visible = p.y < R.height - 1 && p.x > 0 && p.x < R.width && p.z > 0 && p.z < R.length;
    if (roomGroup) roomGroup.children.forEach(function (o) { if (o.userData.ceil) o.visible = !!(ceilMesh && ceilMesh.visible); });
  }

  /* ---------- picking, selection and dragging pieces ---------- */
  function ndc(e) {
    var r = renderer.domElement.getBoundingClientRect();
    return new T3.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  }
  function shown(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
  function pick(e) {
    if (!ray) ray = new T3.Raycaster();
    placeCamera();
    ray.setFromCamera(ndc(e), camera);
    var hits = ray.intersectObjects(roomGroup.children, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (!shown(o)) continue;
      if (o.userData.wallId) return { kind: 'wall', id: o.userData.wallId, point: hits[i].point };
      for (var p = o; p && p !== roomGroup; p = p.parent) if (p.userData.itemId) return { kind: 'item', id: p.userData.itemId, point: hits[i].point };
      if (o === ceilMesh || o.material === undefined) continue;
      return null; /* a wall, the floor or the ceiling is in front */
    }
    return null;
  }
  function pickHandle(e) {
    if (!handles || !handles.children.length) return null;
    if (!ray) ray = new T3.Raycaster();
    placeCamera();
    ray.setFromCamera(ndc(e), camera);
    var hits = ray.intersectObjects(handles.children, true);
    return hits.length ? hits[0].object.userData : null;
  }
  function selected() {
    var w = RC.walls.selected && RC.walls.selected();
    if (w && RC.walls.find(w)) return { kind: 'wall', id: w };
    var p = RC.planner.selected();
    if (p && RC.planner.find(p)) return { kind: 'item', id: p };
    return null;
  }
  function select(sel) {
    if (sel && sel.kind === 'item') { if (RC.walls.selected()) RC.walls.select(null); RC.planner.select(sel.id); }
    else if (sel && sel.kind === 'wall') { if (RC.planner.selected()) RC.planner.select(null); RC.walls.select(sel.id); }
    else { if (RC.planner.selected()) RC.planner.select(null); if (RC.walls.selected()) RC.walls.select(null); }
    highlight();
  }
  function highlight() {
    if (!scene) return;
    if (selHelper) { scene.remove(selHelper); selHelper.geometry.dispose(); selHelper = null; }
    if (handles) { scene.remove(handles); disposeTree(handles); handles = null; }
    var sel = selected();
    if (!sel || !roomGroup) { request(); return; }
    var box3 = new T3.Box3();
    if (sel.kind === 'item') {
      var ig = itemGroups[sel.id]; if (!ig) return;
      ig.updateMatrixWorld(true);
      ig.children.forEach(function (c) { if (!c.userData.fx) box3.expandByObject(c); });
    }
    else {
      var found = false;
      Object.keys(wallGroups).forEach(function (k) { wallGroups[k].children.forEach(function (m) { if (m.userData.wallId === sel.id) { box3.expandByObject(m); found = true; } }); });
      if (!found) return;
    }
    box3.expandByScalar(1.2);
    selHelper = new T3.Box3Helper(box3, new T3.Color('#FF7A3D'));
    selHelper.material.depthTest = false; selHelper.material.transparent = true; selHelper.renderOrder = 10;
    scene.add(selHelper);
    addHandles(sel);
    request();
  }

  /* resize handles: corners of the footprint (furniture) or of the face (wall pieces), plus a height handle on furniture */
  var handleMat = null, heightMat = null, rimMat = null;
  function handleDot(m, pos, data) {
    var r = U.clamp(orbit.radius * 0.011, 1.6, 6);
    var o = new T3.Mesh(new T3.SphereGeometry(r, 16, 12), m);
    o.position.copy(pos); o.renderOrder = 11; o.userData = data;
    handles.add(o);
  }
  function addHandles(sel) {
    if (!handleMat) {
      handleMat = new T3.MeshBasicMaterial({ color: '#FFFFFF', depthTest: false, transparent: true });
      heightMat = new T3.MeshBasicMaterial({ color: '#6A11CB', depthTest: false, transparent: true });
      rimMat = new T3.MeshBasicMaterial({ color: '#FF7A3D', depthTest: false, transparent: true });
    }
    handles = new T3.Group(); handles.renderOrder = 11;
    if (sel.kind === 'item') {
      var it = RC.planner.find(sel.id), d = it && C.byType[it.type]; if (!it || !d) return;
      var z = RC.planner.size(it), h = it.h || d.h || 30, a = (it.rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      var top = d.layer === 0 ? 1 : h;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (k) {
        var lx = k[0] * z.w / 2, ly = k[1] * z.d / 2;
        handleDot(handleMat, new T3.Vector3(it.x + lx * c - ly * sn, top, it.y + lx * sn + ly * c), { handle: 'corner', sx: k[0], sy: k[1] });
      });
      if (d.layer !== 0) handleDot(heightMat, new T3.Vector3(it.x, h + U.clamp(orbit.radius * 0.03, 4, 14), it.y), { handle: 'height' });
    } else {
      var w = RC.walls.find(sel.id), g = w && wallGroups[w.wall]; if (!w || !g) return;
      var wz = RC.walls.size(w), dep = Math.max(0.6, C.byType[w.type].d || 1.5);
      g.updateMatrixWorld();
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (k) {
        var p = new T3.Vector3(w.x + k[0] * wz.w / 2, w.y + k[1] * wz.h / 2, WALL_T + dep + 1).applyMatrix4(g.matrixWorld);
        handleDot(handleMat, p, { handle: 'wcorner', sx: k[0], sy: k[1] });
      });
    }
    handles.children.forEach(function (o) { var ring = new T3.Mesh(new T3.SphereGeometry(o.geometry.parameters.radius * 1.35, 16, 12), rimMat); ring.renderOrder = 10; ring.userData = o.userData; o.add(ring); });
    scene.add(handles);
  }
  V.highlight = highlight;
  /* where a room point (inches) lands on screen, in client pixels */
  V.screenPoint = function (x, y, z) {
    if (!renderer) return null;
    placeCamera(); camera.updateMatrixWorld();
    var v = new T3.Vector3(x, y, z).project(camera), r = renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  };

  function floorPoint(e, y) {
    ray.setFromCamera(ndc(e), camera);
    var hit = new T3.Vector3();
    return ray.ray.intersectPlane(new T3.Plane(new T3.Vector3(0, 1, 0), -(y || 0)), hit) ? hit : null;
  }
  function wallPoint(e, wallId) {
    var g = wallGroups[wallId]; if (!g) return null;
    ray.setFromCamera(ndc(e), camera);
    g.updateMatrixWorld();
    var n = new T3.Vector3(0, 0, 1).applyQuaternion(g.quaternion), o = new T3.Vector3(0, 0, WALL_T).applyMatrix4(g.matrixWorld);
    var hit = new T3.Vector3();
    if (!ray.ray.intersectPlane(new T3.Plane().setFromNormalAndCoplanarPoint(n, o), hit)) return null;
    return g.worldToLocal(hit);
  }
  function rebuildWall(id) {
    var old = wallGroups[id]; if (!old) return;
    var vis = old.visible;
    roomGroup.remove(old); disposeTree(old);
    wallGroups[id] = buildWall(state(), id); wallGroups[id].visible = vis;
    roomGroup.add(wallGroups[id]);
  }
  function startMove(e, hit) {
    if (hit.kind === 'item') {
      var it = RC.planner.find(hit.id), y = Math.max(0, Math.min(hit.point.y, 30));
      var p = floorPoint(e, y); if (!it || !p) return null;
      return { kind: 'item', id: hit.id, y: y, dx: it.x - p.x, dz: it.y - p.z };
    }
    var w = RC.walls.find(hit.id), q = w && wallPoint(e, w.wall);
    if (!q) return null;
    return { kind: 'wall', id: hit.id, wall: w.wall, dx: w.x - q.x, dy: w.y - q.y };
  }
  function startResize(e, hd) {
    var sel = selected(); if (!sel) return null;
    if (sel.kind === 'item') {
      var it = RC.planner.find(sel.id), d = C.byType[it.type], z = RC.planner.size(it), h = it.h || d.h || 30;
      if (hd.handle === 'height') {
        var dir = new T3.Vector3(); camera.getWorldDirection(dir); dir.y = 0;
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        return { kind: 'height', id: it.id, x: it.x, y: it.y, w: z.w, d: z.d, plane: new T3.Plane().setFromNormalAndCoplanarPoint(dir.negate(), new T3.Vector3(it.x, 0, it.y)) };
      }
      return { kind: 'size', id: it.id, ox: it.x, oy: it.y, a: (it.rot || 0) * Math.PI / 180, sx: hd.sx, sy: hd.sy, fx: -hd.sx * z.w / 2, fy: -hd.sy * z.d / 2, top: d.layer === 0 ? 1 : h, h: it.h, ratio: z.w / z.d };
    }
    var w = RC.walls.find(sel.id), wz = RC.walls.size(w);
    return { kind: 'wsize', id: w.id, wall: w.wall, fu: w.x - hd.sx * wz.w / 2, fv: w.y - hd.sy * wz.h / 2, sx: hd.sx, sy: hd.sy, ratio: wz.w / wz.h, keep: RC.walls.keepsRatio(w) };
  }
  function doResize(e) {
    var m = moving, snap = state().ui.snap, step = snap ? 3 : 1, it, g;
    if (m.kind === 'height') {
      ray.setFromCamera(ndc(e), camera);
      var hp = new T3.Vector3(); if (!ray.ray.intersectPlane(m.plane, hp)) return;
      var cur = RC.planner.find(m.id);
      it = RC.planner.setBox(m.id, cur.x, cur.y, m.w, m.d, Math.round(hp.y / (snap ? 1 : 0.5)) * (snap ? 1 : 0.5));
    } else if (m.kind === 'size') {
      var p = floorPoint(e, m.top); if (!p) return;
      var c = Math.cos(m.a), sn = Math.sin(m.a), dx = p.x - m.ox, dy = p.z - m.oy;
      var lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
      var w = Math.round((lx - m.fx) * m.sx / step) * step, d = Math.round((ly - m.fy) * m.sy / step) * step;
      w = Math.max(6, w); d = Math.max(6, d);
      if (e.shiftKey) { if (w / d > m.ratio) d = Math.max(6, Math.round(w / m.ratio)); else w = Math.max(6, Math.round(d * m.ratio)); }
      var mx = m.fx + m.sx * w / 2, my = m.fy + m.sy * d / 2;
      it = RC.planner.setBox(m.id, m.ox + mx * c - my * sn, m.oy + mx * sn + my * c, w, d, m.h);
    } else {
      var q = wallPoint(e, m.wall); if (!q) return;
      var ww = Math.abs(q.x - m.fu), hh = Math.abs(q.y - m.fv);
      if (m.keep || e.shiftKey) { if (ww / hh > m.ratio) hh = ww / m.ratio; else ww = hh * m.ratio; }
      if (snap && !m.keep) { ww = Math.round(ww); hh = Math.round(hh); }
      if (RC.walls.setBox(m.id, Math.round((m.fu + m.sx * ww / 2) * 2) / 2, Math.round((m.fv + m.sy * hh / 2) * 2) / 2, ww, hh)) rebuildWall(m.wall);
      highlight(); return;
    }
    if (!it) return;
    g = itemGroups[m.id];
    if (g) { roomGroup.remove(g); disposeTree(g); }
    g = piece(it); itemGroups[m.id] = g; roomGroup.add(g);
    highlight();
  }
  function doMove(e) {
    var m = moving;
    if (m.resize) { doResize(e); return; }
    if (m.kind === 'item') {
      var p = floorPoint(e, m.y); if (!p) return;
      var it = RC.planner.place(m.id, p.x + m.dx, p.z + m.dz), g = itemGroups[m.id];
      if (it && g) g.position.set(it.x, 0, it.y);
    } else {
      var q = wallPoint(e, m.wall); if (!q) return;
      if (RC.walls.place(m.id, q.x + m.dx, q.y + m.dy)) rebuildWall(m.wall);
    }
    highlight();
  }
  function endMove() {
    var m = moving; moving = null;
    renderer.domElement.classList.remove('is-moving');
    if (m && m.started) { store.persist(); store.emit('items'); }
    if (m && m.started && m.resize) {
      if (m.kind === 'wsize') { var w = RC.walls.find(m.id), wz = w && RC.walls.size(w); if (w) U.toast(RC.walls.label(w) + ' resized to ' + U.ftin(wz.w) + ' x ' + U.ftin(wz.h)); }
      else { var it = RC.planner.find(m.id), z = it && RC.planner.size(it), d = it && C.byType[it.type]; if (it) U.toast(RC.planner.label(it) + ' is now ' + U.ftin(z.w) + ' x ' + U.ftin(z.d) + ', ' + U.ftin(it.h || d.h) + ' high'); }
    }
  }

  function bindControls(el) {
    var pts = {}, mode = null, last = null, pinch = 0, down = null;
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      var n = Object.keys(pts).length;
      last = { x: e.clientX, y: e.clientY };
      if (n > 1) { if (moving) endMove(); mode = 'pinch'; pinch = pinchDist(); return; }
      down = { x: e.clientX, y: e.clientY, hit: null };
      if (e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey) { mode = 'pan'; }
      else {
        var hd = pickHandle(e), rs = hd && startResize(e, hd);
        if (rs) { rs.resize = true; moving = rs; mode = 'move'; down.hit = true; el.classList.add('is-dragging'); return; }
        var hit = pick(e);
        down.hit = hit;
        if (hit) {
          select(hit);
          moving = startMove(e, hit);
          mode = moving ? 'move' : 'orbit';
        } else mode = 'orbit';
      }
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', function (e) {
      if (!mode && !Object.keys(pts).length) { hover(e); return; }
      if (!pts[e.pointerId] || !mode) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (mode === 'pinch') {
        var dd = pinchDist(); if (pinch && dd) zoom(pinch / dd); pinch = dd; return;
      }
      var dx = e.clientX - last.x, dy = e.clientY - last.y; last = { x: e.clientX, y: e.clientY };
      if (mode === 'move') {
        if (!moving.started) {
          if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 3) return;
          moving.started = true; store.checkpoint(); el.classList.add('is-moving');
        }
        doMove(e); request(); return;
      }
      if (mode === 'orbit') {
        orbit.theta -= dx * 0.006;
        orbit.phi = U.clamp(orbit.phi - dy * 0.005, 0.08, 1.55);
      } else pan(dx, dy);
      request();
    });
    function end(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      if (!Object.keys(pts).length) {
        if (mode === 'move') endMove();
        else if (mode === 'orbit' && down && !down.hit && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) select(null);
        mode = null; down = null; el.classList.remove('is-dragging');
      } else if (mode === 'pinch') { mode = 'orbit'; var k = Object.keys(pts)[0]; last = { x: pts[k].x, y: pts[k].y }; }
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', function () { el.classList.remove('is-over'); });
    el.addEventListener('wheel', function (e) { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    function pinchDist() { var k = Object.keys(pts); if (k.length < 2) return 0; return Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y); }
    var hoverRaf = 0;
    function hover(e) {
      if (hoverRaf || e.pointerType === 'touch') return;
      hoverRaf = requestAnimationFrame(function () { hoverRaf = 0; var hd = pickHandle(e); el.classList.toggle('is-handle', !!hd); el.classList.toggle('is-over', !hd && !!pick(e)); });
    }
  }
  function zoom(f) {
    var R = state().room, span = Math.max(R.width, R.length, R.height);
    orbit.radius = U.clamp(orbit.radius * f, 12, span * 5);
    request();
  }
  function pan(dx, dy) {
    var R = state().room, k = orbit.radius * 0.0016;
    var right = new T3.Vector3(Math.cos(orbit.theta), 0, -Math.sin(orbit.theta)), fwd = new T3.Vector3(Math.sin(orbit.theta), 0, Math.cos(orbit.theta));
    orbit.target.addScaledVector(right, -dx * k).addScaledVector(fwd, -dy * k);
    orbit.target.x = U.clamp(orbit.target.x, -R.width * 0.5, R.width * 1.5);
    orbit.target.z = U.clamp(orbit.target.z, -R.length * 0.5, R.length * 1.5);
  }

  /* ---------- save the view to the moodboard, which prints in the design book ---------- */
  V.save = function () {
    if (!renderer) return;
    var btn = document.getElementById('v3Save'); if (btn) btn.disabled = true;
    /* render once at print size, then put the screen size back */
    var hw = host.clientWidth, hh = host.clientHeight, prev = renderer.getPixelRatio();
    renderer.setPixelRatio(Math.max(prev, 1800 / Math.max(hw, hh, 1)));
    renderer.setSize(hw, hh, false);
    placeCamera(); renderer.render(scene, camera);
    var cv = renderer.domElement, max = 1800, k = Math.min(1, max / Math.max(cv.width, cv.height));
    var out = document.createElement('canvas'); out.width = Math.round(cv.width * k); out.height = Math.round(cv.height * k);
    out.getContext('2d').drawImage(cv, 0, 0, out.width, out.height);
    renderer.setPixelRatio(prev); renderer.setSize(hw, hh, false); request();
    function done(blob) {
      if (!blob) { if (btn) btn.disabled = false; U.toast('Could not capture the view', 'warn'); return; }
      RC.db.putMedia(blob).then(function (id) {
        var s = state(), n = (s.mood || []).filter(function (m) { return m.tag === '3D view'; }).length + 1;
        store.update(function (st) { st.mood.unshift({ id: U.uid('m'), kind: 'image', src: 'idb:' + id, title: (st.room.name || 'Room') + ', 3D view ' + n, tag: '3D view' }); }, { history: false, reason: 'mood' });
        U.toast('Saved to the moodboard and Design Book');
      }).catch(function () { U.toast('Could not save the view', 'warn'); }).then(function () { if (btn) btn.disabled = false; });
    }
    if (out.toBlob) out.toBlob(done, 'image/jpeg', 0.88); else done(RC.db.dataUrlToBlob(out.toDataURL('image/jpeg', 0.88)));
  };

  /* ---------- lifecycle ---------- */
  function sceneKey(s) {
    return JSON.stringify([s.id, s.room, s.colors, s.items, s.walls]);
  }
  V.render = function () {
    var on = V.active();
    document.getElementById('app').classList.toggle('is-3d', on);
    if (!on) return;
    if (failed) { setStatus('3D needs WebGL, which this browser has turned off.'); return; }
    if (!window.THREE) {
      setStatus('Loading the 3D view...');
      load().then(function () { V.render(); }).catch(function () { setStatus('The 3D view could not load. Check your connection and try again.'); });
      return;
    }
    var first = !renderer;
    if (!setup()) { setStatus('3D needs WebGL, which this browser has turned off.'); return; }
    setStatus('');
    var key = sceneKey(state());
    if (key !== lastKey) {
      var roomChanged = !lastKey || JSON.parse(lastKey)[0] !== state().id;
      lastKey = key; build();
      if (first || roomChanged) V.view(preset);
    }
    resize();
    request();
  };

  V.init = function () {
    host = document.getElementById('v3View');
    wrap = document.getElementById('v3Wrap');
    if (!host) return;
    U.$$('[data-v3view]').forEach(function (b) { b.addEventListener('click', function () { V.view(b.getAttribute('data-v3view')); }); });
    U.$$('[data-v3light]').forEach(function (b) { b.addEventListener('click', function () { V.light(b.getAttribute('data-v3light')); }); });
    document.getElementById('v3Save').addEventListener('click', V.save);
    store.subscribe(function (s, reason) { if (reason === 'mood' || reason === 'book') return; if (!moving) V.render(); });
    document.addEventListener('rc:select', function () { if (V.active() && renderer) highlight(); });
    V.render();
  };
})();
