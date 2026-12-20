// Bump this number on every release that changes the precached files.
const CACHE_VERSION = 4;
const CACHE_NAME = 'wenbu-shell-v' + CACHE_VERSION;
const shell = ['./index.html', './styles.css', './app.js', './manifest.webmanifest', './icon.svg']
  .map(path => new URL(path, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(shell.map(url => new Request(url, { cache: 'reload', redirect: 'error' })))
  ));
});

self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => {
      const match = /^wenbu-shell-v(\d+)$/.exec(key);
      return match && Number(match[1]) < CACHE_VERSION;
    }).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return;

  // Serve HTML and its assets from the same release until activation.
  const key = request.mode === 'navigate' &&
    (url.pathname === scope.pathname || url.pathname === new URL(shell[0]).pathname)
    ? shell[0] : url.href;
  if (!shell.includes(key)) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache =>
    (await cache.match(key)) || fetch(request, { cache: 'no-cache' })
  ));
});
