/**
 * اختبار شامل للواجهة مع الباك اند الحقيقي (Code.gs) على محاكي Apps Script.
 * التشغيل: node tests/e2e.js
 * اختياري: LIBS_DIR=مجلد فيه node_modules لـ alpinejs و @fortawesome و tw.css (لو الـ CDN غير متاح)
 * اختياري: SHOTS_DIR=مجلد لحفظ لقطات الشاشة
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createGas } = require('./gas-mock');

const ROOT = path.join(__dirname, '..');
const LIBS = process.env.LIBS_DIR;
const SHOTS = process.env.SHOTS_DIR;
const API = 'https://script.google.com/macros/s/TEST/exec';

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' }[path.extname(p)] || 'text/plain';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const gas = createGas();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/ERR_INTERNET_DISCONNECTED/.test(m.text())) return; if (m.type() === 'error' || /Alpine Expression Error/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
  page.on('dialog', d => d.dismiss());

  const calls = [];
  let apiDelay = 0, offline = false;
  await ctx.route(API, async route => {
    if (offline) return route.abort('internetdisconnected');
    const body = route.request().postData();
    const out = JSON.stringify(gas.call(body));
    calls.push({ action: JSON.parse(body).action, bytes: out.length, data: JSON.parse(out).data });
    if (apiDelay) await new Promise(r => setTimeout(r, apiDelay));
    await route.fulfill({ status: 200, contentType: 'application/json', body: out });
  });
  if (LIBS) {
    const nm = path.join(LIBS, 'node_modules');
    await ctx.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ contentType: 'text/javascript', body: `document.head.insertAdjacentHTML('beforeend', ${JSON.stringify('<style>' + fs.readFileSync(path.join(LIBS, 'tw.css'), 'utf8') + '</style>')});` }));
    await ctx.route('https://cdn.jsdelivr.net/npm/alpinejs@3.14.1/dist/cdn.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'alpinejs/dist/cdn.min.js')) }));
    await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css', r => r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(nm, '@fortawesome/fontawesome-free/css/all.min.css'), 'utf8').replace(/\.\.\/webfonts\//g, 'https://fa.local/webfonts/') }));
    await ctx.route('https://fa.local/webfonts/*', r => r.fulfill({ body: fs.readFileSync(path.join(nm, '@fortawesome/fontawesome-free/webfonts', path.basename(new URL(r.request().url()).pathname))) }));
    await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(nm, 'xlsx/dist/xlsx.full.min.js')) }));
    await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
  }

  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
  const step = async (name, fn) => { process.stdout.write('• ' + name + ' ... '); await fn(); console.log('ok'); };
  const app = () => page.evaluate(() => document.body._x_dataStack[0]);
  const tab = async name => { await page.locator('nav button', { hasText: name }).click(); await page.waitForTimeout(150); };
  const idle = () => page.waitForFunction(() => !document.body._x_dataStack[0].loading);
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const sent = () => page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.outbox.length && !a.flushing; });

  await page.goto(base);
  await page.waitForFunction(() => window.Alpine && document.body._x_dataStack);

  await step('ضبط رابط السكريبت والدخول', async () => {
    await page.click('button:has-text("إعدادات الاتصال")');
    await page.fill('input[type=url]', API);
    await page.click('button:has-text("اختبار")');
    await page.waitForSelector('text=تم الاتصال بنجاح');
    await page.locator('button', { hasText: /^حفظ$/ }).last().click();
    await page.fill('input[placeholder="اسم المستخدم"]', 'admin');
    await page.fill('input[placeholder="كلمة المرور"]', 'admin');
    await page.click('button:has-text("دخول")');
    await page.waitForSelector('header');
    await idle();
    await shot('01-home-empty');
  });

  await step('تحميل البيانات التجريبية', async () => {
    await page.click('text=أو جرّب ببيانات تجريبية');
    await page.click('button:has-text("تأكيد")');
    await idle();
    const n = await page.evaluate(() => document.body._x_dataStack[0].data.Students.length);
    assert(n === 72, 'students ' + n);
  });

  await step('توليد الجدول تلقائياً وحفظه', async () => {
    await tab('الجدول');
    await page.click('button:has-text("توليد تلقائي")');
    await page.click('button:has-text("ابدأ التوليد")');
    await page.waitForSelector('text=تم توزيع 192 من 192 حصة', { timeout: 20000 });
    await shot('02-generate-result');
    await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
    await idle();
    const s = await page.evaluate(() => { const a = document.body._x_dataStack[0]; return { tt: a.data.Timetable.length, dirty: a.ttDirty, conflicts: a.ttConflicts, missing: a.ttMissing.length }; });
    assert(s.tt === 192 && !s.dirty && s.conflicts === 0 && s.missing === 0, JSON.stringify(s));
    await shot('03-timetable-class');
  });

  await step('تعديل يدوي: تبديل حصتين وتثبيت', async () => {
    const cells = page.locator('button.tt-cell');
    await cells.nth(0).click();
    await page.click('button:has-text("تبديل")');
    await cells.nth(1).click();
    let s = await page.evaluate(() => document.body._x_dataStack[0].ttDirty);
    assert(s, 'dirty after swap');
    await cells.nth(0).click();
    await page.locator('.fixed button', { hasText: 'تثبيت' }).click();
    await page.locator('.fixed .fa-xmark').first().click({ force: true }).catch(() => {});
    await page.evaluate(() => { document.body._x_dataStack[0].cellModal.show = false; });
    await page.click('button:has-text("حفظ الجدول")');
    await idle();
    s = await page.evaluate(() => document.body._x_dataStack[0].data.Timetable.filter(r => r.Locked === 'نعم').length);
    assert(s === 1, 'locked saved ' + s);
    await page.click('button:has-text("جدول معلم")');
    await page.waitForTimeout(100);
    await shot('04-timetable-teacher');
  });

  await step('تسجيل الحضور والغياب', async () => {
    await tab('الحضور');
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(0).locator('button:has-text("غائب")').click();
    await cards.nth(1).locator('button:has-text("متأخر")').click();
    await cards.nth(2).locator('button:has-text("بعذر")').click();
    await shot('05-attendance');
    const n0 = calls.length;
    await page.click('button:has-text("حفظ الحضور")');
    await sent();
    await page.waitForTimeout(300);
    const after = calls.slice(n0).map(c => c.action);
    assert(JSON.stringify(after) === '["saveAttendance"]', 'one request per save, got ' + after);
    const r = await page.evaluate(() => { const a = document.body._x_dataStack[0]; return a.data.Attendance.map(x => [x.Absent, x.Late, x.Excused, x.Present]); });
    assert(JSON.stringify(r) === '[[1,1,1,10]]', JSON.stringify(r));
    await page.click('button:has-text("التقارير")');
    await page.waitForTimeout(100);
    await shot('06-attendance-report');
  });

  await step('الفتح من الذاكرة المحلية + جلب التغييرات فقط', async () => {
    await page.waitForTimeout(600); // حفظ الكاش يتم بعد 400ms
    apiDelay = 2500;
    const n0 = calls.length;
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 1500 });
    const att = await page.evaluate(() => document.body._x_dataStack[0].data.Attendance.length);
    assert(att === 1, 'cached attendance ' + att);
    apiDelay = 0;
    await page.waitForFunction(() => !document.body._x_dataStack[0].syncing && document.body._x_dataStack[0].lastSync > Date.now() - 10000);
    const sync = calls.slice(n0);
    assert(sync.length === 1 && sync[0].action === 'getData' && Object.keys(sync[0].data).length === 0, 'delta sync should return nothing: ' + JSON.stringify(sync.map(c => [c.action, Object.keys(c.data || {})])));
    // تعديل من مستخدم آخر يظهر في المزامنة التالية، ويجلب الشيت المتغير فقط
    const other = gas.call({ action: 'login', data: { username: 'admin', password: 'admin' } }).token;
    const cls = await page.evaluate(() => document.body._x_dataStack[0].data.Classes[1].ID);
    const recent = await page.evaluate(() => document.body._x_dataStack[0].since);
    gas.call({ action: 'saveAttendance', token: other, data: { Date: recent, Kind: 'طلاب', Class_ID: cls, Records: {} } });
    await page.click('header button[title^="آخر تحديث"]');
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Attendance.length === 2);
    assert(JSON.stringify(Object.keys(calls[calls.length - 1].data)) === '["Attendance"]', 'only Attendance fetched');
    await tab('الحضور');
  });

  await step('إضافة طالب', async () => {
    await tab('الطلاب');
    await page.locator('button:has(.fa-plus)').first().click();
    await page.locator('.fixed:visible input[type=text]').first().fill('يوسف محمد أحمد');
    await page.locator('.fixed:visible input[type=tel]').fill('01098765432');
    await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).click();
    await idle();
    const st = await page.evaluate(() => document.body._x_dataStack[0].data.Students.find(s => s.Name === 'يوسف محمد أحمد'));
    assert(st && st.Guardian_Phone === '01098765432', JSON.stringify(st));
    await shot('07-students');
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
    await shot('08-scores');
    await page.click('button:has-text("حفظ الدرجات")');
    await sent();
    const sc = await page.evaluate(() => Object.values(document.body._x_dataStack[0].data.Exams[0]._scores));
    assert(JSON.stringify(sc.sort()) === JSON.stringify([18, 7, 'غ'].sort()), JSON.stringify(sc));
    await shot('09-grades');
  });

  await step('تحصيل مصروفات', async () => {
    await tab('المالية');
    await page.locator('table button:has-text("تحصيل")').first().click();
    await page.locator('.fixed:visible input[type=number]').fill('1500');
    await page.click('button:has-text("تسجيل الدفعة")');
    await sent();
    await page.locator('.fixed:visible button', { hasText: /^\s*لا\s*$/ }).click();
    const paid = await page.evaluate(() => document.body._x_dataStack[0].finStats.collected);
    assert(paid === 1500, 'paid ' + paid);
    await shot('10-finance');
  });

  await step('الحفظ بدون إنترنت ثم الإرسال عند عودة الاتصال', async () => {
    const app0 = () => page.evaluate(() => { const a = document.body._x_dataStack[0]; return { n: a.outbox.length, online: a.online, pend: a.data.Attendance.filter(r => r._pending).length }; });
    offline = true;
    await tab('الحضور');
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(4).locator('button:has-text("غائب")').click();
    const n0 = calls.length;
    await page.click('button:has-text("حفظ الحضور")');
    await page.waitForFunction(() => !document.body._x_dataStack[0].flushing);
    let st = await app0();
    assert(st.n === 1 && !st.online && st.pend === 1, 'queued ' + JSON.stringify(st));
    await page.waitForSelector('header button[title="1 في انتظار الاتصال"]');
    await shot('14-offline-pending');
    // إعادة فتح التطبيق بدون نت: العملية ما زالت في الطابور وظاهرة
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].outbox.length === 1);
    await page.waitForFunction(() => !document.body._x_dataStack[0].syncing);
    st = await app0();
    assert(st.n === 1 && st.pend === 1, 'after reload ' + JSON.stringify(st));
    assert(calls.length === n0, 'nothing reached the server');
    // عودة الاتصال
    offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await sent();
    await page.waitForFunction(() => !document.body._x_dataStack[0].syncing);
    const saves = calls.slice(n0).filter(c => c.action === 'saveAttendance').length;
    assert(saves === 1, 'sent once, got ' + saves);
    const tok = gas.call({ action: 'login', data: { username: 'admin', password: 'admin' } }).token;
    const today = await page.evaluate(() => document.body._x_dataStack[0].attForm.date);
    const row = gas.call({ action: 'getData', token: tok, data: { force: true } }).data.Attendance.find(r => r.Date === today && r.Absent === 2);
    assert(row, 'server has the offline record');
    st = await app0();
    assert(st.n === 0 && st.online && st.pend === 0, 'synced ' + JSON.stringify(st));
  });

  await step('أرشفة: العام الحالي فقط والأقدم عند الطلب', async () => {
    const tok = gas.call({ action: 'login', data: { username: 'admin', password: 'admin' } }).token;
    const cls = await page.evaluate(() => document.body._x_dataStack[0].data.Classes[2].ID);
    gas.call({ action: 'saveAttendance', token: tok, data: { Date: '2023-03-01', Kind: 'طلاب', Class_ID: cls, Records: {} } });
    await page.evaluate(() => document.body._x_dataStack[0].fetchData());
    await page.waitForFunction(() => !document.body._x_dataStack[0].syncing);
    let has = await page.evaluate(() => document.body._x_dataStack[0].data.Attendance.some(r => r.Date === '2023-03-01'));
    assert(!has, 'old record not loaded');
    const n0 = calls.length;
    await page.evaluate(() => { document.body._x_dataStack[0].rep.from = '2023-01-01'; });
    await page.waitForFunction(() => document.body._x_dataStack[0].data.Attendance.some(r => r.Date === '2023-03-01'));
    const got = calls.slice(n0).filter(c => c.action === 'getData').map(c => Object.keys(c.data).sort().join(','));
    assert(got.length === 1 && got[0] === 'Attendance,Exams,Expenses,FeePayments', 'only dated sheets refetched: ' + got);
  });

  let XLSX = null;
  try { XLSX = require('xlsx'); } catch (e) { try { XLSX = require(path.join(LIBS || '', 'node_modules/xlsx')); } catch (e2) {} }
  if (XLSX) await step('تنزيل نموذج Excel واستيراده', async () => {
    await tab('الإدارة');
    await page.click('button:has-text("استيراد Excel")');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("نموذج فارغ")')]);
    const tpl = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
    assert(JSON.stringify(tpl.SheetNames) === JSON.stringify(['تعليمات', 'المواد', 'المعلمين', 'الفصول', 'الطلاب']), tpl.SheetNames.join());
    assert(XLSX.utils.sheet_to_json(tpl.Sheets['الطلاب'], { header: 1 })[0].join('|').startsWith('كود الطالب|اسم الطالب *|الفصل *'), 'students header');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("بالبيانات الحالية")')]);
    const full = XLSX.read(fs.readFileSync(await dl2.path()), { type: 'buffer' });
    const stuRows = XLSX.utils.sheet_to_json(full.Sheets['الطلاب']).filter(r => r['اسم الطالب *']);
    assert(stuRows.length === 73, 'exported students ' + stuRows.length);

    // ملف معبأ: جديد + تحديث + خطأ
    const wb = XLSX.utils.book_new();
    const add = (name, aoa) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
    add('المواد', [['اسم المادة *', 'ملاحظات'], ['فلسفة', ''], ['لغة عربية', 'محدثة']]);
    add('المعلمين', [['اسم المعلم *', 'التخصص', 'الهاتف', 'أقصى حصص في اليوم'], ['معلم إكسل', 'فلسفة', 1098765432, 4]]);
    add('الفصول', [['اسم الفصل *', 'الصف / المرحلة', 'الشعبة', 'الغرفة', 'رائد الفصل (اسم المعلم)'], ['رابع أ', 'الصف الرابع', 'أ', 201, 'معلم إكسل']]);
    add('الطلاب', [['كود الطالب', 'اسم الطالب *', 'الفصل *', 'النوع', 'تاريخ الميلاد', 'هاتف ولي الأمر'],
      ['', 'سارة إكسل', 'رابع أ', 'بنت', new Date(Date.UTC(2016, 4, 7)), '01155556666'],
      ['1', 'طالب منقول', 'رابع أ', '', '', ''],
      ['', 'خطأ', 'فصل مجهول', '', '', '']]);
    const file = path.join(require('os').tmpdir(), 'school-import-test.xlsx');
    XLSX.writeFile(wb, file);
    await page.setInputFiles('.fixed:visible input[type=file]', file);
    await page.waitForSelector('text=راجع ثم استورد');
    const secs = await page.evaluate(() => document.body._x_dataStack[0].xls.sections.map(s => [s.key, s.added, s.updated, s.errors.length]));
    assert(JSON.stringify(secs) === JSON.stringify([['subjects', 1, 1, 0], ['teachers', 1, 0, 0], ['classes', 1, 0, 0], ['students', 1, 1, 1]]), JSON.stringify(secs));
    await shot('13-excel-preview');
    await page.click('button:has-text("استيراد 6 صف")');
    await idle();
    const r = await page.evaluate(() => {
      const a = document.body._x_dataStack[0];
      const c = a.data.Classes.find(x => x.Name === 'رابع أ');
      const t = a.data.Teachers.find(x => x.Name === 'معلم إكسل');
      const s = a.data.Students.find(x => x.Name === 'سارة إكسل');
      const m = a.data.Students.find(x => String(x.Code) === '1');
      return { phone: t && t.Phone, home: c && c.Homeroom_Teacher_ID === t.ID, s: s && [s.Gender, s.Birth_Date, s.Guardian_Phone, s.Class_ID === c.ID], moved: m && [m.Name, m.Class_ID === c.ID], show: a.xls.show };
    });
    assert(JSON.stringify(r) === JSON.stringify({ phone: '01098765432', home: true, s: ['أنثى', '2016-05-07', '01155556666', true], moved: ['طالب منقول', true], show: false }), JSON.stringify(r));
  });

  await step('حساب معلم يرى جدوله', async () => {
    await tab('الإدارة');
    await page.click('button:has-text("المستخدمين")');
    const f = page.locator('div.card:has(p:has-text("إضافة مستخدم"))');
    await f.locator('input').nth(0).fill('teacher1');
    await f.locator('input').nth(1).fill('1234');
    await f.locator('select').nth(0).selectOption('teacher');
    await f.locator('select').nth(1).selectOption({ index: 1 });
    await f.locator('button:has-text("إضافة")').click();
    await idle();
    await page.click('header button:has(.fa-power-off)');
    await page.fill('input[placeholder="اسم المستخدم"]', 'teacher1');
    await page.fill('input[placeholder="كلمة المرور"]', '1234');
    await page.click('button:has-text("دخول")');
    await idle();
    const tabs = await page.locator('nav button').allInnerTexts();
    assert(!tabs.join().includes('المالية'), 'teacher should not see finance: ' + tabs);
    await shot('11-teacher-home');
    await tab('الجدول');
    await shot('12-teacher-timetable');
  });

  console.log(errors.length ? 'JS errors:\n' + errors.join('\n') : 'no JS errors');
  await browser.close();
  server.close();
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.error('\nFAILED:', e.message); process.exit(1); });
