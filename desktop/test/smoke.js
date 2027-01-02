/**
 * اختبار نسخة الكمبيوتر (Electron) من البداية للنهاية.
 *
 * التشغيل من مجلد desktop:
 *   npm test                                  ← نسخة التطوير (electron .)
 *   node test/smoke.js --exe dist/win-unpacked/TheSchool.exe   ← البرنامج المبني (ويندوز)
 * على لينكس يحتاج شاشة وهمية: xvfb-run -a npm test
 * لو FIRESTORE_EMULATOR_HOST مضبوط (محاكي Firebase) يختبر أيضاً: الدخول، البيانات التجريبية، توليد الجدول، الطباعة وExcel، والنماذج (PDF وWord والطباعة بالخطوط المضمّنة).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { _electron } = require('playwright-core');

const DESKTOP = path.join(__dirname, '..');
const exeArg = process.argv.indexOf('--exe');
const EXE = exeArg > 0 ? path.resolve(process.argv[exeArg + 1]) : '';
const OUT = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'school-desktop-smoke');
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-school';
const LINUX_ROOT = process.platform === 'linux' && process.getuid && process.getuid() === 0;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const assert = (c, m) => { if (!c) throw new Error(m); };
async function step(name, fn) {
  process.stdout.write('• ' + name + ' ... ');
  try { await fn(); console.log('ok'); } catch (e) { failures++; console.log('FAIL\n  ' + (e && e.stack || e).toString().split('\n').slice(0, 6).join('\n  ')); }
}

function launch(userData, env) {
  const args = [];
  if (LINUX_ROOT) args.push('--no-sandbox');
  if (!EXE) args.push(DESKTOP);
  return _electron.launch({
    executablePath: EXE || require('electron'),
    args,
    env: Object.assign({}, process.env, { SCHOOL_USER_DATA: userData, SCHOOL_UPDATE: 'off' }, env || {}),
    timeout: 60000
  });
}
async function ready(app) {
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.Alpine && document.body._x_dataStack && document.body._x_dataStack[0], null, { timeout: 30000 });
  return page;
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
/** نافذة التقرير تستدعي window.print() عند فتحها؛ في الاختبار نسجّل الطلب بدل فتح نافذة الطابعة */
const stubPrint = page => page.evaluate(() => {
  if (window.__stubbed) return;
  window.__stubbed = true;
  const o = window.open;
  window.open = function () { const w = o.apply(window, arguments); if (w) w.print = () => { w.__printed = (w.__printed || 0) + 1; }; return w; };
});

/** خادم يحاكي الموقع (للتحديث التلقائي): ETag + 304 */
function siteServer(dir) {
  const log = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const f = path.join(dir, rel);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { log.push([rel, 404]); res.writeHead(404); return res.end(); }
    const body = fs.readFileSync(f), tag = '"' + crypto.createHash('sha1').update(body).digest('hex') + '"';
    if (req.headers['if-none-match'] === tag) { log.push([rel, 304]); res.writeHead(304, { ETag: tag }); return res.end(); }
    log.push([rel, 200]);
    res.writeHead(200, { ETag: tag, 'Content-Type': 'application/octet-stream' });
    res.end(body);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, log, url: 'http://127.0.0.1:' + srv.address().port + '/' })));
}

(async () => {
  console.log('Desktop smoke test — ' + (EXE ? EXE : 'electron ' + require('electron/package.json').version + ' (dev)'));
  const ud = path.join(OUT, 'user-a');

  /* ---------- 1) التشغيل والمكتبات المحلية ---------- */
  let app = await launch(ud);
  const external = [];
  let page = await ready(app);
  page.on('request', r => { const u = r.url(); if (!/^(app|data|blob|about):/.test(u) && !/127\.0\.0\.1|localhost/.test(u)) external.push(u); });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));

  await step('يفتح على app://school بعنوان البرنامج وشاشة الدخول', async () => {
    assert(page.url() === 'app://school/index.html', page.url());
    assert(await page.title() === 'إدارة المدرسة', await page.title());
    await page.waitForSelector('input[placeholder="اسم المستخدم"]', { state: 'visible' });
  });

  await step('الخطوط والأيقونات والمكتبات من داخل البرنامج (بدون إنترنت)', async () => {
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    const f = await S(page, async () => {
      const ok = async u => { try { const r = await fetch(u); return r.ok && (await r.arrayBuffer()).byteLength > 0; } catch (e) { return false; } };
      const css = await (await fetch('app://school/vendor/gfonts/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;700;900&display=swap')).text();
      const woff = /url\(([^)]+\.woff2)\)/.exec(css);
      return {
        readex: document.fonts.check('16px "Readex Pro"', 'مدرسة'),
        fa: [...document.fonts].some(x => /Font Awesome/.test(x.family) && x.status === 'loaded'),
        alpine: !!window.Alpine,
        libs: await Promise.all(['app://school/vendor/npm/exceljs@4.4.0/dist/exceljs.min.js', 'app://school/vendor/cdnjs/xlsx/0.18.5/xlsx.full.min.js', 'app://school/vendor/firebasejs/10.14.1/firebase-firestore-compat.js', 'app://school/vendor/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js', 'app://school/vendor/npm/qrcode-generator@1.4.4/qrcode.js', 'app://school/vendor/npm/jsqr@1.4.0/dist/jsQR.js'].map(ok)),
        amiri: /font-family: 'Amiri'/.test(css) && /font-family: 'Cairo'/.test(css),
        woff: woff ? await ok(new URL(woff[1], 'app://school/vendor/gfonts/css2').href) : false,
        rewritten: !document.documentElement.outerHTML.includes('cdn.jsdelivr.net')
      };
    });
    assert(f.readex && f.fa && f.alpine && f.libs.every(Boolean) && f.amiri && f.woff && f.rewritten, JSON.stringify(f));
    await page.screenshot({ path: path.join(OUT, '01-login.png') });
  });

  await step('التقرير يفتح في نافذة طباعة بخطوط الكنترول (Amiri/Cairo) وتُطلب الطباعة', async () => {
    await stubPrint(page);
    const [pop] = await Promise.all([
      page.waitForEvent('popup'),
      S(page, () => openPrint('اختبار الطباعة', CTL_FONTS + '<style>body{font-family:Amiri,serif;direction:rtl}h2{font-family:Cairo;font-weight:900}</style>', '<h2>شهادة تقدير</h2><p>بسم الله الرحمن الرحيم — 2026</p>'))
    ]);
    await pop.waitForLoadState();
    await pop.waitForFunction(() => window.__printed === 1 && document.fonts.status === 'loaded', null, { timeout: 15000 });
    const r = await pop.evaluate(() => ({ title: document.title, amiri: document.fonts.check('16px Amiri', 'بسم'), cairo: document.fonts.check('900 16px Cairo', 'شهادة'), text: document.body.innerText }));
    assert(r.title === 'اختبار الطباعة' && r.amiri && r.cairo && /شهادة تقدير/.test(r.text), JSON.stringify(r));
    await pop.screenshot({ path: path.join(OUT, '02-print-popup.png') });
    await pop.close();
  });

  await step('الروابط الخارجية (واتساب) تفتح في المتصفح، والصفحة لا تخرج من البرنامج', async () => {
    await app.evaluate(({ shell }) => { global.__opened = []; shell.openExternal = async u => { global.__opened.push(u); }; });
    const before = app.windows().length;
    await S(page, () => { window.open('https://wa.me/201000000000?text=' + encodeURIComponent('تجربة'), '_blank'); });
    await S(page, () => { const a = document.createElement('a'); a.href = 'https://example.com/'; document.body.appendChild(a); a.click(); a.remove(); });
    await page.waitForTimeout(800);
    const opened = await app.evaluate(() => global.__opened);
    assert(opened.length === 2 && /^https:\/\/wa\.me\/201000000000/.test(opened[0]) && opened[1] === 'https://example.com/', JSON.stringify(opened));
    assert(app.windows().length === before && page.url() === 'app://school/index.html', 'navigated away: ' + page.url());
    // التنقل الملغي يترك Playwright منتظراً؛ نعيد تحميل الصفحة قبل باقي الخطوات
    await page.reload();
    await page.waitForFunction(() => window.Alpine && document.body._x_dataStack && document.body._x_dataStack[0]);
  });

  await step('تنزيل الملفات (Excel/PDF) يُحفظ على الجهاز', async () => {
    const dl = path.join(OUT, 'download-test.txt');
    await app.evaluate(({ session }, f) => { session.defaultSession.once('will-download', (_e, item) => item.setSavePath(f)); }, dl);
    await S(page, () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['مرحبا'], { type: 'text/plain' })); a.download = 'test.txt'; document.body.appendChild(a); a.click(); a.remove(); });
    for (let i = 0; i < 50 && !(fs.existsSync(dl) && fs.statSync(dl).size); i++) await page.waitForTimeout(100);
    assert(fs.existsSync(dl) && fs.readFileSync(dl, 'utf8') === 'مرحبا', 'download missing');
  });

  /* ---------- 2) البيانات على محاكي Firebase ---------- */
  if (FS_HOST && AUTH_HOST) {
    const del = url => new Promise((res, rej) => { const r = http.request(url, { method: 'DELETE' }, x => { x.resume(); x.on('end', res); }); r.on('error', rej); r.end(); });
    await del(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
    await del(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`);
    const CONFIG = { apiKey: 'demo-key', authDomain: PROJECT + '.firebaseapp.com', projectId: PROJECT, appId: 'demo', emulator: { firestore: FS_HOST, auth: 'http://' + AUTH_HOST } };
    const A = fn => S(page, fn);

    await step('الاتصال بقاعدة البيانات + أول دخول ينشئ المدير', async () => {
      // إعدادات الاتصال مخفية (قاعدة البيانات مدمجة): تفتح بالرابط ?connect
      assert(!(await page.locator('button:has-text("إعدادات الاتصال")').isVisible()), 'connection button visible');
      await page.goto('app://school/index.html?connect');
      await page.waitForFunction(() => window.Alpine && document.body._x_dataStack && document.body._x_dataStack[0].apiModal);
      await page.fill('textarea[x-model="apiForm.fbText"]', JSON.stringify(CONFIG));
      await page.click('button:has-text("اختبار")');
      await page.waitForSelector('text=تم الاتصال بنجاح', { timeout: 20000 });
      await page.locator('.fixed:visible button', { hasText: /^حفظ$/ }).last().click();
      await page.fill('input[placeholder="اسم المستخدم"]', 'admin');
      await page.fill('input[placeholder="كلمة المرور"]', 'secret1');
      await page.click('button:has-text("دخول")');
      await page.waitForSelector('text=لا يوجد حساب مدير بعد', { timeout: 20000 });
      await page.locator('button', { hasText: /^نعم$/ }).click();
      await page.waitForSelector('header', { timeout: 20000 });
      await page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return a.user && a.user.role === 'admin' && !a.syncing && a.lastSync > 0; }, null, { timeout: 20000 });
    });

    await step('بيانات تجريبية + توليد الجدول (192 حصة) + حفظه', async () => {
      await page.waitForSelector('[data-wiz]', { state: 'visible' });
      await page.click('text=أو جرّب ببيانات تجريبية');
      await page.click('button:has-text("تأكيد")');
      await page.waitForFunction(() => document.body._x_dataStack[0].data.Students.length === 72, null, { timeout: 30000 });
      await A(() => document.body._x_dataStack[0].goTab('timetable'));
      await page.click('button:has-text("توليد تلقائي")');
      await page.click('button:has-text("ابدأ التوليد")');
      await page.waitForSelector('text=تم توزيع 192 من 192 حصة', { timeout: 60000 });
      await page.locator('.fixed:visible button:has(.fa-floppy-disk)').click();
      await page.waitForFunction(() => { const a = document.body._x_dataStack[0]; return !a.loading && !a.ttDirty && a.data.Timetable.length === 192; }, null, { timeout: 30000 });
      await page.screenshot({ path: path.join(OUT, '03-timetable.png') });
    });

    await step('طباعة الجدول في نافذة + تصدير Excel بنفس الشكل', async () => {
      await stubPrint(page);
      const [pop] = await Promise.all([page.waitForEvent('popup'), A(() => document.body._x_dataStack[0].printTT())]);
      await pop.waitForLoadState();
      await pop.waitForFunction(() => window.__printed === 1, null, { timeout: 15000 });
      const t = await pop.evaluate(() => ({ rows: document.querySelectorAll('table tr').length, text: document.body.innerText.slice(0, 200) }));
      assert(t.rows > 5, JSON.stringify(t));
      await pop.screenshot({ path: path.join(OUT, '04-tt-print.png') });
      await pop.close();
      const x = path.join(OUT, 'tt.xlsx');
      await app.evaluate(({ session }, f) => { session.defaultSession.once('will-download', (_e, item) => item.setSavePath(f)); }, x);
      await A(() => { window.SCHOOL_XLSX_PREVIEW = false; const a = document.body._x_dataStack[0]; a.toXlsx(() => a.printTT()); });
      for (let i = 0; i < 100 && !(fs.existsSync(x) && fs.statSync(x).size > 1000); i++) await page.waitForTimeout(150);
      assert(fs.existsSync(x) && fs.readFileSync(x).slice(0, 2).toString() === 'PK', 'xlsx missing');
    });

    await step('النماذج: الخط مضمّن في البرنامج + PDF وWord يُحفظان + نافذة الطباعة', async () => {
      const css = await A(() => formFontCss_('amiri'));
      assert(/@font-face/.test(css) && /url\(data:/.test(css) && !/https?:\/\//.test(css), css.slice(0, 160));
      await A(() => { const a = document.body._x_dataStack[0]; a.goTab('forms'); a.fmOpen('enroll', { targets: [a.activeStudents[0].ID] }); });
      await page.waitForFunction(() => { const a = document.body._x_dataStack[0], b = document.getElementById('fdBody'); return a.fdoc.show && b && b.innerText.includes(a.activeStudents[0].Name); }, null, { timeout: 15000 });
      await A(() => { document.body._x_dataStack[0].fdoc.opts.num = 0; });
      for (const [kind, file, magic, min] of [['pdf', 'form.pdf', '%PDF-', 20000], ['word', 'form.docx', 'PK', 3000]]) {
        const f = path.join(OUT, file);
        await app.evaluate(({ session }, f) => { session.defaultSession.once('will-download', (_e, item) => item.setSavePath(f)); }, f);
        await S(page, k => document.body._x_dataStack[0].fdExport(k), kind);
        for (let i = 0; i < 200 && !(fs.existsSync(f) && fs.statSync(f).size > min); i++) await page.waitForTimeout(150);
        assert(fs.existsSync(f) && fs.readFileSync(f).slice(0, magic.length).toString() === magic && fs.statSync(f).size > min, kind + ' missing');
      }
      const [pop] = await Promise.all([page.waitForEvent('popup'), A(() => document.body._x_dataStack[0].fdExport('print'))]);
      await pop.waitForLoadState();
      await pop.waitForFunction(() => window.__printed === 1, null, { timeout: 15000 });
      const t = await pop.evaluate(() => ({ amiri: document.fonts.check('16px Amiri', 'إفادة'), sheets: document.querySelectorAll('.fp-sheet').length }));
      assert(t.amiri && t.sheets === 1, JSON.stringify(t));
      await pop.screenshot({ path: path.join(OUT, '05-form-print.png') });
      await pop.close();
      await A(() => document.body._x_dataStack[0].fdClose(true));
    });
  }

  await step('لا طلبات لمواقع خارجية ولا أخطاء في الصفحة', async () => {
    const bad = external.filter(u => !/googleapis\.com|firebaseio|gstatic\.com\/firebasejs/.test(u) || /cdn\.jsdelivr|cdnjs|fonts\.googleapis|www\.gstatic/.test(u));
    assert(!bad.length, bad.slice(0, 5).join('\n'));
    assert(!pageErrors.length, pageErrors.slice(0, 5).join('\n'));
  });

  await step('حجم النافذة ومكانها يُحفظان', async () => {
    // أول تشغيل يفتح مكبّراً؛ نرجّعها لحجم عادي ثم نغيّر الحجم والمكان
    if (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())) {
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize());
      await page.waitForTimeout(700);
    }
    // مقاس يناسب أصغر شاشة (أجهزة GitHub الويندوز شاشتها 1024×768)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 40, y: 30, width: 900, height: 620 }));
    await page.waitForTimeout(1200);
    await app.close();
    app = await launch(ud);
    page = await ready(app);
    const b = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return Object.assign(w.getBounds(), { max: w.isMaximized() }); });
    assert(!b.max && Math.abs(b.width - 900) <= 16 && Math.abs(b.height - 620) <= 40, JSON.stringify(b));
  });

  await step('نسخة واحدة فقط: التشغيل الثاني يقفل نفسه ويُظهر الأول', async () => {
    const env = Object.assign({}, process.env, { SCHOOL_USER_DATA: ud, SCHOOL_UPDATE: 'off' });
    const args = (LINUX_ROOT ? ['--no-sandbox'] : []).concat(EXE ? [] : [DESKTOP]);
    const code = await new Promise(res => { const p = spawn(EXE || require('electron'), args, { env, stdio: 'ignore' }); const t = setTimeout(() => { p.kill(); res('timeout'); }, 20000); p.on('exit', c => { clearTimeout(t); res(c); }); });
    assert(code === 0, 'second instance exit: ' + code);
    assert(app.windows().length >= 1, 'first instance closed');
  });
  await app.close();

  /* ---------- 3) التحديث التلقائي من الموقع ---------- */
  const site = path.join(OUT, 'site');
  // نسخة "منشورة" أحدث على موقع وهمي: نفس ملفات التطبيق المجهزة (app/content) + علامة في index.html
  fs.cpSync(path.join(DESKTOP, 'app', 'content'), site, { recursive: true });
  const idx = path.join(site, 'index.html');
  fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('<head>', '<head><meta name="desktop-test" content="updated">'));
  const server = await siteServer(site);
  const ud2 = path.join(OUT, 'user-b');
  const live = path.join(ud2, 'app-live', 'current', 'meta.json');

  await step('يحدّث ملفات التطبيق من الموقع ويعمل بالنسخة الجديدة', async () => {
    app = await launch(ud2, { SCHOOL_UPDATE: 'on', SCHOOL_UPDATE_URL: server.url, SCHOOL_UPDATE_DELAY: '300' });
    page = await ready(app);
    for (let i = 0; i < 100 && !fs.existsSync(live); i++) await page.waitForTimeout(150);
    assert(fs.existsSync(live), 'no live update');
    await page.reload();
    await page.waitForFunction(() => window.Alpine && document.body._x_dataStack);
    const m = await S(page, () => (document.querySelector('meta[name="desktop-test"]') || {}).content);
    assert(m === 'updated', 'marker: ' + m);
    // روابط CDN في النسخة المحدّثة تُستبدل أيضاً بالمحلية
    assert(await S(page, () => getComputedStyle(document.querySelector('.fa-solid')).fontFamily.includes('Font Awesome') && !document.documentElement.outerHTML.includes('cdn.jsdelivr.net')), 'live not rewritten');
    await app.close();
  });

  await step('التشغيل التالي: لا يعيد تنزيل ما لم يتغير (304)', async () => {
    server.log.length = 0;
    app = await launch(ud2, { SCHOOL_UPDATE: 'on', SCHOOL_UPDATE_URL: server.url, SCHOOL_UPDATE_DELAY: '200' });
    page = await ready(app);
    for (let i = 0; i < 100 && server.log.filter(x => x[0] === 'sw.js').length < 1; i++) await page.waitForTimeout(100);
    await page.waitForTimeout(1500);
    const full = server.log.filter(([f, s]) => s === 200 && f !== 'sw.js');
    assert(server.log.some(x => x[1] === 304) && !full.length, JSON.stringify(server.log));
    assert(await S(page, () => (document.querySelector('meta[name="desktop-test"]') || {}).content) === 'updated', 'lost update');
    await app.close();
  });

  await step('تثبيت إصدار أحدث من البرنامج يتجاهل النسخة المحدّثة القديمة', async () => {
    const meta = JSON.parse(fs.readFileSync(live, 'utf8'));
    meta.shell = '0.0.1';
    fs.writeFileSync(live, JSON.stringify(meta));
    app = await launch(ud2);
    page = await ready(app);
    assert(!(await S(page, () => document.querySelector('meta[name="desktop-test"]'))), 'stale live still used');
    assert(!fs.existsSync(live), 'stale live not removed');
    await app.close();
  });
  server.srv.close();

  console.log(failures ? `\n✗ ${failures} failed — screenshots: ${OUT}` : `\n✔ all desktop tests passed — screenshots: ${OUT}`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
