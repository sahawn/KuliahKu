const CACHE_NAME = 'kuliahku-soft-indigo-v2';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'cloud-sync.js',
  'firebase-config.js', 'manifest.json', 'icon-192.png', 'icon-512.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  // Hapus hanya cache KuliahKu versi sebelumnya, bukan cache aplikasi lain di origin yang sama.
  event.waitUntil(caches.delete('kuliahku-v1').then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request, { ignoreSearch: true })));
});
