/**
 * sw.js — service worker for the SRCA field app.
 *
 * 1. On install, saves a copy of the app shell on the phone ("precache"),
 *    so /field opens with no signal at all.
 * 2. Serves those files from the phone first (fast, free), and updates the
 *    copy in the background when online.
 * 3. Never caches /api/ calls: entries live in the IndexedDB outbox instead.
 * 4. Background Sync (Chrome on Android): when signal returns, even if the
 *    app is closed, the browser wakes this worker to send the outbox.
 */
// Reuse the page's outbox code so background sync sends entries exactly the same way.
importScripts('/field/outbox.js');

// routes/field.js replaces __VERSION__ with APP_VERSION when serving this file. Bumping
// APP_VERSION changes the cache name, so phones download the new app and drop the old one.
var CACHE = 'srca-__VERSION__';
var SHELL = ['/field', '/field/field.css', '/field/field.js', '/field/outbox.js', '/field/manifest.webmanifest', '/field/icon-192.png', '/js/theme.js', '/img/brand/logo-mark-light.webp', '/img/brand/logo-mark-dark.webp','/img/brand/logo-full-light.webp', '/img/brand/logo-full-dark.webp', '/fonts/dejavu-sans-bold-latin.woff2', '/fonts/dejavu-sans-regular-latin.woff2'];

// Refresh the shell from the network so a new version cannot inherit old files
// from the browser's HTTP cache. skipWaiting activates it without closing tabs.
self.addEventListener('install', function (event) {
  var requests = SHELL.map(function (url) { return new Request(url, { cache: 'reload' }); });
  event.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(requests); }).then(function () { return self.skipWaiting(); }));
});

// Delete caches from older versions.
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('srca-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Only the app shell is handled here; everything else (API calls, other pages,
// other sites) goes straight to the network as normal.
self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') === 0) return;
  if (SHELL.indexOf(url.pathname) === -1) return;
  // Stale-while-revalidate: answer from the phone, refresh the copy if online.
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(event.request, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(event.request).then(function (res) {
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    });
  }));
});

// Background Sync: the browser fires this when signal returns. Afterwards, tell any
// open app windows to redraw their lists.
self.addEventListener('sync', function (event) {
  if (event.tag === 'send-outbox') {
    event.waitUntil(Outbox.sync().then(function () {
      return self.clients.matchAll().then(function (cs) { cs.forEach(function (c) { c.postMessage('outbox-updated'); }); });
    }));
  }
});
