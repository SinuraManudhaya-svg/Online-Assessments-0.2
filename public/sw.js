/* Service worker: makes the site installable and lets visited pages open offline. API calls are never cached (results and exams must be live). */
const V = 'acc-v1', SHELL = ['/offline.html', '/css/theme.css', '/css/base.css', '/css/loaders.css', '/css/app.css', '/img/logo.png', '/img/favicon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;           // live data goes straight to the network
  if (r.mode === 'navigate') {                                                                               // pages: network first, then the last copy, then the offline page
    e.respondWith(fetch(r).then(res => { if (res.ok && !/take\.html/.test(u.pathname)) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r).then(m => m || caches.match('/offline.html'))));
    return;
  }
  e.respondWith(caches.match(r).then(m => { const net = fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => m); return m || net; }));   // files: instant from cache, refreshed in the background
});
