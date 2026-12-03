// Service Worker - إدارة المدرسة
// الشبكة أولاً للصفحة (حتى تظهر التحديثات فوراً) مع الرجوع للكاش عند انقطاع الإنترنت.
// طلبات Google Apps Script لا تُخزن أبداً.
const CACHE_NAME = 'school-v3';
const PRECACHE = ['./', './index.html', './styles.css', './app.js', './scheduler.js', './firebase-backend.js', './Code.gs', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon.png', './icon.svg'];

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
  // طلبات الخادم (Apps Script / Firebase) لا تُخزن أبداً
  if (url.hostname.includes('script.google.com') || url.hostname.includes('googleusercontent.com') || url.hostname.endsWith('googleapis.com')) return;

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
