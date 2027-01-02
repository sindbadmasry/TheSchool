/* نظام إدارة المدرسة - منطق الواجهة (Alpine.js) */
const FB_CONFIG_KEY = 'school_fb_config';
const FB_VERSION = '10.14.1';
const FB_SCRIPTS = ['app', 'auth', 'firestore'].map(m => 'https://www.gstatic.com/firebasejs/' + FB_VERSION + '/firebase-' + m + '-compat.js');
const SESSION_KEY = 'school_session';
const ALL_DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const JS_DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ATT_STATUSES = [
  { code: '', name: 'حاضر', on: 'bg-emerald-600 text-white', off: 'bg-emerald-50 text-emerald-700' },
  { code: 'غ', name: 'غائب', on: 'bg-rose-600 text-white', off: 'bg-rose-50 text-rose-700' },
  { code: 'ت', name: 'متأخر', on: 'bg-amber-600 text-white', off: 'bg-amber-50 text-amber-700' },
  { code: 'ع', name: 'بعذر', on: 'bg-sky-600 text-white', off: 'bg-sky-50 text-sky-700' },
  { code: 'ه', name: 'هروب', on: 'bg-fuchsia-600 text-white', off: 'bg-fuchsia-50 text-fuchsia-700', studentsOnly: true },
  { code: 'إ', name: 'خروج بإذن', on: 'bg-teal-600 text-white', off: 'bg-teal-50 text-teal-700' }
];
const ATT_NAMES = { '': 'حاضر', 'غ': 'غائب', 'ت': 'متأخر', 'ع': 'بعذر', 'ه': 'هروب', 'إ': 'خروج بإذن' };
const ATT_CHIP = { 'غ': 'bg-rose-100 text-rose-700', 'ت': 'bg-amber-100 text-amber-700', 'ع': 'bg-sky-100 text-sky-700', 'ه': 'bg-fuchsia-100 text-fuchsia-700', 'إ': 'bg-teal-100 text-teal-700' };
const SYNC_MODE_KEY = 'school_sync_mode';
const SUBJECT_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b'];
const ROLE_NAMES = { admin: 'مدير', staff: 'موظف', teacher: 'معلم' };
/** إعدادات لها نسخة في الوضع المخصص (KEY_X) */
/** ذاكرة خطة الحصص اليومية (خارج Alpine حتى لا تُطلق إعادة رسم) */
const DP_CACHE_ = { key: null, cls: null, v: null };
const MODE_KEYS = { Periods_Per_Day: 1, Class_Periods: 1, Default_Quota: 1, Day_Rules: 1, Day_Auto: 1, Priority_Balance: 1 };
const PLAN_MODE_KEY = 'school_plan_mode';
/** عمليات تعمل على الوضع المعروض (المخصص أو الافتراضي) */
const MODE_ACTIONS = { savePlanGrid: 1, saveAssignment: 1, deleteAssignment: 1, enforceQuota: 1, applyPlanFix: 1, saveTimetable: 1, saveTeacher: 1, importTeachers: 1 };
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
/** أوراق ملف Excel للاستيراد: [الحقل، عنوان العمود، إلزامي، نص؟] */
/* تصميم الشهادة الفردية المزخرفة (A4 طولي) */
const CERT_CSS = `<style>
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cert{height:271mm;box-sizing:border-box;padding:3mm;border:3px solid #1e3a8a;border-radius:6px;font-family:Tahoma,Arial,sans-serif}
.frame{position:relative;height:100%;box-sizing:border-box;border:1.5px solid #b8860b;border-radius:4px;padding:9mm 10mm;display:flex;flex-direction:column;
  background:radial-gradient(circle at 50% 42%,rgba(30,58,138,.05),transparent 60%),repeating-linear-gradient(45deg,rgba(184,134,11,.035) 0 2px,transparent 2px 14px)}
.corner{position:absolute;width:16mm;height:16mm;border:3px solid #b8860b}
.tl{top:3mm;left:3mm;border-right:0;border-bottom:0}.tr{top:3mm;right:3mm;border-left:0;border-bottom:0}
.bl{bottom:3mm;left:3mm;border-right:0;border-top:0}.br{bottom:3mm;right:3mm;border-left:0;border-top:0}
.head{display:flex;align-items:center;justify-content:center;gap:10px;text-align:center;border-bottom:2px solid #1e3a8a;padding-bottom:6px}
.logo{width:46px;height:46px;border-radius:50%;background:#1e3a8a;color:#fff;font-size:26px;display:flex;align-items:center;justify-content:center}
.gov{font-size:12px;font-weight:bold;color:#333}.school{font-size:22px;font-weight:900;color:#1e3a8a}.signs em{display:block;font-style:normal;color:#111;margin-top:3px}.meta{font-size:11px;color:#555}
.title{margin:12px auto 0;font-size:28px;font-weight:900;color:#b8860b;letter-spacing:1px;text-align:center}
.term{text-align:center;font-size:13px;color:#1e3a8a;font-weight:bold}
.lead{text-align:center;font-size:13px;color:#444;margin-top:10px}
.name{text-align:center;font-size:30px;font-weight:900;color:#111;margin:4px auto 0;padding:0 24px 4px;border-bottom:2px dotted #b8860b;width:fit-content}
.chips{display:flex;justify-content:center;gap:8px;margin-top:10px;flex-wrap:wrap}
.chips span{background:#eef2ff;border:1px solid #c7d2fe;border-radius:20px;padding:3px 12px;font-size:12px}
table.grades{width:100%;border-collapse:separate;border-spacing:0;margin-top:12px;font-size:12px;border:1px solid #1e3a8a;border-radius:6px;overflow:hidden}
.grades th{background:#1e3a8a;color:#fff;padding:6px;border:0}.grades td{padding:5px;border:0;border-top:1px solid #dbe2f3;text-align:center}
.grades tr.alt td{background:#f5f7ff}.grades td.sub{text-align:right;font-weight:bold}.grades .sc{font-weight:bold;color:#065f46}.grades .bad{color:#b91c1c;font-weight:bold}
.bar{display:inline-block;width:42px;height:6px;background:#e5e7eb;border-radius:3px;margin-left:5px;vertical-align:middle;overflow:hidden}.bar i{display:block;height:100%;background:#b8860b}
.sum{display:flex;gap:8px;margin-top:12px}.sum div{flex:1;text-align:center;border:1.5px solid #1e3a8a;border-radius:8px;padding:6px}
.sum small{display:block;color:#555;font-size:11px}.sum b{font-size:18px;color:#1e3a8a}.sum .g{background:#1e3a8a}.sum .g small,.sum .g b{color:#fff}
.att{text-align:center;font-size:12px;color:#333;margin-top:10px}
.praise{text-align:center;margin-top:10px;font-size:14px;font-weight:bold;color:#b8860b;font-style:italic}
.signs{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:12px;font-weight:bold;color:#1e3a8a}
.signs>div{text-align:center;width:23%}.signs span{display:block;border-bottom:1px dotted #555;height:26px}
.stamp{width:22mm!important;height:22mm;border:2px dashed #b8860b;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#b8860b;font-size:11px}
</style>`;

const XLS_DEFS = [
  { key: 'subjects', sheet: 'المواد', title: 'المواد', cols: [['Name', 'اسم المادة', 1], ['Notes', 'ملاحظات']] },
  { key: 'teachers', sheet: 'المعلمين', title: 'المعلمين', cols: [['Name', 'اسم المعلم', 1], ['Specialty', 'التخصص'], ['Phone', 'الهاتف', 0, 1], ['Max_Per_Day', 'أقصى حصص في اليوم'], ['Notes', 'ملاحظات']] },
  { key: 'classes', sheet: 'الفصول', title: 'الفصول', cols: [['Name', 'اسم الفصل', 1, 1, ['الفصل']], ['Grade', 'الصف / المرحلة', 0, 0, ['الصف']], ['Gender_Mode', 'نوع الفصل', 0, 0, ['مشترك/بنين/بنات']], ['Section', 'الشعبة'], ['Room', 'الغرفة', 0, 1], ['Homeroom', 'رائد الفصل (اسم المعلم)'], ['Notes', 'ملاحظات']] },
  { key: 'students', sheet: 'الطلاب', title: 'الطلاب', cols: [['Name', 'اسم الطالب', 1, 0, ['الاسم', 'اسم']], ['Code', 'كود الطالب', 0, 1, ['الكود', 'كود']], ['National_ID', 'الرقم القومي', 0, 1, ['رقم قومي', 'الرقم القومى', 'رقم قومى']], ['Grade', 'الصف', 0, 0, ['صف', 'الصف الدراسي', 'السنة الدراسية']], ['Class', 'الفصل', 0, 1, ['فصل', 'رقم الفصل']], ['Gender', 'النوع'], ['Birth_Date', 'تاريخ الميلاد', 0, 1], ['Guardian_Name', 'اسم ولي الأمر'], ['Guardian_Phone', 'هاتف ولي الأمر', 0, 1], ['Address', 'العنوان'], ['Discount', 'خصم الرسوم'], ['Status', 'الحالة'], ['Fee_Status', 'حالة المصروفات'], ['Fee_Note', 'سبب الإعفاء'], ['Notes', 'ملاحظات']] },
  { key: 'assignments', sheet: 'خطة الحصص', title: 'خطة الحصص', cols: [['Class', 'الفصل', 1, 1], ['Subject', 'المادة', 1], ['Teacher', 'المعلم', 1], ['Periods', 'عدد الحصص في الأسبوع', 1], ['Max_Per_Day', 'أقصى حصص للمادة في اليوم'], ['Notes', 'ملاحظات']] },
  { key: 'feePlans', sheet: 'بنود الرسوم', title: 'بنود الرسوم', cols: [['Name', 'اسم البند', 1], ['Grade', 'الصف / المرحلة'], ['Amount', 'المبلغ', 1], ['Notes', 'ملاحظات']] },
  { key: 'exams', sheet: 'الدرجات', title: 'الدرجات', cols: [['Exam', 'اسم الامتحان', 1], ['Class', 'الفصل', 1, 1], ['Subject', 'المادة', 1], ['Term', 'الترم', 0, 0, ['الفصل الدراسي', 'الفترة']], ['Date', 'تاريخ الامتحان', 0, 1], ['Max_Score', 'الدرجة النهائية'], ['Pass_Score', 'درجة النجاح'], ['Code', 'كود الطالب', 0, 1], ['Student', 'اسم الطالب'], ['Score', 'الدرجة']] },
  { key: 'attendance', sheet: 'الحضور', title: 'الحضور', cols: [['Date', 'التاريخ', 1, 1], ['Class', 'الفصل', 1, 1], ['Code', 'كود الطالب', 0, 1], ['Name', 'الاسم', 1], ['Status', 'الحالة', 1]] },
  { key: 'payments', sheet: 'المدفوعات', title: 'المدفوعات', cols: [['Date', 'التاريخ', 1, 1], ['Code', 'كود الطالب', 0, 1], ['Student', 'اسم الطالب'], ['Class', 'الفصل', 0, 1], ['Amount', 'المبلغ', 1], ['Receipt', 'رقم الإيصال', 0, 1], ['Notes', 'ملاحظات']] },
  { key: 'expenses', sheet: 'المصروفات', title: 'المصروفات', cols: [['Date', 'التاريخ', 1, 1], ['Description', 'البيان', 1], ['Category', 'التصنيف'], ['Amount', 'المبلغ', 1], ['Notes', 'ملاحظات']] }
];
/** أوراق Excel المسموحة لكل دور (نفس ما يستطيع حفظه يدوياً) — المدير كل شيء */
const XLS_ROLES = { staff: ['students', 'exams', 'attendance', 'payments', 'expenses'], teacher: ['exams', 'attendance'] };
const GENDERS = { 'ذكر': 'ذكر', 'ولد': 'ذكر', 'm': 'ذكر', 'male': 'ذكر', 'أنثى': 'أنثى', 'انثى': 'أنثى', 'أنثي': 'أنثى', 'بنت': 'أنثى', 'f': 'أنثى', 'female': 'أنثى' };
// نفس مفتاح المطابقة في engine.js (nameKey_)
const nameKey = v => String(v === undefined || v === null ? '' : v).trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s*[\/\\]\s*/g, '/').replace(/\s+/g, ' ').toLowerCase();
/** عنوان العمود للمطابقة: بدون * والأقواس والهمزات والتشكيل والمسافات الزائدة */
const headerKey = v => String(v || '').replace(/\*/g, '').split('(')[0].replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** أوراق ملف Excel المرفوع (خارج حالة Alpine لأنها قد تكون كبيرة) */
let XLS_BOOK = {};
let xlsxPromise = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = src;
    sc.onload = resolve;
    sc.onerror = () => reject(new Error('تعذر تحميل ' + src));
    document.head.appendChild(sc);
  });
}
/** يقرأ إعدادات Firebase سواء لُصقت كـ JSON أو ككود firebaseConfig من Firebase Console */
function parseFbConfig(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  let o = null;
  try { o = JSON.parse(t); } catch (e) {
    o = {};
    t.replace(/["']?(\w+)["']?\s*:\s*["']([^"']+)["']/g, (m, k, v) => { o[k] = v; return m; });
  }
  if (!o || !o.apiKey || !o.projectId) return null;
  const cfg = { apiKey: o.apiKey, authDomain: o.authDomain || o.projectId + '.firebaseapp.com', projectId: o.projectId, appId: o.appId || '' };
  if (o.emulator && o.emulator.firestore) cfg.emulator = o.emulator; // للاختبار على المحاكي فقط
  return cfg;
}
/** الإعدادات المدمجة من firebase-config.js (تُستخدم ما لم يلصق المستخدم إعدادات أخرى) */
function defaultFbConfig() {
  const c = typeof window !== 'undefined' && window.SCHOOL_FIREBASE_CONFIG;
  return c ? parseFbConfig(JSON.stringify(c)) : null;
}
const fbBackends = {};
/** تحميل مكتبات Firebase + منطق التطبيق (engine.js) عند الحاجة */
function loadFirebaseBackend(config) {
  const key = JSON.stringify(config);
  if (!fbBackends[key]) {
    fbBackends[key] = (async () => {
      if (!window.firebase) { await loadScript(FB_SCRIPTS[0]); await Promise.all(FB_SCRIPTS.slice(1).map(loadScript)); }
      if (!window.SchoolEngine) await loadScript('engine.js');
      if (!window.SchoolFirebase) await loadScript('firebase-backend.js');
      return window.SchoolFirebase.create({ firebase: window.firebase, config, engine: window.SchoolEngine, name: 'school-' + Object.keys(fbBackends).length });
    })().catch(e => { delete fbBackends[key]; throw e; });
  }
  return fbBackends[key];
}
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) {
    xlsxPromise = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = XLSX_URL;
      sc.onload = () => resolve(window.XLSX);
      sc.onerror = () => { xlsxPromise = null; reject(new Error('تعذر تحميل مكتبة Excel. تأكد من الاتصال بالإنترنت.')); };
      document.head.appendChild(sc);
    });
  }
  return xlsxPromise;
}
/**
 * الطباعة: على الكمبيوتر نافذة جديدة، وعلى الموبايل/التطبيق المثبت داخل نفس الصفحة
 * (نافذة about:blank المكتوبة بـ document.write تُطبع فارغة على أندرويد).
 * head: وسوم <style>/<link>، body: المحتوى. المحتوى في Shadow DOM حتى لا تؤثر أنماطه على التطبيق.
 */
const printMode = () => window.SCHOOL_PRINT_MODE || (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches) ? 'page' : 'popup');
/**
 * خط التقارير: Readex Pro المحلي. داخل نافذة الطباعة يُضمَّن الخط نفسه (data:) فلا تعتمد النافذة على الشبكة
 * ولا تنتظر تحميله؛ وإن لم يكن جاهزاً بعد فرابط كامل للملف.
 */
const PRINT_FONTS = [
  ['readex-pro-arabic.woff2', 'U+D,U+20,U+A0,U+60C,U+61B,U+61F,U+621-63A,U+640-656,U+660-671,U+6A1,U+6A4,U+6BA,U+2010,U+FD3E-FD3F'],
  ['readex-pro-latin.woff2', 'U+D,U+20-7E,U+A0-FF,U+2013-2014,U+2018-201E,U+2022,U+2026,U+2212']
];
const printFontData_ = {};
function preloadPrintFonts() {
  if (preloadPrintFonts.started || typeof fetch !== 'function') return;
  preloadPrintFonts.started = true;
  PRINT_FONTS.forEach(([f]) => fetch('fonts/' + f).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => {
    if (!b) return;
    const u = new Uint8Array(b);
    let bin = '';
    for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    printFontData_[f] = 'data:font/woff2;base64,' + btoa(bin);
  }).catch(() => { preloadPrintFonts.started = false; }));
}
const printFontCss = () => PRINT_FONTS.map(([f, range]) =>
  `@font-face{font-family:'Readex Pro';font-weight:160 700;src:url(${printFontData_[f] || new URL('fonts/' + f, document.baseURI).href}) format('woff2');unicode-range:${range}}`).join('');
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('load', () => setTimeout(preloadPrintFonts, 300));
const fontsReady = () => (document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) : Promise.resolve());
function openPrint(title, head, body) {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // زر Excel: نفس ورقة الطباعة تتحول لشيت بنفس التصميم بدل الطباعة
  if (window.__printTarget === 'xlsx') { window.__printTarget = ''; window.__xlsxJob = printToXlsx(title, head, body); return true; }
  if (printMode() === 'popup') {
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${head}</head>
        <body>${body}<script>window.onload=function(){document.body.getBoundingClientRect();(document.fonts&&document.fonts.ready?Promise.race([document.fonts.ready,new Promise(function(r){setTimeout(r,1500)})]):Promise.resolve()).then(function(){window.print()})}<\/script></body></html>`);
      w.document.close();
      return true;
    }
    // النوافذ المنبثقة ممنوعة: نطبع داخل الصفحة
  }
  const old = document.getElementById('printHost'); if (old) old.remove();
  const oldCss = document.getElementById('printHostCss'); if (oldCss) oldCss.remove();
  (head.match(/<link[^>]*rel="stylesheet"[^>]*>/g) || []).forEach(l => {
    const href = (/href="([^"]+)"/.exec(l) || [])[1];
    if (href && !document.querySelector('link[href="' + href + '"]')) { const el = document.createElement('link'); el.rel = 'stylesheet'; el.href = href; document.head.appendChild(el); }
  });
  const pageCss = (head.match(/@page\s*\{[^}]*\}/g) || []).join('');
  const css = head.replace(/<link[^>]*>/g, '').replace(/@page\s*\{[^}]*\}/g, '').replace(/(^|[{};,\s>])(?:html\s*,\s*)?body(?=\s*[{,])/g, '$1.pr-body');
  const host = document.createElement('div');
  host.id = 'printHost';
  const sh = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  sh.innerHTML = css + '<div class="pr-body" dir="rtl" lang="ar">' + body + '</div>';
  document.body.appendChild(host);
  const st = document.createElement('style');
  st.id = 'printHostCss';
  st.textContent = '#printHost{display:none}@media print{' + pageCss + 'body>*:not(#printHost){display:none!important}#printHost{display:block!important}html,body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important}}';
  document.head.appendChild(st);
  const oldTitle = document.title;
  document.title = title;
  const back = () => { document.title = oldTitle; window.removeEventListener('afterprint', back); };
  window.addEventListener('afterprint', back);
  // المحتوى يبقى مخفياً على الشاشة حتى الطباعة التالية (أندرويد يلتقط الصفحة بعد استدعاء print)
  fontsReady().then(() => setTimeout(() => window.print(), 80));
  return true;
}
const EMPTY_DATA = () => ({ Classes: [], Subjects: [], Teachers: [], Students: [], Assignments: [], Timetable: [], Assignments_X: [], Timetable_X: [], Attendance: [], Exams: [], FeePlans: [], FeePayments: [], Expenses: [], Users: [], Settings: [], Substitutes: [], Warnings: [], Duties: [], Control: [], Forms: [], Letters: [], CheckIns: [] });
/** حالات الطالب غير النشط */
const INACTIVE = { 'منقول': 1, 'متخرج': 1 };
/**
 * ذاكرة نتائج مرتبطة بنسخة الجدول: جداول البيانات تُستبدل كاملة عند أي تعديل (لا تُعدَّل في مكانها)،
 * فالفهرس/الترتيب يُحسب مرة لكل نسخة بدل كل استدعاء. deps = جداول إضافية يعتمد عليها الناتج.
 */
const MEMO_ = new WeakMap();
const rawOf_ = a => (window.Alpine && Alpine.raw ? Alpine.raw(a) : a);
function memo_(arr, key, fn, deps) {
  const raw = rawOf_(arr);
  if (!raw || typeof raw !== 'object') return fn();
  let m = MEMO_.get(raw);
  if (!m) MEMO_.set(raw, m = new Map());
  const d = deps ? deps.map(rawOf_) : null, hit = m.get(key);
  if (hit && (!d || (hit.d.length === d.length && hit.d.every((x, i) => x === d[i])))) return hit.v;
  const v = fn();
  m.set(key, { v, d: d || [] });
  return v;
}
const AR_COLLATOR_ = new Intl.Collator('ar');
/* ---- فحص خانات الجدول ---- */
const TT_ISSUE_TEXT_ = {
  teacher: 'المعلم عنده حصة أخرى في نفس الوقت', unav: 'المعلم غير متاح في هذا الوقت', class: 'أكثر من حصة للفصل في نفس الخانة',
  orphan: 'البند لم يعد في خطة الحصص', vacant: 'بند «يحتاج مدرس» لا يوضع في الجدول', extra: 'زيادة عن عدد حصص المادة في الخطة',
  range: 'خارج أيام/حصص الجدول الحالية (لا تظهر)', tday: 'تجاوز الحد اليومي للمعلم', aday: 'تجاوز الحد اليومي للمادة',
  prio: 'قاعدة الأولوية ★: مادة نجمة بعد مادة عادية في نفس اليوم',
  prioBal: 'نجمة ★ بعد مادة عادية — مسموحة لتوازن أيام الفصل (خيار التوليد)'
};
const TT_HARD_ = { teacher: 1, unav: 1, class: 1, orphan: 1, vacant: 1, extra: 1, range: 1, prio: 1 };
/** مخالفات يحلها «إصلاح» بالحذف مباشرة */
const TT_FIX_ = { class: 1, orphan: 1, vacant: 1, extra: 1, range: 1 };

/* ---- ذاكرة محلية على الجهاز (IndexedDB): التطبيق يفتح فوراً بآخر بيانات ثم يحدّث في الخلفية ---- */
const idb = {
  open() {
    if (!this.p) {
      this.p = new Promise((resolve, reject) => {
        const r = indexedDB.open('school-cache', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return this.p;
  },
  async req(mode, fn) {
    try {
      const db = await this.open();
      return await new Promise(resolve => {
        const q = fn(db.transaction('kv', mode).objectStore('kv'));
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => resolve(undefined);
      });
    } catch (e) { return undefined; }
  },
  get(k) { return this.req('readonly', st => st.get(k)); },
  set(k, v) { return this.req('readwrite', st => st.put(v, k)); },
  del(k) { return this.req('readwrite', st => st.delete(k)); }
};
const KEY_COLS = { Users: 'Username', Settings: 'Key' };
/** عمليات تُحفظ فوراً على الجهاز وتُرسل في الخلفية (تنتظر في طابور لو النت مقطوع) */
const QUEUED = { saveAttendance: 'Attendance', saveExam: 'Exams', saveFeePayment: 'FeePayments', saveExpense: 'Expenses' };
const DATED_SHEETS = ['Attendance', 'Exams', 'FeePayments', 'Expenses', 'Letters', 'CheckIns'];
/* ---- العمل بدون إنترنت ----
 * كل عملية بيانات تُنفَّذ على الجهاز بنفس محرك الخادم (engine.js) ونفس أرقام السجلات (رقم الطلب)، وتُحفظ في طابور
 * وتُرسل بالترتيب عند عودة الاتصال. العرض = نسخة الخادم + ما لم يُرسل بعد.
 * SHADOW_: نسخة الخادم من الجداول التي عليها تعديلات لم تُرسل (باقي الجداول: this.data هي نسخة الخادم نفسها). */
let SHADOW_ = {};
/** عمليات المحرك تعمل بدون اتصال؛ حسابات الدخول والتصدير الكامل ولوحة المنصة تحتاج الخادم،
 *  وتسجيل المعلم لحضوره يحتاج الخادم أيضاً (بوقت الخادم لحظة التسجيل) */
const NO_QUEUE_ = { checkIn: 1 };
const canQueue_ = a => !NO_QUEUE_[a] && !!(window.SchoolEngine && SchoolEngine.ACTIONS.indexOf(a) >= 0);
/** عملية أحدث لنفس السجل (مثل إعادة حفظ حضور نفس اليوم) تحل محل القديمة التي لم تُرسل */
function queueKey_(action, d) {
  if (action === 'saveAttendance') return action + '|' + d.Date + '|' + (d.Kind === 'معلمين' ? '*' : d.Class_ID);
  if ((action === 'saveExam' || action === 'saveFeePayment' || action === 'saveExpense') && d.ID) return action + '|' + d.ID;
  return '';
}
/** ما غيّرته العملية في كل جدول (نفس شكل رد الخادم): full = الجدول كاملاً، أو rows + deleted */
function engineChanges_(out) {
  const ch = {}, full = (window.SchoolEngine && SchoolEngine.FULL_SHEETS) || {};
  Object.keys(out.touched || {}).forEach(n => {
    const t = out.touched[n], key = KEY_COLS[n] || 'ID';
    if (full[n] || t.full) { ch[n] = { full: out.mem[n] }; return; }
    const idx = {};
    out.mem[n].forEach(r => { idx[String(r[key])] = r; });
    const rows = Object.keys(t.ids || {}).map(id => idx[id]).filter(Boolean);
    const deleted = Object.keys(t.deleted || {}).filter(id => !idx[id]);
    if (rows.length || deleted.length) ch[n] = { rows, deleted };
  });
  return ch;
}
/** دمج تغييرات جدول: الصفوف المعدلة/الجديدة/المحذوفة فقط (mark = تعليم الصفوف بأنها لم تُرسل بعد) */
function mergeChanges_(arr, c, key, mark) {
  if (c.full) return c.full;
  let out = (arr || []).slice();
  const pos = new Map(out.map((r, i) => [String(r[key]), i]));
  (c.rows || []).forEach(r => {
    if (mark) r = Object.assign({}, r, { _pending: true });
    const i = pos.get(String(r[key]));
    if (i !== undefined) out[i] = r; else { pos.set(String(r[key]), out.length); out.push(r); }
  });
  if (c.deleted && c.deleted.length) { const del = new Set(c.deleted.map(String)); out = out.filter(r => !del.has(String(r[key]))); }
  return out;
}
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9]/g, '').slice(0, 24);

function parseJson(v, def) {
  if (v && typeof v === 'object') return v;
  try { return v ? JSON.parse(v) : def; } catch (e) { return def; }
}

function schoolApp() {
  return withTools({
    loading: false,
    isLoggedIn: false,
    user: { username: '', role: '', teacherId: '' },
    token: '',
    fbConfig: null,
    currentTab: 'home',
    data: EMPTY_DATA(),
    idx: { att: {}, classDays: {}, teacherAtt: {}, paid: {} },
    loginForm: { username: '', password: '', school: '' },
    toast: { show: false, message: '', type: 'ok', timer: null },
    confirmBox: { show: false, message: '', fn: null },
    apiModal: false,
    apiForm: { fbText: '', status: '', ok: false },
    versions: {}, syncing: false, lastSync: 0, cacheTimer: null,
    outbox: [], flushing: false, online: navigator.onLine !== false, since: '',
    syncMode: 'open',
    ATT_STATUSES, ATT_NAMES, ALL_DAYS, SUBJECT_COLORS, ROLE_NAMES,
    SYNC_MODES: [{ v: 'open', name: 'عند فتح التطبيق' }, { v: 'manual', name: 'يدوي فقط' }, { v: 'auto', name: 'تلقائي كل 5 دقائق' }],

    // الطلاب
    stuSearch: '', stuClass: '', stuStatus: 'نشط', stuLimit: 60,
    stuModal: { show: false }, stuForm: {},
    profile: { show: false, id: '' },
    importModal: { show: false, Class_ID: '', text: '' },
    xls: { show: false, fileName: '', sections: [], error: '', plan: {} },

    // الحضور
    attView: 'take',
    attForm: { date: '', kind: 'طلاب', classId: '' },
    attMarks: {},
    rep: { from: '', to: '', classId: '', day: '', minAbs: 1 },

    // الجدول
    ttView: 'grid', ttMode: 'class', ttClass: '', ttTeacher: '',
    tt: [], ttIndex: { c: {}, t: {}, iss: new WeakMap(), v: 0 }, ttDirty: false, swapFrom: null,
    cellModal: { show: false, classId: '', day: 0, period: 0 },
    genModal: { show: false, mode: 'full', keepLocked: true, thorough: false, starBalance: false, result: null },
    asgClass: '', asgModal: { show: false }, asgForm: {},

    // الدرجات
    exClass: '', exTerm: '', exSubject: '',
    examModal: { show: false }, examForm: {},
    scoreModal: { show: false, id: '' }, scores: {},
    clock: Date.now(), nowSel: { d: null, p: null },
    cardForm: { classId: '', term: '', q: '', style: 'fancy' }, cardLimit: 40,

    // المالية
    finView: 'collect', finFilter: { from: '', to: '' }, finSearch: '', finClass: '',
    feeFilter: '', feeLimit: 150, feeModal: { show: false, ids: [], name: '', note: '' },
    payModal: { show: false }, payForm: {},
    planModal: { show: false }, planForm: {},
    expModal: { show: false }, expForm: {},

    // الإدارة
    admView: 'classes', setSec: '', repPart: 'classes', modeOpen: false, distOpen: false, userAddOpen: false, stuOut: false,
    tchSearch: '', tchSubject: '',
    planMode: 'default',
    cpEdit: { show: false, custom: false, values: {}, periods: 7, quota: '', grade: '' },
    clsModal: { show: false }, clsForm: {},
    subModal: { show: false }, subForm: {}, ttDayAuto: null, ttStarBalance: null, drEdit: { show: false, custom: false, rules: [] },
    tchModal: { show: false }, tchForm: { Unavailable: [] },
    userForm: { username: '', password: '', role: 'staff', teacherId: '', perms: Object.assign({}, SchoolEngine.ROLE_PERMS.staff) },
    permEdit: { username: '', role: '', perms: {} },
    resetForm: { username: '', password: '' },
    pwForm: { oldPassword: '', newPassword: '' },
    settingsForm: { School_Name: '', School_Phone: '', Academic_Year: '', Governorate: '', Edu_Admin: '', Principal_Name: '', Warn_Levels: '', Default_Quota: '', Duty_Places: '', weights: {}, days: [], Periods_Per_Day: 7, Period_Times: '', Absence_Alert: 5, Terms: '' },

    /* ================= التهيئة ================= */
    init() {
      this.fbConfig = parseFbConfig(this.storageGet(FB_CONFIG_KEY)) || defaultFbConfig();
      if (this.initSaas) this.initSaas();
      this.initTools();
      if (this.initUx) this.initUx();
      const t = this.today();
      this.attForm.date = t;
      this.rep.day = t;
      this.setRange(this.rep, 'month');
      this.setRange(this.finFilter, 'month');
      // جلب التحديثات حسب إعداد الجهاز (الحفظ يُرسل فوراً دائماً بغض النظر عن الإعداد):
      // open = عند فتح التطبيق أو الرجوع إليه بعد 5 دقائق، manual = بزر المزامنة فقط، auto = كل 5 دقائق
      this.planMode = this.storageGet(PLAN_MODE_KEY) === 'custom' ? 'custom' : 'default';
      const m = this.storageGet(SYNC_MODE_KEY);
      this.syncMode = ['open', 'manual', 'auto'].includes(m) ? m : 'open';
      const bg = () => { if (this.syncMode !== 'manual' && this.isLoggedIn && !this.loading && document.visibilityState === 'visible' && Date.now() - this.lastSync > 300000) this.fetchData(); };
      document.addEventListener('visibilitychange', bg);
      setInterval(() => { if (this.outbox.length) this.flush(); if (this.syncMode === 'auto') bg(); }, 30000);
      setInterval(() => { this.clock = Date.now(); }, 30000);
      window.addEventListener('online', () => { this.online = true; this.flush(); });
      window.addEventListener('offline', () => { this.online = false; });
      // تقرير أو فلتر بتاريخ أقدم من المحمّل على الجهاز ← نجلب الأقدم تلقائياً
      this.$watch('rep.from', v => this.ensureSince(v));
      this.$watch('finFilter.from', v => this.ensureSince(v));
      const saved = this.storageGet(SESSION_KEY);
      if (saved && this.connected) {
        try {
          const s = JSON.parse(saved);
          this.user = s.user; this.token = s.token; this.isLoggedIn = true;
          this.school = s.school || ''; this.schoolSub = s.sub || null;
          this.loadCache().then(() => {
            // في الوضع اليدوي: نعرض المحفوظ على الجهاز ولا نجلب إلا إن لم يوجد شيء محفوظ
            if (this.syncMode === 'manual' && this.lastSync) { if (this.outbox.length) this.flush(); }
            else this.fetchData();
          });
        } catch (e) { this.storageRemove(SESSION_KEY); }
      }
    },
    storageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    storageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    storageRemove(k) { try { localStorage.removeItem(k); } catch (e) {} },

    /* ================= أدوات ================= */
    num(v) { const n = Number(v); return isNaN(n) ? 0 : n; },
    fmt(v) { return this.num(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); },
    pct(a, b) { return b ? Math.round(a / b * 100) : 0; },
    dateKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
    today() { return this.dateKey(new Date()); },
    dayName(dateStr) { const d = new Date(dateStr + 'T12:00:00'); return isNaN(d) ? '' : JS_DAY_NAMES[d.getDay()]; },
    inRange(k, from, to) { k = String(k || '').slice(0, 10); return !!k && (!from || k >= from) && (!to || k <= to); },
    setRange(obj, kind) {
      const d = new Date();
      if (kind === 'today') { obj.from = this.today(); obj.to = this.today(); }
      else if (kind === 'month') { obj.from = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; obj.to = this.today(); }
      else { obj.from = ''; obj.to = ''; }
    },
    notify(message, type = 'ok') {
      if (type === 'error' && this.fieldErr) this.fieldErr(message);
      clearTimeout(this.toast.timer);
      this.toast.message = message; this.toast.type = type; this.toast.show = true;
      this.toast.timer = setTimeout(() => this.toast.show = false, 3200);
    },
    confirmAction(message, fn) { this.confirmBox = { show: true, message, fn }; },
    runConfirm() { const fn = this.confirmBox.fn; this.confirmBox.show = false; if (fn) fn(); },
    escape(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    byName(a, b) { return AR_COLLATOR_.compare(String(a.Name), String(b.Name)); },
    waLink(phone, text) {
      let p = String(phone || '').replace(/[^\d+]/g, '');
      if (!p) return '';
      if (p.startsWith('+')) p = p.slice(1);
      else if (p.startsWith('00')) p = p.slice(2);
      else if (p.startsWith('0') && p.length === 11) p = '2' + p;
      return 'https://wa.me/' + p + (text ? '?text=' + encodeURIComponent(text) : '');
    },

    /* ================= الاتصال بـ Firebase ================= */
    get connected() { return !!this.fbConfig; },
    get connId() { return 'fb:' + (this.fbConfig ? this.fbConfig.projectId : ''); },
    /** وصف الاتصال بدون اسم قاعدة البيانات أو بياناتها (لا تُعرض في الواجهة) */
    get connLabel() { return !this.fbConfig ? 'لم يتم ضبط الاتصال' : this.usingDefaultFb ? 'قاعدة بيانات المدرسة (مدمجة في التطبيق)' : 'قاعدة بيانات أخرى (مضبوطة يدوياً)'; },
    get hasDefaultFb() { return !!defaultFbConfig(); },
    get usingDefaultFb() { const d = defaultFbConfig(); return !!(d && this.fbConfig && d.projectId === this.fbConfig.projectId && d.apiKey === this.fbConfig.apiKey); },
    /** الرجوع لقاعدة البيانات المدمجة في التطبيق */
    useDefaultFb() {
      const d = defaultFbConfig();
      if (!d) return;
      if (this.isLoggedIn && !this.usingDefaultFb) this.logout(true);
      this.storageRemove(FB_CONFIG_KEY);
      this.fbConfig = d;
      this.apiModal = false;
      this.notify('تم الرجوع لقاعدة بيانات المدرسة المدمجة');
    },
    fb() { return loadFirebaseBackend(this.fbConfig); },
    /** البيانات كما هي على الخادم (بدون العمليات التي تنتظر الإرسال) — يعتمد عليها محرك Firebase */
    serverData() {
      const out = {};
      Object.keys(this.data).forEach(n => { out[n] = n in SHADOW_ ? SHADOW_[n] : this.data[n]; });
      return out;
    },
    /** البيانات المعروضة (مع ما لم يُرسل بعد) بدون غلاف Alpine — للحساب على الجهاز */
    viewData() { return window.Alpine && Alpine.raw ? Alpine.raw(this.data) : this.data; },
    srvSheet(n) { return n in SHADOW_ ? SHADOW_[n] : this.data[n]; },
    setSrvSheet(n, arr) { if (n in SHADOW_) SHADOW_[n] = arr; else this.data[n] = arr; },
    /** حساب على الجهاز فقط (معاينة) بنفس محرك الخادم — لا يحفظ شيئاً */
    localRun(action, data) {
      try { return Object.assign({ success: true }, window.SchoolEngine.run(action, data, this.user, this.viewData()).result); }
      catch (e) { return { success: false, error: String((e && e.message) || e) }; }
    },
    async callApi(action, data = {}, requestId, at) {
      if (!this.fbConfig) { this.notify('اضبط إعدادات الاتصال بقاعدة البيانات أولاً', 'error'); return { success: false, error: 'no url' }; }
      let json;
      try {
        const fb = await this.fb();
        // school: مدرسة الجلسة ('' = المدرسة الأساسية)؛ at: وقت العملية الأصلي (أرقام السجلات الجديدة ثابتة)
        json = await fb.call(action, data, { versions: this.versions, since: this.since, requestId, at, cache: this.serverData(), school: this.school });
      } catch (e) {
        if (action !== 'ping') this.online = false;
        return { success: false, network: true, error: 'فشل الاتصال بالخادم. تأكد من الإنترنت.' };
      }
      // الخادم قد يرد نفسه بأن الاتصال مقطوع (network) بدل خطأ
      if (action !== 'ping') this.online = !(json && json.network);
      if (json && json.subscription && this.applySub) this.applySub(json);
      if (json && json.authError) { this.notify(json.error, 'error'); this.logout(true); }
      return json;
    },
    saveSession() { this.storageSet(SESSION_KEY, JSON.stringify({ user: this.user, token: this.token, school: this.school, sub: this.schoolSub })); },
    async run(action, payload, okMsg) {
      if (MODE_ACTIONS[action] && this.custom) payload = Object.assign({}, payload, { _mode: 'custom' });
      const res = await this.write(action, payload, { okMsg });
      if (res && res.pending) return res;
      if (res && res.success) {
        this.applyChanges(res);
        if (okMsg) this.notify(okMsg);
        return res;
      }
      if (res && res.network) this.notify('هذه العملية تحتاج اتصالاً بالإنترنت — جرّبها بعد عودة الاتصال', 'error');
      else if (res && !res.authError && res.error !== 'no url') this.notify(res.error || 'حدث خطأ', 'error');
      return false;
    },
    /**
     * كتابة واحدة: للخادم مباشرة، أو على الجهاز أولاً وتُرسل لاحقاً (بدون اتصال، أو توجد عمليات سابقة تنتظر الإرسال
     * فنحافظ على الترتيب، أو الحفظ السريع للحضور والدرجات والإيصالات). الرد: رد الخادم، أو { success, pending } على الجهاز.
     */
    async write(action, payload, opts = {}) {
      // مدرسة انتهى اشتراكها: للعرض فقط
      if (this.readOnly && action !== 'exportAll' && action !== 'changePassword') return { success: false, error: 'انتهى اشتراك المدرسة — البرنامج للعرض فقط. للتجديد تواصل مع إدارة المنصة.' };
      const q = canQueue_(action);
      if (q && (QUEUED[action] || this.outbox.length || !this.online)) return this.enqueue(action, payload, opts.okMsg);
      // رقم الطلب يمنع التكرار لو انقطع الاتصال بعد وصول العملية، ويثبّت أرقام السجلات الجديدة
      const requestId = rid(), at = Date.now();
      if (!opts.quiet) this.loading = true;
      const res = await this.callApi(action, payload, requestId, at);
      if (!opts.quiet) this.loading = false;
      // انقطع الاتصال أثناء الإرسال: نكمل على الجهاز بنفس رقم الطلب (لو كانت وصلت فعلاً لا تتكرر)
      if (res && res.network && q) return this.enqueue(action, payload, opts.okMsg, requestId, at);
      return res;
    },
    openApiModal() {
      // الحقل فارغ دائماً: إعدادات قاعدة البيانات الحالية لا تُعرض، ويُلصق فيه إعداد جديد فقط
      this.apiForm = { fbText: '', status: '', ok: false };
      this.apiModal = true;
    },
    saveApiUrl() {
      const cfg = parseFbConfig(this.apiForm.fbText);
      if (!cfg) { this.apiForm.status = 'الصق إعدادات Firebase (firebaseConfig) كما تظهر في Firebase Console'; this.apiForm.ok = false; return false; }
      const changed = !this.fbConfig || this.fbConfig.projectId !== cfg.projectId || this.fbConfig.apiKey !== cfg.apiKey;
      if (changed && this.isLoggedIn) this.logout(true);
      this.fbConfig = cfg;
      this.storageSet(FB_CONFIG_KEY, JSON.stringify(cfg));
      this.apiForm.status = 'تم الحفظ'; this.apiForm.ok = true;
      this.notify('تم حفظ إعدادات Firebase');
      return true;
    },
    async testApi() {
      // بدون إعداد جديد: يختبر الاتصال الحالي
      const cfg = String(this.apiForm.fbText || '').trim() ? parseFbConfig(this.apiForm.fbText) : this.fbConfig;
      if (!cfg) { this.apiForm.status = 'إعدادات Firebase غير صحيحة'; this.apiForm.ok = false; return; }
      this.apiForm.status = 'جاري الاختبار...'; this.apiForm.ok = true;
      let res;
      try { res = await (await loadFirebaseBackend(cfg)).call('ping', {}); } catch (e) { res = { success: false, error: e.message }; }
      this.apiForm.ok = !!(res && res.success);
      this.apiForm.status = this.apiForm.ok ? 'تم الاتصال بنجاح ✓' : ('فشل الاتصال: ' + (res && res.error || '') + ' — تأكد من إنشاء Firestore ونشر قواعد الأمان');
    },

    /* ================= الدخول ================= */
    async login(action) {
      if (!this.connected) { this.openApiModal(); return; }
      if (!this.loginForm.username || !this.loginForm.password) return this.notify('أدخل اسم المستخدم وكلمة المرور', 'error');
      this.loading = true;
      const res = await this.callApi(action || 'login', this.loginForm);
      this.loading = false;
      if (res && res.success) {
        this.user = res.user; this.token = res.token; this.isLoggedIn = true; this.currentTab = 'home';
        if (this.rememberSchool) this.rememberSchool(res);
        this.saveSession();
        this.loginForm.password = '';
        await this.loadCache();
        this.fetchData();
        if (action === 'setup') this.notify('تم إنشاء حساب المدير');
      } else if (res && res.needsSetup) {
        // أول مرة: لا يوجد مستخدمون بعد ← البيانات المدخلة تصبح حساب المدير
        this.confirmBox = { show: true, ok: true, icon: 'fa-user-shield', message: 'قاعدة البيانات جديدة ولا يوجد حساب مدير بعد. إنشاء حساب مدير باسم "' + this.loginForm.username + '" وكلمة المرور المدخلة؟', fn: () => this.login('setup') };
      } else {
        this.notify(res && res.error || 'خطأ في تسجيل الدخول', 'error');
      }
    },
    logout(force) {
      if (this.outbox.length && !force) {
        this.confirmAction('توجد ' + this.outbox.length + ' عمليات لم تُرسل بعد للخادم وستُحذف عند الخروج. خروج على أي حال؟', () => this.logout(true));
        return;
      }
      if (this.user.username) { idb.del(this.cacheKey()); idb.del(this.outboxKey()); }
      if (this.fbConfig) this.fb().then(f => f.logout()).catch(() => {});
      this.outbox = []; this.since = ''; this.lastSync = 0; SHADOW_ = {};
      this.schoolSub = null; this.school = '';
      if (this.plat) this.plat = { loaded: false, owner: false, claimable: false, rulesOutdated: false, schools: [], q: '', filter: '', busy: false };
      this.storageRemove(SESSION_KEY);
      this.isLoggedIn = false; this.token = ''; this.user = { username: '', role: '', teacherId: '' };
      this.data = EMPTY_DATA(); this.versions = {}; this.tt = []; this.ttIndex = { c: {}, t: {}, iss: new WeakMap(), v: 0 }; this.ttDirty = false;
    },

    /* ================= المزامنة ================= */
    /** مفاتيح الذاكرة المحلية: لكل مدرسة ومستخدم (المدرسة الأساسية بنفس المفاتيح القديمة) */
    schoolKey() { return this.school ? this.school + '|' : ''; },
    cacheKey() { return 'data|' + this.connId + '|' + this.schoolKey() + this.user.username; },
    outboxKey() { return 'outbox|' + this.connId + '|' + this.schoolKey() + this.user.username; },
    async loadCache() {
      const [c, ob] = await Promise.all([idb.get(this.cacheKey()), idb.get(this.outboxKey())]);
      if (!this.isLoggedIn) return;
      this.outbox = Array.isArray(ob) ? ob : [];
      this.since = (c && c.since !== undefined) ? c.since : this.defaultSince();
      if (!c || !c.data) return;
      SHADOW_ = {};
      this.data = Object.assign(EMPTY_DATA(), c.data);
      this.versions = c.versions || {};
      this.lastSync = c.savedAt || 0;
      if (this.outbox.length) this.replayOutbox();
      this.afterData(Object.keys(EMPTY_DATA()), true);
    },
    saveCache() {
      clearTimeout(this.cacheTimer);
      this.cacheTimer = setTimeout(() => {
        if (!this.isLoggedIn) return;
        // نحفظ نسخة الخادم (ما لم يُرسل في الطابور ويُعاد تطبيقه عند الفتح)؛ الحقول التي تبدأ بـ _ محسوبة محلياً فلا تُحفظ
        const data = JSON.parse(JSON.stringify(this.serverData(), (k, v) => (k && k.charAt(0) === '_' ? undefined : v)));
        idb.set(this.cacheKey(), { data, versions: JSON.parse(JSON.stringify(this.versions)), since: this.since, savedAt: Date.now() });
      }, 400);
    },
    /** جلب ما تغيّر فقط منذ آخر مزامنة (force = إعادة تحميل كل البيانات) */
    async fetchData(force) {
      if (this.syncing) return;
      if (this.outbox.length) await this.flush();
      const first = !Object.keys(this.versions).length;
      this.syncing = true;
      if (first) this.loading = true;
      const res = await this.callApi('getData', { versions: force ? {} : this.versions, force: !!force });
      this.syncing = false; this.loading = false;
      if (res && res.success) {
        // تغيّرت صلاحيات المستخدم (مثلاً أُضيفت له المالية): إعادة تحميل كاملة لجلب ما لم يكن مسموحاً له
        const permsChanged = res.me && !force && JSON.stringify(res.me.perms || null) !== JSON.stringify(this.user.perms || null);
        if (res.me) this.user = res.me;
        if (this.school && res.school) this.schoolSub = res.school;
        if (res.me || res.school) this.saveSession();
        if (this.plat && !this.plat.loaded && this.isAdmin && !this.school) this.loadPlatformInfo();
        if (permsChanged) { setTimeout(() => this.fetchData(true), 0); }
        let names = Object.keys(res.data || {});
        names.forEach(n => this.setSrvSheet(n, res.data[n]));
        this.versions = Object.assign({}, res.versions);
        if (names.length && (this.outbox.length || Object.keys(SHADOW_).length)) names = [...new Set(names.concat(this.syncView(true)))];
        this.lastSync = Date.now();
        if (names.length || first) this.afterData(names, first);
        this.saveCache();
        if (force) this.notify('تم تحديث كل البيانات');
      } else if (res && res.network && !first) {
        this.online = false;
      } else if (res && !res.authError && res.error !== 'no url') {
        this.notify(first ? (res.error || 'تعذر تحميل البيانات') : 'تعذر التحديث — تعرض آخر بيانات محفوظة', 'error');
      }
    },
    /** تطبيق ما رجع من السيرفر بعد الحفظ: الصفوف المعدلة/المحذوفة فقط بدل إعادة تحميل كل شيء */
    applyChanges(res) {
      const changes = res.changes || {};
      const names = Object.keys(changes);
      if (!names.length) return;
      // على نسخة الخادم (والجداول التي عليها تعديلات لم تُرسل تُحدَّث في العرض عند انتهاء الطابور)
      names.forEach(n => this.setSrvSheet(n, mergeChanges_(this.srvSheet(n), changes[n], KEY_COLS[n] || 'ID')));
      // نعتمد إصدارات الجداول التي وصلتنا فقط؛ غيرها يُجلب في المزامنة القادمة
      const v = Object.assign({}, this.versions);
      names.forEach(n => { if (res.versions && res.versions[n] !== undefined) v[n] = res.versions[n]; });
      this.versions = v;
      const shown = names.filter(n => !(n in SHADOW_));
      if (shown.length) this.afterData(shown, false);
      this.saveCache();
    },
    /* ---- الحفظ الفوري + طابور الإرسال ---- */
    /** يحفظ على الجهاز فوراً (نفس حساب الخادم) ويضيف العملية للطابور، ثم يرسلها في الخلفية */
    enqueue(action, payload, okMsg, requestId, at) {
      const data = JSON.parse(JSON.stringify(payload));
      delete data.search;
      if ((action === 'saveFeePayment' || action === 'saveExpense') && !data.ID) data.ID = (action === 'saveFeePayment' ? 'RCP-' : 'EXP-') + rid().slice(0, 12).toUpperCase();
      const item = { requestId: requestId || rid(), action, data, at: at || Date.now(), key: queueKey_(action, data) };
      // نفس قواعد الخادم: بيانات غير صحيحة أو بدون صلاحية ← رسالة فورية ولا تدخل الطابور
      const r = this.applyLocal(item);
      if (r.error) { this.notify(r.error, 'error'); return false; }
      const busy = this.flushing ? this.outbox[0] : null;
      const old = item.key ? this.outbox.filter(o => o.key === item.key && o !== busy) : [];
      this.outbox = this.outbox.filter(o => old.indexOf(o) < 0).concat([item]);
      let names = r.names;
      if (old.length) names = [...new Set(names.concat(this.replayOutbox()))];
      this.saveOutbox();
      this.afterData(names, false);
      if (okMsg) this.notify(this.online ? okMsg : okMsg + ' على الجهاز — سيُرسل عند عودة الاتصال');
      this.flush();
      return Object.assign({}, r.result, { success: true, pending: true, id: (r.result && r.result.id) || data.ID });
    },
    saveOutbox() { idb.set(this.outboxKey(), JSON.parse(JSON.stringify(this.outbox))); },
    /** تنفيذ عملية من الطابور على البيانات المعروضة (نفس المحرك ونفس أرقام السجلات): أثرها يظهر فوراً */
    applyLocal(item) {
      let out;
      try { out = window.SchoolEngine.run(item.action, item.data, this.user, this.viewData(), { seed: item.requestId, at: item.at }); }
      catch (e) { return { error: String((e && e.message) || e) }; }
      const ch = engineChanges_(out);
      const names = Object.keys(ch);
      names.forEach(n => {
        if (!(n in SHADOW_)) SHADOW_[n] = this.data[n];
        this.data[n] = mergeChanges_(this.data[n], ch[n], KEY_COLS[n] || 'ID', true);
      });
      item.sheets = names;
      return { result: out.result || {}, names };
    },
    /** العرض من جديد = نسخة الخادم + كل ما في الطابور بالترتيب؛ يرجع الجداول التي تغيّرت */
    replayOutbox() {
      const names = new Set(Object.keys(SHADOW_));
      names.forEach(n => { this.data[n] = SHADOW_[n]; });
      SHADOW_ = {};
      // ما لم يعد ممكناً (مثلاً حُذف الفصل من جهاز آخر) لا يظهر، ويقرر الخادم فيه عند الإرسال
      this.outbox.forEach(item => { const r = this.applyLocal(item); (r.names || []).forEach(n => names.add(n)); });
      return [...names];
    },
    /** بعد وصول بيانات من الخادم: الطابور فارغ ← العرض = نسخة الخادم، وإلا نعيد تطبيق ما لم يُرسل */
    syncView(silent) {
      let names;
      if (this.outbox.length) names = this.replayOutbox();
      else { names = Object.keys(SHADOW_); names.forEach(n => { this.data[n] = SHADOW_[n]; }); SHADOW_ = {}; }
      if (!silent && names.length) this.afterData(names, false);
      return names;
    },
    /** للتوافق: إعادة إظهار ما لم يُرسل بعد */
    reapplyPending() { return this.syncView(); },
    /** إرسال الطابور بالترتيب؛ يتوقف عند انقطاع النت ويكمل لاحقاً */
    async flush() {
      if (this.flushing || !this.outbox.length || !this.isLoggedIn) return;
      this.flushing = true;
      const refetch = new Set();
      try {
        while (this.outbox.length) {
          const item = this.outbox[0];
          const res = await this.callApi(item.action, item.data, item.requestId, item.at);
          if (!res || res.network) { this.online = false; break; }
          if (res.authError) break;
          this.outbox = this.outbox.filter(o => o !== item);
          this.saveOutbox();
          let replay = false;
          if (res.success) {
            // رقم صادر/وارد طُبع بدون نت ثم وُجد مستخدماً على جهاز آخر: سُجّل برقم آخر
            if (res.renumbered) this.notify(res.renumbered, 'error');
            if (res.changes && Object.keys(res.changes).length) this.applyChanges(res);
            // وصلت من قبل (انقطع الرد) أو بلا رد بالتغييرات: نجلب نسخة الخادم الصحيحة لجداولها
            else (item.sheets || []).forEach(n => refetch.add(n));
          } else {
            // رفضها الخادم (بيانات غير صحيحة، أو الاشتراك…): نلغي أثرها المحلي ونجلب النسخة الصحيحة
            this.notify('لم يُحفظ: ' + (res.error || 'خطأ'), 'error');
            (item.sheets || []).forEach(n => refetch.add(n));
            replay = true;
          }
          if (replay || !this.outbox.length) this.syncView();
          this.saveCache();
        }
      } finally { this.flushing = false; }
      if (refetch.size) { const v = Object.assign({}, this.versions); refetch.forEach(n => { delete v[n]; }); this.versions = v; }
      if (!this.outbox.length && (refetch.size || (DATED_SHEETS.some(n => this.versions[n] === undefined) && Object.keys(this.versions).length))) this.fetchData();
    },
    get pendingText() {
      const n = this.outbox.length;
      return n ? (this.online ? 'جاري إرسال ' + n : n + ' في انتظار الاتصال') : '';
    },
    isPending(r) { return !!(r && r._pending); },

    /* ---- أرشفة البيانات القديمة: العام الدراسي الحالي فقط، والأقدم عند الطلب ---- */
    defaultSince() {
      const m = String(this.setting ? this.setting('Academic_Year', '') : '').match(/(20\d{2})/);
      const now = new Date();
      let y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
      if (m && Number(m[1]) <= y && Number(m[1]) >= y - 1) y = Number(m[1]);
      return y + '-08-01';
    },
    /** يوسّع نطاق البيانات المحمّلة لتشمل تاريخاً أقدم ('' = كل البيانات) */
    ensureSince(date) {
      if (!this.isLoggedIn || !this.since) return;
      if (date !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || date >= this.since)) return;
      this.since = date;
      const v = Object.assign({}, this.versions);
      DATED_SHEETS.forEach(n => delete v[n]);
      this.versions = v;
      this.notify('جاري تحميل البيانات الأقدم...');
      this.fetchData();
    },
    get sinceText() { return this.since ? 'الحضور والدرجات والمالية محمّلة من ' + this.since : 'كل البيانات محمّلة'; },
    afterData(names, initial) {
      const ch = new Set(names);
      this.buildIndexes();
      if (initial || ch.has('Timetable') || ch.has('Timetable_X')) {
        if (!this.ttDirty) this.loadTT();
        else this.notify('تم تعديل الجدول من مستخدم آخر. احفظ تعديلاتك أو تراجع عنها لرؤية آخر نسخة.', 'error');
      } else if (['Assignments', 'Assignments_X', 'Teachers', 'Classes', 'Settings'].some(n => ch.has(n))) {
        // تغيّر الخطة/المعلمين/الأيام يغيّر صحة الخانات: نعيد الفحص (ونعيد التحميل لو لا توجد تعديلات معلّقة)
        if (!this.ttDirty) this.loadTT(); else this.reindexTT();
      }
      // الاحتياط المفتوح يُحدَّث لو تغيّر الجدول/الغياب/الاحتياط من جهاز آخر (ما لم توجد اختيارات غير محفوظة)
      if (!initial && this.subState && this.subState.loaded && !this.subState.dirty && ['Timetable', 'Substitutes', 'Attendance', 'Teachers', 'Settings'].some(n => ch.has(n))) this.loadSubs();
      this.fillDefaults(initial || ch.has('Settings'));
      if (initial || ch.has('Attendance')) this.loadAttForm();
    },
    buildIndexes() {
      const att = {}, classDays = {}, teacherAtt = {}, paid = {};
      this.data.Attendance.forEach(r => {
        r.Date = String(r.Date).slice(0, 10);
        r._rec = parseJson(r.Records, {});
        if (r.Kind === 'معلمين') {
          Object.keys(r._rec).forEach(id => (teacherAtt[id] = teacherAtt[id] || []).push({ date: r.Date, code: r._rec[id] }));
          return;
        }
        (classDays[r.Class_ID] = classDays[r.Class_ID] || []).push(r.Date);
        Object.keys(r._rec).forEach(id => (att[id] = att[id] || []).push({ date: r.Date, code: r._rec[id], classId: r.Class_ID }));
      });
      this.data.Exams.forEach(x => { x._scores = parseJson(x.Scores, {}); x.Date = String(x.Date).slice(0, 10); });
      this.data.Teachers.forEach(t => { t._unav = parseJson(t.Unavailable, []); });
      this.data.FeePayments.forEach(p => { p.Date = String(p.Date).slice(0, 10); paid[p.Student_ID] = (paid[p.Student_ID] || 0) + this.num(p.Amount); });
      this.data.Expenses.forEach(p => { p.Date = String(p.Date).slice(0, 10); });
      this.idx = { att, classDays, teacherAtt, paid };
    },
    fillDefaults(resetSettings) {
      const first = this.classes[0] ? this.classes[0].ID : '';
      const has = id => this.classes.some(c => c.ID === id);
      if (!has(this.attForm.classId)) this.attForm.classId = first;
      if (!has(this.ttClass)) this.ttClass = first;
      if (!has(this.asgClass)) this.asgClass = first;
      if (!this.teachers.some(t => t.ID === this.ttTeacher)) this.ttTeacher = this.user.teacherId || (this.teachers[0] ? this.teachers[0].ID : '');
      if (this.user.teacherId && this.currentTab === 'home') this.ttMode = 'teacher';
      if (!this.exTerm) this.exTerm = this.currentTerm;
      if (!this.cardForm.classId) this.cardForm.classId = first;
      if (!this.cardForm.term) this.cardForm.term = this.currentTerm;
      if (!resetSettings) return;
      this.settingsForm = {
        School_Name: this.setting('School_Name', ''), School_Phone: this.setting('School_Phone', ''), Academic_Year: this.setting('Academic_Year', ''),
        Governorate: this.setting('Governorate', ''), Edu_Admin: this.setting('Edu_Admin', ''), Principal_Name: this.setting('Principal_Name', ''),
        Affiliation: this.setting('Affiliation', ''), Stage: this.setting('Stage', ''), Current_Term: this.currentTerm, Show_Section: this.showSection,
        Warn_Levels: this.warnLevels.join(', '), Default_Quota: this.setting('Default_Quota', ''), Duty_Places: this.dutyPlaces.join('، '), weights: Object.assign({}, this.gradeWeights || {}),
        days: this.days.slice(), Periods_Per_Day: this.basePeriods, Period_Times: this.setting('Period_Times', ''),
        Absence_Alert: this.absenceAlert, Terms: this.terms.join(','), Fees_Mode: this.feesMode
      };
    },

    get lastSyncText() {
      if (!this.lastSync) return 'لم تتم المزامنة بعد';
      const d = new Date(this.lastSync);
      return 'آخر تحديث: ' + this.dateKey(d) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    },

    /* ================= مراجع ================= */
    get isAdmin() { return this.user.role === 'admin'; },
    get isStaff() { return this.user.role === 'admin' || this.user.role === 'staff'; },
    /** صلاحية المستخدم على صفحة: v عرض، e إضافة وتعديل، d حذف (المدير كل شيء) */
    can(page, lv) { return SchoolEngine.can(this.user, page, lv || 'v'); },
    /** إدارة الكنترول (اللجان والرصد والنتيجة) وليس عرض الامتحانات فقط */
    get ctlStaff() { return this.can('control', 'e'); },
    get roleName() { return ROLE_NAMES[this.user.role] || ''; },
    /** تاريخ اليوم للشريط العلوي في الكمبيوتر */
    get todayText() { try { return new Date(this.clock || Date.now()).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } },
    get tabs() {
      const t = [
        { id: 'home', name: 'الرئيسية', icon: 'fa-solid fa-house' },
        { id: 'students', name: 'الطلاب', icon: 'fa-solid fa-user-graduate', on: this.can('students') },
        { id: 'attendance', name: 'الحضور', icon: 'fa-solid fa-clipboard-check', on: ['attendance', 'tattendance', 'subs', 'warn'].some(p => this.can(p)) },
        { id: 'timetable', name: 'الجدول', icon: 'fa-solid fa-calendar-days', on: ['timetable', 'plan', 'duties'].some(p => this.can(p)) },
        { id: 'grades', name: 'الكنترول', icon: 'fa-solid fa-building-columns', on: this.can('exams') || this.can('control') }
      ].filter(x => x.on !== false);
      if (this.can('finance')) t.push({ id: 'finance', name: this.isGovFees ? 'المصروفات' : 'المالية', icon: 'fa-solid fa-wallet' });
      if (this.can('forms')) t.push({ id: 'forms', name: 'النماذج', icon: 'fa-solid fa-file-lines' });
      t.push({ id: 'admin', name: this.isAdmin ? 'الإدارة' : 'الإعدادات', icon: 'fa-solid fa-gear' });
      return t;
    },
    // عنوان الصفحة الحالية ووصف قصير لمحتواها (الرئيسية والكنترول لهما رأس خاص)
    get pageHead() {
      const HINTS = { students: 'بيانات الطلاب والبحث والإضافة', attendance: 'تسجيل الحضور والتقارير والاحتياط والإنذارات', timetable: 'الجدول وخطة الحصص والإشراف والنصاب',
        finance: this.isGovFees ? 'حالة سداد المصروفات لكل طالب' : 'التحصيل والمصروفات وبنود الرسوم', forms: 'نماذج إدارية جاهزة وقابلة للتعديل، وسجل الصادر والوارد', admin: this.isAdmin || this.can('data') ? 'الفصول والمواد والمعلمين والمستخدمين والإعدادات' : 'كلمة المرور والاتصال' };
      if (!HINTS[this.currentTab]) return null;
      const t = this.tabs.find(x => x.id === this.currentTab);
      return t && { name: t.name, icon: t.icon, hint: HINTS[this.currentTab] };
    },
    get repParts() {
      return [['classes', 'حسب الفصل', 'fa-table'], ['day', 'يوم محدد', 'fa-calendar-day'], ['names', 'بالأسماء', 'fa-list-ol'], ['top', 'الأكثر غياباً', 'fa-arrow-up-wide-short']]
        .concat(this.can('tattendance') ? [['teachers', 'المعلمين', 'fa-chalkboard-user']] : []);
    },
    goTab(id) {
      this.currentTab = id;
      window.scrollTo(0, 0);
    },
    setting(key, def) { const s = this.data.Settings.find(x => x.Key === key); return s && s.Value !== '' ? s.Value : def; },
    /** نظام المصروفات: gov = حكومي (سدد / لم يسدد / معفي)، private = خاص (بنود ودفعات وإيصالات) */
    get feesMode() { return this.setting('Fees_Mode', 'gov') === 'private' ? 'private' : 'gov'; },
    get isGovFees() { return this.feesMode === 'gov'; },
    get academicYear() { return this.setting('Academic_Year', ''); },
    get schoolName() { return this.setting('School_Name', '') || 'إدارة المدرسة'; },
    /** "محافظة ... — إدارة ... التعليمية" كما تُكتب في رأس المطبوعات */
    get govLine() {
      const g = String(this.setting('Governorate', '')).trim(), a = String(this.setting('Edu_Admin', '')).trim();
      return [g && !/^محافظة/.test(g) ? 'محافظة ' + g : g, a && !/^إدارة|^ادارة|^مديرية/.test(a) ? 'إدارة ' + a + (/التعليمية$/.test(a) ? '' : ' التعليمية') : a].filter(Boolean).join(' — ');
    },
    get principalName() { return String(this.setting('Principal_Name', '')).trim(); },
    /** توقيع المدير: الاسم إن وُجد وإلا نقاط */
    principalSign() { return 'مدير المدرسة: ' + (this.principalName ? this.escape(this.principalName) : '............'); },
    get days() { const d = parseJson(this.setting('Days', ''), null); return Array.isArray(d) && d.length ? d : ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']; },
    /* ---- الوضع المخصص لعدد الحصص (للمدير): نسخة منفصلة من الخطة والنصاب والجدول ---- */
    get customOn() { return this.setting('Custom_On', '') === '1'; },
    /** المدير يعرض ويعدّل الوضع المخصص الآن (الباقون يرون الافتراضي دائماً) */
    get custom() { return this.isAdmin && this.customOn && this.planMode === 'custom'; },
    setPlanMode(m) {
      if (this.ttDirty) return this.notify('احفظ تعديلات الجدول أو تراجع عنها أولاً', 'error');
      this.planMode = m === 'custom' ? 'custom' : 'default';
      this.storageSet(PLAN_MODE_KEY, this.planMode);
      this.ps.show = false; this.loadTT();
    },
    modeSetting(key, def, custom) { return this.setting((custom === undefined ? this.custom : custom) && MODE_KEYS[key] ? key + '_X' : key, def); },
    /** تفعيل/إيقاف الوضع المخصص (أول تفعيل = نسخة من الوضع الافتراضي) */
    toggleCustom(on) {
      if (on) {
        const first = this.setting('Custom_Init', '') !== '1';
        this.confirmAction(first ? 'تفعيل الوضع المخصص لعدد الحصص؟ يبدأ بنسخة من الوضع الافتراضي (الخطة والنصاب والجدول وعدد الحصص) وتعدّل عليها كما تريد دون أن يتأثر الافتراضي. المدرسين والعاملين يرون الافتراضي دائماً.' : 'إعادة تفعيل الوضع المخصص ببياناته المحفوظة؟',
          async () => { if (await this.run('customMode', { op: 'enable' }, 'تم تفعيل الوضع المخصص')) { this.modeOpen = true; this.setPlanMode('custom'); } });
      } else {
        this.confirmAction('إيقاف الوضع المخصص؟ بياناته تبقى محفوظة لو فعّلته مرة أخرى، والرئيسية تعرض الوضع الافتراضي.',
          async () => { if (await this.run('customMode', { op: 'disable' }, 'تم إيقاف الوضع المخصص')) this.setPlanMode('default'); });
      }
    },
    customClear() {
      this.confirmAction('تفريغ حسابات المدرسين في الوضع المخصص: حذف الخطة والنصاب للمدرسين والفصول والجدول المخصص لتملأها من جديد؟ الوضع الافتراضي لا يتأثر.',
        async () => { if (await this.run('customMode', { op: 'clear' }, 'تم التفريغ — املأ الخطة والنصاب في الوضع المخصص')) this.setPlanMode('custom'); });
    },
    customCopy() {
      this.confirmAction('استبدال بيانات الوضع المخصص بنسخة جديدة من الوضع الافتراضي (الخطة والنصاب والجدول وعدد الحصص)؟',
        async () => { if (await this.run('customMode', { op: 'copy' }, 'تم النسخ من الوضع الافتراضي')) this.setPlanMode('custom'); });
    },
    /** تطبيق خطة المخصص على الافتراضي (المخصص أساس + ما يزيد في الافتراضي من مواد وحصص) */
    async customToDefault() {
      if (this.ttDirty) return this.notify('احفظ تعديلات الجدول أو تراجع عنها أولاً', 'error');
      this.loading = true;
      // معاينة فقط: تُحسب على الجهاز بنفس المحرك (تعمل بدون اتصال)
      const pv = this.localRun('customToDefault', { preview: true });
      this.loading = false;
      if (!pv || !pv.success) return this.notify((pv && pv.error) || 'تعذر الحساب', 'error');
      if (!pv.changed) return this.notify('خطة الافتراضي مطابقة للمخصص بالفعل (مع الإضافات)');
      this.confirmAction('تعديل خطة الوضع الافتراضي (اللي بيشوفها الكل): ' + pv.changed + ' خانة (فصل × مادة) تأخذ خطة المخصص'
        + (pv.extra ? '، ويُضاف إليها ' + pv.extra + ' حصة زائدة من الافتراضي لمعلميها' : '')
        + (pv.kept ? '، و' + pv.kept + ' مادة غير موجودة في المخصص تبقى كما هي' : '')
        + '. النصاب لا يتغير، والجدول الافتراضي يُطابَق تلقائياً (قد تحتاج «إكمال الناقص»). متابعة؟', async () => {
        const r = await this.run('customToDefault', {}, 'تم تطبيق خطة المخصص على الافتراضي');
        if (r && r.over && r.over.length) this.notify('تجاوز النصاب في الافتراضي: ' + r.over.slice(0, 6).join('، ') + (r.over.length > 6 ? '…' : ''), 'error');
      });
    },
    setCustomHome(v) { this.run('saveSettings', { values: { Custom_Home: v ? '1' : '' } }, v ? 'الرئيسية تعرض جدول المدرس من الوضع المخصص' : 'الرئيسية تعرض جدول المدرس من الوضع الافتراضي'); },
    /** عدد الحصص اليومية (العام ولكل فصل) والنصاب الافتراضي للوضع المعروض */
    openClassPeriods() {
      const cust = this.custom, m = this.classPeriodsMap, values = {};
      this.classes.forEach(c => { values[c.ID] = m[c.ID] ? String(m[c.ID]) : ''; });
      this.cpEdit = { show: true, custom: cust, values, periods: this.periodsOf(cust), quota: this.modeSetting('Default_Quota', '', cust), grade: '' };
    },
    cpGrades() { return [...new Set(this.classes.map(c => c.Grade || ''))]; },
    cpSetGrade(g, v) { this.classes.filter(c => (c.Grade || '') === g).forEach(c => { this.cpEdit.values[c.ID] = v === '' ? '' : String(v); }); },
    async saveClassPeriods() {
      const e = this.cpEdit, P = Math.floor(this.num(e.periods));
      if (!(P >= 1 && P <= 12)) return this.notify('عدد الحصص اليومية من 1 إلى 12', 'error');
      const cp = {};
      for (const id of Object.keys(e.values)) {
        const v = String(e.values[id] || '').trim();
        if (v === '') continue;
        const n = Math.floor(this.num(v));
        if (!(n >= 1 && n <= 12)) return this.notify('عدد حصص الفصل ' + this.className(id) + ' من 1 إلى 12', 'error');
        if (n < P) cp[id] = n;
      }
      const values = { Periods_Per_Day: P, Class_Periods: cp };
      if (e.custom) values.Default_Quota = e.quota === '' || e.quota === null ? '' : e.quota;
      const data = { values };
      if (e.custom) data._mode = 'custom';
      const go = async () => { if (await this.run('saveSettings', data, 'تم حفظ عدد الحصص' + (e.custom ? ' (الوضع المخصص)' : ''))) this.cpEdit.show = false; };
      const shrink = P < this.periodsOf(e.custom) || Object.keys(cp).some(id => cp[id] < this.classPeriods(id));
      if (shrink && (e.custom ? this.data.Timetable_X : this.data.Timetable).length) this.confirmAction('تقليل عدد الحصص يحذف من الجدول الحصص التي صارت خارج اليوم الدراسي. متابعة؟', go);
      else go();
    },
    get planA() { return this.custom ? this.data.Assignments_X : this.data.Assignments; },
    get planT() { return this.custom ? this.data.Timetable_X : this.data.Timetable; },
    /** النصاب في الوضع الحالي */
    quotaOf(t) { return t ? (this.custom ? t.Quota_X : t.Quota) : ''; },
    periodsOf(custom) { return Math.max(1, Math.min(12, parseInt(this.modeSetting('Periods_Per_Day', '7', custom), 10) || 7)); },
    get periodsPerDay() { return this.periodsOf(); },
    /** الوضع الافتراضي دائماً (لوحة الآن والاحتياط = الجدول الفعلي) */
    get basePeriods() { return this.periodsOf(false); },
    get basePeriodList() { return Array.from({ length: this.maxOf(false) }, (_, i) => i); },
    /** أكبر عدد حصص في يوم لوضع معين (مع أيام الحصص المختلفة) */
    maxOf(custom) { return Math.min(12, Math.max(this.periodsOf(custom), ...this.dayRulesOf(custom).map(r => r.n))); },
    /** عدد حصص كل فصل في اليوم (لو أقل من العام) في الوضع الحالي */
    get classPeriodsMap() { return parseJson(this.modeSetting('Class_Periods', ''), {}) || {}; },
    classPeriods(cid) { const n = parseInt(this.classPeriodsMap[cid], 10); return n >= 1 && n < this.periodsPerDay ? n : this.periodsPerDay; },
    /** قواعد الأيام (يوم بعدد حصص مختلف — ثابت أو يختاره التوليد) للوضع الحالي */
    dayRulesOf(custom) { const v = parseJson(this.modeSetting('Day_Rules', '', custom), []); return Array.isArray(v) ? v : []; },
    get dayRules() { return this.dayRulesOf(); },
    /** أيام القواعد التلقائية: من آخر توليد غير محفوظ وإلا المحفوظة */
    get dayAuto() { return this.ttDayAuto || parseJson(this.modeSetting('Day_Auto', ''), {}) || {}; },
    /** خطة الحصص لكل فصل في كل يوم (نفس دالة المحرك) */
    get dayPlan() {
      const key = [this.days.length, this.periodsPerDay, this.modeSetting('Class_Periods', ''), this.modeSetting('Day_Rules', ''), JSON.stringify(this.dayAuto)].join('§');
      const cls = rawOf_(this.data.Classes);
      if (DP_CACHE_.key === key && DP_CACHE_.cls === cls) return DP_CACHE_.v;
      DP_CACHE_.key = key; DP_CACHE_.cls = cls;
      return (DP_CACHE_.v = SchoolEngine.dayPlan({ days: this.days.length, periods: this.periodsPerDay, classPeriods: this.classPeriodsMap, rules: this.dayRules, auto: this.dayAuto, classes: this.data.Classes }));
    },
    /** عدد حصص الفصل في يوم معين */
    classDayP(cid, d) { const a = this.dayPlan.of[cid]; return a ? a[d] : this.periodsPerDay; },
    /** أكبر عدد حصص في أي يوم (عرض أعمدة الجدول) */
    get maxPeriods() { return this.dayPlan.max; },
    classSlots(cid) { let n = 0; for (let d = 0; d < this.days.length; d++) n += this.classDayP(cid, d); return n; },
    ruleText(r) {
      const n = r.n + ' حصص', who = r.g ? ' — ' + r.g : ' — المدرسة كلها';
      if (r.kind === 'fixed') return (this.days[r.day] || '؟') + ': ' + n + who;
      const ch = (this.dayAuto[r.id] || []).map(d => this.days[d]).filter(Boolean);
      return (r.count === 1 ? 'يوم يختاره' : r.count + ' أيام يختارها') + ' التوليد: ' + n + who + (ch.length ? ' (حالياً: ' + ch.join('، ') + ')' : ' (لم يُختر بعد)');
    },
    /** نافذة قواعد الأيام */
    openDayRules() {
      this.drEdit = { show: true, custom: this.custom, rules: this.dayRules.map(r => Object.assign({}, r)) };
    },
    drAdd(kind) {
      const used = new Set(this.drEdit.rules.map(r => r.id));
      let i = 1; while (used.has('R' + i)) i++;
      this.drEdit.rules.push(kind === 'auto' ? { id: 'R' + i, g: '', kind, n: Math.max(1, this.periodsPerDay - 1), count: 1 } : { id: 'R' + i, g: '', kind, day: this.days.length - 1, n: Math.max(1, this.periodsPerDay - 1) });
    },
    async saveDayRules() {
      const e = this.drEdit, rules = e.rules.map(r => Object.assign({}, r, { n: Math.floor(this.num(r.n)), day: r.kind === 'fixed' ? Math.floor(this.num(r.day)) : undefined, count: r.kind === 'auto' ? Math.floor(this.num(r.count)) : undefined }));
      const data = { values: { Day_Rules: rules } };
      if (e.custom) data._mode = 'custom';
      const go = async () => { if (await this.run('saveSettings', data, 'تم حفظ أيام الحصص المختلفة')) { this.drEdit.show = false; this.ttDayAuto = null; } };
      const before = this.dayRulesOf(e.custom), shrink = rules.some(r => r.n < this.periodsOf(e.custom)) && JSON.stringify(before) !== JSON.stringify(rules);
      if (shrink && (e.custom ? this.data.Timetable_X : this.data.Timetable).length) this.confirmAction('يوم بحصص أقل يحذف من الجدول المحفوظ الحصص التي صارت خارج اليوم. متابعة؟', go);
      else go();
    },
    /** الرئيسية: جدول المعلم من الوضع المخصص لو اختار المدير ذلك */
    /** خانة الجدول الفعلي (الافتراضي) لفصل */
    baseCell(cid, d, p) {
      const rows = this.data.Timetable;
      const m = memo_(rows, 'baseCell', () => {
        const o = {};
        rows.forEach(r => { o[r.Class_ID + '|' + this.num(r.Day) + '|' + this.num(r.Period)] = { classId: String(r.Class_ID), subjectId: String(r.Subject_ID), teacherId: String(r.Teacher_ID) }; });
        return o;
      });
      return m[cid + '|' + d + '|' + p];
    },
    get homeCustom() { return this.customOn && this.setting('Custom_Home', '') === '1'; },
    get homeIdx() {
      const rows = this.homeCustom ? this.data.Timetable_X : this.data.Timetable;
      return memo_(rows, 'homeIdx', () => {
        const o = {};
        rows.forEach(r => { const k = r.Teacher_ID + '|' + this.num(r.Day) + '|' + this.num(r.Period); (o[k] = o[k] || []).push({ classId: String(r.Class_ID), subjectId: String(r.Subject_ID), teacherId: String(r.Teacher_ID) }); });
        return o;
      });
    },
    get periodList() { return Array.from({ length: this.maxPeriods }, (_, i) => i); },
    get periodTimes() { return String(this.setting('Period_Times', '')).split(/[,،]/).map(s => s.trim()); },
    periodLabel(p) { return 'الحصة ' + (p + 1); },
    get absenceAlert() { return Math.max(1, parseInt(this.setting('Absence_Alert', '5'), 10) || 5); },
    /** الترم الحالي من الإعدادات (الافتراضي في الرصد والشهادات والامتحان الجديد) */
    get currentTerm() { const t = this.setting('Current_Term', ''); return this.terms.includes(t) ? t : (this.terms[0] || ''); },
    get terms() { return String(this.setting('Terms', 'الترم الأول,الترم الثاني')).split(/[,،]/).map(s => s.trim()).filter(Boolean); },
    get todayDayIndex() { return this.days.indexOf(JS_DAY_NAMES[new Date().getDay()]); },

    get classes() { const C = this.data.Classes; return memo_(C, 'sorted', () => C.slice().sort((a, b) => AR_COLLATOR_.compare(String(a.Grade + a.Name), String(b.Grade + b.Name)))); },
    get subjects() { const S = this.data.Subjects; return memo_(S, 'sorted', () => S.slice().sort(this.byName)); },
    get teachers() { const T = this.data.Teachers; return memo_(T, 'sorted', () => T.slice().sort(this.byName)); },
    get grades() {
      const C = this.data.Classes, S = this.data.Students;
      return memo_(C, 'grades', () => {
        const all = C.map(c => c.Grade).concat(S.filter(s => !s.Class_ID).map(s => s.Grade));
        return [...new Set(all.filter(Boolean))].sort((a, b) => (gradeRank(a) || 99) - (gradeRank(b) || 99) || AR_COLLATOR_.compare(String(a), String(b)));
      }, [S]);
    },
    /** فهرس ID ← صف لجدول (يُبنى مرة لكل نسخة من الجدول) */
    byId_(arr, id) { return memo_(arr, 'byId', () => { const m = new Map(); arr.forEach(r => { const k = String(r.ID); if (!m.has(k)) m.set(k, r); }); return m; }).get(String(id)); },
    /** صف الطالب: صف فصله، وإلا الصف المسجل له (طالب لم يوزع على فصل بعد) */
    studentGrade(s) { const c = s && s.Class_ID ? this.classById(s.Class_ID) : null; return (c && c.Grade) || (s && s.Grade) || ''; },
    classById(id) { return this.byId_(this.data.Classes, id); },
    className(id) { const c = this.classById(id); return c ? c.Name : (id ? '؟' : '-'); },
    subjectById(id) { return this.byId_(this.data.Subjects, id); },
    subjectName(id) { const s = this.subjectById(id); return s ? s.Name : '؟'; },
    subjectColor(id) { const s = this.subjectById(id); if (s && s.Color) return s.Color; const i = this.data.Subjects.indexOf(s); return SUBJECT_COLORS[(i < 0 ? 0 : i) % SUBJECT_COLORS.length]; },
    /** التخصصات مفصولة بفاصلة: المعلم قد يدرّس أكثر من مادة */
    specList(v) { return String(v || '').split(/[،,]/).map(x => x.trim()).filter(Boolean); },
    hasSpec(t, subjectName) { return this.specList(t && t.Specialty).some(x => nameKey(x) === nameKey(subjectName)); },
    toggleSpec(name) {
      const l = this.specList(this.tchForm.Specialty);
      const i = l.findIndex(x => nameKey(x) === nameKey(name));
      if (i >= 0) l.splice(i, 1); else l.push(name);
      this.tchForm.Specialty = l.join('، ');
    },
    /** في خطة الحصص: معلمو المادة أولاً ثم الباقي */
    get asgTeacherGroups() {
      const sub = this.subjectById(this.asgForm.Subject_ID);
      if (!sub) return [{ label: '', list: this.teachers }];
      const spec = this.teachers.filter(t => this.hasSpec(t, sub.Name));
      const rest = this.teachers.filter(t => !this.hasSpec(t, sub.Name));
      return spec.length ? [{ label: 'متخصصون في ' + sub.Name, list: spec }, { label: 'معلمون آخرون', list: rest }] : [{ label: '', list: this.teachers }];
    },
    teacherById(id) { return this.byId_(this.data.Teachers, id); },
    teacherName(id) { const t = this.teacherById(id); return t ? t.Name : (id ? '؟' : '-'); },
    studentById(id) { return this.byId_(this.data.Students, id); },
    /** طلاب الفصل مرتبين بالاسم (نسخة جديدة في كل استدعاء حتى لا يغيّر أحد الترتيب المحفوظ) */
    classStudents(classId, all) {
      const S = this.data.Students;
      const g = memo_(S, all ? 'byClassAll' : 'byClass', () => {
        const m = new Map();
        S.forEach(s => { if (!all && INACTIVE[s.Status]) return; const k = String(s.Class_ID); if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
        m.forEach(l => l.sort(this.byName));
        return m;
      });
      return (g.get(String(classId)) || []).slice();
    },
    get activeStudents() { const S = this.data.Students; return memo_(S, 'active', () => S.filter(s => !INACTIVE[s.Status])).slice(); },
    loads_() {
      const A = this.planA;
      return memo_(A, 'loads', () => {
        const t = {}, c = {};
        A.forEach(a => { const n = this.num(a.Periods); t[a.Teacher_ID] = (t[a.Teacher_ID] || 0) + n; c[a.Class_ID] = (c[a.Class_ID] || 0) + n; });
        return { t, c };
      });
    },
    teacherLoad(id) { return this.loads_().t[String(id)] || 0; },
    classLoad(id) { return this.loads_().c[String(id)] || 0; },
    get totalSlots() { return this.dayPlan.school.reduce((a, b) => a + b, 0); },

    /* ================= الرئيسية ================= */
    get todayAtt() {
      const rows = this.data.Attendance.filter(r => r.Kind !== 'معلمين' && r.Date === this.today());
      const present = rows.reduce((s, r) => s + this.num(r.Present), 0);
      const total = rows.reduce((s, r) => s + this.num(r.Present) + this.num(r.Absent) + this.num(r.Excused), 0);
      const absent = rows.reduce((s, r) => s + this.num(r.Absent), 0);
      return { present, total, absent, classes: rows.length, rate: this.pct(present, total) };
    },
    get missingClasses() {
      const done = new Set(this.data.Attendance.filter(r => r.Kind !== 'معلمين' && r.Date === this.today()).map(r => String(r.Class_ID)));
      return this.classes.filter(c => !done.has(String(c.ID)));
    },
    /** بداية كل حصة بالدقائق من "مواعيد الحصص" (8:00, 8:45 ... 1:15 تُفهم بعد الظهر) */
    get periodStarts() {
      let last = -1;
      return this.periodList.map(p => {
        const m = /^(\d{1,2})[:.](\d{2})/.exec(this.periodTimes[p] || '');
        if (!m) return null;
        let v = +m[1] * 60 + +m[2];
        if (last >= 0 && v <= last && v + 720 > last) v += 720;
        last = v;
        return v;
      });
    },
    /** اليوم الدراسي المعروض: اليوم، أو أقرب يوم دراسة قادم لو اليوم إجازة */
    get schoolDay() {
      if (!this.days.length) return null;
      const now = new Date(this.clock);
      for (let i = 0; i < 7; i++) {
        const d = this.days.indexOf(JS_DAY_NAMES[(now.getDay() + i) % 7]);
        if (d >= 0) return { d, isToday: i === 0, label: i === 0 ? 'اليوم' : i === 1 ? 'غداً' : 'يوم ' + this.days[d] };
      }
      return null;
    },
    /** الحصة الجارية الآن حسب المواعيد: -1 قبل اليوم الدراسي، periodsPerDay بعده، null لو المواعيد غير مكتوبة */
    get currentPeriod() {
      const st = this.periodStarts;
      if (!st.some(x => x !== null)) return null;
      const now = new Date(this.clock), mins = now.getHours() * 60 + now.getMinutes();
      const first = st.find(x => x !== null);
      if (mins < first) return -1;
      for (let p = st.length - 1; p >= 0; p--) {
        if (st[p] === null || mins < st[p]) continue;
        const end = st[p + 1] !== null && st[p + 1] !== undefined ? st[p + 1] : st[p] + 45;
        return mins < end ? p : p === st.length - 1 ? st.length : p;
      }
      return null;
    },
    /** لوحة المدير: كل الفصول في حصة واحدة (الحالية تلقائياً، مع السابقة والتالية) */
    get nowBoard() {
      const sd = this.schoolDay;
      if (!sd || !this.classes.length || !this.data.Timetable.length) return null;
      const cur = sd.isToday ? this.currentPeriod : null;
      const n = this.maxOf(false);
      const autoP = cur === null || cur < 0 ? 0 : Math.min(cur, n - 1);
      const d = this.nowSel.d === null ? sd.d : this.nowSel.d;
      const p = this.nowSel.p === null ? autoP : this.nowSel.p;
      const isAuto = this.nowSel.p === null && this.nowSel.d === null;
      let status = '';
      if (d === sd.d && sd.isToday && cur !== null) status = p === cur ? 'الآن' : p < cur ? 'انتهت' : cur < 0 && p === 0 ? 'لم يبدأ اليوم الدراسي بعد' : 'لم تبدأ';
      if (cur !== null && cur >= n && d === sd.d && sd.isToday) status = 'انتهى اليوم الدراسي';
      const busy = new Set();
      const rows = this.classes.map(c => { const e = this.baseCell(c.ID, d, p); if (e) busy.add(String(e.teacherId)); return { c, e }; });
      const free = this.teachers.filter(t => !busy.has(String(t.ID)) && this.teacherLoad(t.ID) > 0);
      return { d, p, day: this.days[d], dayLabel: d === sd.d ? sd.label : 'يوم ' + this.days[d], time: this.periodTimes[p] || '', status, isAuto, rows,
        filled: rows.filter(r => r.e).length, free, hasPrev: d > 0 || p > 0, hasNext: d < this.days.length - 1 || p < n - 1 };
    },
    moveNow(step) {
      const b = this.nowBoard; if (!b) return;
      let d = b.d, p = b.p + step;
      if (p < 0) { if (d === 0) return; d--; p = this.maxOf(false) - 1; }
      if (p >= this.maxOf(false)) { if (d >= this.days.length - 1) return; d++; p = 0; }
      this.nowSel = { d, p };
    },
    /** جدول المعلم المسجل: اليوم، أو أقرب يوم دراسة قادم لو اليوم إجازة */
    /** الحصة الحالية أو القادمة للمعلم (آمن أثناء الخروج) */
    get myNow() { const m = this.myDay; return (m && (m.current || m.next)) || { e: {}, p: 0, none: true }; },
    get myDay() {
      const tid = this.user.teacherId;
      if (!tid || !this.days.length) return null;
      const sd = this.schoolDay;
      if (!sd) return null;
      const now = new Date(this.clock), d = sd.d, label = sd.label, isToday = sd.isToday;
      const mins = now.getHours() * 60 + now.getMinutes(), st = this.periodStarts;
      const hp = this.maxOf(this.homeCustom), idx = this.homeIdx;
      const rows = Array.from({ length: hp }, (_, p) => p).map(p => ({ p, e: (idx[tid + '|' + d + '|' + p] || [])[0], time: this.periodTimes[p] || '', state: '' }));
      let lastP = -1;
      rows.forEach(r => { if (r.e) lastP = r.p; });
      const busy = rows.filter(r => r.e);
      if (isToday && st.some(x => x !== null)) {
        rows.forEach(r => {
          const a = st[r.p]; if (a === null) return;
          const b = st[r.p + 1] !== null && st[r.p + 1] !== undefined ? st[r.p + 1] : a + 45;
          r.state = mins >= b ? 'done' : mins >= a ? 'now' : '';
        });
        const next = rows.find(r => r.e && r.state === '');
        if (next) next.state = 'next';
      }
      // عرض الحصص حتى آخر حصة للمعلم (الفراغ بينها يظهر "فراغ")
      return { label, day: this.days[d], isToday, rows: rows.filter(r => r.p <= lastP), count: busy.length,
        current: rows.find(r => r.state === 'now' && r.e), next: rows.find(r => r.state === 'next') };
    },
    get alertStudents() {
      const from = this.today().slice(0, 8) + '01';
      return this.activeStudents.map(s => ({ s, n: (this.idx.att[s.ID] || []).filter(x => x.code === 'غ' && x.date >= from).length }))
        .filter(x => x.n >= this.absenceAlert).sort((a, b) => b.n - a.n).slice(0, 20);
    },
    openMyWeek() { this.ttMode = 'teacher'; this.ttTeacher = this.user.teacherId; this.goTab('timetable'); },
    openAttFor(classId) { this.attForm.classId = classId; this.attForm.kind = 'طلاب'; this.attForm.date = this.today(); this.attView = 'take'; this.loadAttForm(); this.goTab('attendance'); },

    /* ================= الطلاب ================= */
    get filteredStudents() {
      const q = this.stuSearch.trim().toLowerCase();
      return this.data.Students.filter(s =>
        (!this.stuClass || (this.stuClass === '__none' ? !this.classById(s.Class_ID) : String(s.Class_ID) === this.stuClass)) &&
        (!this.stuStatus || (this.stuStatus === 'نشط' ? !INACTIVE[s.Status] : s.Status === this.stuStatus)) &&
        (!q || String(s.Name).toLowerCase().includes(q) || String(s.Code) === q || String(s.Guardian_Phone).includes(q))
      ).sort(this.byName);
    },
    studentAtt(id, from, to) {
      const st = this.studentById(id);
      const list = (this.idx.att[id] || []).filter(x => this.inRange(x.date, from, to)).sort((a, b) => b.date.localeCompare(a.date));
      const days = st ? (this.idx.classDays[st.Class_ID] || []).filter(d => this.inRange(d, from, to)).length : 0;
      const c = code => list.filter(x => x.code === code).length;
      return { absent: c('غ'), late: c('ت'), excused: c('ع'), escaped: c('ه'), permitted: c('إ'), days, list, rate: days ? Math.round((days - c('غ') - c('ع')) / days * 100) : 100 };
    },
    absCount(id) { return (this.idx.att[id] || []).filter(x => x.code === 'غ').length; },
    openStudentModal(s) {
      this.stuForm = s ? Object.assign({}, s, { Class_ID: this.classById(s.Class_ID) ? s.Class_ID : '', Grade: this.studentGrade(s) })
        : { Name: '', National_ID: '', Class_ID: this.stuClass && this.stuClass !== '__none' ? this.stuClass : (this.classes[0] ? this.classes[0].ID : ''), Grade: '', Gender: '', Birth_Date: '', Guardian_Name: '', Guardian_Phone: '', Address: '', Discount: 0, Status: 'نشط', Notes: '' };
      this.stuModal.show = true;
    },
    async saveStudent() {
      if (!String(this.stuForm.Name || '').trim()) return this.notify('أدخل اسم الطالب', 'error');
      if (!this.stuForm.Class_ID && !String(this.stuForm.Grade || '').trim()) return this.notify('اختر الفصل أو الصف', 'error');
      if (await this.run('saveStudent', this.stuForm, 'تم حفظ بيانات الطالب')) this.stuModal.show = false;
    },
    deleteStudent(s) {
      this.confirmAction('حذف الطالب "' + s.Name + '" نهائياً؟', async () => { if (await this.run('deleteStudent', { id: s.ID }, 'تم الحذف')) this.profile.show = false; });
    },
    openProfile(s) { this.profile = { show: true, id: s.ID }; },
    get profileStudent() { return this.studentById(this.profile.id) || {}; },
    openImport() { this.importModal = { show: true, Class_ID: this.stuClass || (this.classes[0] ? this.classes[0].ID : ''), text: '' }; },
    get importRows() {
      return String(this.importModal.text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
        const p = l.split(/\t|,|،/).map(x => x.trim());
        return { Name: p[0] || '', Guardian_Phone: p[1] || '', Guardian_Name: p[2] || '', Gender: p[3] || '' };
      }).filter(r => r.Name);
    },
    async doImport() {
      if (!this.importModal.Class_ID) return this.notify('اختر الفصل', 'error');
      const rows = this.importRows;
      if (!rows.length) return this.notify('الصق أسماء الطلاب أولاً', 'error');
      const res = await this.run('importStudents', { Class_ID: this.importModal.Class_ID, rows });
      if (res) { this.notify('تم استيراد ' + res.count + ' طالب'); this.importModal.show = false; }
    },
    studentExams(id, term) {
      const st = this.studentById(id);
      if (!st) return [];
      return this.data.Exams.filter(x => this.examOfStudent(x, st) && (!term || x.Term === term) && x._scores && x._scores[id] !== undefined)
        .sort((a, b) => String(b.Date).localeCompare(String(a.Date)));
    },

    /* ================= المالية: حسابات الطالب ================= */
    studentDue(s) {
      if (!s) return 0;
      // صف الطالب (من فصله أو المسجل له لو لم يوزع بعد)، وبند "1" = "الصف الأول"
      const grade = this.studentGrade(s), rank = gradeRank(grade);
      const total = this.data.FeePlans.filter(f => !f.Grade || f.Grade === grade || (rank && gradeRank(f.Grade) === rank)).reduce((a, f) => a + this.num(f.Amount), 0);
      return Math.max(0, total - this.num(s.Discount));
    },
    studentPaid(s) { return s ? (this.idx.paid[s.ID] || 0) : 0; },
    studentRemaining(s) { return this.studentDue(s) - this.studentPaid(s); },
    studentPayments(id) { return this.data.FeePayments.filter(p => String(p.Student_ID) === String(id)).sort((a, b) => b.Date.localeCompare(a.Date)); },

    /* ================= الحضور والغياب ================= */
    get attPeople() {
      if (this.attForm.kind === 'معلمين') return this.teachers.map(t => ({ id: t.ID, name: t.Name, sub: t.Specialty, phone: t.Phone }));
      return this.classStudents(this.attForm.classId).map(s => ({ id: s.ID, name: s.Name, sub: '#' + s.Code, phone: s.Guardian_Phone }));
    },
    attId() { return 'ATT-' + this.attForm.date + '-' + (this.attForm.kind === 'معلمين' ? 'TEACHERS' : this.attForm.classId); },
    get existingAtt() { const id = this.attId(); return this.data.Attendance.find(r => r.ID === id); },
    loadAttForm() { const ex = this.existingAtt; this.attMarks = Object.assign({}, ex ? ex._rec : {}); },
    setMark(id, code) { const m = Object.assign({}, this.attMarks); if (code) m[id] = code; else delete m[id]; this.attMarks = m; },
    markAll(code) { const m = {}; if (code) this.attPeople.forEach(p => { m[p.id] = code; }); this.attMarks = m; },
    get attCounts() {
      const ppl = this.attPeople, m = this.attMarks;
      const c = code => ppl.filter(p => (m[p.id] || '') === code).length;
      return { total: ppl.length, present: c(''), absent: c('غ'), late: c('ت'), excused: c('ع'), escaped: c('ه'), permitted: c('إ') };
    },
    shiftAttDate(n) { const d = new Date(this.attForm.date + 'T12:00:00'); d.setDate(d.getDate() + n); this.attForm.date = this.dateKey(d); this.loadAttForm(); },
    async saveAtt() {
      if (this.attForm.kind === 'طلاب' && !this.attForm.classId) return this.notify('اختر الفصل', 'error');
      if (!this.attPeople.length) return this.notify('لا يوجد أحد في القائمة', 'error');
      const records = {};
      const ids = new Set(this.attPeople.map(p => p.id));
      Object.keys(this.attMarks).forEach(k => { if (ids.has(k)) records[k] = this.attMarks[k]; });
      await this.run('saveAttendance', { Date: this.attForm.date, Kind: this.attForm.kind, Class_ID: this.attForm.kind === 'طلاب' ? this.attForm.classId : '', Records: records }, 'تم حفظ الحضور');
    },
    /** رسالة ولي الأمر حسب الحالة: غياب أو هروب أثناء اليوم */
    attMsg(code, name, date) { return code === 'ه' ? this.escapeMsg(name, date) : this.absenceMsg(name, date); },
    escapeMsg(name, date) { return 'السيد ولي أمر الطالب/ ' + name + '\nنحيطكم علماً بخروج الطالب من المدرسة دون إذن أثناء اليوم الدراسي يوم ' + this.dayName(date) + ' ' + date + '.\nبرجاء التواصل مع إدارة المدرسة.\n' + this.schoolName; },
    attChip(code) { return ATT_CHIP[code] || 'bg-slate-100 text-slate-600'; },
    setSyncMode(v) { this.syncMode = v; this.storageSet(SYNC_MODE_KEY, v); this.notify('تم حفظ طريقة المزامنة لهذا الجهاز'); },
    get attStatuses() { return this.attForm.kind === 'طلاب' ? ATT_STATUSES : ATT_STATUSES.filter(s => !s.studentsOnly); },
    absenceMsg(name, date) { return 'السيد ولي أمر الطالب/ ' + name + '\nنحيطكم علماً بغياب الطالب يوم ' + this.dayName(date) + ' ' + date + '.\n' + this.schoolName; },
    get repClassRows() {
      return this.classes.filter(c => !this.rep.classId || c.ID === this.rep.classId).map(c => {
        const rows = this.data.Attendance.filter(r => r.Kind !== 'معلمين' && String(r.Class_ID) === String(c.ID) && this.inRange(r.Date, this.rep.from, this.rep.to));
        const present = rows.reduce((s, r) => s + this.num(r.Present), 0);
        const absent = rows.reduce((s, r) => s + this.num(r.Absent), 0);
        const excused = rows.reduce((s, r) => s + this.num(r.Excused), 0);
        const escaped = rows.reduce((s, r) => s + this.num(r.Escaped), 0);
        const permitted = rows.reduce((s, r) => s + this.num(r.Permitted), 0);
        const late = rows.reduce((s, r) => s + this.num(r.Late), 0);
        return { c, days: rows.length, absent, excused, late, escaped, permitted, rate: this.pct(present, present + absent + excused) };
      });
    },
    get repStudents() {
      const list = this.rep.classId ? this.classStudents(this.rep.classId) : this.activeStudents;
      return list.map(s => ({ s, a: this.studentAtt(s.ID, this.rep.from, this.rep.to) }))
        .filter(x => x.a.absent || x.a.late || x.a.excused || x.a.escaped || x.a.permitted)
        .sort((x, y) => y.a.absent - x.a.absent || y.a.late - x.a.late).slice(0, 150);
    },
    /** تقرير الغياب بالأسماء: كل طالب غاب في الفترة (حسب الفصل) وعدد أيام غيابه وتواريخها */
    get repAbsentList() {
      const min = Math.max(1, parseInt(this.rep.minAbs, 10) || 1);
      const list = this.rep.classId ? this.classStudents(this.rep.classId) : this.activeStudents;
      return list.map(s => {
        const a = this.studentAtt(s.ID, this.rep.from, this.rep.to);
        return { s, n: a.absent, excused: a.excused, dates: a.list.filter(x => x.code === 'غ').map(x => x.date).sort() };
      }).filter(x => x.n >= min)
        .sort((x, y) => this.className(x.s.Class_ID).localeCompare(this.className(y.s.Class_ID), 'ar', { numeric: true }) || y.n - x.n || this.byName(x.s, y.s));
    },
    get dailyAbsent() {
      const out = [];
      this.data.Attendance.filter(r => r.Kind !== 'معلمين' && r.Date === this.rep.day).forEach(r => {
        Object.keys(r._rec).forEach(id => { const s = this.studentById(id); if (s) out.push({ s, code: r._rec[id], classId: r.Class_ID }); });
      });
      return out.sort((a, b) => this.className(a.classId).localeCompare(this.className(b.classId), 'ar') || this.byName(a.s, b.s));
    },
    get repTeachers() {
      return this.teachers.map(t => {
        const list = (this.idx.teacherAtt[t.ID] || []).filter(x => this.inRange(x.date, this.rep.from, this.rep.to));
        const c = code => list.filter(x => x.code === code).length;
        return { t, absent: c('غ'), late: c('ت'), excused: c('ع'), permitted: c('إ') };
      }).filter(x => x.absent || x.late || x.excused || x.permitted);
    },

    /* ================= الجدول الدراسي ================= */
    loadTT() {
      // الخطة هي المرجع: لو تغيّر معلم البند تُعرض الخانة بمعلمه الحالي (والمحرك يحفظ ذلك مع أي تعديل للخطة)
      this.tt = this.planT.map(r => {
        const e = { classId: String(r.Class_ID), day: this.num(r.Day), period: this.num(r.Period), subjectId: String(r.Subject_ID), teacherId: String(r.Teacher_ID), assignmentId: String(r.Assignment_ID), locked: r.Locked === 'نعم' };
        const a = this.byId_(this.planA, e.assignmentId);
        if (a && !this.isVacant(a) && String(a.Class_ID) === e.classId) { e.teacherId = String(a.Teacher_ID); e.subjectId = String(a.Subject_ID); }
        return e;
      });
      this.ttDirty = false; this.swapFrom = null; this.ttDayAuto = null; this.ttStarBalance = null;
      this.reindexTT();
    },
    /** فهرسة الجدول + فحص كل خانة: تعارضات المعلم/الفصل، عدم التواجد، الحدود اليومية، وتطابقها مع الخطة */
    reindexTT() {
      const c = {}, t = {}, iss = new WeakMap(), D = this.days.length;
      const add = (e, code) => { const r = rawOf_(e), l = iss.get(r); if (!l) iss.set(r, [code]); else if (l.indexOf(code) < 0) l.push(code); };
      const used = {}, dayA = {}, dayT = {};
      // المثبتة ثم الأقدم أولاً (نفس ترتيب المحرك عند الحفظ): الزيادة والتكرار يُحسبان على الأحدث
      const list = rawOf_(this.tt).slice().sort((x, y) => (y.locked ? 1 : 0) - (x.locked ? 1 : 0) || x.day - y.day || x.period - y.period);
      list.forEach(e => {
        const kc = e.classId + '|' + e.day + '|' + e.period;
        if (c[kc]) add(e, 'class'); else c[kc] = e;
        const kt = e.teacherId + '|' + e.day + '|' + e.period;
        (t[kt] = t[kt] || []).push(e);
        if (e.day < 0 || e.day >= D || e.period < 0 || e.period >= this.classDayP(e.classId, e.day)) add(e, 'range');
        const a = this.byId_(this.planA, e.assignmentId);
        if (!a || String(a.Class_ID) !== e.classId) add(e, 'orphan');
        else if (this.isVacant(a)) add(e, 'vacant');
        else {
          used[a.ID] = (used[a.ID] || 0) + 1;
          if (used[a.ID] > this.num(a.Periods)) add(e, 'extra');
          const ka = a.ID + '|' + e.day;
          dayA[ka] = (dayA[ka] || 0) + 1;
          if (this.num(a.Max_Per_Day) && dayA[ka] > this.num(a.Max_Per_Day)) add(e, 'aday');
        }
        const tch = this.teacherById(e.teacherId);
        if (tch) {
          const kd = e.teacherId + '|' + e.day;
          dayT[kd] = (dayT[kd] || 0) + 1;
          if (this.num(tch.Max_Per_Day) && dayT[kd] > this.num(tch.Max_Per_Day)) add(e, 'tday');
          if (tch._unav && tch._unav.indexOf(e.day + '-' + e.period) >= 0) add(e, 'unav');
        }
      });
      Object.keys(t).forEach(k => { if (t[k].length > 1) t[k].forEach(e => add(e, 'teacher')); });
      // قاعدة الأولوية ★ (إلزامية): في يوم الفصل لا تأتي مادة نجمة بعد مادة عادية — تُعلَّم الخانتان
      if (this.priorityActive) {
        const byCD = {};
        list.forEach(e => { (byCD[e.classId + '|' + e.day] = byCD[e.classId + '|' + e.day] || []).push(e); });
        Object.values(byCD).forEach(l => {
          let minNormal = Infinity, maxPr = -1;
          l.forEach(e => { if (this.isPriority(e.subjectId)) maxPr = Math.max(maxPr, e.period); else minNormal = Math.min(minNormal, e.period); });
          // الجدول مولَّد بخيار «كسر النجمة لتوازن الأيام»: المخالفة تنبيه (برتقالي) وليست تعارضاً
          const k = this.starBalanceOn ? 'prioBal' : 'prio';
          if (maxPr > minNormal) l.forEach(e => { const pr = this.isPriority(e.subjectId); if (pr ? e.period > minNormal : e.period < maxPr) add(e, k); });
        });
      }
      this.ttIndex = { c, t, iss, v: (this.ttIndex.v || 0) + 1 };
    },
    cellAt(classId, d, p) { return this.ttIndex.c[classId + '|' + d + '|' + p]; },
    teacherCells(tid, d, p) { return this.ttIndex.t[tid + '|' + d + '|' + p] || []; },
    cellIssues(e) { return e ? (this.ttIndex.iss.get(rawOf_(e)) || []) : []; },
    /** تعارض حقيقي (أحمر) */
    isConflict(e) { return this.cellIssues(e).some(k => TT_HARD_[k]); },
    /** تجاوز حد يومي فقط (برتقالي) */
    isTTWarn(e) { const l = this.cellIssues(e); return l.length > 0 && !l.some(k => TT_HARD_[k]); },
    cellIssueTexts(e) {
      return this.cellIssues(e).map(k => {
        if (k === 'teacher') {
          const others = [...new Set(this.teacherCells(e.teacherId, e.day, e.period).filter(x => x.classId !== e.classId).map(x => this.className(x.classId)))];
          return TT_ISSUE_TEXT_.teacher + (others.length ? ' (' + others.join('، ') + ')' : '');
        }
        return TT_ISSUE_TEXT_[k];
      });
    },
    get ttIssueCounts() {
      const n = {};
      rawOf_(this.tt).forEach(e => this.cellIssues(e).forEach(k => { n[k] = (n[k] || 0) + 1; }));
      return n;
    },
    get ttConflicts() { return this.tt.filter(e => this.isConflict(e)).length; },
    /** تعارضات يعالجها «إصلاح تلقائي» (كل الأحمر عدا قاعدة الأولوية ★ التي تُحل بإعادة التوليد) */
    get ttConflictsFixable() { return this.tt.filter(e => this.cellIssues(e).some(k => TT_HARD_[k] && k !== 'prio')).length; },
    get ttWarnings() { return this.tt.filter(e => this.isTTWarn(e)).length; },
    get ttIssueList() { const n = this.ttIssueCounts; return Object.keys(TT_ISSUE_TEXT_).filter(k => n[k]).map(k => ({ k, n: n[k], text: TT_ISSUE_TEXT_[k], hard: !!TT_HARD_[k] })); },
    placedCount(asgId) {
      const m = memo_(this.tt, 'placed', () => { const o = {}; this.tt.forEach(e => { o[e.assignmentId] = (o[e.assignmentId] || 0) + 1; }); return o; });
      return m[String(asgId)] || 0;
    },
    /** بند خطة بدون معلم = حصص «يحتاج مدرس» */
    isVacant(a) { return !!a && !String(a.Teacher_ID == null ? '' : a.Teacher_ID).trim(); },
    classAssignments(classId) { return this.planA.filter(a => String(a.Class_ID) === String(classId)).sort((a, b) => this.subjectName(a.Subject_ID).localeCompare(this.subjectName(b.Subject_ID), 'ar')); },
    get ttMissing() {
      return this.planA.filter(a => !this.isVacant(a)).map(a => ({ a, n: this.num(a.Periods) - this.placedCount(a.ID) })).filter(x => x.n > 0);
    },
    get ttMissingTotal() { return this.ttMissing.reduce((s, x) => s + x.n, 0); },
    get ttRequired() { return this.planA.filter(a => !this.isVacant(a)).reduce((s, a) => s + this.num(a.Periods), 0); },
    get ttVacantPeriods() { return this.planA.filter(a => this.isVacant(a)).reduce((s, a) => s + this.num(a.Periods), 0); },
    teacherWeek(tid) {
      const m = memo_(this.tt, 'perTeacher', () => { const o = {}; this.tt.forEach(e => { o[e.teacherId] = (o[e.teacherId] || 0) + 1; }); return o; });
      return m[String(tid)] || 0;
    },
    clickCell(classId, d, p) {
      if (!this.can('timetable', 'e') || p >= this.classDayP(classId, d)) return;
      if (this.swapFrom) {
        const a = this.swapFrom; this.swapFrom = null;
        if (a.classId !== classId) return this.notify('التبديل يكون داخل نفس الفصل فقط', 'error');
        if (a.day === d && a.period === p) return;
        this.swapCells(classId, a.day, a.period, d, p);
        return;
      }
      this.cellModal = { show: true, classId, day: d, period: p };
    },
    clickTeacherCell(tid, d, p) {
      const e = this.teacherCells(tid, d, p)[0];
      if (!this.can('timetable', 'e') || !e) return;
      this.ttMode = 'class'; this.ttClass = e.classId;
      this.cellModal = { show: true, classId: e.classId, day: d, period: p };
    },
    get cellEntry() { return this.cellAt(this.cellModal.classId, this.cellModal.day, this.cellModal.period); },
    /** حالة كل اختيار في نافذة الخانة: مشغول/غير متاح/مكتمل/الحد اليومي */
    cellOptionState(a) {
      const { classId, day, period } = this.cellModal;
      const cur = this.cellEntry, same = cur && cur.assignmentId === String(a.ID);
      if (this.isVacant(a)) return { vacant: true, busy: '', unav: false, remaining: 0, full: true, dayFull: false, block: 'يحتاج مدرس' };
      const busy = this.teacherCells(a.Teacher_ID, day, period).filter(e => e.classId !== classId);
      const t = this.teacherById(a.Teacher_ID);
      const unav = !!(t && t._unav && t._unav.indexOf(day + '-' + period) >= 0);
      const remaining = this.num(a.Periods) - this.placedCount(a.ID);
      const tDay = this.tt.filter(e => e.teacherId === String(a.Teacher_ID) && e.day === day && !(e.classId === classId && e.period === period)).length;
      const aDay = this.tt.filter(e => e.assignmentId === String(a.ID) && e.day === day && !(e.classId === classId && e.period === period)).length;
      const dayFull = (this.num(t && t.Max_Per_Day) && tDay >= this.num(t.Max_Per_Day)) || (this.num(a.Max_Per_Day) && aDay >= this.num(a.Max_Per_Day));
      const busyName = busy.length ? this.className(busy[0].classId) : '';
      // قاعدة الأولوية ★: النجمة لا توضع بعد مادة عادية، والعادية لا توضع قبل مادة نجمة (في يوم الفصل)
      let prBlock = '';
      if (!same && this.priorityActive) {
        const pr = this.isPriority(a.Subject_ID), dayCells = this.tt.filter(e => e.classId === classId && e.day === day && e.period !== period);
        const bad = pr ? dayCells.find(e => e.period < period && !this.isPriority(e.subjectId)) : dayCells.find(e => e.period > period && this.isPriority(e.subjectId));
        if (bad) prBlock = 'قاعدة الأولوية ★: ' + this.subjectName(a.Subject_ID) + (pr ? ' لا توضع بعد ' : ' لا توضع قبل ') + this.subjectName(bad.subjectId) + ' (الحصة ' + (bad.period + 1) + ')';
      }
      const block = same ? '' : busyName ? 'المعلم ' + this.teacherName(a.Teacher_ID) + ' عنده حصة في ' + busyName + ' في نفس الوقت'
        : unav ? 'المعلم ' + this.teacherName(a.Teacher_ID) + ' غير متاح في هذا الوقت'
        : remaining <= 0 ? 'المادة استوفت حصصها في الخطة (' + a.Periods + '). فرّغ خانة أخرى لها أو استخدم التبديل.' : prBlock;
      return { vacant: false, busy: busyName, unav, remaining, full: remaining <= 0, dayFull: !!dayFull, block };
    },
    setCell(a) {
      const { classId, day, period } = this.cellModal;
      if (a) {
        const st = this.cellOptionState(a);
        if (st.block) return this.notify(st.block, 'error');
      }
      const next = this.tt.filter(e => !(e.classId === classId && e.day === day && e.period === period));
      if (a) next.push({ classId, day, period, subjectId: String(a.Subject_ID), teacherId: String(a.Teacher_ID), assignmentId: String(a.ID), locked: false });
      this.tt = next;
      this.ttDirty = true; this.reindexTT();
      this.cellModal.show = false;
      const e = a && this.cellAt(classId, day, period);
      if (e && this.isTTWarn(e)) this.notify('تنبيه: ' + this.cellIssueTexts(e).join(' — '), 'error');
    },
    toggleLock() {
      const e = this.cellEntry; if (!e) return;
      e.locked = !e.locked; this.tt = this.tt.slice(); this.ttDirty = true; this.reindexTT();
    },
    startSwap() { const { classId, day, period } = this.cellModal; this.swapFrom = { classId, day, period }; this.cellModal.show = false; this.notify('اختر الحصة التي تريد التبديل معها'); },
    /** تبديل/نقل داخل الفصل: يُرفض لو أنشأ تعارضاً جديداً للمعلم، ولا يحرّك حصة مثبتة */
    swapCells(classId, d1, p1, d2, p2) {
      const a = this.cellAt(classId, d1, p1), b = this.cellAt(classId, d2, p2);
      if ((a && a.locked) || (b && b.locked)) return this.notify('ألغِ تثبيت الحصة أولاً قبل نقلها', 'error');
      // كسر النجمة المسموح (prioBal) يخص التوليد فقط لأنه يقلل فرق الأيام — التبديل اليدوي لا ينشئ كسراً جديداً
      const blocks = k => TT_HARD_[k] || k === 'prioBal';
      const hardOf = e => (e ? this.cellIssues(e).filter(blocks) : []);
      const before = new Set([...hardOf(a), ...hardOf(b)]);
      const starFlags = () => this.tt.filter(e => e.classId === classId && this.cellIssues(e).some(k => k === 'prio' || k === 'prioBal')).length;
      const flags0 = starFlags();
      const move = (x, d, p) => { if (x) { x.day = d; x.period = p; } };
      move(a, d2, p2); move(b, d1, p1);
      this.tt = this.tt.slice(); this.reindexTT();
      const fresh = [...hardOf(a), ...hardOf(b)].filter(k => !before.has(k));
      const isStar = k => k === 'prio' || k === 'prioBal', other = fresh.filter(k => !isStar(k));
      const starNew = fresh.some(isStar) || starFlags() > flags0;
      if (other.length || starNew) {
        const why = [a, b].filter(Boolean).flatMap(x => this.cellIssueTexts(x).filter((t, i) => other.indexOf(this.cellIssues(x)[i]) >= 0));
        move(a, d1, p1); move(b, d2, p2);
        this.tt = this.tt.slice(); this.reindexTT();
        return this.notify('لم يتم التبديل: ' + (why[0] || (starNew ? TT_ISSUE_TEXT_.prio : 'ينشئ تعارضاً')), 'error');
      }
      this.ttDirty = true;
      const warn = [a, b].filter(Boolean).flatMap(x => (this.isTTWarn(x) ? this.cellIssueTexts(x) : []))[0];
      this.notify(warn ? 'تم التبديل (تنبيه باللون البرتقالي: ' + warn + ')' : 'تم التبديل', warn ? 'error' : 'ok');
    },
    clearTT() {
      this.confirmAction('مسح الجدول الحالي (ما عدا الحصص المثبتة)؟ لن يُحفظ إلا بعد الضغط على حفظ.', () => {
        this.tt = this.tt.filter(e => e.locked); this.ttDirty = true; this.reindexTT();
      });
    },
    /**
     * إصلاح تلقائي: حذف الخانات المخالفة للخطة (محذوفة/«يحتاج مدرس»/زائدة/مكررة/خارج الأيام والحصص)
     * وحل تعارضات المعلم بإبقاء خانة واحدة (المثبتة أولاً) وتفريغ الباقي — ثم يمكن «إكمال الناقص».
     */
    fixTT() {
      const drop = new Set();
      rawOf_(this.tt).forEach(e => { if (this.cellIssues(e).some(k => TT_FIX_[k])) drop.add(e); });
      Object.values(this.ttIndex.t).forEach(list => {
        const live = list.filter(e => !drop.has(rawOf_(e)));
        if (live.length < 2) return;
        live.slice().sort((x, y) => (y.locked ? 1 : 0) - (x.locked ? 1 : 0)).slice(1).forEach(e => { if (!e.locked) drop.add(rawOf_(e)); });
      });
      rawOf_(this.tt).forEach(e => { if (!e.locked && this.cellIssues(e).indexOf('unav') >= 0) drop.add(e); });
      if (!drop.size) return this.notify('لا توجد خانات تحتاج إصلاحاً تلقائياً');
      this.tt = this.tt.filter(e => !drop.has(rawOf_(e)));
      this.ttDirty = true; this.swapFrom = null; this.reindexTT();
      const left = this.ttConflictsFixable;
      this.notify('تم تفريغ ' + drop.size + ' خانة مخالفة' + (this.ttMissingTotal ? ' — استخدم «إكمال الناقص» لتوزيع ' + this.ttMissingTotal + ' حصة' : '') + (left ? ' — بقي ' + left + ' تعارض في حصص مثبتة' : ''), left ? 'error' : 'ok');
    },
    /** فحص مسبق قبل التوليد: فصول حصصها أكبر من خانات الأسبوع */
    get ttOverloaded() {
      const load = {};
      this.planA.forEach(a => { if (!this.isVacant(a)) load[a.Class_ID] = (load[a.Class_ID] || 0) + this.num(a.Periods); });
      const list = this.classes.filter(c => (load[c.ID] || 0) > this.classSlots(c.ID)).map(c => ({ c, load: load[c.ID] }));
      const max = list.reduce((m, x) => Math.max(m, x.load), 0);
      return { list, need: max ? Math.ceil(max / Math.max(1, this.days.length)) : 0 };
    },
    openGenerate(mode) { this.genModal = { show: true, mode: mode || 'full', keepLocked: true, thorough: false, starBalance: this.starBalanceOn, result: null }; },
    /** تشغيل المولّد في الخلفية (Web Worker) حتى لا تتجمد الشاشة؛ وإن تعذر يعمل مباشرة */
    runScheduler_(input) {
      const direct = () => window.SchoolScheduler.generate(input);
      return new Promise((resolve, reject) => {
        let w, url;
        try {
          const src = new URL('scheduler.js', location.href).href;
          url = URL.createObjectURL(new Blob(['importScripts(' + JSON.stringify(src) + ');onmessage=function(e){try{postMessage({ok:self.SchoolScheduler.generate(e.data)})}catch(x){postMessage({err:String(x&&x.message||x)})}}'], { type: 'text/javascript' }));
          w = new Worker(url);
        } catch (e) { try { return resolve(direct()); } catch (x) { return reject(x); } }
        const done = () => { try { w.terminate(); URL.revokeObjectURL(url); } catch (e) { /* */ } };
        w.onmessage = e => { done(); if (e.data && e.data.err) reject(new Error(e.data.err)); else resolve(e.data.ok); };
        w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); done(); try { resolve(direct()); } catch (x) { reject(x); } };
        w.postMessage(input);
      });
    },
    runGenerate() {
      if (!window.SchoolScheduler) return this.notify('تعذر تحميل محرك الجدول', 'error');
      if (!this.ttRequired) return this.notify('أضف خطة الحصص أولاً (المواد والمعلمين وعدد الحصص لكل فصل)', 'error');
      const fill = this.genModal.mode === 'fill';
      if (fill && this.ttConflictsFixable) return this.notify('أصلح التعارضات أولاً (زر «إصلاح») ثم أكمل الناقص', 'error');
      if (fill && this.ttConflicts) return this.notify('الجدول الحالي يخالف قاعدة الأولوية ★ — استخدم «توليد كامل» بدل إكمال الناقص', 'error');
      this.loading = true;
      setTimeout(async () => {
        try {
          const D = this.days.length, P = this.periodsPerDay;
          // القواعد الثابتة تدخل في حصص كل يوم؛ القواعد التلقائية يختار التوليد أيامها (الصف يغلب المدرسة)
          // «إكمال الناقص» يحافظ على الأيام المختارة سابقاً (لا يعيد اختيارها)
          const keepDays = fill && this.dayRules.every(r => r.kind === 'fixed' || (this.dayAuto[r.id] || []).length);
          const fixedPlan = keepDays ? this.dayPlan : SchoolEngine.dayPlan({ days: D, periods: P, classPeriods: this.classPeriodsMap, rules: this.dayRules.filter(r => r.kind === 'fixed'), auto: {}, classes: this.data.Classes });
          const autoRules = keepDays ? [] : this.dayRules.filter(r => r.kind === 'auto');
          const range = sid => { const m = /^(\d+)-(\d+)$/.exec(String((this.byId_(this.data.Subjects, sid) || {}).Period_Range || '')); return m ? [+m[1] - 1, +m[2] - 1] : null; };
          // «إكمال الناقص»: كل الخانات الحالية تبقى مكانها ويُوزَّع الناقص فقط في الخانات الفارغة
          const keep = fill ? this.tt : (this.genModal.keepLocked ? this.tt.filter(e => e.locked) : []);
          const wasLocked = new Set(this.tt.filter(e => e.locked).map(e => e.classId + '|' + e.day + '|' + e.period));
          const input = {
            days: D, periods: Math.max(P, ...this.dayRules.map(r => r.n)),
            classes: this.data.Classes.map(c => ({ id: String(c.ID), name: c.Name, periods: this.classPeriods(c.ID), dayPeriods: fixedPlan.of[String(c.ID)] })),
            // قاعدة الصف بعد قاعدة المدرسة فتغلبها
            autoDays: autoRules.slice().sort((a, b) => (a.g ? 1 : 0) - (b.g ? 1 : 0)).map(r => ({ id: r.id, periods: r.n, count: r.count, classIds: r.g ? this.data.Classes.filter(c => String(c.Grade || '') === r.g).map(c => String(c.ID)) : [] })),
            teachers: this.data.Teachers.map(t => ({ id: String(t.ID), name: t.Name, maxPerDay: this.num(t.Max_Per_Day), unavailable: t._unav || [] })),
            // حصص «يحتاج مدرس» لا تدخل التوزيع: تبقى خاناتها فارغة
            assignments: this.planA.filter(a => !this.isVacant(a)).map(a => ({ id: String(a.ID), classId: String(a.Class_ID), teacherId: String(a.Teacher_ID), subjectId: String(a.Subject_ID), periods: this.num(a.Periods), maxPerDay: this.num(a.Max_Per_Day), label: this.subjectName(a.Subject_ID), priority: this.isPriority(a.Subject_ID), range: range(a.Subject_ID) })),
            locked: keep.filter(e => !this.cellIssues(e).some(k => TT_FIX_[k])).map(e => ({ classId: e.classId, day: e.day, period: e.period, assignmentId: e.assignmentId })),
            priorityFirst: this.priorityActive,
            // كسر قاعدة النجمة فقط لو قلّ فرق الحصص بين أيام الفصل (وبقدره)
            priorityBalance: this.priorityActive && !!this.genModal.starBalance,
            seed: Math.floor(Math.random() * 1e9),
            // قاعدة الأولوية ★ تحتاج بحثاً أطول (أقصى جهد)
            timeLimitMs: this.priorityActive ? (this.genModal.thorough ? 25000 : 8000) : (this.genModal.thorough ? 15000 : 4000)
          };
          const res = await this.runScheduler_(JSON.parse(JSON.stringify(input)));
          if (input.autoDays.length) {
            // أيام القواعد التلقائية التي اختارها التوليد (تُحفظ مع الجدول)
            const ch = {}; (res.chosenDays || []).forEach(x => { const r = input.autoDays[x.index]; if (r) ch[r.id] = x.days; });
            this.ttDayAuto = ch;
            res.dayText = input.autoDays.map(r => this.ruleText(Object.assign({}, autoRules.find(a => a.id === r.id))));
          }
          this.tt = res.placements.map(p => ({ classId: p.classId, day: p.day, period: p.period, subjectId: p.subjectId, teacherId: p.teacherId, assignmentId: p.assignmentId, locked: p.locked && wasLocked.has(p.classId + '|' + p.day + '|' + p.period) }));
          res.starBalance = input.priorityBalance;
          this.ttStarBalance = input.priorityBalance;
          this.ttDirty = true; this.swapFrom = null; this.reindexTT();
          res.lockedDropped = (res.warnings || []).filter(w => w.type === 'lockedDropped').length;
          this.genModal.result = res;
          this.notify(res.unplaced.length ? 'تم التوليد مع حصص لم توزع' : (fill ? 'تم إكمال الحصص الناقصة ✓' : 'تم توليد الجدول بنجاح ✓'), res.unplaced.length ? 'error' : 'ok');
        } catch (e) {
          this.notify('خطأ أثناء التوليد: ' + e.message, 'error');
        }
        this.loading = false;
      }, 60);
    },
    genErrorText(e) {
      const m = {
        classOverload: 'الفصل ' + e.name + ': ' + e.load + ' حصة أسبوعياً أكبر من خانات الأسبوع (' + e.slots + ' = ' + this.days.length + ' أيام × ' + (e.periods || this.periodsPerDay) + ' حصص). زِد «عدد الحصص اليومية» ' + (e.periods && e.periods < this.periodsPerDay ? 'للفصل' : (this.custom ? 'في الوضع المخصص' : 'في الإعدادات')) + ' إلى ' + Math.ceil(e.load / Math.max(1, this.days.length)) + ' أو قلّل حصص الفصل في الخطة.',
        teacherOverload: 'المعلم ' + e.name + ': ' + e.load + ' حصة أكبر من الخانات المتاحة له (' + e.slots + '). قلّل أوقات عدم تواجده أو انقل بعض حصصه لمعلم آخر.',
        teacherDayLimit: 'المعلم ' + e.name + ': ' + e.load + ' حصة أكبر من حده اليومي × عدد الأيام (' + e.slots + '). زِد حده اليومي من نافذة المعلم.',
        assignmentDayLimit: e.name + ': ' + e.load + ' حصة لا تكفيها الأيام مع الحد اليومي للمادة (' + e.slots + '). زِد «أقصى حصص في اليوم» للمادة في الخطة.'
      };
      return m[e.type] || e.type;
    },
    async saveTT() {
      const rows = this.tt.map(e => ({ Class_ID: e.classId, Day: e.day, Period: e.period, Subject_ID: e.subjectId, Teacher_ID: e.teacherId, Assignment_ID: e.assignmentId, Locked: e.locked }));
      const bad = this.ttConflicts;
      this.ttDirty = false;
      const data = { rows };
      if (this.ttDayAuto) data.DayAuto = this.ttDayAuto;
      if (this.ttStarBalance !== null) data.PriorityBalance = this.ttStarBalance ? '1' : '';
      const res = await this.run('saveTimetable', data, bad ? 'تم حفظ الجدول — يوجد ' + bad + ' تعارض (باللون الأحمر)' : 'تم حفظ الجدول');
      if (!res) this.ttDirty = true;
      else { this.ttDayAuto = null; this.ttStarBalance = null; }
    },
    openAsgModal(a) {
      this.asgForm = a ? Object.assign({}, a) : { Class_ID: this.asgClass, Subject_ID: '', Teacher_ID: '', Periods: 2, Max_Per_Day: 0, Notes: '' };
      this.asgModal.show = true;
    },
    async saveAsg() {
      const f = this.asgForm, vacant = this.isVacant(this.planA.find(a => a.ID === f.ID));
      if (!f.Class_ID || !f.Subject_ID || !f.Teacher_ID) return this.notify(vacant ? 'اختر المعلم الذي يأخذ هذه الحصص' : 'اختر الفصل والمادة والمعلم', 'error');
      const save = async split => {
        const res = await this.run('saveAssignment', Object.assign({}, f, split ? { Split: true } : {}), 'تم الحفظ');
        if (!res) return;
        this.asgModal.show = false;
        const r = res.result || res;
        if (r.vacant) this.notify((r.given ? 'تم: ' + r.given + ' حصة للمعلم، و' : 'تم تسجيل ') + r.vacant + ' حصة «يحتاج مدرس» لإكمال النصاب', 'error');
      };
      // النصاب: أولوية النصاب = المعلم يأخذ ما يسعه نصابه والباقي «يحتاج مدرس»، أولوية الخطة = تنبيه وتأكيد
      const t = this.teacherById(f.Teacher_ID), q = this.teacherQuota(t), p = Math.floor(this.num(f.Periods));
      const load = this.planA.filter(a => String(a.Teacher_ID) === String(f.Teacher_ID) && String(a.ID) !== String(vacant ? '' : f.ID || '')).reduce((n, a) => n + this.num(a.Periods), 0);
      if (q && load + p > q) {
        if (this.quotaFirst) {
          const room = Math.max(0, q - load);
          return this.confirmAction(room
            ? 'نصاب ' + t.Name + ' ' + q + ' ومعه ' + load + ': يتبقى له ' + room + ' حصة فقط. يُسند له ' + room + ' والباقي ' + (p - room) + ' حصة «يحتاج مدرس»؟'
            : t.Name + ' مكتمل النصاب (' + load + '/' + q + '). تُسجل ' + p + ' حصة «يحتاج مدرس» حتى تختار معلماً آخر؟', () => save(true));
        }
        return this.confirmAction(t.Name + ' سيصبح ' + (load + p) + ' حصة ونصابه ' + q + ' (زيادة ' + (load + p - q) + '). حفظ على أي حال؟', () => save(false));
      }
      await save(false);
    },
    /** مفتاح بند الخطة للحذف مع «تراجع» (الوضع المخصص نسخة بنفس الأرقام) */
    asgKey(a) { return 'asg:' + (this.custom ? 'x:' : '') + a.ID; },
    deleteAsg(a) { this.softDelete(this.asgKey(a), 'حُذفت ' + this.subjectName(a.Subject_ID) + ' من خطة ' + this.className(a.Class_ID), this.quietCall('deleteAssignment', { id: a.ID })); },
    async copyPlan(fromClassId) {
      const src = this.classAssignments(fromClassId).filter(a => !this.isVacant(a));
      const target = this.asgClass;
      if (!src.length || !target || fromClassId === target) return;
      const existing = new Set(this.classAssignments(target).map(a => String(a.Subject_ID)));
      const todo = src.filter(a => !existing.has(String(a.Subject_ID)));
      if (!todo.length) return this.notify('كل المواد موجودة بالفعل', 'error');
      this.loading = true;
      for (const a of todo) {
        const res = await this.write('saveAssignment', { Class_ID: target, Subject_ID: a.Subject_ID, Teacher_ID: a.Teacher_ID, Periods: a.Periods, Max_Per_Day: a.Max_Per_Day }, { quiet: true });
        if (!res || !res.success) { this.notify(res && res.error || 'خطأ', 'error'); break; }
        if (!res.pending) this.applyChanges(res);
      }
      this.loading = false;
      this.notify('تم نسخ الخطة. راجع المعلمين المسندين.');
      this.fetchData();
    },

    /* ================= الدرجات ================= */
    get filteredExams() {
      // درجات الكنترول (نصف العام / آخر العام) تُدار من الكنترول ولا تظهر هنا
      return this.data.Exams.filter(x => String(x.ID).indexOf('CTX_') !== 0 && (!this.exClass || String(x.Class_ID) === this.exClass) && (!this.exTerm || x.Term === this.exTerm) && (!this.exSubject || String(x.Subject_ID) === this.exSubject))
        .sort((a, b) => String(b.Date).localeCompare(String(a.Date)));
    },
    examById(id) { return this.data.Exams.find(x => x.ID === id); },
    passMark(x) { return this.num(x.Pass_Score) || this.num(x.Max_Score) / 2; },
    examStats(x) {
      const sc = x._scores || {};
      const vals = Object.keys(sc).filter(k => sc[k] !== 'غ').map(k => this.num(sc[k]));
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const pass = vals.filter(v => v >= this.passMark(x)).length;
      return { entered: Object.keys(sc).length, students: this.classStudents(x.Class_ID).length, avg: Math.round(avg * 10) / 10, passRate: this.pct(pass, vals.length) };
    },
    openExamModal(x) {
      this.examForm = x ? { ID: x.ID, Name: x.Name, Term: x.Term, Class_ID: x.Class_ID, Subject_ID: x.Subject_ID, Date: x.Date, Max_Score: x.Max_Score, Pass_Score: x.Pass_Score, Category: x.Category || 'امتحان' }
        : { Name: '', Term: this.exTerm || this.currentTerm, Class_ID: this.exClass || (this.classes[0] ? this.classes[0].ID : ''), Subject_ID: this.exSubject || '', Date: this.today(), Max_Score: 20, Pass_Score: 10, Category: 'امتحان' };
      this.examModal.show = true;
    },
    async saveExamInfo() {
      const res = await this.run('saveExam', this.examForm, 'تم حفظ الامتحان');
      if (res) { this.examModal.show = false; if (!this.examForm.ID) this.openScores(this.examById(res.id)); }
    },
    deleteExam(x) { this.confirmAction('حذف الامتحان "' + x.Name + '" ودرجاته؟', async () => { if (await this.run('deleteExam', { id: x.ID }, 'تم الحذف')) this.scoreModal.show = false; }); },
    openScores(x) {
      if (!x) return;
      const s = {};
      Object.keys(x._scores || {}).forEach(k => { s[k] = String(x._scores[k]); });
      this.scores = s;
      this.scoreModal = { show: true, id: x.ID };
    },
    get scoreExam() { return this.examById(this.scoreModal.id) || {}; },
    scoreInvalid(v) {
      if (v === undefined || v === '' || v === 'غ') return false;
      const n = Number(v);
      return isNaN(n) || n < 0 || n > this.num(this.scoreExam.Max_Score);
    },
    async saveScores() {
      const x = this.scoreExam;
      const bad = Object.keys(this.scores).find(k => this.scoreInvalid(this.scores[k]));
      if (bad) return this.notify('توجد درجة غير صحيحة (النهائية ' + x.Max_Score + ')', 'error');
      const out = {};
      Object.keys(this.scores).forEach(k => { const v = String(this.scores[k] ?? '').trim(); if (v !== '') out[k] = v === 'غ' ? 'غ' : Number(v); });
      if (await this.run('saveExam', { ID: x.ID, Name: x.Name, Term: x.Term, Class_ID: x.Class_ID, Subject_ID: x.Subject_ID, Date: x.Date, Max_Score: x.Max_Score, Pass_Score: x.Pass_Score, Scores: out }, 'تم حفظ الدرجات')) this.scoreModal.show = false;
    },
    gradeLabel(p) { return p >= 85 ? 'ممتاز' : p >= 75 ? 'جيد جداً' : p >= 65 ? 'جيد' : p >= 50 ? 'مقبول' : 'ضعيف'; },
    /**
     * امتحانات الطالب: امتحانات فصله الحالي + امتحانات له فيها درجة في فصل آخر من نفس الصف
     * (لو اتنقل فصل أو اتوزع من جديد درجاته تفضل معاه، ودرجات السنة اللي فاتت لا تدخل بعد الترحيل)
     */
    examOfStudent(x, st) {
      if (String(x.Class_ID) === String(st.Class_ID)) return true;
      if (!x._scores || x._scores[st.ID] === undefined) return false;
      const c = this.classById(x.Class_ID);
      return !!c && c.Grade === this.studentGrade(st);
    },
    reportCard(student, term) {
      const exams = this.data.Exams.filter(x => this.examOfStudent(x, student) && (!term || x.Term === term));
      const bySub = {}, w = this.gradeWeights;
      exams.forEach(x => {
        const v = x._scores ? x._scores[student.ID] : undefined;
        if (v === undefined) return;
        const r = bySub[x.Subject_ID] = bySub[x.Subject_ID] || { subjectId: x.Subject_ID, score: 0, max: 0, absent: 0, pass: 0, cats: {} };
        r.max += this.num(x.Max_Score); r.pass += this.passMark(x);
        const c = r.cats[this.examCategory(x)] = r.cats[this.examCategory(x)] || { sc: 0, mx: 0, ps: 0 };
        c.mx += this.num(x.Max_Score); c.ps += this.passMark(x);
        if (v === 'غ') r.absent++; else { r.score += this.num(v); c.sc += this.num(v); }
      });
      // أوزان أعمال السنة: درجة كل مادة من 100 = متوسط موزون لنِسَب أنواع التقييم
      if (w) Object.values(bySub).forEach(r => {
        const pct = this.weightedPct(r.cats, w);
        if (pct === null) return;
        const pp = {}; Object.keys(r.cats).forEach(k => { pp[k] = { sc: r.cats[k].ps, mx: r.cats[k].mx }; });
        r.score = pct; r.max = 100; r.pass = this.weightedPct(pp, w);
      });
      const rows = Object.values(bySub).sort((a, b) => this.subjectName(a.subjectId).localeCompare(this.subjectName(b.subjectId), 'ar'));
      const score = rows.reduce((s, r) => s + r.score, 0), max = rows.reduce((s, r) => s + r.max, 0);
      return { rows, score, max, percent: max ? Math.round(score / max * 1000) / 10 : 0 };
    },

    /* ================= المصروفات (مدرسة حكومية) ================= */
    /** الحالة تخص العام الدراسي المسجل بها؛ عند تغيير العام في الإعدادات يبدأ الكل "لم يسدد" */
    feeStatus(s) { return s && s.Fee_Status && String(s.Fee_Year || '') === String(this.academicYear) ? s.Fee_Status : 'لم يسدد'; },
    feeNote(s) { return this.feeStatus(s) === 'معفي' ? s.Fee_Note : ''; },
    /** ألوان موحدة: سدد = تمام (أخضر)، لم يسدد = تنبيه (برتقالي)، معفي = غير مطبق (رمادي) */
    feeChip(st) { return st === 'سدد' ? 'bg-emerald-100 text-emerald-700' : st === 'معفي' ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'; },
    get feeBase() { return this.activeStudents.filter(s => !this.finClass || String(s.Class_ID) === this.finClass); },
    get feeCounts() {
      const c = { 'سدد': 0, 'لم يسدد': 0, 'معفي': 0 };
      this.feeBase.forEach(s => { c[this.feeStatus(s)]++; });
      return c;
    },
    get feeStudents() {
      const q = this.finSearch.trim().toLowerCase();
      return this.feeBase.filter(s => (!this.feeFilter || this.feeStatus(s) === this.feeFilter) && (!q || String(s.Name).toLowerCase().includes(q) || String(s.Code) === q))
        .sort((a, b) => this.className(a.Class_ID).localeCompare(this.className(b.Class_ID), 'ar') || this.byName(a, b));
    },
    setFee(s, status) {
      if (status === 'معفي') { this.feeModal = { show: true, ids: [s.ID], name: s.Name, note: s.Fee_Status === 'معفي' ? (s.Fee_Note || '') : '' }; return; }
      if (this.feeStatus(s) === status) return;
      this.run('setFeeStatus', { ids: [s.ID], status }, status === 'سدد' ? 'تم: ' + s.Name + ' سدد' : 'تم التعديل');
    },
    async saveFeeExempt() {
      const m = this.feeModal;
      if (!String(m.note || '').trim()) return this.notify('اكتب سبب الإعفاء', 'error');
      if (await this.run('setFeeStatus', { ids: m.ids, status: 'معفي', note: m.note }, 'تم تسجيل الإعفاء')) m.show = false;
    },
    /** كل من "لم يسدد" في الفصل المختار ← سدد (المعفي لا يتغير) */
    markAllPaid() {
      if (!this.finClass) return this.notify('اختر الفصل أولاً', 'error');
      const ids = this.feeBase.filter(s => this.feeStatus(s) === 'لم يسدد').map(s => s.ID);
      if (!ids.length) return this.notify('كل طلاب الفصل سددوا أو معفون');
      this.confirmAction('تسجيل ' + ids.length + ' طالب في ' + this.className(this.finClass) + ' "سدد"؟', () => this.run('setFeeStatus', { ids, status: 'سدد' }, 'تم تسجيل ' + ids.length + ' طالب'));
    },
    printFees() {
      const e = x => this.escape(x);
      const list = this.feeStudents;
      const c = { 'سدد': 0, 'لم يسدد': 0, 'معفي': 0 };
      list.forEach(s => { c[this.feeStatus(s)]++; });
      const rows = list.map((s, i) => `<tr><td>${i + 1}</td><td>${e(s.Code)}</td><td class="left">${e(s.Name)}</td><td>${e(this.className(s.Class_ID))}</td><td>${e(this.feeStatus(s))}</td><td class="left">${e(this.feeNote(s))}</td></tr>`).join('');
      const title = 'كشف المصروفات' + (this.finClass ? ' — ' + this.className(this.finClass) : '') + (this.feeFilter ? ' — ' + this.feeFilter : '') + (this.academicYear ? ' — ' + this.academicYear : '');
      this.printHtml('كشف المصروفات', `${this.printHeader(title)}<p>سدد: ${c['سدد']} — لم يسدد: ${c['لم يسدد']} — معفي: ${c['معفي']} — الإجمالي: ${list.length}</p><table><tr><th>م</th><th>الكود</th><th>الاسم</th><th>الفصل</th><th>الحالة</th><th>سبب الإعفاء</th></tr>${rows}</table>`);
    },

    /* ================= المالية ================= */
    get finStats() {
      const f = this.finFilter;
      const collected = this.data.FeePayments.filter(p => this.inRange(p.Date, f.from, f.to)).reduce((s, p) => s + this.num(p.Amount), 0);
      const expenses = this.data.Expenses.filter(p => this.inRange(p.Date, f.from, f.to)).reduce((s, p) => s + this.num(p.Amount), 0);
      let due = 0, paid = 0;
      this.activeStudents.forEach(s => { due += this.studentDue(s); paid += this.studentPaid(s); });
      return { collected, expenses, net: collected - expenses, due, paid, outstanding: due - paid };
    },
    get finStudents() {
      const q = this.finSearch.trim().toLowerCase();
      return this.activeStudents.filter(s => (!this.finClass || String(s.Class_ID) === this.finClass) && (!q || String(s.Name).toLowerCase().includes(q) || String(s.Code) === q))
        .map(s => ({ s, due: this.studentDue(s), paid: this.studentPaid(s) }))
        .sort((a, b) => (b.due - b.paid) - (a.due - a.paid)).slice(0, 100);
    },
    get recentPayments() { return this.data.FeePayments.filter(p => this.inRange(p.Date, this.finFilter.from, this.finFilter.to)).sort((a, b) => b.Date.localeCompare(a.Date) || String(b.ID).localeCompare(String(a.ID))); },
    get filteredExpenses() { return this.data.Expenses.filter(p => this.inRange(p.Date, this.finFilter.from, this.finFilter.to)).sort((a, b) => b.Date.localeCompare(a.Date)); },
    openPayModal(s) {
      this.payForm = { Student_ID: s ? s.ID : '', Amount: s ? Math.max(0, this.studentRemaining(s)) || '' : '', Date: this.today(), Notes: '', search: '' };
      this.payModal.show = true;
    },
    get payStudentOptions() {
      const q = String(this.payForm.search || '').trim().toLowerCase();
      if (!q) return [];
      return this.activeStudents.filter(s => String(s.Name).toLowerCase().includes(q) || String(s.Code) === q).slice(0, 8);
    },
    async savePayment() {
      if (!this.payForm.Student_ID) return this.notify('اختر الطالب', 'error');
      if (!(this.num(this.payForm.Amount) > 0)) return this.notify('أدخل المبلغ', 'error');
      const res = await this.run('saveFeePayment', this.payForm, 'تم تسجيل الدفعة');
      if (res) {
        this.payModal.show = false;
        const p = this.data.FeePayments.find(x => x.ID === res.id);
        if (p) this.confirmBox = { show: true, message: 'طباعة إيصال الاستلام؟', fn: () => this.printReceipt(p), ok: true };
      }
    },
    deletePayment(p) { if (p._pending) return this.notify('انتظر حتى يُرسل الإيصال للخادم', 'error'); this.confirmAction('حذف إيصال ' + this.fmt(p.Amount) + ' ج؟', () => this.run('deleteFeePayment', { id: p.ID }, 'تم الحذف')); },
    openPlanModal(f) { this.planForm = f ? Object.assign({}, f) : { Name: '', Grade: '', Amount: '', Notes: '' }; this.planModal.show = true; },
    async savePlan() { if (await this.run('saveFeePlan', this.planForm, 'تم الحفظ')) this.planModal.show = false; },
    deletePlan(f) { this.softDelete('fee:' + f.ID, 'حُذف بند "' + f.Name + '"', this.quietCall('deleteFeePlan', { id: f.ID })); },
    openExpModal() { this.expForm = { Date: this.today(), Description: '', Category: '', Amount: '', Notes: '' }; this.expModal.show = true; },
    async saveExpense() {
      // نفس شروط الخادم قبل وضعه في الطابور (حتى لا يُرفض لاحقاً بعد غلق النموذج)
      if (!String(this.expForm.Description || '').trim()) return this.notify('أدخل البيان', 'error');
      if (!(this.num(this.expForm.Amount) > 0)) return this.notify('أدخل المبلغ', 'error');
      if (await this.run('saveExpense', this.expForm, 'تم تسجيل المصروف')) this.expModal.show = false;
    },
    deleteExpense(p) { if (p._pending) return this.notify('انتظر حتى يُرسل المصروف للخادم', 'error'); this.softDelete('exp:' + p.ID, 'حُذف المصروف "' + p.Description + '"', this.quietCall('deleteExpense', { id: p.ID })); },

    /* ================= الإدارة ================= */
    openClassModal(c) { this.clsForm = c ? Object.assign({}, c) : { Name: '', Grade: '', Section: '', Room: '', Homeroom_Teacher_ID: '', Notes: '', Gender_Mode: '' }; this.clsModal.show = true; },
    async saveClass() { if (await this.run('saveClass', this.clsForm, 'تم الحفظ')) this.clsModal.show = false; },
    deleteClass(c) {
      // نفس شروط الخادم قبل إخفاء الصف (حتى لا يختفي ثم يرجع)
      const id = String(c.ID);
      if (this.data.Students.some(s => String(s.Class_ID) === id)) return this.notify('لا يمكن حذف فصل به طلاب. انقل الطلاب أولاً.', 'error');
      if (this.data.Assignments.some(a => String(a.Class_ID) === id)) return this.notify('احذف خطة حصص هذا الفصل أولاً.', 'error');
      this.softDelete('cls:' + id, 'حُذف الفصل "' + c.Name + '"', this.quietCall('deleteClass', { id: c.ID }));
    },
    openSubjectModal(s) {
      this.subForm = s ? Object.assign({}, s) : { Name: '', Color: SUBJECT_COLORS[this.data.Subjects.length % SUBJECT_COLORS.length], Notes: '' };
      const m = /^(\d+)-(\d+)$/.exec(String(this.subForm.Period_Range || ''));
      this.subForm._from = m ? m[1] : ''; this.subForm._to = m ? m[2] : '';
      this.subModal.show = true;
    },
    async saveSubject() {
      const f = this.subForm, a = String(f._from || '').trim(), b = String(f._to || '').trim();
      if (!a !== !b) return this.notify('نطاق الحصص: اكتب «من حصة» و«إلى حصة» أو اتركهما فارغين', 'error');
      const data = Object.assign({}, f, { Period_Range: a ? a + '-' + b : '' });
      delete data._from; delete data._to;
      if (await this.run('saveSubject', data, 'تم الحفظ')) this.subModal.show = false;
    },
    rangeText(s) { const m = /^(\d+)-(\d+)$/.exec(String((s && s.Period_Range) || '')); return m ? 'الحصص ' + m[1] + '–' + m[2] : ''; },
    deleteSubject(s) {
      const id = String(s.ID);
      if (this.data.Assignments.some(a => String(a.Subject_ID) === id)) return this.notify('المادة مستخدمة في خطة الحصص', 'error');
      if (this.data.Exams.some(x => String(x.Subject_ID) === id)) return this.notify('المادة عليها امتحانات مسجلة', 'error');
      this.softDelete('sub:' + id, 'حُذفت المادة "' + s.Name + '"', this.quietCall('deleteSubject', { id: s.ID }));
    },
    /** المعلمون في الإدارة بعد البحث (الاسم، التخصص، الهاتف، المواد والفصول التي يدرّسها) وفلتر المادة */
    get filteredTeachers() {
      const words = nameKey(this.tchSearch).split(' ').filter(Boolean), sub = this.tchSubject;
      if (!words.length && !sub) return this.teachers;
      // مواد وفصول كل معلم من خطة الحصص
      const by = {};
      this.planA.forEach(a => {
        if (this.isVacant(a)) return;
        const x = by[a.Teacher_ID] = by[a.Teacher_ID] || { subs: new Set(), text: [] };
        x.subs.add(String(a.Subject_ID)); x.text.push(this.subjectName(a.Subject_ID), this.className(a.Class_ID));
      });
      const subKey = sub ? nameKey(this.subjectName(sub)) : '';
      return this.teachers.filter(t => {
        const x = by[t.ID] || { subs: new Set(), text: [] }, spec = nameKey(t.Specialty);
        // المادة: يدرّسها في الخطة أو هي تخصصه
        if (sub && !x.subs.has(String(sub)) && !(spec.length > 1 && (spec.includes(subKey) || subKey.includes(spec)))) return false;
        const hay = nameKey([t.Name, t.Specialty, t.Phone].concat(x.text).join(' | '));
        return words.every(w => hay.includes(w));
      });
    },
    openTeacherModal(t) {
      this.tchForm = t ? Object.assign({}, t, { Quota: this.quotaOf(t), Unavailable: (t._unav || []).slice(), Teaching: this.teachingOf(t.ID) }) : { Name: '', Phone: '', Specialty: '', Max_Per_Day: 0, Quota: '', Unavailable: [], Notes: '', Teaching: [] };
      this.tchModal.show = true;
    },
    isUnav(d, p) { return (this.tchForm.Unavailable || []).indexOf(d + '-' + p) >= 0; },
    toggleUnav(d, p) {
      const k = d + '-' + p, arr = this.tchForm.Unavailable.slice(), i = arr.indexOf(k);
      if (i >= 0) arr.splice(i, 1); else arr.push(k);
      this.tchForm.Unavailable = arr;
    },
    toggleUnavDay(d) {
      const all = this.periodList.every(p => this.isUnav(d, p));
      let arr = this.tchForm.Unavailable.filter(k => !k.startsWith(d + '-'));
      if (!all) arr = arr.concat(this.periodList.map(p => d + '-' + p));
      this.tchForm.Unavailable = arr;
    },
    /** حفظ المعلم مع مواده وفصوله (المادة في فصل مع معلم آخر تُنقل منه بعد التأكيد) */
    async saveTeacher() {
      if (!String(this.tchForm.Name || '').trim()) return this.notify('أدخل اسم المعلم', 'error');
      const err = this.tchTeachingError();
      if (err) return this.notify(err, 'error');
      const moves = this.tchMoves(), q = this.num(this.tchForm.Quota) || (this.tchForm.Quota === '' || this.tchForm.Quota === null || this.tchForm.Quota === undefined ? this.defaultQuota : 0), total = this.tchTeachingTotal;
      const go = async move => {
        const data = Object.assign({}, this.tchForm, { Teaching: this.tchForm.Teaching.map(e => ({ Subject_ID: e.Subject_ID, Periods: Math.round(this.num(e.Periods)), Classes: e.Classes.slice() })), Move: move });
        if (await this.run('saveTeacher', data, 'تم الحفظ')) this.tchModal.show = false;
      };
      const warn = (moves.length ? 'ستنتقل من معلم آخر: ' + moves.join('، ') + '. ' : '') + (q && total > q && total > (this.tchForm.ID ? this.teacherLoad(this.tchForm.ID) : 0) && !this.quotaFirst ? 'مجموع حصصه ' + total + ' أكثر من نصابه ' + q + '. ' : '');
      if (warn) this.confirmAction(warn + 'متابعة؟', () => go(!!moves.length));
      else go(false);
    },
    deleteTeacher(t) {
      const id = String(t.ID);
      if (this.data.Assignments.some(a => String(a.Teacher_ID) === id)) return this.notify('المعلم مسند له حصص في خطة الحصص. غيّرها أولاً.', 'error');
      if (this.data.Users.some(u => String(u.Teacher_ID) === id)) return this.notify('المعلم مرتبط بحساب مستخدم. احذف الحساب أولاً.', 'error');
      this.softDelete('tch:' + id, 'حُذف المعلم "' + t.Name + '"', this.quietCall('deleteTeacher', { id: t.ID }));
    },
    async addUser() {
      const f = this.userForm;
      const data = { username: f.username, password: f.password, role: f.role, teacherId: f.teacherId, perms: f.role === 'admin' ? null : SchoolEngine.cleanPerms(f.perms) };
      if (await this.withFe('usr', () => this.run('addUser', data, 'تمت إضافة المستخدم'))) this.userForm = { username: '', password: '', role: 'staff', teacherId: '', perms: Object.assign({}, SchoolEngine.ROLE_PERMS.staff) };
    },
    /** الدور يغيّر الصلاحيات المبدئية (يمكن تعديلها بعد ذلك صفحة صفحة) */
    setUserRole(role) { this.userForm.role = role; this.userForm.perms = Object.assign({}, SchoolEngine.ROLE_PERMS[role] || {}); },
    get permPages() { return SchoolEngine.PAGES; },
    permHas(perms, page, lv) { return String(perms[page] || '').includes(lv); },
    /** تشغيل/إيقاف مستوى: التعديل أو الحذف يفعّل العرض، وإيقاف العرض يوقف الكل */
    permToggle(perms, page, lv) {
      let v = String(perms[page] || '');
      if (v.includes(lv)) v = lv === 'v' ? '' : v.replace(lv, '');
      else v = 'ved'.split('').filter(c => v.includes(c) || c === lv || c === 'v').join('');
      perms[page] = v;
    },
    permAll(perms, on) { SchoolEngine.PAGES.forEach(p => { perms[p.id] = on ? p.lv : ''; }); },
    userPerms(u) { return u.Perms ? (parseJson(u.Perms, null) || {}) : (SchoolEngine.ROLE_PERMS[u.Role] || {}); },
    permSummary(u) {
      if (u.Role === 'admin') return 'كل الصلاحيات';
      const p = this.userPerms(u), n = SchoolEngine.PAGES.filter(x => p[x.id]).length;
      return (u.Perms ? 'صلاحيات مخصصة' : 'صلاحيات الدور') + ': ' + n + ' صفحة';
    },
    openPermEdit(u) { this.permEdit = { username: u.Username, role: u.Role, perms: Object.assign({}, this.userPerms(u)) }; },
    async savePermEdit() {
      if (await this.run('setUserPerms', { username: this.permEdit.username, perms: SchoolEngine.cleanPerms(this.permEdit.perms) }, 'تم حفظ الصلاحيات — تُطبق عند المزامنة القادمة على جهاز المستخدم')) this.permEdit = { username: '', role: '', perms: {} };
    },
    deleteUser(u) {
      if (u.Username === this.user.username) return this.notify('لا يمكنك حذف حسابك الحالي', 'error');
      this.softDelete('usr:' + u.Username, 'حُذف المستخدم ' + u.Username, this.quietCall('deleteUser', { username: u.Username }));
    },
    async resetPassword() {
      if (await this.run('resetPassword', this.resetForm, 'تم تغيير كلمة المرور')) this.resetForm = { username: '', password: '' };
    },
    async changePassword() {
      if (!this.pwForm.oldPassword || !this.pwForm.newPassword) return this.notify('أدخل كلمتي المرور', 'error');
      if (await this.run('changePassword', this.pwForm, 'تم تغيير كلمة المرور')) this.pwForm = { oldPassword: '', newPassword: '' };
    },
    toggleDay(name) {
      const set = new Set(this.settingsForm.days);
      if (set.has(name)) set.delete(name); else set.add(name);
      this.settingsForm.days = ALL_DAYS.filter(d => set.has(d));
    },
    async saveSettings() {
      const f = this.settingsForm;
      const structural = JSON.stringify(f.days) !== JSON.stringify(this.days) || this.num(f.Periods_Per_Day) !== this.basePeriods;
      const go = () => this.run('saveSettings', { values: { School_Name: f.School_Name, School_Phone: f.School_Phone, Academic_Year: f.Academic_Year, Governorate: f.Governorate, Edu_Admin: f.Edu_Admin, Principal_Name: f.Principal_Name, Affiliation: f.Affiliation, Stage: f.Stage,
        Warn_Levels: f.Warn_Levels, Default_Quota: f.Default_Quota, Duty_Places: f.Duty_Places, Grade_Weights: JSON.stringify(f.weights || {}), Days: f.days, Periods_Per_Day: f.Periods_Per_Day, Period_Times: f.Period_Times, Absence_Alert: f.Absence_Alert, Terms: f.Terms, Current_Term: f.Current_Term, Show_Section: f.Show_Section ? '1' : '', Fees_Mode: f.Fees_Mode } }, 'تم حفظ الإعدادات');
      if (structural && this.tt.length) this.confirmAction('تغيير أيام الدراسة أو عدد الحصص يتطلب إعادة توليد الجدول. متابعة؟', go);
      else return go();
    },
    loadDemo() { this.confirmAction('تحميل بيانات تجريبية (6 فصول، 12 معلم، 9 مواد، 72 طالب) لتجربة النظام؟', () => this.run('loadDemoData', {}, 'تم تحميل البيانات التجريبية')); },

    /* ================= الاستيراد من Excel ================= */
    /** خانة الشعبة اختيارية (مخفية افتراضياً) وتظهر من الإعدادات */
    get showSection() { return ['1', 'true', 'نعم'].includes(String(this.setting('Show_Section', '')).trim()); },
    get xlsDefs() {
      const defs = this.showSection ? XLS_DEFS : XLS_DEFS.map(d => d.key === 'classes' ? Object.assign({}, d, { cols: d.cols.filter(c => c[0] !== 'Section') }) : d);
      if (this.isAdmin) return defs;
      if (this.user.perms) return defs.filter(d => this.can(SchoolEngine.IMPORT_PAGE[d.key], 'e'));
      return defs.filter(d => (XLS_ROLES[this.user.role] || []).includes(d.key));
    },
    openXls() { this.xls = { show: true, fileName: '', sections: [], error: '', plan: {} }; loadXlsx().catch(() => {}); },
    xlsRowsFromData(key) {
      const tn = id => (id && this.teacherById(id) ? this.teacherById(id).Name : '');
      if (key === 'subjects') return this.subjects.map(s => ({ Name: s.Name, Notes: s.Notes }));
      if (key === 'teachers') return this.teachers.map(t => ({ Name: t.Name, Specialty: t.Specialty, Phone: t.Phone, Max_Per_Day: this.num(t.Max_Per_Day) || '', Notes: t.Notes }));
      if (key === 'classes') return this.classes.map(c => ({ Name: c.Name, Grade: c.Grade, Gender_Mode: c.Gender_Mode, Section: c.Section, Room: c.Room, Homeroom: tn(c.Homeroom_Teacher_ID), Notes: c.Notes }));
      const byDate = (a, b) => String(a.Date).localeCompare(String(b.Date));
      const stu = id => this.data.Students.find(s => String(s.ID) === String(id));
      if (key === 'assignments') return this.planA.slice().sort((a, b) => this.className(a.Class_ID).localeCompare(this.className(b.Class_ID), 'ar'))
        .map(a => ({ Class: this.className(a.Class_ID), Subject: this.subjectName(a.Subject_ID), Teacher: tn(a.Teacher_ID), Periods: this.num(a.Periods), Max_Per_Day: this.num(a.Max_Per_Day) || '', Notes: a.Notes }));
      if (key === 'feePlans') return this.data.FeePlans.map(f => ({ Name: f.Name, Grade: f.Grade, Amount: this.num(f.Amount), Notes: f.Notes }));
      if (key === 'exams') {
        // كل طلاب الفصل (حتى بدون درجة) ليصلح الملف كشفاً للرصد
        const out = [];
        this.data.Exams.slice().sort(byDate).forEach(x => {
          const base = { Exam: x.Name, Class: this.className(x.Class_ID), Subject: this.subjectName(x.Subject_ID), Term: x.Term, Date: x.Date, Max_Score: this.num(x.Max_Score), Pass_Score: this.num(x.Pass_Score) };
          const sc = x._scores || {};
          const list = this.classStudents(x.Class_ID, true);
          Object.keys(sc).forEach(id => { if (!list.some(s => s.ID === id) && stu(id)) list.push(stu(id)); });
          if (!list.length) out.push(base);
          list.forEach(s => out.push(Object.assign({}, base, { Code: s.Code, Student: s.Name, Score: sc[s.ID] === undefined ? '' : sc[s.ID] })));
        });
        return out;
      }
      if (key === 'attendance') {
        const out = [];
        this.data.Attendance.slice().sort(byDate).forEach(r => {
          const recs = parseJson(r.Records, {});
          const tch = r.Kind === 'معلمين';
          Object.keys(recs).forEach(id => {
            const p = tch ? this.teacherById(id) : stu(id);
            if (p) out.push({ Date: r.Date, Class: tch ? 'المعلمين' : this.className(r.Class_ID), Code: tch ? '' : p.Code, Name: p.Name, Status: ATT_NAMES[recs[id]] || recs[id] });
          });
        });
        return out;
      }
      if (key === 'payments') return this.data.FeePayments.filter(p => !p._pending).sort(byDate).map(p => { const s = stu(p.Student_ID) || {}; return { Date: p.Date, Code: s.Code, Student: s.Name, Class: this.className(s.Class_ID), Amount: this.num(p.Amount), Receipt: p.ID, Notes: p.Notes }; });
      if (key === 'expenses') return this.data.Expenses.filter(p => !p._pending).sort(byDate).map(e => ({ Date: e.Date, Description: e.Description, Category: e.Category, Amount: this.num(e.Amount), Notes: e.Notes }));
      return this.data.Students.slice().sort((a, b) => this.className(a.Class_ID).localeCompare(this.className(b.Class_ID), 'ar') || this.byName(a, b))
        .map(s => ({ Code: s.Code, Name: s.Name, National_ID: s.National_ID, Grade: this.studentGrade(s), Class: s.Class_ID ? this.className(s.Class_ID) : '', Gender: s.Gender, Birth_Date: s.Birth_Date, Guardian_Name: s.Guardian_Name, Guardian_Phone: s.Guardian_Phone, Address: s.Address, Discount: this.num(s.Discount) || '', Status: s.Status, Fee_Status: s.Fee_Status && this.feeStatus(s) === s.Fee_Status ? s.Fee_Status : '', Fee_Note: this.feeNote(s), Notes: s.Notes }));
    },
    async downloadTemplate(withData) {
      let X;
      try { this.loading = true; X = await loadXlsx(); } catch (e) { this.loading = false; return this.notify(e.message, 'error'); }
      this.loading = false;
      const wb = X.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] };
      const defs = this.xlsDefs;
      const info = [
        ['نموذج استيراد بيانات — ' + this.schoolName],
        [''],
        ['طريقة الاستخدام:'],
        ['1) املأ الأوراق المطلوبة (' + defs.map(d => d.sheet).join('، ') + '). يمكنك ترك أي ورقة فارغة.'],
        ['2) الأعمدة المعلّمة بـ * إلزامية. يمكنك أيضاً رفع ملفك الخاص (أي اسم للورقة): البرنامج يتعرف على الأعمدة، وفي المعاينة تقدر تختار كل عمود يقابل إيه.'],
        ['3) من البرنامج: استيراد Excel ← اختر الملف ← راجع المعاينة والتنبيهات ← استيراد.'],
        [''],
        ['قواعد المطابقة (التحديث بدلاً من التكرار):'],
        ['• المواد والمعلمين والفصول: إذا كان الاسم موجوداً يتم تحديث بياناته، وإلا يُضاف جديد.'],
        ['• الطلاب: يُطابَق بالرقم القومي، ثم بكود الطالب، ثم بالاسم + الفصل (أو الصف). اترك الكود فارغاً للطالب الجديد ليأخذ كوداً تلقائياً.'],
        ['• طالبان بنفس الاسم في الملف يتسجلان طالبين منفصلين (مع تنبيه). الأفضل دائماً كتابة الرقم القومي.'],
        ['• الهمزات والتاء المربوطة والأرقام العربية لا تفرق في المطابقة: أحمد = احمد، ١/١ = 1/1.'],
        ['• يكفي للطالب: الاسم + الصف (اكتب 1 للصف الأول، 2 للصف الثاني ...) بدون فصل، ثم وزّعهم على الفصول من: الإدارة ← الفصول ← توزيع الطلاب.'],
        ['• الرقم القومي (14 رقماً) يحدد النوع وتاريخ الميلاد تلقائياً (ولو النوع المكتوب عكسه يُعتمد الرقم القومي مع تنبيه). تُقبل أيضاً عناوين: الاسم، كود، رقم قومي، صف.'],
        ['• الفصل مثل 1/1: الأعمدة مضبوطة كنص في النموذج. لو Excel حوّلها لتاريخ في ملفك، البرنامج يرجعها لاسم الفصل.'],
        ['• لنقل طالب لفصل آخر: نزّل "النموذج بالبيانات الحالية" وغيّر الفصل مع الإبقاء على الكود.'],
        ['• خطة الحصص: سطر لكل مادة في كل فصل (الفصل + المادة). بنود الرسوم: اسم البند + الصف.'],
        ['• الترم: يُكتب كما في الإعدادات (' + this.terms.join(' / ') + ')، ويُقبل "1" أو "الأول" أو "الفصل الدراسي الأول". الفارغ = الترم الحالي.'],
        ['• الدرجات: سطر لكل طالب في كل امتحان. الامتحان يُعرف بالاسم + الفصل + المادة + الترم؛ لو موجود تُضاف الدرجات إليه وإلا يُنشأ جديداً (اكتب الدرجة النهائية).'],
        ['   الطالب بالكود أو بالاسم. الدرجة رقم أو "غ" للغائب. نزّل "بالبيانات الحالية" لتحصل على كشف جاهز بأسماء كل فصل.'],
        ['• الحضور: سطر لكل غائب/متأخر... في كل يوم (الحاضر لا يحتاج سطراً). يُدمج مع المسجل في نفس اليوم، وكتابة "حاضر" تلغي حالة سابقة.'],
        ['   لحضور المعلمين اكتب في خانة الفصل: المعلمين، والاسم = اسم المعلم.'],
        ['• المدفوعات والمصروفات تُضاف فقط ولا تتكرر: الإيصال يُعرف برقمه (أو التاريخ + الطالب + المبلغ)، والمصروف بالتاريخ + البيان + المبلغ.'],
        ['• الخانة الفارغة لا تمسح القيمة الموجودة.'],
        [''],
        ['القيم المسموحة:'],
        ['• الفصل / المادة / المعلم: الاسم كما هو في البرنامج أو في الورقة الخاصة به بنفس الملف.'],
        ['• نوع الفصل: مشترك / بنين / بنات'],
        ['• النوع: ذكر / أنثى — حالة الطالب: نشط / منقول / متخرج — التواريخ: 2026-10-30 (أو 30/10/2026)'],
        ['• حالة المصروفات: سدد / لم يسدد / معفي (المعفي يحتاج سبب الإعفاء). تُسجل للعام الدراسي الحالي.'],
        ['• حالة الحضور: حاضر / غائب / متأخر / بعذر / هروب / خروج بإذن'],
        ['• أرقام الهواتف: تُكتب كما هي بالصفر في أولها (الأعمدة مضبوطة كنص).'],
        [''],
        ['الفصول الموجودة حالياً: ' + (this.classes.map(c => c.Name).join('، ') || 'لا يوجد')]
      ];
      const wsI = X.utils.aoa_to_sheet(info);
      wsI['!cols'] = [{ wch: 110 }];
      X.utils.book_append_sheet(wb, wsI, 'تعليمات');
      defs.forEach(def => {
        const rows = withData ? this.xlsRowsFromData(def.key) : [];
        const aoa = [def.cols.map(c => c[1] + (c[2] ? ' *' : ''))].concat(rows.map(r => def.cols.map(c => (r[c[0]] === undefined || r[c[0]] === null ? '' : r[c[0]]))));
        const ws = X.utils.aoa_to_sheet(aoa);
        const lastRow = Math.max(rows.length, 300);
        def.cols.forEach((c, j) => {
          if (!c[3]) return;
          for (let i = 1; i <= lastRow; i++) {
            const addr = X.utils.encode_cell({ r: i, c: j });
            const v = ws[addr] ? String(ws[addr].v) : '';
            ws[addr] = { t: 's', v, z: '@' };
          }
        });
        ws['!ref'] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: def.cols.length - 1 } });
        ws['!cols'] = def.cols.map(c => ({ wch: Math.max(12, c[1].length + 6) }));
        X.utils.book_append_sheet(wb, ws, def.sheet);
      });
      this.saveBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), (withData ? 'بيانات-المدرسة-' + this.today() : 'نموذج-استيراد-المدرسة') + '.xlsx');
    },
    xlsCell(v, field, key) {
      if (v === undefined || v === null) return '';
      if (v instanceof Date && (field === 'Class' || (key === 'classes' && field === 'Name'))) return this.classFromDate(v);
      if (v instanceof Date) return isNaN(v) ? '' : this.dateKey(new Date(v.getTime() + 12 * 3600 * 1000));
      let s = String(v).trim();
      if ((field === 'Phone' || field === 'Guardian_Phone') && /^1\d{9}$/.test(s)) s = '0' + s;
      if (field === 'National_ID' || field === 'Code') s = s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/\s+/g, '');
      if ((field === 'Birth_Date' || field === 'Date') && /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}$/.test(s)) { const p = s.split(/[\/\-.]/); s = p[2] + '-' + p[1].padStart(2, '0') + '-' + p[0].padStart(2, '0'); }
      return s;
    },
    /** Excel يحوّل "1/2" لتاريخ: نرجعه لاسم فصل موجود (يوم/شهر أو شهر/يوم) */
    classFromDate(v) {
      if (isNaN(v)) return '';
      const t = new Date(v.getTime() + 12 * 3600 * 1000), d = t.getDate(), m = t.getMonth() + 1;
      const opts = [m + '/' + d, d + '/' + m];
      const names = new Set(this.classes.map(c => nameKey(c.Name)));
      return opts.find(o => names.has(nameKey(o))) || opts[0];
    },
    async readXlsFile(ev) {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      this.xls.error = ''; this.xls.sections = []; this.xls.fileName = f.name;
      let X, wb;
      try {
        this.loading = true;
        X = await loadXlsx();
        wb = X.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      } catch (e) {
        this.loading = false;
        this.xls.error = e.message && e.message.includes('Excel') ? e.message : 'تعذر قراءة الملف. تأكد أنه ملف Excel صحيح.';
        return;
      }
      this.loading = false;
      XLS_BOOK = {};
      wb.SheetNames.forEach(n => { XLS_BOOK[n] = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
      const plan = {};
      // 1) الأوراق بأسمائها في النموذج
      this.xlsDefs.forEach(def => { if (XLS_BOOK[def.sheet]) plan[def.key] = this.xlsDetect(def, def.sheet) || { sheet: def.sheet, h: -1, map: {} }; });
      // 2) باقي الأوراق (Sheet1، كشف ...): نتعرف عليها من عناوين الأعمدة
      const used = new Set(Object.values(plan).map(p => p.sheet));
      wb.SheetNames.filter(n => !used.has(n)).forEach(n => {
        let best = null;
        this.xlsDefs.filter(d => !plan[d.key]).forEach(def => { const p = this.xlsDetect(def, n); if (p && (!best || p.score > best.p.score)) best = { def, p }; });
        if (best) plan[best.def.key] = best.p;
      });
      if (!Object.keys(plan).length) { this.xls.error = 'لم نتعرف على أي بيانات في الملف. لازم يكون فيه صف عناوين (مثلاً: الاسم، الصف، الرقم القومي) — أو استخدم النموذج من البرنامج.'; return; }
      this.xls.plan = plan;
      await this.previewXls();
    },
    /** يبحث في أول 20 صف عن صف العناوين ويطابق الأعمدة (تطابق تام، ثم عنوان يحتوي اسم العمود) */
    xlsDetect(def, sheet) {
      const aoa = XLS_BOOK[sheet] || [];
      const labels = def.cols.map(c => [headerKey(c[1])].concat((c[4] || []).map(headerKey)));
      let best = null;
      for (let h = 0; h < Math.min(20, aoa.length); h++) {
        const row = aoa[h].map(headerKey);
        const map = {};
        row.forEach((v, j) => { if (!v) return; const i = labels.findIndex(l => l.includes(v)); if (i >= 0 && map[def.cols[i][0]] === undefined) map[def.cols[i][0]] = j; });
        const taken = new Set(Object.values(map));
        row.forEach((v, j) => {
          if (!v || taken.has(j)) return;
          const i = def.cols.findIndex((c, ci) => map[c[0]] === undefined && labels[ci][0].length >= 4 && v.includes(labels[ci][0]));
          if (i >= 0) { map[def.cols[i][0]] = j; taken.add(j); }
        });
        const req = def.cols.filter(c => c[2]);
        if (!req.length || !req.some(c => map[c[0]] !== undefined)) continue;
        const score = Object.keys(map).length;
        if (!best || score > best.score) best = { sheet, h, map, score };
      }
      return best;
    },
    /** صفوف ورقة حسب خريطة الأعمدة */
    xlsParse(def, p) {
      const aoa = XLS_BOOK[p.sheet] || [];
      const missing = def.cols.filter(c => c[2] && p.map[c[0]] === undefined).map(c => c[1]);
      const rows = [];
      if (p.h >= 0) for (let i = p.h + 1; i < aoa.length; i++) {
        const item = { _row: i + 1 };
        let any = false;
        def.cols.forEach(c => { const j = p.map[c[0]]; const v = j === undefined ? '' : this.xlsCell(aoa[i][j], c[0], def.key); item[c[0]] = v; if (v !== '') any = true; });
        if (any) rows.push(item);
      }
      return { def, rows, missing };
    },
    /** تغيير العمود المقابل لحقل من المعاينة */
    xlsRemap(key, j, field) {
      const p = this.xls.plan[key];
      const map = Object.assign({}, p.map);
      Object.keys(map).forEach(f => { if (map[f] === j) delete map[f]; });
      if (field) map[field] = j;
      this.xls.plan = Object.assign({}, this.xls.plan, { [key]: Object.assign({}, p, { map }) });
      this.previewXls();
    },
    /** المعاينة بنفس منطق الحفظ (engine.js) على نسخة من البيانات بدون حفظ: الجديد والتحديث وأخطاء كل صف */
    async previewXls() {
      const parsed = {};
      this.xlsDefs.forEach(def => { const p = this.xls.plan[def.key]; if (p) parsed[def.key] = this.xlsParse(def, p); });
      const payload = { preview: true };
      Object.keys(parsed).forEach(k => { if (!parsed[k].missing.length && parsed[k].rows.length) payload[k] = parsed[k].rows; });
      let out = { result: {}, errors: {} };
      if (Object.keys(payload).length > 1) {
        try {
          if (!window.SchoolEngine) await loadScript('engine.js');
          out = window.SchoolEngine.run('bulkImport', payload, this.user, this.serverData()).result;
        } catch (e) { this.xls.error = e.message; return; }
      }
      this.xls.sections = this.xlsDefs.filter(d => parsed[d.key]).map(def => {
        const p = parsed[def.key];
        const r = out.result[def.key] || {};
        const errors = (out.errors && out.errors[def.key]) || [];
        const warnings = (out.warnings && out.warnings[def.key]) || [];
        const pl = this.xls.plan[def.key], head = (XLS_BOOK[pl.sheet] || [])[pl.h] || [];
        const field = j => Object.keys(pl.map).find(f => pl.map[f] === j) || '';
        const cols = head.map((h, j) => ({ j, h: String(h).trim(), field: field(j) })).filter(c => c.h);
        const bad = new Set(errors.filter(e => e._row !== '').map(e => e._row));
        // خطأ على مستوى امتحان كامل: كل صفوفه تُستبعد
        const badExams = new Set(errors.filter(e => e._row === '').map(e => nameKey(e.name)));
        const rows = p.missing.length ? [] : p.rows.filter(x => !bad.has(x._row) && !(def.key === 'exams' && badExams.has(nameKey(x.Exam))));
        return { key: def.key, title: def.title, sheet: pl.sheet, cols, fields: def.cols.map(c => ({ f: c[0], t: c[1] + (c[2] ? ' *' : '') })), warnings, missing: p.missing, total: p.missing.length ? 0 : p.rows.length, rows, added: r.added || 0, updated: r.updated || 0, skipped: r.skipped || 0, note: r.note || '', errors };
      });
    },
    get xlsValidCount() { return this.xls.sections.reduce((s, x) => s + x.rows.length, 0); },
    get xlsErrorCount() { return this.xls.sections.reduce((s, x) => s + x.errors.length, 0); },
    async doXlsImport() {
      const payload = {};
      this.xls.sections.forEach(sec => { if (sec.rows.length) payload[sec.key] = sec.rows; });
      if (!this.xlsValidCount) return this.notify('لا توجد صفوف صالحة للاستيراد', 'error');
      const res = await this.run('bulkImport', payload);
      if (res) {
        const title = k => (XLS_DEFS.find(d => d.key === k) || {}).title || k;
        const msg = Object.keys(res.result).map(k => { const r = res.result[k]; return title(k) + ': ' + r.added + ' جديد، ' + r.updated + ' تحديث' + (r.skipped ? '، ' + r.skipped + ' موجود مسبقاً' : '') + (r.note ? ' (' + r.note + ')' : ''); }).join(' — ');
        this.xls.show = false;
        this.notify('تم الاستيراد ✓ ' + msg);
      }
    },

    /* ---- درجات امتحان واحد من/إلى Excel (من نافذة رصد الدرجات) ---- */
    async downloadScoresXls() {
      let X;
      try { X = await loadXlsx(); } catch (e) { return this.notify(e.message, 'error'); }
      const x = this.scoreExam;
      const aoa = [['كود الطالب', 'اسم الطالب', 'الدرجة (من ' + x.Max_Score + ')']]
        .concat(this.classStudents(x.Class_ID).map(s => [String(s.Code), s.Name, this.scores[s.ID] === undefined ? '' : (isNaN(Number(this.scores[s.ID])) || this.scores[s.ID] === '' ? this.scores[s.ID] : Number(this.scores[s.ID]))]));
      const ws = X.utils.aoa_to_sheet(aoa);
      for (let i = 1; i < aoa.length; i++) ws[X.utils.encode_cell({ r: i, c: 0 })] = { t: 's', v: aoa[i][0], z: '@' };
      ws['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 16 }];
      const wb = X.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] };
      X.utils.book_append_sheet(wb, ws, 'الدرجات');
      this.saveBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ('درجات ' + x.Name + ' - ' + this.subjectName(x.Subject_ID) + ' - ' + this.className(x.Class_ID)).replace(/[\\/:*?"<>|]/g, '-') + '.xlsx');
    },
    /** يقرأ أول ورقة فيها عمود "الدرجة" ويملأ الخانات (بدون حفظ) لتراجعها ثم تضغط حفظ */
    async readScoresXls(ev) {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      let X, wb;
      try { X = await loadXlsx(); wb = X.read(await f.arrayBuffer(), { type: 'array' }); }
      catch (e) { return this.notify(e.message && e.message.includes('Excel') ? e.message : 'تعذر قراءة الملف', 'error'); }
      const x = this.scoreExam;
      const list = this.classStudents(x.Class_ID, true);
      const byCode = {}, byName = {};
      list.forEach(s => { byCode[String(s.Code)] = s; (byName[nameKey(s.Name)] = byName[nameKey(s.Name)] || []).push(s); });
      let found = null;
      // العناوين بعد التوحيد (headerKey): الدرجة ← الدرجه
      const K = t => headerKey(t), isScore = v => v.startsWith(K('الدرجة')) && !v.startsWith(K('الدرجة النهائية'));
      wb.SheetNames.some(n => {
        const aoa = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
        const h = aoa.findIndex(r => r.some(v => isScore(headerKey(v))));
        if (h < 0) return false;
        const col = t => aoa[h].findIndex(v => t(headerKey(v)));
        found = { aoa, h, score: col(isScore), code: col(v => v === K('كود الطالب') || v === K('الكود') || v === K('كود')), name: col(v => v === K('اسم الطالب') || v === K('الاسم')) };
        return true;
      });
      if (!found || (found.code < 0 && found.name < 0)) return this.notify('لم أجد أعمدة "الدرجة" و"كود الطالب" أو "اسم الطالب" في الملف', 'error');
      const scores = Object.assign({}, this.scores);
      let filled = 0, unknown = 0, bad = 0;
      for (let i = found.h + 1; i < found.aoa.length; i++) {
        const r = found.aoa[i];
        const code = found.code >= 0 ? String(r[found.code]).trim() : '', name = found.name >= 0 ? String(r[found.name]).trim() : '';
        let v = String(r[found.score] === undefined ? '' : r[found.score]).trim();
        if (!code && !name) continue;
        const s = (code && byCode[code]) || (!code && byName[nameKey(name)] && byName[nameKey(name)].length === 1 ? byName[nameKey(name)][0] : null);
        if (!s) { unknown++; continue; }
        if (v === '') continue;
        if (v === 'غائب') v = 'غ';
        if (this.scoreInvalid(v)) bad++;
        scores[s.ID] = v; filled++;
      }
      this.scores = scores;
      this.notify('تمت تعبئة ' + filled + ' درجة من الملف' + (unknown ? '، و' + unknown + ' صف لم يُعرف طالبه' : '') + (bad ? '، منها ' + bad + ' غير صحيحة (باللون الأحمر)' : '') + ' — راجعها ثم اضغط حفظ الدرجات', unknown || bad ? 'error' : 'ok');
    },

    /* ================= الطباعة ================= */
    /** تصدير أي ورقة طباعة إلى Excel بنفس تصميمها وبياناتها: fn هي دالة الطباعة نفسها */
    async toXlsx(fn) {
      if (this.xlsxBusy) return;
      this.xlsxBusy = true;
      window.__printTarget = 'xlsx'; window.__xlsxJob = null;
      try {
        await fn();
        const job = window.__xlsxJob;
        // لم تُنشأ ورقة (لا توجد بيانات): معاينة فارغة توضح السبب
        if (!job) { if (window.SCHOOL_XLSX_PREVIEW !== false) this.xpOpen(null, 'ملف Excel.xlsx', '', this.toast && this.toast.message); return; }
        const out = await job;
        this.saveBlob(out.blob, out.name);
        if (window.SCHOOL_XLSX_PREVIEW === false) this.notify('تم تنزيل ' + out.name);
      } catch (e) {
        this.notify((e && e.message) || 'تعذر التصدير إلى Excel', 'error');
      } finally { window.__printTarget = ''; window.__xlsxJob = null; this.xlsxBusy = false; }
    },
    printHtml(title, body, landscape) {
      preloadPrintFonts();
      // تصميم التقارير العام: ترويسة بخط فاصل، عنوان التقرير في شارة، وجداول بحدود هادئة ورأس ملوّن
      openPrint(title, `<style>${printFontCss()}@page{size:${landscape ? 'A4 landscape' : 'A4'};margin:12mm}
        body{font-family:'Readex Pro','Segoe UI',Tahoma,Arial,sans-serif;color:#0f172a;margin:0}th,h3{-webkit-print-color-adjust:exact;print-color-adjust:exact}
        h2,h3{margin:4px 0;text-align:center}h2{font-size:20px;font-weight:700;color:#1e1b4b}
        h3{font-size:14px;font-weight:600;color:#3730a3;background:#eef2ff;border:1px solid #c7d2fe;border-radius:99px;display:table;margin:10px auto 4px;padding:3px 18px}
        .ph{text-align:center;padding-bottom:6px;margin-bottom:4px;border-bottom:2px solid #4f46e5}.ph .gov{margin:0;font-size:11.5px;font-weight:600;color:#475569}.ph h2{margin:2px 0 0}.ph .muted{margin:2px 0 0}
        table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12px}td,th{border:1px solid #cbd5e1;padding:5px 6px;text-align:center}th{background:#eef2ff}
        .muted{color:#475569;font-size:12px;text-align:center}.total{font-size:16px;font-weight:700;color:#1e1b4b}.sign{display:flex;justify-content:space-between;margin-top:36px;font-weight:600}
        .page{page-break-after:always}.page:last-child{page-break-after:auto}.cell b{display:block}.cell small{color:#475569}.left{text-align:right}</style>`, body);
    },
    printHeader(sub) {
      const phone = this.setting('School_Phone', ''), year = this.setting('Academic_Year', '');
      const meta = [phone, year ? 'العام الدراسي ' + year : ''].filter(Boolean).map(x => this.escape(x)).join(' — ');
      return `<div class="ph">${this.govLine ? `<p class="gov">${this.escape(this.govLine)}</p>` : ''}<h2>${this.escape(this.schoolName)}</h2>${meta ? `<p class="muted">${meta}</p>` : ''}</div>${sub ? `<h3>${this.escape(sub)}</h3>` : ''}`;
    },
    ttTableHtml(mode, id) {
      const e = s => this.escape(s);
      const times = this.periodTimes;
      let html = '<table><tr><th>اليوم</th>' + this.periodList.map(p => `<th>${p + 1}${times[p] ? '<br><small>' + e(times[p]) + '</small>' : ''}</th>`).join('') + '</tr>';
      this.days.forEach((dn, d) => {
        html += `<tr><th>${e(dn)}</th>`;
        this.periodList.forEach(p => {
          if (mode === 'class') {
            const c = this.cellAt(id, d, p);
            html += c ? `<td class="cell"><b>${e(this.subjectName(c.subjectId))}</b><small>${e(this.teacherName(c.teacherId))}</small></td>` : '<td></td>';
          } else {
            const list = this.teacherCells(id, d, p);
            html += list.length ? `<td class="cell"><b>${e(this.className(list[0].classId))}</b><small>${e(this.subjectName(list[0].subjectId))}</small></td>` : '<td></td>';
          }
        });
        html += '</tr>';
      });
      return html + '</table>';
    },
    printTT(scope) {
      let pages;
      if (scope === 'allClasses') pages = this.classes.map(c => ({ title: 'جدول حصص فصل ' + c.Name, html: this.ttTableHtml('class', c.ID) }));
      else if (scope === 'allTeachers') pages = this.teachers.filter(t => this.teacherWeek(t.ID)).map(t => ({ title: 'جدول المعلم ' + t.Name + ' (' + this.teacherWeek(t.ID) + ' حصة)', html: this.ttTableHtml('teacher', t.ID) }));
      else if (this.ttMode === 'class') pages = [{ title: 'جدول حصص فصل ' + this.className(this.ttClass), html: this.ttTableHtml('class', this.ttClass) }];
      else pages = [{ title: 'جدول المعلم ' + this.teacherName(this.ttTeacher), html: this.ttTableHtml('teacher', this.ttTeacher) }];
      const body = pages.map(p => `<div class="page">${this.printHeader(p.title)}${p.html}</div>`).join('');
      this.printHtml('الجدول الدراسي', body, true);
    },
    printAttendanceDay() {
      const e = s => this.escape(s);
      const rows = this.dailyAbsent.map((x, i) => `<tr><td>${i + 1}</td><td class="left">${e(x.s.Name)}</td><td>${e(this.className(x.classId))}</td><td>${e(ATT_NAMES[x.code])}</td><td>${e(x.s.Guardian_Phone)}</td></tr>`).join('');
      this.printHtml('تقرير الغياب', `${this.printHeader('تقرير الغياب اليومي — ' + this.dayName(this.rep.day) + ' ' + this.rep.day)}
        <table><tr><th>#</th><th>الطالب</th><th>الفصل</th><th>الحالة</th><th>هاتف ولي الأمر</th></tr>${rows || '<tr><td colspan="5">لا يوجد غياب</td></tr>'}</table>`);
    },
    printAttendanceReport() {
      const e = s => this.escape(s);
      const cls = this.repClassRows.map(r => `<tr><td>${e(r.c.Name)}</td><td>${r.days}</td><td>${r.absent}</td><td>${r.late}</td><td>${r.excused}</td><td>${r.escaped}</td><td>${r.permitted}</td><td>${r.rate}%</td></tr>`).join('');
      const st = this.repStudents.map((x, i) => `<tr><td>${i + 1}</td><td class="left">${e(x.s.Name)}</td><td>${e(this.className(x.s.Class_ID))}</td><td>${x.a.absent}</td><td>${x.a.late}</td><td>${x.a.excused}</td><td>${x.a.escaped}</td><td>${x.a.permitted}</td></tr>`).join('');
      this.printHtml('تقرير الحضور', `${this.printHeader('تقرير الحضور والغياب من ' + (this.rep.from || 'البداية') + ' إلى ' + (this.rep.to || 'اليوم'))}
        <table><tr><th>الفصل</th><th>أيام مسجلة</th><th>غياب</th><th>تأخير</th><th>بعذر</th><th>هروب</th><th>خروج بإذن</th><th>نسبة الحضور</th></tr>${cls}</table>
        <h3 style="margin-top:16px">الطلاب الأكثر غياباً</h3><table><tr><th>#</th><th>الطالب</th><th>الفصل</th><th>غياب</th><th>تأخير</th><th>بعذر</th><th>هروب</th><th>خروج بإذن</th></tr>${st}</table>`);
    },
    /** من الرئيسية: شاشة تقرير الغياب بالأسماء (الشهر الحالي افتراضياً) جاهزة للطباعة */
    openAbsReport() {
      this.goTab('attendance'); this.attView = 'report'; this.repPart = 'names';
      if (!this.rep.from && !this.rep.to) this.setRange(this.rep, 'month');
      setTimeout(() => { const el = document.getElementById('absNames'); if (el) el.scrollIntoView({ block: 'start' }); }, 150);
    },
    printAbsenceNames() {
      const e = s => this.escape(s), list = this.repAbsentList;
      if (!list.length) return this.notify('لا يوجد غياب في هذه الفترة', 'error');
      const short = d => d.slice(5).split('-').reverse().join('/');
      const rows = list.map((x, i) => `<tr><td>${i + 1}</td><td class="left">${e(x.s.Name)}</td><td>${e(this.className(x.s.Class_ID))}</td><td><b>${x.n}</b></td><td>${x.excused || ''}</td><td class="left" style="font-size:10px">${e(x.dates.map(short).join('، '))}</td><td>${e(x.s.Guardian_Phone)}</td></tr>`).join('');
      const title = 'تقرير الغياب بالأسماء' + (this.rep.classId ? ' — فصل ' + this.className(this.rep.classId) : '') + ' من ' + (this.rep.from || 'البداية') + ' إلى ' + (this.rep.to || 'اليوم');
      this.printHtml('تقرير الغياب بالأسماء', `${this.printHeader(title)}
        <table><tr><th>#</th><th>الطالب</th><th>الفصل</th><th>أيام الغياب</th><th>بعذر</th><th>تواريخ الغياب</th><th>هاتف ولي الأمر</th></tr>${rows}</table>
        <p class="muted">عدد الطلاب: ${list.length} — إجمالي أيام الغياب: ${list.reduce((a, x) => a + x.n, 0)}</p>
        <div class="sign"><span>مسئول الغياب: ............</span><span>${this.principalSign()}</span></div>`);
    },
    printAttendanceSheet() {
      const e = s => this.escape(s);
      const ppl = this.attPeople;
      const rows = ppl.map((p, i) => `<tr><td>${i + 1}</td><td class="left">${e(p.name)}</td><td>${e(ATT_NAMES[this.attMarks[p.id] || ''])}</td><td></td></tr>`).join('');
      const title = (this.attForm.kind === 'معلمين' ? 'كشف حضور المعلمين' : 'كشف حضور فصل ' + this.className(this.attForm.classId)) + ' — ' + this.dayName(this.attForm.date) + ' ' + this.attForm.date;
      this.printHtml(title, `${this.printHeader(title)}<table><tr><th>#</th><th>الاسم</th><th>الحالة</th><th>ملاحظات</th></tr>${rows}</table>`);
    },
    printExam(x) {
      const e = s => this.escape(s);
      const st = this.examStats(x);
      const rows = this.classStudents(x.Class_ID).map((s, i) => {
        const v = x._scores[s.ID];
        const res = v === undefined ? '' : v === 'غ' ? 'غائب' : (this.num(v) >= this.passMark(x) ? 'ناجح' : 'راسب');
        return `<tr><td>${i + 1}</td><td class="left">${e(s.Name)}</td><td>${v === undefined ? '' : e(v)}</td><td>${res}</td></tr>`;
      }).join('');
      this.printHtml('كشف درجات', `${this.printHeader('كشف درجات: ' + x.Name)}
        <p class="muted">${e(this.subjectName(x.Subject_ID))} — فصل ${e(this.className(x.Class_ID))} — ${e(x.Term)} — ${e(x.Date)} — النهائية ${x.Max_Score}</p>
        <table><tr><th>#</th><th>الطالب</th><th>الدرجة</th><th>النتيجة</th></tr>${rows}</table>
        <p class="muted">المتوسط: ${st.avg} — نسبة النجاح: ${st.passRate}%</p>
        <div class="sign"><span>المعلم: ............</span><span>رئيس القسم: ............</span><span>${this.principalSign()}</span></div>`);
    },
    cardHtml(s, term) {
      const e = x => this.escape(x);
      const rc = this.reportCard(s, term);
      const att = this.studentAtt(s.ID);
      const rows = rc.rows.map(r => {
        const p = r.max ? Math.round(r.score / r.max * 100) : 0;
        return `<tr><td class="left">${e(this.subjectName(r.subjectId))}</td><td>${r.max}</td><td>${this.fmt(r.score)}${r.absent ? ' <small>(غ' + r.absent + ')</small>' : ''}</td><td>${p}%</td><td>${r.score >= r.pass ? this.gradeLabel(p) : 'دون المستوى'}</td></tr>`;
      }).join('');
      return `${this.printHeader('شهادة نتيجة الطالب' + (term ? ' — ' + term : ''))}
        <table><tr><th>الاسم</th><td class="left">${e(s.Name)}</td><th>الكود</th><td>${e(s.Code)}</td><th>الفصل</th><td>${e(this.className(s.Class_ID))}</td></tr></table>
        <table><tr><th>المادة</th><th>النهائية</th><th>الدرجة</th><th>النسبة</th><th>التقدير</th></tr>${rows || '<tr><td colspan="5">لا توجد درجات</td></tr>'}
        <tr><th>المجموع</th><th>${rc.max}</th><th>${this.fmt(rc.score)}</th><th>${rc.percent}%</th><th>${rc.max ? this.gradeLabel(rc.percent) : ''}</th></tr></table>
        <p class="muted">أيام الغياب: ${att.absent} — التأخير: ${att.late} — بعذر: ${att.excused} — هروب: ${att.escaped} — خروج بإذن: ${att.permitted}</p>
        <div class="sign"><span>رائد الفصل: ............</span><span>شؤون الطلاب: ............</span><span>${this.principalSign()}</span></div>`;
    },
    /** قائمة الشهادات: بحث بالاسم أو الكود في كل المدرسة، أو طلاب الفصل المختار */
    get cardList() {
      const q = String(this.cardForm.q || '').trim().toLowerCase();
      const list = q ? this.activeStudents.filter(s => String(s.Name).toLowerCase().includes(q) || String(s.Code) === q)
        : this.classStudents(this.cardForm.classId);
      return list.slice().sort((a, b) => this.className(a.Class_ID).localeCompare(this.className(b.Class_ID), 'ar') || this.byName(a, b));
    },
    /** ترتيب الطالب في فصله (المتساوون في النسبة لهم نفس الترتيب) */
    classRanks(classId, term) {
      const list = this.classStudents(classId).map(s => ({ id: s.ID, rc: this.reportCard(s, term) })).filter(x => x.rc.max);
      list.sort((a, b) => b.rc.percent - a.rc.percent);
      const ranks = {};
      list.forEach((x, i) => { ranks[x.id] = i && x.rc.percent === list[i - 1].rc.percent ? ranks[list[i - 1].id] : i + 1; });
      return { ranks, size: list.length };
    },
    fancyCardHtml(s, term, rankInfo) {
      const e = x => this.escape(x);
      const rc = this.reportCard(s, term);
      const att = this.studentAtt(s.ID);
      const year = this.setting('Academic_Year', ''), phone = this.setting('School_Phone', '');
      const rank = rankInfo && rankInfo.ranks[s.ID];
      const grade = rc.max ? this.gradeLabel(rc.percent) : '';
      const failed = rc.rows.filter(r => r.score < r.pass).length;
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
      const praise = !rc.max ? '' : failed ? 'نتمنى لك مزيداً من الجهد والتفوق في الفترة القادمة' : rc.percent >= 85 ? 'تهنئة بالتفوق والامتياز، مع خالص التمنيات بدوام النجاح' : rc.percent >= 65 ? 'أحسنت! نتمنى لك مزيداً من التقدم والنجاح' : 'نجاح موفق، ونتطلع إلى مستوى أفضل';
      const rows = rc.rows.map((r, i) => {
        const p = r.max ? Math.round(r.score / r.max * 100) : 0, low = r.score < r.pass;
        return `<tr class="${i % 2 ? 'alt' : ''}"><td class="sub">${e(this.subjectName(r.subjectId))}</td><td>${r.max}</td><td>${this.num(r.pass)}</td><td class="${low ? 'bad' : 'sc'}">${this.fmt(r.score)}${r.absent ? ' <small>(غ' + r.absent + ')</small>' : ''}</td><td><div class="bar"><i style="width:${Math.min(p, 100)}%"></i></div>${p}%</td><td class="${low ? 'bad' : ''}">${low ? 'دون المستوى' : this.gradeLabel(p)}</td></tr>`;
      }).join('');
      return `<div class="cert"><div class="frame">
        <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
        <div class="head"><div class="logo">🎓</div><div>${this.govLine ? `<div class="gov">${e(this.govLine)}</div>` : ''}<div class="school">${e(this.schoolName)}</div><div class="meta">${[phone, year ? 'العام الدراسي ' + year : ''].filter(Boolean).map(e).join(' • ')}</div></div></div>
        <div class="title">شهادة نتيجة الطالب</div>
        <div class="term">${e(term || 'كل الفترات')}</div>
        <div class="lead">تشهد إدارة المدرسة بأن الطالب/ة</div>
        <div class="name">${e(s.Name)}</div>
        <div class="chips"><span>الفصل: <b>${e(this.className(s.Class_ID))}</b></span><span>الكود: <b>${e(s.Code)}</b></span>${rank ? `<span>الترتيب: <b>${medal} ${rank} من ${rankInfo.size}</b></span>` : ''}</div>
        <table class="grades"><tr><th>المادة</th><th>النهائية</th><th>الصغرى</th><th>الدرجة</th><th>النسبة</th><th>التقدير</th></tr>
          ${rows || '<tr><td colspan="6">لا توجد درجات مرصودة</td></tr>'}</table>
        <div class="sum">
          <div><small>المجموع</small><b>${this.fmt(rc.score)} / ${rc.max}</b></div>
          <div><small>النسبة</small><b>${rc.percent}%</b></div>
          <div class="g"><small>التقدير العام</small><b>${e(grade || '—')}</b></div>
        </div>
        <div class="att">الغياب: <b>${att.absent}</b> • التأخير: <b>${att.late}</b> • بعذر: <b>${att.excused}</b> • هروب: <b>${att.escaped}</b> • خروج بإذن: <b>${att.permitted}</b></div>
        ${praise ? `<div class="praise">${praise}</div>` : ''}
        <div class="signs"><div>رائد الفصل<span></span></div><div class="stamp">ختم<br>المدرسة</div><div>شؤون الطلاب<span></span></div><div>مدير المدرسة<span></span>${this.principalName ? `<em>${e(this.principalName)}</em>` : ''}</div></div>
      </div></div>`;
    },
    printCards(students, term) {
      if (!students.length) return this.notify('لا يوجد طلاب', 'error');
      if (this.cardForm.style === 'simple') return this.printHtml('الشهادات', students.map(s => `<div class="page">${this.cardHtml(s, term)}</div>`).join(''));
      const ranks = {};
      students.forEach(s => { if (!ranks[s.Class_ID]) ranks[s.Class_ID] = this.classRanks(s.Class_ID, term); });
      const title = students.length === 1 ? 'شهادة ' + students[0].Name : 'شهادات ' + students.length + ' طالب';
      this.printHtml(title, CERT_CSS + students.map(s => `<div class="page">${this.fancyCardHtml(s, term, ranks[s.Class_ID])}</div>`).join(''));
    },
    printClassResults() {
      const e = x => this.escape(x);
      const list = this.classStudents(this.cardForm.classId).map(s => ({ s, rc: this.reportCard(s, this.cardForm.term) })).sort((a, b) => b.rc.percent - a.rc.percent);
      const rows = list.map((x, i) => `<tr><td>${i + 1}</td><td class="left">${e(x.s.Name)}</td><td>${this.fmt(x.rc.score)} / ${x.rc.max}</td><td>${x.rc.percent}%</td><td>${x.rc.max ? this.gradeLabel(x.rc.percent) : ''}</td></tr>`).join('');
      this.printHtml('نتيجة الفصل', `${this.printHeader('نتيجة فصل ' + this.className(this.cardForm.classId) + ' — ' + this.cardForm.term)}
        <table><tr><th>الترتيب</th><th>الطالب</th><th>المجموع</th><th>النسبة</th><th>التقدير</th></tr>${rows}</table>`);
    },
    printReceipt(p) {
      const e = x => this.escape(x);
      const s = this.studentById(p.Student_ID) || {};
      this.printHtml('إيصال استلام', `${this.printHeader('إيصال استلام نقدية')}
        <p class="muted">رقم: ${e(p.ID)} — التاريخ: ${e(p.Date)}</p>
        <table><tr><th>الطالب</th><td class="left">${e(s.Name)}</td><th>الفصل</th><td>${e(this.className(s.Class_ID))}</td></tr>
        <tr><th>المبلغ</th><td colspan="3" class="total">${this.fmt(p.Amount)} ج</td></tr>
        <tr><th>إجمالي المطلوب</th><td>${this.fmt(this.studentDue(s))}</td><th>المتبقي بعد الدفع</th><td>${this.fmt(this.studentRemaining(s))}</td></tr>
        ${p.Notes ? `<tr><th>ملاحظات</th><td colspan="3">${e(p.Notes)}</td></tr>` : ''}</table>
        <div class="sign"><span>المستلم: ${e(p.User)}</span><span>الختم: ............</span></div>`);
    },
    printStudentList() {
      const e = x => this.escape(x);
      const rows = this.filteredStudents.map((s, i) => `<tr><td>${i + 1}</td><td>${e(s.Code)}</td><td class="left">${e(s.Name)}</td><td>${e(this.className(s.Class_ID))}</td><td>${e(s.Guardian_Phone)}</td><td></td></tr>`).join('');
      this.printHtml('كشف الطلاب', `${this.printHeader('كشف أسماء الطلاب' + (this.stuClass ? ' — فصل ' + this.className(this.stuClass) : ''))}
        <table><tr><th>#</th><th>الكود</th><th>الاسم</th><th>الفصل</th><th>هاتف ولي الأمر</th><th>ملاحظات</th></tr>${rows}</table>`);
    }
  });
}
