// Offline gebruik: de app-bestanden worden bewaard. De gegevens zelf bewaart Firebase op het toestel.
// Verhoog VERSION bij elke wijziging, dan halen telefoons de nieuwe versie op.
const VERSION = 'v1.2.0';
const CACHE = 'koelkast-' + VERSION;
const FILES = ['/', '/index.html', '/style.css', '/app.js', '/vendor/firebase.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('koelkast-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // Alleen eigen bestanden; inloggen (/__/) en alles van andere sites gaat altijd rechtstreeks.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/__/') || u.pathname.startsWith('/api')) return;
  // Eerst het netwerk (dan zie je meteen een nieuwe versie), zonder internet de bewaarde versie.
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error()))));
});
