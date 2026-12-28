// Part of the service worker: catches what another app shares to Fitting Room, keeps it on the device and opens the
// Scan screen, which picks it up from there.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'POST' || u.origin !== self.location.origin || u.pathname !== '/add/share') return;
  e.respondWith((async () => {
    let to = '/add?online=1';
    try {
      const f = await e.request.formData(), pics = f.getAll('pictures').filter((p) => p instanceof File && p.type.startsWith('image/')).slice(0, 5);
      const text = ['url', 'text', 'title'].map((k) => f.get(k)).filter((t) => typeof t === 'string' && t).join(' ').slice(0, 1000);
      if (text) to += `&find=${encodeURIComponent(text)}`;
      if (pics[0]) {
        const c = await caches.open('fitting-room-shared');
        await c.put('/shared-picture', new Response(pics[0], { headers: { 'content-type': pics[0].type } }));
        to += '&shared=1';
      }
    } catch { to = '/add?online=1&shared=lost'; }
    return Response.redirect(to, 303);
  })());
});
