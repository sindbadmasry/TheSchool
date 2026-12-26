/**
 * روابط المكتبات الخارجية في ملفات التطبيق ← نسخها المحلية داخل البرنامج (app://school/vendor/...).
 * نفس الجدول يُستخدم في التجهيز (prepare.js) وأثناء التشغيل (main.js)، والعكس للتحميل من الإنترنت
 * لو احتاجت نسخة أحدث من الموقع مكتبة غير مضمّنة.
 */
'use strict';
const ORIGIN = 'app://school';
const CDN = [
  ['https://cdn.jsdelivr.net/npm/', ORIGIN + '/vendor/npm/'],
  ['https://cdnjs.cloudflare.com/ajax/libs/', ORIGIN + '/vendor/cdnjs/'],
  ['https://www.gstatic.com/firebasejs/', ORIGIN + '/vendor/firebasejs/'],
  ['https://fonts.googleapis.com/css2', ORIGIN + '/vendor/gfonts/css2']
];
const TEXT_EXT = /\.(html?|js|mjs|css|json|webmanifest)$/i;
const isTextFile = f => TEXT_EXT.test(f);

/** يستبدل روابط الـ CDN في نص ملف من ملفات التطبيق */
function rewrite(src) {
  let out = src;
  for (const [from, to] of CDN) out = out.split(from).join(to);
  return out;
}
/** مسار /vendor/... ← الرابط الأصلي على الإنترنت (أو '' لو غير معروف) */
function remoteOf(pathAndQuery) {
  for (const [from, to] of CDN) {
    const local = to.slice(ORIGIN.length);
    if (pathAndQuery.startsWith(local)) return from + pathAndQuery.slice(local.length);
  }
  return '';
}
module.exports = { ORIGIN, CDN, isTextFile, rewrite, remoteOf };
