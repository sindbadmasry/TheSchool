/**
 * خادم الملفات داخل البرنامج: كل طلبات app://school/... تُخدم من هنا.
 * الترتيب: النسخة المحدّثة من الموقع (لو موجودة) ← النسخة المدمجة في البرنامج ← الإنترنت (لو متاح).
 * ملفات التطبيق النصية تمر على rewrite فتُحمَّل مكتباتها من النسخ المحلية بدل الـ CDN.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { isTextFile, rewrite, remoteOf } = require('./cdn');

const MIME = {
  '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain'
};
const mimeOf = f => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
const isText = mime => /^text\/|json|javascript|svg/.test(mime);
const exists = f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } };

class Content {
  /**
   * @param {object} o
   * @param {string} o.bundledDir  مجلد app داخل البرنامج (content + vendor + build.json)
   * @param {() => string} o.liveDir  مجلد النسخة المحدّثة الحالية أو '' لو لا توجد
   * @param {string} o.vendorCache  مجلد كاش المكتبات التي نزلت من الإنترنت
   * @param {string} o.updateBase  عنوان الموقع (لملف غير موجود محلياً)
   * @param {(url: string) => Promise<{status:number, body:Buffer}>} o.fetch
   * @param {(m: string) => void} [o.log]
   */
  constructor(o) {
    Object.assign(this, o);
    this.build = JSON.parse(fs.readFileSync(path.join(this.bundledDir, 'build.json'), 'utf8'));
    this.memo = new Map();
  }
  /** بعد التحديث: ننسى النصوص المعدّلة المحفوظة */
  reset() { this.memo.clear(); }

  /** يقرأ ملفاً من القرص (مع تعديل روابط CDN للملفات النصية من التطبيق) */
  file(abs, rel, rewriteLinks) {
    const mime = mimeOf(rel);
    if (!rewriteLinks || !isTextFile(rel)) return { status: 200, mime, body: fs.readFileSync(abs) };
    const st = fs.statSync(abs), key = abs + '|' + st.mtimeMs + '|' + st.size;
    let body = this.memo.get(key);
    if (!body) { body = Buffer.from(rewrite(fs.readFileSync(abs, 'utf8')), 'utf8'); this.memo.set(key, body); }
    return { status: 200, mime, body };
  }

  async get(url) {
    const u = new URL(url);
    let p;
    try { p = decodeURIComponent(u.pathname); } catch (e) { return notFound(); }
    if (p === '/' || p === '') p = '/index.html';
    const rel = path.posix.normalize(p).replace(/^\/+/, '');
    if (!rel || rel.startsWith('..') || rel.includes('\0')) return notFound();

    if (rel.startsWith('vendor/')) return this.vendor(rel, u.search);

    // 1) النسخة المحدّثة من الموقع
    const live = this.liveDir();
    if (live && exists(path.join(live, rel))) return this.file(path.join(live, rel), rel, true);
    // 2) النسخة المدمجة
    const b = path.join(this.bundledDir, 'content', rel);
    if (exists(b)) return this.file(b, rel, true);
    // 3) ملف أحدث من الموقع غير موجود محلياً
    const r = await this.tryFetch(this.updateBase + rel);
    if (r) { const mime = mimeOf(rel); return { status: 200, mime, body: isTextFile(rel) ? Buffer.from(rewrite(r.body.toString('utf8')), 'utf8') : r.body }; }
    return notFound();
  }

  async vendor(rel, search) {
    // خطوط Google لنماذج الكنترول: نفس الطلب ← ملف CSS مدمج
    if (rel === 'vendor/gfonts/css2') {
      let q = search.replace(/^\?/, '');
      try { q = decodeURIComponent(q); } catch (e) { /* */ }
      const name = this.build.gfonts && this.build.gfonts[q];
      if (name && exists(path.join(this.bundledDir, 'vendor', 'gfonts', name))) return this.file(path.join(this.bundledDir, 'vendor', 'gfonts', name), name, false);
      const r = await this.tryFetch(remoteOf('/' + rel + search));
      return r ? { status: 200, mime: 'text/css', body: r.body } : { status: 200, mime: 'text/css', body: Buffer.from('') };
    }
    const sub = rel.slice('vendor/'.length);
    const b = path.join(this.bundledDir, 'vendor', sub);
    if (exists(b)) return this.file(b, sub, false);
    const c = path.join(this.vendorCache, sub);
    if (exists(c)) return this.file(c, sub, false);
    // مكتبة غير مضمّنة (نسخة أحدث من الموقع): من الإنترنت مرة واحدة ثم تُحفظ
    const r = await this.tryFetch(remoteOf('/' + rel));
    if (!r) return notFound();
    try { fs.mkdirSync(path.dirname(c), { recursive: true }); fs.writeFileSync(c, r.body); } catch (e) { this.log && this.log('vendor cache: ' + e.message); }
    return { status: 200, mime: mimeOf(sub), body: r.body };
  }

  async tryFetch(url) {
    if (!url || !this.fetch) return null;
    try {
      const r = await this.fetch(url);
      return r.status === 200 ? r : null;
    } catch (e) { this.log && this.log('fetch ' + url + ': ' + e.message); return null; }
  }
}
function notFound() { return { status: 404, mime: 'text/plain', body: Buffer.from('Not found') }; }

module.exports = { Content, mimeOf, isText };
