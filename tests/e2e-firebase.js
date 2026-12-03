/**
 * اختبار شامل للواجهة على Firebase (محاكي Firestore + Auth بقواعد الأمان الحقيقية).
 * التشغيل: npm run test:e2e:firebase
 * اختياري: LIBS_DIR (مكتبات بدل الـ CDN) و SHOTS_DIR (لقطات الشاشة) كما في tests/e2e.js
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

  await step('اختيار Firebase من إعدادات الاتصال', async () => {
    await page.click('button:has-text("إعدادات الاتصال")');
    await page.locator('.seg:visible button', { hasText: 'Firebase' }).click();
    await page.fill('textarea[x-model="apiForm.fbText"]', JSON.stringify(CONFIG));
    await page.click('button:has-text("اختبار")');
    await page.waitForSelector('text=تم الاتصال بنجاح', { timeout: 20000 });
    await shot('f01-connection');
    await page.locator('button', { hasText: /^حفظ$/ }).last().click();
    const s = await app(() => ({ b: localStorage.getItem('school_backend'), c: document.body._x_dataStack[0].connected }));
    assert(s.b === 'firebase' && s.c, JSON.stringify(s));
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

  await step('تسجيل الحضور (حفظ فوري ثم إرسال)', async () => {
    await tab('الحضور');
    const cards = page.locator('div.card:has(button:has-text("غائب"))');
    await cards.nth(0).locator('button:has-text("غائب")').click();
    await cards.nth(1).locator('button:has-text("متأخر")').click();
    await page.click('button:has-text("حفظ الحضور")');
    await sent();
    const r = await app(() => document.body._x_dataStack[0].data.Attendance.map(x => [x.Absent, x.Late, x._pending ? 1 : 0]));
    assert(JSON.stringify(r) === '[[1,1,0]]', JSON.stringify(r));
    await shot('f03-attendance');
  });

  await step('إعادة الفتح: من الذاكرة المحلية ثم مزامنة بلا تغييرات', async () => {
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => document.body._x_dataStack && document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 3000 });
    await synced();
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { att: a.data.Attendance.length, tt: a.data.Timetable.length, user: a.user.username }; });
    assert(s.att === 1 && s.tt === 192 && s.user === 'admin', JSON.stringify(s));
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

  await step('تحصيل مصروفات', async () => {
    await tab('المالية');
    await page.locator('table button:has-text("تحصيل")').first().click();
    await page.locator('.fixed:visible input[type=number]').fill('1500');
    await page.click('button:has-text("تسجيل الدفعة")');
    await sent();
    await page.locator('.fixed:visible button', { hasText: /^\s*لا\s*$/ }).click();
    const paid = await app(() => document.body._x_dataStack[0].finStats.collected);
    assert(paid === 1500, 'paid ' + paid);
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
    const s = await app(() => { const a = document.body._x_dataStack[0]; return { role: a.user.role, tabs: a.tabs.map(t => t.id), pay: a.data.FeePayments.length, tt: a.data.Timetable.length, att: a.data.Attendance.length }; });
    assert(s.role === 'teacher' && !s.tabs.includes('finance') && s.pay === 0 && s.tt === 192 && s.att === 1, JSON.stringify(s));
    await shot('f06-teacher');
  });

  if (errors.length) { console.log('JS errors:\n' + errors.join('\n')); process.exitCode = 1; }
  else console.log('no JS errors');
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
