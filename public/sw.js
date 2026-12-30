// The production build injects self.precache with the exact files of this release.
if (self.precache) {
  const prefix = 'can-i-eat-it-static-';
  const cacheName = prefix + self.precache.version;
  const assets = new Set(self.precache.paths);

  self.addEventListener('install', event => {
    // A partial download cannot replace a working offline installation.
    event.waitUntil(caches.open(cacheName).then(cache =>
      cache.addAll([...assets].map(path => new Request(path, { cache: 'reload' })))
    ));
  });

  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys
        .filter(key => key !== cacheName && (key.startsWith(prefix) || /^can-i-eat-it-v\d+-cache$/.test(key)))
        .map(key => caches.delete(key)));
      await self.clients.claim();
    })());
  });

  self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET' || request.headers.has('authorization')) return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!assets.has(path)) return;
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(path)) || fetch(request)
    ));
  });
}
