/* Design Desk service worker.
   Makes the app installable and keeps the app shell (CSS, JS, fonts, icons) handy.
   It never touches the API, sign-in, or anything that is not a plain same-origin GET:
   those always go straight to the network. Pages are network first, so a deploy
   shows up on the next open; the cached copy is only used when offline. */
var CACHE = 'designdesk-shell-v1';
var SHELL = /^\/(css|js|lib|fonts|assets)\//;

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('designdesk-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0 || /\.php$/.test(url.pathname)) return;

  // Pages: network first, fall back to the last good copy when offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      if (res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('/', copy); });
      }
      return res;
    }).catch(function () {
      return caches.match('/').then(function (r) { return r || Response.error(); });
    }));
    return;
  }

  // Versioned static files (?v=...): cache first, filled as they are used.
  if (SHELL.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res.ok && res.type === 'basic') c.put(req, res.clone());
          return res;
        });
      });
    }));
  }
});
