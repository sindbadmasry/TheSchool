// اختبار منطق التطبيق (engine.js) مباشرة بدون Firebase: node tests/engine.test.js
const assert = require('assert');
const E = require('../engine.js');

/** قاعدة بيانات في الذاكرة: العملية الناجحة تُعتمد كلها، والفاشلة لا تغيّر شيئاً (مثل معاملة Firestore) */
let db = {
  Settings: [
    { Key: 'School_Name', Value: 'مدرستي' },
    { Key: 'Days', Value: JSON.stringify(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']) },
    { Key: 'Periods_Per_Day', Value: '7' }, { Key: 'Absence_Alert', Value: '5' }, { Key: 'Terms', Value: 'الترم الأول,الترم الثاني' }
  ]
};
const run = (user, action, data) => {
  try {
    const out = E.run(action, data, user, db);
    db = JSON.parse(JSON.stringify(out.mem));
    return Object.assign({ success: true }, out.result, { touched: out.touched });
  } catch (e) { return { success: false, error: e.message }; }
};
const ok = r => { assert(r.success, JSON.stringify(r)); return r; };
const fail = (r, re) => { assert(!r.success, 'expected failure: ' + JSON.stringify(r)); if (re) assert(re.test(r.error), r.error); };
const ADMIN = { username: 'admin', role: 'admin', teacherId: '' };
const STAFF = { username: 's1', role: 'staff', teacherId: '' };
const A = (action, data) => run(ADMIN, action, data);
const S = (action, data) => run(STAFF, action, data);

fail(A('notAnAction', {}), /غير معروف/);
ok(A('loadDemoData'));
fail(A('loadDemoData'), /فارغة/);
assert.strictEqual(db.Classes.length, 6); assert.strictEqual(db.Teachers.length, 12); assert.strictEqual(db.Students.length, 72);
assert(db.Teachers[0].Phone.startsWith('0'), 'teacher phone keeps leading zero');
assert(db.Students[0].Guardian_Phone.startsWith('011'), 'guardian phone keeps leading zero');

// طالب جديد
const cls = db.Classes[0].ID;
ok(A('saveStudent', { Name: 'طالب اختبار', Class_ID: cls, Guardian_Phone: '01001234567', Birth_Date: '2015-03-04' }));
const st = db.Students.find(s => s.Name === 'طالب اختبار');
assert.strictEqual(st.Guardian_Phone, '01001234567'); assert.strictEqual(st.Birth_Date, '2015-03-04'); assert.strictEqual(st.Code, '73');
assert(typeof st.Created_At === 'string' && st.Created_At.includes('T'), 'Created_At as ISO');

// استيراد سريع
assert.strictEqual(ok(A('importStudents', { Class_ID: cls, rows: [{ Name: 'أ' }, { Name: 'ب', Guardian_Phone: '0122' }, { Name: '' }] })).count, 2);

// الحضور: إنشاء ثم تعديل نفس اليوم (نفس الصف)
ok(A('saveAttendance', { Date: '2026-11-29', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'غ', x: 'zz' } }));
const r2 = ok(A('saveAttendance', { Date: '2026-11-29', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ت' } }));
assert.deepStrictEqual(Object.keys(r2.touched), ['Attendance']);
let att = db.Attendance.filter(r => r.Class_ID === cls);
assert.strictEqual(att.length, 1);
assert.deepStrictEqual(JSON.parse(att[0].Records), { [st.ID]: 'ت' });
assert.strictEqual(att[0].Late, 1); assert.strictEqual(att[0].Present, 15);

// هروب وخروج بإذن: يُحسبان حضوراً لليوم مع عدّ منفصل، والهروب غير مسموح في حضور المعلمين
const others = db.Students.filter(s => s.Class_ID === cls && s.ID !== st.ID);
ok(A('saveAttendance', { Date: '2026-11-28', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ه', [others[0].ID]: 'إ', [others[1].ID]: 'غ' } }));
let a2 = db.Attendance.find(r => r.ID === 'ATT-2026-11-28-' + cls);
assert.strictEqual(a2.Escaped, 1); assert.strictEqual(a2.Permitted, 1); assert.strictEqual(a2.Absent, 1); assert.strictEqual(a2.Present, 14);
const tch = db.Teachers.slice(0, 2).map(t => t.ID);
ok(A('saveAttendance', { Date: '2026-11-28', Kind: 'معلمين', Records: { [tch[0]]: 'ه', [tch[1]]: 'إ' } }));
a2 = db.Attendance.find(r => r.Kind === 'معلمين' && r.Date === '2026-11-28');
assert.deepStrictEqual(JSON.parse(a2.Records), { [tch[1]]: 'إ' }); assert.strictEqual(a2.Escaped, 0); assert.strictEqual(a2.Permitted, 1);

// الجدول
const asg = db.Assignments.filter(a => a.Class_ID === cls);
ok(A('saveTimetable', { rows: [{ Class_ID: cls, Day: 0, Period: 0, Subject_ID: asg[0].Subject_ID, Teacher_ID: asg[0].Teacher_ID, Assignment_ID: asg[0].ID, Locked: true }] }));
fail(A('saveTimetable', { rows: [{ Class_ID: cls, Day: 0, Period: 0 }, { Class_ID: cls, Day: 0, Period: 0 }] }), /نفس الوقت/);
assert.strictEqual(db.Timetable.length, 1); assert.strictEqual(db.Timetable[0].Locked, 'نعم');
ok(A('saveTimetable', { rows: [] }));
assert.strictEqual(db.Timetable.length, 0);

// الدرجات
const ex = ok(A('saveExam', { Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Term: 'الترم الأول' }));
fail(A('saveExam', { ID: ex.id, Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Scores: { [st.ID]: 25 } }), /غير صحيحة/);
ok(A('saveExam', { ID: ex.id, Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Scores: { [st.ID]: 17.5, other: 'غ' } }));
assert.deepStrictEqual(JSON.parse(db.Exams[0].Scores), { [st.ID]: 17.5, other: 'غ' });

// المالية والحذف المحمي
ok(A('saveFeePayment', { Student_ID: st.ID, Amount: 1000, Date: '2026-11-01' }));
fail(A('deleteStudent', { id: st.ID }), /مدفوعات/);
fail(A('deleteClass', { id: cls }), /طلاب/);

// الصلاحيات
const T = (action, data) => run({ username: 't1', role: 'teacher', teacherId: db.Teachers[0].ID }, action, data);
ok(T('saveAttendance', { Date: '2026-11-30', Kind: 'طلاب', Class_ID: cls, Records: {} }));
fail(T('saveAttendance', { Date: '2026-11-30', Kind: 'معلمين', Records: {} }), /حضور المعلمين/);
fail(T('saveStudent', { Name: 'x', Class_ID: cls }), /صلاحية/);
fail(T('saveTimetable', { rows: [] }), /صلاحية/);
ok(S('saveFeePayment', { Student_ID: st.ID, Amount: 50 }));
fail(S('deleteFeePayment', { id: 'x' }), /صلاحية/);

// الإعدادات
fail(A('saveSettings', { values: { Periods_Per_Day: 20 } }), /12/);
ok(A('saveSettings', { values: { Days: ['السبت', 'الأحد'], Periods_Per_Day: '6', School_Name: 'مدرسة النور', Hack: 'x' } }));
assert.strictEqual(db.Settings.find(s => s.Key === 'Periods_Per_Day').Value, '6');
assert(!db.Settings.find(s => s.Key === 'Hack'));

// الاستيراد من Excel
fail(A('bulkImport', {}), /لا يحتوي/);
fail(A('bulkImport', { students: [{ _row: 4, Name: 'س', Class: 'فصل غير موجود' }] }), /الطلاب - صف 4: الفصل "فصل غير موجود" غير موجود/);
fail(A('bulkImport', { classes: [{ _row: 2, Name: 'س', Homeroom: 'مجهول' }] }), /رائد الفصل/);
const imp2 = ok(A('bulkImport', {
  subjects: [{ _row: 2, Name: 'لغة عربية' }, { _row: 3, Name: 'فلسفة' }, { _row: 4, Name: 'فلسفة' }],
  teachers: [{ _row: 2, Name: 'معلم جديد', Phone: '01234567890', Max_Per_Day: 5 }, { _row: 3, Name: 'أحمد محمود', Phone: '01111111111' }],
  classes: [{ _row: 2, Name: 'رابع أ', Grade: 'الصف الرابع', Homeroom: 'معلم جديد' }, { _row: 3, Name: 'الأول أ', Room: '999' }],
  students: [
    { _row: 2, Name: 'طالب مستورد', Class: 'رابع أ', Gender: 'بنت', Guardian_Phone: '01022223333', Birth_Date: '2016-01-02' },
    { _row: 3, Code: '73', Name: 'طالب اختبار معدل', Class: 'رابع أ' },
    { _row: 4, Name: 'طالب بكود خاص', Code: '2026001', Class: 'الأول أ' }
  ]
}));
assert.deepStrictEqual(imp2.result, { subjects: { added: 1, updated: 1 }, teachers: { added: 1, updated: 1 }, classes: { added: 1, updated: 1 }, students: { added: 2, updated: 1 } });
const newT = db.Teachers.find(t => t.Name === 'معلم جديد');
assert.strictEqual(newT.Phone, '01234567890'); assert.strictEqual(Number(newT.Max_Per_Day), 5);
assert.strictEqual(db.Teachers.find(t => t.Name === 'أحمد محمود').Phone, '01111111111');
const c4 = db.Classes.find(c => c.Name === 'رابع أ');
assert.strictEqual(c4.Homeroom_Teacher_ID, newT.ID);
assert.strictEqual(db.Classes.find(c => c.Name === 'الأول أ').Room, '999');
const moved = db.Students.find(s => s.Code === '73');
assert.strictEqual(moved.Name, 'طالب اختبار معدل'); assert.strictEqual(moved.Class_ID, c4.ID);
assert.strictEqual(moved.Guardian_Phone, '01001234567', 'empty cell keeps old value');
const ns = db.Students.find(s => s.Name === 'طالب مستورد');
assert.strictEqual(ns.Gender, 'أنثى'); assert.strictEqual(ns.Guardian_Phone, '01022223333'); assert.strictEqual(ns.Birth_Date, '2016-01-02');
assert(db.Students.find(s => s.Code === '2026001'));
fail(S('bulkImport', { subjects: [{ Name: 'x' }] }), /للمدير فقط/);
ok(S('bulkImport', { students: [{ _row: 2, Name: 'طالب الموظف', Class: 'رابع أ' }] }));
fail(T('bulkImport', { students: [{ Name: 'x', Class: 'رابع أ' }] }), /صلاحية/);
// الاستيراد الفاشل لا يكتب شيئاً
const nSub = db.Subjects.length;
fail(A('bulkImport', { subjects: [{ _row: 2, Name: 'مادة جزئية' }], teachers: [{ _row: 2, Name: '' }] }), /اسم المعلم/);
assert.strictEqual(db.Subjects.length, nSub);

// استيراد كل شيء: خطة الحصص، بنود الرسوم، الدرجات، الحضور، المدفوعات، المصروفات
{
  const cA = db.Classes.find(c => c.Name === 'رابع أ');
  const sub = db.Subjects.find(x => x.Name === 'فلسفة'), sub2 = db.Subjects.find(x => x.Name === 'لغة عربية');
  const studs = db.Students.filter(s => s.Class_ID === cA.ID);
  const [s1, s2] = studs;
  const payload = {
    assignments: [
      { _row: 2, Class: 'رابع أ', Subject: 'فلسفة', Teacher: 'معلم جديد', Periods: 3, Max_Per_Day: '' },
      { _row: 3, Class: 'رابع أ', Subject: 'لغة عربية', Teacher: 'معلم جديد', Periods: 0 },
      { _row: 4, Class: 'رابع أ', Subject: 'مادة مجهولة', Teacher: 'معلم جديد', Periods: 2 }
    ],
    feePlans: [{ _row: 2, Name: 'مصروفات دراسية', Grade: 'الصف الرابع', Amount: 5000 }, { _row: 3, Name: 'باص', Amount: 'x' }],
    exams: [
      { _row: 2, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Date: '2026-11-20', Max_Score: 20, Code: s1.Code, Score: 18 },
      { _row: 3, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Student: s2.Name, Score: 'غ' },
      { _row: 4, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Student: s2.Name, Score: 25 },
      { _row: 5, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Code: '999999', Score: 5 },
      { _row: 6, Exam: 'بدون نهائية', Class: 'رابع أ', Subject: 'لغة عربية', Code: s1.Code, Score: 5 }
    ],
    attendance: [
      { _row: 2, Date: '2026-11-25', Class: 'رابع أ', Code: s1.Code, Status: 'غائب' },
      { _row: 3, Date: '2026-11-25', Class: 'رابع أ', Name: s2.Name, Status: 'هروب' },
      { _row: 4, Date: '2026-11-25', Class: 'المعلمين', Name: 'معلم جديد', Status: 'خروج بإذن' },
      { _row: 5, Date: '2026-11-25', Class: 'المعلمين', Name: 'معلم جديد', Status: 'هروب' },
      { _row: 6, Date: '25/11/2026', Class: 'رابع أ', Code: s1.Code, Status: 'غائب' },
      { _row: 7, Date: '2026-11-25', Class: 'رابع أ', Code: s1.Code, Status: 'نائم' }
    ],
    payments: [
      { _row: 2, Date: '2026-11-03', Code: s1.Code, Amount: 300, Receipt: '1001' },
      { _row: 3, Date: '2026-11-03', Student: s2.Name, Class: 'رابع أ', Amount: 200 },
      { _row: 4, Date: '2026-11-03', Student: 'مجهول', Amount: 200 }
    ],
    expenses: [{ _row: 2, Date: '2026-11-04', Description: 'صيانة', Amount: 700, Category: 'صيانة' }, { _row: 3, Date: '2026-11-04', Description: '', Amount: 1 }]
  };
  // بدون معاينة: أول صف خاطئ يوقف كل شيء ولا يكتب أي شيء
  const before = JSON.stringify(db);
  fail(A('bulkImport', payload), /خطة الحصص - صف 3: عدد الحصص/);
  assert.strictEqual(JSON.stringify(db), before);
  // المعاينة: الأخطاء لكل صف بدون إيقاف، ولا تُعتمد (الواجهة لا ترسلها للخادم)
  const pv = E.run('bulkImport', Object.assign({ preview: true }, payload), ADMIN, db);
  const er = pv.result.errors;
  const rowsOf = k => (er[k] || []).map(e => e._row);
  assert.deepStrictEqual(rowsOf('assignments'), [3, 4]);
  assert.deepStrictEqual(rowsOf('feePlans'), [3]);
  assert.deepStrictEqual(rowsOf('exams'), [4, 5, 6]);
  assert(/أكبر|غير صحيحة/.test(er.exams[0].msg) && /غير موجود/.test(er.exams[1].msg) && /الدرجة النهائية/.test(er.exams[2].msg), JSON.stringify(er.exams));
  assert.deepStrictEqual(rowsOf('attendance'), [5, 6, 7]);
  assert.deepStrictEqual(rowsOf('payments'), [4]);
  assert.deepStrictEqual(rowsOf('expenses'), [3]);
  assert.deepStrictEqual(pv.result.result.exams, { added: 1, updated: 0, note: '2 درجة' });
  // الاستيراد الفعلي بالصفوف السليمة فقط
  const bad = {};
  Object.keys(er).forEach(k => { bad[k] = new Set(er[k].map(e => e._row)); });
  const good = {};
  Object.keys(payload).forEach(k => { good[k] = payload[k].filter(r => !(bad[k] && bad[k].has(r._row))); });
  const r = ok(A('bulkImport', good)).result;
  assert.deepStrictEqual(r.assignments, { added: 1, updated: 0 });
  assert.deepStrictEqual(r.exams, { added: 1, updated: 0, note: '2 درجة' });
  assert.deepStrictEqual(r.attendance, { added: 2, updated: 0, note: '3 حالة' });
  assert.deepStrictEqual(r.payments, { added: 2, updated: 0 });
  const asgN = db.Assignments.find(x => x.Class_ID === cA.ID && x.Subject_ID === sub.ID);
  assert.strictEqual(asgN.Periods, 3);
  assert(db.FeePlans.find(x => x.Name === 'مصروفات دراسية' && x.Amount === 5000));
  const exN = db.Exams.find(x => x.Name === 'شهر نوفمبر');
  assert.deepStrictEqual(JSON.parse(exN.Scores), { [s1.ID]: 18, [s2.ID]: 'غ' });
  assert.strictEqual(exN.Pass_Score, 10); assert.strictEqual(exN.Date, '2026-11-20');
  const at = db.Attendance.find(x => x.ID === 'ATT-2026-11-25-' + cA.ID);
  assert.deepStrictEqual(JSON.parse(at.Records), { [s1.ID]: 'غ', [s2.ID]: 'ه' });
  assert.strictEqual(at.Absent, 1); assert.strictEqual(at.Escaped, 1);
  assert(db.Attendance.find(x => x.ID === 'ATT-2026-11-25-TEACHERS').Permitted === 1);
  assert(db.FeePayments.find(x => x.ID === 'RCP-1001' && x.Amount === 300));
  assert(db.Expenses.find(x => x.Description === 'صيانة'));
  // إعادة رفع نفس الملف: الدرجات والحضور تحديث، والمدفوعات والمصروفات لا تتكرر
  const r2 = ok(A('bulkImport', good)).result;
  assert.deepStrictEqual(r2.exams, { added: 0, updated: 1, note: '2 درجة' });
  assert.deepStrictEqual(r2.attendance, { added: 0, updated: 2, note: '3 حالة' });
  assert.deepStrictEqual(r2.payments, { added: 0, updated: 0, skipped: 2 });
  assert.deepStrictEqual(r2.expenses, { added: 0, updated: 0, skipped: 1 });
  // درجات إضافية لامتحان موجود تُدمج، والحاضر في ملف الحضور يمسح الغياب
  ok(A('bulkImport', { exams: [{ _row: 2, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Student: s2.Name, Score: 12 }],
    attendance: [{ _row: 2, Date: '2026-11-25', Class: 'رابع أ', Code: s1.Code, Status: 'حاضر' }] }));
  assert.deepStrictEqual(JSON.parse(db.Exams.find(x => x.ID === exN.ID).Scores), { [s1.ID]: 18, [s2.ID]: 12 });
  assert.deepStrictEqual(JSON.parse(db.Attendance.find(x => x.ID === at.ID).Records), { [s2.ID]: 'ه' });
  // الصلاحيات: المعلم الدرجات والحضور فقط (بدون حضور المعلمين)، والموظف بدون خطة الحصص وبنود الرسوم
  ok(T('bulkImport', { exams: [{ _row: 2, Exam: 'شهر نوفمبر', Class: 'رابع أ', Subject: 'فلسفة', Term: 'الترم الأول', Code: s1.Code, Score: 19 }] }));
  fail(T('bulkImport', { attendance: [{ _row: 2, Date: '2026-11-26', Class: 'المعلمين', Name: 'معلم جديد', Status: 'غائب' }] }), /حضور المعلمين/);
  fail(T('bulkImport', { payments: payload.payments }), /صلاحية استيراد المدفوعات/);
  fail(S('bulkImport', { assignments: good.assignments, feePlans: good.feePlans }), /متاح للمدير فقط/);
  ok(S('bulkImport', { expenses: [{ _row: 2, Date: '2026-11-05', Description: 'أدوات', Amount: 90 }] }));
}

// رقم الإيصال من الجهاز: إعادة الإرسال لا تكرر الدفعة
const pay = { ID: 'RCP-ABC123XYZ', Date: '2026-12-02', Student_ID: st.ID, Amount: 150 };
const n0 = db.FeePayments.length;
assert.strictEqual(ok(A('saveFeePayment', pay)).id, 'RCP-ABC123XYZ');
assert(ok(A('saveFeePayment', pay)).duplicate, 'same receipt id -> duplicate');
assert.strictEqual(db.FeePayments.length, n0 + 1);
fail(A('saveFeePayment', Object.assign({}, pay, { ID: 'BAD id' })), /رقم غير صالح/);
assert.strictEqual(ok(A('saveExpense', { ID: 'EXP-QQ1234', Date: '2026-12-02', Description: 'كهرباء', Amount: 50 })).id, 'EXP-QQ1234');
assert(ok(A('saveExpense', { ID: 'EXP-QQ1234', Date: '2026-12-02', Description: 'كهرباء', Amount: 50 })).duplicate);

// مصروفات المدرسة الحكومية: سدد / لم يسدد / معفي بسبب إلزامي، مرتبطة بالعام الدراسي
ok(A('saveSettings', { values: { Academic_Year: '2026/2027', Fees_Mode: 'gov' } }));
fail(A('saveSettings', { values: { Fees_Mode: 'x' } }), /نظام المصروفات/);
ok(A('saveSettings', { values: { Governorate: 'الجيزة', Edu_Admin: 'الهرم', Principal_Name: 'أ/ سعيد' } }));
assert.deepStrictEqual(['Governorate', 'Edu_Admin', 'Principal_Name'].map(k => (db.Settings.find(r => r.Key === k) || {}).Value), ['الجيزة', 'الهرم', 'أ/ سعيد']);
fail(A('setFeeStatus', { ids: [st.ID], status: 'معفي' }), /سبب الإعفاء/);
fail(A('setFeeStatus', { ids: [st.ID], status: 'نص' }), /الحالة/);
fail(A('setFeeStatus', { ids: ['nope'], status: 'سدد' }), /غير موجود/);
ok(S('setFeeStatus', { ids: [st.ID], status: 'معفي', note: 'يتيم' }));
let stR = db.Students.find(s => s.ID === st.ID);
assert.deepStrictEqual([stR.Fee_Status, stR.Fee_Note, stR.Fee_Year], ['معفي', 'يتيم', '2026/2027']);
const oth = db.Students.filter(s => s.Class_ID === cls && s.ID !== st.ID).map(s => s.ID);
assert.strictEqual(ok(S('setFeeStatus', { ids: oth, status: 'سدد', note: 'يُتجاهل' })).count, oth.length);
assert(oth.every(id => { const r = db.Students.find(s => s.ID === id); return r.Fee_Status === 'سدد' && r.Fee_Note === ''; }));
fail(run({ username: 't1', role: 'teacher', teacherId: db.Teachers[0].ID }, 'setFeeStatus', { ids: [st.ID], status: 'سدد' }));
// الاستيراد من Excel بالحالة والسبب
fail(A('bulkImport', { students: [{ _row: 2, Name: stR.Name, Code: stR.Code, Class: db.Classes[0].Name, Fee_Status: 'معفي' }] }));
ok(A('bulkImport', { students: [{ _row: 2, Name: stR.Name, Code: stR.Code, Class: db.Classes[0].Name, Fee_Status: 'سدد' }] }));
stR = db.Students.find(s => s.ID === st.ID);
assert.deepStrictEqual([stR.Fee_Status, stR.Fee_Note], ['سدد', '']);

// ===== الاحتياط =====
{
  const T = (a, d) => run({ username: 't1', role: 'teacher', teacherId: db.Teachers[0].ID }, a, d);
  ok(A('saveSettings', { values: { Days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'] } }));
  // جدول بسيط من بنود الخطة الفعلية (المحرك يطابق الخانات مع الخطة): الأحد (0) الحصة 0 لفصلين بمعلمين مختلفين
  const a0 = db.Assignments.find(x => x.Teacher_ID);
  const a1 = db.Assignments.find(x => x.Teacher_ID && x.Class_ID !== a0.Class_ID && x.Teacher_ID !== a0.Teacher_ID);
  const [TA, TB] = [a0.Teacher_ID, a1.Teacher_ID];
  const [TC, TD] = db.Teachers.map(t => t.ID).filter(id => id !== TA && id !== TB);
  ok(A('saveTimetable', { rows: [
    { Class_ID: a0.Class_ID, Day: 0, Period: 0, Subject_ID: a0.Subject_ID, Teacher_ID: TA, Assignment_ID: a0.ID },
    { Class_ID: a1.Class_ID, Day: 0, Period: 0, Subject_ID: a1.Subject_ID, Teacher_ID: TB, Assignment_ID: a1.ID }] }));
  assert.strictEqual(db.Timetable.length, 2);
  const sun = '2026-11-29'; // أحد
  const item = { Period: 0, Class_ID: a0.Class_ID, Subject_ID: a0.Subject_ID, Absent_Teacher_ID: TA };
  fail(S('saveSubstitutes', { Date: sun, items: [Object.assign({}, item, { Sub_Teacher_ID: TB })] }), /لديه حصة/);
  fail(S('saveSubstitutes', { Date: sun, items: [Object.assign({}, item, { Sub_Teacher_ID: TA })] }), /نفسه الغائب/);
  fail(S('saveSubstitutes', { Date: '2026-11-27', items: [] }), /ليس من أيام الدراسة/); // جمعة
  fail(T('saveSubstitutes', { Date: sun, items: [] }), /صلاحية/);
  ok(S('saveSubstitutes', { Date: sun, items: [Object.assign({}, item, { Sub_Teacher_ID: TC })] }));
  assert.strictEqual(db.Substitutes.length, 1);
  assert.deepStrictEqual([db.Substitutes[0].Sub_Teacher_ID, db.Substitutes[0].Day, db.Substitutes[0].Date], [TC, 0, sun]);
  // إعادة الحفظ تستبدل احتياط اليوم
  ok(S('saveSubstitutes', { Date: sun, items: [Object.assign({}, item, { Sub_Teacher_ID: TD })] }));
  assert.strictEqual(db.Substitutes.length, 1); assert.strictEqual(db.Substitutes[0].Sub_Teacher_ID, TD);
  ok(S('saveSubstitutes', { Date: sun, items: [] }));
  assert.strictEqual(db.Substitutes.length, 0);
  // البديل الغائب (من حضور المعلمين أو غائب آخر في نفس اليوم) / غير المتاح / الجدول تغيّر → رفض
  const sub = x => Object.assign({}, item, { Sub_Teacher_ID: x });
  ok(A('saveAttendance', { Date: sun, Kind: 'معلمين', Records: JSON.stringify({ [TC]: 'غ' }) }));
  fail(S('saveSubstitutes', { Date: sun, items: [sub(TC)] }), /غائب/);
  fail(S('saveSubstitutes', { Date: sun, items: [sub(TD), { Period: 0, Class_ID: a1.Class_ID, Subject_ID: a1.Subject_ID, Absent_Teacher_ID: TB, Sub_Teacher_ID: TA }] }), /غائب/);
  const tdRow = db.Teachers.find(t => t.ID === TD);
  ok(A('saveTeacher', Object.assign({}, tdRow, { Unavailable: ['0-0'] })));
  fail(S('saveSubstitutes', { Date: sun, items: [sub(TD)] }), /غير متاح/);
  ok(A('saveTeacher', Object.assign({}, db.Teachers.find(t => t.ID === TD), { Unavailable: [] })));
  fail(S('saveSubstitutes', { Date: sun, items: [Object.assign(sub(TD), { Period: 3 })] }), /الجدول تغيّر/);
  fail(S('saveSubstitutes', { Date: sun, items: [Object.assign(sub(TD), { Absent_Teacher_ID: TB })] }), /المعلم البديل هو نفسه|الجدول تغيّر/);
  const okSub = ok(S('saveSubstitutes', { Date: sun, items: [Object.assign(sub(TD), { Subject_ID: 'WRONG' })] }));
  assert.strictEqual(okSub.count, 1); assert.strictEqual(db.Substitutes[0].Subject_ID, a0.Subject_ID, 'subject from timetable');
  ok(S('saveSubstitutes', { Date: sun, items: [] }));
  // بدون إعداد الأيام: نفس الأيام الافتراضية في الواجهة (الأحد..الخميس)
  const daysRow = db.Settings.find(r => r.Key === 'Days'); const keepDays = daysRow.Value; daysRow.Value = '';
  ok(S('saveSubstitutes', { Date: sun, items: [] }));
  daysRow.Value = keepDays;

  // ===== الإنذارات =====
  const sid = db.Students[1].ID;
  fail(S('issueWarnings', { items: [{ Student_ID: sid, Level: 4 }] }), /من 1 إلى 3/);
  assert.strictEqual(ok(S('issueWarnings', { items: [{ Student_ID: sid, Level: 1, Absent_Days: 6 }] })).count, 1);
  const again = ok(S('issueWarnings', { items: [{ Student_ID: sid, Level: 1, Absent_Days: 7 }, { Student_ID: sid, Level: 2, Absent_Days: 11 }] }));
  assert.deepStrictEqual([again.count, again.skipped, db.Warnings.length], [1, 1, 2]);
  fail(T('issueWarnings', { items: [{ Student_ID: sid, Level: 3 }] }), /صلاحية/);
  ok(A('saveSettings', { values: { Warn_Levels: '3, 6 ,9' } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Warn_Levels').Value, '3,6,9');
  fail(A('saveSettings', { values: { Warn_Levels: '9,3' } }), /تصاعدية/);

  // ===== الإشراف =====
  ok(S('saveDuties', { items: [{ Day: 0, Place: 'الفسحة', Teacher_ID: db.Teachers[0].ID }, { Day: 0, Place: 'الطابور', Teacher_ID: db.Teachers[1].ID }] }));
  assert.strictEqual(db.Duties.length, 2);
  fail(S('saveDuties', { items: [{ Day: 0, Place: 'أ', Teacher_ID: db.Teachers[0].ID }, { Day: 0, Place: 'ب', Teacher_ID: db.Teachers[0].ID }] }), /أكثر من مكان/);
  fail(S('saveDuties', { items: [{ Day: 9, Place: 'أ', Teacher_ID: db.Teachers[0].ID }] }), /يوم/);

  // ===== أنواع التقييم والأوزان والنصاب =====
  const ex2 = ok(A('saveExam', { Name: 'سلوك', Category: 'مواظبة وسلوك', Class_ID: cls, Subject_ID: db.Subjects[0].ID, Date: '2026-11-01', Max_Score: 10, Term: 'الترم الأول' }));
  assert.strictEqual(db.Exams.find(x => x.ID === ex2.id).Category, 'مواظبة وسلوك');
  fail(A('saveExam', { Name: 'x', Category: 'نوع غريب', Class_ID: cls, Subject_ID: db.Subjects[0].ID, Max_Score: 10 }), /نوع التقييم/);
  ok(A('saveSettings', { values: { Grade_Weights: { 'امتحان': 60, 'أعمال سنة': 30, 'مواظبة وسلوك': 10, 'شفوي': 0 }, Default_Quota: 24 } }));
  assert.deepStrictEqual(JSON.parse(db.Settings.find(r => r.Key === 'Grade_Weights').Value), { 'امتحان': 60, 'أعمال سنة': 30, 'مواظبة وسلوك': 10 });
  fail(A('saveSettings', { values: { Grade_Weights: { 'امتحان': 160 } } }), /أوزان/);
  const t0 = db.Teachers[0];
  ok(A('saveTeacher', { ID: t0.ID, Name: t0.Name, Quota: 18 }));
  assert.strictEqual(db.Teachers.find(t => t.ID === t0.ID).Quota, 18);

  // ===== النقل والترحيل =====
  const mv = db.Students[2];
  fail(S('transferStudent', { id: mv.ID }), /المدرسة المنقول إليها/);
  ok(S('transferStudent', { id: mv.ID, To: 'مدرسة النور', Reason: 'تغيير السكن', Date: '2026-12-01' }));
  let r = db.Students.find(x => x.ID === mv.ID);
  assert.deepStrictEqual([r.Status, r.Transfer_To, r.Transfer_Date], ['منقول', 'مدرسة النور', '2026-12-01']);
  ok(S('transferStudent', { id: mv.ID, undo: true }));
  assert.strictEqual(db.Students.find(x => x.ID === mv.ID).Status, 'نشط');
  const p1 = db.Students.filter(x => x.Class_ID === db.Classes[0].ID).slice(0, 2);
  fail(S('promoteStudents', { items: [{ ID: p1[0].ID, Class_ID: db.Classes[2].ID }] }), /صلاحية/);
  const pr = ok(A('promoteStudents', { items: [{ ID: p1[0].ID, Class_ID: db.Classes[2].ID }], graduate: [p1[1].ID] }));
  assert.deepStrictEqual([pr.moved, pr.graduated], [1, 1]);
  assert.strictEqual(db.Students.find(x => x.ID === p1[0].ID).Class_ID, db.Classes[2].ID);
  assert.strictEqual(db.Students.find(x => x.ID === p1[1].ID).Status, 'متخرج');
}

// الحذف يسجّل المحذوف
const del = ok(A('deleteAttendance', { id: 'ATT-2026-11-28-' + cls }));
assert.deepStrictEqual(Object.keys(del.touched.Attendance.deleted), ['ATT-2026-11-28-' + cls]);
assert(!db.Attendance.find(r => r.ID === 'ATT-2026-11-28-' + cls));
// ====== الصف من رقم + الرقم القومي + التوزيع التلقائي على الفصول ======
{
  assert.strictEqual(E.gradeName('1'), 'الصف الأول'); assert.strictEqual(E.gradeName('٦'), 'الصف السادس');
  assert.strictEqual(E.gradeName('الصف الثالث الابتدائي'), 'الصف الثالث'); assert.strictEqual(E.gradeName('أولى'), 'الصف الأول');
  const nid = (i, male) => '3190101' + '01' + String(i).padStart(3, '0') + (male ? '1' : '2') + '1';
  assert.deepStrictEqual(E.nidInfo(nid(5, true)), { id: nid(5, true), gender: 'ذكر', birth: '2019-01-01' });
  assert.strictEqual(E.nidInfo(nid(5, false)).gender, 'أنثى');
  assert.strictEqual(E.nidInfo('31913010101231'), null);
  db = { Settings: db.Settings };
  const boysN = ['احمد', 'ادم', 'اسد', 'امير', 'اياد', 'ايمن', 'باسم', 'حسن', 'خالد', 'زياد', 'سيف', 'عمر', 'كريم', 'مازن', 'محمد', 'محمود', 'مصطفى', 'نور', 'هشام', 'وليد', 'ياسر', 'يوسف', 'يحيى', 'يونس'];
  const girlsN = ['اسراء', 'اسماء', 'آلاء', 'امال', 'اميره', 'امينة', 'انغام', 'بسمة', 'تاله', 'جنات', 'جنه', 'جنى', 'جودي', 'حلا', 'دينا', 'رنا', 'سما', 'شهد', 'فرح'];
  const rows = [];
  boysN.forEach((n, i) => rows.push({ _row: rows.length + 2, Code: String(510000000 + rows.length), Name: n + ' محمد', National_ID: nid(i, true), Grade: '1' }));
  girlsN.forEach((n, i) => rows.push({ _row: rows.length + 2, Code: String(510000000 + rows.length), Name: n + ' علي', National_ID: nid(100 + i, false), Grade: '١' }));
  rows.push({ _row: 99, Name: 'طالب ثاني', Grade: 'الثاني', Gender: 'ذكر' });
  // معاينة: رقم قومي خاطئ ومكرر وصف ناقص
  const pv = E.run('bulkImport', { preview: true, students: rows.concat([{ _row: 100, Name: 'خطأ', National_ID: '123', Grade: '1' }, { _row: 101, Name: 'مكرر', National_ID: nid(0, true), Grade: '1' }, { _row: 102, Name: 'بدون صف' }]) }, ADMIN, db).result; // المعاينة لا تُحفظ
  assert.deepStrictEqual(pv.errors.students.map(e => e._row).sort(), [100, 101, 102]);
  const im = ok(A('bulkImport', { students: rows }));
  assert.deepStrictEqual(im.result.students, { added: 44, updated: 0 });
  const g1 = db.Students.filter(x => x.Grade === 'الصف الأول');
  assert.strictEqual(g1.length, 43); assert(g1.every(x => !x.Class_ID));
  assert.strictEqual(g1.filter(x => x.Gender === 'ذكر').length, 24);
  assert.strictEqual(db.Students.find(x => x.Name === 'احمد محمد').Birth_Date, '2019-01-01');
  assert.strictEqual(db.Students.find(x => x.Name === 'احمد محمد').Code, '510000000');
  // إعادة الاستيراد: تحديث بالرقم القومي وليس تكراراً
  assert.deepStrictEqual(ok(A('bulkImport', { students: rows.slice(0, 3).map(r => Object.assign({}, r, { Name: r.Name + ' حسن', Code: '' })) })).result.students, { added: 0, updated: 3 });
  fail(S('distributeStudents', { grade: '1', mixed: 2 }), /صلاحية/);
  fail(A('distributeStudents', { grade: '1' }), /عدد الفصول/);
  fail(A('distributeStudents', { grade: '5', mixed: 1 }), /لا يوجد طلاب/);
  fail(A('distributeStudents', { grade: '1', boys: 2 }), /البنات ولا يوجد فصل/);
  // مشترك: فصلان متساويان وكل فصل فيه بنين وبنات بالتساوي
  const d1 = ok(A('distributeStudents', { grade: '1', mixed: 2 }));
  assert.deepStrictEqual(d1.classes.map(c => [c.name, c.mode, c.total, c.boys, c.girls]), [['1/1', 'مشترك', 22, 12, 10], ['1/2', 'مشترك', 21, 12, 9]]);
  assert.strictEqual(db.Classes.length, 2); assert(db.Classes.every(c => c.Grade === 'الصف الأول'));
  const c1 = db.Classes.find(c => c.Name === '1/1').ID;
  assert.strictEqual(db.Students.filter(x => x.Class_ID === c1).length, 22);
  // الترتيب الأبجدي موزع بالتناوب: الأول للفصل الأول والثاني للفصل الثاني
  assert.strictEqual(db.Students.find(x => x.Name.startsWith('احمد')).Class_ID, c1);
  assert.notStrictEqual(db.Students.find(x => x.Name.startsWith('ادم')).Class_ID, c1);
  // بنين وبنات منفصلين: نفس الفصول يعاد استخدامها
  const d2 = ok(A('distributeStudents', { grade: 'الصف الأول', boys: 1, girls: 1 }));
  assert.deepStrictEqual(d2.classes.map(c => [c.name, c.mode, c.total, c.created]), [['1/1', 'بنين', 24, false], ['1/2', 'بنات', 19, false]]);
  assert(db.Students.filter(x => x.Class_ID === c1).every(x => x.Gender === 'ذكر'));
  // ثلاثة فصول (بنين + بنات + مشترك): يُنشأ فصل ثالث والأحجام متقاربة
  const d3 = ok(A('distributeStudents', { grade: '1', boys: 1, girls: 1, mixed: 1 }));
  assert.deepStrictEqual(d3.classes.map(c => [c.name, c.mode, c.created]), [['1/1', 'بنين', false], ['1/2', 'بنات', false], ['1/3', 'مشترك', true]]);
  assert(d3.classes.every(c => c.total >= 14 && c.total <= 15), JSON.stringify(d3.classes));
  assert.strictEqual(d3.classes[2].boys + d3.classes[2].girls, d3.classes[2].total);
  // تقليل العدد: الفصل الزائد يبقى فارغاً ويُذكر
  const d4 = ok(A('distributeStudents', { grade: '1', mixed: 2 }));
  assert.deepStrictEqual(d4.extra, ['1/3']);
  assert.strictEqual(db.Students.filter(x => x.Class_ID === db.Classes.find(c => c.Name === '1/3').ID).length, 0);
  // طالب بدون نوع: الفصول المنفصلة مرفوضة والمشتركة مقبولة
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'بدون نوع', Grade: '1' }] }));
  fail(A('distributeStudents', { grade: '1', boys: 1, girls: 1 }), /بدون نوع/);
  ok(A('distributeStudents', { grade: '1', mixed: 2 }));
  // الصف الثاني مستقل
  assert.strictEqual(ok(A('distributeStudents', { grade: '2', mixed: 1 })).classes[0].name, '2/1');
  // الطالب المضاف يدوياً يأخذ صف فصله، والرقم القومي لا يتكرر
  ok(A('saveStudent', { Name: 'يدوي', Class_ID: c1, National_ID: nid(500, false) }));
  const man = db.Students.find(x => x.Name === 'يدوي');
  assert.deepStrictEqual([man.Grade, man.Gender, man.Birth_Date], ['الصف الأول', 'أنثى', '2019-01-01']);
  fail(A('saveStudent', { Name: 'مكرر', Class_ID: c1, National_ID: nid(500, false) }), /مسجل لطالب آخر/);
  fail(A('saveStudent', { Name: 'خطأ', Class_ID: c1, National_ID: '999' }), /غير صحيح/);
}

// ===== مراجعة الاستيراد والفصل والترم والترحيل =====
{
  db = { Settings: [{ Key: 'Terms', Value: 'الترم الأول,الترم الثاني' }, { Key: 'Current_Term', Value: 'الترم الثاني' }] };
  // معاينة بدون اعتماد التغييرات
  const P = d => E.run('bulkImport', Object.assign({ preview: true }, d), ADMIN, db).result;
  const nid = (i, male) => '3190101' + '01' + String(i).padStart(3, '0') + (male ? '1' : '2') + '1';
  // 1) طالبان بنفس الاسم في نفس الصف بدون رقم قومي: طالبان منفصلان + تنبيه
  let p = P({ students: [{ _row: 2, Name: 'محمد أحمد علي', Grade: '1' }, { _row: 3, Name: 'محمد أحمد علي', Grade: '1' }] });
  assert.strictEqual(p.result.students.added, 2); assert.strictEqual(p.warnings.students.length, 2);
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'محمد أحمد علي', Grade: '1' }, { _row: 3, Name: 'محمد أحمد علي', Grade: '1' }] }));
  assert.strictEqual(db.Students.length, 2);
  // إعادة الاستيراد بنفس الاسم أصبحت غامضة: خطأ يطلب الكود أو الرقم القومي
  p = P({ students: [{ _row: 2, Name: 'محمد احمد علي', Grade: '1' }] });
  assert(/اكتب الكود أو الرقم القومي/.test(p.errors.students[0].msg), JSON.stringify(p.errors));
  // 2) الهمزات والتاء المربوطة: أحمد = احمد (تحديث لا تكرار)
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'أحمد محمود عطية', Grade: 'الصف الأول' }] }));
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'احمد  محمود عطيه', Grade: '1', Guardian_Phone: '01000000001' }] }));
  assert.strictEqual(db.Students.filter(s => s.Name.includes('محمود')).length, 1);
  // طالب بالاسم لكن له رقم قومي مختلف عن الموجود: طالب جديد وليس تحديثاً
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'سارة علي', Grade: '1', National_ID: nid(1, false) }] }));
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'ساره علي', Grade: '1', National_ID: nid(2, false) }] }));
  assert.strictEqual(db.Students.filter(s => s.Name.includes('علي') && s.National_ID).length, 2);
  // 3) النوع المكتوب عكس الرقم القومي: يُعتمد الرقم القومي مع تنبيه
  p = P({ students: [{ _row: 2, Name: 'منى', Grade: '1', Gender: 'ذكر', National_ID: nid(3, false) }] });
  assert(/عكس الرقم القومي/.test(p.warnings.students[0].msg));
  // 4) الفصل بالأرقام العربي ونوع الفصل من Excel
  ok(A('bulkImport', { classes: [{ _row: 2, Name: '1/1', Grade: '1', Gender_Mode: 'مختلط' }, { _row: 3, Name: '1/2', Grade: '1', Gender_Mode: 'بنات' }] }));
  assert.deepStrictEqual(db.Classes.map(c => c.Gender_Mode), ['مشترك', 'بنات']);
  fail(A('bulkImport', { classes: [{ _row: 2, Name: '1/3', Gender_Mode: 'xx' }] }), /نوع الفصل/);
  ok(A('bulkImport', { students: [{ _row: 2, Name: 'طالب الفصل', Class: '١ / ١', Grade: '2' }] }));
  const c11 = db.Classes.find(c => c.Name === '1/1').ID, c12 = db.Classes.find(c => c.Name === '1/2').ID;
  assert.strictEqual(db.Students.find(s => s.Name === 'طالب الفصل').Class_ID, c11);
  // 5) بند رسوم بصف "1" = الصف الأول
  ok(A('bulkImport', { feePlans: [{ _row: 2, Name: 'مصروفات', Grade: '1', Amount: '500' }] }));
  ok(A('saveFeePlan', { Name: 'كتب', Grade: '٢', Amount: 100 }));
  assert.deepStrictEqual(db.FeePlans.map(f => f.Grade), ['الصف الأول', 'الصف الثاني']);
  // 6) طالب بدون فصل: يتعدل ويتحفظ بالصف، والنوع من الرقم القومي
  const un = db.Students.find(s => s.Name === 'أحمد محمود عطية' || s.Name === 'احمد  محمود عطيه' || s.Name.includes('محمود'));
  ok(A('saveStudent', Object.assign({}, un, { Class_ID: '', National_ID: nid(4, true), Gender: 'أنثى', Notes: 'تعديل' })));
  const un2 = db.Students.find(s => s.ID === un.ID);
  assert.deepStrictEqual([un2.Class_ID, un2.Grade, un2.Gender, un2.Notes], ['', 'الصف الأول', 'ذكر', 'تعديل']);
  fail(A('saveStudent', { Name: 'بلا صف' }), /الفصل أو الصف/);
  ok(A('saveStudent', { Name: 'جديد بالصف', Grade: '3' }));
  assert.strictEqual(db.Students.find(s => s.Name === 'جديد بالصف').Grade, 'الصف الثالث');
  // 7) الترم: "1" / "الفصل الدراسي الأول" ← الترم الأول، فارغ ← الترم الحالي، غير معروف ← خطأ
  ok(A('saveSubject', { Name: 'عربي' }));
  const sub = db.Subjects[0].ID;
  ok(A('saveExam', { Name: 'شهر', Term: 'الفصل الدراسي الأول', Class_ID: c11, Subject_ID: sub, Max_Score: 20, Pass_Score: 10 }));
  ok(A('saveExam', { Name: 'شهر2', Term: '', Class_ID: c11, Subject_ID: sub, Max_Score: 20, Pass_Score: 10 }));
  assert.deepStrictEqual(db.Exams.map(x => x.Term), ['الترم الأول', 'الترم الثاني']);
  fail(A('saveExam', { Name: 'x', Term: 'الصيفي', Class_ID: c11, Subject_ID: sub, Max_Score: 20, Pass_Score: 10 }), /غير موجود — المتاح/);
  p = P({ exams: [{ _row: 2, Exam: 'شهر', Class: '1/1', Subject: 'عربي', Term: 'الترم 1', Code: '', Student: 'طالب الفصل', Score: '15' },
    { _row: 3, Exam: 'شهر', Class: '1/1', Subject: 'عربي', Term: 'الثالث', Student: 'طالب الفصل', Score: '15' }] });
  assert.strictEqual(p.result.exams.updated, 1); assert(/الترم "الثالث"/.test(p.errors.exams[0].msg));
  // 8) الترحيل للصف التالي بدون فصل
  const st = db.Students.find(s => s.Name === 'طالب الفصل');
  ok(A('promoteStudents', { items: [{ ID: st.ID, Grade: 'الصف الثاني' }] }));
  const st2 = db.Students.find(s => s.ID === st.ID);
  assert.deepStrictEqual([st2.Class_ID, st2.Grade], ['', 'الصف الثاني']);
  fail(A('promoteStudents', { items: [{ ID: st.ID }] }), /الصف غير محدد/);
  void c12;
}

// ===== الكنترول: المواد، أرقام الجلوس، الرصد، الاعتماد =====
{
  db = { Settings: [{ Key: 'Terms', Value: 'الترم الأول,الترم الثاني' }, { Key: 'Academic_Year', Value: '2026/2027' }] };
  const TEACHER = { username: 't1', role: 'teacher', teacherId: '' };
  ok(A('saveClass', { Name: '1/1', Grade: '1' })); ok(A('saveClass', { Name: '1/2', Grade: '1' }));
  ok(A('saveSubject', { Name: 'عربي' })); ok(A('saveSubject', { Name: 'دين' }));
  const [c1, c2] = db.Classes.map(c => c.ID), [ar, rel] = db.Subjects.map(x => x.ID);
  ok(A('saveStudent', { Name: 'أ', Class_ID: c1 })); ok(A('saveStudent', { Name: 'ب', Class_ID: c2 }));
  const [s1, s2] = db.Students.map(x => x.ID);
  const K = { Session: 'mid', Grade: 'الصف الأول' };
  // الرصد قبل إعداد المواد مرفوض
  fail(A('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 10 } } }, K)), /أولاً/);
  fail(A('saveControl', Object.assign({ Subjects: [{ id: ar, max: 50, pass: 60 }] }, K)), /الصغرى/);
  fail(A('saveControl', Object.assign({ Subjects: [{ id: ar, max: 50, pass: 25 }, { id: ar, max: 50, pass: 25 }] }, K)), /مكررة/);
  ok(S('saveControl', Object.assign({ Subjects: [{ id: ar, max: 50, pass: 25, date: '2027-01-10' }, { id: rel, max: 20, pass: 10, total: 0 }] }, K)));
  const row = () => db.Control.find(r => r.Session === 'mid');
  assert.strictEqual(row().Grade, 'الصف الأول'); assert.strictEqual(row().Year, '2026/2027');
  assert.deepStrictEqual(JSON.parse(row().Subjects).map(x => [x.max, x.pass, x.total]), [[50, 25, 1], [20, 10, 0]]);
  // أرقام الجلوس: لا تكرار
  fail(A('saveControl', Object.assign({ Seats: { [s1]: [1001, 1], [s2]: [1001, 1] } }, K)), /مكرر/);
  ok(A('saveControl', Object.assign({ Seats: { [s1]: [1001, 1], [s2]: [1002, 1] }, Committees: { size: 20, rooms: { 1: 'فصل 1/1' } } }, K)));
  assert.strictEqual(JSON.parse(row().Seats)[s2][0], 1002);
  // الرصد: صف Exams لكل فصل، والدرجة خارج النطاق مرفوضة، والمعلم بلا صلاحية
  fail(A('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 51 } } }, K)), /غير صحيحة/);
  fail(run(TEACHER, 'saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 1 } } }, K)), /صلاحية/);
  ok(S('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: '٤٠', [s2]: 'غائب' }, [rel]: { [s1]: 15 } } }, K)));
  const cx = db.Exams.filter(x => x.ID.startsWith('CTX_2026-2027_mid_'));
  assert.strictEqual(cx.length, 3);
  const ex1 = cx.find(x => x.Class_ID === c1 && x.Subject_ID === ar);
  assert.deepStrictEqual([ex1.Name, ex1.Term, ex1.Max_Score, JSON.parse(ex1.Scores)[s1]], ['امتحان نصف العام', 'الترم الأول', 50, 40]);
  assert.strictEqual(JSON.parse(cx.find(x => x.Class_ID === c2).Scores)[s2], 'غ');
  // الطالب اتنقل فصل: درجته تنتقل ولا تتكرر
  ok(A('saveStudent', Object.assign({}, db.Students.find(x => x.ID === s1), { Class_ID: c2 })));
  ok(A('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 45 } } }, K)));
  const arEx = db.Exams.filter(x => x.ID.startsWith('CTX_2026-2027_mid_' + ar + '_'));
  assert.deepStrictEqual(arEx.map(x => JSON.parse(x.Scores)[s1]).filter(v => v !== undefined), [45]);
  // تخفيض النهاية العظمى تحت درجة مرصودة مرفوض، وتعديلها يحدث صفوف الدرجات
  fail(A('saveControl', Object.assign({ Subjects: [{ id: ar, max: 40, pass: 20 }, { id: rel, max: 20, pass: 10 }] }, K)), /أكبر من 40/);
  ok(A('saveControl', Object.assign({ Subjects: [{ id: ar, max: 60, pass: 30 }, { id: rel, max: 20, pass: 10, total: 0 }] }, K)));
  assert(db.Exams.filter(x => x.Subject_ID === ar).every(x => x.Max_Score === 60));
  // مسح درجة
  ok(A('saveControlScores', Object.assign({ Scores: { [ar]: { [s2]: '' } } }, K)));
  assert(db.Exams.every(x => JSON.parse(x.Scores)[s2] === undefined || x.Subject_ID !== ar));
  // الاعتماد: للمدير فقط، ويمنع التعديل
  fail(S('saveControl', Object.assign({ Locked: true }, K)), /للمدير فقط/);
  ok(A('saveControl', Object.assign({ Locked: true }, K)));
  fail(S('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 1 } } }, K)), /معتمدة/);
  fail(A('saveControl', Object.assign({ Seats: {} }, K)), /معتمدة/);
  ok(A('saveControl', Object.assign({ Locked: false }, K)));
  ok(A('saveControlScores', Object.assign({ Scores: { [ar]: { [s1]: 1 } } }, K)));
  // آخر العام = آخر ترم، وامتحان غير معروف مرفوض
  ok(A('saveControl', { Session: 'final', Grade: '1', Subjects: [{ id: ar, max: 100, pass: 50 }], Combine: true }));
  assert.strictEqual(db.Control.find(r => r.Session === 'final').Combine, '1');
  ok(A('saveControlScores', { Session: 'final', Grade: '1', Scores: { [ar]: { [s1]: 70 } } }));
  assert.strictEqual(db.Exams.find(x => x.ID.includes('_final_')).Term, 'الترم الثاني');
  // الدور الثاني: يرصد بمواد آخر العام ونهاياتها، والاعتماد يمنعه، ولا تقل عظمى آخر العام عن درجاته
  ok(A('saveControlScores', { Session: 'second', Grade: '1', Scores: { [ar]: { [s1]: 80 } } }));
  const sx = db.Exams.find(x => x.ID.includes('_second_'));
  assert.deepStrictEqual([sx.Max_Score, sx.Term, JSON.parse(sx.Scores)[s1]], [100, 'الترم الثاني', 80]);
  fail(A('saveControlScores', { Session: 'second', Grade: '1', Scores: { [ar]: { [s1]: 101 } } }), /غير صحيحة/);
  fail(A('saveControlScores', { Session: 'second', Grade: '1', Scores: { [rel]: { [s1]: 5 } } }), /ليست ضمن/);
  fail(A('saveControl', { Session: 'final', Grade: '1', Subjects: [{ id: ar, max: 75, pass: 40 }] }), /الدور الثاني/);
  ok(A('saveControl', { Session: 'second', Grade: '1', Locked: true }));
  fail(A('saveControlScores', { Session: 'second', Grade: '1', Scores: { [ar]: { [s1]: 90 } } }), /معتمدة/);
  ok(A('saveControl', { Session: 'second', Grade: '1', Locked: false }));
  fail(A('saveControlScores', { Session: 'second', Grade: '2', Scores: { [ar]: { [s1]: 1 } } }), /آخر العام.*أولاً/);
  // نفس المادة بنهاية مختلفة في صف آخر: إعداد صف لا يلمس درجات ونهايات الصف الآخر (على نسخة لا تؤثر على باقي الاختبارات)
  const snap = db;
  ok(A('saveClass', { Name: '2/1', Grade: '2' }));
  ok(A('saveStudent', { Name: 'ج', Class_ID: db.Classes.find(c => c.Name === '2/1').ID }));
  const s3 = db.Students.find(x => x.Name === 'ج').ID;
  ok(A('saveControl', { Session: 'final', Grade: '2', Subjects: [{ id: ar, max: 200, pass: 100 }] }));
  ok(A('saveControlScores', { Session: 'final', Grade: '2', Scores: { [ar]: { [s3]: 190 } } }));
  ok(A('saveControl', { Session: 'final', Grade: '1', Subjects: [{ id: ar, max: 80, pass: 40 }] }));
  const g2Ex = db.Exams.find(x => x.ID.includes('_final_') && JSON.parse(x.Scores)[s3] !== undefined);
  assert.deepStrictEqual([g2Ex.Max_Score, g2Ex.Pass_Score], [200, 100]);
  assert(db.Exams.filter(x => x.ID.includes('_final_') && x !== g2Ex).every(x => x.Max_Score === 80), 'grade 1 rows updated');
  db = snap;
  fail(A('saveControl', { Session: 'xx', Grade: '1' }), /اختر الامتحان/);
}

// ===== أولوية الخطة / أولوية النصاب =====
{
  ok(A('saveClass', { Name: 'نصاب 1', Grade: 'الصف الثاني' })); ok(A('saveClass', { Name: 'نصاب 2', Grade: 'الصف الثاني' }));
  ok(A('saveTeacher', { Name: 'معلم نصاب', Quota: 10 }));
  ok(A('saveSubject', { Name: 'مادة نصاب أ' })); ok(A('saveSubject', { Name: 'مادة نصاب ب' }));
  const c1 = db.Classes.find(k => k.Name === 'نصاب 1').ID, c2 = db.Classes.find(k => k.Name === 'نصاب 2').ID;
  const t = db.Teachers.find(x => x.Name === 'معلم نصاب').ID;
  const sa = db.Subjects.find(x => x.Name === 'مادة نصاب أ').ID, sb = db.Subjects.find(x => x.Name === 'مادة نصاب ب').ID;
  // الافتراضي: أولوية الخطة ← يُسمح بالتجاوز
  assert.strictEqual(db.Settings.find(r => r.Key === 'Quota_Priority'), undefined);
  ok(A('saveAssignment', { Class_ID: c1, Subject_ID: sa, Teacher_ID: t, Periods: 8 }));
  ok(A('saveAssignment', { Class_ID: c1, Subject_ID: sb, Teacher_ID: t, Periods: 4 }));   // 12 > 10
  const asgB = db.Assignments.find(a => a.Class_ID === c1 && a.Subject_ID === sb);
  ok(A('deleteAssignment', { id: asgB.ID }));
  // أولوية النصاب
  ok(A('saveSettings', { values: { Quota_Priority: 'quota' } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Quota_Priority').Value, 'quota');
  fail(A('saveAssignment', { Class_ID: c1, Subject_ID: sb, Teacher_ID: t, Periods: 3 }), /نصاب معلم نصاب 10 حصة ومعه 8/);
  ok(A('saveAssignment', { Class_ID: c1, Subject_ID: sb, Teacher_ID: t, Periods: 2 }));   // 10 = النصاب
  // تعديل بند قائم لا يحسب نفسه مرتين
  const asgA = db.Assignments.find(a => a.Class_ID === c1 && a.Subject_ID === sa);
  ok(A('saveAssignment', Object.assign({}, asgA, { Periods: 8 })));
  fail(A('saveAssignment', Object.assign({}, asgA, { Periods: 9 })), /النصاب/);
  const vac = (c, sub) => db.Assignments.find(a => a.Class_ID === c && a.Subject_ID === sub && !a.Teacher_ID);
  const tRow = (c, sub) => db.Assignments.filter(a => a.Class_ID === c && a.Subject_ID === sub && a.Teacher_ID);
  // الحفظ مع Split: المعلم يأخذ ما يسعه والباقي شاغر
  ok(A('saveTeacher', { Name: 'معلم نصاب 2', Quota: 4 }));
  const t2 = db.Teachers.find(x => x.Name === 'معلم نصاب 2').ID;
  ok(A('saveSubject', { Name: 'مادة نصاب ج' }));
  const sc = db.Subjects.find(x => x.Name === 'مادة نصاب ج').ID;
  fail(A('saveAssignment', { Class_ID: c2, Subject_ID: sc, Teacher_ID: t2, Periods: 6 }), /النصاب/);
  const sp = ok(A('saveAssignment', { Class_ID: c2, Subject_ID: sc, Teacher_ID: t2, Periods: 6, Split: true }));
  assert.strictEqual((sp.result || sp).given, 4); assert.strictEqual((sp.result || sp).vacant, 2);
  assert.strictEqual(+tRow(c2, sc)[0].Periods, 4); assert.strictEqual(+vac(c2, sc).Periods, 2);
  // إسناد الحصص الشاغرة لمعلم جديد (معلم ثانٍ لنفس المادة)
  ok(A('saveTeacher', { Name: 'معلم نصاب 3', Quota: 1 }));
  const t3 = db.Teachers.find(x => x.Name === 'معلم نصاب 3').ID;
  const v = vac(c2, sc);
  ok(A('saveAssignment', Object.assign({}, v, { Teacher_ID: t3, Split: true })));   // نصابه 1 ← يأخذ 1 ويبقى 1
  assert.deepStrictEqual(tRow(c2, sc).map(a => [a.Teacher_ID, +a.Periods]).sort(), [[t2, 4], [t3, 1]].sort());
  assert.strictEqual(+vac(c2, sc).Periods, 1);
  fail(A('saveAssignment', { Class_ID: c2, Subject_ID: sc, Teacher_ID: t3, Periods: 1 }), /مضافة بالفعل/);
  // إلزام الخطة الحالية بالنصاب + حذف خانات الجدول الزائدة
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));
  ok(A('saveAssignment', Object.assign({}, tRow(c1, sb)[0], { Periods: 5 })));          // معلم نصاب: 8 + 5 = 13 > 10
  const asgB2 = tRow(c1, sb)[0];
  ok(A('saveTimetable', { rows: [0, 1, 2, 3, 4].map(d => ({ Class_ID: c1, Day: d, Period: 6, Subject_ID: sb, Teacher_ID: t, Assignment_ID: asgB2.ID, Locked: d === 4 })) }));
  const en = ok(A('enforceQuota', {}));
  const er = en.result || en;
  assert(er.teachers >= 1 && er.moved >= 3, JSON.stringify(er));
  assert.strictEqual(db.Assignments.filter(a => a.Teacher_ID === t).reduce((n, a) => n + +a.Periods, 0), 10);
  assert.strictEqual(+tRow(c1, sb)[0].Periods, 2); assert.strictEqual(+vac(c1, sb).Periods, 3);
  const left = db.Timetable.filter(e => e.Assignment_ID === asgB2.ID);
  assert.strictEqual(left.length, 2); assert(left.some(e => e.Locked), 'locked kept');
  assert.strictEqual(er.cells, 3);
  fail(S('enforceQuota', {}), /صلاحية/);
  // القيمة غير المعروفة = أولوية الخطة
  ok(A('saveSettings', { values: { Quota_Priority: 'xx' } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Quota_Priority').Value, 'plan');
  fail(S('saveSettings', { values: { Quota_Priority: 'quota' } }), /صلاحية/);
}

// ===== مطابقة الجدول مع الخطة (لا خانات يتيمة ولا معلم قديم ولا زيادة) =====
{
  const c = db.Classes[2].ID;
  const tch = db.Teachers.map(x => x.ID);
  ok(A('saveSettings', { values: { Quota_Priority: 'plan', Periods_Per_Day: 7 } }));
  const mine = db.Assignments.filter(a => a.Class_ID === c && a.Teacher_ID);
  const a1 = mine[0], a2 = mine[1];
  const row = (a, d, p, extra) => Object.assign({ Class_ID: c, Day: d, Period: p, Subject_ID: a.Subject_ID, Teacher_ID: a.Teacher_ID, Assignment_ID: a.ID }, extra || {});
  // حفظ: خانة لبند غير موجود + خانة لبند من فصل آخر + زيادة عن الحصص + خارج الحصص → تُحذف، والمعلم الخطأ يُصحَّح
  const other = db.Assignments.find(a => a.Class_ID !== c && a.Teacher_ID);
  const n1 = +a1.Periods;
  const rows = Array.from({ length: n1 + 1 }, (_, i) => row(a1, i % 5, 1 + Math.floor(i / 5)));
  rows.push(row(a2, 0, 0, { Teacher_ID: 'WRONG' }));
  rows.push(row(a2, 1, 9));
  rows.push({ Class_ID: c, Day: 2, Period: 0, Subject_ID: a2.Subject_ID, Teacher_ID: a2.Teacher_ID, Assignment_ID: 'ASG-GONE' });
  rows.push(Object.assign(row(other, 3, 0), { Class_ID: c }));
  const sv = ok(A('saveTimetable', { rows }));
  assert.strictEqual(sv.count, n1 + 1, JSON.stringify(sv));
  assert.strictEqual(sv.dropped, 4); assert.strictEqual(sv.remapped, 1);
  assert.strictEqual(db.Timetable.find(e => e.Assignment_ID === a2.ID).Teacher_ID, a2.Teacher_ID);
  assert.strictEqual(db.Timetable.filter(e => e.Assignment_ID === a1.ID).length, n1);
  // تغيير معلم البند في الخطة → الجدول يتبعه تلقائياً
  const newT = tch.find(id => id !== a1.Teacher_ID && id !== a2.Teacher_ID);
  ok(A('saveAssignment', Object.assign({}, db.Assignments.find(a => a.ID === a1.ID), { Teacher_ID: newT })));
  assert(db.Timetable.filter(e => e.Assignment_ID === a1.ID).every(e => e.Teacher_ID === newT), 'teacher follows plan');
  // تقليل حصص البند → حذف الزائد (غير المثبت والأحدث أولاً)
  ok(A('saveTimetable', { rows: db.Timetable.map(e => Object.assign({}, e, { Locked: e.Assignment_ID === a1.ID && +e.Day === 2 })) }));
  ok(A('saveAssignment', Object.assign({}, db.Assignments.find(a => a.ID === a1.ID), { Periods: 1 })));
  const left = db.Timetable.filter(e => e.Assignment_ID === a1.ID);
  assert.strictEqual(left.length, 1); assert(left[0].Locked === 'نعم', 'locked one kept');
  // تقليل الحصص اليومية → حذف ما خرج عن الجدول
  ok(A('saveSettings', { values: { Periods_Per_Day: 1 } }));
  assert(db.Timetable.every(e => +e.Period < 1), 'range');
  ok(A('saveSettings', { values: { Periods_Per_Day: 7 } }));
  // حذف البند → حذف خاناته
  ok(A('deleteAssignment', { id: a2.ID }));
  assert(!db.Timetable.some(e => e.Assignment_ID === a2.ID), 'orphan removed');
}

// ===== اقتراح تحسين الخطة: تطبيق العمليات في معاملة واحدة =====
{
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));
  ok(A('saveClass', { Name: 'فصل التحسين', Grade: 'الخامس' }));
  const c = db.Classes.find(x => x.Name === 'فصل التحسين').ID;
  const tIds = db.Teachers.map(t => t.ID);
  db.Subjects.slice(0, 3).forEach((sb, i) => ok(A('saveAssignment', { Class_ID: c, Subject_ID: sb.ID, Teacher_ID: tIds[i], Periods: 3, Max_Per_Day: 0 })));
  const mine = db.Assignments.filter(a => a.Class_ID === c && a.Teacher_ID);
  const [x1, x2, x3] = mine;
  const other = db.Teachers.find(t => t.ID !== x2.Teacher_ID && !db.Assignments.some(a => a.Class_ID === c && a.Subject_ID === x2.Subject_ID && a.Teacher_ID === t.ID)).ID;
  const p1 = +x1.Periods;
  const r = ok(A('applyPlanFix', { ops: [
    { op: 'periods', ID: x1.ID, Periods: p1 - 1 },
    { op: 'maxDay', ID: x1.ID, Max_Per_Day: 3 },
    { op: 'teacher', ID: x2.ID, Teacher_ID: other },
    { op: 'vacant', ID: x3.ID, n: 1 },
    { op: 'teacherMax', ID: other, Max_Per_Day: 6 }] }));
  assert.strictEqual(r.count, 5);
  const g = id => db.Assignments.find(a => a.ID === id);
  assert.deepStrictEqual([+g(x1.ID).Periods, +g(x1.ID).Max_Per_Day], [p1 - 1, 3]);
  assert.strictEqual(g(x2.ID).Teacher_ID, other);
  assert(db.Assignments.find(a => a.Class_ID === c && a.Subject_ID === x3.Subject_ID && !a.Teacher_ID && +a.Periods >= 1), 'vacant created');
  assert.strictEqual(+db.Teachers.find(t => t.ID === other).Max_Per_Day, 6);
  // التعيين لبند «يحتاج مدرس» عند معلم يدرّس نفس المادة في الفصل يُدمج
  const vac = db.Assignments.find(a => a.Class_ID === c && a.Subject_ID === x3.Subject_ID && !a.Teacher_ID);
  const before = +g(x3.ID).Periods;
  ok(A('applyPlanFix', { ops: [{ op: 'teacher', ID: vac.ID, Teacher_ID: x3.Teacher_ID }] }));
  assert.strictEqual(+g(x3.ID).Periods, before + 1); assert(!g(vac.ID), 'merged');
  // التقسيم مع معلم آخر لنفس الفصل والمادة
  const x1p = +g(x1.ID).Periods, t2 = tIds.find(id => id !== x1.Teacher_ID && id !== other);
  ok(A('applyPlanFix', { ops: [{ op: 'split', ID: x1.ID, Teacher_ID: t2, n: 1 }] }));
  assert.strictEqual(+g(x1.ID).Periods, x1p - 1);
  assert(db.Assignments.find(a => a.Class_ID === c && a.Subject_ID === x1.Subject_ID && a.Teacher_ID === t2 && +a.Periods === 1), 'split row');
  fail(A('applyPlanFix', { ops: [{ op: 'split', ID: x1.ID, Teacher_ID: x1.Teacher_ID, n: 1 }] }), /التقسيم/);
  // أولوية النصاب: لا يتجاوز معلم نصابه بعد التطبيق، وكلها أو لا شيء
  ok(A('saveSettings', { values: { Quota_Priority: 'quota' } }));
  ok(A('saveTeacher', Object.assign({}, db.Teachers.find(t => t.ID === other), { Quota: 1 })));
  const snap = JSON.stringify(db.Assignments);
  fail(A('applyPlanFix', { ops: [{ op: 'periods', ID: x1.ID, Periods: 1 }, { op: 'teacher', ID: x1.ID, Teacher_ID: other }] }), /نصابه/);
  assert.strictEqual(JSON.stringify(db.Assignments), snap, 'atomic');
  fail(A('applyPlanFix', { ops: [{ op: 'periods', ID: 'nope', Periods: 1 }] }), /غير موجود/);
  fail(A('applyPlanFix', { ops: [] }), /لا توجد/);
  fail(S('applyPlanFix', { ops: [{ op: 'periods', ID: x1.ID, Periods: 1 }] }), /صلاحية/);
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));
}

// ===== مواد المعلم وفصوله (أعمدة المعلم = بنوده في خطة الحصص) + شيت المعلمين + إعدادات الخطة =====
{
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));
  ok(A('saveClass', { Name: 'تدريس 1', Grade: 'تدريس' })); ok(A('saveClass', { Name: 'تدريس 2', Grade: 'تدريس' }));
  const [k1, k2] = ['تدريس 1', 'تدريس 2'].map(n => db.Classes.find(c => c.Name === n).ID);
  ok(A('saveSubject', { Name: 'مادة تدريس' })); const ms = db.Subjects.find(x => x.Name === 'مادة تدريس').ID;
  const rowsOf = (c, sub) => db.Assignments.filter(a => a.Class_ID === c && a.Subject_ID === sub);
  // معلم جديد بمادة في فصلين (4 حصص لكل فصل)
  const r1 = ok(A('saveTeacher', { Name: 'معلم التدريس', Teaching: [{ Subject_ID: ms, Periods: 4, Classes: [k1, k2] }] }));
  const ta = db.Teachers.find(t => t.Name === 'معلم التدريس').ID;
  assert.strictEqual((r1.result || r1).id, ta);
  assert.deepStrictEqual([k1, k2].map(c => rowsOf(c, ms).map(a => [a.Teacher_ID, +a.Periods])), [[[ta, 4]], [[ta, 4]]]);
  // تحقق: فصل مكرر، حصص خطأ، بدون فصول
  fail(A('saveTeacher', { ID: ta, Name: 'معلم التدريس', Teaching: [{ Subject_ID: ms, Periods: 4, Classes: [k1] }, { Subject_ID: ms, Periods: 2, Classes: [k1] }] }), /مكررة/);
  fail(A('saveTeacher', { ID: ta, Name: 'معلم التدريس', Teaching: [{ Subject_ID: ms, Periods: 0, Classes: [k1] }] }), /عدد حصص/);
  fail(A('saveTeacher', { ID: ta, Name: 'معلم التدريس', Teaching: [{ Subject_ID: ms, Periods: 2, Classes: [] }] }), /اختر فصول/);
  // معلم آخر يأخذ نفس المادة في فصل 2: مرفوض بدون تأكيد النقل، ومع التأكيد تنتقل
  const tb0 = ok(A('saveTeacher', { Name: 'معلم التدريس 2' })); const tb = (tb0.result || tb0).id;
  fail(A('saveTeacher', { ID: tb, Name: 'معلم التدريس 2', Teaching: [{ Subject_ID: ms, Periods: 3, Classes: [k2] }] }), /أكّد نقلها/);
  const mv = ok(A('saveTeacher', { ID: tb, Name: 'معلم التدريس 2', Teaching: [{ Subject_ID: ms, Periods: 3, Classes: [k2] }], Move: true }));
  assert.strictEqual((mv.result || mv).moved.length, 1);
  assert.deepStrictEqual(rowsOf(k2, ms).map(a => [a.Teacher_ID, +a.Periods]), [[tb, 3]]);
  // حذف فصل من مواد المعلم: حصصه تصبح «يحتاج مدرس»، ومعلم يأخذها تُخصم منها
  ok(A('saveTeacher', { ID: ta, Name: 'معلم التدريس', Teaching: [] }));
  assert.deepStrictEqual(rowsOf(k1, ms).map(a => [a.Teacher_ID, +a.Periods]), [['', 4]]);
  ok(A('saveTeacher', { ID: tb, Name: 'معلم التدريس 2', Teaching: [{ Subject_ID: ms, Periods: 3, Classes: [k1, k2] }] }));
  assert.deepStrictEqual(rowsOf(k1, ms).map(a => [a.Teacher_ID, +a.Periods]).sort(), [['', 1], [tb, 3]].sort());
  // بدون Teaching: لا تتغير مواده (مثل تعديل النصاب)
  const n0 = db.Assignments.length;
  ok(A('saveTeacher', { ID: tb, Name: 'معلم التدريس 2', Quota: 20 }));
  assert.strictEqual(db.Assignments.length, n0);
  // أولوية النصاب: لا يتجاوز نصابه
  ok(A('saveSettings', { values: { Quota_Priority: 'quota' } }));
  fail(A('saveTeacher', { ID: tb, Name: 'معلم التدريس 2', Quota: 5, Teaching: [{ Subject_ID: ms, Periods: 3, Classes: [k1, k2] }] }), /أكثر من نصابه/);
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));

  // شيت المعلمين: معلم جديد + مادة جديدة + نقل من معلم ليس في الملف + معلمان في الملف لنفس الخانة يبقيان
  const imp = ok(A('importTeachers', { items: [
    { Name: 'معلم الشيت', Phone: '01000000001', Quota: 18, Teaching: [{ Subject_Name: 'مادة الشيت', Periods: 2, Classes: [k1, k2] }, { Subject_Name: 'مادة تدريس', Periods: 3, Classes: [k2] }] },
    { Name: 'معلم التدريس', Teaching: [{ Subject_Name: 'مادة تدريس', Periods: 4, Classes: [k1] }] },
    { Name: 'معلم التدريس 2', Specialty: 'تدريس' }
  ] }));
  const ir = imp.result || imp;
  assert.deepStrictEqual([ir.added, ir.updated, ir.subjects], [1, 2, 1]);
  const tc = db.Teachers.find(t => t.Name === 'معلم الشيت');
  assert.strictEqual(tc.Phone, '01000000001'); assert.strictEqual(+tc.Quota, 18);
  const ns = db.Subjects.find(x => x.Name === 'مادة الشيت').ID;
  assert.deepStrictEqual([k1, k2].map(c => rowsOf(c, ns).map(a => [a.Teacher_ID, +a.Periods])), [[[tc.ID, 2]], [[tc.ID, 2]]]);
  // k2/مادة تدريس: كانت مع معلم التدريس 2 (في الملف بدون مواد ← ليس محمياً) فانتقلت
  assert.deepStrictEqual(rowsOf(k2, ms).map(a => [a.Teacher_ID, +a.Periods]), [[tc.ID, 3]]);
  assert(ir.moved.length === 2, JSON.stringify(ir.moved));
  // k1/مادة تدريس: معلم التدريس أخذها ← الشاغر يُخصم، ومعلم التدريس 2 (ليس في مواد الملف) نُقلت منه
  assert.deepStrictEqual(rowsOf(k1, ms).map(a => [a.Teacher_ID, +a.Periods]), [[ta, 4]]);
  assert.strictEqual(db.Teachers.find(t => t.Name === 'معلم التدريس 2').Specialty, 'تدريس');
  // المعلم عنده الخانة بالفعل ومعها معلم آخر ليس في الملف + «يحتاج مدرس»: الملف هو الخطة للخانة
  ok(A('savePlanGrid', { Cells: [{ Class_ID: k2, Subject_ID: ns, Items: [{ Teacher_ID: tc.ID, Periods: 2 }, { Teacher_ID: tb, Periods: 1 }], Vacant: 3 }] }));
  ok(A('importTeachers', { items: [{ Name: 'معلم الشيت', Teaching: [{ Subject_Name: 'مادة الشيت', Periods: 4, Classes: [k1, k2] }, { Subject_Name: 'مادة تدريس', Periods: 3, Classes: [k2] }] }] }));
  assert.deepStrictEqual(rowsOf(k2, ns).map(a => [a.Teacher_ID, +a.Periods]), [[tc.ID, 4]]);
  fail(A('importTeachers', { items: [{ Name: 'x' }, { Name: 'X ' }] }), /مكرر/);
  fail(A('importTeachers', { items: [{ Name: 'y', Quota: 99 }] }), /النصاب/);
  fail(A('importTeachers', { items: [{ Name: 'y', Teaching: [{ Subject_Name: 'مادة الشيت', Periods: 2, Classes: ['nope'] }] }] }), /الفصل غير موجود/);
  fail(S('importTeachers', { items: [{ Name: 'y' }] }), /صلاحية/);

  // إعدادات الخطة: خانة بمعلمَين + شاغر + حد يومي، ثم مسح خانة
  const pg = ok(A('savePlanGrid', { Cells: [
    { Class_ID: k1, Subject_ID: ns, Items: [{ Teacher_ID: tc.ID, Periods: 2 }, { Teacher_ID: ta, Periods: 1 }], Vacant: 1, Max_Per_Day: 2 },
    { Class_ID: k2, Subject_ID: ns, Items: [], Vacant: 0 }
  ] }));
  assert.strictEqual((pg.result || pg).cells, 2);
  assert.deepStrictEqual(rowsOf(k1, ns).map(a => [a.Teacher_ID, +a.Periods, +a.Max_Per_Day]).sort(), [[tc.ID, 2, 2], [ta, 1, 2], ['', 1, 2]].sort());
  assert.strictEqual(rowsOf(k2, ns).length, 0);
  fail(A('savePlanGrid', { Cells: [{ Class_ID: k1, Subject_ID: ns, Items: [{ Teacher_ID: 'nope', Periods: 2 }] }] }), /المعلم غير موجود/);
  fail(A('savePlanGrid', { Cells: [{ Class_ID: k1, Subject_ID: ns, Items: [{ Teacher_ID: ta, Periods: 31 }] }] }), /من 1 إلى 30/);
  fail(A('savePlanGrid', { Cells: [] }), /لا توجد/);
  fail(S('savePlanGrid', { Cells: [{ Class_ID: k1, Subject_ID: ns, Items: [] }] }), /صلاحية/);
  ok(A('saveSettings', { values: { Quota_Priority: 'quota' } }));
  ok(A('saveTeacher', Object.assign({}, db.Teachers.find(t => t.ID === ta), { Quota: 5 })));
  const snap = JSON.stringify(db.Assignments);
  fail(A('savePlanGrid', { Cells: [{ Class_ID: k2, Subject_ID: ns, Items: [{ Teacher_ID: ta, Periods: 3 }] }] }), /أكثر من نصابه/);
  assert.strictEqual(JSON.stringify(db.Assignments), snap, 'atomic');
  ok(A('saveSettings', { values: { Quota_Priority: 'plan' } }));
}

// ===== الوضع المخصص لعدد الحصص: نسخة منفصلة (الخطة، النصاب، الجدول، عدد الحصص) لا تمس الوضع الافتراضي =====
{
  const A1 = db.Assignments.find(a => a.Teacher_ID), C1 = A1.Class_ID;
  const A2 = db.Assignments.find(a => a.Teacher_ID && a.Class_ID !== C1 && a.Teacher_ID !== A1.Teacher_ID);
  assert(A1 && A2, 'need two assignments');
  const X = (action, data) => A(action, Object.assign({}, data, { _mode: 'custom' }));
  const snapA = JSON.stringify(db.Assignments), snapT = JSON.stringify(db.Timetable || []);
  const quotas = JSON.stringify(db.Teachers.map(t => t.Quota));
  fail(run(STAFF, 'saveStudent', { Name: 'x', Class_ID: C1, _mode: 'custom' }), /للمدير فقط/);
  fail(S('customMode', { op: 'enable' }), /صلاحية/);
  ok(A('customMode', { op: 'enable' }));
  // أول تفعيل = نسخة من الافتراضي
  assert.strictEqual(JSON.stringify(db.Assignments_X), snapA);
  assert.strictEqual(JSON.stringify(db.Teachers.map(t => t.Quota_X)), quotas);
  assert.strictEqual(db.Settings.find(r => r.Key === 'Custom_On').Value, '1');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Periods_Per_Day_X').Value, '7');
  // عدد الحصص في الوضع المخصص + حصص فصل معين، والافتراضي لا يتغير
  ok(X('saveSettings', { values: { Periods_Per_Day: 8, Class_Periods: { [C1]: 6 } } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Periods_Per_Day').Value, '7');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Periods_Per_Day_X').Value, '8');
  assert.deepStrictEqual(JSON.parse(db.Settings.find(r => r.Key === 'Class_Periods_X').Value), { [C1]: 6 });
  fail(X('saveSettings', { values: { Class_Periods: { [C1]: 20 } } }), /من 1 إلى 12/);
  // تعديل نصاب معلم وخطة في المخصص فقط
  const t0 = db.Teachers[0];
  ok(X('saveTeacher', Object.assign({}, t0, { Quota: 17 })));
  assert.strictEqual(String(db.Teachers[0].Quota_X), '17');
  assert.strictEqual(JSON.stringify(db.Teachers.map(t => t.Quota)), quotas);
  const xa = db.Assignments_X.find(a => a.Teacher_ID && a.ID !== A1.ID && a.ID !== A2.ID && db.Assignments_X.filter(b => b.Class_ID === a.Class_ID && b.Subject_ID === a.Subject_ID).length === 1);
  ok(X('saveAssignment', Object.assign({}, xa, { Periods: 1 })));
  assert.strictEqual(Number(db.Assignments_X.find(a => a.ID === xa.ID).Periods), 1);
  assert.strictEqual(JSON.stringify(db.Assignments), snapA, 'default plan untouched');
  // الجدول المخصص: حصة بعد حد الفصل (6) تُحذف عند المطابقة، والحصة 8 مسموحة لفصل آخر
  const other = A2.Class_ID, a1 = A1, a2 = A2;
  ok(X('saveTimetable', { rows: [{ Class_ID: C1, Day: 0, Period: 6, Assignment_ID: a1.ID }, { Class_ID: other, Day: 0, Period: 7, Assignment_ID: a2.ID }], PriorityBalance: '1' }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Priority_Balance_X').Value, '1', 'star-balance flag saved with the custom timetable');
  assert(!(db.Settings.find(r => r.Key === 'Priority_Balance') || {}).Value, 'default flag untouched');
  assert(!db.Timetable_X.some(r => r.Class_ID === C1 && Number(r.Period) >= 6), 'class limit');
  assert(db.Timetable_X.some(r => r.Class_ID === other && Number(r.Period) === 7), 'custom 8th period');
  assert.strictEqual(JSON.stringify(db.Timetable || []), snapT, 'default timetable untouched');
  // تفريغ حسابات المدرسين: الخطة والنصاب والجدول في المخصص فقط
  ok(A('customMode', { op: 'clear' }));
  assert.strictEqual(db.Assignments_X.length, 0); assert.strictEqual(db.Timetable_X.length, 0);
  assert(db.Teachers.every(t => t.Quota_X === ''), 'quota cleared');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Default_Quota_X').Value, '0');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Periods_Per_Day_X').Value, '8', 'custom periods kept');
  assert.strictEqual(JSON.stringify(db.Assignments), snapA);
  assert.strictEqual(JSON.stringify(db.Teachers.map(t => t.Quota)), quotas);
  // إيقاف ثم تفعيل: البيانات المخصصة تبقى (لا نسخ جديد)
  ok(X('saveAssignment', { Class_ID: C1, Subject_ID: db.Subjects[0].ID, Teacher_ID: t0.ID, Periods: 2 }));
  ok(A('customMode', { op: 'disable' }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Custom_On').Value, '');
  ok(A('customMode', { op: 'enable' }));
  assert.strictEqual(db.Assignments_X.length, 1);
  // حذف معلم من الوضع الافتراضي يفرّغ حصصه في المخصص أيضاً
  ok(A('saveTeacher', { Name: 'معلم مؤقت' }));
  const nt = db.Teachers.find(t => t.Name === 'معلم مؤقت').ID;
  ok(X('saveAssignment', { Class_ID: other, Subject_ID: db.Subjects[1].ID, Teacher_ID: nt, Periods: 2 }));
  ok(A('deleteTeacher', { id: nt }));
  assert(db.Assignments_X.filter(a => a.Class_ID === other).every(a => a.Teacher_ID !== nt), 'other mode cleaned');
  ok(A('customMode', { op: 'copy' }));
  assert.strictEqual(JSON.stringify(db.Assignments_X), JSON.stringify(db.Assignments));
  ok(A('saveSettings', { values: { Custom_Home: '1' } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Custom_Home').Value, '1');
}

// ===== الصلاحيات المخصصة لكل صفحة =====
{
  const C1 = db.Classes[0].ID;
  const P = perms => (action, data) => run({ username: 'p', role: 'staff', teacherId: '', perms }, action, data);
  const U = P(E.cleanPerms({ attendance: 've', students: 'v', exams: 'e' }));
  assert.deepStrictEqual(E.cleanPerms({ attendance: 've', students: 'v', exams: 'e', bogus: 'ved', finance: 'x' }), { students: 'v', attendance: 've', exams: 've' });
  ok(U('saveAttendance', { Date: '2026-12-01', Kind: 'طلاب', Class_ID: C1, Records: {} }));
  fail(U('saveAttendance', { Date: '2026-12-01', Kind: 'معلمين', Records: {} }), /صلاحية/);
  fail(U('saveStudent', { Name: 'x', Class_ID: C1 }), /صلاحية/);
  fail(U('deleteExam', { id: 'x' }), /صلاحية/);
  fail(U('saveSettings', { values: {} }), /صلاحية/);
  fail(U('bulkImport', { students: [{ _row: 2, Name: 'x', Class: 'y' }] }), /صلاحية استيراد الطلاب/);
  const D = P({ data: 've', plan: 've' });
  ok(D('saveClass', { Name: 'فصل الصلاحيات', Grade: 'الصف الأول' }));
  const nc = db.Classes.find(c => c.Name === 'فصل الصلاحيات').ID;
  fail(D('deleteClass', { id: nc }), /صلاحية/);
  ok(P({ data: 'vd' })('deleteClass', { id: nc }));
  assert.deepStrictEqual(E.permSheets({ attendance: 've', tattendance: 'v', finance: 'vd' }), ['Attendance', 'Expenses', 'FeePayments', 'FeePlans', 'Students']);
  assert(E.can({ role: 'staff' }, 'finance', 'e') && !E.can({ role: 'staff' }, 'finance', 'd') && E.can({ role: 'admin' }, 'x', 'd'));
}

// ===== تطبيق خطة المخصص على الافتراضي: المخصص أساس + الزائد في الافتراضي =====
{
  const X = (action, data) => A(action, Object.assign({}, data, { _mode: 'custom' }));
  ok(A('customMode', { op: 'copy' }));
  const k = a => a.Class_ID + '|' + a.Subject_ID;
  // خانات فيها معلم واحد فقط (بدون «يحتاج مدرس» أو معلم ثانٍ)
  const base = db.Assignments.filter(a => a.Teacher_ID && db.Assignments.filter(b => k(b) === k(a)).length === 1);
  // خانة 1: المخصص أقل بحصتين ومعلم آخر لحصة واحدة ← الافتراضي = المخصص + حصتان للمعلم الأصلي
  const a1 = base.find(a => Number(a.Periods) >= 4), t2 = db.Teachers.find(t => t.ID !== a1.Teacher_ID).ID;
  ok(X('saveSettings', { values: { Quota_Priority: 'plan' } }));
  ok(X('savePlanGrid', { Cells: [{ Class_ID: a1.Class_ID, Subject_ID: a1.Subject_ID, Items: [{ Teacher_ID: a1.Teacher_ID, Periods: Number(a1.Periods) - 3 }, { Teacher_ID: t2, Periods: 1 }], Vacant: 0, Max_Per_Day: a1.Max_Per_Day }] }));
  // خانة 2: مادة غير موجودة في المخصص ← تبقى في الافتراضي
  const a2 = base.find(a => k(a) !== k(a1));
  db.Assignments_X.filter(a => k(a) === k(a2)).forEach(a => ok(X('deleteAssignment', { id: a.ID })));
  // خانة 3: المخصص أكثر من الافتراضي ← الافتراضي = المخصص
  const a3 = base.find(a => k(a) !== k(a1) && k(a) !== k(a2) && Number(a.Periods) <= 3 && db.Assignments_X.filter(b => k(b) === k(a)).length === 1);
  ok(X('saveAssignment', Object.assign({}, db.Assignments_X.find(a => a.ID === a3.ID), { Periods: Number(a3.Periods) + 2 })));
  const before = JSON.stringify(db.Assignments);
  const cellB = (rows, a) => rows.filter(r => r.Class_ID + '|' + r.Subject_ID === a.Class_ID + '|' + a.Subject_ID).map(r => r.Teacher_ID + ':' + Number(r.Periods)).sort().join();
  const a2before = cellB(db.Assignments, a2);
  const pv = ok(A('customToDefault', { preview: true }));
  assert.strictEqual(JSON.stringify(db.Assignments), before, 'preview does not write');
  assert(pv.changed === 2 && pv.kept === 1 && pv.extra === 2, JSON.stringify(pv));
  fail(S('customToDefault', {}), /صلاحية/);
  ok(A('customToDefault', {}));
  const cell = (rows, a) => rows.filter(r => k(r) === k(a)).map(r => r.Teacher_ID + ':' + Number(r.Periods)).sort().join();
  assert.strictEqual(cell(db.Assignments, a1), [a1.Teacher_ID + ':' + (Number(a1.Periods) - 1), t2 + ':1'].sort().join());
  assert.strictEqual(db.Assignments.find(r => r.ID === a1.ID).Teacher_ID, a1.Teacher_ID, 'same id kept');
  assert.strictEqual(cell(db.Assignments, a2), a2before);
  assert.strictEqual(cell(db.Assignments, a3), cell(db.Assignments_X, a3));
  assert(cell(db.Assignments, a3).includes(a3.Teacher_ID + ':' + (Number(a3.Periods) + 2)));
  // الخطة المخصصة لا تتغير
  assert(!db.Assignments_X.some(r => k(r) === k(a2)));
}
// أولوية التوزيع من الحصة الأولى: تفعيل + مواد النجمة (معرّفات موجودة فقط، بدون تكرار)
{
  const ids = db.Subjects.slice(0, 2).map(x => String(x.ID));
  ok(A('saveSettings', { values: { Priority_First: '1', Priority_Subjects: JSON.stringify([ids[0], 'zzz', ids[0], ids[1]]) } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Priority_First').Value, '1');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Priority_Subjects').Value, JSON.stringify(ids));
  ok(A('saveSettings', { values: { Priority_First: false, Priority_Subjects: [] } }));
  assert.strictEqual(db.Settings.find(r => r.Key === 'Priority_First').Value, '');
  assert.strictEqual(db.Settings.find(r => r.Key === 'Priority_Subjects').Value, '');
}
// أيام بعدد حصص مختلف (ثابت/تلقائي، للمدرسة أو صف) + نطاق حصص المادة
{
  const set = k => (db.Settings.find(r => r.Key === k) || {}).Value || '';
  const cls = db.Classes.map(c => ({ ID: String(c.ID), Grade: String(c.Grade || '') }));
  const a0 = db.Assignments.find(a => a.Teacher_ID), cid = String(a0.Class_ID);
  const g = cls.find(c => c.ID === cid).Grade, gIds = cls.filter(c => c.Grade === g).map(c => c.ID), other = cls.find(c => c.Grade !== g);
  // دالة الخطة: الأساس ثم المدرسة ثم الصف (الصف يغلب)، والتلقائي قبل اختياره لا يؤثر
  const plan = E.dayPlan({ days: 5, periods: 7, classPeriods: { [other.ID]: 6 }, classes: cls,
    rules: [{ id: 'a', g: '', kind: 'fixed', day: 4, n: 5 }, { id: 'b', g, kind: 'fixed', day: 4, n: 8 }, { id: 'c', g: '', kind: 'auto', n: 4, count: 1 }], auto: {} });
  assert.deepStrictEqual(plan.of[gIds[0]], [7, 7, 7, 7, 8]);
  assert.deepStrictEqual(plan.of[other.ID], [6, 6, 6, 6, 5]);
  assert.strictEqual(plan.max, 8);
  const plan2 = E.dayPlan({ days: 5, periods: 7, classes: cls, rules: [{ id: 'c', g: '', kind: 'auto', n: 4, count: 1 }], auto: { c: [1] } });
  assert.deepStrictEqual(plan2.of[other.ID], [7, 4, 7, 7, 7]);
  // التحقق من القواعد
  fail(A('saveSettings', { values: { Day_Rules: [{ id: 'a', g: 'صف وهمي', kind: 'fixed', day: 1, n: 5 }] } }), /غير موجود/);
  fail(A('saveSettings', { values: { Day_Rules: [{ id: 'a', kind: 'fixed', day: 1, n: 13 }] } }), /من 1 إلى 12/);
  fail(A('saveSettings', { values: { Day_Rules: [{ id: 'a', kind: 'fixed', day: 1, n: 5 }, { id: 'b', kind: 'fixed', day: 1, n: 6 }] } }), /مكرر/);
  fail(A('saveSettings', { values: { Day_Rules: [{ id: 'a', kind: 'auto', n: 5, count: 9 }] } }), /التلقائية/);
  // يوم الخميس 3 حصص للمدرسة كلها: الحفظ يحذف الحصص التي خرجت من اليوم
  const D = (JSON.parse(set('Days') || 'null') || ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']).length, last = D - 1;
  const row = (d, p) => ({ Class_ID: cid, Day: d, Period: p, Subject_ID: a0.Subject_ID, Teacher_ID: a0.Teacher_ID, Assignment_ID: a0.ID });
  ok(A('saveTimetable', { rows: [row(last, 0), row(last, 4)] }));
  ok(A('saveSettings', { values: { Day_Rules: [{ id: 'T', kind: 'fixed', day: last, n: 3 }, { id: 'U', g, kind: 'auto', n: 9, count: 1 }] } }));
  assert.strictEqual(db.Timetable.filter(r => r.Class_ID === cid).length, 1, 'الحصة 5 يوم الخميس تُحذف');
  // يوم أطول (9 حصص) يختاره التوليد: يُحفظ مع الجدول، ويسمح بحصة تاسعة في هذا اليوم فقط
  const gc = cid, ag = a0;
  const r9 = d => ({ Class_ID: gc, Day: d, Period: 8, Subject_ID: ag.Subject_ID, Teacher_ID: ag.Teacher_ID, Assignment_ID: ag.ID });
  ok(A('saveTimetable', { rows: [r9(0), r9(1)], DayAuto: { U: [1, 2], zz: [0] } }));
  assert.strictEqual(set('Day_Auto'), JSON.stringify({ U: [1] }));
  assert.deepStrictEqual(db.Timetable.map(r => +r.Day), [1]);
  // خيار «كسر النجمة لتوازن الأيام» يُحفظ مع الجدول (مخالفاته تنبيه لا تعارض)، وقيمته فارغة أو 1 فقط
  ok(A('saveTimetable', { rows: [], PriorityBalance: '1' }));
  assert.strictEqual(set('Priority_Balance'), '1');
  ok(A('saveTimetable', { rows: [], PriorityBalance: 'x' }));
  assert.strictEqual(set('Priority_Balance'), '');
  ok(A('saveTimetable', { rows: [], PriorityBalance: true }));
  assert.strictEqual(set('Priority_Balance'), '1');
  ok(A('saveTimetable', { rows: [] }));
  assert.strictEqual(set('Priority_Balance'), '1', 'unchanged when not sent');
  ok(A('saveTimetable', { rows: [], PriorityBalance: '' }));
  assert.strictEqual(set('Priority_Balance'), '');
  ok(A('saveSettings', { values: { Day_Rules: [], Day_Auto: '' } }));
  assert.strictEqual(set('Day_Rules'), '');
  // نطاق الحصص في المادة
  const sub = db.Subjects[0];
  ok(A('saveSubject', Object.assign({}, sub, { Period_Range: '٢-٤' })));
  assert.strictEqual(db.Subjects.find(x => x.ID === sub.ID).Period_Range, '2-4');
  fail(A('saveSubject', Object.assign({}, sub, { Period_Range: '5-2' })), /البداية/);
  fail(A('saveSubject', Object.assign({}, sub, { Period_Range: 'x' })), /رقمين/);
  ok(A('saveSubject', Object.assign({}, sub, { Period_Range: '' })));
}
// الخطة الوزارية محذوفة: إعدادها القديم يُمسح عند أول حفظ للإعدادات، والعملية لم تعد موجودة
{
  db.Settings.push({ Key: 'Default_Plan', Value: '{"groups":[]}' });
  ok(A('saveSettings', { values: { Default_Plan: '{"groups":[]}', School_Name: 'مدرستي' } }));
  assert(!db.Settings.some(r => r.Key === 'Default_Plan'), 'old ministry plan setting removed');
  fail(A('applyPlanTemplate', { Rows: '[]' }), /غير معروف/);
}
// النماذج والمراسلات: نماذج المدرسة وسجل الصادر والوارد
{
  const set = k => (db.Settings.find(r => r.Key === k) || {}).Value || '';
  const TEACHER = { username: 't9', role: 'teacher', teacherId: db.Teachers[0].ID };
  // نموذج جديد: الخانات والخيارات تُنظَّف (مفتاح dk للواجهة فقط، والقيم غير المسموحة تُهمل)
  const f1 = ok(S('saveForm', { Name: 'نموذج اختبار', Category: 'xx', Body: '<p class="f-title">عنوان</p><p>{{student.name}} {{in.f1}}</p>',
    Fields: [{ k: 'f1', l: 'السبب', t: 'text', dk: 'student.name' }, { k: 'f2', l: 'النوع', t: 'select', o: ['أ', '', 'ب'] }], Options: { orient: 'landscape', fs: 30, font: 'bad', num: true, hs: 'modern' } }));
  let fr = db.Forms.find(r => r.ID === f1.id);
  assert(/^FRM-/.test(fr.ID) && fr.Category === 'custom' && fr.User === 's1', JSON.stringify(fr));
  assert.deepStrictEqual(JSON.parse(fr.Fields), [{ k: 'f1', l: 'السبب', t: 'text' }, { k: 'f2', l: 'النوع', t: 'select', o: ['أ', 'ب'] }]);
  assert.deepStrictEqual(JSON.parse(fr.Options), { orient: 'landscape', hs: 'modern', num: 1 });
  ok(S('saveForm', { ID: f1.id, Name: 'نموذج معدل', Body: '<p>x</p>' }));
  fr = db.Forms.find(r => r.ID === f1.id);
  assert(fr.Name === 'نموذج معدل' && fr.Fields === '' && fr.Options === '' && db.Forms.length === 1);
  // تعديلات المدرسة على نموذج جاهز: نسخة واحدة لكل نموذج (Base)
  const o1 = ok(S('saveForm', { Base: 'enroll', Name: 'إفادة قيد', Category: 'students', Body: '<p>1</p>' }));
  const o2 = ok(S('saveForm', { Base: 'enroll', Name: 'إفادة قيد', Category: 'students', Body: '<p>2</p>' }));
  assert.strictEqual(o1.id, o2.id);
  assert.deepStrictEqual(db.Forms.filter(r => r.Base === 'enroll').map(r => r.Body), ['<p>2</p>']);
  // حماية النص المنسق
  [['<p onclick="alert(1)">x</p>'], ['<script>alert(1)</script>'], ['<p style="background:url(http://x)">x</p>'], ['<a href="javascript:alert(1)">x</a>'], ['<img src=x>'], ['<svg></svg>']]
    .forEach(([b]) => fail(S('saveForm', { Name: 'x', Body: b }), /غير مسموحة/));
  fail(S('saveForm', { Name: 'x', Body: '<p>x</p>', Fields: [{ k: '1bad', l: 'x' }] }), /خانات/);
  fail(S('saveForm', { Name: 'x', Body: '<p>x</p>', Fields: [{ k: 'a', l: 'x' }, { k: 'a', l: 'y' }] }), /خانات/);
  fail(S('saveForm', { Name: 'x', Body: '<p>x</p>', Fields: [{ k: 'a', l: '' }] }), /اسم كل خانة/);
  fail(S('saveForm', { Name: 'x', Body: '<p>x</p>', Base: 'bad base' }), /غير صحيح/);
  fail(S('saveForm', { Name: '', Body: '<p>x</p>' }), /اسم النموذج/);
  fail(S('saveForm', { Name: 'x', Body: '' }), /فارغ/);
  fail(S('saveForm', { Name: 'x', Body: '<p>' + 'ا'.repeat(60001) + '</p>' }), /طويل/);
  fail(S('saveForm', { ID: 'FRM-none', Name: 'x', Body: '<p>x</p>' }), /غير موجود/);
  // الصلاحيات: المعلم بلا صلاحية النماذج، والموظف يضيف ويعدّل ولا يحذف
  fail(run(TEACHER, 'saveForm', { Name: 'x', Body: '<p>x</p>' }), /صلاحية/);
  fail(run(TEACHER, 'saveLetter', { Kind: 'out', Subject: 'x' }), /صلاحية/);
  fail(S('deleteForm', { id: f1.id }), /صلاحية/);
  ok(A('deleteForm', { id: f1.id }));
  assert(!db.Forms.some(r => r.ID === f1.id));
  // المعلم بصلاحية مخصصة للنماذج (إضافة وتعديل) يحفظ
  ok(run(Object.assign({}, TEACHER, { perms: { forms: 've' } }), 'saveLetter', { Kind: 'in', Subject: 'وارد من معلم' }));

  // سجل الصادر: رقم مسلسل لكل (نوع × عام دراسي)
  ok(A('saveSettings', { values: { Academic_Year: '2026/2027' } }));
  db.Letters = [];
  const l1 = ok(S('saveLetter', { Kind: 'out', Date: '2026-12-01', Subject: 'خطاب 1', Party: 'الإدارة التعليمية', Form_ID: 'letter' }));
  assert(l1.no === 1 && l1.year === '2026/2027' && /^OUT-/.test(l1.id), JSON.stringify(l1));
  const l2 = ok(S('saveLetter', { Kind: 'out', Date: '2026-12-02', items: [{ Subject: 'أ', Ref: 'S:' + st.ID, Data: { inputs: { reason: 'غياب' } } }, { Subject: 'ب' }, { Subject: 'ج' }] }));
  assert.deepStrictEqual(l2.nos, [2, 3, 4]);
  assert.strictEqual(l2.ids.length, 3);
  assert.deepStrictEqual(JSON.parse(db.Letters.find(r => r.ID === l2.ids[0]).Data), { inputs: { reason: 'غياب' } });
  const in1 = ok(S('saveLetter', { Kind: 'in', Subject: 'تعليمات الامتحانات', Ext_Ref: '55/ت' }));
  assert.strictEqual(in1.no, 1, 'incoming numbering is separate');
  // الرقم المطبوع من الجهاز (بدون إنترنت) يُستخدم لو متاح، وإلا يأخذ أول رقم متاح برسالة
  assert.strictEqual(ok(S('saveLetter', { Kind: 'out', items: [{ Subject: 'د', No: 10 }] })).no, 10);
  const l4 = ok(S('saveLetter', { Kind: 'out', items: [{ Subject: 'هـ', No: 10 }, { Subject: 'و', No: 11 }] }));
  assert.deepStrictEqual(l4.nos, [5, 11]);
  assert(/رقم الصادر 10 كان مستخدماً، فسُجّل «هـ» برقم 5/.test(l4.renumbered), l4.renumbered);
  fail(S('saveLetter', { Kind: 'out', strict: true, items: [{ Subject: 'ز', No: 11 }] }), /الرقم 11 مستخدم في سجل الصادر/);
  // التعديل برقم مكرر مرفوض، وبرقم جديد مسموح
  fail(S('saveLetter', { ID: l1.id, No: 2 }), /مستخدم/);
  ok(S('saveLetter', { ID: l1.id, No: 20, Notes: 'حُفظ في ملف 3', Subject: 'خطاب 1 معدل' }));
  const r1 = db.Letters.find(r => r.ID === l1.id);
  assert(r1.No === 20 && r1.Notes === 'حُفظ في ملف 3' && r1.Subject === 'خطاب 1 معدل' && r1.Party === 'الإدارة التعليمية', JSON.stringify(r1));
  fail(S('saveLetter', { ID: 'OUT-none', Subject: 'x' }), /غير موجود/);
  fail(S('saveLetter', { Kind: 'x', Subject: 'a' }), /نوع القيد/);
  fail(S('saveLetter', { Kind: 'out', Subject: '' }), /موضوع/);
  fail(S('saveLetter', { Kind: 'out', Subject: 'a', No: '0' }), /رقم القيد/);
  fail(S('saveLetter', { Kind: 'out', Subject: 'a', Ref: 'bad ref' }), /مرجع/);
  fail(S('saveLetter', { Kind: 'out', Subject: 'a', Data: { b: '<img src=x onerror=alert(1)>' } }), /غير مسموحة/);
  fail(S('saveLetter', { Kind: 'out', Subject: 'a', Data: { b: 'ا'.repeat(40001) } }), /كبير/);
  fail(S('saveLetter', { Kind: 'out', items: [] }), /من 1 إلى 300/);
  // بدون عام دراسي في الإعدادات: العام من تاريخ المستند (يبدأ في أغسطس) والترقيم يبدأ من 1 لكل عام
  ok(A('saveSettings', { values: { Academic_Year: '' } }));
  assert.strictEqual(ok(S('saveLetter', { Kind: 'out', Date: '2027-03-01', Subject: 'x' })).year, '2026/2027');
  const ny = ok(S('saveLetter', { Kind: 'out', Date: '2027-09-01', Subject: 'y' }));
  assert(ny.year === '2027/2028' && ny.no === 1, JSON.stringify(ny));
  fail(S('deleteLetter', { id: l1.id }), /صلاحية/);
  ok(A('deleteLetter', { id: l1.id }));
  assert(!db.Letters.some(r => r.ID === l1.id));

  // الترويسة والشعار (المدير فقط)
  ok(A('saveSettings', { values: { Form_Head: JSON.stringify({ style: 'modern', lines: ['أ', '', 'ب'], color: '#123456', foot: 'تذييل' }), School_Logo: 'data:image/png;base64,iVBORw0KGgo=', Vice_Principal: 'محمود' } }));
  assert.deepStrictEqual(JSON.parse(set('Form_Head')), { style: 'modern', lines: ['أ', 'ب'], foot: 'تذييل' });
  assert(set('School_Logo').startsWith('data:image/png') && set('Vice_Principal') === 'محمود');
  ok(A('saveSettings', { values: { Form_Head: { style: 'x', color: '#1e3a8a' } } }));
  assert.deepStrictEqual(JSON.parse(set('Form_Head')), { color: '#1e3a8a' });
  fail(A('saveSettings', { values: { School_Logo: 'https://x/logo.png' } }));
  fail(A('saveSettings', { values: { School_Logo: 'data:image/svg+xml;base64,PHN2Zz4=' } }));
  fail(A('saveSettings', { values: { School_Logo: 'data:image/png;base64,' + 'A'.repeat(160001) } }), /كبير/);
  ok(A('saveSettings', { values: { School_Logo: '' } }));
  assert.strictEqual(set('School_Logo'), '');
  fail(S('saveSettings', { values: { Form_Head: '{}' } }), /صلاحية/);
}

// ===== حضور المعلمين بالتطبيق: الموقع ووقت الخادم والتسجيل اليدوي واعتماد الكشف =====
{
  const set = k => (db.Settings.find(r => r.Key === k) || {}).Value;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const msAt = (date, hm) => { // لحظة بتوقيت الجهاز
    const [h, m] = hm.split(':').map(Number), d = new Date(date + 'T00:00:00'); d.setHours(h, m, 0, 0); return d.getTime();
  };
  const T = db.Teachers.map(t => t.ID), D = '2026-12-06';
  const TEACH = { username: 'mona', role: 'teacher', teacherId: T[0] }, TEACH2 = { username: 'hoda', role: 'teacher', teacherId: T[1] };
  // الإعدادات: الافتراضي من أول حصة في المواعيد، والتحقق من القيم
  let R = E.ciRules('', '8:00 - 8:45, 8:45 - 9:30');
  assert.deepStrictEqual(R, { on: true, lat: null, lng: null, r: 200, far: true, start: '08:00', grace: 15, end: '', rest: false });
  assert.strictEqual(E.ciRules('{"start":"07:15","grace":"5","r":"10"}', '').r, 30, 'radius clamps to 30m');
  fail(A('saveSettings', { values: { Check_Rules: { lat: 30.1, lng: '' } } }), /معاً/);
  fail(A('saveSettings', { values: { Check_Rules: { lat: 95, lng: 31 } } }), /غير صحيح/);
  fail(A('saveSettings', { values: { Check_Rules: { r: 10 } } }), /30 إلى 5000/);
  fail(A('saveSettings', { values: { Check_Rules: { grace: 500 } } }), /مهلة/);
  fail(A('saveSettings', { values: { Check_Rules: { start: '7:3' } } }), /بداية الدوام/);
  fail(S('saveSettings', { values: { Check_Rules: {} } }), /صلاحية/);
  ok(A('saveSettings', { values: { Check_Rules: { lat: '30.0444196', lng: '31.2357116', r: '150', start: '07:30', grace: '15', end: '13:30', far: true } } }));
  assert.deepStrictEqual(JSON.parse(set('Check_Rules')), { on: 1, lat: 30.04442, lng: 31.235712, r: 150, far: 1, start: '07:30', grace: 15, end: '13:30', rest: 0 });
  R = E.ciRules(set('Check_Rules'), '');
  // المسافة والنطاق (مع سماح بخطأ GPS حتى 100 متر) والتأخير والانصراف المبكر
  assert(Math.abs(E.geoDist(30.0444, 31.2357, 30.0444, 31.2367) - 96) < 2, 'haversine ~96m');
  assert(E.ciInside(R, 140, 5) && E.ciInside(R, 240, 500) && !E.ciInside(R, 260, 500) && !E.ciInside(R, '', 0));
  assert.strictEqual(E.ciLateMin(R, '07:45'), 0); assert.strictEqual(E.ciLateMin(R, '07:46'), 16); assert.strictEqual(E.ciLateMin(R, '06:50'), 0);
  assert.strictEqual(E.ciEarlyMin(R, '12:30'), 60); assert.strictEqual(E.ciEarlyMin(R, '13:40'), 0);
  // المعلم: لنفسه فقط، داخل النطاق، أو من خارجه بسبب
  fail(S('checkIn', { kind: 'in', at: Date.now() }), /مربوط/);
  fail(run({ username: 'x', role: 'teacher', teacherId: 'nope' }, 'checkIn', { kind: 'in', at: Date.now() }), /غير موجودة/);
  fail(run(TEACH, 'checkIn', { kind: 'in' }), /الوقت/);
  fail(run(TEACH, 'checkIn', { kind: 'in', at: msAt(D, '07:40'), lat: 30.06, lng: 31.25, acc: 8 }), /خارج نطاق المدرسة \(على بعد 2\.\d كم\) — اكتب السبب/);
  fail(run(TEACH, 'checkIn', { kind: 'in', at: msAt(D, '07:40') }), /تعذّر تحديد موقعك — اكتب السبب/);
  const c1 = ok(run(TEACH, 'checkIn', { kind: 'in', at: msAt(D, '07:40'), lat: 30.0445, lng: 31.2358, acc: 12.4 }));
  assert.strictEqual(c1.id, 'CI-' + D + '-' + T[0]); assert.strictEqual(c1.time, '07:40'); assert.strictEqual(c1.late, 0);
  let row = db.CheckIns.find(r => r.ID === c1.id);
  assert.strictEqual(row.In_Ms, msAt(D, '07:40')); assert.strictEqual(row.In_Acc, 12); assert(row.In_Dist < 30 && row.In_Far === '' && row.In_By === '');
  assert(!('lat' in row) && !JSON.stringify(row).includes('31.2358'), 'no raw coordinates stored');
  fail(run(TEACH, 'checkIn', { kind: 'in', at: msAt(D, '07:50'), lat: 30.0445, lng: 31.2358 }), /سجّلت حضورك اليوم الساعة 07:40/);
  const o1 = ok(run(TEACH, 'checkIn', { kind: 'out', at: msAt(D, '12:30'), lat: 30.0445, lng: 31.2358, acc: 5 }));
  assert.strictEqual(o1.early, 60);
  fail(run(TEACH, 'checkIn', { kind: 'out', at: msAt(D, '13:00'), lat: 30.0445, lng: 31.2358 }), /انصرافك/);
  fail(run(TEACH2, 'checkIn', { kind: 'out', at: msAt(D, '13:00') }), /حضورك أولاً/);
  const c2 = ok(run(TEACH2, 'checkIn', { kind: 'in', at: msAt(D, '08:02'), lat: 30.06, lng: 31.25, acc: 9, why: 'مأمورية' }));
  assert(c2.far && c2.late === 32, JSON.stringify(c2));
  row = db.CheckIns.find(r => r.ID === c2.id);
  assert.strictEqual(row.In_Far, '1'); assert.strictEqual(row.In_Why, 'مأمورية');
  // المدير أوقف التسجيل من خارج النطاق / أوقف الميزة كلها
  ok(A('saveSettings', { values: { Check_Rules: Object.assign(JSON.parse(set('Check_Rules')), { far: 0 }) } }));
  fail(run(TEACH2, 'checkIn', { kind: 'out', at: msAt(D, '13:40'), lat: 30.06, lng: 31.25, why: 'سبب' }), /خارج نطاق المدرسة \(على بعد [\d.]+ كم\) — سجّل من داخل المدرسة/);
  ok(A('saveSettings', { values: { Check_Rules: Object.assign(JSON.parse(set('Check_Rules')), { on: 0 }) } }));
  fail(run(TEACH2, 'checkIn', { kind: 'out', at: msAt(D, '13:40'), lat: 30.0445, lng: 31.2358 }), /متوقف/);
  ok(A('saveSettings', { values: { Check_Rules: Object.assign(JSON.parse(set('Check_Rules')), { on: 1, far: 1 }) } }));
  // المعلم لا يسجّل يدوياً ولا يعتمد
  fail(run(TEACH, 'saveTeacherDay', { date: D, teacherId: T[0], in: '07:00' }), /صلاحية/);
  fail(run(TEACH, 'approveTeacherDay', { date: D }), /صلاحية/);
  // الإدارة: حضور يدوي (متأخر حسب الوقت)، إجازة بنوعها، خروج بإذن، وتعديل لا يمس تسجيل المعلم بموقعه
  ok(S('saveTeacherDay', { date: D, teacherId: T[2], in: '08:10', status: 'p', note: 'بدون موبايل' }));
  row = db.CheckIns.find(r => r.ID === 'CI-' + D + '-' + T[2]);
  assert(row.In === '08:10' && row.In_By === 's1' && row.In_Ms === '' && row.Note === 'بدون موبايل' && row.By === 's1');
  let tAtt = db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS');
  assert.strictEqual(tAtt.Live, '1'); assert.deepStrictEqual(JSON.parse(tAtt.Records), { [T[2]]: 'ت' });
  ok(S('saveTeacherDay', { date: D, teacherId: T[3], status: 'ع', leave: 'مرضية' }));
  fail(S('saveTeacherDay', { date: D, teacherId: T[3], status: 'ع', leave: 'سفر' }), /نوع الإجازة/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], status: 'p' }), /وقت الحضور/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], status: 'إ', in: '07:30' }), /وقت الخروج/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], in: '9:5' }), /غير صحيح/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], out: '12:00' }), /قبل الانصراف/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], in: '10:00', out: '09:00' }), /قبل وقت الحضور/);
  fail(S('saveTeacherDay', { date: D, teacherId: T[4], status: 'x' }), /الحالة/);
  fail(S('saveTeacherDay', { date: D, teacherId: 'nope', status: 'غ' }), /غير موجود/);
  ok(S('saveTeacherDay', { date: D, teacherId: T[4], in: '07:25', out: '10:00', status: 'إ' }));
  ok(S('saveTeacherDay', { date: D, teacherId: T[0], in: '07:40', note: 'تمام' }));
  row = db.CheckIns.find(r => r.ID === c1.id);
  assert(row.In_Ms === msAt(D, '07:40') && row.In_By === '' && row.In_Dist !== '' && row.Note === 'تمام', 'self check-in kept');
  ok(S('saveTeacherDay', { date: D, teacherId: T[0], in: '07:35' }));
  row = db.CheckIns.find(r => r.ID === c1.id);
  assert(row.In === '07:35' && row.In_Ms === '' && row.In_By === 's1' && row.In_Dist === '' && row.Out_Ms === msAt(D, '12:30'), 'manual correction replaces only the in-time');
  tAtt = db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS');
  assert.deepStrictEqual(JSON.parse(tAtt.Records), { [T[2]]: 'ت', [T[3]]: 'ع', [T[4]]: 'إ' });
  // الاعتماد: الإجازة والإذن يبقيان، من سجّل حاضر أو متأخر حسب وقته، والباقي غياب. الكشف يصبح كاملاً
  const n = db.Teachers.length;
  const ap = ok(S('approveTeacherDay', { date: D }));
  assert.deepStrictEqual([ap.absent, ap.late, ap.excused, ap.present], [n - 5, 2, 1, 4]);
  tAtt = db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS');
  const rec = JSON.parse(tAtt.Records);
  assert.strictEqual(tAtt.Live, ''); assert.strictEqual(tAtt.Absent, n - 5); assert.strictEqual(tAtt.Present, 4);
  assert(!rec[T[0]] && rec[T[1]] === 'ت' && rec[T[2]] === 'ت' && rec[T[3]] === 'ع' && rec[T[4]] === 'إ' && rec[T[5]] === 'غ');
  // متأخر جاء بعد الاعتماد: الاعتماد مرة أخرى يحدّث حالته من الغياب للتأخير
  ok(S('saveTeacherDay', { date: D, teacherId: T[5], in: '09:00' }));
  assert.strictEqual(JSON.parse(db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS').Records)[T[5]], 'غ', 'time alone does not change the approved code');
  ok(S('approveTeacherDay', { date: D }));
  assert.strictEqual(JSON.parse(db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS').Records)[T[5]], 'ت');
  // الاحتياط يرى الغائبين والإجازات من نفس الكشف
  // يوم الراحة: المعلم بلا حصص في هذا اليوم لا يُحسب غائباً لو فعّله المدير
  const day = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'].indexOf(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][new Date('2026-12-07T12:00:00').getDay()]);
  {
    assert.strictEqual(day, 1);
    // جدول صغير: 3 معلمين لهم حصص يوم الاثنين، والباقي يوم راحتهم
    // (حفظ الإعدادات يطابق الجدول مع الخطة، فنضع الجدول بعده)
    ok(A('saveSettings', { values: { Check_Rules: Object.assign(JSON.parse(set('Check_Rules')), { rest: 1 }) } }));
    const savedTT = db.Timetable;
    db.Timetable = [T[0], T[1], T[2]].map((t, i) => E.norm('Timetable', { ID: 'TT' + i, Class_ID: db.Classes[i].ID, Day: day, Period: 0, Subject_ID: db.Subjects[0].ID, Teacher_ID: t }));
    const free = T.filter(id => ![T[0], T[1], T[2]].includes(id));
    const ap2 = ok(S('approveTeacherDay', { date: '2026-12-07' }));
    assert.strictEqual(ap2.absent, n - free.length);
    assert.strictEqual(ap2.absent, 3);
    db.Timetable = savedTT;
    ok(A('saveSettings', { values: { Check_Rules: Object.assign(JSON.parse(set('Check_Rules')), { rest: 0 }) } }));
    assert.strictEqual(ok(S('approveTeacherDay', { date: '2026-12-07' })).absent, n);
  }
  fail(S('approveTeacherDay', { date: '2099-01-01' }), /لم يأتِ/);
  // شاشة الحضور القديمة تحفظ كشفاً كاملاً (Live فارغ) كما كانت
  ok(A('saveAttendance', { Date: '2026-12-08', Kind: 'معلمين', Records: { [T[0]]: 'غ' } }));
  assert.strictEqual(db.Attendance.find(r => r.ID === 'ATT-2026-12-08-TEACHERS').Live, '');
  // تسجيل غياب لمعلم سجّل حضوره: يُمسح وقته حتى لا يُحسب حاضراً عند الاعتماد
  ok(S('saveTeacherDay', { date: D, teacherId: T[5], status: 'غ', note: 'غادر بدون إذن' }));
  row = db.CheckIns.find(r => r.ID === 'CI-' + D + '-' + T[5]);
  assert(row && row.In === '' && row.In_Ms === '' && row.Out === '' && row.Note === 'غادر بدون إذن', 'absent clears times');
  assert.strictEqual(JSON.parse(db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS').Records)[T[5]], 'غ');
  ok(S('approveTeacherDay', { date: D }));
  assert.strictEqual(JSON.parse(db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS').Records)[T[5]], 'غ', 'absent stays absent after approval');
  // مسح تسجيل اليوم لمعلم: يحذف تسجيله ورمزه
  ok(S('saveTeacherDay', { date: D, teacherId: T[4], clear: true }));
  assert(!db.CheckIns.some(r => r.ID === 'CI-' + D + '-' + T[4]));
  assert(!JSON.parse(db.Attendance.find(r => r.ID === 'ATT-' + D + '-TEACHERS').Records)[T[4]]);
  // المعاينة على الشاشة = نفس حساب الاعتماد
  assert.deepStrictEqual(E.ciApproveCodes(['a', 'b', 'c', 'd', 'e'], { a: 'ع', b: 'غ', e: 'ت' }, { b: '07:50', c: '07:31' }, R, {}), { a: 'ع', b: 'ت', c: '', d: 'غ', e: 'ت' });
  assert.strictEqual(E.ciTime({ In: '06:00', In_Ms: msAt(D, '07:40') }, 'In'), '07:40', 'displayed time comes from server ms');
  assert.ok(tz);
}
console.log('all engine tests passed');
