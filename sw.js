// __VERSIONE__ viene sostituito da costruisci.js: a ogni nuova build la cache si rinnova.
const CACHE = 'india-719a849cca86';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'dati.enc.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'react.js', 'react-dom.js', 'support.js', 'ds.js', 'image-slot.js', 'font-1.woff2', 'font-2.woff2', 'font-3.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('india-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
