// The chat dashboard as an installed app: push notifications and the tap on them.
// No caching on purpose: the dashboard is live data, and a stale copy of it would be worse than none.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // The dashboard is open and in front of the person: it already shows this (toast and sound).
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (d.kind !== 'test' && wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
    await self.registration.showNotification(d.title || 'מוקד הצ׳אט', {
      body: d.body || '',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      icon: '/admin/icons/icon-192.png',
      badge: '/admin/icons/badge-96.png',
      dir: 'rtl',
      lang: 'he',
      data: { url: d.url || '/admin/' },
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/admin/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find(w => new URL(w.url).pathname.startsWith('/admin/'));
    if (open) {
      await open.focus();
      open.postMessage({ t: 'open', url });
    } else {
      await self.clients.openWindow(url);
    }
  })());
});
