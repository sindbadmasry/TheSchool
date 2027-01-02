/**
 * اختبار شامل للواجهة على Firebase (محاكي Firestore + Auth بقواعد الأمان الحقيقية).
 * التشغيل: npm run test:e2e:firebase
 * اختياري: LIBS_DIR = مجلد فيه node_modules لـ alpinejs و @fortawesome (لو الـ CDN غير متاح)، SHOTS_DIR = مجلد لقطات الشاشة
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const LIBS = process.env.LIBS_DIR;
const SHOTS = process.env.SHOTS_DIR;
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const AUTH_URL = 'http://' + (process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-school';
const CONFIG = { apiKey: 'demo-key', authDomain: PROJECT + '.firebaseapp.com', projectId: PROJECT, appId: 'demo', emulator: { firestore: FS_HOST, auth: AUTH_URL } };

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' }[path.extname(p)] || 'text/plain';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(p).pipe(res);
});

function del(url) {
  return new Promise((resolve, reject) => { const r = http.request(url, { method: 'DELETE' }, x => { x.resume(); x.on('end', resolve); }); r.on('error', reject); r.end(); });
}

(async () => {
  await del(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
  await del(`${AUTH_URL}/emulator/v1/projects/${PROJECT}/accounts`);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  // تنزيل Excel مباشر في الاختبارات (المعاينة قبل التنزيل لها اختبار خاص في خطوة الكنترول)
  await ctx.addInitScript(() => { window.SCHOOL_XLSX_PREVIEW = false; });
  const errors = global.__errs = [];
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    const t = m.text();
    if (/ERR_INTERNET_DISCONNECTED|PERMISSION_DENIED|Auth Emulator|@firebase\/firestore/.test(t)) return;
    if (m.type() === 'error' || /Alpine Expression Error/.test(t)) errors.push(m.type() + ': ' + t);
  });
  page.on('dialog', d => d.dismiss());

  const fbJs = m => fs.readFileSync(path.join(ROOT, 'node_modules/firebase/firebase-' + m + '-compat.js'));
  await ctx.route(/www\.gstatic\.com\/firebasejs\/.*\/firebase-(\w+)-compat\.js/, r => r.fulfill({ contentType: 'text/javascript', body: fbJs(/firebase-(\w+)-compat/.exec(r.request().url())[1]) }));
  if (LIBS) {
    const nm = path.join(LIBS, 'node_modules');
    await ctx.route('https://cdn.jsdelivr.net/npm/alpinejs@3.14.1/dist/cdn.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'alpinejs/dist/cdn.min.js')) }));
    await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css', r => r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(nm, '@fortawesome/fontawesome-free/css/all.min.css'), 'utf8').replace(/\.\.\/webfonts\//g, 'https://fa.local/webfonts/') }));
    await ctx.route('https://fa.local/webfonts/*', r => r.fulfill({ body: fs.readFileSync(path.join(nm, '@fortawesome/fontawesome-free/webfonts', path.basename(new URL(r.request().url()).pathname))) }));
    await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
    await ctx.route('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'exceljs/dist/exceljs.min.js')) }));
    await ctx.route('https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'html2pdf.js/dist/html2pdf.bundle.min.js')) }));
    await ctx.route('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'qrcode-generator/qrcode.js')) }));
  }
  // الاختبار الرئيسي يبدأ بدون قاعدة بيانات مدمجة (يختبر لصق الإعدادات يدوياً) ثم يتصل بالمحاكي
  await ctx.route('**/firebase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.SCHOOL_FIREBASE_CONFIG = null;' }));
  await ctx.route('https://wa.me/**', r => r.fulfill({ contentType: 'text/html', body: '<p>wa</p>' }));
  // مكتبة Excel من الحزمة المحلية (لا إنترنت في بيئة الاختبار)
  try { const xp = require.resolve('xlsx/dist/xlsx.full.min.js'); await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(xp) })); } catch (e) {}

  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  // E2E_ONLY=regex: تشغيل خطوات محددة فقط (أول 3 خطوات — الاتصال والدخول والبيانات التجريبية — تعمل دائماً)
  const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY) : null;
  let stepNo = 0;
  const step = async (name, fn) => { stepNo++; if (ONLY && stepNo > 3 && !ONLY.test(name)) return; process.stdout.write('• ' + name + ' ... '); await fn(); console.log('ok'); };
  const app = (fn, arg) => page.evaluate(fn, arg);
  // شريط الموبايل يعرض أهم 4 أقسام، والباقي داخل «المزيد»
  const tab = async name => {
    const b = page.locator('nav[data-bottom-nav] button[data-nav-tab]', { hasText: name });
    if (await b.count()) await b.first().click();
    else { await page.click('[data-more-btn]'); await page.locator('[data-more-sheet] button', { hasText: name }).first().click(); }
    await page.waitForTimeout(150);
  };
  const idle = () => page.waitForFunction(() => !document.body._x_dataStack[0].loading);
  const sent = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.outbox.length && !a.flushing && !a.syncing; }, null, { timeout: 15000 });
  const synced = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.syncing && a.lastSync > 0; }, null, { timeout: 15000 });
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const D = (fn, arg) => page.evaluate(fn, arg);
  /** يضغط ويرجع نافذة الطباعة المفتوحة ومحتواها */
  const printed = async (click, shotName) => {
    const [pop] = await Promise.all([page.waitForEvent('popup'), click()]);
    await pop.waitForLoadState();
    const html = await pop.content();
    if (SHOTS && shotName) { await pop.setViewportSize({ width: 794, height: 1123 }); await pop.emulateMedia({ media: 'print' }); await pop.screenshot({ path: path.join(SHOTS, shotName + '.png'), fullPage: true }); }
    await pop.close();
    return html;
  };
  const login = async (u, p) => {
    await page.fill('input[placeholder="اسم المستخدم"]', u);
    await page.fill('input[placeholder="كلمة المرور"]', p);
    await page.click('button:has-text("دخول")');
  };

  await page.goto(base);
  await page.waitForFunction(() => window.Alpine && document.body._x_dataStack);

  await step('ضبط إعدادات Firebase', async () => {
    // لا توجد قاعدة بيانات مدمجة هنا: زر «إعدادات الاتصال» يظهر في شاشة الدخول (مع المدمجة يختفي — خطوة لاحقة)
    await page.click('button:has-text("إعدادات الاتصال")');
    await page.fill('textarea[x-model="apiForm.fbText"]', JSON.stringify(CONFIG));
    await page.click('button:has-text("اختبار")');
    await page.waitForSelector('text=تم الاتصال بنجاح', { timeout: 20000 });
    await shot('f01-connection');
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).last().click();
    const s = await app(() => ({ cfg: !!localStorage.getItem('school_fb_config'), c: document.body._x_dataStack[0].connected }));
    assert(s.cfg && s.c, JSON.stringify(s));
  });

  await step('أول دخول ينشئ حساب المدير', async () => {
    await login('admin', 'secret1');
    await page.waitForSelector('text=لا يوجد حساب مدير بعد', { timeout: 15000 });
    await page.locator('button', { hasText: /^نعم$/ }).click();
    await page.waitForSelector('header', { timeout: 20000 });
    await synced();
    const u = await app(() => document.body._x_dataStack[0].user);
    assert(u.role === 'admin' && u.username === 'admin', JSON.stringify(u));
  });

  await step('بيانات تجريبية + توليد الجدول وحفظه', async () => {
    // أول مرة على قاعدة فارغة: معالج الإعداد (0 من 5) يبدأ ببيانات المدرسة، وفيه رابط البيانات التجريبية
    await page.waitForSelector('[data-wiz]', { state: 'visible' });
    const w = await app(() => { const a = document.body._x_dataStack[0]; return { cur: a.wizCur, done: a.wizDone, n: document.querySelectorAll('[data-wiz-step]').length, bar: document.querySelector('[data-wiz-bar] > div').style.width }; });
    assert(w.cur === 'school' && w.done === 0 && w.n === 5 && w.bar === '0%', JSON.stringify(w));
    await shot('w01-setup-wizard');
    await page.click('text=أو جرّب ببيانات تجريبية');
    await page.click('button:has-text("تأكيد")');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 20000 });
    await tab('الجدول');
    await page.click('button:has-text("توليد تلقائي")');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForSelector('text=تم توزيع 192 من 192 حصة', { timeout: 30000 });
    // لا مادة متفرقة في نفس اليوم (حصتان لنفس المادة دائماً متتاليتان)، والتوليد تم في الخلفية
    const q = await app(() => {
      const a = document.body._x_dataStack[0], g = {};
      a.tt.forEach(e => { const k = e.classId + e.subjectId + '|' + e.day; (g[k] = g[k] || []).push(e.period); });
      const split = Object.values(g).filter(l => { l.sort((x, y) => x - y); return l.length > 1 && l[l.length - 1] - l[0] !== l.length - 1; }).length;
      return { split, stat: a.genModal.result.stats.splits, pairsBox: !document.querySelector('[data-gen-pairs]') };
    });
    assert(q.split === 0 && q.stat === 0 && q.pairsBox, JSON.stringify(q));
    await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
    await idle();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { tt: a.data.Timetable.length, dirty: a.ttDirty }; });
    assert(s.tt === 192 && !s.dirty, JSON.stringify(s));
    await shot('f02-timetable');
  });

  await step('تعديل يدوي: تبديل حصتين وتثبيت', async () => {
    const cells = page.locator('button.tt-cell');
    // التبديل الذي ينشئ تعارضاً للمعلم يُرفض: نختار خانة في نفس اليوم لا تنشئ تعارضاً
    const j = await app(() => {
      const a = document.body._x_dataStack[0], c = a.ttClass, x = a.cellAt(c, 0, 0);
      const free = (e, d, p) => !e || (!a.teacherCells(e.teacherId, d, p).some(o => o.classId !== c) && !a.isUnavailable(a.teacherById(e.teacherId), d, p));
      for (let d = 0; d < a.days.length; d++) for (let p = 0; p < a.periodsPerDay; p++) {
        if (!d && !p) continue;
        const y = a.cellAt(c, d, p);
        if (y && y.teacherId !== x.teacherId && free(x, d, p) && free(y, 0, 0)) return d * a.periodsPerDay + p;
      }
      return -1;
    });
    assert(j > 0, 'no valid swap target');
    await cells.nth(0).click();
    await page.click('button:has-text("تبديل")');
    await cells.nth(j).click();
    assert(await app(() => document.body._x_dataStack[0].ttDirty), 'dirty after swap');
    assert((await app(() => document.body._x_dataStack[0].ttConflicts)) === 0, 'swap made no conflict');
    await cells.nth(0).click();
    await page.locator('.fixed button', { hasText: 'تثبيت' }).click();
    await app(() => { document.body._x_dataStack[0].cellModal.show = false; });
    await page.click('button:has-text("حفظ الجدول")');
    await idle();
    const n = await app(() => document.body._x_dataStack[0].data.Timetable.filter(r => r.Locked === 'نعم').length);
    assert(n === 1, 'locked saved ' + n);
  });

  await step('مشاكل الجدول: كشف التعارض والخانات المخالفة ← إصلاح تلقائي ← إكمال الناقص', async () => {
    const prep = await app(() => {
      const a = document.body._x_dataStack[0];
      const tt = a.tt.map(e => Object.assign({}, e));
      let made = false;   // تبديل مباشر (بدون حماية الواجهة) يصنع تعارضاً لمعلم
      for (const x of tt) {
        if (made || x.locked) continue;
        for (const z of tt) {
          if (z === x || z.classId !== x.classId || z.locked) continue;
          if (tt.some(o => o.teacherId === x.teacherId && o.day === z.day && o.period === z.period && o.classId !== x.classId)) {
            const d = x.day, p = x.period; x.day = z.day; x.period = z.period; z.day = d; z.period = p; made = true; break;
          }
        }
      }
      const c0 = tt.find(e => !e.locked);
      tt.push(Object.assign({}, c0, { period: 99 }));                       // خارج الحصص
      tt.push(Object.assign({}, c0, { assignmentId: 'ASG-GONE' }));           // بند محذوف + مكررة في نفس الخانة
      tt.splice(tt.findIndex(e => !e.locked && e.classId !== c0.classId), 1);  // حصة ناقصة
      a.tt = tt; a.ttDirty = true; a.reindexTT();
      return { made, conf: a.ttConflicts, list: a.ttIssueList.map(x => x.k) };
    });
    assert(prep.made && prep.conf >= 4 && ['teacher', 'range', 'orphan', 'class'].every(k => prep.list.includes(k)), JSON.stringify(prep));
    await page.waitForSelector('[data-tt-issues]', { state: 'visible' });
    // سبب التعارض يظهر داخل الخانة
    const red = await app(() => { const a = document.body._x_dataStack[0]; const e = a.tt.find(x => a.cellIssues(x).includes('teacher')); a.ttMode = 'class'; a.ttClass = e.classId; return { d: e.day, p: e.period, c: e.classId }; });
    await app(r => { document.body._x_dataStack[0].clickCell(r.c, r.d, r.p); }, red);
    await page.waitForSelector('[data-cell-issue]:has-text("عنده حصة أخرى")', { state: 'visible' });
    await shot('f02b-tt-conflict');
    await app(() => { document.body._x_dataStack[0].cellModal.show = false; });
    await page.click('[data-tt-fix]');
    const s1 = await app(() => { const a = document.body._x_dataStack[0]; return { conf: a.ttConflicts, miss: a.ttMissingTotal, locked: a.tt.filter(e => e.locked).length }; });
    assert(s1.conf === 0 && s1.miss >= 2 && s1.locked === 1, JSON.stringify(s1));
    const keep = await app(() => document.body._x_dataStack[0].tt.map(e => e.classId + '|' + e.day + '|' + e.period + '|' + e.assignmentId));
    await page.click('[data-tt-fill]');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForFunction(() => !!document.body._x_dataStack[0].genModal.result, null, { timeout: 30000 });
    const s2 = await app(() => { const a = document.body._x_dataStack[0]; return { n: a.tt.length, conf: a.ttConflicts, un: a.genModal.result.unplaced.reduce((s, u) => s + u.count, 0), locked: a.tt.filter(e => e.locked).length, keys: a.tt.map(e => e.classId + '|' + e.day + '|' + e.period + '|' + e.assignmentId) }; });
    assert(s2.conf === 0 && s2.n + s2.un === 192 && s2.locked === 1, JSON.stringify(Object.assign({}, s2, { keys: 0 })));
    assert(keep.every(k => s2.keys.includes(k)), 'existing cells kept in place');
    await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
    await idle();
    const s3 = await app(() => { const a = document.body._x_dataStack[0]; return { tt: a.data.Timetable.length, dirty: a.ttDirty, locked: a.data.Timetable.filter(r => r.Locked === 'نعم').length }; });
    assert(s3.tt === s2.n && !s3.dirty && s3.locked === 1, JSON.stringify(s3));
    // تغيير معلم بند في الخطة ← الجدول المحفوظ يتبعه تلقائياً (لا معلم قديم في الجدول)
    const ch = await app(async () => {
      const a = document.body._x_dataStack[0];
      const asg = a.data.Assignments.find(x => x.Teacher_ID && a.data.Timetable.some(r => r.Assignment_ID === x.ID));
      const other = a.data.Teachers.find(t => t.ID !== asg.Teacher_ID);
      await a.run('saveAssignment', Object.assign({}, asg, { Teacher_ID: other.ID }), 'ok');
      return { id: asg.ID, t: other.ID, orig: asg.Teacher_ID };
    });
    await idle();
    const s4 = await app(c => { const a = document.body._x_dataStack[0]; return { db: a.data.Timetable.filter(r => r.Assignment_ID === c.id).every(r => r.Teacher_ID === c.t), ui: a.tt.filter(e => e.assignmentId === c.id).every(e => e.teacherId === c.t) }; }, ch);
    assert(s4.db && s4.ui, JSON.stringify(s4));
    await app(async c => { const a = document.body._x_dataStack[0]; await a.run('saveAssignment', Object.assign({}, a.data.Assignments.find(x => x.ID === c.id), { Teacher_ID: c.orig }), 'ok'); }, ch);
    await idle();
    assert(await app(c => document.body._x_dataStack[0].data.Timetable.filter(r => r.Assignment_ID === c.id).every(r => r.Teacher_ID === c.orig), ch), 'reverted');
  });

  await step('الرئيسية للمدير: الحصة الحالية في كل الفصول مع السابقة والتالية', async () => {
    await tab('الرئيسية');
    await page.evaluate(() => {
      const a = document.body._x_dataStack[0];
      const row = a.data.Settings.find(r => r.Key === 'Period_Times');
      if (row) row.Value = '8:00,8:45,9:30,10:15,11:00,11:45,12:30'; else a.data.Settings.push({ Key: 'Period_Times', Value: '8:00,8:45,9:30,10:15,11:00,11:45,12:30' });
      const t = new Date(); t.setDate(t.getDate() + ((7 - t.getDay()) % 7)); t.setHours(9, 40, 0, 0); a.clock = t.getTime(); // يوم الأحد 9:40
    });
    await page.waitForSelector('#nowBoard', { state: 'visible' });
    const check = () => page.evaluate(() => {
      const a = document.body._x_dataStack[0], b = a.nowBoard;
      const ok = b.rows.every(r => { const t = a.data.Timetable.find(x => x.Class_ID === r.c.ID && +x.Day === b.d && +x.Period === b.p); return t ? r.e && r.e.subjectId === t.Subject_ID && r.e.teacherId === t.Teacher_ID : !r.e; });
      return { p: b.p, d: b.d, status: b.status, rows: b.rows.length, classes: a.classes.length, ok, cards: document.querySelectorAll('#nowBoard .grid > button').length };
    });
    let b = await check();
    assert(b.p === 2 && b.d === 0 && b.status === 'الآن' && b.rows === b.classes && b.cards === b.classes && b.ok, JSON.stringify(b));
    await shot('f12-now-board');
    await page.click('#nowBoard button:has-text("التالية")');
    b = await check();
    assert(b.p === 3 && b.status === 'لم تبدأ' && b.ok, JSON.stringify(b));
    await page.click('#nowBoard button:has-text("السابقة")');
    await page.click('#nowBoard button:has-text("السابقة")');
    b = await check();
    assert(b.p === 1 && b.status === 'انتهت' && b.ok, JSON.stringify(b));
    await page.click('#nowBoard button:has-text("الآن")');
    b = await check();
    assert(b.p === 2 && b.status === 'الآن', JSON.stringify(b));
    await page.evaluate(() => { const a = document.body._x_dataStack[0]; a.nowSel = { d: 0, p: 0 }; a.moveNow(-1); });
    b = await check();
    assert(b.p === 0 && b.d === 0, 'no move before first period ' + JSON.stringify(b));
    await page.evaluate(() => { const a = document.body._x_dataStack[0]; a.nowSel = { d: 0, p: a.periodsPerDay - 1 }; a.moveNow(1); });
    b = await check();
    assert(b.p === 0 && b.d === 1, 'next day ' + JSON.stringify(b));
    await page.evaluate(() => { document.body._x_dataStack[0].nowSel = { d: null, p: null }; });
  });

  await step('تسجيل الحضور (حفظ فوري ثم إرسال)', async () => {
    await tab('الحضور');
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(0).locator('button:has-text("غائب")').click();
    await cards.nth(1).locator('button:has-text("متأخر")').click();
    await page.click('button:has-text("حفظ الحضور")');
    await sent();
    const r = await app(() => document.body._x_dataStack[0].data.Attendance.map(x => [x.Absent, x.Late, x._pending ? 1 : 0]));
    assert(JSON.stringify(r) === '[[1,1,0]]', JSON.stringify(r));
  });

  await step('هروب طالب أثناء اليوم (تعديل نفس اليوم)', async () => {
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(2).locator('button:has-text("هروب")').click();
    await cards.nth(4).locator('button:has-text("خروج بإذن")').click();
    assert(await cards.nth(2).locator('a[href^="https://wa.me/"]').isVisible(), 'whatsapp link for escape');
    await page.click('button:has-text("حفظ الحضور")');
    await sent();
    const r = await app(() => document.body._x_dataStack[0].data.Attendance.map(x => [x.Absent, x.Late, x.Escaped, x.Permitted]));
    assert(JSON.stringify(r) === '[[1,1,1,1]]', JSON.stringify(r));
    await shot('f03-attendance');
    // حضور المعلمين: لا يوجد زر هروب
    await page.locator('.seg:visible button', { hasText: /^\s*المعلمين\s*$/ }).click();
    assert(!(await page.locator('button:has-text("هروب"):visible').count()), 'no escape for teachers');
    await page.locator('.seg:visible button', { hasText: 'الطلاب' }).click();
  });

  await step('إعادة الفتح: من الذاكرة المحلية ثم مزامنة بلا تغييرات', async () => {
    await page.waitForTimeout(600);
    const tt0 = await app(() => document.body._x_dataStack[0].data.Timetable.length);
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 3000 });
    await synced();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { att: a.data.Attendance.length, tt: a.data.Timetable.length, user: a.user.username }; });
    // 192 خانة (أو أقل بحصة لم تُوزَّع في خطوة «إكمال الناقص»): نفس ما قبل إعادة الفتح
    assert(s.att === 1 && s.tt === tt0 && tt0 >= 191 && s.user === 'admin', JSON.stringify(s));
  });

  await step('طريقة المزامنة: يدوي لا يجلب عند الفتح', async () => {
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'الإعدادات' }).click();
    await page.click('[data-sec-head="sync"]');
    await page.locator('button', { hasText: 'يدوي فقط' }).click();
    const before = await app(() => Date.now());
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 3000 });
    await page.waitForTimeout(1500);
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { mode: a.syncMode, last: a.lastSync, syncing: a.syncing }; });
    assert(s.mode === 'manual' && s.last > 0 && s.last < before && !s.syncing, 'no fetch on open: ' + JSON.stringify(s));
    await page.click('header button:has(.fa-sync)');
    await page.waitForFunction(b => document.body._x_dataStack[0].lastSync > b, before, { timeout: 15000 });
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'الإعدادات' }).click();
    await page.click('[data-sec-head="sync"]');
    await page.locator('button', { hasText: 'عند فتح التطبيق' }).click();
    await shot('f04-sync-mode');
  });

  await step('بدون إنترنت: الحفظ في الطابور ثم الإرسال عند عودة الاتصال', async () => {
    await tab('الحضور');
    await ctx.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(3).locator('button:has-text("غائب")').click();
    await page.click('button:has-text("حفظ الحضور")');
    await page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return a.outbox.length === 1 && !a.flushing; });
    let s = await app(() => { const a = document.body._x_dataStack[0]; return { pend: a.data.Attendance.filter(r => r._pending).length, absent: a.data.Attendance[0].Absent }; });
    assert(s.pend === 1 && s.absent === 2, JSON.stringify(s));
    await shot('f04-offline');
    await ctx.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await sent();
    s = await app(() => { const a = document.body._x_dataStack[0]; return { n: a.outbox.length, pend: a.data.Attendance.filter(r => r._pending).length }; });
    assert(s.n === 0 && s.pend === 0, JSON.stringify(s));
  });

  await step('إضافة طالب', async () => {
    await tab('الطلاب');
    await page.locator('button:has(.fa-plus)').first().click();
    await page.locator('.fixed:visible input[type=text]').first().fill('يوسف محمد أحمد');
    await page.locator('.fixed:visible input[type=tel]').fill('01098765432');
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).click();
    await idle();
    const st = await app(() => document.body._x_dataStack[0].data.Students.find(s => s.Name === 'يوسف محمد أحمد'));
    assert(st && st.Guardian_Phone === '01098765432', JSON.stringify(st));
  });

  await step('امتحان ورصد درجات', async () => {
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("التقييمات")');
    await page.click('button:has-text("امتحان / تقييم جديد")');
    const m = page.locator('.fixed:visible');
    await m.locator('input[type=text]').first().fill('اختبار نوفمبر');
    await m.locator('select').nth(1).selectOption({ index: 1 });
    await page.click('button:has-text("حفظ ورصد الدرجات")');
    await idle();
    const inputs = page.locator('.fixed:visible input[inputmode=decimal]');
    await inputs.nth(0).fill('18');
    await inputs.nth(1).fill('7');
    await page.locator('.fixed:visible button', { hasText: /^غ$/ }).nth(2).click();
    await page.click('button:has-text("حفظ الدرجات")');
    await sent();
    const sc = await app(() => Object.values(document.body._x_dataStack[0].data.Exams[0]._scores));
    if (!sc.length) console.log(JSON.stringify(await app(() => document.body._x_dataStack[0].data.Exams.map(e => Object.assign({}, e)))));
    assert(JSON.stringify(sc.sort()) === JSON.stringify([18, 7, 'غ'].sort()), JSON.stringify(sc));
  });

  await step('شهادة فردية: بحث عن طالب وطباعة شهادة مزخرفة', async () => {
    await page.evaluate(() => { const a = document.body._x_dataStack[0]; Object.assign(a.settingsForm, { Governorate: 'القاهرة', Edu_Admin: 'شرق مدينة نصر', Principal_Name: 'أ/ محمد علي' }); return a.saveSettings(); });
    await idle();
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("شهادات الفترات")');
    const st = await page.evaluate(() => { const a = document.body._x_dataStack[0]; const x = a.data.Exams[0]; const id = Object.keys(x._scores)[0]; const s = a.data.Students.find(r => r.ID === id); a.cardForm.term = ''; return { name: s.Name, code: s.Code }; });
    await page.fill('input[placeholder^="ابحث باسم الطالب"]', st.name);
    const rows = page.locator('div.py-2:has(button:has-text("طباعة الشهادة"))');
    assert(await rows.count() >= 1, 'search result');
    const [pop] = await Promise.all([page.waitForEvent('popup'), rows.first().locator("button:has-text(\"طباعة الشهادة\")").click()]);
    await pop.waitForLoadState();
    const html = await pop.content();
    assert(html.includes(st.name) && html.includes('شهادة نتيجة الطالب') && html.includes('الترتيب'), 'certificate content');
    assert(html.includes('محافظة القاهرة — إدارة شرق مدينة نصر التعليمية') && html.includes('أ/ محمد علي'), 'school info on certificate');
    if (SHOTS) { await pop.setViewportSize({ width: 794, height: 1123 }); await pop.emulateMedia({ media: 'print' }); await pop.screenshot({ path: path.join(SHOTS, 'f10-period-certificate.png'), fullPage: true }); }
    await pop.close();
    await page.fill('input[placeholder^="ابحث باسم الطالب"]', 'لا يوجد اسم كهذا');
    assert(await rows.count() === 0, 'no match');
    await page.fill('input[placeholder^="ابحث باسم الطالب"]', '');
  });

  await step('مصروفات حكومية: سدد / معفي بسبب / الكل سدد', async () => {
    await tab('المصروفات');
    const D = () => page.evaluate(() => document.body._x_dataStack[0]);
    const rows = page.locator('.card:has(button:text-is("معفي"))');
    await rows.nth(0).locator('button:text-is("سدد")').click();
    await idle();
    await rows.nth(1).locator('button:text-is("معفي")').click();
    await page.click('.fixed:visible button:text-is("حفظ")');
    let c = await page.evaluate(() => { const a = document.body._x_dataStack[0]; return Object.assign({}, a.feeCounts); });
    assert(c['معفي'] === 0, 'exempt needs reason ' + JSON.stringify(c));
    await page.locator('.fixed:visible input[list=exemptReasons]').fill('يتيم');
    await page.click('.fixed:visible button:text-is("حفظ")');
    await idle();
    c = await page.evaluate(() => Object.assign({}, document.body._x_dataStack[0].feeCounts));
    assert(c['سدد'] === 1 && c['معفي'] === 1, JSON.stringify(c));
    const cls = await page.evaluate(() => { const a = document.body._x_dataStack[0]; a.finClass = a.data.Students.find(s => s.Fee_Status === 'معفي').Class_ID; return a.feeBase.length; });
    await page.click('button:has-text("كل من لم يسدد")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    c = await page.evaluate(() => Object.assign({}, document.body._x_dataStack[0].feeCounts));
    assert(c['معفي'] === 1 && c['لم يسدد'] === 0 && c['سدد'] === cls - 1, JSON.stringify(c) + ' ' + cls);
    await shot('f10-gov-fees');
    const note = await page.evaluate(() => document.body._x_dataStack[0].data.Students.find(s => s.Fee_Status === 'معفي').Fee_Note);
    assert(note === 'يتيم', note);
    await page.evaluate(() => { const a = document.body._x_dataStack[0]; a.finClass = ''; a.settingsForm.Fees_Mode = 'private'; return a.saveSettings(); });
    await idle();
    assert(!(await page.evaluate(() => document.body._x_dataStack[0].isGovFees)), 'private mode');
  });

  await step('تحصيل مصروفات (مدرسة خاصة)', async () => {
    await tab('المالية');
    await page.locator('table button:has-text("تحصيل")').first().click();
    await page.locator('.fixed:visible input[type=number]').fill('1500');
    await page.click('button:has-text("تسجيل الدفعة")');
    await sent();
    await page.locator('.fixed:visible button', { hasText: /^\s*لا\s*$/ }).click();
    const paid = await app(() => document.body._x_dataStack[0].finStats.collected);
    assert(paid === 1500, 'paid ' + paid);
  });

  await step('أرشفة: العام الحالي فقط والأقدم عند الطلب', async () => {
    // سجل قديم يُكتب مباشرة عبر الخادم (كأنه من جهاز آخر)
    await app(async () => {
      const a = document.body._x_dataStack[0];
      const f = await a.fb();
      const r = await f.call('saveAttendance', { Date: '2023-03-01', Kind: 'طلاب', Class_ID: a.data.Classes[2].ID, Records: {} }, { versions: {}, cache: a.serverData() });
      if (!r.success) throw new Error(r.error);
    });
    await app(() => document.body._x_dataStack[0].fetchData());
    await page.waitForFunction(() => !document.body._x_dataStack[0].syncing);
    const has = await app(() => document.body._x_dataStack[0].data.Attendance.some(r => r.Date === '2023-03-01'));
    assert(!has, 'old record not loaded');
    await app(() => { document.body._x_dataStack[0].rep.from = '2023-01-01'; });
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Attendance.some(r => r.Date === '2023-03-01'), null, { timeout: 15000 });
  });

  let XLSX = null;
  try { XLSX = require('xlsx'); } catch (e) { try { XLSX = require(path.join(LIBS || '', 'node_modules/xlsx')); } catch (e2) {} }
  if (XLSX) await step('تنزيل نموذج Excel واستيراده', async () => {
    await tab('الإدارة');
    await page.click('button:has-text("استيراد Excel")');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("نموذج فارغ")')]);
    const tpl = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
    assert(JSON.stringify(tpl.SheetNames) === JSON.stringify(['تعليمات', 'المواد', 'المعلمين', 'الفصول', 'الطلاب', 'خطة الحصص', 'بنود الرسوم', 'الدرجات', 'الحضور', 'المدفوعات', 'المصروفات']), tpl.SheetNames.join());
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("بالبيانات الحالية")')]);
    const full = XLSX.read(fs.readFileSync(await dl2.path()), { type: 'buffer' });
    const stuRows = XLSX.utils.sheet_to_json(full.Sheets['الطلاب']).filter(r => r['اسم الطالب *']);
    assert(stuRows.length === 73, 'exported students ' + stuRows.length);
    const sheetLen = n => XLSX.utils.sheet_to_json(full.Sheets[n], { header: 1 }).slice(1).filter(r => r.some(v => v !== '')).length;
    const want = await app(() => { const a = document.body._x_dataStack[0]; return [a.data.Exams.reduce((n, x) => n + a.classStudents(x.Class_ID, true).length, 0), a.data.Attendance.reduce((n, r) => n + Object.keys(JSON.parse(r.Records || '{}')).length, 0), a.data.FeePayments.length, a.data.Assignments.length]; });
    const got = ['الدرجات', 'الحضور', 'المدفوعات', 'خطة الحصص'].map(sheetLen);
    assert(JSON.stringify(got) === JSON.stringify(want) && want[1] >= 4 && want[2] === 1, 'export sizes ' + got + ' / ' + want);
    // نسخة كاملة ← رفعها كما هي: بدون أخطاء، والمدفوعات لا تتكرر
    await page.setInputFiles('.fixed:visible input[type=file]', await dl2.path());
    await page.waitForSelector('text=راجع ثم استورد');
    const round = await app(() => document.body._x_dataStack[0].xls.sections.map(s => [s.key, s.added, s.errors.length, s.skipped]));
    assert(round.every(r => r[1] === 0 && r[2] === 0) && round.find(r => r[0] === 'payments')[3] === 1, 'round trip ' + JSON.stringify(round));
    await shot('f07-excel-roundtrip');
    const wb = XLSX.utils.book_new();
    const add = (name, aoa) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
    add('المواد', [['اسم المادة *', 'ملاحظات'], ['فلسفة', ''], ['لغة عربية', 'محدثة']]);
    add('المعلمين', [['اسم المعلم *', 'التخصص', 'الهاتف', 'أقصى حصص في اليوم'], ['معلم إكسل', 'فلسفة', 1098765432, 4]]);
    add('الفصول', [['اسم الفصل *', 'الصف / المرحلة', 'الشعبة', 'الغرفة', 'رائد الفصل (اسم المعلم)'], ['رابع أ', 'الصف الرابع', 'أ', 201, 'معلم إكسل']]);
    add('الطلاب', [['كود الطالب', 'اسم الطالب *', 'الفصل *', 'النوع', 'تاريخ الميلاد', 'هاتف ولي الأمر'],
      ['', 'سارة إكسل', 'رابع أ', 'بنت', new Date(Date.UTC(2016, 4, 7)), '01155556666'],
      ['1', 'طالب منقول', 'رابع أ', '', '', ''],
      ['', 'خطأ', 'فصل مجهول', '', '', '']]);
    add('الدرجات', [['اسم الامتحان *', 'الفصل *', 'المادة *', 'الترم', 'تاريخ الامتحان', 'الدرجة النهائية', 'درجة النجاح', 'كود الطالب', 'اسم الطالب', 'الدرجة'],
      ['شفوي', 'رابع أ', 'فلسفة', 'الترم الأول', '2026-11-10', 10, '', '', 'سارة إكسل', 9],
      ['شفوي', 'رابع أ', 'فلسفة', 'الترم الأول', '', '', '', '', 'طالب منقول', 'غ']]);
    add('الحضور', [['التاريخ *', 'الفصل *', 'كود الطالب', 'الاسم *', 'الحالة *'], ['10/11/2026', 'رابع أ', '', 'سارة إكسل', 'هروب'], ['2026-11-10', 'رابع أ', '', 'غير موجود', 'غائب']]);
    const file = path.join(require('os').tmpdir(), 'school-import-test.xlsx');
    XLSX.writeFile(wb, file);
    await page.setInputFiles('.fixed:visible input[type=file]', file);
    await page.waitForSelector('text=راجع ثم استورد');
    const secs = await app(() => document.body._x_dataStack[0].xls.sections.map(s => [s.key, s.added, s.updated, s.errors.length]));
    assert(JSON.stringify(secs) === JSON.stringify([['subjects', 1, 1, 0], ['teachers', 1, 0, 0], ['classes', 1, 0, 0], ['students', 1, 1, 1], ['exams', 1, 0, 0], ['attendance', 1, 0, 1]]), JSON.stringify(secs));
    await shot('f08-excel-preview');
    await page.click('button:has-text("استيراد 9 صف")');
    await idle();
    const r = await app(() => {
      const a = document.body._x_dataStack[0];
      const c = a.data.Classes.find(x => x.Name === 'رابع أ');
      const t = a.data.Teachers.find(x => x.Name === 'معلم إكسل');
      const s = a.data.Students.find(x => x.Name === 'سارة إكسل');
      const m = a.data.Students.find(x => String(x.Code) === '1');
      return { phone: t && t.Phone, home: c && c.Homeroom_Teacher_ID === t.ID, s: s && [s.Gender, s.Birth_Date, s.Guardian_Phone, s.Class_ID === c.ID], moved: m && [m.Name, m.Class_ID === c.ID], show: a.xls.show };
    });
    assert(JSON.stringify(r) === JSON.stringify({ phone: '01098765432', home: true, s: ['أنثى', '2016-05-07', '01155556666', true], moved: ['طالب منقول', true], show: false }), JSON.stringify(r));
    const g = await app(() => {
      const a = document.body._x_dataStack[0];
      const x = a.data.Exams.find(e => e.Name === 'شفوي');
      const at = a.data.Attendance.find(e => e.Date === '2026-11-10');
      return { scores: x && Object.values(x._scores).sort(), max: x && x.Max_Score, esc: at && at.Escaped };
    });
    assert(JSON.stringify(g) === JSON.stringify({ scores: [9, 'غ'], max: 10, esc: 1 }), JSON.stringify(g));
  });

  if (XLSX) await step('رصد درجات امتحان من ملف Excel', async () => {
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("التقييمات")');
    await page.locator('div.card', { hasText: 'اختبار نوفمبر' }).locator('button:has-text("رصد الدرجات")').first().click();
    await page.waitForSelector('text=رفع الدرجات من Excel');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("كشف Excel")')]);
    const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    assert(aoa[0][2] === 'الدرجة (من 20)' && aoa.length > 5, JSON.stringify(aoa.slice(0, 2)));
    aoa[1][2] = 15; aoa[2][2] = 'غائب'; aoa[3][2] = 30;
    aoa.push(['', 'طالب غريب', 10]);
    const out = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(aoa), 'الدرجات');
    const file = path.join(require('os').tmpdir(), 'school-scores-test.xlsx');
    XLSX.writeFile(out, file);
    await page.setInputFiles('.fixed:visible input[type=file]', file);
    await page.waitForSelector('text=تمت تعبئة');
    const t = await app(() => document.body._x_dataStack[0].toast.message);
    assert(/لم يُعرف طالبه/.test(t) && /غير صحيحة/.test(t), t);
    await shot('f09-scores-excel');
    const codes = [aoa[1][0], aoa[2][0], aoa[3][0]].map(String);
    // الدرجة الخاطئة تمنع الحفظ حتى تُصحح
    await page.evaluate(c => { const a = document.body._x_dataStack[0]; const s = a.data.Students.find(x => String(x.Code) === c); a.scores = Object.assign({}, a.scores, { [s.ID]: '12' }); }, codes[2]);
    await page.click('button:has-text("حفظ الدرجات")');
    await sent();
    const got = await page.evaluate(cs => { const a = document.body._x_dataStack[0]; const x = a.data.Exams.find(e => e.Name === 'اختبار نوفمبر'); return cs.map(c => x._scores[a.data.Students.find(s => String(s.Code) === c).ID]); }, codes);
    assert(JSON.stringify(got) === JSON.stringify([15, 'غ', 12]), JSON.stringify(got));
  });

  await step('الاحتياط: توزيع حصص معلم غائب', async () => {
    await tab('الحضور');
    await page.click('.seg button:text-is("الاحتياط")');
    const info = await D(() => {
      const a = document.body._x_dataStack[0];
      // أقرب يوم دراسة من اليوم
      const d = new Date();
      for (let i = 0; i < 7; i++) { const k = a.dateKey(d); if (a.days.includes(a.dayName(k))) break; d.setDate(d.getDate() + 1); }
      a.subState.date = a.dateKey(d); a.loadSubs();
      const di = a.subDayIndex;
      const t = a.teachers.find(t => a.dayLoad(t.ID, di) >= 3);
      return { date: a.subState.date, tid: t.ID, load: a.dayLoad(t.ID, di) };
    });
    await page.locator('button.chip', { hasText: await D(() => { const a = document.body._x_dataStack[0]; return a.teacherName(a.teachers.find(t => a.dayLoad(t.ID, a.subDayIndex) >= 3).ID); }) }).first().click();
    let st = await D(() => document.body._x_dataStack[0].subState.items.length);
    assert(st === info.load, 'items ' + st + ' vs load ' + info.load);
    await page.click('button:has-text("توزيع تلقائي")');
    const chk = await D(() => {
      const a = document.body._x_dataStack[0], di = a.subDayIndex;
      const its = a.subState.items;
      const busy = its.filter(it => it.Sub_Teacher_ID && (a.ttIndex.t[it.Sub_Teacher_ID + '|' + di + '|' + it.Period] || []).length).length;
      const subs = its.map(it => it.Sub_Teacher_ID).filter(Boolean);
      return { all: its.every(it => it.Sub_Teacher_ID), busy, distinct: new Set(subs).size, n: subs.length };
    });
    assert(chk.all && chk.busy === 0 && chk.distinct === chk.n, JSON.stringify(chk)); // كل حصة لمعلم مختلف فاضٍ
    await page.click('button:has-text("حفظ الاحتياط")');
    await idle();
    const saved = await D(() => document.body._x_dataStack[0].data.Substitutes.length);
    assert(saved === info.load, 'saved ' + saved);
    assert(!(await D(() => document.body._x_dataStack[0].subState.dirty)), 'not dirty after save');
    // غياب البديل يُسجَّل لاحقاً (جهاز آخر/الحضور) → الاحتياط يتحدث: يصبح غائباً ويُلغى كبديل وتظهر حصصه
    const subT = await app(async () => {
      const a = document.body._x_dataStack[0], t = a.subState.items[0].Sub_Teacher_ID;
      await a.run('saveAttendance', { Date: a.subState.date, Kind: 'معلمين', Records: { [t]: 'غ' } }, 'ok');
      return t;
    });
    await sent();
    const r2 = await app(t => { const a = document.body._x_dataStack[0]; return { absent: a.subState.absent.includes(t), still: a.subState.items.some(x => x.Sub_Teacher_ID === t), own: a.subState.items.filter(x => x.Absent_Teacher_ID === t).length, load: a.dayLoad(t, a.subDayIndex) }; }, subT);
    assert(r2.absent && !r2.still && r2.own === r2.load, JSON.stringify(r2));
    const del = await app(async () => { const a = document.body._x_dataStack[0]; return !!(await a.run('deleteAttendance', { id: 'ATT-' + a.subState.date + '-TEACHERS' }, 'ok')); });
    await idle();
    assert(del, 'teacher attendance removed');
    await D(() => document.body._x_dataStack[0].loadSubs());
    const html = await printed(() => page.locator('button:has-text("طباعة"):visible').first().click(), 'f13-substitutes');
    assert(html.includes('جدول الاحتياط') && html.includes('المعلم البديل'), 'subs print');
    await shot('f14-subs-screen');
  });

  await step('إنذارات الغياب: الاستحقاق والإصدار وعدم التكرار', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; Object.assign(a.settingsForm, { Warn_Levels: '1, 2, 3' }); return a.saveSettings(); });
    await idle();
    await page.click('.seg button:text-is("الإنذارات")');
    const due = await D(() => document.body._x_dataStack[0].warnDue.map(x => ({ n: x.n, level: x.level })));
    assert(due.length >= 1 && due.every(x => x.level === Math.min(x.n, 3) || x.level === 1), JSON.stringify(due));
    const name = await D(() => document.body._x_dataStack[0].warnDue[0].s.Name);
    const html = await printed(() => page.locator('.card:has(button:text-is("إصدار"))').first().locator('button:text-is("إصدار")').click(), 'f15-warning');
    assert(html.includes('إنذار غياب الأول') && html.includes(name) && html.includes('إقرار استلام'), 'warning letter');
    const w = await D(() => ({ n: document.body._x_dataStack[0].data.Warnings.length }));
    assert(w.n === 1, JSON.stringify(w));
    const stillLevel1 = await D(() => { const a = document.body._x_dataStack[0], sid = a.data.Warnings[0].Student_ID; const x = a.warnDue.find(x => x.s.ID === sid); return x ? x.level : 0; });
    assert(stillLevel1 !== 1, 'level 1 not due again');
  });

  await step('أعمال السنة بالأوزان وتحليل النتائج', async () => {
    const r = await D(async () => {
      const a = document.body._x_dataStack[0];
      const x = a.data.Exams[0];
      const studs = a.classStudents(x.Class_ID);
      const sc = {}; studs.forEach((s, i) => { sc[s.ID] = i % 2 ? 10 : 6; });
      await a.run('saveExam', { Name: 'سلوك الترم', Category: 'مواظبة وسلوك', Class_ID: x.Class_ID, Subject_ID: x.Subject_ID, Term: x.Term, Date: x.Date, Max_Score: 10, Pass_Score: 5, Scores: JSON.stringify(sc) });
      Object.assign(a.settingsForm.weights, { 'امتحان': 80, 'مواظبة وسلوك': 20 });
      await a.saveSettings();
      return { cls: x.Class_ID, sub: x.Subject_ID, sid: Object.keys(x._scores)[0] };
    });
    await idle();
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("أعمال السنة")');
    const cw = await D(() => {
      const a = document.body._x_dataStack[0], x = a.data.Exams[0];
      a.cwForm = { classId: x.Class_ID, subjectId: x.Subject_ID, term: '' };
      const sh = a.courseworkSheet, s = a.studentById(Object.keys(x._scores).find(k => x._scores[k] !== 'غ'));
      const row = sh.rows.find(r => r.s.ID === s.ID), rc = a.reportCard(s, '').rows.find(r => r.subjectId === x.Subject_ID);
      const exPct = x._scores[s.ID] / x.Max_Score, behav = a.data.Exams.find(e => e.Name === 'سلوك الترم')._scores[s.ID] / 10;
      return { cats: sh.cats, pct: row.pct, expected: Math.round((0.8 * exPct + 0.2 * behav) * 1000) / 10, rcMax: rc.max, rcScore: rc.score, weighted: sh.weighted };
    });
    assert(cw.cats.join() === 'امتحان,مواظبة وسلوك' && cw.weighted && cw.pct === cw.expected && cw.rcMax === 100 && cw.rcScore === cw.expected, JSON.stringify(cw));
    const html = await printed(() => page.click('button:has-text("طباعة كشف أعمال السنة")'));
    assert(html.includes('كشف أعمال السنة') && html.includes('80%'), 'coursework print');
    const an = await D(() => { const a = document.body._x_dataStack[0].analytics; return a && { c: a.byClass.length, s: a.bySubject.length, t: a.byTeacher.length }; });
    assert(an && an.c >= 1 && an.s >= 1 && an.t >= 1, JSON.stringify(an));
    await shot('f16-analysis');
    const h2 = await printed(() => page.click('button:has-text("طباعة التحليل")'));
    assert(h2.includes('تحليل النتائج') && h2.includes('المعلمون'), 'analysis print');
    // الرجوع للجمع العادي حتى لا تتأثر الخطوات التالية
    await D(() => { const a = document.body._x_dataStack[0]; a.settingsForm.weights = {}; return a.saveSettings(); });
    await idle();
  });

  await step('الكنترول: المواد ← أرقام الجلوس واللجان ← الرصد وشيت Excel ← النتيجة والاعتماد ← الشهادات والكشوف', async () => {
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("لوحة الكنترول")');
    await page.waitForSelector('#ctlDash', { state: 'visible' });
    const g0 = await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetSession('mid'); return { g: a.cg, n: a.ctlGradeStudents(a.cg).length, subs: a.subjects.length }; });
    assert(g0.g && g0.n > 5 && g0.subs >= 3, JSON.stringify(g0));
    await shot('f27-control-dash');
    // 1) المواد: 3 مواد، الثالثة لا تضاف للمجموع
    await page.click('#ctlNav button:has-text("المواد والدرجات")');
    await page.waitForSelector('#ctlSetupSave', { state: 'visible' });
    await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetup.list.forEach((x, i) => { x.on = i < 3; x.max = 50; x.pass = 25; x.total = i < 2; x.date = '2027-01-1' + i; x.time = '9 - 11'; }); });
    await shot('f28-control-setup');
    await page.click('#ctlSetupSave');
    await idle(); await sent();
    const cfg = await D(() => { const a = document.body._x_dataStack[0]; return a.ctlSubjects.map(x => [x.max, x.pass, x.total]); });
    assert(JSON.stringify(cfg) === '[[50,25,1],[50,25,1],[50,25,0]]', JSON.stringify(cfg));
    // 2) أرقام الجلوس: 5 طلاب في اللجنة
    await page.click('#ctlNav button:has-text("اللجان والجلوس")');
    await page.locator('[data-seat="size"]').fill('5');
    await page.locator('[data-seat="start"]').fill('1001');
    await page.locator('[data-seat="com"]').fill('1');
    await page.click('#ctlSeatRun');
    await idle(); await sent();
    const se = await D(() => { const a = document.body._x_dataStack[0], r = a.ctlRes.rows, s = r.map(x => x.seat).sort((p, q) => p - q);
      return { n: r.length, seated: r.filter(x => x.seat).length, first: s[0], last: s[s.length - 1], coms: a.ctlCommittees.length, sorted: r.slice().sort((p, q) => p.seat - q.seat).every((x, i, l) => !i || a.byName(l[i - 1].s, x.s) <= 0) }; });
    assert(se.seated === g0.n && se.first === 1001 && se.last === 1000 + g0.n && se.coms === Math.ceil(g0.n / 5) && se.sorted, JSON.stringify(se));
    await page.locator('#ctlSeats input[placeholder="المكان"]').first().fill('معمل العلوم');
    await page.click('#ctlSeats button:has-text("حفظ الأماكن")');
    await idle(); await sent();
    const cm = await printed(() => page.click('#ctlSeats button:has-text("كشوف اللجان")'), 'f17-committees');
    assert(cm.includes('معمل العلوم') && cm.includes('1001'), 'committees print');
    const cards = await printed(() => page.click('#ctlSeats button:has-text("ملصقات الجلوس")'), 'f17-seat-cards');
    assert((cards.match(/class="sc"/g) || []).length === g0.n, 'seat cards');
    // كروت الامتحانات: 3 في كل ورقة A4، وفي كل كارت جدول امتحانات الطالب
    const ex = await printed(() => page.click('[data-exam-cards]'), 'f17c-exam-cards');
    const nSub = await D(() => document.body._x_dataStack[0].ctlSubjects.length);
    const nCards = (ex.match(/class="ec"/g) || []).length, nPages = (ex.match(/class="pg"/g) || []).length;
    assert(nCards === g0.n && nPages === Math.ceil(g0.n / 3) && ex.includes('كارت امتحان') && ex.includes('1001') && ex.includes('معمل العلوم') && (ex.match(/<tr>/g) || []).length === g0.n * (nSub + 2), 'exam cards ' + JSON.stringify({ nCards, nPages, nSub }));
    // لا شيء مقطوع من الكارت مهما زاد عدد المواد (11 مادة كما في المدارس الحكومية)
    for (const n of [nSub, 11, 14]) {
      const [pop] = await Promise.all([page.waitForEvent('popup'), D(n => {
        const a = document.body._x_dataStack[0], l = a.ctlSubjects, r = a.ctlRes.rows, o = a.ctlExamCards;
        const many = Array.from({ length: n }, (_, i) => l[i % l.length]);
        const gov = 'محافظة الجيزة — إدارة الصف التعليمية';
        o.call(new Proxy(a, { get: (t, k) => k === 'ctlSubjects' ? many : k === 'govLine' ? gov : t[k] }));
      }, n)]);
      await pop.waitForLoadState();
      await pop.setViewportSize({ width: 794, height: 1123 });
      if (process.env.CAIRO_DIR) { const b = w => require('fs').readFileSync(path.join(process.env.CAIRO_DIR, 'cairo-arabic-' + w + '-normal.woff2')).toString('base64'); await pop.addStyleTag({ content: [700, 900].map(w => `@font-face{font-family:Cairo;font-weight:${w};src:url(data:font/woff2;base64,${b(w)})}`).join('') }); await pop.evaluate(() => document.fonts.ready); }
      const cut = await pop.evaluate(() => [...document.querySelectorAll('.ec')].filter(c => { const box = c.querySelector('.in').getBoundingClientRect(); return [...c.querySelectorAll('.in *')].some(x => x.getBoundingClientRect().bottom > box.bottom - 4) || c.querySelector('table').getBoundingClientRect().bottom > c.querySelector('.sg').getBoundingClientRect().top + 1 || c.querySelector('.rl').getBoundingClientRect().top < c.querySelectorAll('.kv')[1].getBoundingClientRect().bottom; }).length);
      if (SHOTS) { await pop.screenshot({ path: path.join(SHOTS, 'f17c-cards-' + n + '.png') }); }
      await pop.close();
      assert(!cut, 'exam card clipped with ' + n + ' subjects: ' + cut);
    }
    const tm = await D(() => { const a = document.body._x_dataStack[0]; return [a.ctlExamTime('8:30 - 11'), a.ctlExamTime('9 - 10:30'), a.ctlExamTime('12 - 1')]; });
    assert(tm[0].from === '8:30' && tm[0].to === '11:00' && tm[0].dur === 'ساعتان ونصف' && tm[1].dur === 'ساعة ونصف' && tm[2].to === '13:00' && tm[2].dur === 'ساعة', JSON.stringify(tm));
    // معاينة Excel قبل التنزيل (وحتى لو لا توجد بيانات)
    await D(() => { window.SCHOOL_XLSX_PREVIEW = true; });
    await page.click('[data-xlsx="ctlExamCards"]');
    await page.waitForSelector('[data-xp] [data-xp-view] table', { state: 'visible', timeout: 20000 });
    assert(/كارت امتحان/.test(await page.textContent('[data-xp-view]')) && /كروت الامتحانات/.test(await page.textContent('[data-xp-name]')), 'xlsx preview');
    await shot('f17d-xlsx-preview');
    const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-xp-dl]')]);
    await page.waitForSelector('[data-xp]', { state: 'hidden' });
    const xm = await D(() => document.body._x_dataStack[0].toast.message);
    assert(/كروت الامتحانات\.xlsx/.test(xm) && require('fs').readFileSync(await xdl.path()).slice(0, 2).toString() === 'PK', 'preview download ' + xm);
    await D(() => { const a = document.body._x_dataStack[0]; return a.toXlsx(() => a.notify('لا توجد بيانات', 'error')); });
    await page.waitForSelector('[data-xp] [data-xp-empty]', { state: 'visible' });
    assert(await page.isDisabled('[data-xp-dl]'), 'empty preview: no download');
    await page.click('[data-xp] button:text-is("إغلاق")');
    await D(() => { window.SCHOOL_XLSX_PREVIEW = false; });
    // لجان منفصلة بنين/بنات (إعادة توزيع بتأكيد)
    await page.click('#seatGender button:has-text("بنين وبنات منفصلة")');
    await page.click('#ctlSeatRun');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle(); await sent();
    const sep = await D(() => { const a = document.body._x_dataStack[0]; return { pure: a.ctlCommittees.every(c => c.type === 'مشتركة' || c.list.every(r => (c.type === 'بنين' ? 'ذكر' : c.type === 'بنات' ? 'أنثى' : '') === r.gender)), types: [...new Set(a.ctlCommittees.map(c => c.type))], n: a.ctlRes.stats.seated }; });
    assert(sep.pure && sep.n === g0.n && sep.types.length >= 2, JSON.stringify(sep));
    await shot('f17b-committees-gender');
    // طالب جديد بعد التوزيع ← "إضافة الجدد" بدون تغيير الأرقام القديمة
    const before = await D(async () => { const a = document.body._x_dataStack[0], s = a.ctlRes.rows[0].s; const old = {}; a.ctlRes.rows.forEach(r => { old[r.id] = r.seat; });
      await a.run('saveStudent', { Name: 'طالب الكنترول الجديد', Class_ID: s.Class_ID, Gender: 'ذكر' }); return old; });
    await idle(); await sent();
    await page.click('#ctlSeatNew');
    await idle(); await sent();
    const nw = await D(old => { const a = document.body._x_dataStack[0], r = a.ctlRes.rows; const n = r.find(x => x.name === 'طالب الكنترول الجديد');
      return { seat: n && n.seat, max: Math.max(...Object.values(old)), same: r.filter(x => old[x.id]).every(x => x.seat === old[x.id]), un: a.ctlRes.stats.unseated }; }, before);
    assert(nw.seat === nw.max + 1 && nw.same && nw.un === 0, JSON.stringify(nw));
    await shot('f17c-control-seats');
    // 3) الرصد اليدوي (الحفظ التلقائي له اختبار مستقل)
    await D(() => document.body._x_dataStack[0].setCtlAuto(false));
    await page.click('#ctlNav button:has-text("الرصد")');
    await page.waitForSelector('#ctlEntryList input[data-sid]');
    const inp = page.locator('#ctlEntryList input[data-sid]');
    await inp.nth(0).fill('45'); await inp.nth(1).fill('٢٠'); await inp.nth(2).fill('70');
    assert(await D(() => document.body._x_dataStack[0].ctlChanges.bad) === 1, 'bad value flagged');
    await inp.nth(2).fill('');
    await page.locator('#ctlEntryList button', { hasText: /^غ$/ }).nth(2).click();
    assert(await D(() => document.body._x_dataStack[0].ctlChanges.n) === 3, 'changes');
    await page.click('#ctlEntrySave');
    await idle(); await sent();
    const m1 = await D(() => { const a = document.body._x_dataStack[0], sub = a.ctl.subject, rows = a.ctlEntryRows.slice(0, 3); return rows.map(r => a.ctlScoresOf('mid')[sub][r.id]); });
    assert(JSON.stringify(m1) === '[45,20,"غ"]', JSON.stringify(m1));
    // شيت Excel: تنزيل، ملء كل المواد، رفع، مراجعة، حفظ
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ctlXlsDown')]);
    const aoa = XLSX.utils.sheet_to_json(XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' }).Sheets[XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' }).SheetNames[0]], { header: 1, defval: '' });
    const h = aoa.findIndex(r => r[0] === 'رقم الجلوس');
    assert(h > 0 && aoa[h].length === 7 && aoa.length - h - 1 === g0.n + 1 && aoa[h + 1][4] === 45, JSON.stringify(aoa[h]) + JSON.stringify(aoa[h + 1]));
    for (let i = h + 1; i < aoa.length; i++) for (let j = 4; j < 7; j++) if (aoa[i][j] === '') aoa[i][j] = 15 + ((i * 7 + j * 3) % 35);
    aoa[h + 4][5] = 99;                         // خطأ: أكبر من العظمى
    aoa[h + 5][6] = 'غائب';
    aoa.push([99999, '', 'طالب غير موجود', '', 30, 30, 30]);
    const out = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(aoa), 'رصد');
    const file = path.join(require('os').tmpdir(), 'ctl-entry-test.xlsx'); XLSX.writeFile(out, file);
    await page.setInputFiles('#ctlXlsUp', file);
    await page.waitForFunction(() => document.body._x_dataStack[0].ctl.upload);
    const up = await D(() => { const a = document.body._x_dataStack[0]; return { u: a.ctl.upload, ch: a.ctlChanges.n, bad: a.ctlChanges.bad }; });
    assert(up.u.unknown === 1 && up.u.bad.length === 1 && up.bad === 1 && up.u.cols === 3, JSON.stringify(up));
    await shot('f09-control-entry-excel');
    await D(() => { const a = document.body._x_dataStack[0]; Object.keys(a.entry.map).forEach(sub => Object.keys(a.entry.map[sub]).forEach(id => { if (a.ctlBad(sub, a.entry.map[sub][id])) a.entry.map[sub][id] = '22'; })); });
    await page.click('#ctlEntrySave');
    await idle(); await sent();
    const st = await D(() => { const s = document.body._x_dataStack[0].ctlRes.stats; return { entry: s.entry, done: s.done, n: s.students, pass: s.pass, fail: s.fail }; });
    assert(st.entry === 100 && st.done === st.n && st.pass + st.fail === st.n && st.fail >= 1, JSON.stringify(st));
    // 4) النتيجة: المجموع بدون المادة الثالثة، الترتيب، التصدير، الاعتماد
    await page.click('#ctlNav button:has-text("النتيجة")');
    await page.waitForSelector('#ctlResult tbody tr');
    const chk = await D(() => { const a = document.body._x_dataStack[0], R = a.ctlRes, subs = R.subs;
      return R.rows.every(r => r.max === 100 && r.total === subs.filter(s => s.total).reduce((t, s) => t + r.cells[s.id].score, 0) && r.status === (r.fails ? 'دون المستوى' : 'ناجح'))
        && R.ranked.every((r, i, l) => !i || l[i - 1].pct >= r.pct); });
    assert(chk, 'totals/status/rank');
    assert(await page.locator('#ctlResult tbody tr').count() === g0.n + 1, 'result rows');
    await shot('f28-control-sheet');
    const [x1] = await Promise.all([page.waitForEvent('download'), page.click('#ctlResult button:has-text("Excel")')]);
    const ExcelJS = require(path.join(LIBS || '', 'node_modules/exceljs'));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await x1.path());
    const ws = wb.worksheets[0];
    assert(ws && ws.views[0].rightToLeft, 'rtl sheet');
    let hr = 0; ws.eachRow((r, i) => { if (!hr && r.values.includes('اسم الطالب')) hr = i; });
    const nameCol = hr && ws.getRow(hr).values.indexOf('اسم الطالب');
    let n = 0; for (let i = hr + 1; i <= ws.rowCount; i++) if (ws.getRow(i).getCell(nameCol).value && i <= hr + g0.n + 1) n++;
    assert(hr && n === g0.n + 1, 'xlsx rows ' + n);
    const [p1] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#ctlResult button:has-text("PDF")')]);
    const pdf = fs.readFileSync(await p1.path());
    assert(pdf.slice(0, 4).toString() === '%PDF' && pdf.length > 20000, 'pdf ' + pdf.length);
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'f29-sheet.pdf'), pdf);
    const html = await printed(() => page.click('#ctlResult button:has-text("طباعة")'), 'f30-sheet-print');
    assert(html.includes('1001') && html.includes('دون المستوى'), 'result print');
    await page.click('#ctlLock');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle(); await sent();
    assert(await D(() => !!document.body._x_dataStack[0].ctlCfg.locked), 'locked');
    const denied = await D(() => { const a = document.body._x_dataStack[0]; return a.run('saveControlScores', { Year: a.ctlYear, Session: 'mid', Grade: a.cg, Scores: { [a.ctlSubjects[0].id]: { [a.ctlRes.rows[0].id]: '1' } } }); });
    assert(!denied, 'scores locked');
    await page.click('#ctlNav button:has-text("الرصد")');
    assert(await page.locator('#ctlEntryList input[data-sid]').first().isDisabled(), 'entry disabled after lock');
    // الأوائل والراسبون
    await page.click('#ctlNav button:has-text("الأوائل")');
    const top = await D(() => document.body._x_dataStack[0].ctlTop.map(r => r.pct));
    assert(top.length >= 3 && top.every((v, i) => !i || v <= top[i - 1]), JSON.stringify(top));
    await shot('f31-control-top');
    await page.click('#ctlNav button:has-text("الراسبون")');
    const fl = await D(() => { const a = document.body._x_dataStack[0]; return { list: a.ctlFails.length, cells: a.ctlRes.rows.reduce((t, r) => t + r.fails, 0), stu: a.ctlFailStudents }; });
    assert(fl.list === fl.cells && fl.stu === st.fail, JSON.stringify(fl));
    await shot('f32-control-fail');
    // 5) الشهادات
    await page.click('#ctlNav button:has-text("الشهادات")');
    await page.waitForSelector('#ctlCertPass', { state: 'visible' });
    const passName = await D(() => { const a = document.body._x_dataStack[0]; return a.ctlCertRows.find(r => r.status === 'ناجح').name; });
    const ch = await printed(() => page.click('#ctlCertPass'), 'f11-certificate');
    assert(ch.includes(passName) && (ch.match(/class="cp"/g) || []).length === await D(() => { const a = document.body._x_dataStack[0]; return a.ctlCertRows.filter(r => r.status === 'ناجح').length; }), 'certificates');
    const hon = await printed(() => page.click('#ctlCerts button:has-text("شهادات التفوق")'), 'f11b-honor');
    assert(hon.includes('تفوق'), 'honor');
    const nt = await printed(() => page.click('#ctlCerts button:has-text("إشعارات الراسبين")'), 'f11c-notice');
    assert(nt.includes('ولي الأمر'), 'notice');
    // 6) كل الكشوف
    await page.click('#ctlNav button:has-text("الكشوف")');
    const [x2] = await Promise.all([page.waitForEvent('download'), page.click('[data-export="stats-xlsx"]')]);
    const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.readFile(await x2.path());
    assert(wb2.worksheets.length >= 2, wb2.worksheets.map(w => w.name).join());
    const [p2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-export="blank-pdf"]')]);
    assert(fs.readFileSync(await p2.path()).slice(0, 4).toString() === '%PDF', 'blank pdf');
    for (const k of ['absent', 'entry', 'seats', 'comSummary', 'timetable']) {
      const t = await printed(() => page.click('[data-export="' + k + '-print"]'));
      assert(t.includes('rp-t') && t.length > 1500, 'report ' + k);
    }
    await shot('f33-control-exports');
    // آخر العام بمجموع الترمين ثم الدور الثاني لمن رسب
    const fin = await D(async () => {
      const a = document.body._x_dataStack[0], g = a.cg;
      const subs = a.ctlSubjectsOf(g, 'mid').map(x => ({ id: x.id, max: 50, pass: 25, total: x.total }));
      await a.run('saveControl', { Year: a.ctlYear, Session: 'final', Grade: g, Subjects: subs, Combine: true });
      const rows = a.ctlResultOf(g, 'final').rows, sc = {};
      subs.forEach((x, j) => { sc[x.id] = {}; rows.forEach((r, i) => { sc[x.id][r.id] = i === 0 && j === 0 ? 0 : 30; }); });
      await a.run('saveControlScores', { Year: a.ctlYear, Session: 'final', Grade: g, Scores: sc });
      a.ctlSetSession('final');
      const R = a.ctlRes, r0 = R.rows[0], s0 = subs[0].id;
      const midSc = a.ctlScoresOf('mid')[s0][r0.id];
      return { max: r0.cells[s0].max, pass: r0.cells[s0].pass, score: r0.cells[s0].score, mid: midSc, st: r0.status, okl: R.okLabel };
    });
    assert(fin.max === 100 && fin.pass === 50 && fin.score === (fin.mid === 'غ' ? 0 : fin.mid) && fin.okl === 'ناجح', JSON.stringify(fin));
    await idle(); await sent();
    const sec = await D(() => { const a = document.body._x_dataStack[0]; const f = a.ctlRes.rows.filter(r => r.status === 'دور ثان').map(r => r.id).sort(); a.ctlSetSession('second'); const s = a.ctlRes.rows.map(r => r.id).sort();
      return { f: f.length, same: JSON.stringify(f) === JSON.stringify(s), onlyFailed: a.ctlRes.rows.every(r => r.subs.length >= 1 && r.subs.every(id => a.ctlResultOf(a.cg, 'final').rows.find(x => x.id === r.id).cells[id].fail)) }; });
    assert(sec.f >= 1 && sec.same && sec.onlyFailed, JSON.stringify(sec));
    await page.click('#ctlNav button:has-text("لوحة الكنترول")');
    await shot('f34-control-second');
    await D(() => document.body._x_dataStack[0].ctlSetSession('mid'));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal overflow');
  });

  if (XLSX) await step('شيت الكنترول الكامل (Excel): كل الصفوف في ملف ← تعديل ← مراجعة بالأخطاء لكل صف ← حفظ، والدور الثاني', async () => {
    await page.click('#ctlNav button:has-text("لوحة الكنترول")');
    await page.waitForSelector('#ctlBookCard', { state: 'visible' });
    const G = await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetSession('mid'); const g = a.grades;
      return { g, locked: !!a.ctlCfgOf(g[0], 'mid').locked, sub0: a.ctlSubjectsOf(g[0], 'mid').map(x => x.name), n0: a.ctlResultOf(g[0], 'mid').rows.length, n1: a.ctlResultOf(g[1], 'mid').rows.length, c1: a.ctlSubjectsOf(g[1], 'mid').length }; });
    assert(G.g.length >= 3 && G.locked && G.sub0.length === 3 && G.n1 > 5 && !G.c1, JSON.stringify(G));
    const [g0, g1, g2] = G.g;
    const book = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#ctlBookDown')]); return fs.readFileSync(await d.path()); };
    const rows = (w, n) => XLSX.utils.sheet_to_json(w.Sheets[n], { header: 1, raw: true, defval: '' });
    const upload = async (w, name) => {
      const file = path.join(require('os').tmpdir(), name + '.xlsx'); XLSX.writeFile(w, file);
      await D(() => { document.body._x_dataStack[0].ctlBook.show = false; });
      await page.setInputFiles('#ctlBookUp', file);
      await page.waitForFunction(() => document.body._x_dataStack[0].ctlBook.show);
      // Alpine يُظهر عناصر x-show في الإطار التالي؛ ننتظر ظهور النافذة فعلاً قبل فحص محتواها
      await page.waitForSelector('#ctlBookModal', { state: 'visible' });
      return D(() => JSON.parse(JSON.stringify(document.body._x_dataStack[0].ctlBook)));
    };
    const saveBook = async () => { await page.click('#ctlBookSave'); await page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.ctlBook.show && !a.loading; }, null, { timeout: 30000 }); };
    // 1) التنزيل: تعليمات، الصفوف، المواد، اللجان، ورقة لكل صف، وبيانات تعريف مخفية
    const buf = await book(), wb = XLSX.read(buf, { type: 'buffer' });
    assert(['تعليمات', 'الصفوف', 'المواد والدرجات', 'اللجان'].concat(G.g).every(n => wb.SheetNames.includes(n)) && wb.Workbook.Sheets[wb.SheetNames.indexOf('ctl_meta')].Hidden, wb.SheetNames.join());
    const s0 = rows(wb, g0), h0 = s0.findIndex(r => r[2] === 'الكود');
    assert(s0[h0 + 1][0] === 'النهاية العظمى' && s0.length - h0 - 3 === G.n0 && G.sub0.every(x => s0[h0].includes(x)), JSON.stringify(s0[h0]));
    const subs = rows(wb, 'المواد والدرجات'), sh = subs.findIndex(r => r[0] === 'الصف الدراسي');
    const s1 = subs.filter((r, i) => i > sh && r[0] === g1).slice(0, 2).map(r => r.slice());
    assert(subs.filter(r => r[0] === g0).length === 3 && s1.length === 2 && /مقترحة/.test(s1[0][7]), JSON.stringify(subs.slice(sh, sh + 6)));
    // 2) رفع نفس الملف: لا تغييرات، والصفوف غير المعدة تظهر بموادها المقترحة بدون علامة (لا تُحفظ إلا باختيارها)
    const same = await upload(wb, 'ctl-book-same');
    assert(!same.errors.length && same.grades.length === G.g.length - 1 && same.grades.every(x => x.onlySuggested && !x.on && x.add.length) && await page.locator('[data-book-same]').isVisible() && await page.locator('#ctlBookSave').isDisabled(), JSON.stringify(same));
    // 3) الصف الأول (معتمد) عُدّلت فيه درجة ← خطأ له فقط — الصف الثاني: مادتان + أرقام جلوس ولجان ومكان + درجات (واحدة خاطئة) — الصف الثالث بلا مواد ← لا يتغير
    s1[0][2] = 40; s1[0][3] = 20;
    const editBook = bad => {
      const w = XLSX.read(buf, { type: 'buffer' });
      w.Sheets['المواد والدرجات'] = XLSX.utils.aoa_to_sheet(subs.slice(0, sh + 1).concat(subs.filter((r, i) => i > sh && r[0] === g0), s1));
      const a = rows(w, g1), h = a.findIndex(r => r[2] === 'الكود'), j0 = a[h].indexOf(s1[0][1]), j1 = a[h].indexOf(s1[1][1]);
      a.slice(h + 3).forEach((r, i) => { r[0] = 2001 + i; r[1] = 21 + Math.floor(i / 15); r[j0] = bad && i === 3 ? 999 : 20 + (i % 21); r[j1] = i === 1 ? 'غائب' : String(30 + (i % 20)).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]); });
      w.Sheets[g1] = XLSX.utils.aoa_to_sheet(a);
      const c = rows(w, 'اللجان'); c.push([21, g1, '', 'المكتبة']); w.Sheets['اللجان'] = XLSX.utils.aoa_to_sheet(c);
      if (bad) { const z = rows(w, g0), hz = z.findIndex(r => r[2] === 'الكود'); z[hz + 3][5] = z[hz + 3][5] === 1 ? 2 : 1; w.Sheets[g0] = XLSX.utils.aoa_to_sheet(z); }
      return w;
    };
    const bad = await upload(editBook(true), 'ctl-book-bad');
    const b0 = bad.grades.find(x => x.g === g0), b1 = bad.grades.find(x => x.g === g1);
    assert(!bad.errors.length && b0 && /معتمدة/.test(b0.errors.join()) && b1 && b1.errors.length === 1 && /999/.test(b1.errors[0]) && !bad.grades.some(x => x.g === g2), JSON.stringify(bad));
    assert(await page.locator('#ctlBookSave').isDisabled() && await page.locator(`[data-book-grade="${g0}"] input[type=checkbox]`).isDisabled(), 'grades with errors cannot be saved');
    await shot('f35-control-book-errors');
    const good = await upload(editBook(false), 'ctl-book-ok');
    const k1 = good.grades.find(x => x.g === g1);
    assert(good.grades.length === 1 && !good.errors.length && !k1.errors.length && k1.add.length === 2 && k1.seats === G.n1 && k1.rooms === 1 && k1.scores === 2 * G.n1, JSON.stringify(good));
    await shot('f35-control-book-review');
    await saveBook();
    const sv = await D(g => { const a = document.body._x_dataStack[0], c = a.ctlCfgOf(g, 'mid'), R = a.ctlResultOf(g, 'mid');
      return { maxes: c.subjects.map(x => x.max), seated: R.stats.seated, room: (c.com.rooms || {})[21], entry: R.stats.entry, absent: R.rows.filter(r => Object.values(r.cells).some(x => x.absent)).length, coms: Object.keys(c.seats).map(k => c.seats[k][1]).filter((v, i, l) => l.indexOf(v) === i).sort().join() }; }, g1);
    assert(JSON.stringify(sv.maxes) === '[40,' + s1[1][2] + ']' && sv.seated === G.n1 && sv.room === 'المكتبة' && sv.entry === 100 && sv.absent === 1 && sv.coms === [...new Set(Array.from({ length: G.n1 }, (_, i) => 21 + Math.floor(i / 15)))].join(), JSON.stringify(sv));
    // نفس الملف بعد الحفظ: لا تغييرات
    const again = await upload(editBook(false), 'ctl-book-again');
    assert(!again.grades.length && !again.errors.length, JSON.stringify(again));
    await D(() => { document.body._x_dataStack[0].ctlBook.show = false; });
    // 4) الدور الثاني: طلاب «دور ثان» فقط، والخانة خارج مواد الرسوب خطأ
    await D(() => document.body._x_dataStack[0].ctlSetSession('second'));
    const sec = await D(g => { const a = document.body._x_dataStack[0]; return { rows: a.ctlResultOf(g, 'second').rows.map(r => ({ code: String(r.code), subs: r.subs.map(id => a.subjectName(id)) })) }; }, g0);
    assert(sec.rows.length >= 1, 'second students');
    const buf2 = await book(), wb2 = XLSX.read(buf2, { type: 'buffer' });
    assert(!wb2.SheetNames.includes('المواد والدرجات') && wb2.SheetNames.includes(g0), wb2.SheetNames.join());
    const mk2 = wrong => {
      const w = XLSX.read(buf2, { type: 'buffer' }), a = rows(w, g0), h = a.findIndex(r => r[2] === 'الكود');
      let left = wrong ? 1 : 0;
      a.slice(h + 3).forEach(r => { const st = sec.rows.find(x => x.code === String(r[2])); a[h].forEach((hd, j) => { if (j < 5 || !hd) return; if (st.subs.includes(hd)) r[j] = Math.ceil(+a[h + 1][j] * 0.7); else if (left) { r[j] = 1; left--; } }); });
      w.Sheets[g0] = XLSX.utils.aoa_to_sheet(a);
      return w;
    };
    const need = sec.rows.reduce((t, x) => t + x.subs.length, 0), cols = rows(wb2, g0)[3].filter(Boolean).length - 5;
    if (need < sec.rows.length * cols) { const w = await upload(mk2(true), 'ctl-book-sec-bad'); assert(/ليس له دور ثان/.test(w.grades[0].errors.join()), JSON.stringify(w)); }
    const okS = await upload(mk2(false), 'ctl-book-sec');
    assert(okS.grades.length === 1 && okS.grades[0].scores === need && !okS.grades[0].errors.length, JSON.stringify(okS));
    await saveBook();
    const done2 = await D(g => { const R = document.body._x_dataStack[0].ctlResultOf(g, 'second'); return { entry: R.stats.entry, pass: R.stats.pass, n: R.rows.length }; }, g0);
    assert(done2.entry === 100 && done2.pass === done2.n, JSON.stringify(done2));
    await D(() => document.body._x_dataStack[0].ctlSetSession('mid'));
  });

  await step('الكنترول: مسار الخطوات بحالة كل خطوة + الرصد لكل فصل + فلتر الفصول بالنسب', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetSession('mid'); a.openCtl('dash'); });
    await page.waitForSelector('[data-ctl-path]', { state: 'visible' });
    const p0 = await D(() => {
      const a = document.body._x_dataStack[0], o = a.ctlOverview.find(x => x.g === a.cg);
      return { steps: [...document.querySelectorAll('[data-ctl-step]')].map(e => e.dataset.ctlStep + ':' + e.dataset.st), tools: [...document.querySelectorAll('[data-ctl-tools] button')].map(e => e.textContent.trim()), o };
    });
    assert(JSON.stringify(p0.steps.map(x => x.split(':')[0])) === JSON.stringify(['setup', 'seats', 'entry', 'result', 'certs']), JSON.stringify(p0));
    assert(p0.steps[0] === 'setup:' + (p0.o.subs ? 'ok' : 'info') && p0.steps[2] === 'entry:' + (p0.o.entry >= 100 ? 'ok' : 'info') && p0.steps[3] === 'result:' + (p0.o.locked ? 'ok' : p0.o.entry >= 100 ? 'info' : 'off'), JSON.stringify(p0));
    assert(['لوحة الكنترول', 'الأوائل', 'الراسبون', 'الكشوف', 'التقييمات', 'أعمال السنة', 'شهادات الفترات'].every(t => p0.tools.includes(t)), JSON.stringify(p0.tools));
    // الرصد لكل فصل في اللوحة = نفس حساب الدرجات
    const c0 = await D(() => {
      const a = document.body._x_dataStack[0], rows = a.ctlRes.rows, by = {};
      rows.forEach(r => { const k = String(r.classId || ''); by[k] = by[k] || [0, 0]; by[k][0] += r.entered; by[k][1] += r.need; });
      const exp = Object.keys(by).filter(k => by[k][1]).map(k => k + ':' + Math.round(by[k][0] / by[k][1] * 100)).sort();
      const got = a.ctlClassProgress().map(x => x.id + ':' + x.pct).sort();
      return { exp, got, shown: document.querySelectorAll('[data-ctl-class]').length };
    });
    assert(c0.exp.length && JSON.stringify(c0.exp) === JSON.stringify(c0.got) && c0.shown === c0.got.length, JSON.stringify(c0));
    await shot('n07-control-path');
    // الضغط على فصل يفتح الرصد على طلابه فقط، والنسبة تتغير مع الكتابة قبل الحفظ
    const cls = await D(() => document.body._x_dataStack[0].ctlClassProgress()[0].id);
    await page.click('[data-ctl-class="' + cls + '"]');
    await page.waitForSelector('[data-ctl-cls-progress]', { state: 'visible' });
    const e0 = await D(cls => { const a = document.body._x_dataStack[0]; return { view: a.ctl.view, cls: a.ctl.cls, only: a.ctlEntryRows.every(r => String(r.classId) === cls), n: a.ctlEntryRows.length, chip: !!document.querySelector('[data-cls-chip="' + cls + '"].bg-slate-700') }; }, cls);
    assert(e0.view === 'entry' && e0.cls === cls && e0.only && e0.n > 0 && e0.chip, JSON.stringify(e0));
    const e1 = await D(cls => {
      const a = document.body._x_dataStack[0], sub = a.ctl.subject, m = a.entry.map[sub], before = a.ctlClassProgress(sub).find(x => x.id === cls);
      const r = a.ctlEntryRows.find(x => String(m[x.id]).trim() !== '') || a.ctlEntryRows[0], old = m[r.id];
      m[r.id] = String(old).trim() === '' ? '1' : '';
      const after = a.ctlClassProgress(sub).find(x => x.id === cls);
      m[r.id] = old;
      return { b: before.done, a: after.done, dir: String(old).trim() === '' ? 1 : -1 };
    }, cls);
    assert(e1.a - e1.b === e1.dir, JSON.stringify(e1));
    await page.click('[data-ctl-cls-progress] button:has-text("كل الفصول")');
    assert(await D(() => document.body._x_dataStack[0].ctl.cls) === '', 'all classes');
    await D(() => document.body._x_dataStack[0].ctlGo('dash'));
  });

  await step('بطاقة الطالب بالباركود والتسجيل بالمسح', async () => {
    await tab('الطلاب');
    await page.locator('select[x-model="stuClass"]').selectOption({ index: 1 });
    const n = await D(() => document.body._x_dataStack[0].filteredStudents.length);
    await page.click('[data-stu-out-btn]');
    const html = await printed(() => page.click('button[title^="طباعة بطاقات الطلاب"]'), 'f18-id-cards');
    assert((html.match(/<svg/g) || []).length >= n && (html.match(/class="idc"/g) || []).length === n, 'id cards ' + n);
    const r = await D(() => {
      const a = document.body._x_dataStack[0];
      a.attForm.kind = 'طلاب'; a.attForm.classId = a.classes[0].ID; a.attForm.date = a.today(); a.loadAttForm(); a.markAll('غ');
      const s = a.classStudents(a.classes[0].ID)[0], other = a.classStudents(a.classes[1].ID)[0];
      const ok1 = a.scanHit(a.studentLink(s)), present = !a.attMarks[s.ID];
      const ok2 = a.scanHit(String(other.Code)), absentOther = a.attMarks[other.ID] === undefined;
      const ok3 = a.scanHit('غير موجود');
      a.loadAttForm();
      return { ok1, present, ok2, ok3, count: a.scan.count };
    });
    assert(r.ok1 && r.present && !r.ok2 && !r.ok3 && r.count === 1, JSON.stringify(r));
    // رابط البطاقة يفتح ملف الطالب
    const code = await D(() => document.body._x_dataStack[0].activeStudents[3].Code);
    await page.evaluate(c => { location.hash = '#s=' + c; }, code);
    await page.waitForFunction(c => { const a = document.body._x_dataStack[0]; return a.profile.show && a.profileStudent.Code === c; }, code);
    await D(() => { document.body._x_dataStack[0].profile.show = false; });
  });

  await step('إفادة قيد ونقل طالب وإلغاء النقل', async () => {
    const s = await D(() => { const a = document.body._x_dataStack[0], s = a.activeStudents[5]; a.openProfile(s); return { id: s.ID, name: s.Name }; });
    await page.click('button:has-text("إفادة قيد")');
    await page.fill('input[x-model="enroll.to"]', 'التأمينات');
    const html = await printed(() => page.click('.fixed:visible button:text-is("طباعة")'), 'f19-enrollment');
    assert(html.includes('إفادة قيد') && html.includes(s.name) && html.includes('التأمينات'), 'enrollment');
    await page.click('button:has-text("نقل الطالب")');
    await page.fill('input[x-model="trf.To"]', 'مدرسة النور');
    await page.click('.fixed:visible button:text-is("نقل")');
    await idle();
    const file = await printed(() => page.click('.fixed:visible button:text-is("نعم")'));
    assert(file.includes('بيان حالة طالب') && file.includes('مدرسة النور'), 'transfer file');
    let st = await D(() => { const a = document.body._x_dataStack[0]; const x = a.data.Students.find(x => x.ID === a.profile.id || x.Name === a.profileStudent.Name); return [x.Status, x.Transfer_To]; });
    assert(st[0] === 'منقول' && st[1] === 'مدرسة النور', JSON.stringify(st));
    await page.click('button:has-text("إلغاء النقل")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    st = await D(() => document.body._x_dataStack[0].profileStudent.Status);
    assert(st === 'نشط', st);
    await D(() => { document.body._x_dataStack[0].profile.show = false; });
  });

  await step('النصاب والإشراف اليومي', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.settingsForm.Default_Quota = 20; return a.saveSettings(); });
    await idle();
    await tab('الجدول');
    await page.click('.seg button:text-is("النصاب")');
    const q = await D(() => { const a = document.body._x_dataStack[0], s = a.quotaSummary; return { sum: s['زيادة'] + s['عجز'] + s['مكتمل'] + s['غير محدد'], n: a.teachers.length, undef: s['غير محدد'], over: a.quotaRows.filter(r => r.load > 20).length, sOver: s['زيادة'] }; });
    assert(q.sum === q.n && q.undef === 0 && q.over === q.sOver, JSON.stringify(q));
    await page.click('.seg button:text-is("الإشراف")');
    await page.click('button:has-text("توزيع تلقائي")');
    const d = await D(() => {
      const a = document.body._x_dataStack[0], g = a.duty.grid, cells = a.days.length * a.dutyPlaces.length;
      const filled = Object.values(g).filter(Boolean).length;
      const dup = a.days.some((dn, di) => { const ids = a.dutyPlaces.map(p => g[di + '|' + p]).filter(Boolean); return new Set(ids).size !== ids.length; });
      const counts = a.teachers.map(t => a.dutyCount(t.ID)).filter(n => n > 0);
      return { cells, filled, dup, spread: Math.max(...counts) - Math.min(...counts) };
    });
    assert(d.filled === d.cells && !d.dup && d.spread <= 1, JSON.stringify(d));
    await page.locator('button:has-text("حفظ"):visible').first().click();
    await idle();
    const saved = await D(() => document.body._x_dataStack[0].data.Duties.length);
    assert(saved === d.cells, 'duties ' + saved);
    await shot('f20-duty');
  });

  await step('رسائل أولياء الأمور (واتساب) ونسخة احتياطية', async () => {
    await tab('الحضور');
    await page.click('.seg button:text-is("التقارير")');
    await page.click('[data-att-msg]');
    const t = await D(() => { const a = document.body._x_dataStack[0]; return { n: a.msgTargets.length, absent: a.todayAtt.absent, txt: (a.msgTargets[0] || {}).text || '' }; });
    assert(t.n === t.absent && t.n > 0 && !/{الطالب}/.test(t.txt) && t.txt.includes('نحيطكم'), JSON.stringify(t));
    const [wa] = await Promise.all([page.waitForEvent('popup'), page.click('button:has-text("إرسال التالي")')]);
    assert(/wa\.me|api\.whatsapp/.test(wa.url()), wa.url()); await wa.close();
    const sentN = await D(() => Object.keys(document.body._x_dataStack[0].msg.sent).length);
    assert(sentN === 1, 'sent ' + sentN);
    await page.click('button.chip:has-text("كل أولياء أمور فصل")');
    const cl = await D(() => { const a = document.body._x_dataStack[0]; return [a.msgTargets.length, a.classStudents(a.msg.classId).length]; });
    assert(cl[0] === cl[1], JSON.stringify(cl));
    await shot('f21-messages');
    await D(() => { document.body._x_dataStack[0].msg.show = false; });
    await tab('الرئيسية');
    // النسخة الاحتياطية الأسبوعية
    assert(await page.isVisible('text=حان وقت النسخة الاحتياطية'), 'backup banner');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("تنزيل") >> visible=true')]);
    const bk = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
    const bkStu = XLSX.utils.sheet_to_json(bk.Sheets['الطلاب']).filter(r => r['اسم الطالب *']).length;
    assert(bkStu === await D(() => document.body._x_dataStack[0].data.Students.length), 'backup students ' + bkStu);
    await page.waitForFunction(() => !document.body._x_dataStack[0].backupDue);
  });

  await step('ترحيل آخر العام: الناجح للصف التالي والراسب يبقى', async () => {
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'نهاية العام' }).click();
    const plan = await D(() => {
      const a = document.body._x_dataStack[0];
      a.prom.term = '';
      return a.promPlan.map(r => ({ c: r.c.Name, grade: r.c.Grade, target: r.target, moving: r.moving.length, failed: r.failed.length, total: r.total }));
    });
    // الافتراضي: الناجحون للصف التالي بدون فصل. المرحلة غير محددة ← آخر صف موجود (رابع أ) يبقى كما هو ومعه تنبيه
    const by = n => plan.find(r => r.c === n);
    assert(by('الأول أ').target === 'next' && by('الثالث ب').target === 'next' && by('رابع أ').target === '', JSON.stringify(plan));
    assert(await page.locator('text=المرحلة غير محددة').isVisible(), 'stage hint');
    // المدير يختار التخرج لآخر صف بنفسه
    await D(() => { const a = document.body._x_dataStack[0]; const c = a.classes.find(x => x.Name === 'رابع أ'); a.prom.map = Object.assign({}, a.prom.map, { [c.ID]: 'grad' }); });
    const last = await D(() => { const a = document.body._x_dataStack[0]; const r = a.promPlan.find(x => x.c.Name === 'رابع أ'); return { moving: r.moving.length }; });
    const firstMoving = await D(() => document.body._x_dataStack[0].promPlan.find(x => x.c.Name === 'الأول أ').moving.map(s => s.ID));
    const before = await D(() => { const a = document.body._x_dataStack[0]; return { active: a.activeStudents.length, failedIds: a.promPlan.flatMap(r => r.failed.map(s => s.ID + '|' + s.Class_ID)) }; });
    await page.click('button:has-text("تنفيذ الترحيل")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    const after = await D(() => { const a = document.body._x_dataStack[0]; return { active: a.activeStudents.length, grads: a.data.Students.filter(s => s.Status === 'متخرج').length, firstClass: a.classStudents(a.classes.find(c => c.Name === 'الأول أ').ID).length }; });
    assert(after.grads === last.moving && after.active === before.active - after.grads, JSON.stringify({ after, plan }));
    const moved = await page.evaluate(ids => { const a = document.body._x_dataStack[0]; return ids.map(id => { const s = a.studentById(id); return s.Class_ID + '|' + s.Grade; }); }, firstMoving);
    assert(moved.length && moved.every(x => x === '|الصف الثاني'), JSON.stringify(moved));
    const stayed = await page.evaluate(ids => { const a = document.body._x_dataStack[0]; return ids.every(k => { const [id, c] = k.split('|'); return a.studentById(id).Class_ID === c; }); }, before.failedIds);
    assert(stayed, 'failed stay');
    const again = await D(() => document.body._x_dataStack[0].promPlan.filter(r => r.target).length);
    assert(again === 0, 'plan reset after promotion');
    await shot('f22-promotion');
  });

  await step('إضافة حساب معلم', async () => {
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'المستخدمين' }).click();
    await D(() => { document.body._x_dataStack[0].userAddOpen = true; });
    await page.fill('input[placeholder="اسم المستخدم"] >> visible=true', 'mona');
    await page.locator('input[placeholder^="كلمة المرور (6"]').fill('mona123');
    await page.locator('select:visible').first().selectOption('teacher');
    await page.locator('select:visible').nth(1).selectOption({ index: 1 });
    await page.click('[data-user-add]');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Users.length === 2, null, { timeout: 15000 });
    await shot('f05-users');
  });

  await step('المعلم يرى جدوله ولا يرى المالية', async () => {
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('mona', 'mona123');
    await page.waitForSelector('header', { timeout: 20000 });
    await synced();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { role: a.user.role, tabs: a.tabs.map(t => t.id), pay: a.data.FeePayments.length, tt: a.data.Timetable.length, att: a.data.Attendance.length, xls: a.xlsDefs.map(d => d.key) }; });
    assert(s.role === 'teacher' && !s.tabs.includes('finance') && s.pay === 0 && s.tt >= 191 && s.att === 2 && s.xls.join() === 'exams,attendance', JSON.stringify(s));
    // جدولي في الرئيسية: كل حصص المعلم في اليوم المعروض، والحصة الحالية حسب المواعيد
    await page.waitForSelector('#myDay', { state: 'visible' });
    const md = await app(() => {
      const a = document.body._x_dataStack[0], m = a.myDay, tid = a.user.teacherId, d = a.days.indexOf(m.day);
      const expected = new Set(a.data.Timetable.filter(r => r.Teacher_ID === tid && +r.Day === d).map(r => +r.Period)).size; // حصص مختلفة (التعارض المقصود في خطوة التبديل اليدوي يُحسب مرة)
      const row = a.data.Settings.find(r => r.Key === 'Period_Times');
      if (row) row.Value = '8:00,8:45,9:30,10:15,11:00,11:45,12:30'; else a.data.Settings.push({ Key: 'Period_Times', Value: '8:00,8:45,9:30,10:15,11:00,11:45,12:30' });
      const t = new Date(); t.setHours(9, 40, 0, 0); a.clock = t.getTime();
      const m2 = a.myDay;
      return { count: m.count, expected, label: m.label, states: m2.isToday ? m2.rows.slice(0, 3).map(r => r.state) : null, starts: a.periodStarts.slice(0, 3), shown: document.querySelectorAll('#myDay [data-my-row]').length };
    });
    assert(md.count > 0 && md.count === md.expected && md.shown > 0, JSON.stringify(md));
    assert(md.starts.join() === '480,525,570', JSON.stringify(md));
    if (md.states) assert(md.states[0] === 'done' && md.states[1] === 'done' && md.states[2] === 'now', JSON.stringify(md));
    await shot('f06-teacher');
  });

  await step('قاعدة البيانات المدمجة: يتصل مباشرة بدون أي إعداد', async () => {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx2.addInitScript(() => { window.SCHOOL_XLSX_PREVIEW = false; });
    await ctx2.route(/www\.gstatic\.com\/firebasejs\/.*\/firebase-(\w+)-compat\.js/, r => r.fulfill({ contentType: 'text/javascript', body: fbJs(/firebase-(\w+)-compat/.exec(r.request().url())[1]) }));
    if (LIBS) {
      const nm = path.join(LIBS, 'node_modules');
      await ctx2.route('https://cdn.jsdelivr.net/npm/alpinejs@3.14.1/dist/cdn.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'alpinejs/dist/cdn.min.js')) }));
      await ctx2.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
      await ctx2.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
    }
    // نفس ملف الإعدادات المدمجة لكن موجّه للمحاكي
    await ctx2.route('**/firebase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.SCHOOL_FIREBASE_CONFIG = ' + JSON.stringify(CONFIG) + ';' }));
    const p2 = await ctx2.newPage();
    const err2 = [];
    p2.on('pageerror', e => err2.push(e.message));
    await p2.goto(base);
    await p2.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].connected);
    const st = await p2.evaluate(() => { const a = document.body._x_dataStack[0]; return { saved: localStorage.getItem('school_fb_config'), def: a.usingDefaultFb, label: a.connLabel }; });
    assert(!st.saved && st.def && /مدمج/.test(st.label) && !st.label.includes(CONFIG.projectId), JSON.stringify(st));
    // اسم قاعدة البيانات وبياناتها لا تظهر في شاشة الدخول ولا في نافذة «إعدادات الاتصال»، و«اختبار» بدون لصق يختبر الاتصال الحالي
    const hidden = () => p2.evaluate(c => !document.body.innerText.includes(c.projectId) && !document.body.innerText.includes(c.apiKey) && [...document.querySelectorAll('textarea, input')].every(x => !String(x.value).includes(c.projectId)), CONFIG);
    assert(await hidden(), 'database name visible on login');
    assert(!(await p2.locator('button:has-text("إعدادات الاتصال")').isVisible()), 'connection button visible on login (embedded DB)');
    await p2.goto(base + '?connect');
    await p2.waitForSelector('[data-conn-current]', { state: 'visible' });
    assert(await p2.inputValue('textarea[x-model="apiForm.fbText"]') === '' && await hidden(), 'database config visible in connection modal');
    await p2.click('button:has-text("اختبار")');
    await p2.waitForSelector('text=تم الاتصال بنجاح', { timeout: 20000 });
    await p2.locator('.fixed:visible button', { hasText: /^إغلاق$/ }).last().click();
    await p2.fill('input[placeholder="اسم المستخدم"]', 'admin');
    await p2.fill('input[placeholder="كلمة المرور"]', 'secret1');
    await p2.click('button:has-text("دخول")');
    await p2.waitForFunction(() => document.body._x_dataStack[0].isLoggedIn && document.body._x_dataStack[0].data.Students.length > 0, null, { timeout: 20000 });
    if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'f23-embedded.png') });
    assert(!err2.length, err2.join('\n'));
    await ctx2.close();
  });

  await step('إعدادات الخطة + مواد المعلم وفصوله + شيت المعلمين', async () => {
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('admin', 'secret1');
    await page.waitForSelector('header', { timeout: 20000 });
    await synced();
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await D(() => document.body._x_dataStack[0].run('saveSubject', { Name: 'مادة الشبكة' })); await idle();
    await tab('الجدول');
    await page.click('button:has-text("خطة الحصص")');
    assert((await page.textContent('#psOpen')).includes('إعدادات الخطة'), 'button label');
    await page.click('#psOpen');
    await page.waitForSelector('#psModal [data-ps-grid]', { state: 'visible' });
    // الشبكة = خطة الحصص الحالية (أعمدة المعلمين)
    const g0 = await D(() => { const a = document.body._x_dataStack[0]; return { cls: a.psClasses.length, rows: document.querySelectorAll('#psModal [data-ps-row]').length, cells: document.querySelectorAll('#psModal [data-ps-cell]').length, subs: a.ps.subs.length, same: a.classes.every(c => a.psClassTotal(c.ID) === a.classLoad(c.ID)), changed: a.psChanged.length }; });
    assert(g0.rows === g0.cls && g0.cells === g0.cls * g0.subs && g0.same && !g0.changed, JSON.stringify(g0));
    // خانة فيها معلم: زيادة حصة
    const first = await D(() => { const a = document.body._x_dataStack[0], c = a.psClasses[0], sid = a.ps.subs.find(s => { const x = a.psCell(c.ID, s); return x && x.items.length === 1 && !x.vac; }); return { c: c.ID, s: sid, p: a.psCell(c.ID, sid).items[0].p, t: a.psCell(c.ID, sid).items[0].t, grade: c.Grade, load: a.classLoad(c.ID) }; });
    await page.click(`#psModal [data-ps-key="${first.c}|${first.s}"]`);
    await page.waitForSelector('#psEdit [data-ps-item]', { state: 'visible' });
    await page.locator('#psEdit [data-ps-item] input').first().fill(String(first.p + 1));
    await page.click('#psEdit [data-ps-ok]');
    assert(await D(c => { const a = document.body._x_dataStack[0]; return a.psChanged.length === 1 && a.psClassTotal(c.c) === c.load + 1; }, first), 'edited cell');
    // عمود مادة جديد: معلم للفصل الأول، و«نفس العدد لكل الصف» ← باقي فصول الصف «يحتاج مدرس»
    const ns = await D(() => document.body._x_dataStack[0].subjects.find(x => x.Name === 'مادة الشبكة').ID);
    await page.selectOption('#psModal [data-ps-addsub]', ns);
    await page.click(`#psModal [data-ps-key="${first.c}|${ns}"]`);
    await page.waitForSelector('#psEdit [data-ps-item]', { state: 'visible' });
    await page.locator('#psEdit [data-ps-item] select').first().selectOption(first.t);
    await page.locator('#psEdit [data-ps-item] input').first().fill('2');
    await shot('p1-plan-cell');
    await page.click('#psEdit [data-ps-grade-apply]');
    const mates = await D(([c, g]) => { const a = document.body._x_dataStack[0]; return a.classes.filter(x => x.Grade === g && x.ID !== c).map(x => x.ID); }, [first.c, first.grade]);
    assert(mates.length >= 1, 'grade has more classes');
    await shot('p2-plan-settings');
    assert(await page.evaluate(() => { const m = document.querySelector('#psModal > div'); return m.scrollWidth <= m.clientWidth + 1; }), 'modal overflow');
    await page.click('#psSave');
    await idle();
    const sv = await D(([f, ns, mates]) => { const a = document.body._x_dataStack[0]; const rows = (c, s) => a.data.Assignments.filter(x => x.Class_ID === c && x.Subject_ID === s); return { p: rows(f.c, f.s).map(x => +x.Periods), mine: rows(f.c, ns).map(x => [x.Teacher_ID, +x.Periods]), mates: mates.map(c => rows(c, ns).map(x => [x.Teacher_ID, +x.Periods])), changed: a.psChanged.length, show: a.ps.show }; }, [first, ns, mates]);
    assert(sv.p.join() === String(first.p + 1) && JSON.stringify(sv.mine) === JSON.stringify([[first.t, 2]]) && sv.mates.every(m => JSON.stringify(m) === '[["",2]]') && !sv.changed && sv.show, JSON.stringify(sv));
    await page.click('#psModal button:has(.fa-xmark)');
    // نافذة المعلم: المواد والفصول من الخطة، وإضافة فصل يأخذ «يحتاج مدرس»
    await D(id => { const a = document.body._x_dataStack[0]; a.openTeacherModal(a.teacherById(id)); }, first.t);
    await page.waitForSelector('[data-tch-teaching]', { state: 'visible' });
    const tr = await D(([id, ns, c]) => { const a = document.body._x_dataStack[0]; const e = a.tchForm.Teaching.find(x => x.Subject_ID === ns); return { e: e && [e.Periods, e.Classes], total: a.tchTeachingTotal, load: a.teacherLoad(id) }; }, [first.t, ns, first.c]);
    assert(tr.e && tr.e[0] === 2 && tr.e[1].join() === first.c && tr.total === tr.load, JSON.stringify(tr));
    const row = page.locator('[data-teach-row]', { has: page.locator(`select[data-teach-subject] option[value="${ns}"]:checked`) });
    const mateName = await D(id => document.body._x_dataStack[0].className(id), mates[0]);
    await row.locator('[data-teach-class]', { hasText: new RegExp('^' + mateName.replace(/[/]/g, '\\/') + '$') }).click();
    await shot('p3-teacher-subjects');
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).last().click();
    await idle();
    const t1 = await D(([id, ns, m]) => { const a = document.body._x_dataStack[0]; return a.data.Assignments.filter(x => x.Class_ID === m && x.Subject_ID === ns).map(x => [x.Teacher_ID, +x.Periods]); }, [first.t, ns, mates[0]]);
    assert(JSON.stringify(t1) === JSON.stringify([[first.t, 2]]), JSON.stringify(t1));
    // معلم آخر يأخذ نفس المادة في الفصل الأول ← تأكيد النقل
    const other = await D(id => document.body._x_dataStack[0].teachers.find(t => t.ID !== id).ID, first.t);
    await D(id => { const a = document.body._x_dataStack[0]; a.openTeacherModal(a.teacherById(id)); }, other);
    await page.click('[data-teach-add]');
    await page.locator('[data-teach-row]').last().locator('select').selectOption(ns);
    await page.locator('[data-teach-row]').last().locator('[data-teach-periods]').fill('3');
    const fName = await D(id => document.body._x_dataStack[0].className(id), first.c);
    await page.locator('[data-teach-row]').last().locator('[data-teach-class]', { hasText: new RegExp('^' + fName.replace(/[/]/g, '\\/') + '$') }).click();
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).last().click();
    await page.waitForSelector('.fixed:visible:has-text("ستنتقل من معلم آخر")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    const mv = await D(([c, ns]) => { const a = document.body._x_dataStack[0]; return a.data.Assignments.filter(x => x.Class_ID === c && x.Subject_ID === ns).map(x => [x.Teacher_ID, +x.Periods]); }, [first.c, ns]);
    assert(JSON.stringify(mv) === JSON.stringify([[other, 3]]), JSON.stringify(mv));
    // صفحة المعلمين: سطر المواد
    await tab('الإدارة');
    await D(() => { document.body._x_dataStack[0].admView = 'teachers'; });
    await page.waitForSelector('[data-tch-xls]', { state: 'visible' });
    assert((await page.locator('.card', { hasText: await D(id => document.body._x_dataStack[0].teacherName(id), other) }).first().textContent()).includes('مادة الشبكة 3×1'), 'teacher subjects line');
    // بحث المعلمين: الاسم (بدون همزات) والمادة والفصل معاً، لا نتائج، المسح، وفلتر المادة
    {
      const synced = () => page.waitForFunction(() => document.querySelectorAll('[data-tch-row]').length === document.body._x_dataStack[0].filteredTeachers.length);
      const find = async q => { await page.fill('[data-tch-search]', q); await synced(); return D(() => document.body._x_dataStack[0].filteredTeachers.map(t => t.ID)); };
      const T = await D(id => { const a = document.body._x_dataStack[0]; return { n: a.teachers.length, name: a.teacherName(id), cls: a.className(a.teachingOf(id)[0].Classes[0]) }; }, other);
      assert((await find(T.name.replace(/[أإآ]/g, 'ا'))).includes(other) && (await find('مادة الشبكة')).includes(other) && (await find(T.name.split(' ')[0] + ' ' + T.cls)).includes(other), 'teacher search');
      // x-show يُظهر العنصر في الإطار التالي: ننتظره بدل الفحص الفوري
      assert(!(await find('لا يوجد معلم بهذا الاسم')).length, 'teacher search: no results');
      await page.waitForSelector('[data-tch-empty]', { state: 'visible' });
      await page.click('[data-tch-count] button'); await synced();
      await page.waitForSelector('[data-tch-count]', { state: 'hidden' });
      assert(await page.locator('[data-tch-row]').count() === T.n, 'teacher search cleared');
      const sid = await D(() => document.body._x_dataStack[0].subjects.find(s => s.Name === 'مادة الشبكة').ID);
      await page.selectOption('[data-tch-subject]', sid); await synced();
      const bySub = await D(sid => { const a = document.body._x_dataStack[0]; return a.filteredTeachers.map(t => [t.ID, a.teachingOf(t.ID).some(g => g.Subject_ID === sid) || !!String(t.Specialty || '').trim()]); }, sid);
      assert(bySub.some(x => x[0] === other) && bySub.length < T.n && bySub.every(x => x[1]), JSON.stringify(bySub));
      await page.click('[data-tch-count] button'); await synced();
    }
    if (XLSX) {
      // تصدير شيت المعلمين ← سطر لكل مادة
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tch-export]')]);
      const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
      assert(wb.SheetNames[0] === 'المعلمين', wb.SheetNames.join());
      const rows = XLSX.utils.sheet_to_json(wb.Sheets['المعلمين'], { header: 1, defval: '' });
      assert(rows[0].join('|') === 'اسم المعلم *|التخصص|الهاتف|النصاب الأسبوعي|أقصى حصص في اليوم|المادة|عدد الحصص لكل فصل|الفصول|ملاحظات', rows[0].join('|'));
      const want = await D(() => { const a = document.body._x_dataStack[0]; return a.teachers.reduce((n, t) => n + Math.max(1, a.teachingOf(t.ID).length), 0); });
      assert(rows.slice(1).filter(r => r[0]).length === want, 'rows ' + rows.length + ' / ' + want);
      // رفع نفس الملف: لا تغيير في الخطة
      const before = await D(() => JSON.stringify(document.body._x_dataStack[0].data.Assignments.map(a => [a.Class_ID, a.Subject_ID, a.Teacher_ID, +a.Periods]).sort()));
      await page.setInputFiles('[data-tch-import]', await dl.path());
      await page.waitForSelector('#txModal [data-tx-row]', { state: 'visible' });
      const pv = await D(() => { const t = document.body._x_dataStack[0].tx; return { n: t.list.length, warn: t.warn, moves: t.moves.length, newSubs: t.newSubs.length }; });
      assert(pv.n === await D(() => document.body._x_dataStack[0].teachers.length) && !pv.warn.length && !pv.moves && !pv.newSubs, JSON.stringify(pv));
      await page.click('#txImport');
      await idle();
      assert(await D(() => JSON.stringify(document.body._x_dataStack[0].data.Assignments.map(a => [a.Class_ID, a.Subject_ID, a.Teacher_ID, +a.Periods]).sort())) === before, 'round trip unchanged');
      // ملف جديد: معلم جديد بمادتين (سطر تكملة بدون اسم، واسم صف بدل الفصول) + مادة جديدة + فصل غير موجود
      const info = await D(([g, c]) => { const a = document.body._x_dataStack[0]; return { g, c: a.className(c), n: a.classes.filter(x => x.Grade === g).length, ids: a.classes.filter(x => x.Grade === g).map(x => x.ID) }; }, [first.grade, first.c]);
      const wb2 = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet([['اسم المعلم', 'الهاتف', 'النصاب', 'المادة', 'عدد الحصص', 'الفصول'],
        ['معلم الشيت', 1011112222, 20, 'مادة الشيت الجديدة', 2, info.g], ['', '', '', 'مادة الشبكة', 4, info.c + '، فصل مجهول']]), 'Sheet1');
      const file = path.join(require('os').tmpdir(), 'teachers-import-test.xlsx');
      XLSX.writeFile(wb2, file);
      await page.setInputFiles('[data-tch-import]', file);
      await page.waitForSelector('#txModal [data-tx-warn]', { state: 'visible' });
      const pv2 = await D(() => { const t = document.body._x_dataStack[0].tx; return { n: t.list.length, total: t.list[0].total, warn: t.warn.length, moves: t.moves.length, newSubs: t.newSubs }; });
      assert(pv2.n === 1 && pv2.total === 2 * info.n + 4 && pv2.warn === 1 && pv2.moves === 1 && pv2.newSubs.join() === 'مادة الشيت الجديدة', JSON.stringify(pv2));
      await shot('p4-teachers-import');
      await page.click('#txImport');
      await idle();
      const im = await D(([c, ns, ids]) => { const a = document.body._x_dataStack[0], t = a.teachers.find(x => x.Name === 'معلم الشيت'), s2 = a.subjects.find(x => x.Name === 'مادة الشيت الجديدة'); return { phone: t && t.Phone, q: t && +t.Quota, cell: a.data.Assignments.filter(x => x.Class_ID === c && x.Subject_ID === ns).map(x => [x.Teacher_ID === t.ID, +x.Periods]), s2: s2 && ids.every(id => a.data.Assignments.some(x => x.Class_ID === id && x.Subject_ID === s2.ID && x.Teacher_ID === t.ID && +x.Periods === 2)), load: a.teacherLoad(t.ID) }; }, [first.c, ns, info.ids]);
      assert(im.phone === '01011112222' && im.q === 20 && JSON.stringify(im.cell) === '[[true,4]]' && im.s2 && im.load === 2 * info.n + 4, JSON.stringify(im));
    }
    // اقتراح التحسين من إعدادات الخطة: يعتمد أعمدة المعلمين، والتطبيق يرجع للشبكة محدثة
    await tab('الجدول');
    await page.click('button:has-text("خطة الحصص")');
    await page.click('#psOpen');
    await page.waitForSelector('#psModal [data-ps-grid]', { state: 'visible' });
    await page.click('#psModal [data-ps-fix]');
    await page.waitForSelector('[data-plan-fix-modal]', { state: 'visible' });
    const tgt = await D(() => { const a = document.body._x_dataStack[0]; return Math.max(...a.classes.map(c => a.classLoad(c.ID))) - 1; });
    await page.fill('[data-plan-target]', String(tgt));
    await page.locator('[data-plan-target]').dispatchEvent('change');
    const fx = await D(() => { const r = document.body._x_dataStack[0].planFix.res; return { items: r.items.length, teachers: r.teachers.length, lines: r.teachers.every(t => Array.isArray(t.lines)) }; });
    assert(fx.items > 0 && fx.teachers > 0 && fx.lines, JSON.stringify(fx));
    await shot('p5-plan-fix-teachers');
    await page.click('[data-plan-apply]');
    await idle();
    const af = await D(t => { const a = document.body._x_dataStack[0]; return { ps: a.ps.show, fix: a.planFix.show, gen: a.genModal.show, max: Math.max(...a.classes.map(c => a.psClassTotal(c.ID))), changed: a.psChanged.length }; }, tgt);
    assert(af.ps && !af.fix && !af.gen && af.max <= tgt && !af.changed, JSON.stringify(af));
    await page.click('#psModal button:has(.fa-xmark)');
  });

  await step('حذف البيانات: نسخة احتياطية كاملة أولاً ثم كود التأكيد', async () => {
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('admin', 'secret1');
    await page.waitForSelector('header', { timeout: 20000 });
    await synced();
    const before = await app(() => { const a = document.body._x_dataStack[0]; return { stu: a.data.Students.length, cls: a.data.Classes.length, att: a.data.Attendance.length, school: a.schoolName }; });
    assert(before.stu > 0 && before.att > 0, JSON.stringify(before));
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'الإعدادات' }).click();
    await page.click('[data-sec-head="wipe"]');
    await page.click('button:has-text("حذف البيانات…")');
    await page.check('input[data-wipe="students"]');
    // اختيار الطلاب يفرض حذف سجلاتهم (حضور، درجات، مالية) ولا يمس الفصول
    const forced = await app(() => { const a = document.body._x_dataStack[0]; return { sheets: a.wipeSheets.slice().sort().join(), forced: ['att', 'exams', 'fin'].every(k => a.wipeForced(k)), base: a.wipeOn('base') }; });
    assert(forced.forced && !forced.base && forced.sheets === 'Attendance,CheckIns,Control,Exams,Expenses,FeePayments,FeePlans,Students,Substitutes,Warnings', JSON.stringify(forced));
    assert(await page.isDisabled('button:has-text("حذف نهائي")'), 'disabled before backup');
    assert(!(await page.isVisible('[data-wipe-code]')), 'no code before backup');
    const downloads = [];
    page.on('download', d => downloads.push(d));
    await page.click('button:has-text("تنزيل النسخة الاحتياطية")');
    await page.waitForFunction(() => document.body._x_dataStack[0].wipe.backupDone, null, { timeout: 20000 });
    await page.waitForTimeout(500);
    // متصفح الاختبار لا يحفظ اسم الملف، فنميّز الملفين بالمحتوى: JSON كامل + Excel (ZIP يبدأ بـ PK)
    assert(downloads.length === 2, 'downloads ' + downloads.length);
    const bufs = await Promise.all(downloads.map(async d => fs.readFileSync(await d.path())));
    const jsonBuf = bufs.find(b => b[0] === 0x7b);
    assert(jsonBuf && bufs.some(b => b[0] === 0x50 && b[1] === 0x4b), 'json + xlsx');
    const bk = JSON.parse(jsonBuf.toString('utf8'));
    assert(bk.type === 'full-backup' && bk.data.Students.length === before.stu && bk.data.Timetable.length > 0 && bk.data.Users.some(u => u.Username === 'admin'), 'json backup');
    const code = (await page.textContent('[data-wipe-code]')).trim();
    assert(/^\d{6}$/.test(code), code);
    await page.fill('input[placeholder="اكتب الكود هنا"]', '000000' === code ? '111111' : '000000');
    assert(await page.isDisabled('button:has-text("حذف نهائي")'), 'disabled with wrong code');
    await page.fill('input[placeholder="اكتب الكود هنا"]', code);
    await shot('f24-wipe');
    await page.click('button:has-text("حذف نهائي")');
    await page.waitForSelector('text=الإعدادات وحسابات المستخدمين لم تُحذف', { timeout: 20000 });
    const after = await app(() => { const a = document.body._x_dataStack[0]; return { stu: a.data.Students.length, cls: a.data.Classes.length, att: a.data.Attendance.length, tt: a.data.Timetable.length, school: a.schoolName }; });
    assert(after.stu === 0 && after.att === 0 && after.cls === before.cls && after.tt > 0 && after.school === before.school, JSON.stringify(after));
    // بعد إعادة التحميل من الخادم: نفس النتيجة
    await page.click('button:has-text("إغلاق") >> visible=true');
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].isLoggedIn);
    await synced();
    const again = await app(() => { const a = document.body._x_dataStack[0]; return [a.data.Students.length, a.data.Classes.length]; });
    assert(again[0] === 0 && again[1] === before.cls, JSON.stringify(again));
  });

  await step('شيت الطلاب (الاسم/كود/رقم قومي/صف) ← توزيع تلقائي على الفصول ← الكشف الرسمي', async () => {
    const nid = (i, male) => '3190101' + '01' + String(i).padStart(3, '0') + (male ? '1' : '2') + '1';
    const boysN = ['احمد', 'ادم', 'اسد', 'امير', 'اياد', 'ايمن', 'باسم', 'حسن', 'خالد', 'زياد', 'سيف', 'عمر', 'كريم', 'مازن', 'محمد', 'محمود', 'مصطفى', 'نور', 'هشام', 'وليد', 'ياسر', 'يوسف', 'يحيى', 'يونس'];
    const girlsN = ['اسراء', 'اسماء', 'آلاء', 'امال', 'اميره', 'امينة', 'انغام', 'بسمة', 'تاله', 'جنات', 'جنه', 'جنى', 'جودي', 'حلا', 'دينا', 'رنا', 'سما', 'شهد', 'فرح'];
    // نفس أعمدة شئون الطلبة: الاسم، كود، رقم قومي، صف (الصف رقم، والرقم القومي رقم في Excel)
    const aoa = [['الاسم', 'كود', 'رقم قومي', 'صف']];
    girlsN.forEach((n, i) => aoa.push([n + ' سعيد', 510200000 + i, Number(nid(100 + i, false)), '١']));
    boysN.forEach((n, i) => aoa.push([n + ' سعيد', 510100000 + i, Number(nid(i, true)), 1]));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'الطلاب');
    const file = path.join(require('os').tmpdir(), 'school-grade1.xlsx');
    XLSX.writeFile(wb, file);
    await tab('الطلاب');
    await page.click('button.chip:has-text("Excel") >> visible=true');
    await page.setInputFiles('.fixed:visible input[type=file]', file);
    await page.waitForSelector('text=راجع ثم استورد');
    const sec = await app(() => document.body._x_dataStack[0].xls.sections.map(s => [s.key, s.added, s.errors.length]));
    assert(JSON.stringify(sec) === JSON.stringify([['students', 43, 0]]), JSON.stringify(sec));
    await page.click('button:has-text("استيراد 43 صف")');
    await idle();
    const imp = await app(() => { const a = document.body._x_dataStack[0]; const s = a.data.Students.find(x => x.Name === 'احمد سعيد'); return { un: a.unassignedCount, grade: s.Grade, g: s.Gender, b: s.Birth_Date, nid: s.National_ID, code: s.Code }; });
    assert(imp.un === 43 && imp.grade === 'الصف الأول' && imp.g === 'ذكر' && imp.b === '2019-01-01' && imp.nid === nid(0, true) && imp.code === '510100000', JSON.stringify(imp));
    await page.waitForSelector('text=43 طالب بدون فصل');
    await page.click('button.chip:has-text("توزيع")');
    await page.waitForSelector('#distCard', { state: 'visible' });
    assert(await app(() => document.body._x_dataStack[0].dist.grade) === 'الصف الأول', 'grade preset');
    await page.fill('input[data-dist="mixed"]', '0');
    await page.fill('input[data-dist="boys"]', '1');
    await page.fill('input[data-dist="girls"]', '1');
    await page.click('#distCard button:has-text("معاينة")');
    await page.waitForSelector('#distPlan');
    const pv = await app(() => document.body._x_dataStack[0].dist.plan.classes.map(c => [c.name, c.mode, c.total]));
    assert(JSON.stringify(pv) === JSON.stringify([['1/1', 'بنين', 24], ['1/2', 'بنات', 19]]), JSON.stringify(pv));
    assert(await app(() => document.body._x_dataStack[0].unassignedCount) === 43, 'preview saves nothing');
    await page.click('#distCard button:has-text("تنفيذ التوزيع")');
    await page.click('button:has-text("تأكيد")');
    await page.waitForFunction(() => document.body._x_dataStack[0].dist.done, null, { timeout: 20000 });
    await shot('f25-distribute');
    const res = await app(() => { const a = document.body._x_dataStack[0]; const c = a.classes.filter(x => x.Grade === 'الصف الأول'); return { un: a.unassignedCount, cls: c.map(x => [x.Name, x.Gender_Mode, a.classStudents(x.ID).length]) }; });
    assert(res.un === 0 && JSON.stringify(res.cls.slice(0, 2)) === JSON.stringify([['1/1', 'بنين', 24], ['1/2', 'بنات', 19]]), JSON.stringify(res));
    // الكشف الرسمي: رأس الكشف وبيانات المدرسة والعدد، والترتيب أبجدي
    const html = await printed(() => page.click('#distPlan button:not([data-xlsx]) >> nth=0'), 'f26-roster');
    assert(html.includes('كشف بأسماء الطلاب حسب الفصل') && html.includes('1 / 1') && html.includes('عدد الطلبة (24) طالب') && html.includes('الصف الأول'), 'roster header');
    assert(html.includes('شئون الطلبة') && html.includes('مسئول المعلومات') && html.includes('صفحة: 1 من 1'), 'roster footer');
    const names = [...html.matchAll(/<td class="nm">([^<]+)<\/td>/g)].map(m => m[1]);
    assert(names.length === 24 && names[0] === 'احمد سعيد' && names[1] === 'ادم سعيد', names.slice(0, 3).join());
    // فصل البنات: البنات فقط، والجدول الثاني يبدأ بعد 30
    const girlsHtml = await printed(() => page.click('#distPlan button:not([data-xlsx]) >> nth=1'));
    assert(girlsHtml.includes('عدد الطلبة (19) طالب') && !girlsHtml.includes('احمد سعيد'), 'girls roster');
  });

  if (XLSX) await step('ملف خاص (أي اسم ورقة): عناوين مختلفة، الفصل 1/2 كتاريخ، أسماء مكررة، اختيار عمود، وتعديل طالب بدون فصل', async () => {
    const aoa = [['كشف طلاب'], ['م', 'اسم الطالب رباعي', 'السنة الدراسية', 'فصل', 'ملاحظة خاصة'],
      [1, 'طالبة التاريخ', 1, new Date(Date.UTC(2026, 1, 1)), 'من ملف خاص'],
      [2, 'توأم مكرر', 2, '', ''], [3, 'توأم مكرر', 2, '', '']];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), 'Sheet1');
    const file = path.join(require('os').tmpdir(), 'school-custom.xlsx');
    XLSX.writeFile(wb, file);
    await tab('الطلاب');
    await page.click('button.chip:has-text("Excel") >> visible=true');
    await page.setInputFiles('.fixed:visible input[type=file]', file);
    await page.waitForSelector('text=راجع ثم استورد');
    let sec = await app(() => document.body._x_dataStack[0].xls.sections.map(s => ({ k: s.key, sheet: s.sheet, a: s.added, e: s.errors.length, w: s.warnings.length, cols: s.cols.filter(c => c.field).map(c => c.h + '>' + c.field) })));
    assert(sec.length === 1 && sec[0].sheet === 'Sheet1' && sec[0].a === 3 && sec[0].e === 0 && sec[0].w === 2, JSON.stringify(sec));
    assert(sec[0].cols.includes('اسم الطالب رباعي>Name') && sec[0].cols.includes('السنة الدراسية>Grade') && sec[0].cols.includes('فصل>Class'), JSON.stringify(sec));
    await page.waitForSelector('text=الاسم مكرر في الملف');
    // العمود غير المعروف: نختار له "ملاحظات" من المعاينة
    await page.locator('.fixed:visible summary', { hasText: 'الأعمدة' }).click();
    await page.locator('.xls-map div', { hasText: 'ملاحظة خاصة' }).locator('select').selectOption('Notes');
    await page.waitForFunction(() => document.body._x_dataStack[0].xls.sections[0].cols.some(c => c.h === 'ملاحظة خاصة' && c.field === 'Notes'));
    const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(sw <= 0, 'horizontal overflow ' + sw);
    await shot('f36-custom-sheet');
    await page.click('button:has-text("استيراد 3 صف")');
    await idle();
    const r = await app(() => {
      const a = document.body._x_dataStack[0];
      const s = a.data.Students.find(x => x.Name === 'طالبة التاريخ');
      return { cls: s && a.className(s.Class_ID), notes: s && s.Notes, twins: a.data.Students.filter(x => x.Name === 'توأم مكرر').map(x => [x.Class_ID, x.Grade]) };
    });
    assert(JSON.stringify(r) === JSON.stringify({ cls: '1/2', notes: 'من ملف خاص', twins: [['', 'الصف الثاني'], ['', 'الصف الثاني']] }), JSON.stringify(r));
    // تعديل طالب بدون فصل (كان مرفوضاً: «اختر الفصل»)
    await D(() => { const a = document.body._x_dataStack[0]; a.openStudentModal(a.data.Students.find(x => x.Name === 'توأم مكرر')); });
    assert(await page.locator('.fixed:visible select').first().evaluate(e => e.options[e.selectedIndex].text) === 'بدون فصل (يوزَّع لاحقاً)', 'no class option');
    await D(() => { document.body._x_dataStack[0].stuForm.Notes = 'تم التعديل'; });
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).click();
    await idle();
    const ed = await app(() => document.body._x_dataStack[0].data.Students.filter(x => x.Name === 'توأم مكرر').map(x => x.Notes).sort());
    assert(JSON.stringify(ed) === JSON.stringify(['', 'تم التعديل']), JSON.stringify(ed));
  });

  await step('الطباعة على الموبايل: داخل نفس الصفحة (الكشف الرسمي والشهادات بالبيانات) وتنبيه الفصل الفارغ', async () => {
    // أندرويد/التطبيق المثبت يكتشف تلقائياً؛ هنا نفرض الوضع ونعدّ استدعاءات الطباعة
    await D(() => { window.SCHOOL_PRINT_MODE = 'page'; window.__prints = 0; window.print = () => { window.__prints++; }; });
    let popups = 0; const onPop = () => popups++; page.on('popup', onPop);
    const cls = await D(() => { const a = document.body._x_dataStack[0]; const c = a.classes.find(c => a.classStudents(c.ID).length >= 5); return { id: c.ID, names: a.rosterList(c.ID).map(s => s.Name), n: a.classStudents(c.ID).length }; });
    await D(id => document.body._x_dataStack[0].printRoster([id]), cls.id);
    await page.waitForFunction(() => window.__prints === 1);
    const pr = await D(() => { const h = document.getElementById('printHost'); const r = h && h.shadowRoot; return r ? { text: r.textContent, pages: r.querySelectorAll('.rp').length, rows: r.querySelectorAll('.rt td.nm').length } : null; });
    assert(pr && pr.pages === 1 && pr.rows === cls.n && cls.names.every(n => pr.text.includes(n)) && pr.text.includes('عدد الطلبة (' + cls.n + ')'), JSON.stringify(pr && { pages: pr.pages, rows: pr.rows, n: cls.n }));
    // في وضع الطباعة: يظهر الكشف فقط، وعلى الشاشة يبقى مخفياً
    assert(await D(() => getComputedStyle(document.getElementById('printHost')).display) === 'none', 'hidden on screen');
    await page.emulateMedia({ media: 'print' });
    const vis = await D(() => ({ host: getComputedStyle(document.getElementById('printHost')).display, app: [...document.body.children].filter(e => e.id !== 'printHost' && getComputedStyle(e).display !== 'none').length }));
    assert(vis.host === 'block' && vis.app === 0, JSON.stringify(vis));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f37-mobile-print-roster.png'), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    // أنماط الكشف لا تؤثر على التطبيق (Shadow DOM)
    assert(await D(() => getComputedStyle(document.body).fontFamily.indexOf('Tahoma') !== 0), 'styles isolated');
    // الشهادات (خطوط وألوان) بنفس الطريقة
    await D(() => { const a = document.body._x_dataStack[0]; a.ctlPrintDoc('شهادات', a.ctlCertCss() + '<div class="cp"><div class="in"><h1>شهادة نجاح</h1></div></div>'); });
    await page.waitForFunction(() => window.__prints === 2, null, { timeout: 5000 });
    const cp = await D(() => document.getElementById('printHost').shadowRoot.querySelectorAll('.cp').length);
    assert(cp >= 1 && popups === 0, 'certs in page ' + cp + ' popups ' + popups);
    // فصل بدون طلاب: تنبيه بدل كشف فارغ
    await D(async () => { const a = document.body._x_dataStack[0]; await a.run('saveClass', { Name: 'فصل فارغ', Grade: 'الصف الأول' }); });
    await idle();
    await D(() => { const a = document.body._x_dataStack[0]; a.printRoster([a.classes.find(c => c.Name === 'فصل فارغ').ID]); });
    assert(/لا يوجد طلاب مسجلون/.test(await D(() => document.body._x_dataStack[0].toast.message)) && await D(() => window.__prints) === 2, 'empty class warning');
    page.off('popup', onPop);
    await D(() => { window.SCHOOL_PRINT_MODE = ''; });
  });

  await step('تصدير Excel من كل طباعة: نفس الشكل والبيانات (الكشف الرسمي، الجدول، كشف الطلاب)', async () => {
    const ExcelJS = require(path.join(LIBS || '', 'node_modules/exceljs'));
    let popups = 0; const onPop = () => popups++; page.on('popup', onPop);
    const n = await page.locator('[data-xlsx]').count();
    const cls = await D(() => { const a = document.body._x_dataStack[0]; const c = a.classes.find(c => a.classStudents(c.ID).length >= 5); return { id: c.ID, name: c.Name, names: a.rosterList(c.ID).map(s => s.Name), n: a.classStudents(c.ID).length }; });
    const grab = async (fn, arg) => {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), D(fn, arg)]);
      if (SHOTS) await dl.saveAs(path.join(SHOTS, 'f38-' + (++grab.k) + '.xlsx'));
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await dl.path());
      const ws = wb.worksheets[0]; const cells = [];
      ws.eachRow(r => r.eachCell(c => { if (c.value != null && c.value !== '') cells.push({ v: String(c.value && c.value.richText ? c.value.richText.map(t => t.text).join('') : c.value), b: c.border && Object.keys(c.border).length > 0, f: c.fill && c.fill.fgColor }); }));
      return { name: await D(() => document.body._x_dataStack[0].toast.message), ws, cells, text: cells.map(c => c.v).join('|') };
    };
    grab.k = 0;
    // الكشف الرسمي لفصل
    const r = await grab(id => document.body._x_dataStack[0].toXlsx(() => document.body._x_dataStack[0].printRoster([id])), cls.id);
    assert(/كشف بأسماء الطلاب حسب الفصل\.xlsx/.test(r.name), r.name);
    assert(r.ws.views[0] && r.ws.views[0].rightToLeft, 'rtl');
    assert(r.text.includes('كشف بأسماء الطلاب') && cls.names.every(x => r.text.includes(x)) && r.text.includes('عدد الطلبة (' + cls.n + ')'), 'roster data');
    const nameCell = r.cells.find(c => c.v === cls.names[0]);
    assert(nameCell && nameCell.b, 'bordered table cell');
    // لا بيانات زائدة: أسماء طلاب فصول أخرى غير موجودة
    const other = await D(id => { const a = document.body._x_dataStack[0]; const c = a.classes.find(c => c.ID !== id && a.classStudents(c.ID).length); return c ? a.classStudents(c.ID).map(s => s.Name).filter(nm => !a.classStudents(id).some(s => s.Name === nm)) : []; }, cls.id);
    assert(other.every(x => !r.text.includes(x)), 'only requested data');
    // جدول حصص الفصل
    const tt = await grab(() => { const a = document.body._x_dataStack[0]; return a.toXlsx(() => a.printTT('allClasses')); });
    assert(tt.cells.length > 10 && tt.cells.some(c => c.f) && tt.cells.some(c => c.v.includes('\n')), 'timetable sheet ' + tt.cells.length);
    // الزر في الواجهة نفسه (قائمة الطلاب) وبدون فتح نافذة طباعة
    await D(() => { document.body._x_dataStack[0].currentTab = 'students'; });
    await D(() => { document.body._x_dataStack[0].stuOut = true; });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('[data-xlsx="printStudentList"]:visible').first().click()]);
    assert(!!(await dl.path()) && popups === 0, 'ui button ' + popups);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f38-xlsx-buttons.png') });
    page.off('popup', onPop);
    console.log('   أزرار Excel: ' + n + ' — خلايا الكشف: ' + r.cells.length + ' — الجدول: ' + tt.cells.length);
  });

  await step('أولوية الخطة / أولوية النصاب: الاختيار، المنع أو التنبيه، واختيار المعلمين في الخطة الافتراضية', async () => {
    const A_ = () => document.body._x_dataStack[0];
    await D(() => { const a = document.body._x_dataStack[0]; a.currentTab = 'timetable'; a.ttView = 'quota'; });
    await page.waitForSelector('[data-quota-priority]:visible');
    assert(await D(() => !document.body._x_dataStack[0].quotaFirst), 'default plan-first');
    // معلم نصابه = حصصه الحالية
    const t = await D(() => { const a = document.body._x_dataStack[0]; const t = a.teachers.find(x => a.teacherLoad(x.ID) >= 4); return { id: t.ID, name: t.Name, load: a.teacherLoad(t.ID) }; });
    await D(async t => { const a = document.body._x_dataStack[0]; await a.run('saveTeacher', Object.assign({}, a.teacherById(t.id), { Unavailable: a.teacherById(t.id)._unav, Quota: t.load })); }, t);
    await idle();
    const cls = await D(() => { const a = document.body._x_dataStack[0]; return a.classes[0].ID; });
    const sub = await D(c => { const a = document.body._x_dataStack[0]; const s = a.subjects.find(s => !a.classAssignments(c).some(x => x.Subject_ID === s.ID)); return s ? s.ID : null; }, cls);
    let subId = sub;
    if (!subId) { await D(() => document.body._x_dataStack[0].run('saveSubject', { Name: 'مادة اختبار النصاب' })); await idle(); subId = await D(() => document.body._x_dataStack[0].subjects.find(s => s.Name === 'مادة اختبار النصاب').ID); }
    const n0 = await D(() => document.body._x_dataStack[0].data.Assignments.length);
    // أولوية النصاب: الخطة الحالية فيها معلمون فوق النصاب ← عرض الإلزام فوراً
    const over0 = await D(() => { const a = document.body._x_dataStack[0]; return a.overQuota.length + a.ttOverQuota.length; });
    await page.locator('[data-quota-priority]:visible button', { hasText: 'النصاب' }).click();
    await page.waitForFunction(() => document.body._x_dataStack[0].quotaFirst, null, { timeout: 10000 });
    if (over0) {
      await page.waitForSelector('.fixed:visible:has-text("إلزام الخطة الحالية بالنصاب")');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f43-enforce-confirm.png') });
      await page.click('.fixed:visible button:text-is("تأكيد")');
    }
    await idle();
    const en = await D(() => { const a = document.body._x_dataStack[0]; return { over: a.overQuota.length, vac: a.vacantTotal, bad: a.teachers.filter(t => a.teacherQuota(t) && (a.teacherLoad(t.ID) > a.teacherQuota(t) || a.tt.filter(e => e.teacherId === t.ID).length > a.teacherQuota(t))).map(t => t.Name), ttOver: a.ttOverQuota.length }; });
    assert(!en.over && !en.ttOver && !en.bad.length, JSON.stringify(en));
    const vac0 = en.vac;
    // معلم مكتمل النصاب: تأكيد ثم تُسجل الحصص «يحتاج مدرس»
    await D(([c, s, t]) => { const a = document.body._x_dataStack[0]; a.asgForm = { Class_ID: c, Subject_ID: s, Teacher_ID: t, Periods: 2, Max_Per_Day: 0, Notes: '' }; a.saveAsg(); }, [cls, subId, t.id]);
    await page.waitForSelector('.fixed:visible:has-text("مكتمل النصاب")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    const v1 = await D(([c, s]) => { const a = document.body._x_dataStack[0]; const v = a.data.Assignments.find(x => x.Class_ID === c && x.Subject_ID === s && a.isVacant(x)); return v && { id: v.ID, n: +v.Periods, total: a.vacantTotal }; }, [cls, subId]);
    assert(v1 && v1.n === 2 && v1.total === vac0 + 2, JSON.stringify(v1));
    assert(await D(id => document.body._x_dataStack[0].teacherLoad(id), t.id) === t.load, 'teacher load unchanged');
    // تعيين مدرس للحصص الشاغرة: نصابه يسع حصة واحدة ← يأخذها ويبقى 1
    const t2 = await D(id => { const a = document.body._x_dataStack[0]; const x = a.teachers.find(x => x.ID !== id); return { id: x.ID, load: a.teacherLoad(x.ID) }; }, t.id);
    await D(async t2 => { const a = document.body._x_dataStack[0]; await a.run('saveTeacher', Object.assign({}, a.teacherById(t2.id), { Unavailable: a.teacherById(t2.id)._unav, Quota: t2.load + 1 })); }, t2);
    await idle();
    await D(() => { const a = document.body._x_dataStack[0]; a.ttView = 'plan'; });
    await D(c => { document.body._x_dataStack[0].asgClass = c; }, cls);
    const vrow = page.locator('[data-vacant]').first();
    await vrow.waitFor();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f44-plan-vacant.png') });
    await vrow.locator('button:has(.fa-user-plus)').click();
    await page.waitForSelector('[data-vacant-note]:visible');
    await page.selectOption('select[x-model="asgForm.Teacher_ID"]', t2.id);
    await page.click('.fixed:visible button:text-is("حفظ")');
    await page.waitForSelector('.fixed:visible:has-text("يتبقى له 1")');
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    const v2 = await D(([c, s, t2]) => { const a = document.body._x_dataStack[0]; const rows = a.data.Assignments.filter(x => x.Class_ID === c && x.Subject_ID === s); return { t2: +((rows.find(x => x.Teacher_ID === t2) || {}).Periods || 0), vac: +((rows.find(x => a.isVacant(x)) || {}).Periods || 0) }; }, [cls, subId, t2.id]);
    assert(v2.t2 === 1 && v2.vac === 1, JSON.stringify(v2));
    // إعدادات الخطة في أولوية النصاب: معلم مكتمل النصاب لا يأخذ حصصاً أكثر (الحفظ يُرفض ولا يتغير شيء)
    const snapA = await D(() => JSON.stringify(document.body._x_dataStack[0].data.Assignments.map(a => [a.ID, +a.Periods, a.Teacher_ID]).sort()));
    const pg = await D(async ([c, s, t]) => { const a = document.body._x_dataStack[0]; a.openPs(); a.ps.cells[c + '|' + s] = { items: [{ t, p: 5 }], vac: 0, md: 0 }; a.ps.cells = Object.assign({}, a.ps.cells); const ok = await a.psSave(); a.ps.show = false; return ok; }, [cls, subId, t.id]);
    await idle();
    assert(!pg && await D(() => JSON.stringify(document.body._x_dataStack[0].data.Assignments.map(a => [a.ID, +a.Periods, a.Teacher_ID]).sort())) === snapA, 'quota blocks plan grid');
    // صفحة النصاب: لوحة «تحتاج مدرس»
    await D(() => { document.body._x_dataStack[0].ttView = 'quota'; });
    await page.waitForSelector('[data-vacant-panel]:visible');
    assert(/تحتاج مدرس لإكمال النصاب/.test(await page.locator('[data-vacant-panel]').textContent()), 'vacant panel');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f45-quota-vacant.png') });
    // أولوية الخطة: تنبيه وتأكيد ثم يُحفظ فوق النصاب
    await page.locator('[data-quota-priority]:visible button', { hasText: 'الخطة' }).click();
    await page.waitForFunction(() => !document.body._x_dataStack[0].quotaFirst, null, { timeout: 10000 }); await idle();
    await D(() => document.body._x_dataStack[0].run('saveSubject', { Name: 'مادة اختبار النصاب 2' })); await idle();
    const sub2 = await D(() => document.body._x_dataStack[0].subjects.find(s => s.Name === 'مادة اختبار النصاب 2').ID);
    await D(([c, s, t]) => { const a = document.body._x_dataStack[0]; a.asgForm = { Class_ID: c, Subject_ID: s, Teacher_ID: t, Periods: 2, Max_Per_Day: 0, Notes: '' }; a.saveAsg(); }, [cls, sub2, t.id]);
    await page.waitForSelector('.fixed:visible:has-text("حفظ على أي حال")');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f39-quota-confirm.png') });
    await page.click('.fixed:visible button:text-is("تأكيد")');
    await idle();
    assert(await D(id => document.body._x_dataStack[0].teacherLoad(id), t.id) === t.load + 2, 'saved over quota after confirm');
    const st = await D(id => document.body._x_dataStack[0].quotaRows.find(r => r.t.ID === id).state, t.id);
    assert(st === 'زيادة', st);
    await D(() => { const a = document.body._x_dataStack[0]; a.ttView = 'quota'; });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f40-quota-priority.png') });
    // القلم في صفحة النصاب: تعديل نصاب المعلم مباشرة
    const card = page.locator('.card', { hasText: t.name }).filter({ has: page.locator('[data-quota-edit]') }).first();
    await card.locator('[data-quota-edit]').click();
    const qi = card.locator('[data-quota-form] input');
    assert(await qi.inputValue() === String(t.load), 'prefilled ' + await qi.inputValue());
    await qi.fill(String(t.load + 6));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f41-quota-edit.png') });
    await qi.press('Enter');
    await idle();
    const after = await D(id => { const a = document.body._x_dataStack[0]; const r = a.quotaRows.find(r => r.t.ID === id); return { q: r.q, state: r.state, open: a.quotaEdit.id, unav: a.teacherById(id)._unav.length }; }, t.id);
    assert(after.q === t.load + 6 && after.state === 'عجز' && !after.open, JSON.stringify(after));
    // فارغ = الافتراضي، ورقم غير صحيح يُرفض
    await card.locator('[data-quota-edit]').click();
    await card.locator('[data-quota-form] input').fill('');
    await card.locator('[data-quota-form] button', { hasText: 'حفظ' }).click();
    await idle();
    assert(await D(id => { const a = document.body._x_dataStack[0]; return a.teacherById(id).Quota === '' && a.quotaRows.find(r => r.t.ID === id).q === a.defaultQuota; }, t.id), 'default quota');
    // خطة الحصص: قلم بجوار المعلم في جدول نصاب المعلمين يفتح نافذة المعلم
    await D(() => { document.body._x_dataStack[0].ttView = 'plan'; });
    const tr = page.locator('tr[data-plan-teacher]', { hasText: t.name }).first();
    await tr.locator('[data-plan-teacher-edit]').click();
    await page.waitForSelector('input[x-model="tchForm.Quota"]:visible');
    assert(await D(() => document.body._x_dataStack[0].tchForm.Name) === t.name, 'teacher modal');
    await page.fill('input[x-model="tchForm.Quota"]', String(t.load + 1));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'f42-plan-teacher-edit.png') });
    await page.locator('.fixed:visible button', { hasText: /حفظ/ }).last().click();
    await idle();
    assert(await tr.locator('td').nth(2).textContent() === String(t.load + 1), 'quota column updated');
  });

  await step('اقتراح تحسين الخطة: يناسب عدد الحصص الأسبوعية ونصاب المعلمين ثم التوليد', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.currentTab = 'timetable'; a.ttView = 'plan'; if (a.ttDirty) a.loadTT(); });
    // معلم فوق نصابه: نصابه أقل من حصصه بـ 3
    const setup = await app(async () => {
      const a = document.body._x_dataStack[0];
      const t = a.teachers.filter(x => a.teacherLoad(x.ID) >= 8).sort((x, y) => a.teacherLoad(y.ID) - a.teacherLoad(x.ID))[0];
      const q = a.teacherLoad(t.ID) - 3;
      await a.run('saveTeacher', Object.assign({}, t, { Unavailable: t._unav || [], Quota: q }), 'ok');
      return { id: t.ID, q, maxClass: Math.max(...a.classes.map(c => a.classLoad(c.ID))) };
    });
    await idle();
    await page.click('[data-plan-fix]');
    await page.waitForSelector('[data-plan-fix-modal]', { state: 'visible' });
    const target = Math.min(await app(() => document.body._x_dataStack[0].totalSlots), setup.maxClass - 2);
    await page.fill('[data-plan-target]', String(target));
    await page.locator('[data-plan-target]').dispatchEvent('change');
    const r = await app(() => { const p = document.body._x_dataStack[0].planFix; return { items: p.res.items.length, kinds: [...new Set(p.res.items.map(i => i.k))], before: p.res.before, after: p.res.after, notes: p.res.notes, target: p.target }; });
    assert(r.target === target && r.before.classes > 0 && r.after.classes === 0 && r.items > 0 && r.kinds.includes('reduce'), JSON.stringify(r));
    assert(r.after.teachers === 0 || r.notes.length, 'teacher fixed or explained: ' + JSON.stringify(r));
    await shot('f40-plan-fix');
    await page.click('[data-plan-apply]');
    await idle();
    const chk = await app(s => {
      const a = document.body._x_dataStack[0], t = a.teacherById(s.id);
      return { maxClass: Math.max(...a.classes.map(c => a.classLoad(c.ID))), tLoad: a.teacherLoad(s.id), q: a.teacherQuota(t), gen: a.genModal.show, view: a.ttView };
    }, setup);
    assert(chk.maxClass <= target && (chk.tLoad <= chk.q || r.notes.length) && chk.gen && chk.view === 'grid', JSON.stringify(chk));
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForFunction(() => !!document.body._x_dataStack[0].genModal.result, null, { timeout: 30000 });
    const g = await app(() => { const a = document.body._x_dataStack[0]; const r = a.genModal.result; return { un: r.unplaced.length, conf: a.ttConflicts, errors: r.errors.map(e => a.genErrorText(e)), unplaced: r.unplaced.slice(0, 8).map(u => a.className(u.classId) + "/" + a.subjectName(u.subjectId) + "/" + a.teacherName(u.teacherId) + ":" + u.count), notes: a.planFix.res && a.planFix.res.notes, loads: a.teachers.map(t => t.Name + "=" + a.teacherLoad(t.ID) + "/" + a.teacherQuota(t) + "/md" + t.Max_Per_Day + "/u" + (t._unav || []).length), cls: a.classes.map(c => c.Name + "=" + a.classLoad(c.ID)) }; });
    assert(g.un === 0 && g.conf === 0, JSON.stringify(g));
    await app(() => { const a = document.body._x_dataStack[0]; a.genModal.show = false; a.loadTT(); });
  });

  await step('تقرير الغياب بالأسماء من الرئيسية: الفترة وعدد أيام الغياب والطباعة وExcel', async () => {
    const pre = await app(async () => {
      const a = document.body._x_dataStack[0], c = a.classes[0], st = a.classStudents(c.ID).slice(0, 2);
      await a.run('saveAttendance', { Date: '2026-11-02', Kind: 'طلاب', Class_ID: c.ID, Records: { [st[0].ID]: 'غ', [st[1].ID]: 'غ' } });
      await a.run('saveAttendance', { Date: '2026-11-03', Kind: 'طلاب', Class_ID: c.ID, Records: { [st[0].ID]: 'غ' } });
      a.currentTab = 'home';
      return { s0: st[0].Name, s1: st[1].ID };
    });
    await idle();
    await page.click('[data-home-absrep]');
    await page.waitForSelector('#absNames', { state: 'visible' });
    await D(() => { const a = document.body._x_dataStack[0]; a.rep.from = '2026-11-01'; a.rep.to = '2026-11-30'; a.rep.classId = ''; a.rep.minAbs = 1; });
    const r = await app(n => { const a = document.body._x_dataStack[0], l = a.repAbsentList; const x = l.find(y => y.s.Name === n); return { view: a.attView, tab: a.currentTab, n: l.length, mine: x && x.n, dates: x && x.dates.join() }; }, pre.s0);
    assert(r.view === 'report' && r.tab === 'attendance' && r.n >= 2 && r.mine === 2 && r.dates === '2026-11-02,2026-11-03', JSON.stringify(r));
    await D(() => { document.body._x_dataStack[0].rep.minAbs = 2; });
    const r2 = await app(id => document.body._x_dataStack[0].repAbsentList.some(x => x.s.ID === id), pre.s1);
    assert(!r2, 'minAbs filter');
    await shot('f50-abs-names');
    const html = await printed(() => page.click('[data-abs-print]'), 'f51-abs-print');
    assert(html.includes('تقرير الغياب بالأسماء') && html.includes(pre.s0) && html.includes('أيام الغياب'), 'print');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-abs-xls]')]);
    const ExcelJS = require(path.join(LIBS || '', 'node_modules/exceljs'));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await dl.path());
    const cells = []; wb.worksheets[0].eachRow(r => r.eachCell(c => cells.push(String(c.value && c.value.richText ? c.value.richText.map(t => t.text).join('') : c.value))));
    const toast = await D(() => document.body._x_dataStack[0].toast.message);
    assert(/تقرير الغياب بالأسماء.*\.xlsx/.test(toast) && cells.includes(pre.s0) && cells.includes('أيام الغياب'), toast + ' ' + cells.slice(0, 12).join('|'));
    await D(() => { document.body._x_dataStack[0].rep.minAbs = 1; });
  });

  await step('صلاحيات مخصصة لكل صفحة: إضافة مستخدم بصلاحياته، الدخول به، وتعديلها', async () => {
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'المستخدمين' }).click();
    await D(() => { document.body._x_dataStack[0].userAddOpen = true; });
    await page.fill('input[placeholder="اسم المستخدم"] >> visible=true', 'perm1');
    await page.locator('input[placeholder^="كلمة المرور (6"]').fill('perm123');
    await page.selectOption('[data-user-role]', 'staff');
    await page.waitForSelector('[data-perm-grid]', { state: 'visible' });
    await page.uncheck('[data-perm-grid] [data-perm="finance-v"]');
    await page.check('[data-perm-grid] [data-perm="students-d"]');
    await shot('f52-perm-grid');
    await page.click('[data-user-add]');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Users.some(u => u.Username === 'perm1'), null, { timeout: 15000 });
    const pu = await app(() => JSON.parse(document.body._x_dataStack[0].data.Users.find(u => u.Username === 'perm1').Perms));
    assert(!pu.finance && pu.students === 'ved' && pu.attendance === 've', JSON.stringify(pu));
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('perm1', 'perm123');
    await page.waitForSelector('header', { timeout: 20000 });
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await synced();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { tabs: a.tabs.map(t => t.id), pay: a.data.FeePayments.length, del: a.can('students', 'd'), fin: a.can('finance'), plan: a.can('plan', 'e') }; });
    assert(!s.tabs.includes('finance') && s.tabs.includes('students') && s.pay === 0 && s.del && !s.fin && !s.plan, JSON.stringify(s));
    const blocked = await app(() => document.body._x_dataStack[0].callApi('saveExpense', { Date: '2026-12-01', Description: 'x', Amount: 5 }));
    assert(!blocked.success && /صلاحية/.test(blocked.error), JSON.stringify(blocked));
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('admin', 'secret1');
    await page.waitForSelector('header', { timeout: 20000 });
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await synced();
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'المستخدمين' }).click();
    await page.locator('[data-perm-edit]').nth(await app(() => document.body._x_dataStack[0].data.Users.findIndex(u => u.Username === 'perm1'))).click();
    await page.waitForSelector('#permEdit', { state: 'visible' });
    await page.check('#permEdit [data-perm="finance-e"]');
    await page.click('[data-perm-save]');
    await idle();
    const pu2 = await app(() => JSON.parse(document.body._x_dataStack[0].data.Users.find(u => u.Username === 'perm1').Perms));
    assert(pu2.finance === 've', JSON.stringify(pu2));
  });

  await step('الوضع المخصص لعدد الحصص: نسخة منفصلة للمدير، حصص لكل فصل، توليد وحفظ، تفريغ، وجدول الرئيسية', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.currentTab = 'timetable'; a.ttView = 'grid'; if (a.ttDirty) a.loadTT(); });
    await page.waitForSelector('#modeCard', { state: 'visible' });
    const before = await app(() => { const a = document.body._x_dataStack[0]; return { A: JSON.stringify(a.data.Assignments), T: JSON.stringify(a.data.Timetable), Q: JSON.stringify(a.data.Teachers.map(t => t.Quota)) }; });
    await page.click('[data-custom-toggle]');
    await page.click('button:has-text("تأكيد")');
    await idle();
    await page.waitForSelector('[data-custom-note]', { state: 'visible' });
    const c1 = await app(() => { const a = document.body._x_dataStack[0]; return { on: a.customOn, custom: a.custom, ax: a.data.Assignments_X.length, a: a.data.Assignments.length, tx: a.data.Timetable_X.length, tt: a.tt.length, px: a.periodsOf(true) }; });
    assert(c1.on && c1.custom && c1.ax === c1.a && c1.tx > 0 && c1.tt === c1.tx && c1.px === 7, JSON.stringify(c1));
    await shot('f53-custom-mode');
    // عدد الحصص المخصص 8، وأول فصل 6 حصص فقط
    const cid = await app(() => document.body._x_dataStack[0].classes[0].ID);
    await page.click('[data-class-periods]');
    await page.waitForSelector('#cpModal', { state: 'visible' });
    await page.fill('[data-cp-periods]', '8');
    await page.fill(`[data-cp-class="${cid}"]`, '6');
    await shot('f54-class-periods');
    await page.click('[data-cp-save]');
    await page.waitForTimeout(300);
    if (await page.locator('button:has-text("تأكيد")').isVisible()) await page.click('button:has-text("تأكيد")');
    await page.waitForFunction(() => !document.body._x_dataStack[0].cpEdit.show, null, { timeout: 15000 }).catch(async () => { throw new Error('cp not saved: ' + await D(() => document.body._x_dataStack[0].toast.message)); });
    await idle();
    const c2 = await app(id => { const a = document.body._x_dataStack[0]; return { p: a.periodsPerDay, base: a.basePeriods, cp: a.classPeriods(id), def: a.setting('Periods_Per_Day'), over: a.data.Timetable_X.filter(r => r.Class_ID === id && +r.Period >= 6).length }; }, cid);
    assert(c2.p === 8 && c2.base === 7 && c2.cp === 6 && c2.def === '7' && c2.over === 0, JSON.stringify(c2));
    // توليد وحفظ في الوضع المخصص
    await page.click('button:has-text("توليد تلقائي")');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForFunction(() => !!document.body._x_dataStack[0].genModal.result, null, { timeout: 30000 });
    const g = await app(id => { const a = document.body._x_dataStack[0]; return { un: a.genModal.result.unplaced.length, conf: a.ttConflicts, over: a.tt.filter(e => e.classId === id && e.period >= 6).length, p8: a.tt.filter(e => e.period === 7).length }; }, cid);
    assert(g.conf === 0 && g.over === 0, JSON.stringify(g));
    await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
    await idle();
    const c3 = await app(b => { const a = document.body._x_dataStack[0]; return { dirty: a.ttDirty, tx: a.data.Timetable_X.length, same: JSON.stringify(a.data.Timetable) === b.T && JSON.stringify(a.data.Assignments) === b.A && JSON.stringify(a.data.Teachers.map(t => t.Quota)) === b.Q }; }, before);
    assert(!c3.dirty && c3.tx > 0 && c3.same, JSON.stringify(c3));
    await shot('f55-custom-grid');
    // تفريغ حسابات المدرسين
    await page.click('[data-custom-clear]');
    await page.click('button:has-text("تأكيد")');
    await idle();
    const c4 = await app(b => { const a = document.body._x_dataStack[0]; return { ax: a.data.Assignments_X.length, tx: a.data.Timetable_X.length, q: a.teachers.every(t => a.teacherQuota(t) === 0), same: JSON.stringify(a.data.Assignments) === b.A }; }, before);
    assert(c4.ax === 0 && c4.tx === 0 && c4.q && c4.same, JSON.stringify(c4));
    // نسخ من جديد + جدول الرئيسية من المخصص
    await page.click('button:has-text("نسخ من الافتراضي من جديد")');
    await page.click('button:has-text("تأكيد")');
    await idle();
    await page.click('[data-home-custom]');
    await idle();
    const c5 = await app(() => { const a = document.body._x_dataStack[0]; return { home: a.homeCustom, ax: a.data.Assignments_X.length, a: a.data.Assignments.length }; });
    assert(c5.home && c5.ax === c5.a, JSON.stringify(c5));
    // تطبيق خطة المخصص على الافتراضي: خانة قلّت في المخصص تأخذ خطته + الحصص الزائدة لمعلمها في الافتراضي
    const ap = await app(async () => {
      const a = document.body._x_dataStack[0];
      const x = a.data.Assignments_X.find(r => r.Teacher_ID && +r.Periods >= 3);
      const t2 = a.teachers.find(t => t.ID !== x.Teacher_ID).ID;
      await a.run('savePlanGrid', { Cells: [{ Class_ID: x.Class_ID, Subject_ID: x.Subject_ID, Items: [{ Teacher_ID: x.Teacher_ID, Periods: +x.Periods - 2 }, { Teacher_ID: t2, Periods: 1 }], Vacant: 0, Max_Per_Day: x.Max_Per_Day }] });
      a.ttView = 'plan';
      return { id: x.ID, tid: x.Teacher_ID, t2, p: +x.Periods, c: x.Class_ID, s: x.Subject_ID };
    });
    await idle();
    await page.click('[data-custom-to-default]');
    await page.click('button:has-text("تأكيد")');
    await idle();
    const ad = await app(x => { const a = document.body._x_dataStack[0]; return a.data.Assignments.filter(r => r.Class_ID === x.c && r.Subject_ID === x.s && r.Teacher_ID).map(r => r.Teacher_ID + ':' + (+r.Periods)).sort().join(); }, ap);
    assert(ad === [ap.tid + ':' + (ap.p - 1), ap.t2 + ':1'].sort().join(), ad + ' / ' + JSON.stringify(ap));
    await shot('f56-custom-to-default');
    await D(() => { document.body._x_dataStack[0].ttView = 'grid'; });
    // الرجوع للافتراضي ثم إيقاف الوضع المخصص
    await page.click('[data-mode-default]');
    const c6 = await app(() => { const a = document.body._x_dataStack[0]; return { custom: a.custom, p: a.periodsPerDay, tt: a.tt.length, t: a.data.Timetable.length }; });
    assert(!c6.custom && c6.p === 7 && c6.tt === c6.t, JSON.stringify(c6));
    await page.click('[data-custom-toggle]');
    await page.click('button:has-text("تأكيد")');
    await idle();
    assert(!(await app(() => document.body._x_dataStack[0].customOn)), 'disabled');
  });

  await step('أولوية التوزيع (قاعدة إلزامية): النجمة لا تأتي أبداً بعد مادة عادية — التوليد، التعليم بالأحمر، ومنع التعديل اليدوي', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.currentTab = 'timetable'; a.ttView = 'plan'; if (a.ttDirty) a.loadTT(); });
    await page.waitForSelector('#priorityCard', { state: 'visible' });
    await page.check('[data-priority-toggle]');
    await idle();
    await page.waitForSelector('[data-priority-subs]', { state: 'visible' });
    // أكثر مادتين حصصاً في الخطة
    const subs = await app(() => { const a = document.body._x_dataStack[0], n = {}; a.planA.forEach(r => { n[r.Subject_ID] = (n[r.Subject_ID] || 0) + Number(r.Periods); });
      return Object.keys(n).sort((x, y) => n[y] - n[x]).slice(0, 2); });
    for (const id of subs) { await page.click(`[data-priority-sub="${id}"]`); await idle(); }
    const st = await app(() => { const a = document.body._x_dataStack[0]; return { on: a.priorityOn, active: a.priorityActive, subs: a.prioritySubs, stars: document.querySelectorAll('#priorityCard .fa-solid.fa-star.text-amber-500').length }; });
    assert(st.on && st.active && st.subs.length === 2 && subs.every(x => st.subs.includes(x)) && st.stars === 2, JSON.stringify(st));
    await shot('f57-priority-plan');
    // مقياس القاعدة: inv = (حصة نجمة، حصة عادية قبلها) في يوم الفصل — يجب أن تكون صفراً دائماً؛ lateStart = أيام فيها فراغ قبل النجمة
    const measure = `(ids, rows) => { const by = {}; let inv = 0, lateStart = 0, days = 0;
      rows.forEach(e => { (by[e.classId + '|' + e.day] = by[e.classId + '|' + e.day] || []).push(e); });
      Object.values(by).forEach(l => { const pr = l.filter(e => ids.includes(String(e.subjectId))); if (!pr.length) return; days++;
        pr.forEach(e => { inv += l.filter(x => x.period < e.period && !ids.includes(String(x.subjectId))).length; });
        const occ = new Set(l.map(x => x.period)); // «يوم متأخر»: حصة نجمة قبلها حصة فارغة
        if (pr.some(e => { for (let q = 0; q < e.period; q++) if (!occ.has(q)) return true; return false; })) lateStart++; });
      return { inv, lateStart, days }; }`;
    // الجدول المحفوظ (اتولد قبل تفعيل القاعدة) يظهر بالأحمر مع زر إعادة التوليد
    await D(() => { document.body._x_dataStack[0].ttView = 'grid'; });
    const old = await app(([ids, m]) => { const a = document.body._x_dataStack[0]; return Object.assign(eval(m)(ids, a.tt), { flagged: a.ttIssueCounts.prio || 0, conf: a.ttConflicts, fixable: a.ttConflictsFixable }); }, [subs, measure]);
    assert(old.inv > 0 && old.flagged > 0 && old.conf > 0 && old.fixable === 0, 'old timetable flagged: ' + JSON.stringify(old));
    await page.waitForSelector('[data-tt-prio-regen]', { state: 'visible' });
    assert(!(await page.isVisible('[data-tt-fix]')), 'auto-fix hidden for priority-only issues');
    // «إكمال الناقص» لا يبني فوق جدول مخالف للقاعدة، ويوجّه إلى التوليد الكامل
    const fillMsg = await app(() => { const a = document.body._x_dataStack[0]; a.openGenerate('fill'); a.runGenerate(); const m = a.toast.message; a.genModal.show = false; return m; });
    assert(/قاعدة الأولوية/.test(fillMsg) && /توليد كامل/.test(fillMsg), 'fill blocked: ' + fillMsg);
    await page.click('[data-tt-prio-regen]');
    await page.waitForSelector('[data-gen-priority]', { state: 'visible' });
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForFunction(() => !!document.body._x_dataStack[0].genModal.result, null, { timeout: 60000 });
    const g = await app(([ids, m]) => { const a = document.body._x_dataStack[0], r = a.genModal.result;
      return Object.assign(eval(m)(ids, a.tt), { stat: r.stats.priorityLate, statStart: r.stats.priorityLateStart, un: r.unplaced.length, conf: a.ttConflicts, ms: r.stats.ms, gaps: r.stats.classGaps }); }, [subs, measure]);
    console.log('   أولوية (قبل): ' + JSON.stringify(old) + ' — (بعد): ' + JSON.stringify(g));
    assert(g.inv === 0 && g.stat === 0 && g.conf === 0 && g.un === 0 && g.statStart === g.lateStart && g.ms >= 7000, JSON.stringify(g));
    // الرسالة الخضراء لو القاعدة محققة بالكامل، وإلا رسالة «لم تُكسر» مع السبب والنصائح
    await page.waitForSelector(g.statStart || g.un ? '[data-gen-priority-partial]' : '[data-gen-priority-ok]', { state: 'visible' });
    await shot('f58-priority-gen');
    await page.locator('.fixed:visible button:has(.fa-xmark)').first().click();
    await D(() => { document.body._x_dataStack[0].genModal.show = false; });
    assert(await page.locator('[data-prio-cell]').count() > 0, 'star on priority cells');
    await shot('f59-priority-grid');
    // منع التعديل اليدوي المخالف: تبديل يضع العادية قبل النجمة، واختيار نجمة بعد مادة عادية
    const man = await app(ids => { const a = document.body._x_dataStack[0];
      // فصل فيه مادة نجمة ومادة عادية، ويوم المعلمان متاحان فيه في الحصتين 1 و2
      const free = (x, d) => { const t = a.teacherById(x.Teacher_ID); return !(t && t._unav && (t._unav.includes(d + '-0') || t._unav.includes(d + '-1'))); };
      let c, P, N, d = -1;
      for (const k of a.classes) {
        const asg = a.planA.filter(x => String(x.Class_ID) === String(k.ID) && !a.isVacant(x));
        P = asg.find(x => ids.includes(String(x.Subject_ID))); N = asg.find(x => !ids.includes(String(x.Subject_ID)) && (!P || String(x.Teacher_ID) !== String(P.Teacher_ID)));
        if (!P || !N || a.classPeriods(k.ID) < 2) continue;
        d = a.days.findIndex((_, i) => free(P, i) && free(N, i));
        if (d >= 0) { c = String(k.ID); break; }
      }
      if (!c) return { err: 'no class/day' };
      const cell = (x, p) => ({ classId: c, day: d, period: p, subjectId: String(x.Subject_ID), teacherId: String(x.Teacher_ID), assignmentId: String(x.ID), locked: false });
      a.tt = [cell(P, 0), cell(N, 1)]; a.reindexTT();
      const okBefore = a.ttConflicts;
      a.swapCells(c, d, 0, d, 1);
      const swapMsg = a.toast.message, stayed = !!(a.cellAt(c, d, 0) && a.cellAt(c, d, 0).assignmentId === String(P.ID));
      a.tt = [cell(N, 0)]; a.reindexTT();
      a.cellModal = { show: false, classId: c, day: d, period: 1 };
      const block = a.cellOptionState(P).block;
      a.tt = [cell(P, 1)]; a.reindexTT();
      a.cellModal = { show: false, classId: c, day: d, period: 0 };
      const block2 = a.cellOptionState(N).block;
      a.loadTT();
      return { okBefore, swapMsg, stayed, block, block2 };
    }, subs);
    assert(man.okBefore === 0 && /قاعدة الأولوية/.test(man.swapMsg) && man.stayed && /قاعدة الأولوية.*لا توضع بعد/.test(man.block) && /قاعدة الأولوية.*لا توضع قبل/.test(man.block2), JSON.stringify(man));
    // خيار «كسر النجمة لتوازن الأيام»: يظهر مع القاعدة، نتيجته في نافذة التوليد، ويُحفظ مع الجدول
    await page.click('button:has-text("توليد تلقائي")');
    // الخيار داخل «خيارات متقدمة» (مطوية افتراضياً)
    if (!(await page.isVisible('[data-gen-adv-body]'))) await page.click('[data-gen-adv]');
    await page.waitForSelector('[data-gen-star-balance]', { state: 'visible' });
    assert(!(await page.isChecked('[data-gen-star-balance] input')), 'option off by default');
    await page.check('[data-gen-star-balance] input');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForFunction(() => !!document.body._x_dataStack[0].genModal.result, null, { timeout: 60000 });
    await page.waitForSelector('[data-gen-star-result]', { state: 'visible' });
    const sb = await app(([ids, m]) => { const a = document.body._x_dataStack[0], r = a.genModal.result;
      return Object.assign(eval(m)(ids, a.tt), { on: r.starBalance, broken: r.stats.priorityBroken, strict: r.stats.strictImbalance, imb: r.stats.dayImbalance, un: r.unplaced.length,
        conf: a.ttConflicts, prio: a.ttIssueCounts.prio || 0, bal: a.ttIssueCounts.prioBal || 0, text: a.genStarBalText }); }, [subs, measure]);
    console.log('   كسر النجمة للتوازن: ' + JSON.stringify(sb));
    assert(sb.on === true && sb.conf === 0 && sb.prio === 0 && sb.un === 0 && /★/.test(sb.text) && sb.imb <= sb.strict, JSON.stringify(sb));
    assert(sb.broken ? sb.bal > 0 && sb.broken <= sb.strict - sb.imb : sb.inv === 0 && sb.bal === 0, 'breaks only within the balance gain: ' + JSON.stringify(sb));
    await shot('f60-star-balance-gen');
    await page.locator('.fixed:visible button:has(.fa-xmark)').first().click();
    await D(() => { document.body._x_dataStack[0].genModal.show = false; });
    await page.click('button:has-text("حفظ الجدول")');
    await idle();
    const sv = await app(() => { const a = document.body._x_dataStack[0]; a.loadTT(); return { set: a.modeSetting('Priority_Balance', ''), on: a.starBalanceOn, dirty: a.ttDirty }; });
    assert(sv.set === '1' && sv.on === true && !sv.dirty, 'flag saved with the timetable: ' + JSON.stringify(sv));
    // مع الخيار: النجمة بعد العادية تنبيه برتقالي (لا تعارض)، لكن التبديل اليدوي لا يصنع كسراً جديداً
    const sbm = await app(ids => { const a = document.body._x_dataStack[0];
      const free = (x, d) => { const t = a.teacherById(x.Teacher_ID); return !(t && t._unav && (t._unav.includes(d + '-0') || t._unav.includes(d + '-1'))); };
      let c, P, N, d = -1;
      for (const k of a.classes) {
        const asg = a.planA.filter(x => String(x.Class_ID) === String(k.ID) && !a.isVacant(x));
        P = asg.find(x => ids.includes(String(x.Subject_ID))); N = asg.find(x => !ids.includes(String(x.Subject_ID)) && (!P || String(x.Teacher_ID) !== String(P.Teacher_ID)));
        if (!P || !N || a.classPeriods(k.ID) < 2) continue;
        d = a.days.findIndex((_, i) => free(P, i) && free(N, i));
        if (d >= 0) { c = String(k.ID); break; }
      }
      if (!c) return { err: 'no class/day' };
      const cell = (x, p) => ({ classId: c, day: d, period: p, subjectId: String(x.Subject_ID), teacherId: String(x.Teacher_ID), assignmentId: String(x.ID), locked: false });
      a.tt = [cell(N, 0), cell(P, 1)]; a.reindexTT();
      const warn = { conf: a.ttConflicts, bal: a.ttIssueCounts.prioBal || 0, prio: a.ttIssueCounts.prio || 0, orange: a.isTTWarn(a.cellAt(c, d, 1)) };
      a.ttStarBalance = false; a.reindexTT();
      const strictConf = a.ttConflicts;
      a.ttStarBalance = true; a.tt = [cell(P, 0), cell(N, 1)]; a.reindexTT();
      a.swapCells(c, d, 0, d, 1);
      const swapMsg = a.toast.message, stayed = a.cellAt(c, d, 0).assignmentId === String(P.ID);
      a.loadTT();
      return { warn, strictConf, swapMsg, stayed };
    }, subs);
    assert(sbm.warn.conf === 0 && sbm.warn.bal === 2 && sbm.warn.prio === 0 && sbm.warn.orange && sbm.strictConf === 2 && /قاعدة الأولوية/.test(sbm.swapMsg) && sbm.stayed, JSON.stringify(sbm));
    await D(() => { document.body._x_dataStack[0].ttView = 'plan'; });
    await page.uncheck('[data-priority-toggle]');
    await idle();
    assert(!(await app(() => document.body._x_dataStack[0].priorityOn)), 'priority off');
    assert(!(await app(() => document.body._x_dataStack[0].ttIssueCounts.prio)), 'no priority flags when off');
  });

  await step('الجدول: خطوات العمل + التعارض يفتح خانته + خيارات متقدمة مطوية + السحب والإفلات', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.loadTT(); a.goTab('timetable'); a.ttView = 'grid'; a.ttMode = 'class'; a.ttClass = a.classes[0].ID; });
    await page.waitForSelector('[data-tt-steps]', { state: 'visible' });
    const steps = () => D(() => [...document.querySelectorAll('[data-tt-step]')].map(e => e.dataset.ttStep + ':' + e.dataset.st));
    const st0 = await steps();
    assert(st0.length === 3 && /^gen:(ok|warn)$/.test(st0[1]) && /^rev:(ok|warn)$/.test(st0[2]), JSON.stringify(st0));
    // تعارض معلم: ننقل حصة لخانة المعلم فيها مشغول في فصل آخر
    const cf = await D(() => {
      const a = document.body._x_dataStack[0];
      for (const e of a.tt) {
        if (e.locked) continue;
        const o = a.tt.find(y => y.teacherId === e.teacherId && y.classId !== e.classId && !(y.day === e.day && y.period === e.period) && y.period < a.classDayP(e.classId, y.day));
        if (!o) continue;
        const other = a.cellAt(e.classId, o.day, o.period);
        if (other && other.locked) continue;
        if (other) { other.day = e.day; other.period = e.period; }
        e.day = o.day; e.period = o.period;
        a.tt = a.tt.slice(); a.ttDirty = true; a.reindexTT();
        a.ttClass = a.classes.find(c => c.ID !== e.classId && c.ID !== o.classId).ID;
        return { key: e.classId + '|' + e.day + '|' + e.period, conf: a.ttConflicts };
      }
      return null;
    });
    assert(cf && cf.conf >= 2, JSON.stringify(cf));
    assert((await steps())[2] === 'rev:danger', JSON.stringify(await steps()));
    await page.waitForSelector('[data-issue-kind="teacher"] [data-issue-cell]', { state: 'visible' });
    await page.locator('[data-issue-kind="teacher"] [data-issue-cell]').first().click();
    await page.waitForTimeout(150);
    const fl = await D(() => { const a = document.body._x_dataStack[0], el = document.querySelector('[data-cell="' + a.ttFlash + '"]'); return { flash: a.ttFlash, cls: a.ttClass, has: !!el && el.classList.contains('tt-flash'), red: !!el && /ring-rose-500/.test(el.className) }; });
    assert(fl.flash && fl.flash.startsWith(fl.cls + '|') && fl.has && fl.red, JSON.stringify(fl));
    await shot('n05-tt-issue-flash');
    // نافذة التوليد: الأساسي ظاهر والمتقدم مطوي بملخص لما هو مفعّل (يبقى مفتوحاً خلال الجلسة لو فتحه المستخدم)
    await D(() => { const a = document.body._x_dataStack[0]; a.loadTT(); a.genAdv = false; });
    await page.click('button:has-text("توليد تلقائي")');
    await page.waitForSelector('[data-gen-adv]', { state: 'visible' });
    assert(!(await page.isVisible('[data-gen-adv-body]')), 'advanced collapsed by default');
    await page.click('[data-gen-adv]');
    await page.waitForSelector('[data-gen-adv-body]', { state: 'visible' });
    await page.check('[data-gen-adv-body] input[x-model="genModal.thorough"]');
    assert(/بحث أعمق/.test(await page.textContent('[data-gen-adv]')), 'summary shows thorough');
    await D(() => { const a = document.body._x_dataStack[0]; a.genModal.show = false; a.genAdv = false; });
    // السحب والإفلات في الكمبيوتر: تبديل حصتين بنفس قواعد التبديل
    await page.setViewportSize({ width: 1366, height: 860 });
    const pr = await D(() => {
      const a = document.body._x_dataStack[0], c = a.ttClass;
      const free = (e, d, p) => !e || (!a.teacherCells(e.teacherId, d, p).some(o => o.classId !== c) && !a.isUnavailable(a.teacherById(e.teacherId), d, p));
      const cells = a.tt.filter(e => e.classId === c && !e.locked);
      for (const x of cells) for (const y of cells) {
        if (x === y || x.teacherId === y.teacherId || x.day === y.day) continue;
        if (free(x, y.day, y.period) && free(y, x.day, x.period)) return { c, a: [x.day, x.period], b: [y.day, y.period], ax: x.assignmentId, by: y.assignmentId };
      }
      return null;
    });
    assert(pr, 'no valid drag pair');
    // السحب متاح بعد أن يلتقط التطبيق عرض الكمبيوتر (تغيّر media query يصل في الإطار التالي)، والجدول في منتصف الشاشة
    const src = '[data-cell="' + pr.c + '|' + pr.a.join('|') + '"]', dst = '[data-cell="' + pr.c + '|' + pr.b.join('|') + '"]';
    await page.waitForSelector(src + '[draggable="true"]');
    await page.locator('[data-tt-grid]').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.dragAndDrop(src, dst);
    const dd = await D(pr => { const a = document.body._x_dataStack[0]; return { at: (a.cellAt(pr.c, pr.b[0], pr.b[1]) || {}).assignmentId, back: (a.cellAt(pr.c, pr.a[0], pr.a[1]) || {}).assignmentId, dirty: a.ttDirty, drag: a.ttDrag }; }, pr);
    assert(dd.at === pr.ax && dd.back === pr.by && dd.dirty && !dd.drag, JSON.stringify({ dd, pr }));
    await shot('n06-tt-drag-drop');
    await D(() => { const a = document.body._x_dataStack[0]; a.loadTT(); a.goTab('home'); });
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await step('الرئيسية «مطلوب اليوم»: كل بند يفتح مكان الحل', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.profile.show = false; a.goTab('home'); });
    await page.waitForSelector('[data-todo]', { state: 'visible' });
    const t0 = await D(() => {
      const a = document.body._x_dataStack[0];
      return { keys: a.todoItems.map(t => t.key), shown: [...document.querySelectorAll('[data-todo-item]')].map(e => e.dataset.todoItem), lv: a.todoItems.map(t => t.lvl),
        unpaid: a.isGovFees ? a.activeStudents.filter(s => a.feeStatus(s) === 'لم يسدد').length : -1, att: !!(a.schoolDay && a.schoolDay.isToday && a.missingClasses.length), conf: a.ttConflicts };
    });
    assert(t0.keys.length && JSON.stringify(t0.keys) === JSON.stringify(t0.shown), JSON.stringify(t0));
    assert(t0.keys.includes('att') === t0.att && t0.keys.includes('ttConf') === !!t0.conf, JSON.stringify(t0));
    // الأحمر أولاً ثم البرتقالي ثم خطوات الإعداد
    const rk = { danger: 0, warn: 1, info: 2 };
    assert(t0.lv.every((l, i) => !i || rk[t0.lv[i - 1]] <= rk[l]), 'order ' + JSON.stringify(t0.lv));
    if (t0.unpaid > 0) {
      assert(t0.keys.includes('fees'), 'fees item');
      await page.click('[data-todo-item="fees"]');
      const f = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, flt: a.feeFilter, n: a.feeStudents.length }; });
      assert(f.tab === 'finance' && f.flt === 'لم يسدد' && f.n === t0.unpaid, JSON.stringify(f));
      await D(() => { const a = document.body._x_dataStack[0]; a.feeFilter = ''; a.goTab('home'); });
    }
    // تعديل على الجدول لم يُحفظ ← بند برتقالي يفتح الجدول
    await D(() => { document.body._x_dataStack[0].ttDirty = true; });
    await page.waitForSelector('[data-todo-item="ttDirty"]', { state: 'visible' });
    await shot('n04-home-todo');
    await page.click('[data-todo-item="ttDirty"]');
    const g = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, v: a.ttView }; });
    assert(g.tab === 'timetable' && g.v === 'grid', JSON.stringify(g));
    await D(() => { const a = document.body._x_dataStack[0]; a.ttDirty = false; a.loadTT(); a.goTab('home'); });
    await page.waitForSelector('[data-todo-item="ttDirty"]', { state: 'detached' });
  });

  await step('التنقل: شريط الموبايل + «المزيد» + القائمة الجانبية المجمّعة + البحث السريع Ctrl+K', async () => {
    await D(() => { const a = document.body._x_dataStack[0]; a.profile.show = false; a.goTab('home'); });
    // الموبايل: المدير عنده 8 أقسام ← أهم 4 + «المزيد»
    const nb = await D(() => [...document.querySelectorAll('[data-bottom-nav] [data-nav-tab]')].map(e => e.dataset.navTab));
    assert(JSON.stringify(nb) === JSON.stringify(['home', 'attendance', 'timetable', 'students']), JSON.stringify(nb));
    await page.click('[data-more-btn]');
    await page.waitForSelector('[data-more-sheet]', { state: 'visible' });
    const more = await D(() => [...document.querySelectorAll('[data-more-sheet] [data-more-tab]')].map(e => e.dataset.moreTab));
    assert(JSON.stringify(more) === JSON.stringify(['grades', 'finance', 'forms', 'admin']), JSON.stringify(more));
    await shot('n01-more-sheet');
    await page.click('[data-more-tab="finance"]');
    await page.waitForSelector('[data-more-sheet]', { state: 'hidden' });
    const m1 = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, more: a.moreOpen, label: document.querySelector('[data-more-btn]').textContent.trim() }; });
    assert(m1.tab === 'finance' && !m1.more && /المالية|المصروفات/.test(m1.label), JSON.stringify(m1));
    // البحث السريع: طالب بجزء من اسمه بدون همزات ← Enter يفتح ملفه
    await page.keyboard.press('Control+k');
    await page.waitForSelector('[data-qs-input]', { state: 'visible' });
    const stu = await D(() => { const a = document.body._x_dataStack[0]; return a.activeStudents.find(s => s.Name.trim().split(' ').length >= 2) || a.activeStudents[0]; });
    await page.fill('[data-qs-input]', stu.Name.trim().split(' ').slice(0, 2).join(' ').replace(/[أإآ]/g, 'ا'));
    const k1 = await D(() => ({ kinds: [...document.querySelectorAll('[data-qs-row]')].map(e => e.dataset.kind), first: document.body._x_dataStack[0].qsResults[0].key }));
    assert(k1.kinds[0] === 'student' && k1.first.startsWith('s:'), JSON.stringify(k1));
    await shot('n02-quick-search');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-qs]', { state: 'hidden' });
    const p1 = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, show: a.profile.show, id: a.profile.id }; });
    assert(p1.tab === 'students' && p1.show && 's:' + p1.id === k1.first, JSON.stringify(p1));
    await D(() => { document.body._x_dataStack[0].profile.show = false; });
    // فصل ← قائمة طلابه، وصفحة فرعية بالاسم ← تفتح مباشرة، والأسهم تنقل الاختيار
    const cls = await D(() => document.body._x_dataStack[0].classes[1]);
    await page.click('[data-qs-open]');
    await page.fill('[data-qs-input]', cls.Name);
    const k2 = await D(() => [...document.querySelectorAll('[data-qs-row]')].map(e => e.dataset.kind));
    const ci = k2.indexOf('class');
    assert(ci >= 0, JSON.stringify(k2));
    for (let i = 0; i < ci; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const c1 = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, cls: a.stuClass }; });
    assert(c1.tab === 'students' && c1.cls === String(cls.ID), JSON.stringify(c1));
    await page.keyboard.press('Control+k');
    await page.fill('[data-qs-input]', 'الانذارات');
    await page.keyboard.press('Enter');
    const w1 = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, v: a.attView, q: a.qs.show }; });
    assert(w1.tab === 'attendance' && w1.v === 'warn' && !w1.q, JSON.stringify(w1));
    await page.keyboard.press('Control+k');
    await page.fill('[data-qs-input]', 'zzzz لا يوجد');
    assert(!(await page.locator('[data-qs-row]').count()), 'no results');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-qs]', { state: 'hidden' });
    await D(() => { const a = document.body._x_dataStack[0]; a.stuClass = ''; a.attView = 'take'; });
    // الكمبيوتر: مجموعات القائمة الجانبية والأقسام الفرعية للصفحة الحالية
    await page.setViewportSize({ width: 1366, height: 860 });
    const g = await D(() => [...document.querySelectorAll('[data-side-group]')].map(e => e.dataset.sideGroup + ':' + [...e.querySelectorAll('[data-side-tab]')].map(b => b.dataset.sideTab).join(',')));
    assert(JSON.stringify(g) === JSON.stringify(['main:home', 'daily:attendance,timetable', 'academic:students,grades', 'manage:finance,forms,admin']), JSON.stringify(g));
    await page.click('[data-side-tab="timetable"]');
    await page.click('[data-side-sub="timetable:duty"]');
    assert(await D(() => document.body._x_dataStack[0].ttView) === 'duty', 'side sub duty');
    await page.click('[data-side-tab="admin"]');
    await page.click('[data-side-sub="admin:teachers"]');
    const s1 = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, v: a.admView, subs: document.querySelectorAll('[data-side-sub]').length, plat: a.platTile, on: document.querySelector('[data-side-sub].on')?.dataset.sideSub }; });
    // 6 روابط + «المدارس المشتركة» للمدير الأساسي (مالك المنصة أو قبل التفعيل)
    assert(s1.tab === 'admin' && s1.v === 'teachers' && s1.subs === (s1.plat ? 7 : 6) && s1.on === 'admin:teachers', JSON.stringify(s1));
    await page.mouse.move(5, 5); await page.waitForTimeout(300);
    await shot('n03-desktop-sidebar');
    await D(() => { const a = document.body._x_dataStack[0]; a.ttView = 'grid'; a.admView = 'classes'; a.goTab('home'); });
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await step('الحذف البسيط بـ«تراجع» 5 ثوانٍ: يرجع العنصر، أو يُحذف بعد المهلة، والممنوع لا يختفي', async () => {
    const A = () => document.body._x_dataStack[0];
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('admin'); a.admView = 'subjects'; });
    await idle();
    await D(() => document.body._x_dataStack[0].run('saveSubject', { Name: 'مادة للحذف', Color: '#64748b', Notes: '' }));
    await idle();
    const row = page.locator('[data-sub-row]', { hasText: 'مادة للحذف' });
    await row.waitFor({ state: 'visible' });
    // 1) حذف ثم تراجع: الصف يرجع ولا يُرسل شيء للخادم
    await row.locator('button:has(.fa-trash)').click();
    await page.waitForSelector('[data-undo-bar]', { state: 'visible' });
    assert(!(await row.isVisible()), 'row hidden while pending');
    assert(/مادة للحذف/.test(await page.textContent('[data-undo-bar]')), 'undo text');
    await shot('u01-undo-bar');
    await page.click('[data-undo]');
    await row.waitFor({ state: 'visible' });
    assert(!(await page.locator('[data-undo-bar]').count()), 'bar closed');
    await page.waitForTimeout(5600);
    assert(await D(() => document.body._x_dataStack[0].data.Subjects.some(s => s.Name === 'مادة للحذف')), 'kept after undo');
    // 2) حذف بدون تراجع: يُرسل بعد المهلة
    await row.locator('button:has(.fa-trash)').click();
    await page.waitForSelector('[data-undo-bar]', { state: 'visible' });
    await page.waitForFunction(() => !document.body._x_dataStack[0].data.Subjects.some(s => s.Name === 'مادة للحذف'), null, { timeout: 12000 });
    await page.waitForSelector('[data-undo-bar]', { state: 'detached' });
    assert(!(await D(() => Object.keys(document.body._x_dataStack[0].delPending).length)), 'no pending');
    // 3) حذف ممنوع (فصل به طلاب): رسالة الخادم فوراً والصف لا يختفي
    await D(() => { document.body._x_dataStack[0].admView = 'classes'; });
    const crow = page.locator('[data-cls-row]').first();
    await crow.waitFor({ state: 'visible' });
    await crow.locator('button:has(.fa-trash)').click();
    await page.waitForSelector('text=لا يمكن حذف فصل به طلاب');
    assert(await crow.isVisible() && !(await page.locator('[data-undo-bar]').count()), 'blocked delete stays');
  });

  await step('أخطاء الخانات: الرسالة تحت الخانة نفسها بإطار أحمر وتختفي مع التعديل', async () => {
    await tab('الطلاب');
    await D(() => document.body._x_dataStack[0].openStudentModal());
    await page.waitForSelector('[data-fe="stu.Name"]', { state: 'visible' });
    await page.locator('.fixed:visible button', { hasText: /^حفظ/ }).last().click();
    // x-show يُظهر العنصر في الإطار التالي، والتركيز بعده
    await page.waitForFunction(() => { const el = document.querySelector('[data-fe="stu.Name"]'); return document.activeElement === el && getComputedStyle(el.nextElementSibling).display !== 'none'; }, null, { timeout: 5000 }).catch(() => {});
    const e1 = await D(() => { const el = document.querySelector('[data-fe="stu.Name"]'); const msg = el.nextElementSibling; return { bad: el.hasAttribute('data-bad'), msg: msg && getComputedStyle(msg).display !== 'none' ? msg.textContent : '', focus: document.activeElement === el }; });
    assert(e1.bad && e1.msg === 'أدخل اسم الطالب' && e1.focus, JSON.stringify(e1));
    await shot('u02-field-error');
    await page.type('[data-fe="stu.Name"]', 'أ');
    assert(!(await D(() => document.querySelector('[data-fe="stu.Name"]').hasAttribute('data-bad'))), 'cleared on input');
    await D(() => { document.body._x_dataStack[0].stuModal.show = false; });
    // نموذج داخل الصفحة: إضافة مستخدم بكلمة مرور قصيرة ← الخطأ من الخادم على خانة كلمة المرور
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('admin'); a.admView = 'users'; a.userAddOpen = true; });
    await page.fill('[data-fe="usr.username"]', 'short_pw');
    await page.fill('[data-fe="usr.password"]', '123');
    await page.click('[data-user-add]');
    await idle();
    const e2 = await D(() => { const a = document.body._x_dataStack[0]; return { fe: a.fe, bad: document.querySelector('[data-fe="usr.password"]').hasAttribute('data-bad') }; });
    assert(e2.bad && /قصيرة/.test(e2.fe['usr.password'] || ''), JSON.stringify(e2));
    await D(() => { const a = document.body._x_dataStack[0]; a.admView = 'classes'; });
    assert(!Object.keys(await D(() => document.body._x_dataStack[0].fe)).length, 'cleared on page change');
  });

  await step('رصد الكنترول كالجدول: Enter و↓↑ بين الطلاب، حفظ تلقائي «اتحفظ ✓»، وجدول كل المواد بالأسهم', async () => {
    // صف وامتحان لهما مواد وطلاب وغير معتمدين
    const findOpen = () => D(() => {
      const a = document.body._x_dataStack[0];
      for (const ss of ['mid', 'final', 'second']) for (const g of a.grades) {
        const R = a.ctlResultOf(g, ss);
        if (R.subs.length >= 2 && R.rows.length > 2 && !R.cfg.locked) return { ss, g };
      }
      return null;
    });
    let pick = await findOpen();
    if (!pick) {
      // خطوات سابقة (حذف البيانات / الترحيل) قد تترك الكنترول بلا مواد مفتوحة: نجهّز مواد صف فيه طلاب
      const ready = await D(() => {
        const a = document.body._x_dataStack[0];
        for (const g of a.grades) {
          if (a.ctlGradeStudents(g).length <= 2) continue;
          const ss = ['mid', 'final'].find(x => !a.ctlCfgOf(g, x).locked);
          if (ss) { a.ctlSetSession(ss); a.ctlSetGrade(g); a.openCtl('setup'); return { g, ss, subs: a.subjects.length }; }
        }
        return null;
      });
      assert(ready && ready.subs >= 2, 'no grade for control entry: ' + JSON.stringify(ready));
      await page.waitForSelector('#ctlSetupSave', { state: 'visible' });
      await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetup.list.forEach((x, i) => { x.on = i < 3; x.max = 50; x.pass = 25; x.total = true; }); });
      await page.click('#ctlSetupSave');
      await idle(); await sent();
      pick = await findOpen();
    }
    assert(pick, 'no open control entry');
    await D(p => { const a = document.body._x_dataStack[0]; a.ctlSetSession(p.ss); a.ctlSetGrade(p.g); a.openCtl('entry'); a.setCtlAuto(true); a.setCtlGrid(false); a.ctl.cls = ''; a.ctl.q = ''; }, pick);
    await page.waitForSelector('#ctlEntryList input[data-gr="2"]', { state: 'visible' });
    const first = page.locator('#ctlEntryList input[data-gr="0"]');
    await first.click();
    await page.keyboard.type('17');
    await page.keyboard.press('Enter');
    assert(await D(() => document.activeElement.dataset.gr) === '1', 'enter → next');
    await page.keyboard.press('ArrowDown');
    assert(await D(() => document.activeElement.dataset.gr) === '2', 'down → next');
    await page.keyboard.press('ArrowUp');
    assert(await D(() => document.activeElement.dataset.gr) === '1', 'up → previous');
    // الحفظ التلقائي بعد التوقف عن الكتابة
    await page.waitForSelector('[data-ctl-save-st][data-st="saved"]', { state: 'visible', timeout: 15000 });
    await shot('u03-autosave');
    const sv = await D(() => { const a = document.body._x_dataStack[0], sub = a.ctl.subject, sid = document.querySelector('#ctlEntryList input[data-gr="0"]').dataset.sid; return { v: (a.ctlScoresOf(a.ctl.session)[sub] || {})[sid], n: a.ctlChanges.n, txt: document.querySelector('[data-ctl-save-st]').textContent.trim() }; });
    assert(String(sv.v) === '17' && sv.n === 0 && /اتحفظ/.test(sv.txt), JSON.stringify(sv));
    // جدول كل المواد على الكمبيوتر: ← المادة التالية، ↓ الطالب التالي
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.waitForFunction(() => document.body._x_dataStack[0].wide);
    await page.click('[data-ctl-grid-btn]');
    await page.waitForSelector('#ctlGrid input[data-gr="0"]', { state: 'visible' });
    const g0 = await D(() => { const a = document.body._x_dataStack[0]; return { cols: a.ctlSubjects.length, inputs: document.querySelectorAll('#ctlGrid input').length, rows: Math.min(a.ctl.limit, a.ctlGridRows.length) }; });
    assert(g0.cols >= 2 && g0.inputs >= g0.rows, JSON.stringify(g0));
    const cell = page.locator('#ctlGrid input[data-gr="0"]').first();
    await cell.click();
    const c0 = await D(() => document.activeElement.dataset.gc);
    await page.keyboard.press('ArrowLeft');
    const c1 = await D(() => document.activeElement.dataset.gc);
    await page.keyboard.press('ArrowDown');
    const r1 = await D(() => document.activeElement.dataset.gr);
    await page.keyboard.press('ArrowRight');
    const c2 = await D(() => document.activeElement.dataset.gc);
    assert(+c1 > +c0 && r1 === '1' && +c2 < +c1, JSON.stringify({ c0, c1, r1, c2 }));
    await shot('u04-control-grid');
    await page.click('[data-ctl-layout] button:has-text("مادة مادة")');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => !document.body._x_dataStack[0].wide);
    await D(() => { const a = document.body._x_dataStack[0]; a.ctlSetSession('mid'); a.ctlSetGrade(a.grades[0]); a.ctlGo('dash'); });
  });

  await step('حالات فارغة مفيدة + ألوان موحدة + زر رئيسي واحد في كل شاشة', async () => {
    // بحث بلا نتيجة: الحالة الفارغة تشرح السبب وزرها يرجّع القائمة
    await tab('الطلاب');
    await page.fill('input[x-model="stuSearch"]', 'zzzz-لا-يوجد');
    await page.waitForSelector('[data-empty="students-filter"]', { state: 'visible' });
    assert(!(await page.locator('[data-empty="students"]').isVisible()), 'no "no students" state');
    await shot('v01-empty-filter');
    await page.click('[data-empty="students-filter"] button');
    await page.waitForSelector('[data-empty="students-filter"]', { state: 'hidden' });
    assert(await D(() => { const a = document.body._x_dataStack[0]; return !a.stuSearch && a.filteredStudents.length > 0; }), 'filter cleared');
    // فلتر امتحانات بلا نتيجة
    if (await D(() => document.body._x_dataStack[0].examCount)) {
      await D(() => { const a = document.body._x_dataStack[0]; a.openCtl('exams'); a.exSubject = 'no-such'; });
      await page.waitForSelector('[data-empty="exams-filter"]', { state: 'visible' });
      await page.click('[data-empty="exams-filter"] button');
      assert(await D(() => document.body._x_dataStack[0].exSubject) === '', 'exams filter cleared');
    } else {
      await D(() => document.body._x_dataStack[0].openCtl('exams'));
      await page.waitForSelector('[data-empty="exams"]', { state: 'visible' });
    }
    // الألوان: سدد أخضر، لم يسدد برتقالي، معفي رمادي
    const fc = await D(() => { const a = document.body._x_dataStack[0]; return [a.feeChip('سدد'), a.feeChip('لم يسدد'), a.feeChip('معفي')]; });
    assert(/emerald/.test(fc[0]) && /amber/.test(fc[1]) && /slate/.test(fc[2]), JSON.stringify(fc));
    // زر رئيسي واحد ظاهر في كل شاشة
    const primaries = () => D(() => [...document.querySelectorAll('.btn-p')].filter(b => b.offsetParent && getComputedStyle(b).visibility !== 'hidden').map(b => b.textContent.trim().slice(0, 30)));
    const views = [
      ['home', () => document.body._x_dataStack[0].goTab('home')],
      ['students', () => document.body._x_dataStack[0].goTab('students')],
      ['timetable', () => { const a = document.body._x_dataStack[0]; a.goTab('timetable'); a.ttView = 'grid'; }],
      ['exams', () => document.body._x_dataStack[0].openCtl('exams')],
      ['classes', () => { const a = document.body._x_dataStack[0]; a.goTab('admin'); a.admView = 'classes'; a.distOpen = true; }],
      ['finance', () => document.body._x_dataStack[0].goTab('finance')]
    ];
    for (const [name, go] of views) {
      await D(go); await page.waitForTimeout(250);
      const p = await primaries();
      assert(p.length <= 1, name + ': ' + JSON.stringify(p));
    }
    await D(() => { const a = document.body._x_dataStack[0]; a.distOpen = false; a.goTab('home'); });
  });

  await step('الموبايل: أزرار لمس مريحة + جدول المالية بطاقات + أول عمود ثابت + الحفظ أسفل الشاشة', async () => {
    const box = sel => D(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }), sel);
    // أزرار الأيقونات في القوائم (تعديل/حذف) 40×40 على الأقل
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('admin'); a.admView = 'teachers'; });
    await page.waitForSelector('[data-tch-row]', { state: 'visible' });
    const ic = await box('[data-tch-row] button.p-2');
    assert(ic.length && ic.every(([w, h]) => w >= 40 && h >= 40), JSON.stringify(ic.slice(0, 4)));
    // زر غلق النافذة 44×44، وزر الحفظ في نافذة طويلة ظاهر أسفلها بدون تمرير
    await D(() => document.body._x_dataStack[0].openStudentModal());
    await page.waitForSelector('[data-fe="stu.Name"]', { state: 'visible' });
    await page.waitForTimeout(450);   // بعد انتهاء حركة فتح النافذة
    const md = await D(() => {
      const x = [...document.querySelectorAll('button.text-slate-400.text-xl')].find(e => e.offsetParent), sv = [...document.querySelectorAll('.modal-act')].find(e => e.offsetParent);
      const xr = x.getBoundingClientRect(), r = sv.getBoundingClientRect();
      return { x: [Math.round(xr.width), Math.round(xr.height)], top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, scroll: sv.closest('.overflow-y-auto').scrollHeight > sv.closest('.overflow-y-auto').clientHeight };
    });
    assert(md.x[0] >= 44 && md.x[1] >= 44 && md.scroll && md.bottom <= md.vh && md.top > md.vh * 0.6, JSON.stringify(md));
    await shot('m01-modal-sticky-save');
    await D(() => { document.body._x_dataStack[0].stuModal.show = false; });
    // أزرار حالة الحضور 40px
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('attendance'); a.attView = 'take'; });
    await page.waitForSelector('.att-st', { state: 'visible' });
    const at = await box('.att-st');
    assert(at.length && at.every(([, h]) => h >= 40), JSON.stringify(at.slice(0, 3)));
    // جدول المالية (مدرسة خاصة) بطاقات على الموبايل
    if (await D(() => !document.body._x_dataStack[0].isGovFees)) {
      await D(() => { const a = document.body._x_dataStack[0]; a.goTab('finance'); a.finView = 'collect'; });
      await page.waitForSelector('[data-fin-table] tr td', { state: 'visible' });
      const fc = await D(() => { const t = document.querySelector('[data-fin-table]'), rows = [...t.querySelectorAll('tr')]; return { head: getComputedStyle(rows[0]).display, row: getComputedStyle(rows[1]).display, label: getComputedStyle(rows[1].querySelector('td[data-l]'), '::before').content, w: t.scrollWidth <= t.parentElement.clientWidth + 1 }; });
      assert(fc.head === 'none' && fc.row === 'grid' && /المطلوب/.test(fc.label) && fc.w, JSON.stringify(fc));
      await shot('m02-finance-cards');
    }
    // الجدول: أيام ثابتة عند التمرير، وشريط الحفظ أسفل الشاشة فوق شريط التنقل
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('timetable'); a.ttView = 'grid'; a.ttMode = 'class'; });
    await page.waitForSelector('[data-tt-grid] .tt-day', { state: 'visible' });
    assert(await D(() => getComputedStyle(document.querySelector('[data-tt-grid] .tt-day')).position) === 'sticky', 'sticky day column');
    await D(() => { document.body._x_dataStack[0].ttDirty = true; });
    await page.waitForSelector('[data-tt-savebar]', { state: 'visible' });
    const sb = await D(() => { const r = document.querySelector('[data-tt-savebar]').getBoundingClientRect(), n = document.querySelector('nav[data-bottom-nav]').getBoundingClientRect(); return { bottom: Math.round(r.bottom), nav: Math.round(n.top), vh: innerHeight }; });
    assert(sb.bottom <= sb.nav && sb.bottom > sb.vh - 220, JSON.stringify(sb));
    await shot('m03-tt-savebar');
    await page.click('[data-tt-savebar] button[title="تراجع عن التعديلات"]');
    await page.waitForSelector('[data-tt-savebar]', { state: 'hidden' });
    await D(() => document.body._x_dataStack[0].goTab('home'));
  });

  await step('معالج الإعداد: 5 خطوات بشريط تقدم + إضافة سريعة + شريط الرجوع + الإخفاء والفتح من الإعدادات', async () => {
    await D(() => { try { localStorage.removeItem('school_setup_hide'); } catch (e) {} const a = document.body._x_dataStack[0]; Object.assign(a.wiz, { hide: false, open: false, step: '' }); a.goTab('home'); });
    await page.waitForSelector('[data-wiz]', { state: 'visible' });
    const st = await D(() => { const a = document.body._x_dataStack[0]; return { steps: a.wizSteps.map(s => [s.k, s.done, s.st]), cur: a.wizCur, pct: a.wizPct, bar: document.querySelector('[data-wiz-bar] > div').style.width, dots: document.querySelectorAll('[data-wiz-step]').length }; });
    assert(st.dots === 5 && st.cur === 'school' && !st.steps[0][1] && st.steps[1][1] && st.steps[2][1] && st.bar === st.pct + '%', JSON.stringify(st));
    // 1) بيانات المدرسة: الاسم فارغ ← خطأ تحت الخانة، ثم «حفظ ومتابعة» يحفظ وينقل للفصول
    await page.click('[data-wiz-save-school]');
    await page.waitForFunction(() => { const el = document.querySelector('[data-fe="wiz.School_Name"]'); return el && el.hasAttribute('data-bad') && document.activeElement === el; });
    await page.fill('[data-fe="wiz.School_Name"]', 'مدرسة المعالج');
    assert(await D(() => !document.querySelector('[data-fe="wiz.School_Name"]').hasAttribute('data-bad')), 'error cleared on edit');
    await page.click('[data-wiz-save-school]');
    await idle();
    await page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return a.setting('School_Name') === 'مدرسة المعالج' && a.wizCur === 'classes' && a.wizSteps[0].done; }, null, { timeout: 8000 })
      .catch(async e => { throw new Error(JSON.stringify(await D(() => { const a = document.body._x_dataStack[0]; return { name: a.setting('School_Name'), form: a.settingsForm.School_Name, cur: a.wizCur, step: a.wiz.step, confirm: a.confirmBox.show && a.confirmBox.message, toast: a.toast, days: [a.settingsForm.days, a.days], p: [a.settingsForm.Periods_Per_Day, a.basePeriods] }; }))); });
    // 2) الفصول: صف كامل مرة واحدة بأسماء 12/1، 12/2
    const n0 = await D(() => { const a = document.body._x_dataStack[0]; a.wizCls.grade = 'الصف الثاني عشر'; a.wizCls.n = 2; return a.classes.length; });
    await page.waitForSelector('[data-wiz-preview]:has-text("12/1، 12/2")');
    await shot('w02-wizard-classes');
    await page.click('[data-wiz-add="classes"]');
    await idle();
    await page.waitForFunction(n => document.body._x_dataStack[0].classes.length === n + 2, n0);
    const nc = await D(() => document.body._x_dataStack[0].classes.filter(c => /^12\/[12]$/.test(c.Name)).map(c => c.Grade));
    assert(nc.length === 2 && nc.every(g => g === 'الصف الثاني عشر'), JSON.stringify(nc));
    // 3) المواد والمعلمين: إضافة بالاسم، والمعلم مع تخصصه، والمكرر يظهر خطأ تحت الخانة
    await page.click('[data-wiz-next]');
    await page.waitForSelector('[data-wiz-panel="staff"]', { state: 'visible' });
    await page.fill('[data-wiz-sub]', 'مادة المعالج');
    await page.click('[data-wiz-add="subjects"]');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].subjects.some(s => s.Name === 'مادة المعالج'));
    await page.fill('[data-wiz-tch]', 'معلم المعالج - مادة المعالج');
    await page.click('[data-wiz-add="teachers"]');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].teachers.some(t => t.Name === 'معلم المعالج' && t.Specialty === 'مادة المعالج'));
    await page.fill('[data-wiz-tch]', 'معلم المعالج');
    await page.click('[data-wiz-add="teachers"]');
    await page.waitForFunction(() => document.querySelector('[data-fe="wiz.teachers"]').hasAttribute('data-bad'));
    await shot('w03-wizard-staff');
    // تنظيف ما أضافه الاختبار
    const cl = await D(async () => {
      const a = document.body._x_dataStack[0], out = [];
      const del = async (action, id) => { const r = await a.callApi(action, { id }); if (r && r.success) a.applyChanges(r); out.push(!!(r && r.success)); };
      for (const c of a.classes.filter(c => /^12\/[12]$/.test(c.Name))) await del('deleteClass', c.ID);
      for (const t of a.teachers.filter(t => t.Name === 'معلم المعالج')) await del('deleteTeacher', t.ID);
      for (const s of a.subjects.filter(s => s.Name === 'مادة المعالج')) await del('deleteSubject', s.ID);
      return out;
    });
    assert(cl.length === 4 && cl.every(Boolean), JSON.stringify(cl));
    // 5) التوليد: يفتح الجدول، وشريط «رجوع للمعالج» أعلى الشاشة يرجّع له
    await page.click('[data-wiz-step="gen"]');
    await page.waitForSelector('[data-wiz-gen]', { state: 'visible' });
    await page.click('[data-wiz-gen]');
    await D(() => { const a = document.body._x_dataStack[0]; a.genModal.show = false; });
    assert(await D(() => document.body._x_dataStack[0].currentTab) === 'timetable', 'gen opens timetable');
    await page.waitForSelector('[data-wiz-back]', { state: 'visible' });
    await page.click('[data-wiz-back-btn]');
    await page.waitForSelector('#wizCard', { state: 'visible' });
    // الختام: كل الخطوات تمام ← «إنهاء» يخفي المعالج، وإلا تظهر الخطوات الباقية
    await D(() => document.body._x_dataStack[0].wizGo('done'));
    await page.waitForSelector('[data-wiz-panel="done"]', { state: 'visible' });
    if (await D(() => document.body._x_dataStack[0].wizAll)) {
      await page.click('[data-wiz-finish]');
      await page.waitForSelector('[data-wiz]', { state: 'detached' });
      await D(() => document.body._x_dataStack[0].wizOpen());
      await page.waitForSelector('[data-wiz]', { state: 'visible' });
    } else assert(await D(() => document.querySelectorAll('[data-wiz-left]').length === document.body._x_dataStack[0].wizSteps.filter(s => !s.done).length), 'left steps listed');
    // الإخفاء على هذا الجهاز، ثم الفتح من الإدارة ← الإعدادات أو البحث السريع
    await page.click('[data-wiz-hide]');
    await page.waitForSelector('[data-wiz]', { state: 'detached' });
    assert(await D(() => localStorage.getItem('school_setup_hide')) === '1', 'hidden saved');
    await D(() => { const a = document.body._x_dataStack[0]; a.goTab('admin'); a.admView = 'settings'; });
    await page.click('[data-wiz-open]');
    await page.waitForSelector('[data-wiz]', { state: 'visible' });
    const o = await D(() => { const a = document.body._x_dataStack[0]; return { tab: a.currentTab, ls: localStorage.getItem('school_setup_hide'), qs: a.qsPages.some(p => p.key === 'c:wiz') }; });
    assert(o.tab === 'home' && o.ls === null && o.qs, JSON.stringify(o));
    await D(() => { const a = document.body._x_dataStack[0]; a.wiz.open = false; a.wiz.step = ''; });
  });

  await step('عرض الموبايل: لا توجد صفحة تتحرك يميناً أو يساراً (لا تجاوز أفقي)', async () => {
    await page.setViewportSize({ width: 360, height: 780 });
    const states = [['home'], ['students'], ['students', { stuOut: true }], ['admin', { admView: 'users', userAddOpen: true }], ['admin', { admView: 'settings', setSec: 'size' }], ['admin', { admView: 'classes', distOpen: true }], ['admin', { admView: 'teachers' }], ['attendance', { attView: 'take' }], ['attendance', { attView: 'report' }], ['attendance', { attView: 'report', repPart: 'names' }], ['attendance', { attView: 'report', repPart: 'day' }], ['timetable', { ttView: 'grid' }], ['timetable', { ttView: 'plan' }], ['timetable', { ttView: 'plan', modeOpen: true }],
      ['finance', { finView: 'collect' }], ['finance', { finView: 'plans' }], ['finance', { finView: 'expenses' }], ['grades'], ['admin'], ['admin', { admView: 'settings', setSec: 'school' }], ['admin', { admView: 'settings', setSec: 'sync' }],
      ['attendance', { attView: 'tci' }], ['attendance', { attView: 'tci', ciB: { mode: 'month', date: '', f: '', q: '', month: '' } }], ['admin', { admView: 'settings', setSec: 'checkin' }]];
    const ctlViews = ['dash', 'exams', 'seats', 'entry', 'result', 'fail', 'certs', 'reports', 'analysis', 'cards'];
    const bad = [];
    const check = async label => {
      await page.waitForTimeout(250);
      const r = await D(() => {
        const W = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth;
        if (sw <= W + 1) return null;
        const off = [...document.querySelectorAll('body *')].filter(e => { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return false; const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > W + 1) && !e.closest('[style*="-30000px"],.overflow-x-auto,.overflow-auto,#printHost'); })
          .filter((e, i, a) => !a.some(p => p !== e && p.contains(e))).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 50) + ' «' + (e.textContent || '').trim().slice(0, 30) + '»');
        return { sw, W, off };
      });
      if (r) bad.push(label + ' ' + JSON.stringify(r));
    };
    for (const [tab, extra] of states) {
      await D(([t, x]) => { const a = document.body._x_dataStack[0]; a.currentTab = t; Object.assign(a, x || {}); window.scrollTo(0, 0); }, [tab, extra]);
      await check(tab + (extra ? ':' + Object.values(extra)[0] : ''));
    }
    for (const v of ctlViews) {
      const ok = await D(v => { const a = document.body._x_dataStack[0]; if (!a.ctl) return false; a.currentTab = 'grades'; a.ctl.view = v; return true; }, v);
      if (ok) await check('ctl:' + v);
    }
    // النماذج: المكتبة وسجل الصادر والوارد، والمحرر بملء الشاشة
    for (const v of ['lib', 'out', 'in']) {
      await D(v => { const a = document.body._x_dataStack[0]; a.currentTab = 'forms'; a.fm.view = v; window.scrollTo(0, 0); }, v);
      await check('forms:' + v);
    }
    await D(() => document.body._x_dataStack[0].fmOpen('enroll'));
    await page.waitForSelector('[data-fd]', { state: 'visible' });
    await check('forms:editor');
    await D(() => { const a = document.body._x_dataStack[0]; a.fdClose(true); a.fm.view = 'lib'; });
    await page.setViewportSize({ width: 390, height: 844 });
    assert(!bad.length, bad.join('\n'));
  });

  await step('المظهر: فاتح / داكن / تلقائي — من «المزيد» والهيدر والإعدادات، ويُحفظ على الجهاز', async () => {
    const st = () => D(() => ({ dark: document.documentElement.classList.contains('dark'), saved: localStorage.getItem('school_theme'),
      meta: document.querySelector('meta[name=theme-color]').content, bg: getComputedStyle(document.body).backgroundColor }));
    // الموبايل: من «المزيد»
    await page.setViewportSize({ width: 390, height: 844 });
    await D(() => { const a = document.body._x_dataStack[0]; a.currentTab = 'home'; a.moreOpen = false; window.scrollTo(0, 0); });
    await page.click('[data-more-btn]');
    await page.click('[data-more-sheet] [data-theme-pick] button[data-theme="dark"]');
    let s = await st();
    assert(s.dark && s.saved === 'dark' && s.meta === '#0a0f1c' && s.bg === 'rgb(10, 15, 28)', 'dark from more sheet ' + JSON.stringify(s));
    // داخل الوضع الداكن: البطاقة بسطح داكن، والنص الأبيض على الأزرار الملوّنة يبقى أبيض
    const look = await D(() => {
      const card = document.querySelector('.card:not([class*="bg-"])'), btn = document.querySelector('.btn-p');
      return { card: card && getComputedStyle(card).backgroundColor, btn: btn && getComputedStyle(btn).color };
    });
    assert(look.card === 'rgb(18, 26, 43)' && (!look.btn || look.btn === 'rgb(255, 255, 255)'), 'dark surfaces ' + JSON.stringify(look));
    // يبقى بعد إعادة التحميل
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].isLoggedIn);
    await synced();
    s = await st();
    assert(s.dark && s.saved === 'dark', 'dark after reload ' + JSON.stringify(s));
    // تلقائي: يتبع إعداد الجهاز ويتغير معه
    await page.click('[data-more-btn]');
    await page.click('[data-more-sheet] [data-theme-pick] button[data-theme="auto"]');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForTimeout(100);
    s = await st();
    assert(!s.dark && s.saved === 'auto' && s.meta === '#ffffff', 'auto + light system ' + JSON.stringify(s));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(100);
    assert((await st()).dark, 'auto follows dark system');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForTimeout(100);
    assert(!(await st()).dark, 'auto follows light system');
    await D(() => { document.body._x_dataStack[0].moreOpen = false; });
    // الكمبيوتر: زر الهيدر يبدّل، وقسم «المظهر» في الإعدادات
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.click('header [data-theme-toggle]');
    s = await st();
    assert(s.dark && s.saved === 'dark', 'header toggle → dark ' + JSON.stringify(s));
    await D(() => { const a = document.body._x_dataStack[0]; a.goSub('admin', 'settings'); });
    await page.waitForTimeout(200);
    await page.click('[data-theme-set] button[data-theme="light"]');
    s = await st();
    assert(!s.dark && s.saved === 'light' && s.bg === 'rgb(243, 245, 249)', 'settings → light ' + JSON.stringify(s));
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await step('النماذج والمراسلات: مكتبة تُملأ تلقائياً، تعديل الورقة، نموذج المدرسة، طباعة/Word/PDF/واتساب، والصادر والوارد بأرقام مسلسلة (وبدون إنترنت)', async () => {
    const A = (fn, arg) => page.evaluate(fn, arg);
    const fd = () => A(() => { const d = document.body._x_dataStack[0].fdoc; return { show: d.show, key: d.key, nos: d.nos.slice(), dirty: d.dirty, changed: d.changed, rowId: d.rowId, targets: d.targets.length }; });
    const download = async fn => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return fs.readFileSync(await dl.path()); };
    await page.setViewportSize({ width: 390, height: 844 });
    await A(() => { const a = document.body._x_dataStack[0]; a.profile.show = false; a.goTab('home'); a.fm.view = 'lib'; a.fm.cat = ''; a.fm.q = ''; });
    await tab('النماذج');
    await page.waitForSelector('[data-fm-lib] [data-fm]');
    const lib = await A(() => ({ n: document.querySelectorAll('[data-fm-lib] [data-fm]').length, all: FORM_LIB.length, out0: document.body._x_dataStack[0].data.Letters.length }));
    assert(lib.n === lib.all && lib.all >= 25 && lib.out0 === 0, JSON.stringify(lib));
    await page.fill('[data-fm-search]', 'استدعا');
    const q = await A(() => [...document.querySelectorAll('[data-fm-lib] [data-fm]')].map(e => e.dataset.fm));
    assert(q.includes('summon') && q.length < lib.n, JSON.stringify(q));
    await page.fill('[data-fm-search]', '');
    await shot('fm01-library');

    // من ملف الطالب: «نماذج ومراسلات» ← استدعاء ولي أمر ببيانات الطالب
    const stu = await A(() => { const a = document.body._x_dataStack[0]; const s = a.activeStudents.find(x => x.Guardian_Phone && x.Class_ID) || a.activeStudents[0]; return { id: s.ID, name: s.Name, cls: s.Class_ID }; });
    await A(id => { const a = document.body._x_dataStack[0]; a.openProfile(a.studentById(id)); }, stu.id);
    await page.click('[data-stu-forms]');
    await page.waitForSelector('[data-fm-pick="summon"]', { state: 'visible' });
    await page.click('[data-fm-pick="summon"]');
    await page.waitForSelector('[data-fd]', { state: 'visible' });
    await page.waitForFunction(n => document.getElementById('fdBody').innerText.includes(n), stu.name);
    await A(() => { document.body._x_dataStack[0].profile.show = false; });
    // خانة من لوحة البيانات تظهر على الورقة فوراً
    await page.click('[data-fd-pane="data"]');
    await page.fill('[data-fd-in="reason"]', 'مناقشة مستوى الطالب الدراسي');
    await page.click('[data-fd-pane="page"]');
    await page.waitForFunction(() => document.getElementById('fdBody').innerText.includes('مناقشة مستوى الطالب الدراسي'));
    // الكتابة على الورقة مباشرة ثم حفظها كنموذج للمدرسة (Ctrl+S): الحقول تُحفظ كرموز لا كأسماء
    await A(() => { const el = document.getElementById('fdBody'), p = el.querySelector('p'), r = document.createRange(); r.selectNodeContents(p); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); el.focus(); });
    await page.keyboard.type(' سطر مضاف للتجربة');
    assert((await fd()).dirty, 'dirty after typing');
    await shot('fm02-editor');
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Forms.some(f => f.Base === 'summon' && f.Body.includes('سطر مضاف للتجربة')), null, { timeout: 15000 });
    const saved = await A(n => { const f = document.body._x_dataStack[0].data.Forms.find(x => x.Base === 'summon'); return { names: f.Body.includes(n), tokens: /\{\{\s*student\.name/.test(f.Body) }; }, stu.name);
    assert(!saved.names && saved.tokens, JSON.stringify(saved));
    const f1 = await fd();
    assert(f1.changed && !f1.dirty, JSON.stringify(f1));

    // طباعة (بدون رقم صادر لهذا النموذج)
    const html = await printed(() => page.click('[data-fd-print]'), 'fm03-print');
    assert(html.includes(stu.name) && html.includes('سطر مضاف للتجربة') && html.includes('مناقشة مستوى الطالب الدراسي') && /@page\{size:A4 portrait/.test(html), 'print content');
    // Word قابل للتعديل: ملف ZIP فيه document.xml بالنص العربي
    const docx = await download(() => A(() => document.body._x_dataStack[0].fdExport('word')));
    assert(docx.slice(0, 2).toString() === 'PK' && docx.includes(Buffer.from('word/document.xml')) && docx.includes(Buffer.from(stu.name)) && docx.includes(Buffer.from('سطر مضاف للتجربة')), 'docx');
    // PDF بمقاس الورقة
    const pdf = await download(() => A(() => document.body._x_dataStack[0].fdExport('pdf')));
    assert(pdf.slice(0, 5).toString() === '%PDF-' && pdf.length > 20000 && /\/Count 1\b/.test(pdf.toString('latin1')), 'pdf ' + pdf.length);
    // واتساب لولي الأمر: النص بدون التوقيعات
    const [wa] = await Promise.all([page.waitForEvent('popup'), A(() => document.body._x_dataStack[0].fdExport('whats'))]);
    const waText = decodeURIComponent(wa.url());
    await wa.close();
    assert(/wa\.me/.test(waText) && waText.includes(stu.name) && waText.includes('مناقشة مستوى الطالب الدراسي') && !waText.includes('الأخصائي الاجتماعي\n'), waText.slice(0, 200));

    // رقم صادر: يُسأل قبل الطباعة ← يُسجَّل برقم 1 ويُطبع في الترويسة
    await A(() => document.body._x_dataStack[0].fdSetOpt('num', 1));
    await page.click('[data-fd-print]');
    await page.waitForSelector('[data-fd-ask]', { state: 'visible' });
    await shot('fm04-ask-number');
    const html2 = await printed(() => page.click('[data-fd-ask-yes]'));
    const reg1 = await A(() => { const a = document.body._x_dataStack[0]; return { nos: a.fdoc.nos, rows: a.data.Letters.map(l => ({ k: l.Kind, no: +l.No, ref: l.Ref, form: l.Form_ID, subj: l.Subject })) }; });
    assert(JSON.stringify(reg1.nos) === '[1]' && reg1.rows.length === 1 && reg1.rows[0].k === 'out' && reg1.rows[0].no === 1 && reg1.rows[0].ref === 'S:' + stu.id && reg1.rows[0].form === 'summon', JSON.stringify(reg1));
    assert(/الرقم[^<]*<\/span>\s*<b>1<\/b>|الرقم:?\s*<[^>]+>\s*1\s*</.test(html2) || html2.includes('>1<'), 'number printed');
    // مرة ثانية لنفس المستند: لا يُسأل ولا يُسجَّل مرتين
    await printed(() => page.click('[data-fd-print]'));
    assert((await A(() => document.body._x_dataStack[0].data.Letters.length)) === 1, 'no double register');
    await A(() => document.body._x_dataStack[0].fdClose(true));

    // فصل كامل: صفحة لكل طالب وأرقام مسلسلة لكل الصفحات
    await A(c => { const a = document.body._x_dataStack[0]; a.fmOpen('absence', {}); a.fdoc.cls = c; a.fdPickClass(); a.fdPickOne('__all'); a.fdSetOpt('num', 1); }, stu.cls);
    const cnt = await A(() => document.body._x_dataStack[0].fdoc.targets.length);
    assert(cnt > 3, 'class size ' + cnt);
    await A(() => document.body._x_dataStack[0].fdExport('word'));
    await page.waitForSelector('[data-fd-ask]', { state: 'visible' });
    const docx2 = await download(() => page.click('[data-fd-ask-yes]'));
    const reg2 = await A(() => { const a = document.body._x_dataStack[0], st = a.fdoc.targets.map(id => a.studentById(id).Name); return { nos: a.fdoc.nos, first: st[0], last: st[st.length - 1], n: a.data.Letters.length }; });
    assert(reg2.nos.length === cnt && reg2.nos[0] === 2 && reg2.nos[cnt - 1] === cnt + 1 && reg2.n === cnt + 1, JSON.stringify(reg2));
    assert(docx2.includes(Buffer.from(reg2.first)) && docx2.includes(Buffer.from(reg2.last)) && (docx2.toString('utf8').match(/w:type w:val="nextPage"/g) || []).length === cnt - 1, 'class docx');
    await A(() => document.body._x_dataStack[0].fdClose(true));

    // سجل الصادر: القيود + إعادة الطباعة بنفس الرقم والنص
    await page.click('[data-fm-tab="out"]');
    await page.waitForSelector('[data-letter]');
    assert((await page.locator('[data-letter]').count()) === cnt + 1, 'out rows');
    await shot('fm05-register-out');
    await A(() => { const a = document.body._x_dataStack[0], r = a.data.Letters.find(l => +l.No === 1 && l.Kind === 'out'); a.fmReprint(r); });
    await page.waitForFunction(() => document.body._x_dataStack[0].fdoc.show && document.getElementById('fdBody').innerText.includes('سطر مضاف للتجربة'));
    const rp = await fd();
    assert(rp.key === 'summon' && JSON.stringify(rp.nos) === '[1]', JSON.stringify(rp));
    await A(() => document.body._x_dataStack[0].fdClose(true));

    // سجل الوارد: قيد يدوي برقم 1، والرقم المكرر مرفوض قبل الحفظ
    await page.click('[data-fm-tab="in"]');
    await page.click('[data-fm-add]');
    await page.waitForSelector('[data-fm-regbox]', { state: 'visible' });
    await page.fill('[data-fm-reg-subject]', 'تعليمات امتحانات نصف العام');
    await shot('fm06-register-in-add');
    await page.click('[data-fm-reg-ok]');
    await page.waitForSelector('[data-fm-regbox]', { state: 'hidden' });
    await page.waitForSelector('[data-letter]');
    const in1 = await A(() => document.body._x_dataStack[0].data.Letters.filter(l => l.Kind === 'in').map(l => +l.No));
    assert(JSON.stringify(in1) === '[1]', JSON.stringify(in1));
    await page.click('[data-fm-add]');
    await page.fill('[data-fm-reg-subject]', 'مكرر');
    await page.fill('[data-fm-reg-no]', '1');
    await page.click('[data-fm-reg-ok]');
    const dup = await A(() => document.body._x_dataStack[0].fmReg);
    assert(dup.show && /مستخدم/.test(dup.err), JSON.stringify(dup));
    await A(() => { document.body._x_dataStack[0].fmReg.show = false; });

    // البحث السريع يفتح النموذج مباشرة، و«استعادة الأصلي» يحذف تعديل المدرسة
    await page.click('[data-fm-tab="lib"]');
    await page.keyboard.press('Control+k');
    await page.fill('[data-qs-input]', 'استدعاء ولي');
    const qk = await A(() => document.body._x_dataStack[0].qsResults.map(r => r.key));
    assert(qk.includes('f:summon'), JSON.stringify(qk));
    await A(() => { const a = document.body._x_dataStack[0], i = a.qsResults.findIndex(r => r.key === 'f:summon'); a.qsResults[i].go(); a.qs.show = false; });
    await page.waitForFunction(() => document.getElementById('fdBody').innerText.includes('سطر مضاف للتجربة'));
    assert((await fd()).changed, 'school version opens');
    await A(() => document.body._x_dataStack[0].fdRestore());
    await page.click('button:has-text("تأكيد")');
    await page.waitForFunction(() => !document.body._x_dataStack[0].data.Forms.some(f => f.Base === 'summon'), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body._x_dataStack[0].fdoc.show && !document.getElementById('fdBody').innerText.includes('سطر مضاف للتجربة'));
    await A(() => document.body._x_dataStack[0].fdClose(true));

    // نموذج جديد من الصفر ← «نماذج المدرسة» ثم حذفه
    await page.click('[data-fm-new]');
    await page.waitForSelector('[data-fd]', { state: 'visible' });
    await page.fill('[data-fd-name]', 'شهادة حضور دورة');
    await page.keyboard.press('Control+s');
    await page.waitForSelector('[data-fd-saveas-box]', { state: 'visible' });
    await page.fill('[data-fd-saveas-name]', 'شهادة حضور دورة');
    await page.click('[data-fd-saveas-ok]');
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Forms.some(f => f.Name === 'شهادة حضور دورة' && !f.Base && f.Category === 'custom'), null, { timeout: 15000 });
    await A(() => document.body._x_dataStack[0].fdClose(true));
    await A(() => { document.body._x_dataStack[0].fm.cat = 'custom'; });
    const custom = await A(() => [...document.querySelectorAll('[data-fm-lib] [data-fm]')].map(e => e.textContent.trim()));
    assert(custom.length === 1 && custom[0].includes('شهادة حضور دورة'), JSON.stringify(custom));
    await A(() => { const a = document.body._x_dataStack[0], f = a.data.Forms.find(x => x.Name === 'شهادة حضور دورة'); a.fmOpen(f.ID); });
    await page.waitForSelector('[data-fd]', { state: 'visible' });
    await A(() => document.body._x_dataStack[0].fdDeleteTpl());
    await page.click('button:has-text("تأكيد")');
    await page.waitForFunction(() => !document.body._x_dataStack[0].data.Forms.some(f => f.Name === 'شهادة حضور دورة') && !document.body._x_dataStack[0].fdoc.show, null, { timeout: 15000 });
    await A(() => { document.body._x_dataStack[0].fm.cat = ''; });

    // الترويسة: شكل وسطور وشعار (يُصغّر قبل الحفظ) ← تظهر في كل النماذج
    await page.click('[data-fm-head]');
    await page.waitForSelector('[data-fm-headbox]', { state: 'visible' });
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: 120, height: 120 } });
    await page.setInputFiles('[data-fm-logo]', { name: 'logo.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => /^data:image\//.test(document.body._x_dataStack[0].fmHead.logo));
    await page.fill('[data-fm-lines]', 'وزارة التربية والتعليم\nمدرسة الاختبار');
    await shot('fm07-letterhead');
    await page.click('[data-fm-head-ok]');
    await page.waitForSelector('[data-fm-headbox]', { state: 'hidden' });
    await page.waitForFunction(() => document.body._x_dataStack[0].setting('School_Logo', '').startsWith('data:image/'), null, { timeout: 15000 });
    const head = await A(() => { const a = document.body._x_dataStack[0]; return { h: JSON.parse(a.setting('Form_Head', '{}')), logo: a.setting('School_Logo', '').length }; });
    assert(JSON.stringify(head.h.lines) === JSON.stringify(['وزارة التربية والتعليم', 'مدرسة الاختبار']) && head.logo > 100 && head.logo <= 160000, JSON.stringify(head));
    await A(() => document.body._x_dataStack[0].fmOpen('letter'));
    await page.waitForSelector('[data-fd] .fh-logo');
    assert(await A(() => document.querySelector('[data-fd] .fh').textContent.includes('مدرسة الاختبار')), 'head lines in editor');
    await A(() => document.body._x_dataStack[0].fdClose(true));

    // بدون إنترنت: التسجيل في الصادر برقم على الجهاز يُرسل كما هو عند عودة الاتصال
    await sent();
    await ctx.setOffline(true);
    await A(() => window.dispatchEvent(new Event('offline')));
    await A(() => { const a = document.body._x_dataStack[0]; a.fmOpen('letter'); a.fdInput('subject', 'خطاب بدون إنترنت'); });
    await A(() => document.body._x_dataStack[0].fdExport('word'));
    await page.waitForSelector('[data-fd-ask]', { state: 'visible' });
    await download(() => page.click('[data-fd-ask-yes]'));
    const off = await A(() => { const a = document.body._x_dataStack[0]; return { nos: a.fdoc.nos, n: a.outbox.length, row: a.data.Letters.some(l => l.Subject.includes('خطاب بدون إنترنت') && l._pending) }; });
    assert(JSON.stringify(off.nos) === JSON.stringify([cnt + 2]) && off.n === 1 && off.row, JSON.stringify(off));
    await A(() => document.body._x_dataStack[0].fdClose(true));
    await ctx.setOffline(false);
    await A(() => window.dispatchEvent(new Event('online')));
    await sent();
    await synced();
    const on = await A(() => document.body._x_dataStack[0].data.Letters.filter(l => l.Subject.includes('خطاب بدون إنترنت')).map(l => +l.No + ':' + !!l._pending));
    assert(JSON.stringify(on) === JSON.stringify([(cnt + 2) + ':false']), JSON.stringify(on));
    await A(() => { const a = document.body._x_dataStack[0]; a.fm.view = 'lib'; a.goTab('home'); });
  });

  await step('حضور المعلمين بالتطبيق: الإعداد بالموقع، المعلم يسجّل حضوره وانصرافه بالموقع ووقت الخادم، وكشف المدير (يدوي، اعتماد، طباعة، Excel، شهري)', async () => {
    const A = (fn, arg) => page.evaluate(fn, arg);
    await page.setViewportSize({ width: 390, height: 844 });
    await A(() => document.body._x_dataStack[0].goTab('home'));
    // الرئيسية: زر «حضور المعلمين» مكان «رسائل أولياء الأمور» (الرسائل من صفحة الحضور والبحث السريع)
    await page.waitForSelector('[data-home-ci]', { state: 'visible' });
    const home = await A(() => { const a = document.body._x_dataStack[0]; return { ci: document.querySelector('[data-home-ci]').textContent.trim(), msg: [...document.querySelectorAll('[data-quick] button')].some(b => b.offsetParent && /رسائل أولياء الأمور/.test(b.textContent)), qs: ['c:msg', 'c:ciBoard'].every(k => a.qsPages.some(p => p.key === k)), sub: a.subLinks('attendance').some(l => l.k === 'tci') }; });
    assert(/حضور المعلمين/.test(home.ci) && !home.msg && home.qs && home.sub, JSON.stringify(home));
    // اليوم يبدأ بلا كشف معلمين (خطوات سابقة قد تكون سجلته من الشاشة القديمة)
    await A(() => { const a = document.body._x_dataStack[0], r = a.data.Attendance.find(r => r.ID === 'ATT-' + a.today() + '-TEACHERS'); return r ? a.run('deleteAttendance', { id: r.ID }) : null; });
    await sent();

    // الإعدادات: موقع المدرسة من رابط خرائط جوجل + مواعيد الدوام
    const SCHOOL = { lat: 30.0444, lng: 31.2357 };
    await page.click('[data-home-ci]');
    await page.waitForSelector('[data-ci-setup]', { state: 'visible' });
    await page.click('[data-ci-setup-go]');
    await page.waitForSelector('[data-ci-settings]', { state: 'visible' });
    await page.fill('[data-ci-link]', 'https://maps.app.goo.gl/abc123');
    await page.click('[data-ci-link-go]');
    assert(/المختصر/.test(await page.textContent('[data-ci-msg]')), 'short link message');
    await page.fill('[data-ci-link]', 'https://www.google.com/maps/place/School/@' + SCHOOL.lat + ',' + SCHOOL.lng + ',17z/data=!3m1');
    await page.click('[data-ci-link-go]');
    assert(await page.inputValue('[data-ci-lat]') === String(SCHOOL.lat) && await page.inputValue('[data-ci-lng]') === String(SCHOOL.lng), 'lat/lng from link');
    await page.fill('[data-ci-r]', '150');
    await page.fill('[data-ci-start]', '07:30');
    await page.fill('[data-ci-grace]', '15');
    await page.fill('[data-ci-end]', '07:00');
    await page.click('[data-ci-set-save]');
    await idle();
    assert(/بعد بدايته/.test(await A(() => document.body._x_dataStack[0].toast.message)), 'end before start');
    await page.fill('[data-ci-end]', '13:30');
    await page.click('[data-ci-set-save]');
    await idle();
    await sent();
    const R = await A(() => document.body._x_dataStack[0].ciR);
    assert(R.on && R.lat === SCHOOL.lat && R.lng === SCHOOL.lng && R.r === 150 && R.start === '07:30' && R.grace === 15 && R.end === '13:30' && R.far && !R.rest, JSON.stringify(R));
    await shot('f70-ci-settings');

    // حساب معلم مربوط باسمه في قائمة المعلمين
    const T = await A(() => document.body._x_dataStack[0].teachers.map(t => ({ id: t.ID, name: t.Name })));
    assert(T.length >= 4, 'teachers ' + T.length);
    await A(() => document.body._x_dataStack[0].goSub('admin', 'users'));
    await A(() => { document.body._x_dataStack[0].userAddOpen = true; });
    await page.fill('input[placeholder="اسم المستخدم"] >> visible=true', 'citeach');
    await page.locator('input[placeholder^="كلمة المرور (6"]').fill('ci1234');
    await page.selectOption('[data-user-role]', 'teacher');
    await page.selectOption('select[data-fe="usr.teacher"]', T[1].id);
    await page.click('[data-user-add]');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Users.some(u => u.Username === 'citeach'), null, { timeout: 15000 });

    // المعلم: من داخل المدرسة (حوالي 40 متر من النقطة)
    await ctx.grantPermissions(['geolocation'], { origin: new URL(base).origin });
    await ctx.setGeolocation({ latitude: SCHOOL.lat + 0.0003, longitude: SCHOOL.lng + 0.0002, accuracy: 12 });
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('citeach', 'ci1234');
    await page.waitForSelector('header', { timeout: 20000 });
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await synced();
    await page.waitForSelector('[data-ci-me]', { state: 'visible' });
    await shot('f70b-ci-home');
    const me0 = await A(() => { const a = document.body._x_dataStack[0]; return { st: a.ciMe.st, can: a.ciCanSelf, board: a.ciCanBoard, tile: !!document.querySelector('[data-home-ci]').offsetParent, qs: a.qsPages.some(p => p.key === 'c:ciMe'), first: document.querySelector('[data-ci-me]').compareDocumentPosition(document.getElementById('myDay')) & 4 }; });
    assert(me0.can && !me0.board && !me0.tile && me0.qs && me0.first && ['waiting', 'missing'].includes(me0.st), JSON.stringify(me0));
    await page.click('[data-ci-go]');
    await page.waitForSelector('[data-ci-sheet] [data-ci-clock]', { state: 'visible' });
    await page.waitForSelector('[data-ci-loc][data-lvl="ok"]', { timeout: 25000 });
    await page.waitForFunction(() => document.body._x_dataStack[0].ci.offOk === true, null, { timeout: 15000 });
    const clk = await A(() => { const a = document.body._x_dataStack[0]; return { text: document.querySelector('[data-ci-clock]').textContent.trim(), off: a.ci.off, time: document.querySelector('[data-ci-time]').textContent }; });
    assert(/^\d\d:\d\d:\d\d$/.test(clk.text) && Math.abs(clk.off) < 60000 && /وقت الخادم/.test(clk.time), JSON.stringify(clk));
    await page.waitForTimeout(400);
    await shot('f71-ci-sheet');
    await page.click('[data-ci-submit]');
    await page.waitForSelector('[data-ci-done]', { state: 'visible', timeout: 15000 });
    const in1 = await A(() => { const a = document.body._x_dataStack[0], r = a.data.CheckIns.find(r => r.Teacher_ID === a.user.teacherId); return { n: a.data.CheckIns.length, r: r && { In: r.In, dist: r.In_Dist, acc: r.In_Acc, far: r.In_Far, date: String(r.Date).slice(0, 10), lat: 'lat' in r }, today: a.today(), skew: r ? Math.abs(+r.In_Ms - Date.now()) : -1, done: document.querySelector('[data-ci-done]').textContent }; });
    assert(in1.n === 1 && in1.r && /^\d\d:\d\d$/.test(in1.r.In) && in1.r.dist > 0 && in1.r.dist < 150 && in1.r.acc === 12 && in1.r.far === '' && !in1.r.lat && in1.r.date === in1.today && in1.skew < 60000 && in1.done.includes(in1.r.In), JSON.stringify(in1));
    await page.click('[data-ci-done] button');
    await page.waitForSelector('[data-ci-go]', { state: 'visible' });
    assert(/الانصراف/.test(await page.textContent('[data-ci-go]')) && /سجّلت حضورك الساعة/.test(await page.textContent('[data-ci-me-text]')), 'checkout button');

    // الانصراف من خارج المدرسة: يُطلب سبب يظهر للإدارة
    await ctx.setGeolocation({ latitude: 31.2001, longitude: 29.9187, accuracy: 15 });
    await page.click('[data-ci-go]');
    await page.waitForSelector('[data-ci-loc][data-lvl="warn"]', { timeout: 25000 });
    assert(/خارج نطاق المدرسة/.test(await page.textContent('[data-ci-loc-text]')) && await page.isDisabled('[data-ci-submit]'), 'needs a reason');
    await page.fill('[data-ci-why]', 'مأمورية في الإدارة التعليمية');
    await page.click('[data-ci-submit]');
    await page.waitForSelector('[data-ci-done]', { state: 'visible', timeout: 15000 });
    const out1 = await A(() => { const a = document.body._x_dataStack[0], r = a.data.CheckIns.find(r => r.Teacher_ID === a.user.teacherId); return { In: r.In, Out: r.Out, far: r.Out_Far, why: r.Out_Why, dist: +r.Out_Dist, me: a.ciMe.outT }; });
    assert(out1.Out && out1.far === '1' && out1.why === 'مأمورية في الإدارة التعليمية' && out1.dist > 100000 && out1.me === out1.Out, JSON.stringify(out1));
    // مرة واحدة فقط: لا زر بعد الانصراف، والخادم يرفض التكرار
    const again = await A(() => document.body._x_dataStack[0].write('checkIn', { kind: 'out', at: Date.now() }));
    assert(!again.success && /سجّلت انصرافك/.test(again.error), JSON.stringify(again));
    // سجلي الشهري
    await page.click('[data-ci-view="log"]');
    await page.waitForSelector('[data-ci-mylog] [data-ci-my-day]');
    const log = await A(() => { const a = document.body._x_dataStack[0], l = a.ciMyLog; return { first: l.list[0] && l.list[0].date, st: l.list[0] && l.list[0].st, today: a.today(), present: l.present, shown: document.querySelectorAll('[data-ci-my-day]').length, others: a.data.CheckIns.filter(r => r.Teacher_ID !== a.user.teacherId).length }; });
    assert(log.first === log.today && ['present', 'late'].includes(log.st) && log.present >= 1 && log.shown >= 1 && log.others === 0, JSON.stringify(log));
    await shot('f72-ci-log');
    const myPr = await printed(() => page.click('[data-ci-mylog] button[title="طباعة سجلي"]'));
    assert(myPr.includes('سجل حضور المعلم') && myPr.includes(T[1].name) && myPr.includes(out1.Out), 'my log print');
    await A(() => document.body._x_dataStack[0].ciClose());
    await page.waitForSelector('[data-ci-me]', { state: 'visible' });
    assert(!(await page.isVisible('[data-ci-go]')) && /انصرفت/.test(await page.textContent('[data-ci-me-st]')), 'finished for today');

    // المدير: كشف اليوم من زر الرئيسية
    await page.click('header button[title="خروج"]');
    await page.waitForSelector('input[placeholder="اسم المستخدم"]');
    await login('admin', 'secret1');
    await page.waitForSelector('header', { timeout: 20000 });
    await page.addStyleTag({ content: '.firebase-emulator-warning{display:none!important}' });
    await synced();
    await page.waitForSelector('[data-home-ci-n]', { state: 'visible' });
    assert(await page.textContent('[data-home-ci-n]') === '1/' + T.length, 'home badge ' + await page.textContent('[data-home-ci-n]'));
    await page.click('[data-home-ci]');
    await page.waitForSelector('[data-ci-board] [data-ci-list] [data-ci-row]', { state: 'visible' });
    const b1 = await A(tid => { const a = document.body._x_dataStack[0], x = a.ciBoard.find(x => x.id === tid); return { tab: a.currentTab, view: a.attView, st: x.st, inT: x.inT, outT: x.outT, far: x.far, src: a.ciSrcText(x, 'In'), out: a.ciSrcText(x, 'Out'), c: a.ciCounts, live: a.ciLive, setup: !!document.querySelector('[data-ci-setup]').offsetParent }; }, T[1].id);
    assert(b1.tab === 'attendance' && b1.view === 'tci' && ['present', 'late'].includes(b1.st) && b1.inT && b1.outT && b1.far && /بالموقع/.test(b1.src) && /خارج المدرسة.*مأمورية/.test(b1.out)
      && b1.c.in === 1 && b1.c.all === T.length && b1.c.no === T.length - 1 && b1.c.out === 1 && b1.c.far === 1 && b1.live === 'none' && !b1.setup, JSON.stringify(b1));
    // الفلاتر والبحث
    await page.click('[data-ci-f="far"]');
    assert(await page.locator('[data-ci-list] [data-ci-row]').count() === 1, 'far filter');
    await page.click('[data-ci-f="all"]');
    await page.fill('[data-ci-q]', T[2].name);
    assert(await page.locator('[data-ci-list] [data-ci-row]').count() >= 1 && await page.locator('[data-ci-row="' + T[2].id + '"]').count() === 1, 'search');
    await page.fill('[data-ci-q]', '');
    await shot('f73-ci-board');

    // تسجيل يدوي: حضر متأخراً بدون موبايل، وإجازة مرضية
    const edit = async (tid, fn) => {
      await page.click('[data-ci-row="' + tid + '"] [data-ci-edit]');
      await page.waitForSelector('[data-ci-edit-modal]', { state: 'visible' });
      await fn();
      await page.click('[data-ci-save]');
      await idle();
      await page.waitForSelector('[data-ci-edit-modal]', { state: 'hidden' });
    };
    await edit(T[2].id, async () => { await page.click('[data-ci-st="p"]'); await page.fill('[data-ci-in]', '07:52'); await page.fill('[data-ci-note]', 'نسي الموبايل'); assert(/متأخراً 22 دقيقة/.test(await page.textContent('[data-ci-edit-modal]')), 'late preview'); });
    await edit(T[3].id, async () => { await page.click('[data-ci-st="ع"]'); await page.selectOption('[data-ci-leave]', 'مرضية'); });
    await sent();
    const b2 = await A(([a2, a3]) => { const a = document.body._x_dataStack[0], f = id => a.ciBoard.find(x => x.id === id); return { s2: f(a2).st, late: f(a2).late, by: f(a2).inBy, note: f(a2).note, manual: f(a2).manual, s3: a.ciStName(f(a3)), live: a.ciLive, c: a.ciCounts }; }, [T[2].id, T[3].id]);
    assert(b2.s2 === 'late' && b2.late === 22 && b2.by === 'admin' && b2.note === 'نسي الموبايل' && b2.manual && b2.s3 === 'إجازة مرضية' && b2.live === 'live' && b2.c.in === 2 && b2.c.leave === 1 && b2.c.manual === 1, JSON.stringify(b2));

    // الاعتماد: معاينة بالأسماء ثم كشف رسمي كامل (يستخدمه الاحتياط والتقارير)
    await page.click('[data-ci-approve]');
    const cm = await A(() => document.body._x_dataStack[0].confirmBox.message);
    assert(cm.includes('غياب (' + (T.length - 3) + ')') && cm.includes('تأخير'), cm);
    await page.click('.modal-box button:has-text("نعم") >> visible=true');
    await idle();
    await sent();
    const ap = await A(([t1, t2, t3]) => { const a = document.body._x_dataStack[0], r = a.data.Attendance.find(r => r.ID === 'ATT-' + a.today() + '-TEACHERS'), rec = JSON.parse(r.Records); return { live: r.Live, ciLive: a.ciLive, abs: +r.Absent, c1: rec[t1] || '', c2: rec[t2], c3: rec[t3], n: a.teachers.length, subsAbs: a.teacherAbsentOn(a.today()).length, stale: a.ciStale }; }, [T[1].id, T[2].id, T[3].id]);
    assert(ap.live === '' && ap.ciLive === 'final' && ap.abs === ap.n - 3 && ['', 'ت'].includes(ap.c1) && ap.c2 === 'ت' && ap.c3 === 'ع' && ap.subsAbs >= ap.n - 3 && ap.stale === 0, JSON.stringify(ap));

    // الطباعة وExcel بنفس الشكل
    const dayPr = await printed(() => page.click('[data-ci-state] button:has-text("طباعة")'), 'f74-ci-print');
    assert(dayPr.includes('كشف حضور وانصراف المعلمين') && dayPr.includes(T[1].name) && dayPr.includes('نسي الموبايل') && dayPr.includes('الكشف معتمد') && dayPr.includes('إجازة مرضية'), 'day print');
    const ExcelJS = require(path.join(LIBS || '', 'node_modules/exceljs'));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-xlsx="printCiDay"]')]);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await dl.path());
    const cells = []; wb.worksheets[0].eachRow(r => r.eachCell(c => cells.push(String(c.value && c.value.richText ? c.value.richText.map(t => t.text).join('') : c.value))));
    assert(cells.some(v => v.includes(T[1].name)) && cells.some(v => v.includes('كشف حضور وانصراف المعلمين')) && cells.some(v => v.includes('إجازة مرضية')), 'xlsx ' + cells.slice(0, 12).join('|'));

    // مسح تسجيل معلم بعد الاعتماد: الكشف ينبّه أن المعتمد تغيّر
    await page.click('[data-ci-row="' + T[2].id + '"] [data-ci-edit]');
    await page.waitForSelector('[data-ci-edit-modal]', { state: 'visible' });
    await page.click('[data-ci-clear]');
    await page.click('.modal-box button:has-text("تأكيد") >> visible=true');
    await idle();
    await page.waitForSelector('[data-ci-edit-modal]', { state: 'hidden' });
    await page.waitForSelector('[data-ci-stale]', { state: 'visible' });
    assert(await A(t => !document.body._x_dataStack[0].data.CheckIns.some(r => r.Teacher_ID === t && String(r.Date).slice(0, 10) === document.body._x_dataStack[0].today()), T[2].id), 'cleared');
    await page.click('[data-ci-approve]');
    await page.click('.modal-box button:has-text("نعم") >> visible=true');
    await idle();
    await sent();
    assert(await A(t => { const a = document.body._x_dataStack[0]; return a.ciStale === 0 && JSON.parse(a.data.Attendance.find(r => r.ID === 'ATT-' + a.today() + '-TEACHERS').Records)[t] === 'غ'; }, T[2].id), 're-approve');

    // التقرير الشهري
    await page.click('[data-ci-mode="month"]');
    await page.waitForSelector('[data-ci-month] [data-ci-mrow]');
    const mo = await A(([t1, t3]) => { const a = document.body._x_dataStack[0], rows = a.ciMonthRows, f = id => rows.find(s => s.t.ID === id); return { n: document.querySelectorAll('[data-ci-mrow]').length, days: rows.days, p1: f(t1).present, far1: f(t1).far, l3: f(t3).leave, lt: a.ciLeavesText(f(t3)) }; }, [T[1].id, T[3].id]);
    assert(mo.n === T.length && mo.days >= 1 && mo.p1 >= 1 && mo.far1 >= 1 && mo.l3 >= 1 && /مرضية/.test(mo.lt), JSON.stringify(mo));
    const moPr = await printed(() => page.click('[data-ci-board] button:has-text("طباعة") >> visible=true'), 'f75-ci-month');
    assert(moPr.includes('تقرير حضور المعلمين') && moPr.includes(T[3].name), 'month print');
    await shot('f76-ci-month');
    await page.click('[data-ci-mode="day"]');

    // التسجيل اليدوي ممنوع لمن ليس له صلاحية، والمعلم لا يسجّل لغيره (القواعد تُختبر في firebase.test.js)
    const blocked = await A(() => document.body._x_dataStack[0].localRun('checkIn', { kind: 'in', at: Date.now() }));
    assert(!blocked.success && /مربوط/.test(blocked.error), JSON.stringify(blocked));
    // حذف حساب الاختبار
    await A(() => document.body._x_dataStack[0].quietCall('deleteUser', { username: 'citeach' })());
    await page.waitForFunction(() => !document.body._x_dataStack[0].data.Users.some(u => u.Username === 'citeach'), null, { timeout: 15000 });
    await ctx.clearPermissions();
    await A(() => document.body._x_dataStack[0].goTab('home'));
  });

  await step('المدارس المشتركة: المالك يضيف مدرسة من الإعدادات، والمدرسة تدخل بكودها ببيانات منفصلة، والاشتراك (انتهاء/تمديد/إيقاف) وكلمة المرور', async () => {
    const A = (fn, arg) => page.evaluate(fn, arg);
    await page.setViewportSize({ width: 1280, height: 860 });
    // متصفح جديد بقاعدة بيانات مدمجة (موجّهة للمحاكي): مثل أي مدرسة تفتح الموقع
    const newCtx = async () => {
      const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
      await c.addInitScript(() => { window.SCHOOL_XLSX_PREVIEW = false; });
      await c.route(/www\.gstatic\.com\/firebasejs\/.*\/firebase-(\w+)-compat\.js/, r => r.fulfill({ contentType: 'text/javascript', body: fbJs(/firebase-(\w+)-compat/.exec(r.request().url())[1]) }));
      if (LIBS) {
        const nm = path.join(LIBS, 'node_modules');
        await c.route('https://cdn.jsdelivr.net/npm/alpinejs@3.14.1/dist/cdn.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'alpinejs/dist/cdn.min.js')) }));
        await c.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
        await c.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
      }
      await c.route('**/firebase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.SCHOOL_FIREBASE_CONFIG = ' + JSON.stringify(CONFIG) + ';' }));
      return c;
    };
    // 1) التفعيل: قسم «المدارس المشتركة» في الإعدادات للمدير الأساسي (مرة واحدة)
    await A(() => document.body._x_dataStack[0].loadPlatformInfo());
    await page.waitForFunction(() => document.body._x_dataStack[0].plat.claimable);
    await A(() => document.body._x_dataStack[0].goSub('admin', 'platform'));
    await page.waitForSelector('[data-sec="platform"] [data-plat-claim]', { state: 'visible' });
    assert(await A(() => document.body._x_dataStack[0].subLinks('admin').some(l => l.k === 'platform')), 'platform link in admin sub nav');
    await page.click('[data-plat-claim]');
    await page.locator('.fixed:visible button', { hasText: /^تأكيد$/ }).last().click();
    await page.waitForSelector('[data-plat-panel]', { state: 'visible', timeout: 15000 });
    await page.waitForSelector('[data-empty="schools"]', { state: 'visible' });
    // 2) مدرسة جديدة: الأساسيات فقط (الاسم، الكود، حساب المدير، تاريخ الانتهاء)
    await page.click('[data-plat-new]');
    await page.waitForSelector('[data-plat-new-modal] [data-f="name"]', { state: 'visible' });
    await page.fill('[data-plat-new-modal] [data-f="name"]', 'مدرسة النور');
    await page.fill('[data-plat-new-modal] [data-f="code"]', 'AlNoor');
    const pw = await page.inputValue('[data-plat-new-modal] [data-f="adminPassword"]');
    assert(pw.length === 8, 'generated password ' + pw);
    await page.click('[data-plat-create]');
    await page.waitForSelector('[data-plat-created]', { state: 'visible', timeout: 20000 });
    const creds = await page.textContent('[data-creds]');
    assert(/كود المدرسة: alnoor/.test(creds) && creds.includes(pw) && creds.includes(base + '?s=alnoor'), creds);
    await shot('f40-school-created');
    await page.locator('[data-plat-new-modal] button', { hasText: /^تم$/ }).click();
    await page.waitForSelector('[data-school="alnoor"] [data-school-state]', { state: 'visible' });
    assert(/نشط/.test(await page.textContent('[data-school="alnoor"] [data-school-state]')), 'state active');
    await shot('f41-platform');

    // 3) المدرسة تدخل بالرابط ?s=الكود: لا إعدادات اتصال، ولا بيانات من المدرسة الأساسية، ومعالج الإعداد يبدأ ببياناتها
    const ctx3 = await newCtx();
    const p3 = await ctx3.newPage();
    const err3 = [];
    p3.on('pageerror', e => err3.push(e.message));
    const S = (fn, arg) => p3.evaluate(fn, arg);
    const login3 = async (code, u, pass) => {
      if (!(await p3.locator('[data-school-code] input').isVisible())) await p3.click('[data-code-toggle]');
      await p3.fill('[data-school-code] input', code);
      await p3.fill('input[placeholder="اسم المستخدم"]', u);
      await p3.fill('input[placeholder="كلمة المرور"]', pass);
      await p3.click('button:has-text("دخول")');
    };
    await p3.goto(base + '?s=alnoor');
    await p3.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].connected);
    assert(await p3.inputValue('[data-school-code] input') === 'alnoor', 'code prefilled from link');
    assert(!(await p3.locator('button:has-text("إعدادات الاتصال")').isVisible()), 'no connection settings for schools');
    await login3('alnoor', 'admin', pw);
    await p3.waitForFunction(() => { const a = document.body._x_dataStack[0]; return a.isLoggedIn && a.lastSync; }, null, { timeout: 20000 });
    let t = await S(() => { const a = document.body._x_dataStack[0]; return { school: a.school, students: a.data.Students.length, teachers: a.data.Teachers.length, name: a.setting('School_Name', ''), conn: a.showConnSettings, wiz: a.wizShow, code: localStorage.getItem('school_code'), plat: a.platTile }; });
    assert(t.school === 'alnoor' && t.students === 0 && t.teachers === 0 && t.name === 'مدرسة النور' && !t.conn && t.wiz && t.code === 'alnoor' && !t.plat, JSON.stringify(t));
    // بيانات المدرسة تُضاف من إعداداتها
    await S(() => document.body._x_dataStack[0].goSub('admin', 'settings'));
    await p3.click('[data-sec-head="school"]');
    await p3.fill('[data-sec="school"] input[x-model="settingsForm.Principal_Name"]', 'أ. سامي');
    await p3.fill('[data-sec="school"] input[x-model="settingsForm.School_Phone"]', '01000000000');
    await p3.locator('[data-sec="school"] button', { hasText: 'حفظ الإعدادات' }).click();
    await p3.waitForFunction(() => document.body._x_dataStack[0].setting('Principal_Name', '') === 'أ. سامي', null, { timeout: 15000 });
    assert(!(await p3.locator('[data-sec="sync"] button:has-text("إعدادات الاتصال")').count()), 'school sees connection settings');
    assert(!(await p3.locator('[data-sec="platform"]').isVisible()), 'school sees platform section');
    if (SHOTS) await p3.screenshot({ path: path.join(SHOTS, 'f42-tenant.png') });
    // المدرسة الأساسية لم تتأثر
    const mainName = await A(() => document.body._x_dataStack[0].setting('Principal_Name', ''));
    assert(mainName !== 'أ. سامي', 'main school changed');

    // 4) انتهاء الاشتراك ← للعرض فقط، ثم التمديد من تاريخ اليوم
    await page.click('[data-school="alnoor"] [data-school-edit]');
    await page.waitForSelector('[data-plat-edit-modal] [data-f="editExpires"]', { state: 'visible' });
    const y = new Date(Date.now() - 2 * 86400000); const ymd = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
    await page.fill('[data-plat-edit-modal] [data-f="editExpires"]', ymd);
    await page.click('[data-plat-save]');
    await page.waitForSelector('[data-plat-edit-modal]', { state: 'hidden' });
    await page.waitForFunction(() => /منتهي/.test(document.querySelector('[data-school="alnoor"] [data-school-state]').textContent));
    await S(() => document.body._x_dataStack[0].fetchData(true));
    await p3.waitForSelector('[data-sub-banner]', { state: 'visible', timeout: 15000 });
    t = await S(() => { const a = document.body._x_dataStack[0]; return { ro: a.readOnly, text: document.querySelector('[data-sub-banner]').textContent }; });
    assert(t.ro && /للعرض فقط/.test(t.text), JSON.stringify(t));
    await p3.fill('[data-sec="school"] input[x-model="settingsForm.Principal_Name"]', 'أ. منتهي');
    await p3.locator('[data-sec="school"] button', { hasText: 'حفظ الإعدادات' }).click();
    await p3.waitForFunction(() => /انتهى اشتراك المدرسة/.test(document.body._x_dataStack[0].toast.message));
    assert(await S(() => document.body._x_dataStack[0].setting('Principal_Name', '')) === 'أ. سامي', 'read-only school saved');
    // حتى لو تخطّى الجهاز المنع: الخادم يرفض (قواعد الأمان/الاشتراك)
    const direct = await S(() => document.body._x_dataStack[0].callApi('saveSettings', { values: { Principal_Name: 'x' } }));
    assert(direct && !direct.success, 'server accepted write on expired subscription ' + JSON.stringify(direct));
    if (SHOTS) await p3.screenshot({ path: path.join(SHOTS, 'f43-expired.png') });
    await page.click('[data-school="alnoor"] [data-school-edit]');
    await page.click('[data-plat-edit-modal] [data-extend="1"]');
    const ext = await page.inputValue('[data-plat-edit-modal] [data-f="editExpires"]');
    const exp = new Date(); exp.setMonth(exp.getMonth() + 1);
    assert(ext === exp.getFullYear() + '-' + String(exp.getMonth() + 1).padStart(2, '0') + '-' + String(exp.getDate()).padStart(2, '0'), 'extend from today ' + ext);
    await page.click('[data-plat-save]');
    await page.waitForSelector('[data-plat-edit-modal]', { state: 'hidden' });
    await S(() => document.body._x_dataStack[0].fetchData(true));
    await p3.waitForSelector('[data-sub-banner]', { state: 'hidden', timeout: 15000 });
    assert(!(await S(() => document.body._x_dataStack[0].readOnly)), 'still read-only after extend');

    // 5) الإيقاف: يخرج المستخدم ولا يستطيع الدخول، ثم إعادة التفعيل
    await page.click('[data-school="alnoor"] [data-school-toggle]');
    await page.locator('.fixed:visible button', { hasText: /^تأكيد$/ }).last().click();
    await page.waitForFunction(() => /موقوف/.test(document.querySelector('[data-school="alnoor"] [data-school-state]').textContent), null, { timeout: 15000 });
    await S(() => document.body._x_dataStack[0].fetchData(true));
    await p3.waitForFunction(() => !document.body._x_dataStack[0].isLoggedIn, null, { timeout: 15000 });
    await login3('alnoor', 'admin', pw);
    await p3.waitForFunction(() => /موقوف/.test(document.body._x_dataStack[0].toast.message), null, { timeout: 15000 });
    assert(!(await S(() => document.body._x_dataStack[0].isLoggedIn)), 'suspended school logged in');
    await page.click('[data-school="alnoor"] [data-school-toggle]');
    await page.locator('.fixed:visible button', { hasText: /^تأكيد$/ }).last().click();
    await page.waitForFunction(() => /نشط/.test(document.querySelector('[data-school="alnoor"] [data-school-state]').textContent), null, { timeout: 15000 });

    // 6) نسي المدير كلمة المرور: المالك يعيّن كلمة جديدة
    await page.click('[data-school="alnoor"] [data-school-pw]');
    await page.waitForFunction(() => document.body._x_dataStack[0].platPw.users.length > 0, null, { timeout: 15000 });
    const pw2 = await A(() => document.body._x_dataStack[0].platPw.password);
    await page.click('[data-plat-pw-save]');
    await page.waitForFunction(() => document.body._x_dataStack[0].platPw.done, null, { timeout: 15000 });
    await page.locator('[data-plat-pw-modal] button', { hasText: /^تم$/ }).click();
    await login3('alnoor', 'admin', pw);
    await p3.waitForFunction(() => /غير صحيحة|خطأ/.test(document.body._x_dataStack[0].toast.message), null, { timeout: 15000 });
    await login3('alnoor', 'admin', pw2);
    await p3.waitForFunction(() => document.body._x_dataStack[0].isLoggedIn && document.body._x_dataStack[0].lastSync, null, { timeout: 20000 });
    assert(await S(() => document.body._x_dataStack[0].setting('Principal_Name', '')) === 'أ. سامي', 'tenant data after re-login');

    // 7) نفس الجهاز: الخروج ثم الدخول للمدرسة الأساسية (بدون كود) ← بياناتها هي، ولا خلط في الذاكرة المحلية
    await S(() => document.body._x_dataStack[0].logout(true));
    // شاشة الدخول تظهر بعد لحظة (خانة الكود مفتوحة بكود المدرسة السابقة)
    await p3.waitForSelector('[data-school-code] input', { state: 'visible' });
    await login3('', 'admin', 'secret1');
    await p3.waitForFunction(() => document.body._x_dataStack[0].isLoggedIn && document.body._x_dataStack[0].data.Students.length > 0, null, { timeout: 20000 });
    t = await S(() => { const a = document.body._x_dataStack[0]; return { school: a.school, name: a.setting('Principal_Name', ''), code: localStorage.getItem('school_code'), key: a.cacheKey() }; });
    assert(t.school === '' && t.name !== 'أ. سامي' && t.code === null && !/alnoor/.test(t.key), JSON.stringify(t));
    assert(!err3.length, 'tenant JS errors: ' + err3.join(' | '));
    await ctx3.close();
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await step('بدون إنترنت: كل العمليات على الجهاز (فصل جديد ثم طالب فيه، معلم، إعدادات، حذف) وتُرسل بالترتيب بنفس الأرقام', async () => {
    const A = (fn, arg) => page.evaluate(fn, arg);
    await sent();
    await ctx.setOffline(true);
    await A(() => window.dispatchEvent(new Event('offline')));
    const r = await A(async () => {
      const a = document.body._x_dataStack[0];
      const c = await a.run('saveClass', { Name: 'فصل بدون نت', Grade: 'الأول' });
      const cls = a.data.Classes.find(x => x.Name === 'فصل بدون نت');
      const st = await a.run('saveStudent', { Name: 'طالب بدون نت', Class_ID: cls && cls.ID });
      const stu = a.data.Students.find(x => x.Name === 'طالب بدون نت');
      const t = await a.run('saveTeacher', { Name: 'معلم بدون نت', Phone: '01033334444' });
      const set = await a.run('saveSettings', { values: { School_Phone: '0225550000' } });
      const victim = a.data.Students.find(x => x.Name !== 'طالب بدون نت' && !a.data.FeePayments.some(p => String(p.Student_ID) === String(x.ID)));
      const del = await a.run('deleteStudent', { id: victim.ID });
      // بيانات غير صحيحة: رسالة فورية ولا تدخل الطابور؛ حسابات الدخول تحتاج الخادم
      const bad = await a.run('saveClass', { Name: '' });
      const badMsg = a.toast.message;
      const acct = await a.run('addUser', { username: 'offline1', password: '123456', role: 'teacher' });
      return { c: !!c, st: !!st, t: !!t, set: !!set, del: !!del, bad, badMsg, acct, acctMsg: a.toast.message, cls: cls && cls.ID, stu: stu && stu.ID, stuClass: stu && stu.Class_ID, stuPend: !!(stu && stu._pending), victim: victim.ID,
        n: a.outbox.length, phone: a.setting('School_Phone', ''), gone: !a.data.Students.some(x => x.ID === victim.ID), text: a.pendingText, online: a.online };
    });
    assert(r.c && r.st && r.t && r.set && r.del && r.cls && r.stu && r.stuClass === r.cls && r.stuPend && r.n === 5 && r.phone === '0225550000' && r.gone && /انتظار الاتصال/.test(r.text) && !r.online, JSON.stringify(r));
    assert(r.bad === false && /اسم الفصل/.test(r.badMsg) && r.acct === false && /اتصال/.test(r.acctMsg), JSON.stringify(r));
    await shot('f44-offline-all');
    // يعيش بعد إغلاق التطبيق: نسخة الخادم + الطابور محفوظان على الجهاز، ويُعاد بناء العرض منهما عند الفتح
    const re = await A(async victim => {
      const a = document.body._x_dataStack[0];
      await new Promise(res => setTimeout(res, 700));
      a.outbox = []; SHADOW_ = {}; a.data = EMPTY_DATA();
      await a.loadCache();
      return { n: a.outbox.length, stu: a.data.Students.some(x => x.Name === 'طالب بدون نت' && x._pending), victim: a.data.Students.some(x => x.ID === victim), phone: a.setting('School_Phone', ''),
        srvVictim: SHADOW_.Students && SHADOW_.Students.some(x => x.ID === victim), srvStu: SHADOW_.Students && SHADOW_.Students.some(x => x.Name === 'طالب بدون نت') };
    }, r.victim);
    assert(re.n === 5 && re.stu && !re.victim && re.phone === '0225550000' && re.srvVictim && !re.srvStu, JSON.stringify(re));
    // عودة الاتصال: تُرسل بالترتيب، والخادم يحفظ نفس الأرقام (الطالب في الفصل الجديد)
    await ctx.setOffline(false);
    await A(() => window.dispatchEvent(new Event('online')));
    await sent();
    const after = await A(async ids => {
      const a = document.body._x_dataStack[0];
      await a.fetchData(true);
      const stu = a.data.Students.find(x => x.Name === 'طالب بدون نت');
      return { n: a.outbox.length, shadow: Object.keys(SHADOW_).length, cls: a.data.Classes.some(x => x.ID === ids.cls), stu: stu && stu.ID, stuClass: stu && stu.Class_ID, pend: a.data.Students.some(x => x._pending),
        victim: a.data.Students.some(x => x.ID === ids.victim), phone: a.setting('School_Phone', ''), teacher: a.data.Teachers.some(x => x.Name === 'معلم بدون نت'), online: a.online };
    }, { cls: r.cls, victim: r.victim });
    assert(after.n === 0 && !after.shadow && after.cls && after.stu === r.stu && after.stuClass === r.cls && !after.pend && !after.victim && after.phone === '0225550000' && after.teacher && after.online, JSON.stringify(after));
    // الرصد التلقائي للدرجات بدون اتصال: «اتحفظ على الجهاز»
    const w = await A(async () => {
      const a = document.body._x_dataStack[0];
      return a.write('saveSettings', { values: { School_Phone: '0225550001' } }, { quiet: true }).then(x => ({ ok: !!(x && x.success), pending: !!(x && x.pending) }));
    });
    assert(w.ok && !w.pending, 'online write goes straight to server ' + JSON.stringify(w));
  });

  if (errors.length) { console.log('JS errors:\n' + errors.join('\n')); process.exitCode = 1; }
  else console.log('no JS errors');
  await browser.close();
  server.close();
})().catch(e => { console.error(e); if (global.__errs) console.log('JS errors so far:\n' + global.__errs.join('\n')); process.exit(1); });
