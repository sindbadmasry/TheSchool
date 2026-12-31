/**
 * منطق نظام إدارة المدرسة (بدون أي خادم): التحقق، الحسابات، الاستيراد، البيانات التجريبية.
 * ------------------------------------------------------------
 * يعمل داخل المتصفح (وفي Node للاختبارات) على نسخة البيانات الموجودة على الجهاز:
 *   SchoolEngine.run(action, data, user, cache) ← ينفّذ العملية على نسخة في الذاكرة ويرجع ما تغيّر،
 *   ثم firebase-backend.js يكتب التغييرات في Firestore داخل معاملة واحدة.
 * كل "جدول" (Sheet) هنا = مجموعة صفوف بأعمدة ثابتة (SHEETS).
 */
(function (root) {
'use strict';

const SHEETS = {
  /** Gender_Mode: مشترك / بنين / بنات (يحدده توزيع الطلاب التلقائي) */
  Classes:     ['ID', 'Name', 'Grade', 'Section', 'Room', 'Homeroom_Teacher_ID', 'Notes', 'Created_At', 'Gender_Mode'],
  Subjects:    ['ID', 'Name', 'Color', 'Notes', 'Created_At', 'Period_Range'],
  /** Quota_X = النصاب في الوضع المخصص */
  Teachers:    ['ID', 'Name', 'Phone', 'Specialty', 'Max_Per_Day', 'Unavailable', 'Notes', 'Created_At', 'Quota', 'Quota_X'],
  Students:    ['ID', 'Code', 'Name', 'Class_ID', 'Gender', 'Birth_Date', 'Guardian_Name', 'Guardian_Phone', 'Address', 'Discount', 'Status', 'Notes', 'Created_At', 'Fee_Status', 'Fee_Note', 'Fee_Year', 'Transfer_To', 'Transfer_Date', 'Transfer_Reason', 'National_ID', 'Grade'],
  Assignments: ['ID', 'Class_ID', 'Subject_ID', 'Teacher_ID', 'Periods', 'Max_Per_Day', 'Notes'],
  Timetable:   ['Class_ID', 'Day', 'Period', 'Subject_ID', 'Teacher_ID', 'Assignment_ID', 'Locked'],
  /** الوضع المخصص لعدد الحصص (للمدير): نسخة منفصلة من الخطة والجدول لا تمس الوضع الافتراضي */
  Assignments_X: ['ID', 'Class_ID', 'Subject_ID', 'Teacher_ID', 'Periods', 'Max_Per_Day', 'Notes'],
  Timetable_X: ['Class_ID', 'Day', 'Period', 'Subject_ID', 'Teacher_ID', 'Assignment_ID', 'Locked'],
  // Live = 1: كشف المعلمين لليوم لم يُعتمد بعد (فيه حالات من سُجّلت حالته فقط، والباقي يُعرف من تسجيلات الحضور)؛ فارغ = كشف كامل (من لا رمز له حاضر)
  Attendance:  ['ID', 'Date', 'Kind', 'Class_ID', 'Records', 'Present', 'Absent', 'Late', 'Excused', 'User', 'Updated_At', 'Escaped', 'Permitted', 'Live'],
  Exams:       ['ID', 'Name', 'Term', 'Class_ID', 'Subject_ID', 'Date', 'Max_Score', 'Pass_Score', 'Scores', 'User', 'Created_At', 'Category'],
  FeePlans:    ['ID', 'Name', 'Grade', 'Amount', 'Notes', 'Created_At'],
  FeePayments: ['ID', 'Date', 'Student_ID', 'Amount', 'Notes', 'User'],
  Expenses:    ['ID', 'Date', 'Description', 'Category', 'Amount', 'Notes', 'User'],
  Users:       ['Username', 'Role', 'Teacher_ID', 'Created_At'],
  /** الاحتياط: من يدخل حصة معلم غائب (ID = SBS-تاريخ-فصل-حصة) */
  Substitutes: ['ID', 'Date', 'Day', 'Period', 'Class_ID', 'Subject_ID', 'Absent_Teacher_ID', 'Sub_Teacher_ID', 'User', 'Created_At'],
  /** إنذارات الغياب الرسمية (ID = WRN-طالب-عام-مستوى) */
  Warnings:    ['ID', 'Date', 'Student_ID', 'Level', 'Absent_Days', 'Year', 'User', 'Created_At'],
  /** جدول الإشراف اليومي (المناوبة) */
  Duties:      ['ID', 'Day', 'Place', 'Teacher_ID', 'Notes'],
  /**
   * الكنترول: صف لكل (عام دراسي × امتحان × صف دراسي). الامتحان: mid نصف العام / final آخر العام / second الدور الثاني.
   * Subjects: [{id, max, pass, total (يضاف للمجموع 1/0), date, time}] — Seats: {studentId: [رقم الجلوس, رقم اللجنة]}
   * Committees: {start, size, committeeStart, gender, order, rooms: {رقم: المكان}} — Locked: تاريخ الاعتماد
   * الدرجات نفسها في Exams (صف لكل مادة × فصل، ID = CTX_عام_امتحان_مادة_فصل).
   */
  Control:     ['ID', 'Year', 'Session', 'Grade', 'Subjects', 'Seats', 'Committees', 'Combine', 'Locked', 'User', 'Updated_At'],
  /**
   * النماذج والمراسلات — نماذج المدرسة: نموذج جديد، أو نسخة المدرسة من نموذج جاهز (Base = مفتاحه في forms.js).
   * Body = نص النموذج (HTML بحقول {{...}})، Fields = خانات الإدخال [{k, l, t, o, d}]، Options = شكل الصفحة {orient, size, font, target, frame, hs, head, num, foot, fs}
   */
  Forms:       ['ID', 'Name', 'Category', 'Base', 'Body', 'Fields', 'Options', 'User', 'Created_At', 'Updated_At'],
  /**
   * سجل الصادر والوارد: Kind = out / in، No رقم مسلسل لكل (نوع × عام دراسي)، Party الجهة، Ext_Ref رقم الخطاب لدى الجهة،
   * Ref = S:طالب أو T:معلم، Form_ID + Data = النموذج وبياناته لإعادة طباعة المستند كما صدر.
   */
  Letters:     ['ID', 'Kind', 'No', 'Year', 'Date', 'Subject', 'Party', 'Ext_Ref', 'Ref', 'Form_ID', 'Data', 'Notes', 'User', 'Created_At'],
  /**
   * حضور وانصراف المعلمين من التطبيق: صف لكل (معلم × يوم)، ID = CI-التاريخ-المعلم.
   * In/Out = الساعة HH:mm، و In_Ms/Out_Ms = نفس اللحظة بوقت الخادم (قواعد الأمان ترفض وقتاً مختلفاً عن وقت الخادم).
   * In_Dist/In_Acc = البعد عن المدرسة ودقة الموقع بالمتر (لا تُحفظ الإحداثيات نفسها)، In_Far = من خارج النطاق بسبب In_Why.
   * In_By/Out_By = من سجّل الوقت يدوياً من الإدارة (فارغ = المعلم بنفسه). Leave = نوع الإجازة، Note = ملاحظة الإدارة، By = آخر من عدّلهما.
   * الحالة الرسمية (غائب / متأخر / بعذر / خروج بإذن) تُكتب في حضور المعلمين (Attendance Kind معلمين) فيستخدمها الاحتياط والتقارير.
   */
  CheckIns:    ['ID', 'Date', 'Teacher_ID', 'In', 'In_Ms', 'In_Dist', 'In_Acc', 'In_Far', 'In_Why', 'In_By', 'Out', 'Out_Ms', 'Out_Dist', 'Out_Acc', 'Out_Far', 'Out_Why', 'Out_By', 'Leave', 'Note', 'By', 'Created_At', 'Updated_At'],
  Settings:    ['Key', 'Value']
};

/** أعمدة تُحفظ كنص دائماً (حتى لا يضيع الصفر من أول رقم الهاتف أو يتحول التاريخ) */
const TEXT_COLS = { National_ID: 1, Gender_Mode: 1, Year: 1, Place: 1, Transfer_Date: 1, Date: 1, Birth_Date: 1, Phone: 1, Guardian_Phone: 1, Code: 1, Username: 1, Value: 1, Name: 1, Section: 1, Room: 1, Grade: 1, Key: 1 };

const ROLES = ['admin', 'staff', 'teacher'];
const SUBJECT_COLORS_ = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b'];
/** العمليات المسموحة لغير المدير (المدير مسموح له بكل شيء) */
const PERMS = {
  staff:   ['saveStudent', 'importStudents', 'bulkImport', 'saveAttendance', 'saveExam', 'saveFeePayment', 'saveExpense', 'setFeeStatus', 'changePassword',
    'saveSubstitutes', 'issueWarnings', 'saveDuties', 'transferStudent', 'saveControl', 'saveControlScores', 'saveForm', 'saveLetter',
    'checkIn', 'saveTeacherDay', 'approveTeacherDay'],
  teacher: ['saveAttendance', 'saveExam', 'bulkImport', 'changePassword', 'checkIn']
};

/**
 * الصلاحيات المخصصة لكل صفحة (لغير المدير): v عرض، e إضافة وتعديل، d حذف.
 * user.perms = { students: 'ved', attendance: 've', ... } — لو غير موجودة تُطبق صلاحيات الدور القديمة (PERMS).
 */
const PAGES = [
  { id: 'students', name: 'الطلاب', lv: 'ved' },
  { id: 'attendance', name: 'حضور الطلاب وتقاريره', lv: 've' },
  { id: 'tattendance', name: 'حضور المعلمين', lv: 've' },
  { id: 'subs', name: 'الاحتياط', lv: 've' },
  { id: 'warn', name: 'إنذارات الغياب', lv: 've' },
  { id: 'timetable', name: 'الجدول الدراسي', lv: 've' },
  { id: 'plan', name: 'خطة الحصص والنصاب', lv: 've' },
  { id: 'duties', name: 'الإشراف اليومي', lv: 've' },
  { id: 'exams', name: 'الدرجات والتقييمات', lv: 'ved' },
  { id: 'control', name: 'الكنترول', lv: 've' },
  { id: 'finance', name: 'المالية والمصروفات', lv: 'ved' },
  { id: 'data', name: 'الفصول والمواد والمعلمين', lv: 'ved' },
  { id: 'forms', name: 'النماذج والمراسلات (الصادر والوارد)', lv: 'ved' }
];
const LEVEL_NAMES = { v: 'عرض', e: 'إضافة وتعديل', d: 'حذف' };
/** القيم المبدئية في شاشة المستخدم = ما كان مسموحاً لكل دور */
const ROLE_PERMS = {
  staff: { students: 've', attendance: 've', tattendance: 've', subs: 've', warn: 've', timetable: 'v', plan: 'v', duties: 've', exams: 've', control: 've', finance: 've', data: 'v', forms: 've' },
  teacher: { attendance: 've', timetable: 'v', duties: 'v', exams: 've', control: 'v' }
};
/** تنظيف الصلاحيات: صفحات وحروف معروفة فقط، والتعديل أو الحذف يتضمن العرض */
function cleanPerms_(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {};
  PAGES.forEach(pg => {
    let v = String(p[pg.id] || '').split('').filter((c, i, a) => pg.lv.indexOf(c) >= 0 && a.indexOf(c) === i).join('');
    if (v && v.indexOf('v') < 0) v = 'v' + v;
    if (v) out[pg.id] = 'ved'.split('').filter(c => v.indexOf(c) >= 0).join('');
  });
  return out;
}
/** صلاحيات المستخدم الفعلية (المخصصة أو صلاحيات دوره) */
function userPerms_(user) {
  if (!user || user.role === 'admin') return null;
  return user.perms && typeof user.perms === 'object' ? user.perms : (ROLE_PERMS[user.role] || {});
}
function can_(user, page, lv) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const p = userPerms_(user);
  return String(p[page] || '').indexOf(lv || 'v') >= 0;
}
/** العملية ← [الصفحة، المستوى] (لا يوجد = للمدير فقط) */
const ACTION_PERM_ = {
  saveClass: ['data', 'e'], saveSubject: ['data', 'e'], saveTeacher: ['data', 'e'], importTeachers: ['data', 'e'], distributeStudents: ['data', 'e'],
  deleteClass: ['data', 'd'], deleteSubject: ['data', 'd'], deleteTeacher: ['data', 'd'],
  savePlanGrid: ['plan', 'e'], saveAssignment: ['plan', 'e'], deleteAssignment: ['plan', 'e'], enforceQuota: ['plan', 'e'], applyPlanFix: ['plan', 'e'],
  saveTimetable: ['timetable', 'e'],
  saveStudent: ['students', 'e'], importStudents: ['students', 'e'], transferStudent: ['students', 'e'], deleteStudent: ['students', 'd'],
  saveAttendance: d => [d && d.Kind === 'معلمين' ? 'tattendance' : 'attendance', 'e'],
  saveExam: ['exams', 'e'], deleteExam: ['exams', 'd'],
  saveFeePlan: ['finance', 'e'], saveFeePayment: ['finance', 'e'], saveExpense: ['finance', 'e'], setFeeStatus: ['finance', 'e'],
  deleteFeePlan: ['finance', 'd'], deleteFeePayment: ['finance', 'd'], deleteExpense: ['finance', 'd'],
  saveSubstitutes: ['subs', 'e'], issueWarnings: ['warn', 'e'], saveDuties: ['duties', 'e'],
  saveControl: ['control', 'e'], saveControlScores: ['control', 'e'],
  saveForm: ['forms', 'e'], deleteForm: ['forms', 'd'], saveLetter: ['forms', 'e'], deleteLetter: ['forms', 'd'],
  // تسجيل الحضور بالتطبيق: كل معلم لنفسه فقط (يتحقق منه داخل العملية)، والتسجيل اليدوي لمن له تعديل حضور المعلمين
  checkIn: ['', ''], saveTeacherDay: ['tattendance', 'e'], approveTeacherDay: ['tattendance', 'e'],
  changePassword: ['', ''], bulkImport: ['', '']
};
/** أقسام الاستيراد الجماعي ← الصفحة المطلوب لها صلاحية التعديل */
const IMPORT_PAGE_ = { students: 'students', exams: 'exams', attendance: 'attendance', payments: 'finance', expenses: 'finance', feePlans: 'finance', subjects: 'data', teachers: 'data', classes: 'data', assignments: 'plan' };
/** الجداول التي يكتب فيها المستخدم بصلاحياته (لقواعد الأمان في Firestore): AttendanceT = حضور المعلمين */
const PAGE_SHEETS_ = {
  students: ['Students'], attendance: ['Attendance'], tattendance: ['AttendanceT'], subs: ['Substitutes'], warn: ['Warnings'], duties: ['Duties'],
  timetable: ['Timetable'], plan: ['Assignments', 'Timetable', 'Teachers', 'Subjects'], exams: ['Exams'], control: ['Control', 'Exams'],
  finance: ['FeePlans', 'FeePayments', 'Expenses', 'Students'], data: ['Classes', 'Subjects', 'Teachers', 'Assignments', 'Timetable', 'Students'],
  forms: ['Forms', 'Letters']
};
function permSheets_(perms) {
  const out = {};
  Object.keys(perms || {}).forEach(k => { if (/[ed]/.test(perms[k])) (PAGE_SHEETS_[k] || []).forEach(n => { out[n] = 1; }); });
  return Object.keys(out).sort();
}
function canTeacherAtt_(user) { return user.perms && typeof user.perms === 'object' ? can_(user, 'tattendance', 'e') : user.role !== 'teacher'; }
function allowed_(action, data, user) {
  if (user.role === 'admin') return true;
  if (!(user.perms && typeof user.perms === 'object')) return (PERMS[user.role] || []).indexOf(action) >= 0;
  let a = ACTION_PERM_[action];
  if (typeof a === 'function') a = a(data);
  if (!a) return false;
  return !a[0] || can_(user, a[0], a[1]);
}

/** حالات الحضور (الحاضر بدون رمز): هروب = خرج دون إذن أثناء اليوم، إ = خروج بإذن */
const ATT_CODES = { 'غ': 'غائب', 'ت': 'متأخر', 'ع': 'بعذر', 'ه': 'هروب', 'إ': 'خروج بإذن' };
const SETTING_KEYS = ['School_Name', 'School_Phone', 'Academic_Year', 'Days', 'Periods_Per_Day', 'Period_Times', 'Absence_Alert', 'Terms', 'Fees_Mode', 'Governorate', 'Edu_Admin', 'Principal_Name',
  'Warn_Levels', 'Grade_Weights', 'Default_Quota', 'Duty_Places', 'Affiliation', 'Stage', 'Current_Term', 'Show_Section', 'Quota_Priority',
  'Class_Periods', 'Custom_Home', 'Priority_First', 'Priority_Subjects', 'Day_Rules', 'Day_Auto', 'Priority_Balance',
  'School_Logo', 'School_Address', 'Vice_Principal', 'Form_Head', 'Check_Rules'];
/**
 * الوضع المخصص: نفس العمليات (الخطة، الجدول، النصاب، عدد الحصص) تعمل على نسخة منفصلة عند إرسال _mode = 'custom' (للمدير فقط).
 * الجداول البديلة، وحقل النصاب البديل، ومفاتيح الإعدادات البديلة (Periods_Per_Day_X ...).
 */
const ALT_SHEETS_ = { Assignments: 'Assignments_X', Timetable: 'Timetable_X' };
/** إعدادات ميزات محذوفة: تُمسح عند أول حفظ للإعدادات */
const OBSOLETE_SETTINGS_ = { Default_Plan: 1, Default_Plan_X: 1 };
// Priority_Balance: الجدول المحفوظ وُلِّد بخيار «كسر النجمة لتوازن الأيام» (مخالفاته تظهر كتنبيه لا تعارض)
const MODE_SETTINGS_ = { Periods_Per_Day: 1, Class_Periods: 1, Default_Quota: 1, Day_Rules: 1, Day_Auto: 1, Priority_Balance: 1 };
let CUSTOM_ = false;
const sn_ = n => (CUSTOM_ && ALT_SHEETS_[n]) || n;
const sk_ = k => (CUSTOM_ && MODE_SETTINGS_[k] ? k + '_X' : k);
/** في الوضع المخصص: Quota في الكود = Quota_X في البيانات */
function quotaIn_(name, r) { return CUSTOM_ && name === 'Teachers' ? Object.assign({}, r, { Quota: r.Quota_X === undefined ? '' : r.Quota_X }) : r; }
function quotaOut_(name, obj) {
  if (!(CUSTOM_ && name === 'Teachers') || !('Quota' in obj)) return obj;
  const o = Object.assign({}, obj, { Quota_X: obj.Quota });
  delete o.Quota;
  return o;
}
/** أنواع التقييم (لكشف أعمال السنة بالأوزان) */
const EXAM_CATEGORIES = ['امتحان', 'شهري', 'أعمال سنة', 'شفوي', 'واجبات', 'مواظبة وسلوك'];
/** حالات الطالب غير النشط */
const INACTIVE = { 'منقول': 1, 'متخرج': 1 };
/** مصروفات المدرسة الحكومية: حالة واحدة لكل طالب في العام الدراسي (المعفي بسبب إلزامي) */
const FEE_STATUSES = ['سدد', 'لم يسدد', 'معفي'];
const FEES_MODES = { gov: 1, private: 1 };

/* ---- التاريخ والوقت ---- */
const TZ_ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
function fmtDate_(d, tz, fmt) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
  return fmt.replace('yyyy', p.year).replace('yy', p.year.slice(2)).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
}

/* ---- ما تغيّر في العملية الحالية: { جدول: { ids: {}, deleted: {}, full: bool } } ---- */
let TOUCH_ = {};
const KEY_COLS = { Users: 'Username', Settings: 'Key' };
const FULL_SHEETS = { Timetable: 1, Timetable_X: 1, Users: 1, Duties: 1 };
/** جداول بتاريخ: الجهاز يحمّل منها العام الحالي فقط (من تاريخ since)، والأقدم عند الطلب */
const DATED_SHEETS = { Attendance: 1, Exams: 1, FeePayments: 1, Expenses: 1, Substitutes: 1, Warnings: 1, Letters: 1, CheckIns: 1 };

function touch_(name, ids, deleted) {
  const t = TOUCH_[name] = TOUCH_[name] || { ids: {}, deleted: {}, full: !!FULL_SHEETS[name] };
  (ids || []).forEach(id => { if (id !== '' && id !== undefined) t.ids[String(id)] = 1; });
  (deleted || []).forEach(id => { t.deleted[String(id)] = 1; });
  if (!ids && !deleted) t.full = true;
}


/* ---- التخزين في الذاكرة (نسخة من بيانات الجهاز لكل عملية) ---- */
let MEM_ = {}, BASE_ = {}, DEL_ = {};
function fbVal_(h, v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return TEXT_COLS[h] ? dateKey_(v) : v.toISOString();
  if (TEXT_COLS[h] && typeof v === 'number') return String(v);
  return v;
}
function fbNorm_(name, obj) {
  const o = {};
  SHEETS[name].forEach(h => { o[h] = fbVal_(h, obj[h]); });
  return o;
}
function fbKey_(name) { return KEY_COLS[name] || 'ID'; }
function fbBegin_(cache) {
  TOUCH_ = {}; MEM_ = {}; BASE_ = {}; DEL_ = {};
  Object.keys(SHEETS).forEach(n => {
    MEM_[n] = (cache[n] || []).map(r => fbNorm_(n, r));
    const key = fbKey_(n);
    BASE_[n] = {};
    MEM_[n].forEach(r => { BASE_[n][String(r[key])] = Object.assign({}, r); });
  });
}
function readSheet_(name) { const n = sn_(name); return MEM_[n].map((r, i) => Object.assign({ _row: i + 2 }, quotaIn_(n, r))); }
function appendObj_(name, obj) { appendRows_(name, [obj]); }
function appendRows_(name, objs) {
  if (!objs.length) return;
  name = sn_(name);
  objs = objs.map(o => quotaOut_(name, o));
  const key = fbKey_(name);
  objs.forEach(o => MEM_[name].push(fbNorm_(name, o)));
  touch_(name, objs.map(o => o[key]));
}
function updateRow_(name, rowNum, obj) {
  name = sn_(name); obj = quotaOut_(name, obj);
  const r = MEM_[name][rowNum - 2];
  if (!r) throw new Error('السجل غير موجود');
  Object.keys(obj).forEach(k => { if (SHEETS[name].indexOf(k) >= 0) r[k] = fbVal_(k, obj[k]); });
  touch_(name, [r[fbKey_(name)]]);
}
function writeAll_(name, objs) {
  name = sn_(name);
  MEM_[name] = objs.map(o => fbNorm_(name, quotaOut_(name, o)));
  touch_(name);
}
function deleteRow_(name, row) {
  name = sn_(name);
  const key = fbKey_(name), id = String(row[key]);
  const i = MEM_[name].findIndex(r => String(r[key]) === id);
  if (i >= 0) { (DEL_[name] = DEL_[name] || {})[id] = MEM_[name][i]; MEM_[name].splice(i, 1); }
  touch_(name, [], [id]);
}
/**
 * أرقام السجلات الجديدة. مع رقم الطلب (seed) تكون ثابتة: نفس العملية على الجهاز بدون نت ثم على الخادم
 * تعطي نفس الأرقام، فالعمليات التالية في الطابور (مثل حضور لطالب أُضيف بدون نت) تشير لنفس السجل.
 */
let ID_SEED_ = null;
function seedHash_(s) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = ((b << 5) + b + c) >>> 0; }
  return ((a % 46656).toString(36).padStart(3, '0') + (b % 46656).toString(36).padStart(3, '0')).toUpperCase();
}
function newId_(prefix) {
  if (ID_SEED_) return prefix + '-' + fmtDate_(ID_SEED_.at, 'UTC', 'yyMMddHHmmss') + '-' + seedHash_(ID_SEED_.s + ':' + (ID_SEED_.n++));
  return prefix + '-' + fmtDate_(new Date(), 'UTC', 'yyMMddHHmmss') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
}
const FB_ACTIONS_ = {
  saveClass: d => saveClass_(d), deleteClass: d => deleteClass_(d),
  saveSubject: d => saveSubject_(d), deleteSubject: d => deleteSubject_(d),
  saveTeacher: d => saveTeacher_(d), deleteTeacher: d => deleteTeacher_(d), importTeachers: d => importTeachers_(d), savePlanGrid: d => savePlanGrid_(d),
  saveStudent: d => saveStudent_(d), importStudents: d => importStudents_(d),
  bulkImport: (d, u) => bulkImport_(d, u), deleteStudent: d => deleteStudent_(d),
  saveAssignment: d => saveAssignment_(d), deleteAssignment: d => deleteById_('Assignments', d.id), enforceQuota: () => enforceQuota_(), applyPlanFix: d => applyPlanFix_(d),
  saveTimetable: d => saveTimetable_(d),
  saveAttendance: (d, u) => saveAttendance_(d, u), deleteAttendance: d => deleteById_('Attendance', d.id),
  saveExam: (d, u) => saveExam_(d, u), deleteExam: d => deleteById_('Exams', d.id),
  saveFeePlan: d => saveFeePlan_(d), deleteFeePlan: d => deleteById_('FeePlans', d.id),
  saveFeePayment: (d, u) => saveFeePayment_(d, u), deleteFeePayment: d => deleteById_('FeePayments', d.id),
  saveExpense: (d, u) => saveExpense_(d, u), deleteExpense: d => deleteById_('Expenses', d.id),
  setFeeStatus: (d, u) => setFeeStatus_(d, u),
  saveSubstitutes: (d, u) => saveSubstitutes_(d, u), issueWarnings: (d, u) => issueWarnings_(d, u), saveDuties: d => saveDuties_(d),
  transferStudent: d => transferStudent_(d), promoteStudents: d => promoteStudents_(d),
  distributeStudents: d => distributeStudents_(d),
  saveControl: (d, u) => saveControl_(d, u), saveControlScores: (d, u) => saveControlScores_(d, u),
  saveForm: (d, u) => saveForm_(d, u), deleteForm: d => deleteById_('Forms', d.id),
  saveLetter: (d, u) => saveLetter_(d, u), deleteLetter: d => deleteById_('Letters', d.id),
  checkIn: (d, u) => checkIn_(d, u), saveTeacherDay: (d, u) => saveTeacherDay_(d, u), approveTeacherDay: (d, u) => approveTeacherDay_(d, u),
  saveSettings: d => saveSettings_(d), loadDemoData: () => loadDemoData_(), customMode: d => customMode_(d), customToDefault: d => customToDefault_(d)
};
/** opts.seed (رقم الطلب) + opts.at (وقت العملية): أرقام سجلات ثابتة — انظر newId_ */
function fbRun_(action, data, user, cache, opts) {
  const fn = FB_ACTIONS_[action];
  if (!fn) throw new Error('إجراء غير معروف: ' + action);
  if (!allowed_(action, data || {}, user)) throw new Error('ليس لديك صلاحية لهذه العملية');
  fbBegin_(cache || {});
  CUSTOM_ = false;
  const at = opts && opts.at ? new Date(opts.at) : new Date();
  ID_SEED_ = opts && opts.seed ? { s: String(opts.seed), n: 0, at: isNaN(at.getTime()) ? new Date() : at } : null;
  if (data && data._mode === 'custom') {
    if (user.role !== 'admin') throw new Error('الوضع المخصص للمدير فقط');
    CUSTOM_ = true;
  }
  try {
    const result = fn(data || {}, user);
    if (action !== 'saveTimetable' && (TOUCH_[sn_('Assignments')] || TOUCH_.Classes || TOUCH_.Settings)) autoSyncTimetable_();
    // حذف فصل/معلم/مادة: تنظيف الوضع الآخر أيضاً (خطة بلا فصل أو معلم)
    if (user.role === 'admin' && (TOUCH_.Classes || TOUCH_.Teachers || TOUCH_.Subjects)) cleanOtherMode_();
    return { result: result, touched: TOUCH_, mem: MEM_, base: BASE_, del: DEL_ };
  } finally { CUSTOM_ = false; ID_SEED_ = null; }
}
/** خطة الوضع الآخر: حذف بنود لفصول أو مواد محذوفة، وتفريغ معلم محذوف (يحتاج مدرس)، ثم مطابقة جدوله */
function cleanOtherMode_() {
  const was = CUSTOM_;
  CUSTOM_ = !was;
  try {
    const cls = {}, sub = {}, tch = {};
    readSheet_('Classes').forEach(r => { cls[String(r.ID)] = 1; });
    readSheet_('Subjects').forEach(r => { sub[String(r.ID)] = 1; });
    readSheet_('Teachers').forEach(r => { tch[String(r.ID)] = 1; });
    const rows = readSheet_('Assignments');
    if (!rows.length) return;
    let changed = false;
    rows.slice().reverse().forEach(a => {
      if (!cls[String(a.Class_ID)] || !sub[String(a.Subject_ID)]) { deleteRow_('Assignments', a); changed = true; }
      else if (!isVacant_(a) && !tch[String(a.Teacher_ID)]) { updateRow_('Assignments', a._row, { Teacher_ID: '', Notes: VACANT_NOTE_ }); changed = true; }
    });
    if (changed) autoSyncTimetable_();
  } finally { CUSTOM_ = was; }
}

/* ====================== أدوات عامة ====================== */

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
  return fmtDate_(d, TZ_, 'yyyy-MM-dd');
}

function parseJson_(v, def) {
  if (v && typeof v === 'object') return v;
  try { return v ? JSON.parse(v) : def; } catch (e) { return def; }
}

function requireField_(v, msg) {
  if (!clean_(v)) throw new Error(msg);
  return clean_(v);
}


function strip_(rows) {
  return rows.map(r => { const o = Object.assign({}, r); delete o._row; return o; });
}

/* ====================== الفصول والمواد والمعلمين ====================== */

function saveClass_(data) {
  const name = requireField_(data.Name, 'أدخل اسم الفصل');
  const dup = readSheet_('Classes').find(c => String(c.Name) === name && String(c.ID) !== String(data.ID || ''));
  if (dup) throw new Error('يوجد فصل بنفس الاسم');
  const obj = { Name: name, Grade: gradeName_(data.Grade), Gender_Mode: ['مشترك', 'بنين', 'بنات'].indexOf(clean_(data.Gender_Mode)) >= 0 ? clean_(data.Gender_Mode) : '', Section: clean_(data.Section), Room: clean_(data.Room), Homeroom_Teacher_ID: clean_(data.Homeroom_Teacher_ID), Notes: clean_(data.Notes) };
  if (data.ID) {
    const row = findById_('Classes', data.ID);
    if (!row) throw new Error('الفصل غير موجود');
    updateRow_('Classes', row._row, obj);
    // صف الطلاب يتبع صف فصلهم
    if (clean_(row.Grade) !== obj.Grade) readSheet_('Students').forEach(st => { if (String(st.Class_ID) === String(data.ID)) updateRow_('Students', st._row, { Grade: obj.Grade }); });
  } else {
    obj.ID = newId_('CLS'); obj.Created_At = new Date();
    appendObj_('Classes', obj);
  }
  return { success: true };
}

/* ====================== توزيع الطلاب على الفصول ====================== */
const GENDER_MODES_ = ['بنين', 'بنات', 'مشترك'];
/** نوع الفصل: مشترك/مختلط ← مشترك، بنين/ذكور ← بنين، بنات/إناث ← بنات، غير ذلك '' */
function genderMode_(v) {
  const t = alef_(clean_(v));
  if (/^(مشترك|مختلط|مشتركه|مختلطه)$/.test(t)) return 'مشترك';
  if (/^(بنين|ذكور|اولاد)$/.test(t)) return 'بنين';
  if (/^(بنات|اناث)$/.test(t)) return 'بنات';
  return '';
}
/** يقسم n على k بأكبر تساوٍ ممكن (الزيادة على الأوائل) */
function evenSplit_(n, k) { const out = []; for (let i = 0; i < k; i++) out.push(Math.floor(n / k) + (i < n % k ? 1 : 0)); return out; }
const byNameAr_ = (a, b) => String(a.Name).localeCompare(String(b.Name), 'ar');

/**
 * توزيع كل طلاب الصف (النشطين) على فصول الصف بالتساوي.
 * data: { grade, boys, girls, mixed } = عدد فصول البنين / البنات / المشترك.
 * الفصول تُسمى رقم الصف/رقم الفصل (1/1، 1/2 ...) — فصول الصف الموجودة يعاد استخدامها بالترتيب ويُنشأ الناقص.
 * داخل كل نوع: الطلاب مرتبون أبجدياً ويوزعون بالتناوب، فكل فصل يأخذ من كل الحروف.
 * المشترك: البنين والبنات يوزعون بالتساوي على فصوله.
 */
function distributeStudents_(data) {
  const grade = gradeName_(data.grade);
  if (!grade) throw new Error('اختر الصف');
  const cnt = k => Math.max(0, Math.floor(num_(data[k])));
  const nB = cnt('boys'), nG = cnt('girls'), nM = cnt('mixed'), C = nB + nG + nM;
  if (!C) throw new Error('اكتب عدد الفصول');
  if (C > 40) throw new Error('عدد الفصول كبير جداً');
  const classes = readSheet_('Classes');
  const classGrade = {}; classes.forEach(c => { classGrade[String(c.ID)] = clean_(c.Grade); });
  const students = readSheet_('Students').filter(st => !INACTIVE[st.Status] &&
    (st.Class_ID && classGrade[String(st.Class_ID)] !== undefined ? classGrade[String(st.Class_ID)] === grade : clean_(st.Grade) === grade));
  if (!students.length) throw new Error('لا يوجد طلاب في ' + grade);
  const boys = [], girls = [], unknown = [];
  students.forEach(st => { const g = studentGender_(st); (g === 'ذكر' ? boys : g === 'أنثى' ? girls : unknown).push(st); });
  boys.sort(byNameAr_); girls.sort(byNameAr_);
  if (unknown.length) {
    if (nB || nG) throw new Error(unknown.length + ' طالب بدون نوع (ذكر/أنثى) ولا رقم قومي صحيح، مثل: ' + unknown.slice(0, 3).map(x => x.Name).join('، ') + '. أكمل النوع أو الرقم القومي أولاً، أو اجعل كل الفصول مشتركة.');
    unknown.sort(byNameAr_);
  }
  if (boys.length && !nB && !nM) throw new Error('يوجد ' + boys.length + ' من البنين ولا يوجد فصل بنين أو مشترك');
  if (girls.length && !nG && !nM) throw new Error('يوجد ' + girls.length + ' من البنات ولا يوجد فصل بنات أو مشترك');
  if (nB && !boys.length) throw new Error('لا يوجد بنين في ' + grade + ' لفصول البنين');
  if (nG && !girls.length) throw new Error('لا يوجد بنات في ' + grade + ' لفصول البنات');
  // عدد البنين في فصول البنين (والباقي للمشترك) بحيث تتقارب أحجام كل الفصول
  const target = students.length / C;
  const bOnly = nB ? (nM ? Math.min(boys.length, Math.round(target * nB)) : boys.length) : 0;
  const gOnly = nG ? (nM ? Math.min(girls.length, Math.round(target * nG)) : girls.length) : 0;
  // الفصول المطلوبة بالترتيب: بنين ثم بنات ثم مشترك
  const slots = [];
  const bq = evenSplit_(bOnly, nB), gq = evenSplit_(gOnly, nG);
  // المشترك: البنين بالتساوي، ثم زيادة البنات ثم غير المحدد على الفصول الأقل عدداً (فتتقارب الأحجام)
  const fill = (n, base) => {
    const q = base.map(() => Math.floor(n / Math.max(nM, 1)));
    base.map((v, i) => i).sort((a, b) => base[a] - base[b] || a - b).slice(0, nM ? n % nM : 0).forEach(i => { q[i]++; });
    return q;
  };
  const mb = evenSplit_(boys.length - bOnly, nM), mg = fill(girls.length - gOnly, mb);
  const mu = fill(unknown.length, mb.map((v, i) => v + mg[i]));
  for (let i = 0; i < nB; i++) slots.push({ mode: 'بنين', qb: bq[i], qg: 0, qu: 0 });
  for (let i = 0; i < nG; i++) slots.push({ mode: 'بنات', qb: 0, qg: gq[i], qu: 0 });
  for (let i = 0; i < nM; i++) slots.push({ mode: 'مشترك', qb: mb[i], qg: mg[i], qu: mu[i] });
  // التوزيع بالتناوب على الفصول التي لم تكتمل حصتها
  const deal = (list, q) => {
    if (!list.length) return;
    const has = slots.map((sl, i) => i).filter(i => slots[i][q] > 0);
    const left = has.map(i => slots[i][q]);
    let k = 0;
    list.forEach(st => {
      while (!left[k % has.length]) k++;
      const j = k % has.length;
      (slots[has[j]].list = slots[has[j]].list || []).push(st);
      left[j]--; k++;
    });
  };
  deal(boys, 'qb'); deal(girls, 'qg'); deal(unknown, 'qu');
  // الفصول: إعادة استخدام فصول الصف الحالية بالترتيب، وإنشاء الناقص
  const no = gradeNo_(grade), prefix = /^الصف /.test(grade) && no ? String(no) : grade;
  const secNo = c => { const m = /(\d+)\s*$/.exec(digits_(c.Section) || digits_(c.Name)); return m ? +m[1] : 999; };
  const existing = classes.filter(c => clean_(c.Grade) === grade).sort((a, b) => secNo(a) - secNo(b) || String(a.Name).localeCompare(String(b.Name), 'ar'));
  const now = new Date();
  const plan = slots.map((sl, i) => {
    const name = prefix + '/' + (i + 1);
    const ex = existing[i];
    const clash = classes.find(c => String(c.Name) === name && clean_(c.Grade) !== grade);
    if (clash) throw new Error('يوجد فصل باسم "' + name + '" في صف آخر (' + (clash.Grade || 'بدون صف') + '). غيّر اسمه أولاً.');
    let id;
    if (ex) { id = String(ex.ID); updateRow_('Classes', ex._row, { Name: name, Section: String(i + 1), Gender_Mode: sl.mode }); }
    else { id = newId_('CLS') + '-' + i; appendObj_('Classes', { ID: id, Name: name, Grade: grade, Section: String(i + 1), Gender_Mode: sl.mode, Created_At: now }); }
    const list = sl.list || [];
    return { id, name, mode: sl.mode, created: !ex, total: list.length, boys: list.filter(x => boys.indexOf(x) >= 0).length, girls: list.filter(x => girls.indexOf(x) >= 0).length, list };
  });
  // أسماء مؤقتة للفصول الزائدة حتى لا يتكرر اسم بعد إعادة الترقيم
  const extra = existing.slice(C);
  extra.forEach(c => { if (plan.some(p => p.name === String(c.Name))) updateRow_('Classes', c._row, { Name: String(c.Name) + ' (زائد)' }); });
  let moved = 0;
  plan.forEach(p => p.list.forEach(st => {
    if (String(st.Class_ID) !== p.id || clean_(st.Grade) !== grade) { updateRow_('Students', st._row, { Class_ID: p.id, Grade: grade }); moved++; }
  }));
  return {
    success: true, grade, total: students.length, moved, boys: boys.length, girls: girls.length, unknown: unknown.length,
    classes: plan.map(p => ({ id: p.id, name: p.name, mode: p.mode, created: p.created, total: p.total, boys: p.boys, girls: p.girls })),
    extra: extra.map(c => String(c.Name) + (plan.some(p => p.name === String(c.Name)) ? ' (زائد)' : ''))
  };
}

function deleteClass_(data) {
  const id = String(data.id);
  if (readSheet_('Students').some(s => String(s.Class_ID) === id)) throw new Error('لا يمكن حذف فصل به طلاب. انقل الطلاب أولاً.');
  if (readSheet_('Assignments').some(a => String(a.Class_ID) === id)) throw new Error('احذف خطة حصص هذا الفصل أولاً.');
  deleteById_('Classes', id);
  writeAll_('Timetable', strip_(readSheet_('Timetable')).filter(t => String(t.Class_ID) !== id));
  return { success: true };
}

/** نطاق حصص المادة المفضل «من-إلى» (بالترقيم من 1): '' = بدون */
function periodRange_(v) {
  const m = /^\s*(\d+)\s*[-–،,]\s*(\d+)\s*$/.exec(digits_(clean_(v)));
  if (!clean_(v)) return '';
  if (!m) throw new Error('نطاق الحصص: اكتب رقمين مثل 1-4');
  const a = +m[1], b = +m[2];
  if (a < 1 || b > 12 || a > b) throw new Error('نطاق الحصص: من 1 إلى 12، والبداية قبل النهاية');
  return a + '-' + b;
}
function saveSubject_(data) {
  const name = requireField_(data.Name, 'أدخل اسم المادة');
  const dup = readSheet_('Subjects').find(s => String(s.Name) === name && String(s.ID) !== String(data.ID || ''));
  if (dup) throw new Error('المادة موجودة بالفعل');
  const obj = { Name: name, Color: clean_(data.Color), Notes: clean_(data.Notes), Period_Range: periodRange_(data.Period_Range) };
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
    Unavailable: JSON.stringify(unavailable), Notes: clean_(data.Notes),
    Quota: data.Quota === '' || data.Quota === undefined || data.Quota === null ? '' : Math.max(0, Math.floor(num_(data.Quota)))
  };
  // مواد المعلم وفصوله (اختياري): تُتحقق قبل أي كتابة
  const teaching = data.Teaching === undefined || data.Teaching === null ? null : teachingMap_(Array.isArray(data.Teaching) ? data.Teaching : parseJson_(data.Teaching, null), name);
  let id = data.ID;
  if (data.ID) {
    const row = findById_('Teachers', data.ID);
    if (!row) throw new Error('المعلم غير موجود');
    updateRow_('Teachers', row._row, obj);
  } else {
    obj.ID = id = newId_('TCH'); obj.Created_At = new Date();
    appendObj_('Teachers', obj);
  }
  const out = { success: true, id: String(id) };
  if (teaching) {
    const r = { moved: [], vacated: 0 };
    teachingRemove_(id, teaching, r);
    teachingAdd_(id, teaching, { move: !!data.Move }, r);
    teachingQuotaCheck_([id]);
    Object.assign(out, r);
  }
  return out;
}

/* ---- مواد المعلم وفصوله: أعمدة المعلم هي نفسها بنوده في خطة الحصص ---- */
/** [{Subject_ID, Periods, Classes:[...]}] ← {فصل|مادة: {c, s, p}} مع التحقق (المادة مرة واحدة في الفصل) */
function teachingMap_(list, who) {
  if (!Array.isArray(list)) throw new Error('مواد المعلم غير صحيحة');
  if (list.length > 40) throw new Error('مواد المعلم كثيرة جداً');
  const classes = {}, subjects = {};
  readSheet_('Classes').forEach(c => { classes[String(c.ID)] = c; });
  readSheet_('Subjects').forEach(x => { subjects[String(x.ID)] = x; });
  const out = {};
  list.forEach(e => {
    const sub = subjects[clean_(e && e.Subject_ID)];
    if (!sub) throw new Error((who ? who + ': ' : '') + 'اختر المادة لكل سطر من مواد المعلم');
    const p = Math.floor(num_(e.Periods));
    if (!(p >= 1 && p <= 30)) throw new Error((who ? who + ': ' : '') + 'عدد حصص ' + sub.Name + ' غير صحيح (من 1 إلى 30 لكل فصل)');
    const cl = Array.isArray(e.Classes) ? e.Classes : [];
    if (!cl.length) throw new Error((who ? who + ': ' : '') + 'اختر فصول مادة ' + sub.Name);
    cl.forEach(cid => {
      const c = classes[clean_(cid)];
      if (!c) throw new Error('الفصل غير موجود');
      const k = String(c.ID) + '|' + String(sub.ID);
      if (out[k]) throw new Error((who ? who + ': ' : '') + 'مادة ' + sub.Name + ' مكررة في فصل ' + c.Name);
      out[k] = { c: String(c.ID), s: String(sub.ID), p, cn: c.Name, sn: sub.Name };
    });
  });
  return out;
}
/** حذف بنود المعلم غير الموجودة في مواده الجديدة: حصصها تصبح «يحتاج مدرس» لنفس الفصل والمادة */
function teachingRemove_(tid, map, out) {
  const seen = {};
  readSheet_('Assignments').filter(a => !isVacant_(a) && String(a.Teacher_ID) === String(tid)).forEach(a => {
    const k = String(a.Class_ID) + '|' + String(a.Subject_ID);
    if (map[k] && !seen[k]) { seen[k] = 1; return; }
    deleteRow_('Assignments', a);
    if (!map[k]) { addVacant_(a.Class_ID, a.Subject_ID, num_(a.Periods), a.Max_Per_Day); out.vacated += num_(a.Periods); }
  });
}
/**
 * إضافة/تحديث بنود المعلم. المادة في الفصل مع معلم آخر: تُنقل منه (opts.move) أو تُرفض،
 * إلا لو المعلم الآخر في opts.keep (استيراد ملف فيه الاثنان: يبقيان معاً). تُخصم حصص «يحتاج مدرس» المقابلة.
 */
function teachingAdd_(tid, map, opts, out) {
  const tName = id => { const t = findById_('Teachers', id); return t ? t.Name : ''; };
  Object.keys(map).forEach(k => {
    const e = map[k], all = readSheet_('Assignments');
    const same = a => String(a.Class_ID) === e.c && String(a.Subject_ID) === e.s;
    const mine = all.find(a => same(a) && String(a.Teacher_ID) === String(tid));
    const others = all.filter(a => same(a) && !isVacant_(a) && String(a.Teacher_ID) !== String(tid) && !(opts.keep && opts.keep[String(a.Teacher_ID)]));
    if (mine) {
      if (num_(mine.Periods) !== e.p) updateRow_('Assignments', mine._row, { Periods: e.p });
      // استيراد ملف: الملف هو الخطة لهذه الخانة — معلم آخر ليس في الملف يُشال، و«يحتاج مدرس» القديم يُلغى
      if (opts.keep) {
        others.forEach(a => { out.moved.push(e.cn + ' — ' + e.sn + ' (من ' + tName(a.Teacher_ID) + ')'); deleteRow_('Assignments', a); });
        if (all.some(a => same(a) && isVacant_(a))) setVacant_(e.c, e.s, 0);
      }
      return;
    }
    if (others.length && !opts.move) throw new Error(e.cn + ' — ' + e.sn + ' مع ' + others.map(a => tName(a.Teacher_ID)).join('، ') + '. أكّد نقلها أولاً');
    others.forEach(a => { out.moved.push(e.cn + ' — ' + e.sn + ' (من ' + tName(a.Teacher_ID) + ')'); deleteRow_('Assignments', a); });
    const vac = all.find(a => same(a) && isVacant_(a));
    const ref = others[0] || vac || all.find(a => same(a));
    appendObj_('Assignments', { ID: newId_('ASG'), Class_ID: e.c, Subject_ID: e.s, Teacher_ID: String(tid), Periods: e.p, Max_Per_Day: ref ? Math.max(0, Math.floor(num_(ref.Max_Per_Day))) : 0, Notes: '' });
    if (vac) setVacant_(e.c, e.s, opts.keep ? 0 : num_(vac.Periods) - e.p, vac.Max_Per_Day);
  });
}
/** أولوية النصاب: لا يتجاوز أي معلم نصابه بعد التعديل */
function teachingQuotaCheck_(ids) {
  if (!quotaFirst_()) return;
  ids.forEach(id => {
    const t = findById_('Teachers', id), q = teacherQuota_(t), l = teacherLoad_(id);
    if (t && q && l > q) throw new Error(t.Name + ': مجموع حصصه ' + l + ' أكثر من نصابه ' + q + ' (أولوية النصاب مفعلة)');
  });
}

/**
 * استيراد شيت المعلمين: بيانات المعلم + مواده وفصوله.
 * items: [{Name, Specialty, Phone, Quota, Max_Per_Day, Notes, Teaching?: [{Subject_Name, Periods, Classes:[IDs]}]}]
 * المعلم يُطابق بالاسم، والخانة الفارغة لا تمسح القيمة. لو للمعلم سطور مواد في الملف تحل محل مواده الحالية،
 * والمادة غير الموجودة تُنشأ. المادة في فصل مع معلم ليس في الملف تُنقل لمعلم الملف، و«يحتاج مدرس» القديم لنفس الخانة يُلغى.
 */
function importTeachers_(data) {
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) throw new Error('الملف لا يحتوي على معلمين');
  if (items.length > 500) throw new Error('عدد المعلمين في الملف كبير جداً');
  const out = { success: true, added: 0, updated: 0, subjects: 0, moved: [], vacated: 0 };
  const seen = {};
  items.forEach(it => {
    const k = nameKey_(requireField_(it.Name, 'اسم المعلم مطلوب'));
    if (seen[k]) throw new Error('المعلم "' + clean_(it.Name) + '" مكرر في الملف');
    seen[k] = 1;
    if (clean_(it.Quota) !== '' && !(Number(it.Quota) >= 0 && Number(it.Quota) <= 60)) throw new Error(clean_(it.Name) + ': النصاب رقم من 0 إلى 60');
    if (clean_(it.Max_Per_Day) !== '' && !(Number(it.Max_Per_Day) >= 0 && Number(it.Max_Per_Day) <= 12)) throw new Error(clean_(it.Name) + ': أقصى حصص في اليوم رقم من 0 إلى 12');
  });
  // المواد الجديدة
  const subByKey = {};
  readSheet_('Subjects').forEach(x => { subByKey[subjectKey_(x.Name)] = String(x.ID); });
  items.forEach(it => (Array.isArray(it.Teaching) ? it.Teaching : []).forEach(e => {
    const n = requireField_(e.Subject_Name, clean_(it.Name) + ': اسم المادة مطلوب'), sk = subjectKey_(n);
    if (!subByKey[sk]) {
      if (out.subjects >= 100) throw new Error('مواد جديدة كثيرة جداً');
      const id = newId_('SUB');
      appendObj_('Subjects', { ID: id, Name: n, Color: SUBJECT_COLORS_[(readSheet_('Subjects').length) % SUBJECT_COLORS_.length], Notes: '', Created_At: new Date() });
      subByKey[sk] = id; out.subjects++;
    }
    e.Subject_ID = subByKey[sk];
  }));
  const maps = items.map(it => Array.isArray(it.Teaching) && it.Teaching.length ? teachingMap_(it.Teaching, clean_(it.Name)) : null);
  // المعلمون
  const r = upsert_('Teachers', items, o => ['n:' + nameKey_(o.Name)], (it, old) => {
    const o = {
      Specialty: pick_(it.Specialty, old && old.Specialty), Phone: pick_(it.Phone, old && old.Phone), Notes: pick_(it.Notes, old && old.Notes),
      Max_Per_Day: clean_(it.Max_Per_Day) !== '' ? Math.floor(num_(it.Max_Per_Day)) : (old ? old.Max_Per_Day : 0),
      Quota: clean_(it.Quota) !== '' ? Math.floor(num_(it.Quota)) : (old ? old.Quota : '')
    };
    if (!old) { o.ID = newId_('TCH'); o.Name = clean_(it.Name); o.Unavailable = '[]'; o.Created_At = new Date(); }
    return o;
  });
  out.added = r.added; out.updated = r.updated;
  const byName = nameIndex_('Teachers'), ids = items.map(it => byName[nameKey_(it.Name)]);
  const keep = {};
  ids.forEach((id, i) => { if (maps[i]) keep[id] = 1; });
  // الحذف لكل المعلمين أولاً ثم الإضافة (حتى تنتقل المادة بين معلمَين في نفس الملف بدون «يحتاج مدرس» زائد)
  ids.forEach((id, i) => { if (maps[i]) teachingRemove_(id, maps[i], out); });
  ids.forEach((id, i) => { if (maps[i]) teachingAdd_(id, maps[i], { move: true, keep }, out); });
  teachingQuotaCheck_(ids.filter((id, i) => maps[i]));
  return out;
}

/**
 * إعدادات الخطة: حفظ خانات (فصل × مادة) معدلة يدوياً دفعة واحدة.
 * Cells: [{Class_ID, Subject_ID, Items:[{Teacher_ID, Periods}], Vacant, Max_Per_Day}] — الخانة تحل محل كل بنود المادة في الفصل.
 */
function savePlanGrid_(data) {
  const cells = Array.isArray(data.Cells) ? data.Cells : parseJson_(data.Cells, []);
  if (!Array.isArray(cells) || !cells.length) throw new Error('لا توجد تعديلات');
  if (cells.length > 3000) throw new Error('تعديلات كثيرة جداً');
  const touchedT = {}, seen = {};
  const prep = cells.map(x => {
    const c = findById_('Classes', clean_(x.Class_ID)), s = findById_('Subjects', clean_(x.Subject_ID));
    if (!c) throw new Error('الفصل غير موجود');
    if (!s) throw new Error('المادة غير موجودة');
    const k = c.ID + '|' + s.ID;
    if (seen[k]) throw new Error('خانة مكررة: ' + c.Name + ' — ' + s.Name);
    seen[k] = 1;
    const items = {};
    (Array.isArray(x.Items) ? x.Items : []).forEach(i => {
      const tid = clean_(i.Teacher_ID), p = Math.floor(num_(i.Periods));
      if (!tid) return;
      if (!findById_('Teachers', tid)) throw new Error('المعلم غير موجود');
      if (!(p >= 1 && p <= 30)) throw new Error(c.Name + ' — ' + s.Name + ': عدد الحصص من 1 إلى 30');
      items[tid] = (items[tid] || 0) + p;
    });
    const vac = Math.max(0, Math.floor(num_(x.Vacant)));
    const total = Object.keys(items).reduce((n, t) => n + items[t], 0) + vac;
    if (total > 30) throw new Error(c.Name + ' — ' + s.Name + ': الحصص أكثر من 30');
    return { c, s, items, vac, md: Math.max(0, Math.min(12, Math.floor(num_(x.Max_Per_Day)))) };
  });
  writePlanCells_(prep, touchedT);
  teachingQuotaCheck_(Object.keys(touchedT));
  return { success: true, cells: prep.length };
}
/** كتابة خانات الخطة (فصل × مادة): صف لكل معلم بعدد حصصه + «يحتاج مدرس» (يحافظ على رقم البند لنفس المعلم) */
function writePlanCells_(prep, touchedT) {
  prep.forEach(x => {
    const old = readSheet_('Assignments').filter(a => String(a.Class_ID) === String(x.c.ID) && String(a.Subject_ID) === String(x.s.ID));
    const byT = {};
    old.forEach(a => { if (!isVacant_(a)) { touchedT[String(a.Teacher_ID)] = 1; if (!byT[String(a.Teacher_ID)]) byT[String(a.Teacher_ID)] = a; } });
    old.forEach(a => { if (isVacant_(a) || byT[String(a.Teacher_ID)] !== a || !x.items[String(a.Teacher_ID)]) deleteRow_('Assignments', a); });
    Object.keys(x.items).forEach(tid => {
      touchedT[tid] = 1;
      const a = byT[tid];
      if (a) updateRow_('Assignments', a._row, { Periods: x.items[tid], Max_Per_Day: x.md });
      else appendObj_('Assignments', { ID: newId_('ASG'), Class_ID: x.c.ID, Subject_ID: x.s.ID, Teacher_ID: tid, Periods: x.items[tid], Max_Per_Day: x.md, Notes: '' });
    });
    setVacant_(x.c.ID, x.s.ID, x.vac, x.md);
  });
}

function deleteTeacher_(data) {
  const id = String(data.id);
  if (readSheet_('Assignments').some(a => String(a.Teacher_ID) === id)) throw new Error('المعلم مسند له حصص في خطة الحصص. غيّرها أولاً.');
  if (readSheet_('Users').some(u => String(u.Teacher_ID) === id)) throw new Error('المعلم مرتبط بحساب مستخدم. احذف الحساب أولاً.');
  return deleteById_('Teachers', id);
}

/* ====================== الطلاب ====================== */

const GRADE_ORDINALS_ = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
/** أرقام عربية/فارسية ← إنجليزية */
const digits_ = v => clean_(v).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0));
const alef_ = v => String(v).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
/** الصف: 1 ← الصف الأول، "الثاني" ← الصف الثاني، وغير ذلك كما هو */
function gradeName_(v) {
  const t = digits_(v);
  if (!t) return '';
  const m = /^(?:الصف\s*)?(\d{1,2})(?:\s|$)/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= GRADE_ORDINALS_.length) return 'الصف ' + GRADE_ORDINALS_[+m[1] - 1];
  // الأول / أولى / الصف الأول / الصف الأول الابتدائي ← الصف الأول
  const a = alef_(t).replace(/^الصف\s*/, '').replace(/\s+(الابتدائي|ابتدائي|الاعدادي|اعدادي|الثانوي|ثانوي)$/, '').replace(/^(اولي|اولي)$/, 'الاول').replace(/^اولي$/, 'الاول');
  for (let i = GRADE_ORDINALS_.length - 1; i >= 0; i--) {
    const o = alef_(GRADE_ORDINALS_[i]);
    if (a === o || a === o.replace(/^ال/, '')) return 'الصف ' + GRADE_ORDINALS_[i];
  }
  return t;
}
/** قائمة الترمات من الإعدادات */
function terms_() { return clean_(setting_('Terms') || 'الترم الأول,الترم الثاني').split(/[,،]/).map(t => t.trim()).filter(Boolean); }
/**
 * الترم كما هو في الإعدادات: "الترم 1" / "الأول" / "الفصل الدراسي الأول" ← "الترم الأول".
 * فارغ ← الترم الحالي (أو الأول). غير معروف ← null.
 */
function termName_(v) {
  const list = terms_(), t = clean_(v);
  if (!t) { const cur = clean_(setting_('Current_Term')); return list.indexOf(cur) >= 0 ? cur : (list[0] || ''); }
  const exact = list.find(x => nameKey_(x) === nameKey_(t));
  if (exact) return exact;
  const n = gradeNo_(t), m = list.map(gradeNo_);
  if (n && m.filter(x => x === n).length === 1) return list[m.indexOf(n)];
  if (n && !m.some(Boolean) && list[n - 1]) return list[n - 1];
  return null;
}
const termError_ = v => 'الترم "' + clean_(v) + '" غير موجود — المتاح: ' + terms_().join(' / ');
/** رقم الصف (1..12) من اسمه، أو 0 */
function gradeNo_(name) {
  const t = alef_(digits_(name));
  const d = /(\d+)/.exec(t);
  if (d) return +d[1];
  for (let i = GRADE_ORDINALS_.length - 1; i >= 0; i--) if (t.indexOf(alef_(GRADE_ORDINALS_[i])) >= 0) return i + 1;
  return 0;
}
/** الرقم القومي المصري (14 رقماً): النوع وتاريخ الميلاد، أو null لو غير صالح */
function nidInfo_(v) {
  const n = digits_(v).replace(/\s+/g, '');
  if (!/^[23]\d{13}$/.test(n)) return null;
  const y = (n[0] === '2' ? 1900 : 2000) + +n.slice(1, 3), mo = +n.slice(3, 5), d = +n.slice(5, 7);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { id: n, gender: +n[12] % 2 ? 'ذكر' : 'أنثى', birth: y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0') };
}
/** الرقم القومي بعد التحقق ('' لو فارغ) — يرمي خطأ لو مكتوب وغير صالح */
function nationalId_(v) {
  if (!clean_(v)) return '';
  const i = nidInfo_(v);
  if (!i) throw new Error('الرقم القومي "' + clean_(v) + '" غير صحيح (14 رقماً تبدأ بـ 2 أو 3)');
  return i.id;
}
/** نوع الطالب: المكتوب، وإلا من الرقم القومي */
function studentGender_(s) {
  if (s.Gender === 'ذكر' || s.Gender === 'أنثى') return s.Gender;
  const i = nidInfo_(s.National_ID);
  return i ? i.gender : '';
}

function nextStudentCode_(students) {
  let max = 0;
  students.forEach(s => { const n = parseInt(s.Code, 10); if (!isNaN(n) && n > max) max = n; });
  return max + 1;
}

function studentObj_(data) {
  const nid = nationalId_(data.National_ID), info = nidInfo_(nid);
  return {
    Name: requireField_(data.Name, 'أدخل اسم الطالب'),
    Class_ID: clean_(data.Class_ID),
    National_ID: nid,
    // الرقم القومي هو المرجع للنوع
    Gender: info ? info.gender : (['ذكر', 'أنثى'].indexOf(clean_(data.Gender)) >= 0 ? clean_(data.Gender) : ''),
    Birth_Date: clean_(data.Birth_Date) || (info ? info.birth : ''),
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
  if (obj.Class_ID) {
    const cls = findById_('Classes', obj.Class_ID);
    if (!cls) throw new Error('الفصل غير موجود');
    obj.Grade = clean_(cls.Grade) || gradeName_(data.Grade);
  } else {
    // بدون فصل: يكفي الصف (التوزيع على الفصول لاحقاً)
    obj.Grade = gradeName_(data.Grade);
    if (!obj.Grade) throw new Error('اختر الفصل أو الصف');
  }
  const students = readSheet_('Students');
  if (obj.National_ID && students.some(s => s.National_ID === obj.National_ID && String(s.ID) !== String(data.ID || ''))) throw new Error('الرقم القومي مسجل لطالب آخر');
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
  const cls = findById_('Classes', classId);
  if (!cls) throw new Error('الفصل غير موجود');
  const rows = Array.isArray(data.rows) ? data.rows : [];
  if (!rows.length) throw new Error('لا توجد أسماء للاستيراد');
  if (rows.length > 500) throw new Error('الحد الأقصى 500 طالب في المرة الواحدة');
  const students = readSheet_('Students');
  let code = nextStudentCode_(students);
  const now = new Date();
  const objs = rows.filter(r => clean_(r.Name)).map((r, i) => {
    const o = studentObj_(Object.assign({}, r, { Class_ID: classId }));
    o.Grade = clean_(cls.Grade);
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

/* ---- النصاب: أولوية الخطة (الافتراضي) أو أولوية النصاب ---- */
/** أولوية النصاب مفعلة: لا يُسند لمعلم أكثر من نصابه الأسبوعي */
function quotaFirst_() { return setting_('Quota_Priority') === 'quota'; }
/** نصاب المعلم: المسجل له، وإلا النصاب الافتراضي من الإعدادات (0 = غير محدد) */
function teacherQuota_(t) {
  const q = t ? clean_(t.Quota) : '';
  return q !== '' ? Math.max(0, Math.floor(num_(q))) : Math.max(0, Math.floor(num_(setting_('Default_Quota'))));
}
/** حصص المعلم في خطط الفصول (بدون بند معين عند تعديله) */
function teacherLoad_(teacherId, exceptId) {
  return readSheet_('Assignments').filter(a => String(a.Teacher_ID) === String(teacherId) && String(a.ID) !== String(exceptId || ''))
    .reduce((n, a) => n + num_(a.Periods), 0);
}
/** لو أولوية النصاب مفعلة وسيتجاوز المعلم نصابه: نص السبب، وإلا '' */
function quotaBlock_(teacherId, periods, exceptId) {
  if (!quotaFirst_()) return '';
  const t = findById_('Teachers', teacherId), q = teacherQuota_(t);
  if (!q) return '';
  const load = teacherLoad_(teacherId, exceptId);
  return load + periods > q ? 'نصاب ' + t.Name + ' ' + q + ' حصة ومعه ' + load + '، ولا يكفي لـ ' + periods + ' حصة (أولوية النصاب مفعلة)' : '';
}

/* ---- الحصص الشاغرة («يحتاج مدرس»): بند خطة بدون معلم لنفس الفصل والمادة ---- */
const VACANT_NOTE_ = 'يحتاج مدرس';
const isVacant_ = a => clean_(a.Teacher_ID) === '';
function vacantOf_(classId, subjectId) {
  return readSheet_('Assignments').find(a => String(a.Class_ID) === String(classId) && String(a.Subject_ID) === String(subjectId) && isVacant_(a));
}
/** يضبط عدد الحصص الشاغرة للمادة في الفصل (0 = حذف البند) */
function setVacant_(classId, subjectId, n, maxDay) {
  const v = vacantOf_(classId, subjectId);
  if (n <= 0) { if (v) deleteRow_('Assignments', v); return; }
  if (v) updateRow_('Assignments', v._row, { Periods: n });
  else appendObj_('Assignments', { ID: newId_('ASG'), Class_ID: classId, Subject_ID: subjectId, Teacher_ID: '', Periods: n, Max_Per_Day: Math.max(0, Math.floor(num_(maxDay))), Notes: VACANT_NOTE_ });
}
function addVacant_(classId, subjectId, n, maxDay) {
  if (n <= 0) return;
  const v = vacantOf_(classId, subjectId);
  setVacant_(classId, subjectId, (v ? num_(v.Periods) : 0) + n, maxDay);
}
/** المتبقي في نصاب المعلم (لا نهائي لو أولوية الخطة أو النصاب غير محدد) */
function quotaRoom_(teacherId, exceptId) {
  if (!quotaFirst_()) return Infinity;
  const q = teacherQuota_(findById_('Teachers', teacherId));
  return q ? Math.max(0, q - teacherLoad_(teacherId, exceptId)) : Infinity;
}

/**
 * إلزام الخطة الحالية بالنصاب: كل معلم فوق نصابه تُنقل حصصه الزائدة إلى «يحتاج مدرس» لنفس الفصل والمادة
 * (من آخر فصوله أولاً حتى تبقى فصوله الأولى كاملة)، وتُحذف خاناتها من الجدول (غير المثبتة والأخيرة أولاً).
 */
function enforceQuota_() {
  const out = { success: true, teachers: 0, moved: 0, cells: 0, details: [] };
  const clsKey = id => { const c = findById_('Classes', id); return c ? String(c.Grade) + ' ' + String(c.Name) : ''; };
  let tt = readSheet_('Timetable'), ttChanged = false;
  const byLockLate = (x, y) => (x.Locked ? 1 : 0) - (y.Locked ? 1 : 0) || num_(y.Day) - num_(x.Day) || num_(y.Period) - num_(x.Period);
  readSheet_('Teachers').forEach(t => {
    const q = teacherQuota_(t);
    if (!q) return;
    const mine = readSheet_('Assignments').filter(a => String(a.Teacher_ID) === String(t.ID));
    let excess = mine.reduce((n, a) => n + num_(a.Periods), 0) - q;
    if (excess <= 0) { trimCells(t, q); return; }
    out.teachers++;
    let moved = 0;
    mine.sort((a, b) => clsKey(b.Class_ID).localeCompare(clsKey(a.Class_ID), 'ar') || num_(a.Periods) - num_(b.Periods)).forEach(a => {
      if (excess <= 0) return;
      const cur = findById_('Assignments', a.ID);
      const p = num_(cur.Periods), cut = Math.min(excess, p);
      excess -= cut; moved += cut;
      if (cut === p) deleteRow_('Assignments', cur); else updateRow_('Assignments', cur._row, { Periods: p - cut });
      addVacant_(cur.Class_ID, cur.Subject_ID, cut, cur.Max_Per_Day);
      const cells = tt.filter(e => String(e.Assignment_ID) === String(cur.ID))
        .sort(byLockLate);
      const drop = new Set(cells.slice(0, Math.max(0, cells.length - (p - cut))));
      if (drop.size) { tt = tt.filter(e => !drop.has(e)); out.cells += drop.size; ttChanged = true; }
    });
    out.moved += moved;
    out.details.push(t.Name + ': ' + moved);
    trimCells(t, q);
  });
  /**
   * الجدول نفسه: لو خانات المعلم أكثر من نصابه (خانات قديمة لبنود حُذفت أو تغيّرت دون إعادة توليد)
   * نحذف أولاً الخانات التي لم يعد بندها في الخطة، ثم ما يزيد عن حصص كل بند.
   */
  function trimCells(t, q) {
    const cells = tt.filter(e => String(e.Teacher_ID) === String(t.ID));
    if (cells.length <= q) return;
    const asg = {};
    readSheet_('Assignments').filter(a => String(a.Teacher_ID) === String(t.ID)).forEach(a => { asg[String(a.ID)] = num_(a.Periods); });
    const drop = new Set(cells.filter(e => asg[String(e.Assignment_ID)] === undefined).sort(byLockLate));
    Object.keys(asg).forEach(id => {
      const mineCells = cells.filter(e => String(e.Assignment_ID) === id).sort(byLockLate);
      mineCells.slice(0, Math.max(0, mineCells.length - asg[id])).forEach(e => drop.add(e));
    });
    if (!drop.size) return;
    tt = tt.filter(e => !drop.has(e));
    out.cells += drop.size; ttChanged = true;
  }
  if (ttChanged) writeAll_('Timetable', tt);
  return out;
}

/**
 * تطبيق «اقتراح تحسين الخطة» في معاملة واحدة. العمليات بالترتيب:
 *  {op:'periods', ID, Periods}        تقليل/تغيير حصص بند (0 = حذف)
 *  {op:'teacher', ID, Teacher_ID}     نقل البند (أو بند «يحتاج مدرس») لمعلم آخر — يُدمج لو للمعلم نفس المادة في الفصل
 *  {op:'vacant', ID, n}               نقل n حصة من البند إلى «يحتاج مدرس»
 *  {op:'split', ID, Teacher_ID, n}    نقل n حصة من البند لمعلم آخر لنفس الفصل والمادة
 *  {op:'maxDay', ID, Max_Per_Day}     الحد اليومي للمادة
 *  {op:'teacherMax', ID, Max_Per_Day} الحد اليومي للمعلم
 * وفي أولوية النصاب: لا يتجاوز أي معلم نصابه بعد التطبيق.
 */
function applyPlanFix_(data) {
  const ops = Array.isArray(data.ops) ? data.ops : [];
  if (!ops.length) throw new Error('لا توجد تعديلات');
  if (ops.length > 2000) throw new Error('عدد التعديلات كبير جداً');
  const touchedT = {};
  let n = 0;
  ops.forEach(o => {
    if (o.op === 'teacherMax') {
      const t = findById_('Teachers', o.ID);
      if (!t) throw new Error('المعلم غير موجود');
      updateRow_('Teachers', t._row, { Max_Per_Day: Math.max(0, Math.min(12, Math.floor(num_(o.Max_Per_Day)))) });
      n++; return;
    }
    const a = findById_('Assignments', o.ID);
    if (!a) throw new Error('بند في الخطة غير موجود (ربما تغيّرت الخطة). أعد فتح الاقتراح.');
    if (a.Teacher_ID) touchedT[a.Teacher_ID] = 1;
    if (o.op === 'periods') {
      const p = Math.floor(num_(o.Periods));
      if (p < 0 || p > 40) throw new Error('عدد الحصص غير صحيح');
      if (!p) deleteRow_('Assignments', a); else updateRow_('Assignments', a._row, { Periods: p });
    } else if (o.op === 'maxDay') {
      updateRow_('Assignments', a._row, { Max_Per_Day: Math.max(0, Math.min(12, Math.floor(num_(o.Max_Per_Day)))) });
    } else if (o.op === 'vacant') {
      const k = Math.min(num_(a.Periods), Math.max(0, Math.floor(num_(o.n))));
      if (!k || isVacant_(a)) throw new Error('عملية «يحتاج مدرس» غير صحيحة');
      if (k === num_(a.Periods)) deleteRow_('Assignments', a); else updateRow_('Assignments', a._row, { Periods: num_(a.Periods) - k });
      addVacant_(a.Class_ID, a.Subject_ID, k, a.Max_Per_Day);
    } else if (o.op === 'split') {
      const tid = clean_(o.Teacher_ID), t = findById_('Teachers', tid);
      const k = Math.min(num_(a.Periods), Math.max(0, Math.floor(num_(o.n))));
      if (!t || !k || tid === clean_(a.Teacher_ID)) throw new Error('عملية التقسيم غير صحيحة');
      touchedT[tid] = 1;
      if (k === num_(a.Periods)) deleteRow_('Assignments', a); else updateRow_('Assignments', a._row, { Periods: num_(a.Periods) - k });
      const same = readSheet_('Assignments').find(x => String(x.Class_ID) === String(a.Class_ID) && String(x.Subject_ID) === String(a.Subject_ID) && String(x.Teacher_ID) === tid);
      if (same) updateRow_('Assignments', same._row, { Periods: num_(same.Periods) + k });
      else appendObj_('Assignments', { ID: newId_('ASG'), Class_ID: a.Class_ID, Subject_ID: a.Subject_ID, Teacher_ID: tid, Periods: k, Max_Per_Day: a.Max_Per_Day, Notes: '' });
    } else if (o.op === 'teacher') {
      const tid = clean_(o.Teacher_ID), t = findById_('Teachers', tid);
      if (!t) throw new Error('المعلم غير موجود');
      touchedT[tid] = 1;
      const same = readSheet_('Assignments').find(x => String(x.ID) !== String(a.ID) && String(x.Class_ID) === String(a.Class_ID) && String(x.Subject_ID) === String(a.Subject_ID) && String(x.Teacher_ID) === tid);
      if (same) { updateRow_('Assignments', same._row, { Periods: num_(same.Periods) + num_(a.Periods) }); deleteRow_('Assignments', a); }
      else updateRow_('Assignments', a._row, { Teacher_ID: tid, Notes: isVacant_(a) ? '' : a.Notes });
    } else throw new Error('عملية غير معروفة');
    n++;
  });
  if (quotaFirst_()) Object.keys(touchedT).forEach(id => {
    const t = findById_('Teachers', id), q = teacherQuota_(t);
    if (t && q && teacherLoad_(id) > q) throw new Error('بعد التطبيق يتجاوز ' + t.Name + ' نصابه (' + teacherLoad_(id) + ' من ' + q + ')، وأولوية النصاب مفعلة');
  });
  return { success: true, count: n };
}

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
  const self = data.ID ? all.find(a => String(a.ID) === String(data.ID)) : null;
  if (data.ID && !self) throw new Error('السجل غير موجود');
  // إسناد حصص «يحتاج مدرس» لمعلم: يُسمح بمعلم ثانٍ لنفس المادة في الفصل
  const fromVacant = !!(self && isVacant_(self));
  const same = all.filter(a => String(a.Class_ID) === classId && String(a.Subject_ID) === subjectId && !isVacant_(a) && (!self || String(a.ID) !== String(self.ID)));
  if (!fromVacant && same.length) throw new Error('هذه المادة مضافة بالفعل لهذا الفصل');
  const maxDay = Math.max(0, Math.floor(num_(data.Max_Per_Day)));
  // أولوية النصاب: المعلم يأخذ ما يسعه نصابه فقط، والباقي «يحتاج مدرس» (بعد موافقة المستخدم: Split)
  const room = quotaRoom_(teacherId, self && !fromVacant ? self.ID : '');
  let give = periods, left = 0;
  if (periods > room) {
    if (!data.Split) throw new Error(quotaBlock_(teacherId, periods, self && !fromVacant ? self.ID : '') || 'تجاوز النصاب');
    give = room; left = periods - room;
  }
  const obj = { Class_ID: classId, Subject_ID: subjectId, Teacher_ID: teacherId, Periods: give, Max_Per_Day: maxDay, Notes: clean_(data.Notes) === VACANT_NOTE_ ? '' : clean_(data.Notes) };
  if (fromVacant) {
    const vacantBefore = num_(self.Periods);
    if (give > 0) {
      const mergeInto = same.find(a => String(a.Teacher_ID) === teacherId);
      if (mergeInto) updateRow_('Assignments', mergeInto._row, { Periods: num_(mergeInto.Periods) + give });
      else { obj.ID = newId_('ASG'); appendObj_('Assignments', obj); }
    }
    setVacant_(classId, subjectId, Math.max(0, vacantBefore - give), maxDay);
  } else {
    if (give > 0) {
      if (self) updateRow_('Assignments', self._row, obj);
      else { obj.ID = newId_('ASG'); appendObj_('Assignments', obj); }
    } else if (self) deleteRow_('Assignments', self);
    addVacant_(classId, subjectId, left, maxDay);
  }
  return { success: true, given: give, vacant: left };
}

/** مفتاح مطابقة أسماء المواد: بدون "ال" التعريف والهمزات (اللغة العربية = لغة عربية) */
const subjectKey_ = n => nameKey_(n).split(' ').map(w => w.replace(/^ال(?=..)/, '')).join(' ');

/**
 * عدد حصص كل فصل في كل يوم (نفس الدالة في الواجهة وفي الحفظ):
 *  الأساس = حصص اليوم العامة أو حصص الفصل (Class_Periods)، ثم قواعد الأيام بالترتيب: المدرسة كلها ثم الصف (الصف يغلب).
 *  قاعدة ثابتة {kind:'fixed', day, n} — قاعدة تلقائية {kind:'auto', n, count}: أيامها من آخر توليد (auto[id])، وقبل التوليد لا تؤثر.
 *  o = { days, periods, classPeriods: {id:n}, rules, auto: {ruleId:[days]}, classes: [{ID, Grade}] }
 *  يرجع { max: أكبر عدد حصص في أي يوم، of: {classId: [حصص كل يوم]}, school: [حصص كل يوم للمدرسة] }
 */
function dayPlan_(o) {
  const D = o.days, P = o.periods, rules = Array.isArray(o.rules) ? o.rules : [], auto = o.auto || {};
  const ruleDays = r => r.kind === 'fixed' ? [r.day] : (auto[r.id] || []);
  const apply = (arr, g) => {
    [''].concat(g ? [g] : []).forEach(scope => rules.forEach(r => { if ((r.g || '') === scope) ruleDays(r).forEach(d => { if (d >= 0 && d < D) arr[d] = r.n; }); }));
    return arr;
  };
  let max = P;
  const of = {};
  (o.classes || []).forEach(c => {
    const cp = Math.floor(Number((o.classPeriods || {})[c.ID])), base = cp >= 1 && cp < P ? cp : P;
    of[String(c.ID)] = apply(Array.from({ length: D }, () => base), String(c.Grade || ''));
  });
  const school = apply(Array.from({ length: D }, () => P), '');
  rules.forEach(r => { if (r.n > max) max = r.n; });
  return { max: Math.min(12, max), of, school };
}
/** قواعد الأيام المحفوظة (بعد التحقق) */
function dayRules_() { const v = parseJson_(setting_('Day_Rules'), []); return Array.isArray(v) ? v : []; }
/** حدود الجدول الحالية من الإعدادات (نفس منطق الواجهة) */
function ttLimits_() {
  const periods = Math.max(1, Math.min(12, Math.floor(num_(setting_('Periods_Per_Day'))) || 7));
  const cp = parseJson_(setting_('Class_Periods'), {}), classPeriods = {};
  Object.keys(cp || {}).forEach(k => { const n = Math.floor(num_(cp[k])); if (n >= 1 && n < periods) classPeriods[k] = n; });
  const days = schoolDays_().length;
  const plan = dayPlan_({ days, periods, classPeriods, rules: dayRules_(), auto: parseJson_(setting_('Day_Auto'), {}), classes: readSheet_('Classes') });
  // limit(فصل، يوم) = عدد حصص الفصل في هذا اليوم
  const limit = (cls, d) => (plan.of[cls] ? plan.of[cls][d] : periods);
  return { days, periods: plan.max, basePeriods: periods, classPeriods, limit };
}
/**
 * مطابقة خانات الجدول مع خطة الحصص الحالية (مصدر الحقيقة = الخطة):
 *  - تحذف الخانات خارج الأيام/الحصص الحالية، ولفصول محذوفة، ولبنود حُذفت أو صارت «يحتاج مدرس».
 *  - تحدّث المعلم والمادة من البند (لو تغيّر المعلم في الخطة).
 *  - لا تسمح بخانتين لنفس الفصل في نفس الوقت، ولا بخانات أكثر من حصص البند (المثبتة والأقدم تبقى).
 */
function syncTimetableRows_(rows) {
  const { days, limit } = ttLimits_();
  const classes = {}; readSheet_('Classes').forEach(c => { classes[String(c.ID)] = 1; });
  const asg = {}, byCS = {};
  readSheet_('Assignments').forEach(a => {
    if (isVacant_(a)) return;
    asg[String(a.ID)] = a;
    const k = String(a.Class_ID) + '|' + String(a.Subject_ID);
    (byCS[k] = byCS[k] || []).push(a);
  });
  const isLocked = r => (r.Locked === true || r.Locked === 'نعم') ? 1 : 0;
  const list = rows.map(r => ({ r, d: Math.floor(num_(r.Day)), p: Math.floor(num_(r.Period)), lk: isLocked(r) }))
    .sort((x, y) => y.lk - x.lk || x.d - y.d || x.p - y.p);
  const seen = {}, used = {}, out = [];
  let dropped = 0, remapped = 0;
  list.forEach(x => {
    const cls = clean_(x.r.Class_ID);
    let a = asg[clean_(x.r.Assignment_ID)];
    if (!a && !clean_(x.r.Assignment_ID)) a = (byCS[cls + '|' + clean_(x.r.Subject_ID)] || [])[0];
    const slot = cls + '|' + x.d + '|' + x.p;
    if (x.d < 0 || x.d >= days || x.p < 0 || !classes[cls] || x.p >= limit(cls, x.d) || !a || String(a.Class_ID) !== cls ||
      seen[slot] || (used[a.ID] || 0) >= num_(a.Periods)) { dropped++; return; }
    seen[slot] = 1; used[a.ID] = (used[a.ID] || 0) + 1;
    if (clean_(x.r.Teacher_ID) !== clean_(a.Teacher_ID) || clean_(x.r.Subject_ID) !== clean_(a.Subject_ID) || clean_(x.r.Assignment_ID) !== clean_(a.ID)) remapped++;
    out.push({ Class_ID: cls, Day: x.d, Period: x.p, Subject_ID: clean_(a.Subject_ID), Teacher_ID: clean_(a.Teacher_ID), Assignment_ID: clean_(a.ID), Locked: x.lk ? 'نعم' : '' });
  });
  out.sort((x, y) => x.Class_ID.localeCompare(y.Class_ID) || x.Day - y.Day || x.Period - y.Period);
  return { rows: out, dropped, remapped };
}
/** تعارضات المعلمين في صفوف جدول (نفس المعلم في خانتين بنفس الوقت أو في وقت عدم تواجده) */
function ttTeacherConflicts_(rows) {
  const unav = {};
  readSheet_('Teachers').forEach(t => { unav[String(t.ID)] = parseJson_(t.Unavailable, []); });
  const busy = {};
  let n = 0;
  rows.forEach(r => {
    const k = r.Teacher_ID + '|' + r.Day + '|' + r.Period;
    if (busy[k]) n++; else busy[k] = 1;
    if ((unav[r.Teacher_ID] || []).indexOf(r.Day + '-' + r.Period) >= 0) n++;
  });
  return n;
}
/** بعد أي تغيير في الخطة/الفصول/الإعدادات: الجدول المحفوظ يُطابَق تلقائياً */
function autoSyncTimetable_() {
  const cur = readSheet_('Timetable');
  if (!cur.length) return;
  const res = syncTimetableRows_(cur);
  if (!res.dropped && !res.remapped) return;
  writeAll_('Timetable', res.rows);
}

function saveTimetable_(data) {
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const seen = {};
  rows.forEach(r => {
    const key = clean_(r.Class_ID) + '|' + Math.floor(num_(r.Day)) + '|' + Math.floor(num_(r.Period));
    if (seen[key]) throw new Error('يوجد أكثر من حصة لنفس الفصل في نفس الوقت');
    seen[key] = 1;
  });
  // أيام القواعد التلقائية التي اختارها التوليد تُحفظ مع الجدول (قبل المطابقة لأنها تحدد نهاية كل يوم)
  if (data.DayAuto !== undefined) saveSettings_({ values: { Day_Auto: data.DayAuto } });
  // الجدول وُلِّد بخيار «كسر النجمة لتوازن الأيام» أم لا (يُحفظ مع الجدول)
  if (data.PriorityBalance !== undefined) saveSettings_({ values: { Priority_Balance: data.PriorityBalance } });
  const res = syncTimetableRows_(rows);
  writeAll_('Timetable', res.rows);
  saveSetting_('Timetable_Saved_At', new Date().toISOString());
  return { success: true, count: res.rows.length, dropped: res.dropped, remapped: res.remapped, conflicts: ttTeacherConflicts_(res.rows) };
}

/* ====================== الحضور والغياب ====================== */

function saveAttendance_(data, user) {
  const date = dateKey_(data.Date);
  const kind = data.Kind === 'معلمين' ? 'معلمين' : 'طلاب';
  if (kind === 'معلمين' && !canTeacherAtt_(user)) throw new Error('ليس لديك صلاحية تسجيل حضور المعلمين');
  if (kind === 'طلاب' && user.perms && !can_(user, 'attendance', 'e')) throw new Error('ليس لديك صلاحية تسجيل حضور الطلاب');
  const classId = kind === 'طلاب' ? requireField_(data.Class_ID, 'اختر الفصل') : '';
  const input = parseJson_(data.Records, {});
  const records = {};
  Object.keys(input).forEach(k => { if (ATT_CODES[input[k]] && !(kind === 'معلمين' && input[k] === 'ه')) records[k] = input[k]; });

  let total;
  if (kind === 'طلاب') {
    if (!findById_('Classes', classId)) throw new Error('الفصل غير موجود');
    total = readSheet_('Students').filter(s => String(s.Class_ID) === classId && !INACTIVE[s.Status]).length;
  } else {
    total = readSheet_('Teachers').length;
  }
  const count = c => Object.keys(records).filter(k => records[k] === c).length;
  const absent = count('غ'), late = count('ت'), excused = count('ع'), escaped = count('ه'), permitted = count('إ');
  const id = 'ATT-' + date + '-' + (kind === 'طلاب' ? classId : 'TEACHERS');
  const obj = {
    Date: date, Kind: kind, Class_ID: classId, Records: JSON.stringify(records),
    Present: Math.max(0, total - absent - excused), Absent: absent, Late: late, Excused: excused, Escaped: escaped, Permitted: permitted,
    User: user.username, Updated_At: new Date(), Live: ''
  };
  const row = findById_('Attendance', id);
  if (row) updateRow_('Attendance', row._row, obj);
  else { obj.ID = id; appendObj_('Attendance', obj); }
  return { success: true, id: id };
}

/* ====================== حضور المعلمين بالتطبيق: الحضور والانصراف بالموقع ووقت الخادم ====================== */
/** أنواع الإجازات (الحالة الرسمية «بعذر») */
const CI_LEAVES_ = ['عارضة', 'اعتيادية', 'مرضية', 'مأمورية', 'رعاية طفل / وضع', 'بدون أجر', 'أخرى'];
const HM_RE_ = /^([01]\d|2[0-3]):[0-5]\d$/;
function hmMin_(v) { const m = /^(\d{1,2})[:.](\d{2})/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : -1; }
const ciOn_ = v => !(v === 0 || v === '0' || v === false);
/**
 * إعدادات الحضور بالتطبيق (Check_Rules) بعد التنظيف: on تفعيل، lat/lng موقع المدرسة (null = لم يُحدد)، r نصف القطر بالمتر،
 * far السماح بالتسجيل من خارج النطاق بسبب يظهر للمدير، start/grace بداية الدوام ومهلة التأخير بالدقائق، end نهاية الدوام،
 * rest المعلم الذي ليس له حصص في اليوم لا يُحسب غائباً عند اعتماد الكشف (يوم راحته)
 */
function ciRules(raw, periodTimes) {
  const o = parseJson_(raw, {}) || {};
  const n = (v, d) => (v === '' || v === null || v === undefined || !isFinite(Number(v)) ? d : Number(v));
  const lat = n(o.lat, null), lng = n(o.lng, null);
  const geo = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !!(lat || lng);
  const first = /^(\d{1,2})[:.](\d{2})/.exec(String(periodTimes || '').split(/[,،]/)[0].trim());
  const def = first && +first[1] < 24 ? ('0' + first[1]).slice(-2) + ':' + first[2] : '07:30';
  return {
    on: ciOn_(o.on), lat: geo ? lat : null, lng: geo ? lng : null,
    r: Math.min(5000, Math.max(30, Math.round(n(o.r, 200)))), far: ciOn_(o.far),
    start: HM_RE_.test(o.start) ? o.start : def, grace: Math.min(120, Math.max(0, Math.round(n(o.grace, 15)))),
    end: HM_RE_.test(o.end) ? o.end : '', rest: o.rest === 1 || o.rest === '1' || o.rest === true
  };
}
function ciRules_() { return ciRules(setting_('Check_Rules'), setting_('Period_Times')); }
/** المسافة بالمتر بين نقطتين (هافرساين) */
function geoDist(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const a = Math.pow(Math.sin(rad(lat2 - lat1) / 2), 2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.pow(Math.sin(rad(lng2 - lng1) / 2), 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** داخل نطاق المدرسة: مع سماح بخطأ GPS حتى 100 متر */
function ciInside(R, dist, acc) { return dist !== '' && dist !== null && +dist <= R.r + Math.min(Math.max(+acc || 0, 0), 100); }
/** دقائق التأخير بعد بداية الدوام (0 لو داخل المهلة) */
function ciLateMin(R, hm) { const t = hmMin_(hm), s = hmMin_(R.start); return t < 0 || s < 0 || t - s <= R.grace ? 0 : t - s; }
/** دقائق الانصراف قبل نهاية الدوام */
function ciEarlyMin(R, hm) { const t = hmMin_(hm), e = hmMin_(R.end); return t < 0 || e < 0 || e <= t ? 0 : e - t; }
function ciClock(ms) { return fmtDate_(new Date(+ms), TZ_, 'HH:mm'); }
/** وقت الحضور/الانصراف المعروض: تسجيل المعلم بوقت الخادم (Ms)، أو الوقت المكتوب يدوياً */
function ciTime(row, P) { const ms = +(row && row[P + '_Ms']); return ms > 0 ? ciClock(ms) : clean_(row && row[P]); }
/**
 * اعتماد كشف يوم: الإجازة والإذن والهروب تبقى، ومن سجّل حضوره حاضر أو متأخر حسب وقته،
 * ومن لم يسجّل غائب (إلا يوم راحته لو مفعّل). نفس الحساب في المعاينة على الشاشة وفي الحفظ.
 */
function ciApproveCodes(teacherIds, rec, inTimes, R, free) {
  const out = {};
  teacherIds.forEach(id => {
    const cur = rec[id] || '', inT = inTimes[id] || '';
    out[id] = cur === 'ع' || cur === 'إ' || cur === 'ه' ? cur : inT ? (ciLateMin(R, inT) ? 'ت' : '') : cur === 'ت' ? 'ت' : free[id] ? '' : 'غ';
  });
  return out;
}
/** إعدادات الحضور كما تُحفظ */
function checkRulesSave_(v) {
  const o = typeof v === 'object' && v ? v : parseJson_(v, null);
  if (!o || typeof o !== 'object') return '';
  const coord = x => (x === '' || x === null || x === undefined ? '' : Number(x));
  const lat = coord(o.lat), lng = coord(o.lng);
  if ((lat === '') !== (lng === '')) throw new Error('موقع المدرسة: أدخل خط العرض وخط الطول معاً');
  if (lat !== '' && (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng))) throw new Error('موقع المدرسة غير صحيح');
  const r = o.r === '' || o.r === undefined ? 200 : Math.round(num_(o.r));
  if (!(r >= 30 && r <= 5000)) throw new Error('نطاق المدرسة من 30 إلى 5000 متر');
  const grace = o.grace === '' || o.grace === undefined ? 15 : Math.round(num_(o.grace));
  if (!(grace >= 0 && grace <= 120)) throw new Error('مهلة التأخير من 0 إلى 120 دقيقة');
  const start = clean_(o.start), end = clean_(o.end);
  if (start && !HM_RE_.test(start)) throw new Error('بداية الدوام غير صحيحة (مثال 07:30)');
  if (end && !HM_RE_.test(end)) throw new Error('نهاية الدوام غير صحيحة (مثال 13:30)');
  if (start && end && hmMin_(end) <= hmMin_(start)) throw new Error('نهاية الدوام يجب أن تكون بعد بدايته');
  const round = x => (x === '' ? '' : Math.round(x * 1e6) / 1e6);
  return JSON.stringify({ on: ciOn_(o.on) ? 1 : 0, lat: round(lat), lng: round(lng), r, far: ciOn_(o.far) ? 1 : 0, start, grace, end, rest: o.rest === 1 || o.rest === '1' || o.rest === true ? 1 : 0 });
}
/** موقع المعلم وقت التسجيل: تُحفظ المسافة والدقة فقط (لا تُحفظ الإحداثيات) */
function ciLocate_(R, data) {
  const lat = Number(data.lat), lng = Number(data.lng), acc = Math.max(0, Math.round(num_(data.acc)));
  const got = data.lat !== undefined && data.lat !== null && data.lat !== '' && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  // الإدارة لم تحدد موقع المدرسة بعد: يُسجَّل الوقت فقط
  if (R.lat === null) return { dist: '', acc: got ? acc : '', far: '', why: '' };
  const dist = got ? Math.round(geoDist(R.lat, R.lng, lat, lng)) : '';
  if (got && ciInside(R, dist, acc)) return { dist, acc, far: '', why: '' };
  const km = d => (d >= 1000 ? (Math.round(d / 100) / 10) + ' كم' : d + ' متر');
  if (!R.far) throw new Error(got ? 'أنت خارج نطاق المدرسة (على بعد ' + km(dist) + ') — سجّل من داخل المدرسة' : 'تعذّر تحديد موقعك — فعّل الموقع (GPS) واسمح للتطبيق باستخدامه ثم أعد المحاولة');
  const why = clean_(data.why).slice(0, 120);
  if (why.length < 3) throw new Error(got ? 'أنت خارج نطاق المدرسة (على بعد ' + km(dist) + ') — اكتب السبب' : 'تعذّر تحديد موقعك — اكتب السبب');
  return { dist, acc: got ? acc : '', far: '1', why };
}
/** المعلم يسجّل حضوره أو انصرافه بنفسه: لنفسه فقط، لليوم فقط، وبوقت الخادم (قواعد الأمان ترفض غير ذلك) */
function checkIn_(data, user) {
  const tid = clean_(user && user.teacherId);
  if (!tid) throw new Error('حسابك غير مربوط ببياناتك في قائمة المعلمين — اطلب من المدير ربطه (الإدارة ← المستخدمين)');
  if (!findById_('Teachers', tid)) throw new Error('بياناتك غير موجودة في قائمة المعلمين — راجع المدير');
  const R = ciRules_();
  if (!R.on) throw new Error('تسجيل الحضور من التطبيق متوقف في مدرستك — راجع المدير');
  const ms = Math.round(num_(data.at));
  if (!(ms > 0)) throw new Error('تعذّر معرفة الوقت — تأكد من الاتصال بالإنترنت');
  const out = data.kind === 'out', P = out ? 'Out' : 'In';
  const date = dateKey_(new Date(ms)), id = 'CI-' + date + '-' + tid, row = findById_('CheckIns', id);
  if (out) {
    if (!row || !ciTime(row, 'In')) throw new Error('سجّل حضورك أولاً');
    if (ciTime(row, 'Out')) throw new Error('سجّلت انصرافك اليوم الساعة ' + ciTime(row, 'Out'));
  } else if (row && ciTime(row, 'In')) throw new Error('سجّلت حضورك اليوم الساعة ' + ciTime(row, 'In'));
  const loc = ciLocate_(R, data), hm = ciClock(ms), at = new Date(ms);
  const obj = { [P]: hm, [P + '_Ms']: ms, [P + '_Dist']: loc.dist, [P + '_Acc']: loc.acc, [P + '_Far']: loc.far, [P + '_Why']: loc.why, Updated_At: at };
  if (row) updateRow_('CheckIns', row._row, obj);
  else appendObj_('CheckIns', Object.assign({ ID: id, Date: date, Teacher_ID: tid, Created_At: at }, obj));
  return { success: true, id, time: hm, late: out ? 0 : ciLateMin(R, hm), early: out ? ciEarlyMin(R, hm) : 0, far: !!loc.far, dist: loc.dist };
}
/** رموز المعلمين في كشف حضور المعلمين لليوم (final = اعتماد: يصبح كشفاً كاملاً) */
function teacherCodes_(date, codes, user, final) {
  const id = 'ATT-' + date + '-TEACHERS', row = findById_('Attendance', id);
  const rec = row ? parseJson_(row.Records, {}) : {};
  Object.keys(codes).forEach(t => { if (codes[t]) rec[t] = codes[t]; else delete rec[t]; });
  if (!row && !final && !Object.keys(rec).length) return;
  const total = readSheet_('Teachers').length, count = c => Object.keys(rec).filter(k => rec[k] === c).length;
  const absent = count('غ'), excused = count('ع');
  const obj = {
    Date: date, Kind: 'معلمين', Class_ID: '', Records: JSON.stringify(rec),
    Present: Math.max(0, total - absent - excused), Absent: absent, Late: count('ت'), Excused: excused, Escaped: count('ه'), Permitted: count('إ'),
    User: user.username, Updated_At: new Date(), Live: final ? '' : (row ? clean_(row.Live) : '1')
  };
  if (row) updateRow_('Attendance', row._row, obj);
  else { obj.ID = id; appendObj_('Attendance', obj); }
}
/**
 * تسجيل يدوي من الإدارة لمعلم في يوم: in/out وقت الحضور والانصراف (HH:mm)، status: p حاضر (متأخر حسب وقته) / غ غائب / ع إجازة / إ خروج بإذن،
 * leave نوع الإجازة، note ملاحظة، clear مسح كل تسجيلات اليوم لهذا المعلم
 */
function saveTeacherDay_(data, user) {
  const date = dateKey_(requireField_(data.date, 'اختر التاريخ'));
  const tid = requireField_(data.teacherId, 'اختر المعلم');
  if (!findById_('Teachers', tid)) throw new Error('المعلم غير موجود');
  const R = ciRules_(), id = 'CI-' + date + '-' + tid, row = findById_('CheckIns', id), now = new Date();
  if (data.clear) {
    if (row) deleteRow_('CheckIns', row);
    teacherCodes_(date, { [tid]: '' }, user, false);
    return { success: true, id };
  }
  // غائب: بلا وقت حضور أو انصراف (وإلا يُحسب حاضراً عند الاعتماد)
  if (clean_(data.status) === 'غ') data = Object.assign({}, data, { in: '', out: '' });
  const obj = {};
  ['In', 'Out'].forEach(P => {
    const k = P.toLowerCase();
    if (!(k in data)) return;
    const v = clean_(data[k]);
    if (v && !HM_RE_.test(v)) throw new Error((P === 'In' ? 'وقت الحضور' : 'وقت الانصراف') + ' غير صحيح');
    // نفس الوقت: يبقى تسجيل المعلم بموقعه كما هو
    if (v === (row ? ciTime(row, P) : '')) return;
    Object.assign(obj, { [P]: v, [P + '_Ms']: '', [P + '_Dist']: '', [P + '_Acc']: '', [P + '_Far']: '', [P + '_Why']: '', [P + '_By']: v ? user.username : '' });
  });
  const inT = 'In' in obj ? obj.In : ciTime(row, 'In'), outT = 'Out' in obj ? obj.Out : ciTime(row, 'Out');
  if (outT && !inT) throw new Error('اكتب وقت الحضور قبل الانصراف');
  if (outT && hmMin_(outT) < hmMin_(inT)) throw new Error('وقت الانصراف قبل وقت الحضور');
  const st = 'status' in data ? clean_(data.status) : null;
  if (st !== null && ['p', 'غ', 'ع', 'إ'].indexOf(st) < 0) throw new Error('الحالة غير صحيحة');
  if (st === 'p' && !inT) throw new Error('اكتب وقت الحضور');
  if (st === 'إ' && !outT) throw new Error('اكتب وقت الخروج بإذن');
  let leave = 'leave' in data ? clean_(data.leave) : (row ? clean_(row.Leave) : '');
  if (st === 'ع' && !leave) leave = CI_LEAVES_[0];
  if (st !== null && st !== 'ع') leave = '';
  if (leave && CI_LEAVES_.indexOf(leave) < 0) throw new Error('نوع الإجازة غير صحيح');
  if (leave !== (row ? clean_(row.Leave) : '')) obj.Leave = leave;
  if ('note' in data) { const nt = clean_(data.note).slice(0, 200); if (nt !== (row ? clean_(row.Note) : '')) obj.Note = nt; }
  if ('Leave' in obj || 'Note' in obj) obj.By = user.username;
  if (Object.keys(obj).length) {
    obj.Updated_At = now;
    const after = Object.assign({}, row || {}, obj);
    const empty = !clean_(after.In) && !clean_(after.Out) && !clean_(after.Leave) && !clean_(after.Note);
    if (row && empty) deleteRow_('CheckIns', row);
    else if (row) updateRow_('CheckIns', row._row, obj);
    else if (!empty) appendObj_('CheckIns', Object.assign({ ID: id, Date: date, Teacher_ID: tid, Created_At: now }, obj));
  }
  if (st !== null) teacherCodes_(date, { [tid]: st === 'p' ? (ciLateMin(R, inT) ? 'ت' : '') : st }, user, false);
  return { success: true, id };
}
/** المعلمون الذين ليس لهم حصص في هذا اليوم (يوم راحتهم) — فقط لو الجدول موجود */
function teachersFree_(date) {
  const d = dayIndexOf_(date), tt = readSheet_('Timetable');
  if (d < 0 || !tt.length) return {};
  const busy = {}, out = {};
  tt.forEach(t => { if (+t.Day === d) busy[String(t.Teacher_ID)] = 1; });
  readSheet_('Teachers').forEach(t => { if (!busy[String(t.ID)]) out[String(t.ID)] = 1; });
  return out;
}
/** اعتماد كشف حضور المعلمين ليوم: يكتب الحالة الرسمية للجميع (يستخدمها الاحتياط والتقارير والطباعة) */
function approveTeacherDay_(data, user) {
  const date = dateKey_(requireField_(data.date, 'اختر التاريخ'));
  if (date > dateKey_(new Date())) throw new Error('لا يمكن اعتماد يوم لم يأتِ بعد');
  const teachers = readSheet_('Teachers');
  if (!teachers.length) throw new Error('لا يوجد معلمون');
  const R = ciRules_(), att = findById_('Attendance', 'ATT-' + date + '-TEACHERS');
  const rec = att ? parseJson_(att.Records, {}) : {}, inTimes = {};
  readSheet_('CheckIns').forEach(r => { if (String(r.Date).slice(0, 10) === date) inTimes[String(r.Teacher_ID)] = ciTime(r, 'In'); });
  const codes = ciApproveCodes(teachers.map(t => String(t.ID)), rec, inTimes, R, R.rest ? teachersFree_(date) : {});
  teacherCodes_(date, codes, user, true);
  const n = c => Object.keys(codes).filter(k => codes[k] === c).length;
  return { success: true, absent: n('غ'), late: n('ت'), excused: n('ع'), present: teachers.length - n('غ') - n('ع') };
}

/* ====================== الامتحانات والدرجات ====================== */

function saveExam_(data, user) {
  const obj = {
    Name: requireField_(data.Name, 'أدخل اسم الامتحان'),
    Term: termName_(data.Term),
    Class_ID: requireField_(data.Class_ID, 'اختر الفصل'),
    Subject_ID: requireField_(data.Subject_ID, 'اختر المادة'),
    Date: dateKey_(data.Date),
    Max_Score: num_(data.Max_Score),
    Pass_Score: num_(data.Pass_Score),
    Category: clean_(data.Category) || 'امتحان'
  };
  if (obj.Term === null) {
    // امتحان قديم بترم لم يعد في الإعدادات: يبقى كما هو عند التعديل
    const old = data.ID ? findById_('Exams', data.ID) : null;
    if (old && clean_(old.Term) === clean_(data.Term)) obj.Term = clean_(old.Term); else throw new Error(termError_(data.Term));
  }
  if (EXAM_CATEGORIES.indexOf(obj.Category) < 0) throw new Error('نوع التقييم غير صحيح');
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
 * تحديث الموجود وإضافة الجديد دفعة واحدة.
 * keys(obj): مفاتيح المطابقة بالترتيب (أول مفتاح موجود هو المعتمد).
 * build(item, existing): الحقول المراد كتابتها (existing = null للجديد).
 */
function upsert_(name, items, keys, build, opts) {
  opts = opts || {};
  const all = readSheet_(name);
  const existingCount = all.length;
  const index = {};
  // opts.local: بادئات مفاتيح لا تُسجَّل لصفوف الملف (مثلاً الاسم: طالبان بنفس الاسم في الملف = طالبان)
  const local = opts.local || [];
  const register = (o, i, fromFile) => keys(o).forEach(k => { if (k && index[k] === undefined && !(fromFile && local.some(p => k.indexOf(p) === 0))) index[k] = i; });
  all.forEach((o, i) => register(o, i, false));
  let added = 0, updated = 0;
  const changed = {};
  items.forEach(it => {
    let i;
    keys(it).some(k => { if (k && index[k] !== undefined && (!opts.accept || opts.accept(it, all[index[k]], k))) { i = index[k]; return true; } return false; });
    if (i !== undefined) {
      Object.assign(all[i], build(it, all[i]));
      if (i < existingCount && !changed[i]) { changed[i] = 1; updated++; }
      register(all[i], i, true);
    } else {
      all.push(build(it, null));
      register(all[all.length - 1], all.length - 1, true);
      added++;
    }
  });
  const key = fbKey_(name);
  Object.keys(changed).forEach(i => { MEM_[name][i] = fbNorm_(name, all[i]); });
  if (updated) touch_(name, Object.keys(changed).map(i => all[i][key]));
  appendRows_(name, all.slice(existingCount));
  return { added: added, updated: updated, all: all };
}

/** مفتاح المطابقة بالاسم: يتجاهل الهمزات والتاء المربوطة والألف المقصورة والتشكيل والتطويل والأرقام العربية والمسافات حول / */
const nameKey_ = v => alef_(digits_(v)).replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s*[\/\\]\s*/g, '/').replace(/\s+/g, ' ').toLowerCase();
const pick_ = (v, old) => (clean_(v) !== '' ? clean_(v) : (old === undefined ? '' : old));

function rowError_(sheetName, it, msg) {
  return new Error(sheetName + ' - صف ' + (it._row || '?') + ': ' + msg);
}

/** أقسام الاستيراد من Excel بترتيب التنفيذ (كل قسم يمكنه الاعتماد على ما قبله في نفس الملف) */
const IMPORT_SECTIONS_ = ['subjects', 'teachers', 'classes', 'students', 'assignments', 'feePlans', 'exams', 'attendance', 'payments', 'expenses'];
const IMPORT_NAMES_ = { subjects: 'المواد', teachers: 'المعلمين', classes: 'الفصول', students: 'الطلاب', assignments: 'خطة الحصص', feePlans: 'بنود الرسوم', exams: 'الدرجات', attendance: 'الحضور', payments: 'المدفوعات', expenses: 'المصروفات' };
/** ما يستورده غير المدير (نفس ما يستطيع حفظه يدوياً) */
const IMPORT_ROLES_ = { staff: ['students', 'exams', 'attendance', 'payments', 'expenses'], teacher: ['exams', 'attendance'] };
const IMPORT_MAX_ROWS_ = 20000;
/** حالة الحضور كما تُكتب في Excel ← الرمز ('' = حاضر) */
const ATT_IMPORT_ = { 'حاضر': '', 'غائب': 'غ', 'غياب': 'غ', 'غ': 'غ', 'متأخر': 'ت', 'تأخير': 'ت', 'ت': 'ت', 'بعذر': 'ع', 'غياب بعذر': 'ع', 'ع': 'ع', 'هروب': 'ه', 'ه': 'ه', 'خروج بإذن': 'إ', 'خروج باذن': 'إ', 'إذن': 'إ', 'اذن': 'إ', 'إ': 'إ' };
const TEACHERS_CLASS_ = { 'المعلمين': 1, 'معلمين': 1 };
const isDate_ = v => /^\d{4}-\d{2}-\d{2}$/.test(clean_(v));
const isNum_ = v => clean_(v) !== '' && !isNaN(Number(v));

/** البحث عن طالب بالكود أو بالاسم (داخل الفصل إن حُدد) — يرجع الطالب أو رسالة خطأ */
function studentFinder_() {
  const byCode = {}, byName = {};
  readSheet_('Students').forEach(s => {
    byCode[String(s.Code)] = s;
    const k = nameKey_(s.Name);
    (byName[k] = byName[k] || []).push(s);
  });
  return (code, name, classId) => {
    if (clean_(code)) {
      const s = byCode[clean_(code)];
      if (!s) return 'كود الطالب "' + clean_(code) + '" غير موجود';
      if (classId && String(s.Class_ID) !== classId) return 'الطالب "' + s.Name + '" (كود ' + s.Code + ') ليس في هذا الفصل';
      return s;
    }
    if (!clean_(name)) return 'اكتب كود الطالب أو اسمه';
    let list = byName[nameKey_(name)] || [];
    if (classId) list = list.filter(s => String(s.Class_ID) === classId);
    if (!list.length) return 'الطالب "' + clean_(name) + '" غير موجود' + (classId ? ' في هذا الفصل' : '');
    if (list.length > 1) return 'يوجد أكثر من طالب بالاسم "' + clean_(name) + '" — اكتب كود الطالب';
    return list[0];
  };
}
function nameIndex_(sheet) {
  const o = {};
  readSheet_(sheet).forEach(r => { o[nameKey_(r.Name)] = String(r.ID); });
  return o;
}

/**
 * الاستيراد من Excel لكل البيانات.
 * data.preview = true: معاينة فقط — يتجاهل الصفوف الخاطئة ويرجع أخطاءها (errors) بدلاً من إيقاف العملية.
 * بدون preview: أي صف خاطئ يوقف العملية كلها (الواجهة ترسل الصفوف السليمة فقط بعد المعاينة).
 */
function bulkImport_(data, user) {
  const preview = !!data.preview;
  const lists = {};
  IMPORT_SECTIONS_.forEach(k => { lists[k] = Array.isArray(data[k]) ? data[k] : []; });
  const allowed = user.role === 'admin' ? IMPORT_SECTIONS_ : user.perms && typeof user.perms === 'object'
    ? IMPORT_SECTIONS_.filter(k => can_(user, IMPORT_PAGE_[k], 'e')) : (IMPORT_ROLES_[user.role] || []);
  const denied = IMPORT_SECTIONS_.filter(k => lists[k].length && allowed.indexOf(k) < 0);
  if (denied.length) {
    const adminOnly = !user.perms && denied.every(k => !IMPORT_ROLES_.staff.includes(k));
    throw new Error('ليس لديك صلاحية استيراد ' + denied.map(k => IMPORT_NAMES_[k]).join('، ') + (adminOnly ? ' — متاح للمدير فقط' : ''));
  }
  if (IMPORT_SECTIONS_.every(k => !lists[k].length)) throw new Error('الملف لا يحتوي على بيانات للاستيراد');
  if (lists.students.length > 3000) throw new Error('الحد الأقصى 3000 طالب في المرة الواحدة');
  IMPORT_SECTIONS_.forEach(k => { if (lists[k].length > IMPORT_MAX_ROWS_) throw new Error(IMPORT_NAMES_[k] + ': الحد الأقصى ' + IMPORT_MAX_ROWS_ + ' صف في المرة الواحدة'); });
  const now = new Date();
  const result = {}, errors = {};
  let seq = 0;
  const id = p => newId_(p) + '-' + (seq++);
  /** يفحص صفوف قسم: check يرجع رسالة خطأ أو الصف بعد تجهيزه */
  const valid = (key, check) => {
    const out = [];
    lists[key].forEach(it => {
      const r = check(it);
      if (typeof r !== 'string') { out.push(r || it); return; }
      if (!preview) throw rowError_(IMPORT_NAMES_[key], it, r);
      (errors[key] = errors[key] || []).push({ _row: it._row, name: clean_(it.Name || it.Student || it.Exam || it.Description || it.Code), msg: r });
    });
    return out;
  };
  const done = (key, added, updated, extra) => { result[key] = Object.assign({ added: added, updated: updated }, extra || {}); };
  // تنبيهات لا تمنع الاستيراد (تعارض تم حله تلقائياً) — تظهر في المعاينة
  const warnings = {};
  const warn = (key, it, msg) => { (warnings[key] = warnings[key] || []).push({ _row: it._row, name: clean_(it.Name || it.Student || it.Exam || it.Code), msg: msg }); };

  // المواد
  if (lists.subjects.length) {
    const items = valid('subjects', it => (clean_(it.Name) ? it : 'اسم المادة مطلوب'));
    const palette = SUBJECT_COLORS_;
    let n = readSheet_('Subjects').length;
    const r = upsert_('Subjects', items, o => ['n:' + nameKey_(o.Name)], (it, old) => old
      ? { Notes: pick_(it.Notes, old.Notes) }
      : { ID: id('SUB'), Name: clean_(it.Name), Color: palette[(n++) % palette.length], Notes: clean_(it.Notes), Created_At: now });
    done('subjects', r.added, r.updated);
  }

  // المعلمين
  if (lists.teachers.length) {
    const items = valid('teachers', it => {
      if (!clean_(it.Name)) return 'اسم المعلم مطلوب';
      if (clean_(it.Max_Per_Day) !== '' && !(Number(it.Max_Per_Day) >= 0)) return 'أقصى حصص في اليوم يجب أن يكون رقماً';
      return it;
    });
    const r = upsert_('Teachers', items, o => ['n:' + nameKey_(o.Name)], (it, old) => {
      const o = {
        Specialty: pick_(it.Specialty, old && old.Specialty), Phone: pick_(it.Phone, old && old.Phone),
        Max_Per_Day: clean_(it.Max_Per_Day) !== '' ? Math.floor(num_(it.Max_Per_Day)) : (old ? old.Max_Per_Day : 0),
        Notes: pick_(it.Notes, old && old.Notes)
      };
      if (!old) { o.ID = id('TCH'); o.Name = clean_(it.Name); o.Unavailable = '[]'; o.Created_At = now; }
      return o;
    });
    done('teachers', r.added, r.updated);
  }

  // الفصول
  const teacherByName = nameIndex_('Teachers');
  if (lists.classes.length) {
    const items = valid('classes', it => {
      if (!clean_(it.Name)) return 'اسم الفصل مطلوب';
      if (clean_(it.Homeroom) && !teacherByName[nameKey_(it.Homeroom)]) return 'رائد الفصل "' + clean_(it.Homeroom) + '" غير موجود في المعلمين';
      if (clean_(it.Gender_Mode) && !genderMode_(it.Gender_Mode)) return 'نوع الفصل يجب أن يكون: مشترك / بنين / بنات';
      return it;
    });
    const r = upsert_('Classes', items, o => ['n:' + nameKey_(o.Name)], (it, old) => {
      const o = {
        Grade: pick_(gradeName_(it.Grade), old && old.Grade), Section: pick_(it.Section, old && old.Section), Room: pick_(it.Room, old && old.Room),
        Gender_Mode: genderMode_(it.Gender_Mode) || (old ? old.Gender_Mode || '' : ''),
        Homeroom_Teacher_ID: clean_(it.Homeroom) ? teacherByName[nameKey_(it.Homeroom)] : (old ? old.Homeroom_Teacher_ID : ''),
        Notes: pick_(it.Notes, old && old.Notes)
      };
      if (!old) { o.ID = id('CLS'); o.Name = clean_(it.Name); o.Created_At = now; }
      return o;
    });
    done('classes', r.added, r.updated);
  }
  const classByName = nameIndex_('Classes');
  const subjectByName = nameIndex_('Subjects');

  // الطلاب
  if (lists.students.length) {
    const classGrade = {}; readSheet_('Classes').forEach(c => { classGrade[String(c.ID)] = c.Grade; });
    const seenNid = {};
    // للتعرف على الأسماء المتشابهة: في البرنامج وفي الملف (نفس الاسم + نفس الفصل أو الصف)
    const dbStu = readSheet_('Students');
    const dbNid = {}, dbCode = {}, dbName = {};
    const nk = (name, classId, grade) => nameKey_(name) + '|' + (classId || 'g:' + clean_(grade));
    dbStu.forEach(st => {
      if (clean_(st.National_ID)) dbNid[clean_(st.National_ID)] = 1;
      dbCode[clean_(st.Code)] = 1;
      const g = clean_(st.Grade || classGrade[String(st.Class_ID)]);
      [nk(st.Name, st.Class_ID, ''), nk(st.Name, '', g)].forEach(k => { (dbName[k] = dbName[k] || []).push(st); });
    });
    const fileName = {};
    lists.students.forEach(it => {
      if (!clean_(it.Name)) return;
      const c = clean_(it.Class) ? classByName[nameKey_(it.Class)] : '';
      const k = nk(it.Name, c, c ? '' : gradeName_(it.Grade));
      (fileName[k] = fileName[k] || []).push(it._row);
    });
    const genders = { 'ذكر': 'ذكر', 'ولد': 'ذكر', 'm': 'ذكر', 'male': 'ذكر', 'أنثى': 'أنثى', 'انثى': 'أنثى', 'أنثي': 'أنثى', 'بنت': 'أنثى', 'f': 'أنثى', 'female': 'أنثى' };
    const items = valid('students', it => {
      if (!clean_(it.Name)) return 'اسم الطالب مطلوب';
      const classId = clean_(it.Class) ? classByName[nameKey_(it.Class)] : '';
      if (clean_(it.Class) && !classId) return 'الفصل "' + clean_(it.Class) + '" غير موجود';
      // بدون فصل يكفي الصف (التوزيع على الفصول لاحقاً من: الإدارة ← الفصول ← توزيع الطلاب)
      const grade = classId ? clean_(classGrade[classId]) || gradeName_(it.Grade) : gradeName_(it.Grade);
      if (!classId && !grade) return 'اكتب الفصل أو الصف';
      let info = null;
      if (clean_(it.National_ID)) { info = nidInfo_(it.National_ID); if (!info) return 'الرقم القومي "' + clean_(it.National_ID) + '" غير صحيح (14 رقماً)'; }
      if (info) {
        if (seenNid[info.id] && seenNid[info.id] !== it._row) return 'الرقم القومي مكرر في الملف (صف ' + seenNid[info.id] + ')';
        seenNid[info.id] = it._row;
      }
      if (clean_(it.Gender) && !genders[clean_(it.Gender).toLowerCase()]) return 'النوع يجب أن يكون ذكر أو أنثى';
      if (clean_(it.Status) && ['نشط', 'منقول', 'متخرج'].indexOf(clean_(it.Status)) < 0) return 'الحالة يجب أن تكون نشط أو منقول أو متخرج';
      if (clean_(it.Discount) !== '' && !(Number(it.Discount) >= 0)) return 'الخصم يجب أن يكون رقماً';
      if (clean_(it.Birth_Date) && !isDate_(it.Birth_Date)) return 'تاريخ الميلاد يجب أن يكون بالشكل 2015-09-30';
      if (clean_(it.Fee_Status) && FEE_STATUSES.indexOf(clean_(it.Fee_Status)) < 0) return 'حالة المصروفات يجب أن تكون: ' + FEE_STATUSES.join(' / ');
      if (clean_(it.Fee_Status) === 'معفي' && !clean_(it.Fee_Note)) return 'اكتب سبب الإعفاء';
      // التعرف على الطالب: بالرقم القومي أو الكود، وإلا بالاسم — والاسم لازم يكون واضحاً
      const known = (info && dbNid[info.id]) || (clean_(it.Code) && dbCode[clean_(it.Code)]);
      if (!known) {
        const k = nk(it.Name, classId, classId ? '' : grade);
        const inDb = dbName[k] || [], inFile = fileName[k] || [];
        if (inDb.length > 1) return 'يوجد ' + inDb.length + ' طلاب بالاسم "' + clean_(it.Name) + '" في البرنامج — اكتب الكود أو الرقم القومي';
        if (inFile.length > 1 && inDb.length) return 'الاسم "' + clean_(it.Name) + '" مكرر في الملف (صفوف ' + inFile.join('، ') + ') وموجود في البرنامج — اكتب الكود أو الرقم القومي';
        if (inFile.length > 1 && !info) warn('students', it, 'الاسم مكرر في الملف (صفوف ' + inFile.join('، ') + ') — سيتسجلوا كطلاب منفصلين. لو هو نفس الطالب احذف التكرار');
      }
      const typed = genders[clean_(it.Gender).toLowerCase()] || '';
      if (info && typed && typed !== info.gender) warn('students', it, 'النوع المكتوب "' + typed + '" عكس الرقم القومي — تم اعتماد الرقم القومي (' + info.gender + ')');
      if (classId && clean_(it.Grade) && gradeName_(it.Grade) !== grade) warn('students', it, 'الصف المكتوب "' + gradeName_(it.Grade) + '" غير صف الفصل "' + grade + '" — تم اعتماد صف الفصل');
      return Object.assign({}, it, {
        Class_ID: classId, Grade: grade, National_ID: info ? info.id : '',
        Gender: info ? info.gender : typed,
        Birth_Date: clean_(it.Birth_Date) || (info ? info.birth : '')
      });
    });
    let code = nextStudentCode_(readSheet_('Students'));
    const r = upsert_('Students', items,
      o => [clean_(o.National_ID) ? 'i:' + clean_(o.National_ID) : '', clean_(o.Code) ? 'c:' + clean_(o.Code) : '', 'n:' + nameKey_(o.Name) + '|' + (o.Class_ID || 'g:' + clean_(o.Grade))],
      (it, old) => {
        // بدون فصل في الملف: يبقى الطالب في فصله الحالي ما دام صفه لم يتغير
        const classId = it.Class_ID || (old && old.Class_ID && clean_(old.Grade || classGrade[String(old.Class_ID)]) === it.Grade ? old.Class_ID : '');
        const o = {
          Class_ID: classId, Grade: it.Grade, National_ID: it.National_ID || (old ? old.National_ID : ''), Gender: it.Gender || (old ? old.Gender : ''), Birth_Date: pick_(it.Birth_Date, old && old.Birth_Date),
          Guardian_Name: pick_(it.Guardian_Name, old && old.Guardian_Name), Guardian_Phone: pick_(clean_(it.Guardian_Phone).replace(/\s+/g, ''), old && old.Guardian_Phone),
          Address: pick_(it.Address, old && old.Address), Discount: clean_(it.Discount) !== '' ? num_(it.Discount) : (old ? old.Discount : 0),
          Status: pick_(it.Status, old ? old.Status : 'نشط'), Notes: pick_(it.Notes, old && old.Notes)
        };
        if (clean_(it.Fee_Status)) {
          o.Fee_Status = clean_(it.Fee_Status);
          o.Fee_Note = o.Fee_Status === 'معفي' ? clean_(it.Fee_Note).slice(0, 200) : '';
          o.Fee_Year = clean_(setting_('Academic_Year'));
        }
        if (old) { o.Name = clean_(it.Name); }
        else { o.ID = id('STU'); o.Name = clean_(it.Name); o.Code = clean_(it.Code) || String(code++); o.Created_At = now; }
        return o;
      }, {
        local: ['n:'],
        // المطابقة بالاسم فقط لطالب ليس له رقم قومي آخر أو كود آخر
        accept: (it, old, k) => k.indexOf('n:') !== 0 || ((!clean_(old.National_ID) || !it.National_ID || clean_(old.National_ID) === it.National_ID) && (!clean_(it.Code) || clean_(old.Code) === clean_(it.Code)))
      });
    done('students', r.added, r.updated);
  }

  // خطة الحصص: فصل + مادة = سطر واحد
  if (lists.assignments.length) {
    const items = valid('assignments', it => {
      const c = classByName[nameKey_(it.Class)], sb = subjectByName[nameKey_(it.Subject)], t = teacherByName[nameKey_(it.Teacher)];
      if (!c) return clean_(it.Class) ? 'الفصل "' + clean_(it.Class) + '" غير موجود' : 'الفصل مطلوب';
      if (!sb) return clean_(it.Subject) ? 'المادة "' + clean_(it.Subject) + '" غير موجودة' : 'المادة مطلوبة';
      if (!t) return clean_(it.Teacher) ? 'المعلم "' + clean_(it.Teacher) + '" غير موجود' : 'المعلم مطلوب';
      const p = Math.floor(num_(it.Periods));
      if (!isNum_(it.Periods) || p < 1 || p > 30) return 'عدد الحصص في الأسبوع يجب أن يكون من 1 إلى 30';
      if (clean_(it.Max_Per_Day) !== '' && !(Number(it.Max_Per_Day) >= 0)) return 'أقصى حصص في اليوم يجب أن يكون رقماً';
      return Object.assign({}, it, { Class_ID: c, Subject_ID: sb, Teacher_ID: t, Periods: p });
    });
    const r = upsert_('Assignments', items, o => [isVacant_(o) ? '' : 'a:' + o.Class_ID + '|' + o.Subject_ID], (it, old) => {
      const o = { Teacher_ID: it.Teacher_ID, Periods: it.Periods, Max_Per_Day: clean_(it.Max_Per_Day) !== '' ? Math.floor(num_(it.Max_Per_Day)) : (old ? old.Max_Per_Day : 0), Notes: pick_(it.Notes, old && old.Notes) };
      if (!old) { o.ID = id('ASG'); o.Class_ID = it.Class_ID; o.Subject_ID = it.Subject_ID; }
      return o;
    });
    done('assignments', r.added, r.updated);
  }

  // بنود الرسوم: الاسم + الصف
  if (lists.feePlans.length) {
    const items = valid('feePlans', it => {
      if (!clean_(it.Name)) return 'اسم البند مطلوب';
      if (!isNum_(it.Amount) || Number(it.Amount) <= 0) return 'المبلغ يجب أن يكون رقماً أكبر من صفر';
      return it;
    });
    const r = upsert_('FeePlans', items, o => ['f:' + nameKey_(o.Name) + '|' + nameKey_(gradeName_(o.Grade))], (it, old) => {
      const o = { Amount: num_(it.Amount), Notes: pick_(it.Notes, old && old.Notes) };
      if (!old) { o.ID = id('FEE'); o.Name = clean_(it.Name); o.Grade = gradeName_(it.Grade); o.Created_At = now; }
      return o;
    });
    done('feePlans', r.added, r.updated);
  }

  const findStudent = studentFinder_();

  // الدرجات: كل صف = درجة طالب في امتحان (الامتحان = الاسم + الفصل + المادة + الترم)
  if (lists.exams.length) {
    const exKey = (name, c, sb, term) => nameKey_(name) + '|' + c + '|' + sb + '|' + nameKey_(term);
    const existing = {};
    readSheet_('Exams').forEach(x => { existing[exKey(x.Name, String(x.Class_ID), String(x.Subject_ID), x.Term)] = x; });
    const groups = {}, order = [];
    // أولاً: بيانات كل امتحان (الدرجة النهائية من الموجود أو من أول صف فيه قيمة)
    lists.exams.forEach(it => {
      const c = classByName[nameKey_(it.Class)], sb = subjectByName[nameKey_(it.Subject)];
      const term = termName_(it.Term);
      if (!clean_(it.Exam) || !c || !sb || term === null) return;
      const k = exKey(it.Exam, c, sb, term);
      if (!groups[k]) { groups[k] = { old: existing[k], name: clean_(it.Exam), c: c, sb: sb, term: term, scores: {}, n: 0 }; order.push(k); }
      const g = groups[k];
      if (g.max === undefined && isNum_(it.Max_Score) && Number(it.Max_Score) > 0) g.max = Number(it.Max_Score);
      if (g.pass === undefined && isNum_(it.Pass_Score)) g.pass = Number(it.Pass_Score);
      if (!g.date && isDate_(it.Date)) g.date = clean_(it.Date);
    });
    order.forEach(k => { const g = groups[k]; g.maxEff = g.max !== undefined ? g.max : (g.old ? num_(g.old.Max_Score) : undefined); });
    valid('exams', it => {
      if (!clean_(it.Exam)) return 'اسم الامتحان مطلوب';
      const c = classByName[nameKey_(it.Class)];
      if (!c) return clean_(it.Class) ? 'الفصل "' + clean_(it.Class) + '" غير موجود' : 'الفصل مطلوب';
      const sb = subjectByName[nameKey_(it.Subject)];
      if (!sb) return clean_(it.Subject) ? 'المادة "' + clean_(it.Subject) + '" غير موجودة' : 'المادة مطلوبة';
      const term = termName_(it.Term);
      if (term === null) return termError_(it.Term);
      if (clean_(it.Date) && !isDate_(it.Date)) return 'تاريخ الامتحان يجب أن يكون بالشكل 2026-10-30';
      if (clean_(it.Max_Score) !== '' && !(Number(it.Max_Score) > 0)) return 'الدرجة النهائية يجب أن تكون رقماً أكبر من صفر';
      const g = groups[exKey(it.Exam, c, sb, term)];
      if (g.maxEff === undefined) return 'اكتب الدرجة النهائية للامتحان الجديد "' + g.name + '"';
      if (clean_(it.Pass_Score) !== '' && !(Number(it.Pass_Score) >= 0 && Number(it.Pass_Score) <= g.maxEff)) return 'درجة النجاح يجب أن تكون بين 0 و ' + g.maxEff;
      const hasStudent = clean_(it.Code) || clean_(it.Student);
      if (!hasStudent) return clean_(it.Score) !== '' ? 'اكتب كود الطالب أو اسمه' : it;
      const st = findStudent(it.Code, it.Student, c);
      if (typeof st === 'string') return st;
      const v = clean_(it.Score);
      if (v === '') return it;
      if (v === 'غ' || v === 'غائب') { g.scores[st.ID] = 'غ'; g.n++; return it; }
      const n = Number(v);
      if (isNaN(n) || n < 0 || n > g.maxEff) return 'الدرجة "' + v + '" غير صحيحة (من 0 إلى ' + g.maxEff + ' أو غ)';
      g.scores[st.ID] = n; g.n++;
      return it;
    });
    let added = 0, updated = 0, scores = 0;
    order.forEach(k => {
      const g = groups[k];
      if (g.maxEff === undefined) return;
      const pass = g.pass !== undefined && g.pass <= g.maxEff ? g.pass : (g.old && num_(g.old.Pass_Score) <= g.maxEff ? num_(g.old.Pass_Score) : g.maxEff / 2);
      if (g.old) {
        const merged = Object.assign(parseJson_(g.old.Scores, {}), g.scores);
        const over = Object.keys(merged).find(s => merged[s] !== 'غ' && num_(merged[s]) > g.maxEff);
        if (over) {
          const msg = 'الامتحان "' + g.name + '" به درجات أكبر من الدرجة النهائية الجديدة ' + g.maxEff;
          if (!preview) throw new Error(IMPORT_NAMES_.exams + ': ' + msg);
          (errors.exams = errors.exams || []).push({ _row: '', name: g.name, msg: msg });
          return;
        }
        updateRow_('Exams', g.old._row, { Max_Score: g.maxEff, Pass_Score: pass, Date: g.date || g.old.Date, Scores: JSON.stringify(merged), User: user.username });
        updated++;
      } else {
        appendObj_('Exams', { ID: id('EXM'), Name: g.name, Term: g.term, Class_ID: g.c, Subject_ID: g.sb, Date: g.date || dateKey_(now), Max_Score: g.maxEff, Pass_Score: pass, Scores: JSON.stringify(g.scores), User: user.username, Created_At: now });
        added++;
      }
      scores += g.n;
    });
    done('exams', added, updated, { note: scores + ' درجة' });
  }

  // الحضور: كل صف = حالة شخص في يوم (الحاضر لا يحتاج صفاً). يُدمج مع المسجل في نفس اليوم
  if (lists.attendance.length) {
    const groups = {}, order = [];
    let marks = 0;
    valid('attendance', it => {
      if (!isDate_(it.Date)) return clean_(it.Date) ? 'التاريخ يجب أن يكون بالشكل 2026-10-30' : 'التاريخ مطلوب';
      const teachers = !!TEACHERS_CLASS_[clean_(it.Class)];
      if (teachers && !canTeacherAtt_(user)) return 'ليس لديك صلاحية تسجيل حضور المعلمين';
      const c = teachers ? '' : classByName[nameKey_(it.Class)];
      if (!teachers && !c) return clean_(it.Class) ? 'الفصل "' + clean_(it.Class) + '" غير موجود (أو اكتب: المعلمين)' : 'الفصل مطلوب';
      const st = clean_(it.Status);
      const code = ATT_IMPORT_[st];
      if (code === undefined) return 'الحالة "' + st + '" غير معروفة (حاضر / غائب / متأخر / بعذر / هروب / خروج بإذن)';
      if (teachers && code === 'ه') return 'حالة الهروب للطلاب فقط';
      let pid;
      if (teachers) {
        pid = teacherByName[nameKey_(it.Name)];
        if (!pid) return clean_(it.Name) ? 'المعلم "' + clean_(it.Name) + '" غير موجود' : 'اسم المعلم مطلوب';
      } else {
        const s = findStudent(it.Code, it.Name, c);
        if (typeof s === 'string') return s;
        pid = String(s.ID);
      }
      const k = clean_(it.Date) + '|' + (teachers ? 'T' : c);
      if (!groups[k]) { groups[k] = { date: clean_(it.Date), kind: teachers ? 'معلمين' : 'طلاب', c: c, recs: {} }; order.push(k); }
      groups[k].recs[pid] = code;
      marks++;
      return it;
    });
    let added = 0, updated = 0;
    order.forEach(k => {
      const g = groups[k];
      const old = findById_('Attendance', 'ATT-' + g.date + '-' + (g.kind === 'طلاب' ? g.c : 'TEACHERS'));
      const recs = Object.assign(old ? parseJson_(old.Records, {}) : {}, g.recs);
      Object.keys(recs).forEach(p => { if (!recs[p]) delete recs[p]; });
      saveAttendance_({ Date: g.date, Kind: g.kind, Class_ID: g.c, Records: recs }, user);
      if (old) updated++; else added++;
    });
    done('attendance', added, updated, { note: marks + ' حالة' });
  }

  // المدفوعات: لا تُكرر (برقم الإيصال، أو بنفس التاريخ + الطالب + المبلغ)
  if (lists.payments.length) {
    const ids = {}, seen = {};
    readSheet_('FeePayments').forEach(p => { ids[String(p.ID)] = 1; seen[clean_(p.Date) + '|' + p.Student_ID + '|' + num_(p.Amount)] = 1; });
    let skipped = 0;
    const items = valid('payments', it => {
      if (!isDate_(it.Date)) return clean_(it.Date) ? 'التاريخ يجب أن يكون بالشكل 2026-10-30' : 'التاريخ مطلوب';
      if (!isNum_(it.Amount) || Number(it.Amount) <= 0) return 'المبلغ يجب أن يكون رقماً أكبر من صفر';
      let c = '';
      if (clean_(it.Class)) { c = classByName[nameKey_(it.Class)]; if (!c) return 'الفصل "' + clean_(it.Class) + '" غير موجود'; }
      const s = findStudent(it.Code, it.Student, c);
      if (typeof s === 'string') return s;
      let rid = '';
      if (clean_(it.Receipt)) {
        rid = /^RCP-/i.test(clean_(it.Receipt)) ? 'RCP-' + clean_(it.Receipt).slice(4) : 'RCP-' + clean_(it.Receipt);
        if (!/^RCP-[A-Za-z0-9-]{1,40}$/.test(rid)) return 'رقم الإيصال يكون أرقاماً وحروفاً إنجليزية فقط';
      }
      return Object.assign({}, it, { ID: rid, Student_ID: String(s.ID) });
    });
    const rows = [];
    items.forEach(it => {
      const k = clean_(it.Date) + '|' + it.Student_ID + '|' + num_(it.Amount);
      if (it.ID ? ids[it.ID] : seen[k]) { skipped++; return; }
      const pid = it.ID || id('RCP');
      ids[pid] = 1;
      rows.push({ ID: pid, Date: clean_(it.Date), Student_ID: it.Student_ID, Amount: num_(it.Amount), Notes: clean_(it.Notes), User: user.username });
    });
    appendRows_('FeePayments', rows);
    done('payments', rows.length, 0, skipped ? { skipped: skipped } : null);
  }

  // المصروفات: لا تُكرر (نفس التاريخ + البيان + المبلغ)
  if (lists.expenses.length) {
    const seen = {};
    const key = (d, desc, a) => clean_(d) + '|' + nameKey_(desc) + '|' + num_(a);
    readSheet_('Expenses').forEach(e => { seen[key(e.Date, e.Description, e.Amount)] = 1; });
    let skipped = 0;
    const items = valid('expenses', it => {
      if (!isDate_(it.Date)) return clean_(it.Date) ? 'التاريخ يجب أن يكون بالشكل 2026-10-30' : 'التاريخ مطلوب';
      if (!clean_(it.Description)) return 'البيان مطلوب';
      if (!isNum_(it.Amount) || Number(it.Amount) <= 0) return 'المبلغ يجب أن يكون رقماً أكبر من صفر';
      return it;
    });
    const rows = [];
    items.forEach(it => {
      if (seen[key(it.Date, it.Description, it.Amount)]) { skipped++; return; }
      rows.push({ ID: id('EXP'), Date: clean_(it.Date), Description: clean_(it.Description), Category: clean_(it.Category), Amount: num_(it.Amount), Notes: clean_(it.Notes), User: user.username });
    });
    appendRows_('Expenses', rows);
    done('expenses', rows.length, 0, skipped ? { skipped: skipped } : null);
  }
  const out = { success: true, result: result };
  if (preview) { out.errors = errors; out.warnings = warnings; }
  return out;
}

/* ====================== المالية ====================== */

function saveFeePlan_(data) {
  const obj = { Name: requireField_(data.Name, 'أدخل اسم البند'), Grade: gradeName_(data.Grade), Amount: num_(data.Amount), Notes: clean_(data.Notes) };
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

/** حالة المصروفات لطالب أو أكثر (للعام الدراسي الحالي) */
function setFeeStatus_(data) {
  const ids = (Array.isArray(data.ids) ? data.ids : [data.id]).map(clean_).filter(String);
  if (!ids.length) throw new Error('اختر الطالب');
  if (ids.length > 3000) throw new Error('الحد الأقصى 3000 طالب في المرة الواحدة');
  const status = clean_(data.status);
  if (FEE_STATUSES.indexOf(status) < 0) throw new Error('الحالة يجب أن تكون: ' + FEE_STATUSES.join(' / '));
  const note = status === 'معفي' ? clean_(data.note).slice(0, 200) : '';
  if (status === 'معفي' && !note) throw new Error('اكتب سبب الإعفاء');
  const year = clean_(setting_('Academic_Year'));
  const byId = {};
  readSheet_('Students').forEach(r => { byId[String(r.ID)] = r; });
  ids.forEach(id => { if (!byId[id]) throw new Error('الطالب غير موجود'); });
  ids.forEach(id => updateRow_('Students', byId[id]._row, { Fee_Status: status, Fee_Note: note, Fee_Year: year }));
  return { success: true, count: ids.length };
}

/* ====================== الإعدادات ====================== */

function setting_(key) {
  key = sk_(key);
  const s = readSheet_('Settings').find(r => r.Key === key);
  return s ? s.Value : '';
}

function saveSetting_(key, value) {
  key = sk_(key);
  const row = readSheet_('Settings').find(s => s.Key === key);
  if (row) updateRow_('Settings', row._row, { Value: String(value) });
  else appendObj_('Settings', { Key: key, Value: String(value) });
}

function saveSettings_(data) {
  const values = data.values || {};
  // إعدادات ميزات محذوفة (الخطة الوزارية) تُمسح من البيانات
  readSheet_('Settings').filter(r => OBSOLETE_SETTINGS_[r.Key]).forEach(r => deleteRow_('Settings', r));
  Object.keys(values).forEach(k => {
    if (SETTING_KEYS.indexOf(k) < 0) return;
    let v = values[k];
    if (k === 'Days') {
      const arr = (Array.isArray(v) ? v : parseJson_(v, [])).map(clean_).filter(String);
      if (!arr.length) throw new Error('اختر أيام الدراسة');
      v = JSON.stringify(arr);
    }
    if (k === 'Fees_Mode' && !FEES_MODES[clean_(v)]) throw new Error('نظام المصروفات غير صحيح');
    if (k === 'Warn_Levels') {
      const lv = String(v || '').split(/[,،\s]+/).filter(Boolean).map(Number);
      if (lv.length > 3 || lv.some((x, i) => !(x >= 1 && x <= 365) || (i && x <= lv[i - 1]))) throw new Error('حدود الإنذارات: حتى 3 أرقام تصاعدية مثل 5, 10, 15');
      v = lv.join(',');
    }
    if (k === 'Grade_Weights') {
      const w = parseJson_(v, {});
      const out = {};
      Object.keys(w).forEach(c => { const n = num_(w[c]); if (EXAM_CATEGORIES.indexOf(c) < 0 || n < 0 || n > 100) throw new Error('أوزان التقييم غير صحيحة'); if (n) out[c] = n; });
      v = Object.keys(out).length ? JSON.stringify(out) : '';
    }
    if (k === 'Quota_Priority') v = v === 'quota' ? 'quota' : 'plan';
    // أولوية التوزيع من الحصة الأولى: تفعيل + مواد النجمة (معرّفات مواد موجودة)
    if (k === 'Priority_First' || k === 'Priority_Balance') v = v === true || v === '1' || v === 1 ? '1' : '';
    if (k === 'Priority_Subjects') {
      const ids = {}; readSheet_('Subjects').forEach(x => { ids[String(x.ID)] = 1; });
      const arr = (Array.isArray(v) ? v : parseJson_(v, [])).map(String).filter((x, i, a) => ids[x] && a.indexOf(x) === i);
      v = arr.length ? JSON.stringify(arr) : '';
    }
    if (k === 'Default_Quota') { const n = Math.floor(num_(v)); if (n < 0 || n > 60) throw new Error('النصاب يجب أن يكون من 0 إلى 60'); v = n ? String(n) : ''; }
    if (k === 'Class_Periods') {
      // عدد حصص كل فصل في اليوم (لو أقل من العام): {classId: n}
      const m = typeof v === 'object' && v ? v : parseJson_(v, {}), out = {};
      const ids = {}; readSheet_('Classes').forEach(c => { ids[String(c.ID)] = 1; });
      Object.keys(m || {}).forEach(id => {
        const raw = clean_(m[id]); if (raw === '') return;
        const n = Math.floor(num_(raw));
        if (!(n >= 1 && n <= 12)) throw new Error('عدد حصص الفصل في اليوم يجب أن يكون من 1 إلى 12');
        if (ids[String(id)]) out[id] = n;
      });
      v = Object.keys(out).length ? JSON.stringify(out) : '';
    }
    if (k === 'Day_Rules') {
      // عدد حصص مختلف ليوم: [{id, g: الصف أو '' للمدرسة, kind: fixed|auto, day, n, count}]
      const arr = Array.isArray(v) ? v : parseJson_(v, []), D = schoolDays_().length;
      const grades = {}; readSheet_('Classes').forEach(c => { grades[clean_(c.Grade)] = 1; });
      if (!Array.isArray(arr) || arr.length > 30) throw new Error('قواعد الأيام غير صحيحة');
      const seen = {};
      v = arr.map((r, i) => {
        const g = clean_(r.g), kind = r.kind === 'auto' ? 'auto' : 'fixed', n = Math.floor(num_(r.n));
        if (g && !grades[g]) throw new Error('قواعد الأيام: الصف «' + g + '» غير موجود');
        if (!(n >= 1 && n <= 12)) throw new Error('قواعد الأيام: عدد الحصص من 1 إلى 12');
        const out = { id: clean_(r.id).slice(0, 20) || ('R' + i), g, kind, n };
        if (kind === 'fixed') {
          out.day = Math.floor(num_(r.day));
          if (!(out.day >= 0 && out.day < D)) throw new Error('قواعد الأيام: اختر اليوم');
          if (seen[g + '|' + out.day]) throw new Error('قواعد الأيام: نفس اليوم مكرر' + (g ? ' لـ ' + g : ' للمدرسة'));
          seen[g + '|' + out.day] = 1;
        } else {
          out.count = Math.floor(num_(r.count)) || 1;
          if (!(out.count >= 1 && out.count < D)) throw new Error('قواعد الأيام: عدد الأيام التلقائية من 1 إلى ' + (D - 1));
        }
        return out;
      });
      if (new Set(v.map(r => r.id)).size !== v.length) throw new Error('قواعد الأيام غير صحيحة');
      v = v.length ? JSON.stringify(v) : '';
    }
    if (k === 'Day_Auto') {
      // أيام القواعد التلقائية من آخر توليد: {ruleId: [أيام]}
      const m = typeof v === 'object' && v ? v : parseJson_(v, {}), D = schoolDays_().length, ids = {}, out = {};
      dayRules_().forEach(r => { if (r.kind === 'auto') ids[r.id] = r.count; });
      Object.keys(m || {}).forEach(id => {
        if (!ids[id]) return;
        const days = (Array.isArray(m[id]) ? m[id] : []).map(x => Math.floor(num_(x))).filter((d, i, a) => d >= 0 && d < D && a.indexOf(d) === i);
        if (days.length) out[id] = days.slice(0, ids[id]);
      });
      v = Object.keys(out).length ? JSON.stringify(out) : '';
    }
    if (k === 'Custom_Home') v = v === true || v === '1' || v === 1 ? '1' : '';
    // شعار المدرسة للترويسة: صورة مصغّرة (PNG/JPEG/WebP) داخل الإعدادات
    if (k === 'School_Logo') {
      v = clean_(v);
      if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new Error('الشعار يجب أن يكون صورة PNG أو JPG');
      if (v.length > LOGO_MAX_) throw new Error('الشعار كبير جداً — اختر صورة أصغر');
    }
    if (k === 'School_Address') v = clean_(v).slice(0, 200);
    if (k === 'Vice_Principal') v = clean_(v).slice(0, 100);
    if (k === 'Form_Head') v = formHead_(v);
    if (k === 'Check_Rules') v = checkRulesSave_(v);
    if (k === 'Periods_Per_Day') {
      const n = Math.floor(num_(v));
      if (n < 1 || n > 12) throw new Error('عدد الحصص اليومية يجب أن يكون من 1 إلى 12');
      v = String(n);
    }
    saveSetting_(k, clean_(v));
  });
  return { success: true };
}

/* ====================== الوضع المخصص لعدد الحصص ====================== */
/**
 * op: enable (تفعيل؛ أول مرة نسخة من الوضع الافتراضي) / copy (نسخ الافتراضي من جديد) / clear (تفريغ حسابات المدرسين: الخطة والنصاب والجدول)
 *     / disable (إيقاف مع الاحتفاظ بالبيانات). تعمل دائماً من الوضع الافتراضي إلى المخصص.
 */
function customMode_(data) {
  const op = clean_(data.op);
  if (!{ enable: 1, copy: 1, clear: 1, disable: 1 }[op]) throw new Error('عملية غير معروفة');
  CUSTOM_ = false;
  if (op === 'disable') { saveSetting_('Custom_On', ''); return { success: true }; }
  const fresh = op === 'enable' && setting_('Custom_Init') !== '1';
  const doCopy = op === 'copy' || fresh, doClear = op === 'clear';
  if (doCopy || doClear) {
    const asg = doCopy ? readSheet_('Assignments').map(strip1_) : [];
    const tt = doCopy ? readSheet_('Timetable').map(strip1_) : [];
    const sets = {}; Object.keys(MODE_SETTINGS_).forEach(k => { sets[k] = setting_(k); });
    const teachers = readSheet_('Teachers');
    CUSTOM_ = true;
    writeAllRows_('Assignments', asg);
    writeAll_('Timetable', tt);
    teachers.forEach(t => updateRow_('Teachers', t._row, { Quota: doCopy ? t.Quota : '' }));
    Object.keys(sets).forEach(k => {
      const v = doCopy ? sets[k] : (k === 'Periods_Per_Day' ? setting_('Periods_Per_Day') || sets[k] : (k === 'Default_Quota' ? '0' : ''));
      saveSetting_(k, v);
    });
    CUSTOM_ = false;
  }
  saveSetting_('Custom_Init', '1');
  if (op === 'enable' || op === 'copy' || op === 'clear') saveSetting_('Custom_On', '1');
  return { success: true, copied: doCopy, cleared: doClear };
}
/**
 * تطبيق خطة المخصص على الافتراضي: كل خانة (فصل × مادة) في الافتراضي تصبح خطة المخصص،
 * ويُضاف إليها ما يزيد في الافتراضي: مواد غير موجودة في المخصص تبقى كما هي، والحصص الزائدة لمادة تُضاف لمعلميها في الافتراضي.
 * النصاب لا يتغير (يظهر من تجاوزه). preview = حساب فقط بدون حفظ.
 */
function customToDefault_(data) {
  const group = rows => {
    const g = {};
    rows.forEach(a => {
      const k = String(a.Class_ID) + '|' + String(a.Subject_ID), t = isVacant_(a) ? '' : String(a.Teacher_ID);
      const c = g[k] = g[k] || { cls: String(a.Class_ID), sub: String(a.Subject_ID), t: {}, order: [], md: 0 };
      if (c.t[t] === undefined) { c.t[t] = 0; c.order.push(t); }
      c.t[t] += Math.floor(num_(a.Periods));
      c.md = Math.max(c.md, Math.floor(num_(a.Max_Per_Day)));
    });
    return g;
  };
  CUSTOM_ = true;
  const X = group(readSheet_('Assignments'));
  CUSTOM_ = false;
  if (!Object.keys(X).length) throw new Error('خطة الوضع المخصص فارغة');
  const Dg = group(readSheet_('Assignments'));
  const cls = {}, sub = {}, tch = {};
  readSheet_('Classes').forEach(r => { cls[String(r.ID)] = r; });
  readSheet_('Subjects').forEach(r => { sub[String(r.ID)] = r; });
  readSheet_('Teachers').forEach(r => { tch[String(r.ID)] = 1; });
  const prep = [], touchedT = {};
  let changed = 0, kept = 0, extra = 0;
  Array.from(new Set(Object.keys(X).concat(Object.keys(Dg)))).forEach(k => {
    const x = X[k], d = Dg[k];
    const c = cls[(x || d).cls], s = sub[(x || d).sub];
    if (!c || !s) return;
    if (!x) { kept++; return; }               // مادة إضافية في الافتراضي فقط: تبقى كما هي
    const n = {};
    x.order.forEach(t => { n[t] = x.t[t]; });
    const sumX = x.order.reduce((a, t) => a + x.t[t], 0), sumD = d ? d.order.reduce((a, t) => a + d.t[t], 0) : 0;
    let rest = Math.max(0, sumD - sumX);
    if (rest && d) {
      // الحصص الزائدة لمعلمي الافتراضي الذين كانت حصصهم أكثر
      d.order.forEach(t => { const delta = d.t[t] - (x.t[t] || 0); if (rest && delta > 0) { const a = Math.min(delta, rest); n[t] = (n[t] || 0) + a; rest -= a; } });
      extra += Math.max(0, sumD - sumX);
    }
    const items = {};
    Object.keys(n).forEach(t => { if (t && n[t] > 0 && tch[t]) items[t] = n[t]; });
    const vac = (n[''] || 0) + Object.keys(n).filter(t => t && !tch[t]).reduce((a, t) => a + n[t], 0);
    const same = d && JSON.stringify(Object.keys(items).sort().map(t => t + ':' + items[t])) === JSON.stringify(d.order.filter(t => t && d.t[t]).sort().map(t => t + ':' + d.t[t])) && vac === (d.t[''] || 0);
    if (same) return;
    changed++;
    prep.push({ c, s, items, vac, md: x.md || (d ? d.md : 0) });
  });
  const res = { success: true, changed, kept, extra };
  if (data.preview) return res;
  writePlanCells_(prep, touchedT);
  const over = readSheet_('Teachers').filter(t => { const q = teacherQuota_(t); return q && teacherLoad_(t.ID) > q; }).map(t => t.Name);
  res.over = over;
  return res;
}
const strip1_ = r => { const o = Object.assign({}, r); delete o._row; return o; };
/** استبدال كل صفوف جدول غير كامل (حذف القديم وإضافة الجديد) */
function writeAllRows_(name, rows) {
  readSheet_(name).slice().reverse().forEach(r => deleteRow_(name, r));
  appendRows_(name, rows);
}

/* ====================== الاحتياط ====================== */
const WEEK_DAYS_ = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
/** أيام الدراسة من الإعدادات (نفس الافتراضي في الواجهة لو لم تُحفظ بعد) */
const DEFAULT_DAYS_ = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
function schoolDays_() { const d = parseJson_(setting_('Days'), []); return Array.isArray(d) && d.length ? d : DEFAULT_DAYS_; }
function dayIndexOf_(date) {
  const days = schoolDays_();
  return days.indexOf(WEEK_DAYS_[new Date(date + 'T12:00:00').getDay()]);
}
/** حفظ احتياط يوم كامل (يستبدل احتياط هذا اليوم) */
function saveSubstitutes_(data, user) {
  const date = dateKey_(requireField_(data.Date, 'اختر التاريخ'));
  const d = dayIndexOf_(date);
  if (d < 0) throw new Error('هذا اليوم ليس من أيام الدراسة');
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length > 300) throw new Error('عدد الحصص كبير جداً');
  const teachers = {}; readSheet_('Teachers').forEach(t => { teachers[String(t.ID)] = t; });
  const classes = {}; readSheet_('Classes').forEach(c => { classes[String(c.ID)] = c; });
  const busy = {}, cell = {};
  readSheet_('Timetable').forEach(t => {
    if (+t.Day !== d) return;
    busy[t.Teacher_ID + '|' + t.Period] = 1;
    cell[t.Class_ID + '|' + t.Period] = t;
  });
  // الغائبون: من حضور المعلمين لهذا اليوم + المعلمين الغائبين في هذا الاحتياط
  const absent = {};
  const att = readSheet_('Attendance').find(r => r.Kind === 'معلمين' && String(r.Date).slice(0, 10) === date);
  const rec = att ? parseJson_(att.Records, {}) : {};
  Object.keys(rec).forEach(id => { if (rec[id] === 'غ' || rec[id] === 'ع') absent[id] = 1; });
  items.forEach(it => { if (clean_(it.Absent_Teacher_ID)) absent[clean_(it.Absent_Teacher_ID)] = 1; });
  const seen = {}, now = new Date();
  const periods = ttLimits_().periods;
  const rows = items.filter(it => clean_(it.Sub_Teacher_ID)).map(it => {
    const p = Math.floor(num_(it.Period)), cls = clean_(it.Class_ID), sub = clean_(it.Sub_Teacher_ID), abs = clean_(it.Absent_Teacher_ID);
    if (!classes[cls]) throw new Error('الفصل غير موجود');
    if (p < 0 || p >= periods) throw new Error('رقم الحصة غير صحيح');
    if (!teachers[sub]) throw new Error('المعلم البديل غير موجود');
    if (sub === abs) throw new Error('المعلم البديل هو نفسه الغائب');
    const c = cell[cls + '|' + p];
    if (!c || clean_(c.Teacher_ID) !== abs) throw new Error('الجدول تغيّر: ' + classes[cls].Name + ' الحصة ' + (p + 1) + ' لم تعد مع المعلم الغائب. أعد فتح الاحتياط.');
    if (absent[sub]) throw new Error(teachers[sub].Name + ' غائب في هذا اليوم');
    if (busy[sub + '|' + p]) throw new Error(teachers[sub].Name + ' لديه حصة في الحصة ' + (p + 1));
    if (parseJson_(teachers[sub].Unavailable, []).indexOf(d + '-' + p) >= 0) throw new Error(teachers[sub].Name + ' غير متاح في الحصة ' + (p + 1));
    if (seen[sub + '|' + p]) throw new Error(teachers[sub].Name + ' مكرر في الحصة ' + (p + 1));
    if (seen[cls + '#' + p]) throw new Error('فصل مكرر في نفس الحصة');
    seen[sub + '|' + p] = seen[cls + '#' + p] = 1;
    return { ID: 'SBS-' + date + '-' + cls + '-' + p, Date: date, Day: d, Period: p, Class_ID: cls, Subject_ID: clean_(c.Subject_ID), Absent_Teacher_ID: abs, Sub_Teacher_ID: sub, User: user.username, Created_At: now };
  });
  readSheet_('Substitutes').filter(r => r.Date === date).forEach(r => deleteRow_('Substitutes', r));
  appendRows_('Substitutes', rows);
  return { success: true, count: rows.length };
}

/* ====================== إنذارات الغياب ====================== */
function issueWarnings_(data, user) {
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) throw new Error('لا يوجد طلاب');
  if (items.length > 500) throw new Error('الحد الأقصى 500 إنذار في المرة الواحدة');
  const year = clean_(setting_('Academic_Year')) || dateKey_(new Date()).slice(0, 4);
  const students = {}; readSheet_('Students').forEach(r => { students[String(r.ID)] = r; });
  const have = {}; readSheet_('Warnings').forEach(r => { have[r.ID] = 1; });
  const now = new Date(), date = dateKey_(data.Date || now);
  let added = 0;
  const rows = [];
  items.forEach(it => {
    const sid = clean_(it.Student_ID), lv = Math.floor(num_(it.Level));
    if (!students[sid]) throw new Error('الطالب غير موجود');
    if (lv < 1 || lv > 3) throw new Error('مستوى الإنذار من 1 إلى 3');
    const id = 'WRN-' + sid + '-' + year.replace(/[^\w-]/g, '_') + '-' + lv;
    if (have[id]) return;
    have[id] = 1; added++;
    rows.push({ ID: id, Date: date, Student_ID: sid, Level: lv, Absent_Days: Math.max(0, Math.floor(num_(it.Absent_Days))), Year: year, User: user.username, Created_At: now });
  });
  appendRows_('Warnings', rows);
  return { success: true, count: added, skipped: items.length - added };
}

/* ====================== الإشراف اليومي ====================== */
function saveDuties_(data) {
  const items = Array.isArray(data.items) ? data.items : [];
  const days = schoolDays_().length;
  const teachers = {}; readSheet_('Teachers').forEach(t => { teachers[String(t.ID)] = 1; });
  const seen = {};
  const rows = items.filter(it => clean_(it.Teacher_ID) && clean_(it.Place)).map((it, i) => {
    const d = Math.floor(num_(it.Day)), place = clean_(it.Place).slice(0, 60), tid = clean_(it.Teacher_ID);
    if (d < 0 || d >= days) throw new Error('يوم غير صحيح');
    if (!teachers[tid]) throw new Error('المعلم غير موجود');
    if (seen[d + '|' + tid]) throw new Error('المعلم له أكثر من مكان إشراف في نفس اليوم');
    seen[d + '|' + tid] = 1;
    return { ID: 'DTY-' + d + '-' + i, Day: d, Place: place, Teacher_ID: tid, Notes: clean_(it.Notes).slice(0, 100) };
  });
  writeAll_('Duties', rows);
  return { success: true, count: rows.length };
}

/* ====================== نقل الطالب وترحيل آخر العام ====================== */
function transferStudent_(data) {
  const row = findById_('Students', data.id);
  if (!row) throw new Error('الطالب غير موجود');
  if (data.undo) {
    updateRow_('Students', row._row, { Status: 'نشط', Transfer_To: '', Transfer_Date: '', Transfer_Reason: '' });
    return { success: true };
  }
  const to = requireField_(data.To, 'اكتب اسم المدرسة المنقول إليها');
  updateRow_('Students', row._row, { Status: 'منقول', Transfer_To: to.slice(0, 120), Transfer_Date: dateKey_(data.Date || new Date()), Transfer_Reason: clean_(data.Reason).slice(0, 200) });
  return { success: true };
}
/** items: [{ID, Class_ID}] نقل لفصل آخر، graduate: [ID] تخرج */
function promoteStudents_(data) {
  const items = Array.isArray(data.items) ? data.items : [], grads = Array.isArray(data.graduate) ? data.graduate.map(String) : [];
  if (!items.length && !grads.length) throw new Error('لا يوجد طلاب للترحيل');
  if (items.length + grads.length > 5000) throw new Error('عدد كبير جداً');
  const students = {}; readSheet_('Students').forEach(r => { students[String(r.ID)] = r; });
  const classes = {}; readSheet_('Classes').forEach(c => { classes[String(c.ID)] = { grade: clean_(c.Grade) }; });
  // كل عنصر: لفصل محدد (Class_ID) أو للصف التالي بدون فصل (Grade) ليتم توزيعه لاحقاً
  items.forEach(it => {
    const r = students[String(it.ID)];
    if (!r) throw new Error('الطالب غير موجود');
    if (clean_(it.Class_ID) ? !classes[String(it.Class_ID)] : !gradeName_(it.Grade)) throw new Error(clean_(it.Class_ID) ? 'الفصل غير موجود' : 'الصف غير محدد');
  });
  grads.forEach(id => { if (!students[id]) throw new Error('الطالب غير موجود'); });
  items.forEach(it => {
    const r = students[String(it.ID)];
    if (clean_(it.Class_ID)) { if (String(r.Class_ID) !== String(it.Class_ID)) updateRow_('Students', r._row, { Class_ID: String(it.Class_ID), Grade: classes[String(it.Class_ID)].grade }); }
    else updateRow_('Students', r._row, { Class_ID: '', Grade: gradeName_(it.Grade) });
  });
  grads.forEach(id => updateRow_('Students', students[id]._row, { Status: 'متخرج' }));
  return { success: true, moved: items.length, graduated: grads.length };
}


/* ====================== النماذج والمراسلات ====================== */
/** أقسام النماذج (الأسماء والأيقونات في forms.js) وأنواع خانات الإدخال */
const FORM_CATS_ = { students: 1, parents: 1, staff: 1, admin: 1, certs: 1, custom: 1 };
const FORM_FIELD_TYPES_ = { text: 1, textarea: 1, date: 1, time: 1, number: 1, select: 1 };
/** خيارات شكل الصفحة: القيم المسموحة لكل خيار (fs = حجم الخط من/إلى) */
const FORM_OPTS_ = {
  orient: ['portrait', 'landscape'], size: ['A4', 'A5'], font: ['amiri', 'cairo', 'readex'], target: ['none', 'student', 'teacher'],
  frame: ['none', 'line', 'double', 'cert'], hs: ['auto', 'official', 'modern'], head: [0, 1], num: [0, 1], foot: [0, 1], fs: [11, 22]
};
const FORM_BODY_MAX_ = 60000, LETTER_DATA_MAX_ = 40000, LOGO_MAX_ = 160000;
const LETTER_KINDS_ = { out: 'الصادر', 'in': 'الوارد' };
/**
 * حماية إضافية للنصوص المنسقة (الواجهة تنظفها قبل الحفظ وعند كل عرض):
 * لا سكربتات ولا عناصر إدخال أو تضمين، ولا أحداث أو روابط سكربت داخل الوسوم.
 */
function safeHtml_(html, what) {
  const s = String(html || '');
  if (/<\s*\/?\s*(script|iframe|frame|frameset|object|embed|applet|style|link|meta|base|form|input|button|textarea|select|option|svg|math|template|audio|video|source|img|picture|canvas)\b/i.test(s)
    || /<[^>]*\son[a-z]+\s*=/i.test(s) || /<[^>]*(javascript|vbscript|data)\s*:/i.test(s) || /<[^>]*(expression\s*\(|url\s*\(|@import)/i.test(s)) {
    throw new Error((what || 'النص') + ' يحتوي على عناصر غير مسموحة');
  }
  return s;
}
/** خانات الإدخال في نموذج المدرسة: [{k مفتاح، l الاسم، t النوع، o اختيارات القائمة، d القيمة المبدئية}] */
function formFields_(v) {
  const arr = Array.isArray(v) ? v : parseJson_(v, []);
  if (!Array.isArray(arr) || arr.length > 40) throw new Error('خانات النموذج غير صحيحة');
  const seen = {};
  return arr.map(f => {
    const k = clean_(f && f.k);
    if (!/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(k) || seen[k]) throw new Error('خانات النموذج غير صحيحة');
    seen[k] = 1;
    const t = FORM_FIELD_TYPES_[clean_(f.t)] ? clean_(f.t) : 'text';
    const o = { k: k, l: requireField_(f.l, 'اكتب اسم كل خانة إدخال').slice(0, 60), t: t };
    if (t === 'select') o.o = (Array.isArray(f.o) ? f.o : []).map(x => clean_(x).slice(0, 60)).filter(Boolean).slice(0, 20);
    if (clean_(f.d)) o.d = clean_(f.d).slice(0, 300);
    return o;
  });
}
function formOptions_(v) {
  const m = v && typeof v === 'object' ? v : parseJson_(v, {}), out = {};
  Object.keys(FORM_OPTS_).forEach(k => {
    if (!m || m[k] === undefined || m[k] === '' || m[k] === null) return;
    const allowed = FORM_OPTS_[k];
    if (k === 'fs') { const n = Math.round(num_(m[k])); if (n >= allowed[0] && n <= allowed[1]) out[k] = n; return; }
    const val = typeof allowed[0] === 'number' ? (m[k] === true || m[k] === 1 || m[k] === '1' ? 1 : 0) : clean_(m[k]);
    if (allowed.indexOf(val) >= 0) out[k] = val;
  });
  return out;
}
/** نسخة المدرسة من نموذج جاهز (Base) أو نموذج جديد. لكل نموذج جاهز نسخة واحدة فقط. */
function saveForm_(data, user) {
  const name = requireField_(data.Name, 'اكتب اسم النموذج').slice(0, 120);
  const body = safeHtml_(requireField_(data.Body, 'النموذج فارغ'), 'نص النموذج');
  if (body.length > FORM_BODY_MAX_) throw new Error('النموذج طويل جداً (الحد ' + Math.round(FORM_BODY_MAX_ / 1000) + ' ألف حرف)');
  const base = clean_(data.Base);
  if (base && !/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(base)) throw new Error('نموذج غير صحيح');
  const fields = formFields_(data.Fields), opts = formOptions_(data.Options);
  const obj = {
    Name: name, Category: FORM_CATS_[clean_(data.Category)] ? clean_(data.Category) : 'custom', Base: base, Body: body,
    Fields: fields.length ? JSON.stringify(fields) : '', Options: Object.keys(opts).length ? JSON.stringify(opts) : '',
    User: user.username, Updated_At: new Date()
  };
  const rows = readSheet_('Forms'), id = clean_(data.ID);
  let row = id ? rows.find(r => String(r.ID) === id) : null;
  if (id && !row) throw new Error('النموذج غير موجود');
  if (!row && base) row = rows.find(r => String(r.Base) === base);
  if (row) { updateRow_('Forms', row._row, obj); return { success: true, id: row.ID }; }
  if (rows.length >= 300) throw new Error('الحد الأقصى 300 نموذج محفوظ');
  const nid = newId_('FRM');
  appendObj_('Forms', Object.assign({ ID: nid, Created_At: new Date() }, obj));
  return { success: true, id: nid };
}
/** العام الدراسي للترقيم: من الإعدادات، وإلا من تاريخ المستند (العام يبدأ في أغسطس) */
function letterYear_(date) {
  const y = clean_(setting_('Academic_Year'));
  if (y) return y.slice(0, 20);
  const d = new Date(dateKey_(date) + 'T12:00:00Z'), yr = d.getUTCFullYear();
  return d.getUTCMonth() >= 7 ? yr + '/' + (yr + 1) : (yr - 1) + '/' + yr;
}
function letterNo_(v) {
  const n = Number(clean_(v));
  if (!(Number.isInteger(n) && n >= 1 && n <= 999999)) throw new Error('رقم القيد يجب أن يكون رقماً صحيحاً موجباً');
  return n;
}
/** بيانات المستند لإعادة طباعته: {inputs, body?, ...} */
function letterData_(v) {
  if (v === undefined || v === null || v === '') return '';
  const o = typeof v === 'object' ? v : parseJson_(v, null);
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('بيانات المستند غير صحيحة');
  const s = JSON.stringify(o);
  if (s.length > LETTER_DATA_MAX_) throw new Error('المستند كبير جداً للحفظ في السجل — قلّل النص المضاف');
  safeHtml_(s, 'المستند');
  return s;
}
/** حقول القيد القابلة للتعديل (الموضوع إلزامي عند الإنشاء) */
function letterFields_(it, create) {
  const o = {};
  if (create || it.Subject !== undefined) o.Subject = requireField_(it.Subject, 'اكتب موضوع المستند').slice(0, 200);
  if (it.Party !== undefined) o.Party = clean_(it.Party).slice(0, 150);
  if (it.Ext_Ref !== undefined) o.Ext_Ref = clean_(it.Ext_Ref).slice(0, 60);
  if (it.Ref !== undefined) { const r = clean_(it.Ref); if (r && !/^[ST]:[A-Za-z0-9_-]{1,60}$/.test(r)) throw new Error('مرجع غير صحيح'); o.Ref = r; }
  if (it.Form_ID !== undefined) { const f = clean_(it.Form_ID); if (f && !/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(f)) throw new Error('نموذج غير صحيح'); o.Form_ID = f; }
  if (it.Data !== undefined) o.Data = letterData_(it.Data);
  if (it.Notes !== undefined) o.Notes = clean_(it.Notes).slice(0, 500);
  return o;
}
/**
 * قيد في سجل الصادر أو الوارد (أو عدة مستندات مرة واحدة: items).
 * الرقم مسلسل لكل (نوع × عام دراسي). No في كل عنصر = الرقم المقترح من الجهاز (المطبوع على الورقة):
 * يُستخدم لو كان متاحاً، وإلا يأخذ المستند أول رقم متاح ويرجع renumbered برسالة للمستخدم.
 * strict = الرقم مكتوب يدوياً: لو مستخدم نرفض بدلاً من تغييره. وبـ ID = تعديل قيد موجود.
 */
function saveLetter_(data, user) {
  const rows = readSheet_('Letters');
  if (clean_(data.ID)) {
    const row = rows.find(r => String(r.ID) === clean_(data.ID));
    if (!row) throw new Error('القيد غير موجود');
    const o = letterFields_(data, false);
    if (data.Date !== undefined && clean_(data.Date)) o.Date = dateKey_(data.Date);
    if (data.No !== undefined && clean_(data.No) !== '') {
      const no = letterNo_(data.No);
      if (no !== num_(row.No) && rows.some(r => r.ID !== row.ID && r.Kind === row.Kind && String(r.Year) === String(row.Year) && num_(r.No) === no)) {
        throw new Error('الرقم ' + no + ' مستخدم في سجل ' + LETTER_KINDS_[row.Kind] + ' لهذا العام');
      }
      o.No = no;
    }
    updateRow_('Letters', row._row, o);
    return { success: true, id: row.ID, no: o.No || num_(row.No) };
  }
  const kind = clean_(data.Kind);
  if (!LETTER_KINDS_[kind]) throw new Error('نوع القيد غير صحيح');
  const items = Array.isArray(data.items) ? data.items : [data];
  if (!items.length || items.length > 300) throw new Error('عدد المستندات في المرة الواحدة من 1 إلى 300');
  const date = dateKey_(data.Date || new Date()), year = letterYear_(date);
  const used = {};
  rows.forEach(r => { if (r.Kind === kind && String(r.Year) === year) used[num_(r.No)] = 1; });
  let next = 1;
  const free = () => { while (used[next]) next++; return next; };
  const moved = [];
  const out = items.map(it => {
    const fields = letterFields_(it, true);
    let no = it.No !== undefined && clean_(it.No) !== '' ? letterNo_(it.No) : 0;
    if (no && used[no]) {
      if (data.strict) throw new Error('الرقم ' + no + ' مستخدم في سجل ' + LETTER_KINDS_[kind] + ' لهذا العام');
      moved.push([no, free(), fields.Subject]);
      no = 0;
    }
    if (!no) no = free();
    used[no] = 1;
    return Object.assign({ ID: newId_(kind === 'out' ? 'OUT' : 'INC'), Kind: kind, No: no, Year: year, Date: date, Subject: '', Party: '', Ext_Ref: '', Ref: '', Form_ID: '', Data: '', Notes: '', User: user.username, Created_At: new Date() }, fields);
  });
  appendRows_('Letters', out);
  const res = { success: true, ids: out.map(r => r.ID), nos: out.map(r => r.No), id: out[0].ID, no: out[0].No, year: year };
  if (moved.length) {
    res.renumbered = moved.slice(0, 5).map(m => 'رقم ' + LETTER_KINDS_[kind] + ' ' + m[0] + ' كان مستخدماً، فسُجّل «' + m[2] + '» برقم ' + m[1]).join('، ') +
      (moved.length > 5 ? ' و' + (moved.length - 5) + ' غيرها' : '') + ' — صحّح الرقم على الورقة المطبوعة.';
  }
  return res;
}
/** الترويسة: {style: official|modern|plain, lines: سطور بدل السطور التلقائية، foot: تذييل الصفحة، color: لون} */
const FORM_HEAD_COLORS_ = ['#0f172a', '#1e3a8a', '#312e81', '#065f46', '#7f1d1d', '#713f12'];
function formHead_(v) {
  const m = v && typeof v === 'object' ? v : parseJson_(v, {}), out = {};
  if (!m || typeof m !== 'object') return '';
  if (['official', 'modern', 'plain'].indexOf(clean_(m.style)) >= 0) out.style = clean_(m.style);
  const lines = (Array.isArray(m.lines) ? m.lines : String(m.lines || '').split('\n')).map(x => clean_(x).slice(0, 100)).filter(Boolean).slice(0, 5);
  if (lines.length) out.lines = lines;
  if (clean_(m.foot)) out.foot = clean_(m.foot).slice(0, 200);
  if (FORM_HEAD_COLORS_.indexOf(clean_(m.color)) >= 0) out.color = clean_(m.color);
  return Object.keys(out).length ? JSON.stringify(out) : '';
}


/* ====================== الكنترول: امتحانات نصف العام وآخر العام والدور الثاني ====================== */
const CTL_SESSIONS_ = { mid: 'امتحان نصف العام', final: 'امتحان آخر العام', second: 'امتحان الدور الثاني' };
const ctlYear_ = y => clean_(y) || clean_(setting_('Academic_Year')) || String(new Date().getFullYear());
const ctlYearKey_ = y => ctlYear_(y).replace(/[^0-9A-Za-z؀-ۿ]+/g, '-');
/** ترم الامتحان: نصف العام = أول ترم، آخر العام والدور الثاني = آخر ترم */
function ctlTerm_(session) { const t = terms_(); return session === 'mid' ? t[0] || '' : t[t.length - 1] || ''; }
function ctlId_(year, session, grade) { return 'CTL_' + ctlYearKey_(year) + '_' + session + '_' + clean_(grade).replace(/\s+/g, '-'); }
function ctlExamId_(year, session, subjectId, classId) { return ['CTX', ctlYearKey_(year), session, subjectId, classId || 'none'].join('_'); }
function ctlArgs_(data) {
  const session = clean_(data.Session);
  if (!CTL_SESSIONS_[session]) throw new Error('اختر الامتحان (نصف العام / آخر العام / الدور الثاني)');
  const grade = gradeName_(data.Grade);
  if (!grade) throw new Error('اختر الصف الدراسي');
  const year = ctlYear_(data.Year);
  return { session, grade, year, id: ctlId_(year, session, grade) };
}
/** صفوف درجات امتحان الكنترول لمادة (كل الفصول) */
function ctlExams_(year, session, subjectId) {
  const pre = ['CTX', ctlYearKey_(year), session, subjectId, ''].join('_');
  return readSheet_('Exams').filter(x => String(x.ID).indexOf(pre) === 0);
}
/** الصف الدراسي لكل فصل ولكل طالب (المادة الواحدة قد تختلف نهايتها من صف لآخر) */
function ctlGrades_() {
  const cls = {}; readSheet_('Classes').forEach(c => { cls[String(c.ID)] = clean_(c.Grade); });
  const st = {}; readSheet_('Students').forEach(x => { st[String(x.ID)] = x.Class_ID && cls[String(x.Class_ID)] !== undefined ? cls[String(x.Class_ID)] : clean_(x.Grade); });
  return { cls, st };
}

/** إعداد الكنترول: المواد والدرجات، أرقام الجلوس واللجان، الاعتماد */
function saveControl_(data, user) {
  const a = ctlArgs_(data);
  const row = findById_('Control', a.id);
  const locked = row && clean_(row.Locked);
  const obj = { User: user.username, Updated_At: new Date() };
  if (data.Locked !== undefined) {
    if (user.role !== 'admin') throw new Error('اعتماد النتيجة أو إلغاؤه للمدير فقط');
    obj.Locked = data.Locked ? dateKey_(new Date()) : '';
  } else if (locked) throw new Error('النتيجة معتمدة — ألغِ الاعتماد أولاً للتعديل');
  if (data.Subjects !== undefined) {
    const list = parseJson_(data.Subjects, []);
    if (!Array.isArray(list)) throw new Error('المواد غير صحيحة');
    const known = {}; readSheet_('Subjects').forEach(sb => { known[String(sb.ID)] = sb.Name; });
    const seen = {}, G = ctlGrades_();
    const out = list.map(x => {
      const id = clean_(x.id);
      if (!known[id]) throw new Error('مادة غير موجودة');
      if (seen[id]) throw new Error('المادة "' + known[id] + '" مكررة');
      seen[id] = 1;
      const max = num_(x.max), pass = num_(x.pass);
      if (!(max > 0) || max > 1000) throw new Error('النهاية العظمى لمادة "' + known[id] + '" غير صحيحة');
      if (pass < 0 || pass > max) throw new Error('النهاية الصغرى لمادة "' + known[id] + '" يجب أن تكون بين 0 و ' + max);
      // لا تقل النهاية العظمى عن درجات مرصودة لطلاب هذا الصف (ودرجات الدور الثاني تتبع مواد آخر العام)
      [a.session].concat(a.session === 'final' ? ['second'] : []).forEach(ss => ctlExams_(a.year, ss, id).forEach(ex => {
        const sc = parseJson_(ex.Scores, {});
        if (Object.keys(sc).some(k => G.st[k] === a.grade && sc[k] !== 'غ' && num_(sc[k]) > max)) throw new Error('توجد درجات في "' + known[id] + '"' + (ss === 'second' ? ' (الدور الثاني)' : '') + ' أكبر من ' + max);
        if (G.cls[String(ex.Class_ID)] === a.grade) updateRow_('Exams', ex._row, { Max_Score: max, Pass_Score: pass });
      }));
      return { id, max, pass, total: x.total === 0 || x.total === false || x.total === '0' ? 0 : 1, date: clean_(x.date).slice(0, 10), time: clean_(x.time).slice(0, 40) };
    });
    obj.Subjects = JSON.stringify(out);
  }
  if (data.Seats !== undefined) {
    const seats = parseJson_(data.Seats, {});
    const ids = {}; readSheet_('Students').forEach(st => { ids[String(st.ID)] = 1; });
    const used = {};
    Object.keys(seats).forEach(sid => {
      const v = seats[sid], seat = Math.floor(num_(v[0])), com = Math.floor(num_(v[1]));
      if (!ids[sid]) throw new Error('طالب غير موجود في أرقام الجلوس');
      if (!(seat > 0) || !(com > 0)) throw new Error('رقم جلوس أو لجنة غير صحيح');
      if (used[seat]) throw new Error('رقم الجلوس ' + seat + ' مكرر');
      used[seat] = 1;
      seats[sid] = [seat, com];
    });
    obj.Seats = JSON.stringify(seats);
  }
  if (data.Committees !== undefined) obj.Committees = JSON.stringify(parseJson_(data.Committees, {}));
  if (data.Combine !== undefined) obj.Combine = data.Combine ? '1' : '';
  if (row) updateRow_('Control', row._row, obj);
  else appendObj_('Control', Object.assign({ ID: a.id, Year: a.year, Session: a.session, Grade: a.grade, Subjects: '[]', Seats: '{}', Committees: '{}', Combine: '', Locked: '' }, obj));
  return { success: true, id: a.id };
}

/**
 * رصد درجات الكنترول: Scores = {subjectId: {studentId: درجة أو "غ" أو "" للمسح}}.
 * الدرجات تُحفظ في Exams لكل فصل (فتظهر أيضاً في شهادة الطالب وتقييماته).
 */
function saveControlScores_(data, user) {
  const a = ctlArgs_(data);
  const row = findById_('Control', a.id);
  // الدور الثاني: مواده ونهاياتها من إعداد آخر العام
  const cfgRow = a.session === 'second' ? findById_('Control', ctlId_(a.year, 'final', a.grade)) : row;
  if (!cfgRow) throw new Error('أعد مواد ' + CTL_SESSIONS_[a.session === 'second' ? 'final' : a.session] + ' لـ ' + a.grade + ' أولاً');
  if (row && clean_(row.Locked)) throw new Error('النتيجة معتمدة — لا يمكن تعديل الدرجات');
  const subs = {}; parseJson_(cfgRow.Subjects, []).forEach(x => { subs[x.id] = x; });
  const input = parseJson_(data.Scores, {});
  const students = {}; readSheet_('Students').forEach(st => { students[String(st.ID)] = st; });
  const G = ctlGrades_();
  const now = new Date();
  let count = 0;
  Object.keys(input).forEach(subId => {
    const cfg = subs[subId];
    if (!cfg) throw new Error('المادة ليست ضمن مواد الامتحان');
    const exams = ctlExams_(a.year, a.session, subId);
    const byId = {}; exams.forEach(x => { byId[String(x.ID)] = { row: x, scores: parseJson_(x.Scores, {}), changed: false }; });
    Object.keys(input[subId] || {}).forEach(sid => {
      const st = students[sid];
      if (!st) throw new Error('طالب غير موجود');
      let v = clean_(input[subId][sid]);
      if (v === 'غائب') v = 'غ';
      if (v !== '' && v !== 'غ') {
        const n = Number(digits_(v));
        if (isNaN(n) || n < 0 || n > cfg.max) throw new Error('درجة "' + v + '" غير صحيحة للطالب ' + st.Name + ' (من 0 إلى ' + cfg.max + ' أو غ)');
        v = Math.round(n * 100) / 100;
      }
      const target = ctlExamId_(a.year, a.session, subId, clean_(st.Class_ID));
      // الطالب له درجة واحدة في المادة: نحذفها من أي فصل آخر (لو اتنقل)
      Object.keys(byId).forEach(id => { const e = byId[id]; if (id !== target && e.scores[sid] !== undefined) { delete e.scores[sid]; e.changed = true; } });
      if (!byId[target]) {
        if (v === '') return;
        byId[target] = { row: null, scores: {}, changed: true, classId: clean_(st.Class_ID) };
      }
      const e = byId[target];
      if (v === '') { if (e.scores[sid] !== undefined) { delete e.scores[sid]; e.changed = true; } }
      else if (e.scores[sid] !== v) { e.scores[sid] = v; e.changed = true; }
      count++;
    });
    Object.keys(byId).forEach(id => {
      const e = byId[id];
      if (!e.changed) return;
      // صف فصل في صف دراسي آخر (طالب اتنقل): تُحذف درجته فقط وتبقى نهايات ذلك الصف
      if (e.row) updateRow_('Exams', e.row._row, Object.assign({ Scores: JSON.stringify(e.scores), User: user.username }, G.cls[String(e.row.Class_ID)] === a.grade ? { Max_Score: cfg.max, Pass_Score: cfg.pass } : {}));
      else appendObj_('Exams', { ID: id, Name: CTL_SESSIONS_[a.session], Term: ctlTerm_(a.session), Class_ID: e.classId, Subject_ID: subId, Date: dateKey_(now),
        Max_Score: cfg.max, Pass_Score: cfg.pass, Scores: JSON.stringify(e.scores), User: user.username, Created_At: now, Category: 'امتحان' });
    });
  });
  return { success: true, count: count };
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

const api = { ACTIONS: Object.keys(FB_ACTIONS_), dayPlan: dayPlan_, PAGES, LEVEL_NAMES, ROLE_PERMS, cleanPerms: cleanPerms_, can: can_, userPerms: userPerms_, permSheets: permSheets_, IMPORT_PAGE: IMPORT_PAGE_, CTL_SESSIONS: CTL_SESSIONS_, EXAM_CATEGORIES, INACTIVE, IMPORT_SECTIONS: IMPORT_SECTIONS_, IMPORT_ROLES: IMPORT_ROLES_, run: fbRun_, norm: fbNorm_, ciRules, ciInside, ciLateMin, ciEarlyMin, ciClock, ciTime, ciApproveCodes, geoDist, hmMin: hmMin_, CI_LEAVES: CI_LEAVES_, FORM_OPTS: FORM_OPTS_, FORM_HEAD_COLORS: FORM_HEAD_COLORS_, LOGO_MAX: LOGO_MAX_, SHEETS: SHEETS, KEY_COLS: KEY_COLS, FULL_SHEETS: FULL_SHEETS, DATED_SHEETS: DATED_SHEETS, PERMS: PERMS, ROLES: ROLES, ATT_CODES: ATT_CODES, clean: clean_, gradeName: gradeName_, gradeNo: gradeNo_, nidInfo: nidInfo_ };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.SchoolEngine = api;
})(typeof self !== 'undefined' ? self : this);
