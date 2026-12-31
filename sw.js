// À chaque nouvelle version, changer ce numéro pour que le téléphone se mette à jour.
const CACHE = 'guitalele-2.2';
const FILES = ['./', 'index.html', 'music.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('guitalele-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const font = u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (u.origin !== location.origin && !font) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: !font }).then(r => r || fetch(e.request).then(n => { if (font) c.put(e.request, n.clone()); return n; }))));
});
