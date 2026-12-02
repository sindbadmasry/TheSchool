// اختبار الباك اند (Code.gs) على محاكي Apps Script: node tests/backend.test.js
const assert = require('assert');
const { createGas } = require('./gas-mock');

const gas = createGas();
const ok = r => { assert(r.success, JSON.stringify(r)); return r; };
const fail = (r, re) => { assert(!r.success, 'expected failure: ' + JSON.stringify(r)); if (re) assert(re.test(r.error), r.error); };

ok(gas.call({ action: 'ping' }));
fail(gas.call({ action: 'login', data: { username: 'admin', password: 'x' } }), /غير صحيحة/);
const admin = ok(gas.call({ action: 'login', data: { username: 'admin', password: 'admin' } })).token;
const A = (action, data) => gas.call({ action, data, token: admin });
fail(gas.call({ action: 'getAllData', token: 'bad.token' }));

let d = ok(A('getAllData'));
assert.deepStrictEqual(JSON.parse(d.Settings.find(s => s.Key === 'Days').Value).length, 5);

ok(A('loadDemoData'));
fail(A('loadDemoData'), /فارغة/);
d = ok(A('getAllData'));
assert.strictEqual(d.Classes.length, 6); assert.strictEqual(d.Teachers.length, 12); assert.strictEqual(d.Students.length, 72);
assert(d.Teachers[0].Phone.startsWith('0'), 'teacher phone keeps leading zero: ' + d.Teachers[0].Phone);
assert(d.Students[0].Guardian_Phone.startsWith('011'), 'guardian phone keeps leading zero');

// طالب جديد بهاتف يبدأ بصفر
const cls = d.Classes[0].ID;
ok(A('saveStudent', { Name: 'طالب اختبار', Class_ID: cls, Guardian_Phone: '01001234567', Birth_Date: '2015-03-04' }));
d = ok(A('getAllData'));
const st = d.Students.find(s => s.Name === 'طالب اختبار');
assert.strictEqual(st.Guardian_Phone, '01001234567');
assert.strictEqual(st.Birth_Date, '2015-03-04');
assert.strictEqual(st.Code, '73');

// استيراد
const imp = ok(A('importStudents', { Class_ID: cls, rows: [{ Name: 'أ' }, { Name: 'ب', Guardian_Phone: '0122' }, { Name: '' }] }));
assert.strictEqual(imp.count, 2);

// الحضور: إنشاء ثم تعديل (upsert)
ok(A('saveAttendance', { Date: '2026-11-29', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'غ', x: 'zz' } }));
ok(A('saveAttendance', { Date: '2026-11-29', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ت' } }));
d = ok(A('getAllData'));
const att = d.Attendance.filter(r => r.Class_ID === cls);
assert.strictEqual(att.length, 1);
assert.strictEqual(att[0].Date, '2026-11-29');
assert.deepStrictEqual(JSON.parse(att[0].Records), { [st.ID]: 'ت' });
assert.strictEqual(att[0].Late, 1); assert.strictEqual(att[0].Present, 15);

// الجدول
const asg = d.Assignments.filter(a => a.Class_ID === cls);
ok(A('saveTimetable', { rows: [{ Class_ID: cls, Day: 0, Period: 0, Subject_ID: asg[0].Subject_ID, Teacher_ID: asg[0].Teacher_ID, Assignment_ID: asg[0].ID, Locked: true }] }));
fail(A('saveTimetable', { rows: [{ Class_ID: cls, Day: 0, Period: 0 }, { Class_ID: cls, Day: 0, Period: 0 }] }), /نفس الوقت/);
d = ok(A('getAllData'));
assert.strictEqual(d.Timetable.length, 1); assert.strictEqual(d.Timetable[0].Locked, 'نعم');
ok(A('saveTimetable', { rows: [] }));
assert.strictEqual(ok(A('getAllData')).Timetable.length, 0);

// الدرجات
const ex = ok(A('saveExam', { Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Term: 'الترم الأول' }));
fail(A('saveExam', { ID: ex.id, Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Scores: { [st.ID]: 25 } }), /غير صحيحة/);
ok(A('saveExam', { ID: ex.id, Name: 'شهر أكتوبر', Class_ID: cls, Subject_ID: asg[0].Subject_ID, Date: '2026-10-30', Max_Score: 20, Pass_Score: 10, Scores: { [st.ID]: 17.5, other: 'غ' } }));
d = ok(A('getAllData'));
assert.deepStrictEqual(JSON.parse(d.Exams[0].Scores), { [st.ID]: 17.5, other: 'غ' });

// المالية
ok(A('saveFeePayment', { Student_ID: st.ID, Amount: 1000, Date: '2026-11-01' }));
fail(A('deleteStudent', { id: st.ID }), /مدفوعات/);
fail(A('deleteClass', { id: cls }), /طلاب/);

// المستخدمين والصلاحيات
fail(A('addUser', { username: 't1', password: '1234', role: 'teacher' }), /المعلم/);
ok(A('addUser', { username: 't1', password: '1234', role: 'teacher', teacherId: d.Teachers[0].ID }));
ok(A('addUser', { username: 's1', password: '1234', role: 'staff' }));
const tl = ok(gas.call({ action: 'login', data: { username: 't1', password: '1234' } }));
assert.strictEqual(tl.user.teacherId, d.Teachers[0].ID);
const T = (action, data) => gas.call({ action, data, token: tl.token });
const td = ok(T('getAllData'));
assert.strictEqual(td.FeePayments.length, 0, 'teacher cannot see fees'); assert.strictEqual(td.Users.length, 0);
ok(T('saveAttendance', { Date: '2026-11-30', Kind: 'طلاب', Class_ID: cls, Records: {} }));
fail(T('saveAttendance', { Date: '2026-11-30', Kind: 'معلمين', Records: {} }), /للإدارة/);
fail(T('saveStudent', { Name: 'x', Class_ID: cls }), /صلاحية/);
fail(T('saveTimetable', { rows: [] }), /صلاحية/);
const sl = ok(gas.call({ action: 'login', data: { username: 's1', password: '1234' } }));
ok(gas.call({ action: 'saveFeePayment', token: sl.token, data: { Student_ID: st.ID, Amount: 50 } }));
fail(gas.call({ action: 'deleteFeePayment', token: sl.token, data: { id: 'x' } }), /صلاحية/);
ok(T('changePassword', { oldPassword: '1234', newPassword: '5678' }));
ok(gas.call({ action: 'login', data: { username: 't1', password: '5678' } }));

// الإعدادات
fail(A('saveSettings', { values: { Periods_Per_Day: 20 } }), /12/);
ok(A('saveSettings', { values: { Days: ['السبت', 'الأحد'], Periods_Per_Day: '6', School_Name: 'مدرسة النور', Hack: 'x' } }));
d = ok(A('getAllData'));
assert.strictEqual(d.Settings.find(s => s.Key === 'Periods_Per_Day').Value, '6');
assert(!d.Settings.find(s => s.Key === 'Hack'));
// الاستيراد من Excel
fail(A('bulkImport', {}), /لا يحتوي/);
fail(A('bulkImport', { students: [{ _row: 4, Name: 'س', Class: 'فصل غير موجود' }] }), /الطلاب - صف 4: الفصل "فصل غير موجود" غير موجود/);
fail(A('bulkImport', { classes: [{ _row: 2, Name: 'س', Homeroom: 'مجهول' }] }), /رائد الفصل/);
let imp2 = ok(A('bulkImport', {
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
d = ok(A('getAllData'));
const newT = d.Teachers.find(t => t.Name === 'معلم جديد');
assert.strictEqual(newT.Phone, '01234567890'); assert.strictEqual(Number(newT.Max_Per_Day), 5);
assert.strictEqual(d.Teachers.find(t => t.Name === 'أحمد محمود').Phone, '01111111111');
const c4 = d.Classes.find(c => c.Name === 'رابع أ');
assert.strictEqual(c4.Homeroom_Teacher_ID, newT.ID);
assert.strictEqual(d.Classes.find(c => c.Name === 'الأول أ').Room, '999');
const moved = d.Students.find(s => s.Code === '73');
assert.strictEqual(moved.Name, 'طالب اختبار معدل'); assert.strictEqual(moved.Class_ID, c4.ID);
assert.strictEqual(moved.Guardian_Phone, '01001234567', 'empty cell keeps old value');
const ns = d.Students.find(s => s.Name === 'طالب مستورد');
assert.strictEqual(ns.Gender, 'أنثى'); assert.strictEqual(ns.Guardian_Phone, '01022223333'); assert.strictEqual(ns.Birth_Date, '2016-01-02');
assert(d.Students.find(s => s.Code === '2026001'));
assert(typeof d.Students[0].Created_At === 'string' && d.Students[0].Created_At.includes('T'), 'Created_At kept as date');
// الموظف يستورد الطلاب فقط
fail(gas.call({ action: 'bulkImport', token: sl.token, data: { subjects: [{ Name: 'x' }] } }), /للمدير فقط/);
ok(gas.call({ action: 'bulkImport', token: sl.token, data: { students: [{ _row: 2, Name: 'طالب الموظف', Class: 'رابع أ' }] } }));
fail(T('bulkImport', { students: [{ Name: 'x', Class: 'رابع أ' }] }), /صلاحية/);
console.log('all backend tests passed');
