/* RoomCraft AI: storage adapter. One place that knows where data lives.
   Today it is the browser's IndexedDB (homes, shared library, photos as files).
   When you sign in, RC.cloud listens to every write here and syncs it to your account. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var DB_NAME = 'roomcraft', DB_VERSION = 1;
  var db = null, memory = null;

  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function tx(store, mode) { return db.transaction(store, mode || 'readonly').objectStore(store); }
  function done(t) { return new Promise(function (res, rej) { t.oncomplete = function () { res(); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }

  var D = (RC.db = { mode: 'none' });
  /* writes made by sync itself pass quiet=true, so they are not sent back to the server */
  var watchers = [];
  D.onWrite = function (fn) { watchers.push(fn); };
  function changed(kind, id, quiet) { if (!quiet) watchers.forEach(function (fn) { try { fn(kind, id); } catch (e) { /* ignore */ } }); }

  /* the demo runs in memory only: nothing is read from or written to this browser */
  D.demo = false;
  D.open = function () {
    return new Promise(function (resolve) {
      if (D.demo && !memory) useMemory();
      if (db || memory) { resolve(D.mode); return; }
      if (!window.indexedDB) { useMemory(); resolve(D.mode); return; }
      var r;
      try { r = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { useMemory(); resolve(D.mode); return; }
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains('homes')) d.createObjectStore('homes', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('media')) d.createObjectStore('media', { keyPath: 'id' });
      };
      r.onsuccess = function () { db = r.result; D.mode = 'idb'; resolve(D.mode); };
      r.onerror = r.onblocked = function () { useMemory(); resolve(D.mode); };
    });
  };
  /* private windows in some browsers block IndexedDB: keep working, but say nothing is saved */
  function useMemory() { memory = { homes: {}, meta: {}, media: {} }; D.mode = 'memory'; }

  D.allHomes = function () {
    if (memory) return Promise.resolve(Object.keys(memory.homes).map(function (k) { return JSON.parse(memory.homes[k]); }));
    return req(tx('homes').getAll());
  };
  D.getHome = function (id) {
    if (memory) return Promise.resolve(memory.homes[id] ? JSON.parse(memory.homes[id]) : null);
    return req(tx('homes').get(id)).then(function (h) { return h || null; });
  };
  D.putHome = function (home, quiet) {
    if (memory) { memory.homes[home.id] = JSON.stringify(home); changed('home', home.id, quiet); return Promise.resolve(); }
    var t = db.transaction('homes', 'readwrite'); t.objectStore('homes').put(JSON.parse(JSON.stringify(home)));
    return done(t).then(function () { changed('home', home.id, quiet); });
  };
  D.deleteHome = function (id, quiet) {
    if (memory) { delete memory.homes[id]; changed('home', id, quiet); return Promise.resolve(); }
    var t = db.transaction('homes', 'readwrite'); t.objectStore('homes').delete(id);
    return done(t).then(function () { changed('home', id, quiet); });
  };
  D.getMeta = function (key) {
    if (memory) return Promise.resolve(memory.meta[key] == null ? null : JSON.parse(memory.meta[key]));
    return req(tx('meta').get(key)).then(function (v) { return v == null ? null : v; });
  };
  D.setMeta = function (key, val, quiet) {
    if (memory) { memory.meta[key] = JSON.stringify(val); changed('meta', key, quiet); return Promise.resolve(); }
    var t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put(JSON.parse(JSON.stringify(val)), key);
    return done(t).then(function () { changed('meta', key, quiet); });
  };
  /* sign out: forget every home, the library, and photos in this browser */
  D.wipe = function () {
    if (memory) { memory.homes = {}; memory.meta = {}; memory.media = {}; return Promise.resolve(); }
    var t = db.transaction(['homes', 'meta', 'media'], 'readwrite');
    t.objectStore('homes').clear(); t.objectStore('meta').clear(); t.objectStore('media').clear();
    return done(t);
  };

  /* ---------- photos, stored as files and referenced as "idb:<id>" ---------- */
  var urls = {};
  D.putMedia = function (blob) {
    var id = 'md_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    var rec = { id: id, type: blob.type || 'image/jpeg', size: blob.size, blob: blob, added: Date.now() };
    urls[id] = URL.createObjectURL(blob);
    if (memory) { memory.media[id] = rec; return Promise.resolve(id); }
    var t = db.transaction('media', 'readwrite'); t.objectStore('media').put(rec);
    return done(t).then(function () { return id; });
  };
  /* a photo downloaded from your account keeps the id it has everywhere else */
  D.putMediaAs = function (id, blob) {
    var rec = { id: id, type: blob.type || 'image/jpeg', size: blob.size, blob: blob, added: Date.now() };
    if (memory) { memory.media[id] = rec; return Promise.resolve(id); }
    var t = db.transaction('media', 'readwrite'); t.objectStore('media').put(rec);
    return done(t).then(function () { return id; });
  };
  D.getMedia = function (id) {
    if (memory) return Promise.resolve(memory.media[id] || null);
    return req(tx('media').get(id)).then(function (r) { return r || null; });
  };
  D.mediaUrl = function (id) { return urls[id] || ''; };
  /* load object URLs for every photo a home uses, before it renders */
  D.warm = function (ids) {
    var need = ids.filter(function (id) { return !urls[id]; });
    return Promise.all(need.map(function (id) {
      return D.getMedia(id).then(function (r) { if (r && r.blob) urls[id] = URL.createObjectURL(r.blob); }).catch(function () {});
    }));
  };
  D.allMediaIds = function () {
    if (memory) return Promise.resolve(Object.keys(memory.media));
    return req(tx('media').getAllKeys());
  };
  D.deleteMedia = function (ids) {
    ids.forEach(function (id) { if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; } });
    if (memory) { ids.forEach(function (id) { delete memory.media[id]; }); return Promise.resolve(); }
    if (!ids.length) return Promise.resolve();
    var t = db.transaction('media', 'readwrite'), s = t.objectStore('media');
    ids.forEach(function (id) { s.delete(id); });
    return done(t);
  };
  D.blobToDataUrl = function (blob) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(fr.error); }; fr.readAsDataURL(blob); });
  };
  D.dataUrlToBlob = function (uri) {
    var m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(uri || '');
    if (!m) return null;
    var type = m[1] || 'application/octet-stream', data = m[3];
    if (m[2]) {
      var bin = atob(data), buf = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      return new Blob([buf], { type: type });
    }
    return new Blob([decodeURIComponent(data)], { type: type });
  };

  D.estimate = function () {
    if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate().catch(function () { return null; });
    return Promise.resolve(null);
  };
  D.persist = function () {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  };
})();
