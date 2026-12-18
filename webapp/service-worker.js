const cacheName = 'kalre-shell-__BUILD__';
const assets = __ASSETS__;
const precache = __PRECACHE__;
const shell = '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll([
      new Request(shell, { cache: 'reload' }),
      '/logo.png', '/manifest.webmanifest', '/app-icon-192.png', '/app-icon-512.png',
      ...precache
    ])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => (name.startsWith('kalre-shell-') || name.startsWith('klori-shell-')) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/app' && url.searchParams.get('share') === '1') {
    event.respondWith((async () => {
      try {
        const formData = await request.formData();
        const file = formData.get('media');
        const parts = [formData.get('title'), formData.get('text'), formData.get('url')]
          .filter((v) => typeof v === 'string' && v.trim())
          .map((v) => v.trim());
        const text = Array.from(new Set(parts)).join(' ').trim();
        const cache = await caches.open('kalre-share-v1');
        if (file instanceof File && file.size > 0 && file.type.startsWith('image/')) {
          const headers = new Headers({
            'Content-Type': file.type || 'image/jpeg',
            'X-Share-Filename': encodeURIComponent(file.name || 'shared-meal.jpg')
          });
          if (text) headers.set('X-Share-Text', encodeURIComponent(text));
          await cache.put('/__kalre_shared_payload__', new Response(file, { headers }));
        } else if (text) {
          await cache.put('/__kalre_shared_payload__', new Response(JSON.stringify({ text }), {
            headers: { 'Content-Type': 'application/json' }
          }));
        }
      } catch {
        // Ignore malformed share payloads and still open /app
      }
      return Response.redirect('/app?shared=1', 303);
    })());
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && /^\/(?:app|miniapp|landing|trainer|terms|privacy|share\/[a-z]+)?\/?$/.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async () =>
      (await (await caches.open(cacheName)).match(shell)) ?? Response.error()
    ));
  } else if (assets.includes(url.pathname) || ['/logo.png', '/app-icon-192.png', '/app-icon-512.png'].includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    }));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/app?tab=membership'));
});
