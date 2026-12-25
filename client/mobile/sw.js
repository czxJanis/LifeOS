const PREFIX = 'lifeos-mobile-shell-';
const CACHE = PREFIX + 'v19';
const SHELL = [
  '/', '/styles.css', '/api.js', '/app.js', '/catalog.js', '/forms.js', '/health.js', '/home.js',
  '/media.js', '/options.js', '/queue.js', '/relationships.js',
  '/sync.js', '/trip-photos.js', '/vault.js', '/memo.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/starry-night.jpg',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

/* 联网时优先取最新文件并回写缓存，离线时回退到缓存，
   避免更新桌面端设置后手机端一直读旧脚本 */
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const resource = url.pathname === '/index.html' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(resource)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(event.request, { cache: 'no-store' });
      if (fresh && fresh.ok) cache.put(resource, fresh.clone());
      return fresh;
    } catch {
      const cached = await cache.match(resource);
      return cached || new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
