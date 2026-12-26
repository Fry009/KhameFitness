// Red primero y caché de respaldo: siempre la última versión, pero arranca sin conexión.
const CACHE = 'khamebox-3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Nombres con hash, modelo y wasm no cambian: directos de caché.
  const fixed = /^\/(assets|pose|wasm|models)\//.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request);
    if (fixed && hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      if (hit) return hit;
      const shell = e.request.mode === 'navigate' && (await cache.match('/'));
      if (shell) return shell;
      throw err;
    }
  })());
});
