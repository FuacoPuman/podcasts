// Service worker: avisos, la app disponible sin conexión y las carátulas de lo descargado.
// La app se pide siempre primero a la red, así cada versión nueva se ve al momento.
const SHELL = 'pod-shell-v2', IMG = 'pod-img-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('pod-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      try {
        const res = await fetch(r);
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(r, copy)); }
        return res;
      } catch {
        return (await caches.match(r, { ignoreSearch: true })) ||
               (r.mode === 'navigate' ? await caches.match('./', { ignoreSearch: true }) || await caches.match('index.html', { ignoreSearch: true }) : undefined) ||
               Response.error();
      }
    })());
    return;
  }
  if (r.destination === 'image') {
    e.respondWith((async () => {
      const hit = await (await caches.open(IMG)).match(r.url);
      if (hit) return hit;
      return fetch(r);
    })());
  }
});
// Aviso del servidor con la app cerrada. iOS exige enseñar siempre una notificación
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() || {}; } catch {}
  // De qué episodio es, para abrirlo al tocar. Los avisos de varios a la vez solo llevan a Novedades
  const data = { tab: 'new', ...(d.tag && d.tag !== 'nuevos' ? { show: d.title, title: d.body, guid: d.tag } : {}) };
  e.waitUntil(self.registration.showNotification(d.title || 'Podcasts', { body: d.body || 'Hay episodios nuevos', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.tag || 'nuevos', data }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const to = { tab: 'new', ...e.notification.data, at: Date.now() };
    // Se guarda además de mandarlo: en iOS el mensaje se puede perder si la app estaba dormida
    try { await (await caches.open('pod-aviso')).put('./aviso', new Response(JSON.stringify(to))); } catch {}
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) {
      const c = all[0];
      c.postMessage(to);
      return c.focus();
    }
    return self.clients.openWindow('./#novedades');
  })());
});
