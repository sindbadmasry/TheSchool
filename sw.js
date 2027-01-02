// Service Worker - إدارة المدرسة
// الشبكة أولاً للصفحة (حتى تظهر التحديثات فوراً) مع الرجوع للكاش عند انقطاع الإنترنت.
// طلبات Firebase لا تُخزن أبداً.
const CACHE_NAME = 'school-v62';
const PRECACHE = ['./', './index.html', './styles.css', './app.js', './tools.js', './saas.js', './control.js', './printxlsx.js', './ux.js', './docx.js', './forms.js', './checkin.js', './firebase-config.js', './scheduler.js', './engine.js', './firebase-backend.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon.png', './icon.svg', './fonts/readex-pro-arabic.woff2', './fonts/readex-pro-latin.woff2'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // طلبات Firebase لا تُخزن أبداً
  if (url.hostname.endsWith('googleapis.com')) return;

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
