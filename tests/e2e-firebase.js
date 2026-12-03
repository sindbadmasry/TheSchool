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
  }

  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const step = async (name, fn) => { process.stdout.write('• ' + name + ' ... '); await fn(); console.log('ok'); };
  const app = fn => page.evaluate(fn);
  const tab = async name => { await page.locator('nav button', { hasText: name }).click(); await page.waitForTimeout(150); };
  const idle = () => page.waitForFunction(() => !document.body._x_dataStack[0].loading);
  const sent = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.outbox.length && !a.flushing && !a.syncing; }, null, { timeout: 15000 });
  const synced = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.syncing && a.lastSync > 0; }, null, { timeout: 15000 });
  const assert = (c, m) => { if (!c) throw new Error(m); };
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
    await tab('الدرجات');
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
    await tab('الدرجات');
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
    await tab('الدرجات');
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
      const expected = a.data.Timetable.filter(r => r.Teacher_ID === tid && +r.Day === d).length;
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

  if (errors.length) { console.log('JS errors:\n' + errors.join('\n')); process.exitCode = 1; }
  else console.log('no JS errors');
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
