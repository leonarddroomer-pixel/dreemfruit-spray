/* dreemFRUIT spray app – offline cache. Bump VERSION on every release so phones pick up the new files. */
var VERSION = 'dfspray-v10';
var FILES = ['./', 'index.html', 'calc.js', 'ppe.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x.indexOf('dfspray-') === 0 && x !== VERSION; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // network first (so a new release shows at once), cache as fallback when there is no signal (3 s timeout)
  e.respondWith(new Promise(function (resolve) {
    var done = false, fromCache = function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || fetch(e.request); }); };
    var t = setTimeout(function () { if (!done) { done = true; resolve(fromCache()); } }, 3000);
    fetch(e.request, { cache: 'no-cache' }).then(function (r) {
      if (r && r.ok) { var c = r.clone(); caches.open(VERSION).then(function (ca) { ca.put(e.request, c); }); }
      if (!done) { done = true; clearTimeout(t); resolve(r); }
    }).catch(function () { if (!done) { done = true; clearTimeout(t); resolve(fromCache()); } });
  }));
});
