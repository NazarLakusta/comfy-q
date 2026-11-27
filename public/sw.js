/* Service Worker: push-сповіщення у фоні + офлайн-оболонка */
const CACHE = 'cq-shell-v1';
const SHELL = ['/', '/style.css?v=1', '/app.js?v=1', '/admin.js?v=1', '/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Мережа в пріоритеті; кеш — лише якщо інтернету немає. API ніколи не кешується.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok && (SHELL.includes(u.pathname + u.search) || e.request.mode === 'navigate')) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request.mode === 'navigate' ? '/' : e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request))
  );
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'COMFY Черга', body: e.data?.text() }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'COMFY Черга', {
      body: d.body || '', tag: d.tag || 'queue', renotify: true,
      icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
      vibrate: [200, 100, 200], data: { url: d.url || '/' },
    });
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cs.forEach(c => c.postMessage({ type: 'refresh' }));
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of cs) {
      if ('focus' in c) { c.postMessage({ type: 'refresh' }); await c.focus(); if ('navigate' in c && url !== '/') c.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});
