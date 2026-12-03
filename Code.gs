/**
 * نظام إدارة المدرسة - الباك اند (Google Apps Script)
 * ------------------------------------------------------------
 * طريقة التركيب:
 * 1) أنشئ Google Sheet جديد  ->  Extensions  ->  Apps Script
 * 2) امسح الكود الموجود والصق هذا الملف بالكامل ثم احفظ.
 * 3) إنشاء الجداول: من شريط الأدوات اختر الدالة  setup  ثم اضغط Run (▶) ووافق على الصلاحيات.
 *    (أو من الشيت نفسه: قائمة "المدرسة" ← "إنشاء / تحديث الجداول")
 *    ملاحظة: الجداول تُنشأ تلقائياً أيضاً مع أول طلب من التطبيق.
 * 4) Deploy -> New deployment -> Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 5) انسخ رابط الـ Web app (ينتهي بـ /exec) وضعه في التطبيق من شاشة "إعدادات الاتصال".
 * 6) أول دخول: المستخدم admin وكلمة المرور admin  (غيّرها فوراً من الإعدادات).
 *
 * عند تعديل الكود لاحقاً: Deploy -> Manage deployments -> Edit -> New version (حتى يبقى نفس الرابط).
 * الشيتات والأعمدة الجديدة تُنشأ تلقائياً بدون مسح أي بيانات.
 */

const SCHEMA_VERSION = '2';

const SHEETS = {
  Classes:     ['ID', 'Name', 'Grade', 'Section', 'Room', 'Homeroom_Teacher_ID', 'Notes', 'Created_At'],
  Subjects:    ['ID', 'Name', 'Color', 'Notes', 'Created_At'],
  Teachers:    ['ID', 'Name', 'Phone', 'Specialty', 'Max_Per_Day', 'Unavailable', 'Notes', 'Created_At'],
  Students:    ['ID', 'Code', 'Name', 'Class_ID', 'Gender', 'Birth_Date', 'Guardian_Name', 'Guardian_Phone', 'Address', 'Discount', 'Status', 'Notes', 'Created_At'],
  Assignments: ['ID', 'Class_ID', 'Subject_ID', 'Teacher_ID', 'Periods', 'Max_Per_Day', 'Notes'],
  Timetable:   ['Class_ID', 'Day', 'Period', 'Subject_ID', 'Teacher_ID', 'Assignment_ID', 'Locked'],
  Attendance:  ['ID', 'Date', 'Kind', 'Class_ID', 'Records', 'Present', 'Absent', 'Late', 'Excused', 'User', 'Updated_At', 'Escaped', 'Permitted'],
  Exams:       ['ID', 'Name', 'Term', 'Class_ID', 'Subject_ID', 'Date', 'Max_Score', 'Pass_Score', 'Scores', 'User', 'Created_At'],
  FeePlans:    ['ID', 'Name', 'Grade', 'Amount', 'Notes', 'Created_At'],
  FeePayments: ['ID', 'Date', 'Student_ID', 'Amount', 'Notes', 'User'],
  Expenses:    ['ID', 'Date', 'Description', 'Category', 'Amount', 'Notes', 'User'],
  Users:       ['Username', 'Password_Hash', 'Role', 'Teacher_ID', 'Created_At'],
  Settings:    ['Key', 'Value']
};

/** أعمدة تُحفظ كنص دائماً (حتى لا يحذف الشيت الصفر من أول رقم الهاتف أو يحوّل التاريخ) */
const TEXT_COLS = { Date: 1, Birth_Date: 1, Phone: 1, Guardian_Phone: 1, Code: 1, Username: 1, Value: 1, Name: 1, Section: 1, Room: 1, Grade: 1, Key: 1 };

const ROLES = ['admin', 'staff', 'teacher'];
/** العمليات المسموحة لغير المدير (المدير مسموح له بكل شيء) */
const PERMS = {
  staff:   ['saveStudent', 'importStudents', 'bulkImport', 'saveAttendance', 'saveExam', 'saveFeePayment', 'saveExpense', 'changePassword'],
  teacher: ['saveAttendance', 'saveExam', 'changePassword']
};

/** حالات الحضور (الحاضر بدون رمز): هروب = خرج دون إذن أثناء اليوم، إ = خروج بإذن */
const ATT_CODES = { 'غ': 'غائب', 'ت': 'متأخر', 'ع': 'بعذر', 'ه': 'هروب', 'إ': 'خروج بإذن' };
const SETTING_KEYS = ['School_Name', 'School_Phone', 'Academic_Year', 'Days', 'Periods_Per_Day', 'Period_Times', 'Absence_Alert', 'Terms'];
const TOKEN_DAYS = 30;

/* ====================== إنشاء الجداول (تشغيل يدوي) ====================== */

/**
 * شغّل هذه الدالة من محرر Apps Script (اخترها من القائمة ثم Run) لإنشاء كل الجداول.
 * آمنة للتشغيل أكثر من مرة: لا تمسح أي بيانات، فقط تنشئ الناقص وتضيف الأعمدة الجديدة.
 */
function setup() {
  PropertiesService.getScriptProperties().deleteProperty('SCHEMA_VERSION');
  SETUP_OK_ = null; READ_ = {}; TOUCH_ = {};
  setup_();
  const ss = ss_();
  removeDefaultSheet_(ss);
  const msg = 'تم إنشاء الجداول بنجاح (' + Object.keys(SHEETS).length + ' جدول)\nالشيت: ' + ss.getUrl() + '\nالدخول: admin / admin';
  Logger.log(msg);
  return msg;
}

/** قائمة داخل الشيت */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('المدرسة')
    .addItem('إنشاء / تحديث الجداول', 'setupFromMenu')
    .addToUi();
}

/** تعديل يدوي داخل الشيت: نرفع رقم إصدار الشيت حتى تجلبه المتصفحات من جديد */
function onEdit(e) {
  try {
    const name = e && e.range ? e.range.getSheet().getName() : '';
    if (!SHEETS[name]) return;
    const props = PropertiesService.getScriptProperties();
    const stored = parseJson_(props.getProperty('VERSIONS'), {});
    stored[name] = Date.now();
    props.setProperty('VERSIONS', JSON.stringify(stored));
    if (name === 'Users') CacheService.getScriptCache().removeAll(readSheetRaw_('Users').map(u => 'u:' + u.Username));
  } catch (err) {}
}

function setupFromMenu() {
  SpreadsheetApp.getUi().alert(setup());
}

function removeDefaultSheet_(ss) {
  ss.getSheets().forEach(sh => {
    const name = sh.getName();
    if (SHEETS[name]) return;
    if (['Sheet1', 'ورقة1', 'ورقة 1', 'الورقة1'].indexOf(name) >= 0 && sh.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });
}

/* ====================== نقاط الدخول ====================== */

function doGet(e) {
  return json_({ success: true, app: 'school-manager', message: 'الخادم يعمل. استخدم POST للتعامل مع التطبيق.' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ success: false, error: 'طلب غير صالح' });
  }
  return json_(handle_(req));
}

/** عمليات القراءة لا تحتاج قفلاً، فلا يقف المستخدمون في طابور خلف بعضهم */
const READ_ACTIONS = { ping: 1, login: 1, getData: 1, getAllData: 1 };

function handle_(req) {
  const action = req.action;
  const data = req.data || {};
  READ_ = {}; TOUCH_ = {}; VERSIONS_ = null; SETUP_OK_ = null;
  SINCE_ = /^\d{4}-\d{2}-\d{2}$/.test(String(req.since || '')) ? String(req.since) : '';

  let lock = null;
  if (!READ_ACTIONS[action] || !setupDone_()) {
    lock = LockService.getScriptLock();
    try {
      lock.waitLock(20000);
    } catch (err) {
      return { success: false, error: 'الخادم مشغول، حاول مرة أخرى' };
    }
  }

  let user = null, before = null;
  try {
    setup_();

    if (action === 'ping') return { success: true, message: 'تم الاتصال بنجاح', time: new Date().toISOString() };
    if (action === 'login') return login_(data);

    user = verifyToken_(req.token);
    if (!user) return { success: false, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى', authError: true };
    before = Object.assign({}, versions_());

    const handlers = {
      getData:          () => getData_(user, data.versions, data.force),
      getAllData:       () => getAllData_(user),
      // الفصول والمواد والمعلمين
      saveClass:        () => saveClass_(data),
      deleteClass:      () => deleteClass_(data),
      saveSubject:      () => saveSubject_(data),
      deleteSubject:    () => deleteSubject_(data),
      saveTeacher:      () => saveTeacher_(data),
      deleteTeacher:    () => deleteTeacher_(data),
      // الطلاب
      saveStudent:      () => saveStudent_(data),
      importStudents:   () => importStudents_(data),
      bulkImport:       () => bulkImport_(data, user),
      deleteStudent:    () => deleteStudent_(data),
      // خطة الحصص والجدول
      saveAssignment:   () => saveAssignment_(data),
      deleteAssignment: () => deleteById_('Assignments', data.id),
      saveTimetable:    () => saveTimetable_(data),
      // الحضور والغياب
      saveAttendance:   () => saveAttendance_(data, user),
      deleteAttendance: () => deleteById_('Attendance', data.id),
      // الامتحانات والدرجات
      saveExam:         () => saveExam_(data, user),
      deleteExam:       () => deleteById_('Exams', data.id),
      // المالية
      saveFeePlan:      () => saveFeePlan_(data),
      deleteFeePlan:    () => deleteById_('FeePlans', data.id),
      saveFeePayment:   () => saveFeePayment_(data, user),
      deleteFeePayment: () => deleteById_('FeePayments', data.id),
      saveExpense:      () => saveExpense_(data, user),
      deleteExpense:    () => deleteById_('Expenses', data.id),
      // الإعدادات والمستخدمين
      saveSettings:     () => saveSettings_(data),
      addUser:          () => addUser_(data),
      deleteUser:       () => deleteUser_(data, user),
      resetPassword:    () => resetPassword_(data),
      changePassword:   () => changePassword_(data, user),
      loadDemoData:     () => loadDemoData_()
    };

    const fn = handlers[action];
    if (!fn) return { success: false, error: 'إجراء غير معروف: ' + action };
    if (user.role !== 'admin' && (PERMS[user.role] || []).indexOf(action) < 0 && !READ_ACTIONS[action]) {
      return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
    }
    // منع تكرار نفس العملية (إعادة الإرسال من طابور الجهاز بعد انقطاع النت)
    const rid = /^[A-Za-z0-9_-]{8,64}$/.test(String(req.requestId || '')) && !READ_ACTIONS[action] ? 'rq:' + user.username + ':' + req.requestId : '';
    if (rid && CacheService.getScriptCache().get(rid)) {
      const prev = parseJson_(CacheService.getScriptCache().get(rid), {});
      return Object.assign({ success: true, duplicate: true }, prev, { changes: {}, versions: versions_() });
    }
    const result = fn();
    if (rid && result && result.success) CacheService.getScriptCache().put(rid, JSON.stringify({ id: result.id }), 21600);
    // نرجع للمتصفح ما تغيّر فقط بدل إعادة تحميل كل البيانات
    if (Object.keys(TOUCH_).length) {
      const versions = bumpVersions_();
      result.changes = collectChanges_(user, req.versions, before);
      result.versions = versions;
    }
    return result;
  } catch (err) {
    if (Object.keys(TOUCH_).length) bumpVersions_();
    return { success: false, error: String(err.message || err) };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/* ====================== أدوات عامة ====================== */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * الشيت المستخدم كقاعدة بيانات:
 * - لو السكريبت مربوط بشيت (Extensions -> Apps Script) يستخدم نفس الشيت.
 * - لو السكريبت مستقل (script.google.com) ينشئ شيت جديد مرة واحدة ويحفظ رقمه.
 */
let SS_CACHE_ = null;
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) {
    const props = PropertiesService.getScriptProperties();
    const id = props.getProperty('SPREADSHEET_ID');
    if (id) {
      ss = SpreadsheetApp.openById(id);
    } else {
      ss = SpreadsheetApp.create('إدارة المدرسة - قاعدة البيانات');
      props.setProperty('SPREADSHEET_ID', ss.getId());
    }
  }
  SS_CACHE_ = ss;
  return ss;
}

function sheet_(name) {
  return ss_().getSheetByName(name);
}

function headers_(name) {
  const sh = sheet_(name);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

function toCell_(h, v) {
  if (v === undefined || v === null) return '';
  if (TEXT_COLS[h] && typeof v === 'string' && v !== '' && /^[\d\s+\-\/.:]+$/.test(v)) return "'" + v;
  return v;
}

/* ---- ذاكرة الطلب الواحد: كل شيت يُقرأ مرة واحدة، وأي كتابة تُلغي نسخته ---- */
let READ_ = {};
/** ما تغيّر في هذا الطلب: { شيت: { ids: {}, deleted: {}, full: bool } } */
let TOUCH_ = {};
const KEY_COLS = { Users: 'Username', Settings: 'Key' };
const FULL_SHEETS = { Timetable: 1, Users: 1 };
/** شيتات بتاريخ: المتصفح يحمّل منها العام الحالي فقط (من تاريخ since)، والأقدم عند الطلب */
const DATED_SHEETS = { Attendance: 1, Exams: 1, FeePayments: 1, Expenses: 1 };
let SINCE_ = '';

function touch_(name, ids, deleted) {
  const t = TOUCH_[name] = TOUCH_[name] || { ids: {}, deleted: {}, full: !!FULL_SHEETS[name] };
  (ids || []).forEach(id => { if (id !== '' && id !== undefined) t.ids[String(id)] = 1; });
  (deleted || []).forEach(id => { t.deleted[String(id)] = 1; });
  if (!ids && !deleted) t.full = true;
  delete READ_[name];
}

function readSheet_(name) {
  if (!READ_[name]) READ_[name] = readSheetRaw_(name);
  return READ_[name];
}

function readSheetRaw_(name) {
  const values = sheet_(name).getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).map((row, i) => {
    const obj = { _row: i + 2 };
    headers.forEach((h, j) => {
      if (!h) return;
      const v = cellValue_(h, row[j]);
      obj[h] = v instanceof Date ? v.toISOString() : v;
    });
    return obj;
  });
}

/** تحويل قيمة خلية للقراءة: التواريخ في الأعمدة النصية تصبح yyyy-MM-dd، وباقي التواريخ تبقى Date */
function cellValue_(h, v) {
  if (v instanceof Date) return TEXT_COLS[h] ? dateKey_(v) : v;
  if (TEXT_COLS[h] && typeof v === 'string' && v.charAt(0) === "'") return v.slice(1);
  if (TEXT_COLS[h] && typeof v === 'number') return String(v);
  return v;
}

function appendObj_(name, obj) {
  appendRows_(name, [obj]);
}

function appendRows_(name, objs) {
  if (!objs.length) return;
  const headers = headers_(name);
  const sh = sheet_(name);
  const start = sh.getLastRow() + 1;
  sh.getRange(start, 1, objs.length, headers.length).setValues(objs.map(o => headers.map(h => toCell_(h, o[h]))));
  const key = KEY_COLS[name] || 'ID';
  touch_(name, objs.map(o => o[key]));
}

function updateRow_(name, rowNum, obj) {
  const headers = headers_(name);
  const range = sheet_(name).getRange(rowNum, 1, 1, headers.length);
  const current = range.getValues()[0];
  range.setValues([headers.map((h, j) => toCell_(h, obj[h] === undefined ? current[j] : obj[h]))]);
  const k = headers.indexOf(KEY_COLS[name] || 'ID');
  touch_(name, [k >= 0 ? cellValue_(headers[k], current[k]) : '']);
}

/** استبدال كل صفوف الشيت (للجدول الدراسي) */
function writeAll_(name, objs) {
  const sh = sheet_(name);
  const headers = headers_(name);
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), headers.length)).clearContent();
  if (objs.length) sh.getRange(2, 1, objs.length, headers.length).setValues(objs.map(o => headers.map(h => toCell_(h, o[h]))));
  touch_(name);
}

function deleteRow_(name, row) {
  sheet_(name).deleteRow(row._row);
  touch_(name, [], [row[KEY_COLS[name] || 'ID']]);
}

function findById_(name, id, key) {
  key = key || 'ID';
  return readSheet_(name).find(r => String(r[key]) === String(id));
}

function deleteById_(name, id) {
  const row = findById_(name, id);
  if (!row) throw new Error('السجل غير موجود');
  deleteRow_(name, row);
  return { success: true };
}

function newId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), 'GMT', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 9000 + 1000);
}

function num_(v) {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
}

function clean_(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}

function dateKey_(v) {
  if (!v) v = new Date();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) throw new Error('تاريخ غير صالح');
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function parseJson_(v, def) {
  if (v && typeof v === 'object') return v;
  try { return v ? JSON.parse(v) : def; } catch (e) { return def; }
}

function requireField_(v, msg) {
  if (!clean_(v)) throw new Error(msg);
  return clean_(v);
}

/* ====================== التهيئة ====================== */

let SETUP_OK_ = null;
function setupDone_() {
  if (SETUP_OK_ === null) {
    const props = PropertiesService.getScriptProperties();
    SETUP_OK_ = !!props.getProperty('TOKEN_SECRET') && props.getProperty('SCHEMA_VERSION') === SCHEMA_VERSION && Object.keys(SHEETS).every(n => ss_().getSheetByName(n));
  }
  return SETUP_OK_;
}

function setup_() {
  if (setupDone_()) return;
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) {
    props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  const ss = ss_();

  Object.keys(SHEETS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      return;
    }
    const existing = sh.getLastColumn() > 0 ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    const missing = SHEETS[name].filter(h => existing.indexOf(h) < 0);
    if (missing.length) {
      sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  });

  if (sheet_('Users').getLastRow() < 2) {
    appendObj_('Users', { Username: 'admin', Password_Hash: hash_('admin'), Role: 'admin', Teacher_ID: '', Created_At: new Date() });
  }
  if (sheet_('Settings').getLastRow() < 2) {
    appendRows_('Settings', [
      { Key: 'School_Name', Value: 'مدرستي' },
      { Key: 'Days', Value: JSON.stringify(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']) },
      { Key: 'Periods_Per_Day', Value: '7' },
      { Key: 'Absence_Alert', Value: '5' },
      { Key: 'Terms', Value: 'الترم الأول,الترم الثاني' }
    ]);
  }

  props.setProperty('SCHEMA_VERSION', SCHEMA_VERSION);
  SETUP_OK_ = true;
  bumpAll_();
}

/* ---- أرقام الإصدارات: كل شيت له رقم يزيد مع كل تعديل، فيجلب المتصفح الشيتات المتغيرة فقط ---- */
let VERSIONS_ = null;
function versions_() {
  if (!VERSIONS_) {
    const props = PropertiesService.getScriptProperties();
    let epoch = props.getProperty('VERSION_EPOCH');
    if (!epoch) { epoch = String(Date.now()); props.setProperty('VERSION_EPOCH', epoch); }
    const stored = parseJson_(props.getProperty('VERSIONS'), {});
    VERSIONS_ = {};
    Object.keys(SHEETS).forEach(n => { VERSIONS_[n] = Number(stored[n]) || Number(epoch); });
  }
  return VERSIONS_;
}

function bumpVersions_() {
  const props = PropertiesService.getScriptProperties();
  const stored = parseJson_(props.getProperty('VERSIONS'), {});
  const v = versions_();
  const now = Date.now();
  Object.keys(TOUCH_).forEach(n => { v[n] = Math.max(now, (Number(stored[n]) || v[n]) + 1); stored[n] = v[n]; });
  props.setProperty('VERSIONS', JSON.stringify(stored));
  return v;
}

/** بعد إعادة الإنشاء أو التعديل اليدوي في الشيت: كل المتصفحات تعيد التحميل الكامل */
function bumpAll_() {
  PropertiesService.getScriptProperties().setProperty('VERSION_EPOCH', String(Date.now()));
  PropertiesService.getScriptProperties().deleteProperty('VERSIONS');
  VERSIONS_ = null;
}

/** بيانات شيت كما يراها المستخدم (المعلم لا يرى المالية، وكلمات المرور لا تُرسل أبداً) */
function sheetForUser_(name, user) {
  if (user.role === 'teacher' && (name === 'FeePlans' || name === 'FeePayments' || name === 'Expenses')) return [];
  if (name === 'Users') {
    return user.role === 'admin' ? readSheet_('Users').map(u => ({ Username: String(u.Username), Role: u.Role, Teacher_ID: String(u.Teacher_ID || '') })) : [];
  }
  return sinceFilter_(name, strip_(readSheet_(name)));
}

function sinceFilter_(name, rows) {
  if (!SINCE_ || !DATED_SHEETS[name]) return rows;
  return rows.filter(r => { const d = String(r.Date || '').slice(0, 10); return !d || d >= SINCE_; });
}

/** جلب الشيتات التي تغيّرت فقط عن النسخة الموجودة عند المتصفح */
function getData_(user, known, force) {
  const versions = versions_();
  const data = {};
  Object.keys(SHEETS).forEach(name => {
    if (!force && known && String(known[name]) === String(versions[name])) return;
    data[name] = sheetForUser_(name, user);
  });
  return { success: true, me: user, versions: versions, data: data };
}

/**
 * ما تغيّر بسبب هذا الطلب: الصفوف المعدلة/المحذوفة فقط،
 * أو الشيت كاملاً لو كانت نسخة المتصفح قديمة (عدّله مستخدم آخر).
 */
function collectChanges_(user, known, before) {
  const out = {};
  Object.keys(TOUCH_).forEach(name => {
    const t = TOUCH_[name];
    const upToDate = known && before && String(known[name]) === String(before[name]);
    if (t.full || !upToDate || name === 'Users') { out[name] = { full: sheetForUser_(name, user) }; return; }
    if (user.role === 'teacher' && (name === 'FeePlans' || name === 'FeePayments' || name === 'Expenses')) return;
    const key = KEY_COLS[name] || 'ID';
    const rows = strip_(readSheet_(name).filter(r => t.ids[String(r[key])]));
    const present = {};
    rows.forEach(r => { present[String(r[key])] = 1; });
    out[name] = { rows: rows, deleted: Object.keys(t.deleted).filter(id => !present[id]) };
  });
  return out;
}

/* ====================== المصادقة ====================== */

function hash_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'school::' + text, Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function sign_(payload) {
  const secret = PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret));
}

function makeToken_(username) {
  const exp = Date.now() + TOKEN_DAYS * 24 * 3600 * 1000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ u: username, e: exp }), Utilities.Charset.UTF_8);
  return payload + '.' + sign_(payload);
}

function verifyToken_(token) {
  if (!token || token.indexOf('.') < 0) return null;
  const parts = token.split('.');
  if (sign_(parts[0]) !== parts[1]) return null;
  let data;
  try {
    data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
  } catch (e) { return null; }
  if (!data.e || data.e < Date.now()) return null;
  // بيانات المستخدم في الكاش 10 دقائق بدل قراءة شيت المستخدمين مع كل طلب
  const cache = CacheService.getScriptCache();
  const cached = cache.get('u:' + data.u);
  if (cached) return JSON.parse(cached);
  const u = findById_('Users', data.u, 'Username');
  if (!u) return null;
  const pu = publicUser_(u);
  cache.put('u:' + data.u, JSON.stringify(pu), 600);
  return pu;
}

function uncacheUser_(username) {
  CacheService.getScriptCache().remove('u:' + String(username));
}

function publicUser_(u) {
  return { username: String(u.Username), role: ROLES.indexOf(u.Role) >= 0 ? u.Role : 'staff', teacherId: String(u.Teacher_ID || '') };
}

function login_(data) {
  const u = findById_('Users', clean_(data.username), 'Username');
  if (!u || u.Password_Hash !== hash_(clean_(data.password))) {
    return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  }
  return { success: true, user: publicUser_(u), token: makeToken_(String(u.Username)) };
}

function addUser_(data) {
  const username = clean_(data.username);
  const password = clean_(data.password);
  if (!username || !password) throw new Error('أدخل اسم المستخدم وكلمة المرور');
  if (password.length < 4) throw new Error('كلمة المرور قصيرة (4 أحرف على الأقل)');
  if (findById_('Users', username, 'Username')) throw new Error('اسم المستخدم موجود بالفعل');
  const role = ROLES.indexOf(data.role) >= 0 ? data.role : 'staff';
  const teacherId = role === 'teacher' ? clean_(data.teacherId) : '';
  if (role === 'teacher' && !findById_('Teachers', teacherId)) throw new Error('اختر المعلم المرتبط بهذا الحساب');
  appendObj_('Users', { Username: username, Password_Hash: hash_(password), Role: role, Teacher_ID: teacherId, Created_At: new Date() });
  return { success: true };
}

function deleteUser_(data, user) {
  if (clean_(data.username) === user.username) throw new Error('لا يمكنك حذف حسابك الحالي');
  const u = findById_('Users', data.username, 'Username');
  if (!u) throw new Error('المستخدم غير موجود');
  deleteRow_('Users', u);
  uncacheUser_(u.Username);
  return { success: true };
}

function resetPassword_(data) {
  const u = findById_('Users', data.username, 'Username');
  if (!u) throw new Error('المستخدم غير موجود');
  if (clean_(data.password).length < 4) throw new Error('كلمة المرور قصيرة (4 أحرف على الأقل)');
  updateRow_('Users', u._row, { Password_Hash: hash_(clean_(data.password)) });
  return { success: true };
}

function changePassword_(data, user) {
  const u = findById_('Users', user.username, 'Username');
  if (!u || u.Password_Hash !== hash_(clean_(data.oldPassword))) throw new Error('كلمة المرور الحالية غير صحيحة');
  if (clean_(data.newPassword).length < 4) throw new Error('كلمة المرور الجديدة قصيرة (4 أحرف على الأقل)');
  updateRow_('Users', u._row, { Password_Hash: hash_(clean_(data.newPassword)) });
  return { success: true };
}

/* ====================== جلب البيانات ====================== */

function strip_(rows) {
  return rows.map(r => { const o = Object.assign({}, r); delete o._row; return o; });
}

function getAllData_(user) {
  const result = { success: true, me: user };
  const hidden = user.role === 'teacher' ? { FeePlans: 1, FeePayments: 1, Expenses: 1 } : {};
  Object.keys(SHEETS).forEach(name => {
    if (name === 'Users') return;
    result[name] = hidden[name] ? [] : strip_(readSheet_(name));
  });
  result.Users = user.role === 'admin'
    ? readSheet_('Users').map(u => ({ Username: String(u.Username), Role: u.Role, Teacher_ID: String(u.Teacher_ID || '') }))
    : [];
  return result;
}

/* ====================== الفصول والمواد والمعلمين ====================== */

function saveClass_(data) {
  const name = requireField_(data.Name, 'أدخل اسم الفصل');
  const dup = readSheet_('Classes').find(c => String(c.Name) === name && String(c.ID) !== String(data.ID || ''));
  if (dup) throw new Error('يوجد فصل بنفس الاسم');
  const obj = { Name: name, Grade: clean_(data.Grade), Section: clean_(data.Section), Room: clean_(data.Room), Homeroom_Teacher_ID: clean_(data.Homeroom_Teacher_ID), Notes: clean_(data.Notes) };
  if (data.ID) {
    const row = findById_('Classes', data.ID);
    if (!row) throw new Error('الفصل غير موجود');
    updateRow_('Classes', row._row, obj);
  } else {
    obj.ID = newId_('CLS'); obj.Created_At = new Date();
    appendObj_('Classes', obj);
  }
  return { success: true };
}

function deleteClass_(data) {
  const id = String(data.id);
  if (readSheet_('Students').some(s => String(s.Class_ID) === id)) throw new Error('لا يمكن حذف فصل به طلاب. انقل الطلاب أولاً.');
  if (readSheet_('Assignments').some(a => String(a.Class_ID) === id)) throw new Error('احذف خطة حصص هذا الفصل أولاً.');
  deleteById_('Classes', id);
  writeAll_('Timetable', strip_(readSheet_('Timetable')).filter(t => String(t.Class_ID) !== id));
  return { success: true };
}

function saveSubject_(data) {
  const name = requireField_(data.Name, 'أدخل اسم المادة');
  const dup = readSheet_('Subjects').find(s => String(s.Name) === name && String(s.ID) !== String(data.ID || ''));
  if (dup) throw new Error('المادة موجودة بالفعل');
  const obj = { Name: name, Color: clean_(data.Color), Notes: clean_(data.Notes) };
  if (data.ID) {
    const row = findById_('Subjects', data.ID);
    if (!row) throw new Error('المادة غير موجودة');
    updateRow_('Subjects', row._row, obj);
  } else {
    obj.ID = newId_('SUB'); obj.Created_At = new Date();
    appendObj_('Subjects', obj);
  }
  return { success: true };
}

function deleteSubject_(data) {
  const id = String(data.id);
  if (readSheet_('Assignments').some(a => String(a.Subject_ID) === id)) throw new Error('المادة مستخدمة في خطة الحصص');
  if (readSheet_('Exams').some(x => String(x.Subject_ID) === id)) throw new Error('المادة عليها امتحانات مسجلة');
  return deleteById_('Subjects', id);
}

function saveTeacher_(data) {
  const name = requireField_(data.Name, 'أدخل اسم المعلم');
  const unavailable = (Array.isArray(data.Unavailable) ? data.Unavailable : parseJson_(data.Unavailable, []))
    .map(String).filter(s => /^\d+-\d+$/.test(s));
  const obj = {
    Name: name, Phone: clean_(data.Phone), Specialty: clean_(data.Specialty),
    Max_Per_Day: Math.max(0, Math.floor(num_(data.Max_Per_Day))),
    Unavailable: JSON.stringify(unavailable), Notes: clean_(data.Notes)
  };
  if (data.ID) {
    const row = findById_('Teachers', data.ID);
    if (!row) throw new Error('المعلم غير موجود');
    updateRow_('Teachers', row._row, obj);
  } else {
    obj.ID = newId_('TCH'); obj.Created_At = new Date();
    appendObj_('Teachers', obj);
  }
  return { success: true };
}

function deleteTeacher_(data) {
  const id = String(data.id);
  if (readSheet_('Assignments').some(a => String(a.Teacher_ID) === id)) throw new Error('المعلم مسند له حصص في خطة الحصص. غيّرها أولاً.');
  if (readSheet_('Users').some(u => String(u.Teacher_ID) === id)) throw new Error('المعلم مرتبط بحساب مستخدم. احذف الحساب أولاً.');
  return deleteById_('Teachers', id);
}

/* ====================== الطلاب ====================== */

function nextStudentCode_(students) {
  let max = 0;
  students.forEach(s => { const n = parseInt(s.Code, 10); if (!isNaN(n) && n > max) max = n; });
  return max + 1;
}

function studentObj_(data) {
  return {
    Name: requireField_(data.Name, 'أدخل اسم الطالب'),
    Class_ID: requireField_(data.Class_ID, 'اختر الفصل'),
    Gender: clean_(data.Gender),
    Birth_Date: clean_(data.Birth_Date),
    Guardian_Name: clean_(data.Guardian_Name),
    Guardian_Phone: clean_(data.Guardian_Phone).replace(/\s+/g, ''),
    Address: clean_(data.Address),
    Discount: Math.max(0, num_(data.Discount)),
    Status: clean_(data.Status) || 'نشط',
    Notes: clean_(data.Notes)
  };
}

function saveStudent_(data) {
  const obj = studentObj_(data);
  if (!findById_('Classes', obj.Class_ID)) throw new Error('الفصل غير موجود');
  const students = readSheet_('Students');
  if (data.ID) {
    const row = students.find(s => String(s.ID) === String(data.ID));
    if (!row) throw new Error('الطالب غير موجود');
    updateRow_('Students', row._row, obj);
  } else {
    obj.ID = newId_('STU'); obj.Code = String(nextStudentCode_(students)); obj.Created_At = new Date();
    appendObj_('Students', obj);
  }
  return { success: true };
}

function importStudents_(data) {
  const classId = requireField_(data.Class_ID, 'اختر الفصل');
  if (!findById_('Classes', classId)) throw new Error('الفصل غير موجود');
  const rows = Array.isArray(data.rows) ? data.rows : [];
  if (!rows.length) throw new Error('لا توجد أسماء للاستيراد');
  if (rows.length > 500) throw new Error('الحد الأقصى 500 طالب في المرة الواحدة');
  const students = readSheet_('Students');
  let code = nextStudentCode_(students);
  const now = new Date();
  const objs = rows.filter(r => clean_(r.Name)).map((r, i) => {
    const o = studentObj_(Object.assign({}, r, { Class_ID: classId }));
    o.ID = newId_('STU') + '-' + i; o.Code = String(code++); o.Created_At = now;
    return o;
  });
  appendRows_('Students', objs);
  return { success: true, count: objs.length };
}

function deleteStudent_(data) {
  const id = String(data.id);
  if (readSheet_('FeePayments').some(p => String(p.Student_ID) === id)) throw new Error('للطالب مدفوعات مسجلة. غيّر حالته إلى "منقول" بدلاً من الحذف.');
  return deleteById_('Students', id);
}

/* ====================== خطة الحصص والجدول ====================== */

function saveAssignment_(data) {
  const classId = requireField_(data.Class_ID, 'اختر الفصل');
  const subjectId = requireField_(data.Subject_ID, 'اختر المادة');
  const teacherId = requireField_(data.Teacher_ID, 'اختر المعلم');
  const periods = Math.floor(num_(data.Periods));
  if (periods < 1 || periods > 30) throw new Error('عدد الحصص الأسبوعية غير صحيح');
  if (!findById_('Classes', classId)) throw new Error('الفصل غير موجود');
  if (!findById_('Subjects', subjectId)) throw new Error('المادة غير موجودة');
  if (!findById_('Teachers', teacherId)) throw new Error('المعلم غير موجود');
  const all = readSheet_('Assignments');
  const dup = all.find(a => String(a.Class_ID) === classId && String(a.Subject_ID) === subjectId && String(a.ID) !== String(data.ID || ''));
  if (dup) throw new Error('هذه المادة مضافة بالفعل لهذا الفصل');
  const obj = { Class_ID: classId, Subject_ID: subjectId, Teacher_ID: teacherId, Periods: periods, Max_Per_Day: Math.max(0, Math.floor(num_(data.Max_Per_Day))), Notes: clean_(data.Notes) };
  if (data.ID) {
    const row = all.find(a => String(a.ID) === String(data.ID));
    if (!row) throw new Error('السجل غير موجود');
    updateRow_('Assignments', row._row, obj);
  } else {
    obj.ID = newId_('ASG');
    appendObj_('Assignments', obj);
  }
  return { success: true };
}

function saveTimetable_(data) {
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const days = parseJson_(setting_('Days'), []).length || 5;
  const periods = num_(setting_('Periods_Per_Day')) || 7;
  const seen = {};
  const clean = [];
  rows.forEach(r => {
    const d = Math.floor(num_(r.Day)), p = Math.floor(num_(r.Period));
    if (d < 0 || d >= days || p < 0 || p >= periods) return;
    const key = r.Class_ID + '|' + d + '|' + p;
    if (seen[key]) throw new Error('يوجد أكثر من حصة لنفس الفصل في نفس الوقت');
    seen[key] = 1;
    clean.push({ Class_ID: clean_(r.Class_ID), Day: d, Period: p, Subject_ID: clean_(r.Subject_ID), Teacher_ID: clean_(r.Teacher_ID), Assignment_ID: clean_(r.Assignment_ID), Locked: r.Locked ? 'نعم' : '' });
  });
  writeAll_('Timetable', clean);
  saveSetting_('Timetable_Saved_At', new Date().toISOString());
  return { success: true, count: clean.length };
}

/* ====================== الحضور والغياب ====================== */

function saveAttendance_(data, user) {
  const date = dateKey_(data.Date);
  const kind = data.Kind === 'معلمين' ? 'معلمين' : 'طلاب';
  if (kind === 'معلمين' && user.role === 'teacher') throw new Error('تسجيل حضور المعلمين متاح للإدارة فقط');
  const classId = kind === 'طلاب' ? requireField_(data.Class_ID, 'اختر الفصل') : '';
  const input = parseJson_(data.Records, {});
  const records = {};
  Object.keys(input).forEach(k => { if (ATT_CODES[input[k]] && !(kind === 'معلمين' && input[k] === 'ه')) records[k] = input[k]; });

  let total;
  if (kind === 'طلاب') {
    if (!findById_('Classes', classId)) throw new Error('الفصل غير موجود');
    total = readSheet_('Students').filter(s => String(s.Class_ID) === classId && s.Status !== 'منقول').length;
  } else {
    total = readSheet_('Teachers').length;
  }
  const count = c => Object.keys(records).filter(k => records[k] === c).length;
  const absent = count('غ'), late = count('ت'), excused = count('ع'), escaped = count('ه'), permitted = count('إ');
  const id = 'ATT-' + date + '-' + (kind === 'طلاب' ? classId : 'TEACHERS');
  const obj = {
    Date: date, Kind: kind, Class_ID: classId, Records: JSON.stringify(records),
    Present: Math.max(0, total - absent - excused), Absent: absent, Late: late, Excused: excused, Escaped: escaped, Permitted: permitted,
    User: user.username, Updated_At: new Date()
  };
  const row = findById_('Attendance', id);
  if (row) updateRow_('Attendance', row._row, obj);
  else { obj.ID = id; appendObj_('Attendance', obj); }
  return { success: true, id: id };
}

/* ====================== الامتحانات والدرجات ====================== */

function saveExam_(data, user) {
  const obj = {
    Name: requireField_(data.Name, 'أدخل اسم الامتحان'),
    Term: clean_(data.Term),
    Class_ID: requireField_(data.Class_ID, 'اختر الفصل'),
    Subject_ID: requireField_(data.Subject_ID, 'اختر المادة'),
    Date: dateKey_(data.Date),
    Max_Score: num_(data.Max_Score),
    Pass_Score: num_(data.Pass_Score)
  };
  if (obj.Max_Score <= 0) throw new Error('أدخل الدرجة النهائية');
  if (obj.Pass_Score < 0 || obj.Pass_Score > obj.Max_Score) throw new Error('درجة النجاح غير صحيحة');
  if (data.Scores !== undefined) {
    const input = parseJson_(data.Scores, {});
    const scores = {};
    Object.keys(input).forEach(k => {
      const v = input[k];
      if (v === '' || v === null || v === undefined) return;
      if (v === 'غ') { scores[k] = 'غ'; return; }
      const n = Number(v);
      if (isNaN(n) || n < 0 || n > obj.Max_Score) throw new Error('درجة غير صحيحة: ' + v + ' (النهائية ' + obj.Max_Score + ')');
      scores[k] = n;
    });
    obj.Scores = JSON.stringify(scores);
  }
  obj.User = user.username;
  if (data.ID) {
    const row = findById_('Exams', data.ID);
    if (!row) throw new Error('الامتحان غير موجود');
    updateRow_('Exams', row._row, obj);
    return { success: true, id: data.ID };
  }
  obj.ID = newId_('EXM'); obj.Created_At = new Date();
  if (obj.Scores === undefined) obj.Scores = '{}';
  appendObj_('Exams', obj);
  return { success: true, id: obj.ID };
}

/* ====================== الاستيراد من Excel ====================== */

/**
 * تحديث الموجود وإضافة الجديد دفعة واحدة (قراءة واحدة + كتابة واحدة للشيت).
 * keys(obj): مفاتيح المطابقة بالترتيب (أول مفتاح موجود هو المعتمد).
 * build(item, existing): الحقول المراد كتابتها (existing = null للجديد).
 */
function upsert_(name, items, keys, build) {
  const sh = sheet_(name);
  const headers = headers_(name);
  const last = sh.getLastRow();
  const raw = last > 1 ? sh.getRange(2, 1, last - 1, headers.length).getValues() : [];
  const all = raw.map(r => { const o = {}; headers.forEach((h, j) => { if (h) o[h] = cellValue_(h, r[j]); }); return o; });
  const existingCount = all.length;
  const index = {};
  const register = (o, i) => keys(o).forEach(k => { if (k && index[k] === undefined) index[k] = i; });
  all.forEach(register);
  let added = 0, updated = 0;
  const changed = {};
  items.forEach(it => {
    let i;
    keys(it).some(k => { if (k && index[k] !== undefined) { i = index[k]; return true; } return false; });
    if (i !== undefined) {
      Object.assign(all[i], build(it, all[i]));
      if (i < existingCount && !changed[i]) { changed[i] = 1; updated++; }
      register(all[i], i);
    } else {
      all.push(build(it, null));
      register(all[all.length - 1], all.length - 1);
      added++;
    }
  });
  if (updated) {
    sh.getRange(2, 1, existingCount, headers.length).setValues(all.slice(0, existingCount).map(o => headers.map(h => toCell_(h, o[h]))));
    touch_(name, Object.keys(changed).map(i => all[i][KEY_COLS[name] || 'ID']));
  }
  appendRows_(name, all.slice(existingCount));
  return { added: added, updated: updated, all: all };
}

const nameKey_ = v => clean_(v).replace(/\s+/g, ' ').toLowerCase();
const pick_ = (v, old) => (clean_(v) !== '' ? clean_(v) : (old === undefined ? '' : old));

function rowError_(sheetName, it, msg) {
  return new Error(sheetName + ' - صف ' + (it._row || '?') + ': ' + msg);
}

function bulkImport_(data, user) {
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const teachers = Array.isArray(data.teachers) ? data.teachers : [];
  const classes = Array.isArray(data.classes) ? data.classes : [];
  const students = Array.isArray(data.students) ? data.students : [];
  if (user.role !== 'admin' && (subjects.length || teachers.length || classes.length)) throw new Error('استيراد المواد والمعلمين والفصول متاح للمدير فقط');
  if (subjects.length + teachers.length + classes.length + students.length === 0) throw new Error('الملف لا يحتوي على بيانات للاستيراد');
  if (students.length > 3000) throw new Error('الحد الأقصى 3000 طالب في المرة الواحدة');
  const now = new Date();
  const result = {};
  let seq = 0;
  const id = p => newId_(p) + '-' + (seq++);

  // المواد
  subjects.forEach(it => { if (!clean_(it.Name)) throw rowError_('المواد', it, 'اسم المادة مطلوب'); });
  if (subjects.length) {
    const colorsUsed = readSheet_('Subjects').length;
    const palette = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b'];
    let n = colorsUsed;
    const r = upsert_('Subjects', subjects, o => ['n:' + nameKey_(o.Name)], (it, old) => old
      ? { Notes: pick_(it.Notes, old.Notes) }
      : { ID: id('SUB'), Name: clean_(it.Name), Color: palette[(n++) % palette.length], Notes: clean_(it.Notes), Created_At: now });
    result.subjects = { added: r.added, updated: r.updated };
  }

  // المعلمين
  teachers.forEach(it => {
    if (!clean_(it.Name)) throw rowError_('المعلمين', it, 'اسم المعلم مطلوب');
    if (clean_(it.Max_Per_Day) !== '' && (isNaN(Number(it.Max_Per_Day)) || Number(it.Max_Per_Day) < 0)) throw rowError_('المعلمين', it, 'أقصى حصص في اليوم يجب أن يكون رقماً');
  });
  if (teachers.length) {
    const r = upsert_('Teachers', teachers, o => ['n:' + nameKey_(o.Name)], (it, old) => {
      const o = {
        Specialty: pick_(it.Specialty, old && old.Specialty), Phone: pick_(it.Phone, old && old.Phone),
        Max_Per_Day: clean_(it.Max_Per_Day) !== '' ? Math.floor(num_(it.Max_Per_Day)) : (old ? old.Max_Per_Day : 0),
        Notes: pick_(it.Notes, old && old.Notes)
      };
      if (!old) { o.ID = id('TCH'); o.Name = clean_(it.Name); o.Unavailable = '[]'; o.Created_At = now; }
      return o;
    });
    result.teachers = { added: r.added, updated: r.updated };
  }

  // الفصول
  const teacherByName = {};
  readSheet_('Teachers').forEach(t => { teacherByName[nameKey_(t.Name)] = String(t.ID); });
  classes.forEach(it => {
    if (!clean_(it.Name)) throw rowError_('الفصول', it, 'اسم الفصل مطلوب');
    if (clean_(it.Homeroom) && !teacherByName[nameKey_(it.Homeroom)]) throw rowError_('الفصول', it, 'رائد الفصل "' + clean_(it.Homeroom) + '" غير موجود في المعلمين');
  });
  if (classes.length) {
    const r = upsert_('Classes', classes, o => ['n:' + nameKey_(o.Name)], (it, old) => {
      const o = {
        Grade: pick_(it.Grade, old && old.Grade), Section: pick_(it.Section, old && old.Section), Room: pick_(it.Room, old && old.Room),
        Homeroom_Teacher_ID: clean_(it.Homeroom) ? teacherByName[nameKey_(it.Homeroom)] : (old ? old.Homeroom_Teacher_ID : ''),
        Notes: pick_(it.Notes, old && old.Notes)
      };
      if (!old) { o.ID = id('CLS'); o.Name = clean_(it.Name); o.Created_At = now; }
      return o;
    });
    result.classes = { added: r.added, updated: r.updated };
  }

  // الطلاب
  if (students.length) {
    const classByName = {};
    readSheet_('Classes').forEach(c => { classByName[nameKey_(c.Name)] = String(c.ID); });
    const genders = { 'ذكر': 'ذكر', 'ولد': 'ذكر', 'm': 'ذكر', 'male': 'ذكر', 'أنثى': 'أنثى', 'انثى': 'أنثى', 'أنثي': 'أنثى', 'بنت': 'أنثى', 'f': 'أنثى', 'female': 'أنثى' };
    const items = students.map(it => {
      if (!clean_(it.Name)) throw rowError_('الطلاب', it, 'اسم الطالب مطلوب');
      const classId = classByName[nameKey_(it.Class)];
      if (!classId) throw rowError_('الطلاب', it, clean_(it.Class) ? 'الفصل "' + clean_(it.Class) + '" غير موجود' : 'الفصل مطلوب');
      if (clean_(it.Gender) && !genders[clean_(it.Gender).toLowerCase()]) throw rowError_('الطلاب', it, 'النوع يجب أن يكون ذكر أو أنثى');
      if (clean_(it.Status) && ['نشط', 'منقول'].indexOf(clean_(it.Status)) < 0) throw rowError_('الطلاب', it, 'الحالة يجب أن تكون نشط أو منقول');
      if (clean_(it.Discount) !== '' && (isNaN(Number(it.Discount)) || Number(it.Discount) < 0)) throw rowError_('الطلاب', it, 'الخصم يجب أن يكون رقماً');
      if (clean_(it.Birth_Date) && !/^\d{4}-\d{2}-\d{2}$/.test(clean_(it.Birth_Date))) throw rowError_('الطلاب', it, 'تاريخ الميلاد يجب أن يكون بالشكل 2015-09-30');
      return Object.assign({}, it, { Class_ID: classId, Gender: genders[clean_(it.Gender).toLowerCase()] || '' });
    });
    let code = nextStudentCode_(readSheet_('Students'));
    const r = upsert_('Students', items,
      o => [clean_(o.Code) ? 'c:' + clean_(o.Code) : '', 'n:' + nameKey_(o.Name) + '|' + o.Class_ID],
      (it, old) => {
        const o = {
          Class_ID: it.Class_ID, Gender: it.Gender || (old ? old.Gender : ''), Birth_Date: pick_(it.Birth_Date, old && old.Birth_Date),
          Guardian_Name: pick_(it.Guardian_Name, old && old.Guardian_Name), Guardian_Phone: pick_(clean_(it.Guardian_Phone).replace(/\s+/g, ''), old && old.Guardian_Phone),
          Address: pick_(it.Address, old && old.Address), Discount: clean_(it.Discount) !== '' ? num_(it.Discount) : (old ? old.Discount : 0),
          Status: pick_(it.Status, old ? old.Status : 'نشط'), Notes: pick_(it.Notes, old && old.Notes)
        };
        if (old) { o.Name = clean_(it.Name); }
        else { o.ID = id('STU'); o.Name = clean_(it.Name); o.Code = clean_(it.Code) || String(code++); o.Created_At = now; }
        return o;
      });
    result.students = { added: r.added, updated: r.updated };
  }
  return { success: true, result: result };
}

/* ====================== المالية ====================== */

function saveFeePlan_(data) {
  const obj = { Name: requireField_(data.Name, 'أدخل اسم البند'), Grade: clean_(data.Grade), Amount: num_(data.Amount), Notes: clean_(data.Notes) };
  if (obj.Amount <= 0) throw new Error('أدخل المبلغ');
  if (data.ID) {
    const row = findById_('FeePlans', data.ID);
    if (!row) throw new Error('البند غير موجود');
    updateRow_('FeePlans', row._row, obj);
  } else {
    obj.ID = newId_('FEE'); obj.Created_At = new Date();
    appendObj_('FeePlans', obj);
  }
  return { success: true };
}

/** رقم يولّده الجهاز (للحفظ بدون انتظار)؛ لو سبق حفظه نرجع نجاحاً بدل التكرار */
function clientId_(name, prefix, id) {
  id = clean_(id);
  if (!id) return { id: newId_(prefix) };
  if (!new RegExp('^' + prefix + '-[A-Za-z0-9-]{4,40}$').test(id)) throw new Error('رقم غير صالح');
  return { id: id, exists: !!findById_(name, id) };
}

function saveFeePayment_(data, user) {
  const amount = num_(data.Amount);
  if (amount <= 0) throw new Error('أدخل المبلغ');
  const st = findById_('Students', data.Student_ID);
  if (!st) throw new Error('الطالب غير موجود');
  const cid = clientId_('FeePayments', 'RCP', data.ID);
  if (cid.exists) return { success: true, id: cid.id, duplicate: true };
  const id = cid.id;
  appendObj_('FeePayments', { ID: id, Date: dateKey_(data.Date), Student_ID: st.ID, Amount: amount, Notes: clean_(data.Notes), User: user.username });
  return { success: true, id: id };
}

function saveExpense_(data, user) {
  const amount = num_(data.Amount);
  if (amount <= 0) throw new Error('أدخل المبلغ');
  const cid = clientId_('Expenses', 'EXP', data.ID);
  if (cid.exists) return { success: true, id: cid.id, duplicate: true };
  appendObj_('Expenses', {
    ID: cid.id, Date: dateKey_(data.Date), Description: requireField_(data.Description, 'أدخل البيان'),
    Category: clean_(data.Category), Amount: amount, Notes: clean_(data.Notes), User: user.username
  });
  return { success: true, id: cid.id };
}

/* ====================== الإعدادات ====================== */

function setting_(key) {
  const s = readSheet_('Settings').find(r => r.Key === key);
  return s ? s.Value : '';
}

function saveSetting_(key, value) {
  const row = readSheet_('Settings').find(s => s.Key === key);
  if (row) updateRow_('Settings', row._row, { Value: String(value) });
  else appendObj_('Settings', { Key: key, Value: String(value) });
}

function saveSettings_(data) {
  const values = data.values || {};
  Object.keys(values).forEach(k => {
    if (SETTING_KEYS.indexOf(k) < 0) return;
    let v = values[k];
    if (k === 'Days') {
      const arr = (Array.isArray(v) ? v : parseJson_(v, [])).map(clean_).filter(String);
      if (!arr.length) throw new Error('اختر أيام الدراسة');
      v = JSON.stringify(arr);
    }
    if (k === 'Periods_Per_Day') {
      const n = Math.floor(num_(v));
      if (n < 1 || n > 12) throw new Error('عدد الحصص اليومية يجب أن يكون من 1 إلى 12');
      v = String(n);
    }
    saveSetting_(k, clean_(v));
  });
  return { success: true };
}

/* ====================== بيانات تجريبية ====================== */

function loadDemoData_() {
  if (readSheet_('Classes').length || readSheet_('Teachers').length) throw new Error('البيانات التجريبية تُحمّل فقط على قاعدة بيانات فارغة (بدون فصول أو معلمين)');
  const now = new Date();
  const subjects = [
    ['لغة عربية', '#ef4444', 6], ['رياضيات', '#3b82f6', 6], ['لغة إنجليزية', '#8b5cf6', 5], ['علوم', '#10b981', 4],
    ['دراسات اجتماعية', '#f59e0b', 3], ['تربية دينية', '#14b8a6', 2], ['حاسب آلي', '#6366f1', 2], ['تربية فنية', '#ec4899', 2], ['تربية رياضية', '#84cc16', 2]
  ].map((s, i) => ({ ID: 'SUB-D' + (i + 1), Name: s[0], Color: s[1], Notes: '', Created_At: now, periods: s[2] }));

  const teacherSpecs = [
    ['أحمد محمود', 0], ['منى السيد', 0], ['محمد علي', 1], ['هبة حسن', 1], ['سارة إبراهيم', 2], ['خالد عبد الله', 2],
    ['ياسر فتحي', 3], ['رانيا كمال', 4], ['الشيخ عمر', 5], ['إيمان صلاح', 6], ['نادية فؤاد', 7], ['طارق سمير', 8]
  ];
  const teachers = teacherSpecs.map((t, i) => ({ ID: 'TCH-D' + (i + 1), Name: t[0], Phone: '010' + String(10000000 + i * 1234567).slice(0, 8), Specialty: subjects[t[1]].Name, Max_Per_Day: 0, Unavailable: '[]', Notes: '', Created_At: now, sub: t[1] }));

  const classNames = [['الصف الأول', 'أ'], ['الصف الأول', 'ب'], ['الصف الثاني', 'أ'], ['الصف الثاني', 'ب'], ['الصف الثالث', 'أ'], ['الصف الثالث', 'ب']];
  const classes = classNames.map((c, i) => ({ ID: 'CLS-D' + (i + 1), Name: c[0].replace('الصف ', '') + ' ' + c[1], Grade: c[0], Section: c[1], Room: String(101 + i), Homeroom_Teacher_ID: '', Notes: '', Created_At: now }));

  const assignments = [];
  classes.forEach((c, ci) => {
    subjects.forEach((s, si) => {
      const options = teachers.filter(t => t.sub === si);
      const t = options[options.length > 1 ? Math.floor(ci / 3) % options.length : 0];
      assignments.push({ ID: 'ASG-D' + ci + '-' + si, Class_ID: c.ID, Subject_ID: s.ID, Teacher_ID: t.ID, Periods: s.periods, Max_Per_Day: 0, Notes: '' });
    });
  });

  const first = ['محمد', 'أحمد', 'يوسف', 'عمر', 'علي', 'مريم', 'فاطمة', 'سلمى', 'نور', 'ملك', 'حمزة', 'آدم', 'جنى', 'ليلى', 'زياد', 'هنا'];
  const last = ['حسن', 'إبراهيم', 'عبد الرحمن', 'مصطفى', 'السيد', 'كامل', 'شريف', 'فاروق'];
  const students = [];
  let code = 1;
  classes.forEach((c, ci) => {
    for (let i = 0; i < 12; i++) {
      const fn = first[(i * 3 + ci) % first.length];
      students.push({
        ID: 'STU-D' + code, Code: String(code), Name: fn + ' ' + last[(i + ci) % last.length] + ' ' + last[(i * 5 + ci + 3) % last.length],
        Class_ID: c.ID, Gender: ['مريم', 'فاطمة', 'سلمى', 'نور', 'ملك', 'جنى', 'ليلى', 'هنا'].indexOf(fn) >= 0 ? 'أنثى' : 'ذكر',
        Birth_Date: '', Guardian_Name: '', Guardian_Phone: '011' + String(20000000 + code * 7919).slice(0, 8), Address: '',
        Discount: 0, Status: 'نشط', Notes: '', Created_At: now
      });
      code++;
    }
  });

  const strip = (arr, extra) => arr.map(o => { const c = Object.assign({}, o); extra.forEach(k => delete c[k]); return c; });
  appendRows_('Subjects', strip(subjects, ['periods']));
  appendRows_('Teachers', strip(teachers, ['sub']));
  appendRows_('Classes', classes);
  appendRows_('Assignments', assignments);
  appendRows_('Students', students);
  appendRows_('FeePlans', [
    { ID: 'FEE-D1', Name: 'مصروفات دراسية', Grade: '', Amount: 3000, Notes: '', Created_At: now },
    { ID: 'FEE-D2', Name: 'كتب', Grade: 'الصف الثالث', Amount: 500, Notes: '', Created_At: now }
  ]);
  return { success: true };
}
