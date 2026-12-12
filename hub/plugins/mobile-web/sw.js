// Service worker of the hub page (registered by the mobile-web plugin; needs HTTPS, e.g. `tailscale serve`).
// - Share target: files / text shared to the installed hub (Android "Share" menu) are kept in Cache Storage and the
//   page opens at /?open=share, where the user picks what to do with them (upload to the hub, a session, call digest).
// - Session notifications show the encrypted display name and status. Clicks route by ID only.
// Nothing else is cached: the hub is live data, so it always goes to the network.
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'POST' || u.origin !== self.location.origin || u.pathname !== '/share') return;
  e.respondWith((async () => {
    const fd = await e.request.formData();
    const cache = await caches.open('hub-share');
    const files = fd.getAll('files').filter((f) => f && typeof f === 'object' && f.name);
    const stamp=Date.now(), key=stamp+'-'+crypto.randomUUID();
    const meta = {
      at: stamp, title: String(fd.get('title') || ''), text: String(fd.get('text') || ''), url: String(fd.get('url') || ''),
      files: files.map((f, i) => ({ key: `/__share/${key}-${i}`, name: f.name, type: f.type || 'application/octet-stream', size: f.size, lastModified:f.lastModified })),
    };
    for (const [i, f] of files.entries()) await cache.put(meta.files[i].key, new Response(f, { headers: { 'content-type': meta.files[i].type } }));
    await cache.put('/__share/meta/'+key, new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
    return Response.redirect('/?open=share', 303);
  })());
});

importScripts('/plugins/mobile-web/push-worker.js');
