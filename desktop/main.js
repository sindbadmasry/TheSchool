/**
 * إدارة المدرسة — نسخة الكمبيوتر (ويندوز).
 *
 * البرنامج هو نفس تطبيق الويب (نفس الملفات ونفس قاعدة البيانات على Firebase)، لكن:
 *  - الملفات والمكتبات والخطوط كلها داخل البرنامج (app://school)، فيفتح ويعمل بدون الاعتماد على CDN.
 *  - يحدّث ملفات التطبيق تلقائياً من الموقع (abosaedschool.web.app) بدون إعادة تثبيت.
 *  - التقارير تفتح في نافذة مستقلة للطباعة، والروابط الخارجية (واتساب...) تفتح في المتصفح.
 *  - قوائم عربية (Alt) وقائمة زر أيمن (نسخ/لصق)، ويتذكر حجم النافذة ومكانها والتكبير.
 * يعمل على Electron 22 (ويندوز 7/8) والإصدارات الأحدث (ويندوز 10/11).
 */
'use strict';
const { app, BrowserWindow, protocol, session, shell, Menu, nativeTheme, Notification, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { ORIGIN } = require('./lib/cdn');
const { Content } = require('./lib/content');
const { Updater } = require('./lib/updater');
const http = require('./lib/http');
const WindowState = require('./lib/window-state');
const { appMenu, attachContextMenu } = require('./lib/menu');

const APP_ID = 'com.theschool.desktop';
const TITLE = 'إدارة المدرسة';
const UPDATE_BASE = (process.env.SCHOOL_UPDATE_URL || 'https://abosaedschool.web.app/').replace(/\/?$/, '/');
const BUNDLED = path.join(__dirname, 'app');

// مجلد بيانات مستقل (للاختبارات أو تشغيل أكثر من نسخة)
if (process.env.SCHOOL_USER_DATA) app.setPath('userData', process.env.SCHOOL_USER_DATA);
app.setAppUserModelId(APP_ID);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

/* ---------------- سجل بسيط لاستكشاف الأخطاء ---------------- */
let logFile = '';
function log(msg) {
  try {
    if (!logFile) { logFile = path.join(app.getPath('userData'), 'logs', 'desktop.log'); fs.mkdirSync(path.dirname(logFile), { recursive: true }); }
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 256 * 1024) fs.renameSync(logFile, logFile + '.1');
    fs.appendFileSync(logFile, new Date().toISOString() + ' ' + msg + '\n');
  } catch (e) { /* */ }
  if (process.env.SCHOOL_DESKTOP_DEBUG) console.log('[desktop] ' + msg);
}

/* ---------------- نسخة واحدة فقط ---------------- */
let mainWin = null;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  });
  app.whenReady().then(start);
}
app.on('window-all-closed', () => app.quit());

let content, updater;

function start() {
  const user = app.getPath('userData');
  updater = new Updater({ root: path.join(user, 'app-live'), bundledDir: BUNDLED, shellVersion: app.getVersion(), base: UPDATE_BASE, get: http.get, log });
  const info = updater.init();
  log(`start v${app.getVersion()} electron ${process.versions.electron} content ${info.source} ${info.contentVersion}`);
  content = new Content({ bundledDir: BUNDLED, liveDir: () => updater.liveDir(), vendorCache: path.join(user, 'vendor-cache'), updateBase: UPDATE_BASE, fetch: url => http.get(url), log });

  registerProtocol();
  setupSession(session.defaultSession);
  Menu.setApplicationMenu(appMenu({ checkUpdates: () => runUpdate(true), resetContent, about, openData: () => shell.openPath(user) }));
  createMainWindow();

  if (process.env.SCHOOL_UPDATE !== 'off') {
    setTimeout(() => runUpdate(false), Number(process.env.SCHOOL_UPDATE_DELAY || 5000));
    setInterval(() => runUpdate(false), 6 * 3600 * 1000);
  }
}

/* ---------------- app://school ---------------- */
function registerProtocol() {
  const headers = r => ({ 'Content-Type': r.mime + (/^text\/|javascript|json/.test(r.mime) ? '; charset=utf-8' : ''), 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
  if (typeof protocol.handle === 'function') {
    protocol.handle('app', async req => {
      try {
        const r = await content.get(req.url);
        return new Response(r.body, { status: r.status, headers: headers(r) });
      } catch (e) {
        log('protocol ' + req.url + ': ' + e.message);
        return new Response('Error', { status: 500 });
      }
    });
  } else {
    // Electron 22 (ويندوز 7)
    protocol.registerBufferProtocol('app', (req, cb) => {
      content.get(req.url).then(
        r => cb({ statusCode: r.status, mimeType: r.mime, charset: 'utf-8', data: r.body, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' } }),
        e => { log('protocol ' + req.url + ': ' + e.message); cb({ statusCode: 500, data: Buffer.from('Error') }); }
      );
    });
  }
}

/* ---------------- الجلسة: التنزيلات والصلاحيات ---------------- */
const isApp = u => typeof u === 'string' && u.startsWith(ORIGIN + '/');
const ALLOWED = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen']);
function setupSession(ses) {
  // التدقيق الإملائي مقفول (لا يحمّل قواميس من الإنترنت ولا يضع خطوطاً تحت الكلمات العربية)
  if (typeof ses.setSpellCheckerEnabled === 'function') ses.setSpellCheckerEnabled(false);
  ses.setPermissionRequestHandler((wc, perm, cb, details) => cb(ALLOWED.has(perm) && isApp((details && details.requestingUrl) || wc.getURL())));
  ses.setPermissionCheckHandler((wc, perm, origin) => ALLOWED.has(perm) && (isApp(origin + '/') || isApp(origin)));
  // ملفات Excel/PDF: نافذة حفظ تبدأ في مجلد التنزيلات بالاسم المقترح
  ses.on('will-download', (_e, item) => {
    try { item.setSaveDialogOptions({ title: 'حفظ الملف', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) }); } catch (e) { /* */ }
    item.once('done', (_ev, state) => log('download ' + item.getFilename() + ' ' + state));
  });
}

/* ---------------- النوافذ ---------------- */
const BG = () => (nativeTheme.shouldUseDarkColors ? '#0a0f1c' : '#f3f5f9');
const ICON = process.platform === 'win32' ? undefined : path.join(BUNDLED, 'content', 'icon-512.png');
const WEB = { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };

function createMainWindow() {
  const stateFile = path.join(app.getPath('userData'), 'window-state.json');
  const st = WindowState.load(stateFile);
  mainWin = new BrowserWindow({
    x: st.x, y: st.y, width: st.width, height: st.height, minWidth: 360, minHeight: 520,
    show: false, title: TITLE, icon: ICON, backgroundColor: BG(), autoHideMenuBar: true, webPreferences: WEB
  });
  if (st.maximized) mainWin.maximize();
  const tracker = WindowState.track(mainWin, stateFile);
  let shown = false;
  const show = () => { if (!shown && !mainWin.isDestroyed()) { shown = true; mainWin.show(); } };
  mainWin.once('ready-to-show', show);
  setTimeout(show, 4000);
  mainWin.webContents.on('did-finish-load', () => { if (st.zoom) mainWin.webContents.setZoomLevel(st.zoom); st.zoom = 0; });
  // Ctrl + عجلة الماوس للتكبير والتصغير
  mainWin.webContents.on('zoom-changed', (_e, dir) => {
    const wc = mainWin.webContents;
    wc.setZoomLevel(Math.max(-3, Math.min(4, wc.getZoomLevel() + (dir === 'in' ? 0.5 : -0.5))));
    tracker.save();
  });
  mainWin.webContents.on('render-process-gone', (_e, d) => {
    log('renderer gone: ' + (d && d.reason));
    if (d && d.reason !== 'clean-exit') setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.reload(); }, 800);
  });
  mainWin.on('closed', () => { mainWin = null; });
  mainWin.loadURL(ORIGIN + '/index.html');
}

/** كل نافذة/صفحة جديدة: قائمة الزر الأيمن، وفتح التقارير في نافذة، والروابط الخارجية في المتصفح */
app.on('web-contents-created', (_e, wc) => {
  attachContextMenu(wc);
  wc.on('will-attach-webview', e => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank' || isApp(url) || url.startsWith('blob:' + ORIGIN)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { width: 1000, height: 820, minWidth: 360, minHeight: 400, title: TITLE, icon: ICON, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: WEB }
      };
    }
    openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (isApp(url)) return;
    e.preventDefault();
    openExternal(url);
  });
});

function openExternal(url) {
  if (/^(https?|mailto|tel|whatsapp):/i.test(url)) shell.openExternal(url).catch(err => log('openExternal: ' + err.message));
}

/* ---------------- التحديث ---------------- */
async function runUpdate(manual) {
  try {
    const r = await updater.check();
    log(`update: ${r.updated ? 'new ' + r.cacheName : 'up to date'} (${r.downloaded} downloaded)`);
    if (!r.updated) {
      if (manual) await dialog.showMessageBox(mainWin, { type: 'info', title: TITLE, message: 'البرنامج محدّث', detail: 'لا توجد نسخة أحدث على الموقع.', buttons: ['تمام'] });
      return r;
    }
    content.reset();
    if (manual) {
      const { response } = await dialog.showMessageBox(mainWin, { type: 'info', title: TITLE, message: 'تم تنزيل نسخة أحدث', detail: 'إعادة التحميل الآن لتطبيقها؟ (احفظ أي شيء مفتوح أولاً)', buttons: ['إعادة التحميل الآن', 'لاحقاً'], defaultId: 0, cancelId: 1 });
      if (response === 0 && mainWin) mainWin.webContents.reload();
    } else if (Notification.isSupported()) {
      new Notification({ title: TITLE, body: 'تم تنزيل تحديث للبرنامج — يعمل عند فتحه المرة القادمة (أو Ctrl+R الآن).', icon: ICON }).show();
    }
    return r;
  } catch (e) {
    if (manual) await dialog.showMessageBox(mainWin, { type: 'warning', title: TITLE, message: 'تعذر البحث عن تحديث', detail: 'تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.\n' + e.message, buttons: ['تمام'] });
    return null;
  }
}

async function resetContent() {
  const { response } = await dialog.showMessageBox(mainWin, { type: 'question', title: TITLE, message: 'الرجوع للنسخة المدمجة في البرنامج؟', detail: 'تُستخدم لو حصلت مشكلة بعد تحديث. بياناتك لا تتأثر، وسيبحث البرنامج عن تحديث مرة أخرى لاحقاً.', buttons: ['رجوع', 'إلغاء'], defaultId: 1, cancelId: 1 });
  if (response !== 0) return;
  updater.resetToBundled();
  content.reset();
  if (mainWin) mainWin.webContents.reload();
}

function about() {
  const i = updater.info();
  const src = i.source === 'live' ? 'محدّثة من الموقع' + (i.fetchedAt ? ' (' + i.fetchedAt.slice(0, 16).replace('T', ' ') + ')' : '') : 'المدمجة في البرنامج';
  dialog.showMessageBox(mainWin, {
    type: 'info', title: TITLE, message: TITLE + ' — نسخة الكمبيوتر',
    detail: [
      'إصدار البرنامج: ' + app.getVersion(),
      'نسخة التطبيق: ' + (i.contentVersion || '-') + ' — ' + src,
      'آخر بحث عن تحديث: ' + (i.lastCheck ? i.lastCheck.slice(0, 16).replace('T', ' ') : 'لم يتم بعد') + (i.lastError ? ' (تعذر)' : ''),
      'Electron ' + process.versions.electron + ' / Chromium ' + process.versions.chrome,
      'مجلد البيانات: ' + app.getPath('userData')
    ].join('\n'),
    buttons: ['تمام']
  });
}
