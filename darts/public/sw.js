// Offline: alle bestanden worden bij het eerste bezoek bewaard en daarna altijd vanaf het toestel geladen.
// Verhoog VERSION bij elke wijziging, anders blijven telefoons de oude versie gebruiken.
const VERSION = 'v1.0.0';
const CACHE = 'darts-' + VERSION;
const FILES = ['./', 'style.css', 'engine.js', 'app.js', 'barlow-condensed-600.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('darts-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const find = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(find)).then(r => r || fetch(e.request)));
});
