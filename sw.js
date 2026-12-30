// Đổi VER mỗi lần sửa app để điện thoại tải bản mới.
const VER = 'jlpt-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'ai.js', 'data/n1.js', 'data/n2.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // không đụng tới các lệnh gọi Claude
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.status === 200) { const copy = r.clone(); caches.open(VER).then(c => c.put(e.request, copy)); }
    return r;
  })));
});
