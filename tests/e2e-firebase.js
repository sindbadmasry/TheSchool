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
  const errors = [];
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

  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const step = async (name, fn) => { process.stdout.write('• ' + name + ' ... '); await fn(); console.log('ok'); };
  const app = fn => page.evaluate(fn);
  const tab = async name => { await page.locator('nav button', { hasText: name }).click(); await page.waitForTimeout(150); };
  const idle = () => page.waitForFunction(() => !document.body._x_dataStack[0].loading);
  const sent = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.outbox.length && !a.flushing && !a.syncing; }, null, { timeout: 15000 });
  const synced = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.syncing && a.lastSync > 0; }, null, { timeout: 15000 });
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const D = fn => page.evaluate(fn);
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
    await page.click('text=أو جرّب ببيانات تجريبية');
    await page.click('button:has-text("تأكيد")');
    await idle();
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 20000 });
    await tab('الجدول');
    await page.click('button:has-text("توليد تلقائي")');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForSelector('text=تم توزيع 192 من 192 حصة', { timeout: 30000 });
    await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
    await idle();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { tt: a.data.Timetable.length, dirty: a.ttDirty }; });
    assert(s.tt === 192 && !s.dirty, JSON.stringify(s));
    await shot('f02-timetable');
  });

  await step('تعديل يدوي: تبديل حصتين وتثبيت', async () => {
    const cells = page.locator('button.tt-cell');
    await cells.nth(0).click();
    await page.click('button:has-text("تبديل")');
    await cells.nth(1).click();
    assert(await app(() => document.body._x_dataStack[0].ttDirty), 'dirty after swap');
    await cells.nth(0).click();
    await page.locator('.fixed button', { hasText: 'تثبيت' }).click();
    await app(() => { document.body._x_dataStack[0].cellModal.show = false; });
    await page.click('button:has-text("حفظ الجدول")');
    await idle();
    const n = await app(() => document.body._x_dataStack[0].data.Timetable.filter(r => r.Locked === 'نعم').length);
    assert(n === 1, 'locked saved ' + n);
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
    await page.locator('.seg:visible button', { hasText: 'المعلمين' }).click();
    assert(!(await page.locator('button:has-text("هروب"):visible').count()), 'no escape for teachers');
    await page.locator('.seg:visible button', { hasText: 'الطلاب' }).click();
  });

  await step('إعادة الفتح: من الذاكرة المحلية ثم مزامنة بلا تغييرات', async () => {
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 3000 });
    await synced();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { att: a.data.Attendance.length, tt: a.data.Timetable.length, user: a.user.username }; });
    assert(s.att === 1 && s.tt === 192 && s.user === 'admin', JSON.stringify(s));
  });

  await step('طريقة المزامنة: يدوي لا يجلب عند الفتح', async () => {
    await tab('الإدارة');
    await page.locator('button.chip', { hasText: 'الإعدادات' }).click();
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
    await page.click('#ctlNav button:has-text("الرصد")');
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
    await page.click('#ctlNav button:has-text("الشهادات")');
    const st = await page.evaluate(() => { const a = document.body._x_dataStack[0]; const x = a.data.Exams[0]; const id = Object.keys(x._scores)[0]; const s = a.data.Students.find(r => r.ID === id); a.cardForm.term = ''; return { name: s.Name, code: s.Code }; });
    await page.fill('input[placeholder^="ابحث باسم الطالب"]', st.name);
    const rows = page.locator('div.py-2:has(button:has-text("طباعة الشهادة"))');
    assert(await rows.count() >= 1, 'search result');
    const [pop] = await Promise.all([page.waitForEvent('popup'), rows.first().locator('button').click()]);
    await pop.waitForLoadState();
    const html = await pop.content();
    assert(html.includes(st.name) && html.includes('شهادة نتيجة الطالب') && html.includes('الترتيب'), 'certificate content');
    assert(html.includes('محافظة القاهرة — إدارة شرق مدينة نصر التعليمية') && html.includes('أ/ محمد علي'), 'school info on certificate');
    if (SHOTS) { await pop.setViewportSize({ width: 794, height: 1123 }); await pop.emulateMedia({ media: 'print' }); await pop.screenshot({ path: path.join(SHOTS, 'f11-certificate.png'), fullPage: true }); }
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
    await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(require.resolve('xlsx/dist/xlsx.full.min.js')) }));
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
    await page.click('#ctlNav button:has-text("الرصد")');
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
    await page.click('#ctlNav button:has-text("التحليل")');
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

  await step('مركز الكنترول: اللوحة وشيت النتيجة والأوائل والدور الثاني وتصدير Excel/PDF', async () => {
    await tab('الكنترول');
    await page.click('#ctlNav button:has-text("لوحة الكنترول")');
    await page.waitForSelector('#ctlDash', { state: 'visible' });
    const st = await D(() => { const a = document.body._x_dataStack[0]; const d = a.ctlData; return { exams: d.stats.examCount, res: d.stats.withRes, n: d.stats.students, subs: d.subjects.length, rate: d.stats.rate, pass: d.stats.pass, second: d.stats.second,
      best: Math.max(...a.activeStudents.map(s => a.reportCard(s, '').percent)), top: d.ranked[0].pct, fails: d.rows.reduce((x, r) => x + r.fails, 0), failList: a.ctlFails.length, failStu: a.ctlFailStudents }; });
    assert(st.exams > 0 && st.res > 0 && st.subs > 0 && st.top === st.best && st.pass + st.second === st.res && st.failList === st.fails, JSON.stringify(st));
    await shot('f27-control-dash');
    await page.click('#ctlNav button:has-text("شيت النتيجة")');
    await page.waitForSelector('#ctlSheet tbody tr');
    assert(await page.locator('#ctlSheet tbody tr').count() === Math.min(80, st.n), 'sheet rows');
    await shot('f28-control-sheet');
    // Excel منسق: ورقة باسم التقرير، عنوان، رأس أعمدة داكن، اتجاه من اليمين، والطلاب كلهم
    const [x1] = await Promise.all([page.waitForEvent('download'), page.click('#ctlSheet button:has-text("Excel")')]);
    const ExcelJS = require(path.join(LIBS || '', 'node_modules/exceljs'));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await x1.path());
    const ws = wb.getWorksheet('شيت النتيجة');
    assert(ws && ws.views[0].rightToLeft, 'rtl sheet');
    let hr = 0; ws.eachRow((r, i) => { if (!hr && r.values.includes('اسم الطالب')) hr = i; });
    assert(hr && ws.getRow(hr).getCell(1).fill.fgColor.argb === 'FF1E1B4B', 'header style');
    let titleOk = false; ws.eachRow(r => { if (String(r.getCell(1).value || '').includes('شيت النتيجة') && r.getCell(1).fill && r.getCell(1).fill.fgColor.argb === 'FF312E81') titleOk = true; });
    assert(titleOk, 'title band');
    const nameCol = ws.getRow(hr).values.indexOf('اسم الطالب');
    let n = 0; for (let i = hr + 1; i <= ws.rowCount; i++) { const v = ws.getRow(i).getCell(nameCol).value; if (v && st && i <= hr + st.n) n++; }
    assert(n === st.n, 'xlsx students ' + n + '/' + st.n);
    // PDF مباشر
    const [p1] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#ctlSheet button:has-text("PDF")')]);
    const pdf = fs.readFileSync(await p1.path());
    assert(pdf.slice(0, 4).toString() === '%PDF' && pdf.length > 20000, 'pdf ' + pdf.length);
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'f29-sheet.pdf'), pdf);
    const html = await printed(() => page.click('#ctlSheet button:has-text("طباعة")'), 'f30-sheet-print');
    assert(html.includes('شيت النتيجة') && html.includes('rp-t'), 'print');
    // نطاق فصل واحد
    const cls = await D(() => { const a = document.body._x_dataStack[0]; const c = a.data.Exams[0].Class_ID; a.ctl.scope = 'c:' + c; return { c, n: a.classStudents(c).length }; });
    assert(await D(() => document.body._x_dataStack[0].ctlRows.length) === cls.n, 'class scope');
    // الأوائل والدور الثاني
    await page.click('#ctlNav button:has-text("الأوائل")');
    const top = await D(() => { const a = document.body._x_dataStack[0]; return a.ctlTop.map(r => r.pct); });
    assert(top.length >= 1 && top.length <= 12 && top.every((v, i) => !i || v <= top[i - 1]), JSON.stringify(top));
    await shot('f31-control-top');
    await page.click('#ctlNav button:has-text("الدور الثاني")');
    await D(() => { document.body._x_dataStack[0].ctl.scope = ''; });
    await shot('f32-control-fail');
    // مركز التقارير: إحصائية بورقتين، كشوف رصد فارغة PDF، متابعة الرصد طباعة
    await page.click('#ctlNav button:has-text("التقارير")');
    const [x2] = await Promise.all([page.waitForEvent('download'), page.click('[data-export="stats-xlsx"]')]);
    const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.readFile(await x2.path());
    assert(wb2.worksheets.map(w => w.name).join() === 'حسب الفصول,حسب المواد', wb2.worksheets.map(w => w.name).join());
    const [p2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-export="blank-pdf"]')]);
    assert(fs.readFileSync(await p2.path()).slice(0, 4).toString() === '%PDF', 'blank pdf');
    const eh = await printed(() => page.click('[data-export="entry-print"]'));
    assert(eh.includes('متابعة رصد الدرجات'), 'entry print');
    await shot('f33-control-exports');
    await page.click('#ctlNav button:has-text("الرصد")');
  });

  await step('اللجان وأرقام الجلوس', async () => {
    await page.click('#ctlNav button:has-text("اللجان")');
    const g = await D(() => document.body._x_dataStack[0].gradeNames[0]);
    await page.locator('button.chip', { hasText: g }).first().click();
    await page.locator('input[x-model="seat.size"]').fill('5');
    await page.locator('input[x-model="seat.start"]').fill('1001');
    const c = await D(() => { const a = document.body._x_dataStack[0]; return { n: a.seatList.length, com: a.committees.length, first: a.seatList[0].seat, last: a.seatList[a.seatList.length - 1].seat, sorted: a.seatList.every((x, i, l) => !i || l[i - 1].s.Name.localeCompare(x.s.Name, 'ar') <= 0) }; });
    assert(c.n > 0 && c.com === Math.ceil(c.n / 5) && c.first === 1001 && c.last === 1000 + c.n && c.sorted, JSON.stringify(c));
    const html = await printed(() => page.click('button:has-text("كشوف اللجان")'));
    assert(html.includes('لجنة رقم 1') && html.includes('1001'), 'committees');
    const cards = await printed(() => page.click('button:has-text("بطاقات أرقام الجلوس")'), 'f17-seat-cards');
    assert((cards.match(/class="seat"/g) || []).length === c.n, 'seat cards');
    await page.click('#seatGender button:has-text("بنين وبنات منفصلة")');
    const sep = await D(() => { const a = document.body._x_dataStack[0]; return { n: a.seatList.length, pure: a.committees.every(c => c.list.every(x => x.type === c.type)), types: [...new Set(a.committees.map(c => c.type))], cont: a.seatList.every((x, i, l) => !i || x.seat === l[i - 1].seat + 1), boysFirst: a.seatList.findIndex(x => x.type === 'بنات') === -1 || a.seatList.findIndex(x => x.type === 'بنات') > a.seatList.map(x => x.type).lastIndexOf('بنين') }; });
    assert(sep.n === c.n && sep.pure && sep.cont && sep.boysFirst && sep.types.includes('بنين'), JSON.stringify(sep));
    const sh = await printed(() => page.click('button:has-text("كشوف اللجان")'));
    assert(sh.includes('(بنين)'), 'separate committees print');
    await shot('f17b-committees-gender');
    await page.click('#seatGender button:has-text("مشتركة")');
  });

  await step('بطاقة الطالب بالباركود والتسجيل بالمسح', async () => {
    await tab('الطلاب');
    await page.locator('select[x-model="stuClass"]').selectOption({ index: 1 });
    const n = await D(() => document.body._x_dataStack[0].filteredStudents.length);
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
    await tab('الرئيسية');
    await page.click('button:has-text("رسائل أولياء الأمور")');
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
    await page.fill('input[placeholder="اسم المستخدم"] >> visible=true', 'mona');
    await page.locator('input[placeholder^="كلمة المرور (6"]').fill('mona123');
    await page.locator('select:visible').first().selectOption('teacher');
    await page.locator('select:visible').nth(1).selectOption({ index: 1 });
    await page.click('button:has-text("إضافة")');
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
    assert(s.role === 'teacher' && !s.tabs.includes('finance') && s.pay === 0 && s.tt === 192 && s.att === 2 && s.xls.join() === 'exams,attendance', JSON.stringify(s));
    // جدولي في الرئيسية: كل حصص المعلم في اليوم المعروض، والحصة الحالية حسب المواعيد
    await page.waitForSelector('#myDay', { state: 'visible' });
    const md = await app(() => {
      const a = document.body._x_dataStack[0], m = a.myDay, tid = a.user.teacherId, d = a.days.indexOf(m.day);
      const expected = new Set(a.data.Timetable.filter(r => r.Teacher_ID === tid && +r.Day === d).map(r => +r.Period)).size; // حصص مختلفة (التعارض المقصود في خطوة التبديل اليدوي يُحسب مرة)
      const row = a.data.Settings.find(r => r.Key === 'Period_Times');
      if (row) row.Value = '8:00,8:45,9:30,10:15,11:00,11:45,12:30'; else a.data.Settings.push({ Key: 'Period_Times', Value: '8:00,8:45,9:30,10:15,11:00,11:45,12:30' });
      const t = new Date(); t.setHours(9, 40, 0, 0); a.clock = t.getTime();
      const m2 = a.myDay;
      return { count: m.count, expected, label: m.label, states: m2.isToday ? m2.rows.slice(0, 3).map(r => r.state) : null, starts: a.periodStarts.slice(0, 3), shown: document.querySelectorAll('#myDay .space-y-1\\.5 > div').length };
    });
    assert(md.count > 0 && md.count === md.expected && md.shown > 0, JSON.stringify(md));
    assert(md.starts.join() === '480,525,570', JSON.stringify(md));
    if (md.states) assert(md.states[0] === 'done' && md.states[1] === 'done' && md.states[2] === 'now', JSON.stringify(md));
    await shot('f06-teacher');
  });

  await step('قاعدة البيانات المدمجة: يتصل مباشرة بدون أي إعداد', async () => {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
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
    assert(!st.saved && st.def && /مدمج/.test(st.label), JSON.stringify(st));
    await p2.fill('input[placeholder="اسم المستخدم"]', 'admin');
    await p2.fill('input[placeholder="كلمة المرور"]', 'secret1');
    await p2.click('button:has-text("دخول")');
    await p2.waitForFunction(() => document.body._x_dataStack[0].isLoggedIn && document.body._x_dataStack[0].data.Students.length > 0, null, { timeout: 20000 });
    if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'f23-embedded.png') });
    assert(!err2.length, err2.join('\n'));
    await ctx2.close();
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
    await page.click('button:has-text("حذف البيانات…")');
    await page.check('input[data-wipe="students"]');
    // اختيار الطلاب يفرض حذف سجلاتهم (حضور، درجات، مالية) ولا يمس الفصول
    const forced = await app(() => { const a = document.body._x_dataStack[0]; return { sheets: a.wipeSheets.slice().sort().join(), forced: ['att', 'exams', 'fin'].every(k => a.wipeForced(k)), base: a.wipeOn('base') }; });
    assert(forced.forced && !forced.base && forced.sheets === 'Attendance,Exams,Expenses,FeePayments,FeePlans,Students,Substitutes,Warnings', JSON.stringify(forced));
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
    const html = await printed(() => page.click('#distPlan button >> nth=0'), 'f26-roster');
    assert(html.includes('كشف بأسماء الطلاب حسب الفصل') && html.includes('1 / 1') && html.includes('عدد الطلبة (24) طالب') && html.includes('الصف الأول'), 'roster header');
    assert(html.includes('شئون الطلبة') && html.includes('مسئول المعلومات') && html.includes('صفحة: 1 من 1'), 'roster footer');
    const names = [...html.matchAll(/<td class="nm">([^<]+)<\/td>/g)].map(m => m[1]);
    assert(names.length === 24 && names[0] === 'احمد سعيد' && names[1] === 'ادم سعيد', names.slice(0, 3).join());
    // فصل البنات: البنات فقط، والجدول الثاني يبدأ بعد 30
    const girlsHtml = await printed(() => page.click('#distPlan button >> nth=1'));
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

  if (errors.length) { console.log('JS errors:\n' + errors.join('\n')); process.exitCode = 1; }
  else console.log('no JS errors');
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
