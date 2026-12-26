/**
 * تحديث ملفات التطبيق تلقائياً من الموقع (نفس النسخة المنشورة على Firebase Hosting).
 *  - قائمة الملفات من sw.js على الموقع (PRECACHE)، فأي ملف جديد يُضاف للموقع ينزل تلقائياً.
 *  - كل ملف يُطلب بـ If-None-Match، فلو لم يتغير يرد الموقع 304 بدون تحميل.
 *  - التحميل في مجلد staging ثم تبديل المجلد كاملاً، فالبرنامج لا يرى أبداً نسخة ناقصة.
 *  - النسخة المحدّثة تُهمل لو ثُبّت برنامج أحدث (النسخة المدمجة فيه أحدث منها).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const rmrf = p => fs.rmSync(p, { recursive: true, force: true });
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };

/** قائمة الملفات ورقم النسخة من نص sw.js */
function parseSw(text) {
  const cacheName = (/CACHE_NAME\s*=\s*['"]([^'"]+)['"]/.exec(text) || [])[1] || '';
  const list = (/PRECACHE\s*=\s*\[([^\]]*)\]/.exec(text) || [])[1] || '';
  const files = [...new Set((list.match(/['"][^'"]+['"]/g) || []).map(s => s.slice(1, -1).replace(/^\.\//, ''))
    .filter(f => f && !f.endsWith('/') && !f.includes('..') && !/^[a-z]+:/i.test(f)).concat('sw.js'))];
  return { cacheName, files };
}

class Updater {
  /**
   * @param {object} o
   * @param {string} o.root  مجلد النسخ المحدّثة (userData/app-live)
   * @param {string} o.bundledDir  مجلد app المدمج
   * @param {string} o.shellVersion  رقم إصدار البرنامج
   * @param {string} o.base  عنوان الموقع وينتهي بـ /
   * @param {(url: string, headers?: object) => Promise<{status:number, headers:object, body:Buffer}>} o.get
   * @param {(m: string) => void} [o.log]
   */
  constructor(o) {
    Object.assign(this, o);
    this.current = path.join(this.root, 'current');
    this.bundled = readJson(path.join(this.bundledDir, 'build.json')) || {};
    this.busy = null;
  }

  /** بيانات النسخة المحدّثة الحالية لو صالحة */
  meta() {
    const m = readJson(path.join(this.current, 'meta.json'));
    return m && Array.isArray(m.files) && m.files.includes('index.html') ? m : null;
  }
  /** المجلد الذي يُخدم منه التطبيق الآن ('' = النسخة المدمجة) */
  liveDir() { return this.active ? this.current : ''; }

  /** عند التشغيل: نتأكد أن النسخة المحدّثة تخص هذا الإصدار وأحدث من المدمجة */
  init() {
    const m = this.meta();
    const stale = !m || m.shell !== this.shellVersion || (this.bundled.builtAt && m.fetchedAt && m.fetchedAt < this.bundled.builtAt) ||
      m.files.some(f => !fs.existsSync(path.join(this.current, f)));
    if (stale && fs.existsSync(this.current)) { this.log && this.log('live: discarded (' + (m ? 'stale' : 'invalid') + ')'); rmrf(this.current); }
    this.active = !stale;
    return this.info();
  }

  info() {
    const m = this.active ? this.meta() : null;
    return { source: m ? 'live' : 'bundled', contentVersion: m ? m.cacheName : this.bundled.contentVersion, fetchedAt: m ? m.fetchedAt : '', builtAt: this.bundled.builtAt, lastCheck: this.lastCheck || '', lastError: this.lastError || '' };
  }

  /** يرجع المجلد الحالي للنسخة المدمجة */
  resetToBundled() { rmrf(this.current); this.active = false; }

  check() {
    if (!this.busy) this.busy = this._check().finally(() => { this.busy = null; });
    return this.busy;
  }

  async _check() {
    this.lastCheck = new Date().toISOString();
    try {
      const r = await this._run();
      this.lastError = '';
      return r;
    } catch (e) {
      this.lastError = e.message;
      this.log && this.log('update: ' + e.message);
      throw e;
    }
  }

  async _run() {
    const swRes = await this.get(this.base + 'sw.js');
    if (swRes.status !== 200) throw new Error('sw.js HTTP ' + swRes.status);
    const swText = swRes.body.toString('utf8');
    const { cacheName, files } = parseSw(swText);
    if (!files.includes('index.html')) throw new Error('sw.js بدون قائمة ملفات');

    const cur = this.active ? this.meta() : null;
    const serving = cur ? this.current : path.join(this.bundledDir, 'content');
    const staging = path.join(this.root, 'staging');
    rmrf(staging);
    fs.mkdirSync(staging, { recursive: true });

    const etags = {};
    let visible = false, downloaded = 0;
    const one = async f => {
      const dst = path.join(staging, f);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (f === 'sw.js') { fs.writeFileSync(dst, swRes.body); etags[f] = swRes.headers.etag || ''; return; }
      const prev = cur && cur.etags && cur.etags[f] && fs.existsSync(path.join(this.current, f)) ? cur.etags[f] : '';
      const r = await this.get(this.base + f, prev ? { 'If-None-Match': prev } : {});
      if (r.status === 304 && prev) { fs.copyFileSync(path.join(this.current, f), dst); etags[f] = prev; return; }
      if (r.status !== 200 || !r.body.length) throw new Error(f + ' HTTP ' + r.status);
      fs.writeFileSync(dst, r.body);
      etags[f] = r.headers.etag || '';
      downloaded++;
      // تغيير يراه المستخدم = ملف مختلف عما يعمل الآن (المحدّث أو المدمج)
      const old = path.join(serving, f);
      if (!fs.existsSync(old) || sha(fs.readFileSync(old)) !== sha(r.body)) visible = true;
    };
    // 4 طلبات في نفس الوقت
    const queue = files.slice();
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
    const swap = !cur || visible || cur.files.join('|') !== files.join('|') || files.some(f => (cur.etags || {})[f] !== etags[f]);
    if (!swap) { rmrf(staging); return { updated: false, downloaded, cacheName }; }

    // الموقع لم يتغير أثناء التحميل (نشر جديد في نفس اللحظة)
    const again = await this.get(this.base + 'sw.js');
    if (again.status !== 200 || again.body.toString('utf8') !== swText) { rmrf(staging); throw new Error('الموقع تغيّر أثناء التحميل — سيُعاد لاحقاً'); }

    fs.writeFileSync(path.join(staging, 'meta.json'), JSON.stringify({ shell: this.shellVersion, cacheName, files, etags, fetchedAt: new Date().toISOString(), base: this.base }, null, 1));
    const old = path.join(this.root, 'old');
    rmrf(old);
    if (fs.existsSync(this.current)) fs.renameSync(this.current, old);
    fs.renameSync(staging, this.current);
    rmrf(old);
    this.active = true;
    // أول مرة غالباً الملفات مطابقة للمدمجة ← لا يوجد شيء جديد يراه المستخدم
    return { updated: visible, downloaded, cacheName };
  }
}

module.exports = { Updater, parseSw };
