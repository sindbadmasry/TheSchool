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
// هروب وخروج بإذن: يُحسبان حضوراً لليوم مع عدّ منفصل، والهروب غير مسموح في حضور المعلمين
const others = d.Students.filter(s => s.Class_ID === cls && s.ID !== st.ID);
ok(A('saveAttendance', { Date: '2026-11-28', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ه', [others[0].ID]: 'إ', [others[1].ID]: 'غ' } }));
let a2 = ok(A('getAllData')).Attendance.find(r => r.ID === 'ATT-2026-11-28-' + cls);
assert.strictEqual(a2.Escaped, 1); assert.strictEqual(a2.Permitted, 1); assert.strictEqual(a2.Absent, 1); assert.strictEqual(a2.Present, 14);
const tch = d.Teachers.slice(0, 2).map(t => t.ID);
ok(A('saveAttendance', { Date: '2026-11-28', Kind: 'معلمين', Records: { [tch[0]]: 'ه', [tch[1]]: 'إ' } }));
a2 = ok(A('getAllData')).Attendance.find(r => r.Kind === 'معلمين' && r.Date === '2026-11-28');
assert.deepStrictEqual(JSON.parse(a2.Records), { [tch[1]]: 'إ' }); assert.strictEqual(a2.Escaped, 0); assert.strictEqual(a2.Permitted, 1);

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
// المزامنة الجزئية: getData يجلب الشيتات المتغيرة فقط، والكتابة ترجع ما تغيّر
let g = ok(A('getData', {}));
assert(Object.keys(g.data).length === 13 && !g.data.Users[0].Password_Hash);
const known = g.versions;
const locksBefore = gas.locks;
g = ok(A('getData', { versions: known }));
assert.strictEqual(Object.keys(g.data).length, 0, 'nothing changed');
assert.strictEqual(gas.locks, locksBefore, 'reads take no lock');
const w = ok(gas.call({ action: 'saveAttendance', token: admin, versions: known, data: { Date: '2026-12-01', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'غ' } } }));
assert.deepStrictEqual(Object.keys(w.changes), ['Attendance']);
assert.strictEqual(w.changes.Attendance.rows.length, 1, 'only the saved row');
assert.strictEqual(w.changes.Attendance.rows[0].ID, 'ATT-2026-12-01-' + cls);
assert(w.versions.Attendance > known.Attendance && w.versions.Students === known.Students);
g = ok(A('getData', { versions: w.versions }));
assert.strictEqual(Object.keys(g.data).length, 0);
// مستخدم آخر عدّل نفس الشيت: الرد يرجع الشيت كاملاً
ok(gas.call({ action: 'saveAttendance', token: sl.token, data: { Date: '2026-12-02', Kind: 'طلاب', Class_ID: cls, Records: {} } }));
const w2 = ok(gas.call({ action: 'saveAttendance', token: admin, versions: w.versions, data: { Date: '2026-12-03', Kind: 'طلاب', Class_ID: cls, Records: {} } }));
assert(Array.isArray(w2.changes.Attendance.full), 'stale -> full sheet');
g = ok(A('getData', { versions: w.versions }));
assert.deepStrictEqual(Object.keys(g.data), ['Attendance']);
// الحذف
const del = ok(gas.call({ action: 'deleteAttendance', token: admin, versions: w2.versions, data: { id: 'ATT-2026-12-03-' + cls } }));
assert.deepStrictEqual(del.changes.Attendance, { rows: [], deleted: ['ATT-2026-12-03-' + cls] });
// تعديل يدوي في الشيت يرفع الإصدار
gas.edit('Students');
g = ok(A('getData', { versions: del.versions }));
assert.deepStrictEqual(Object.keys(g.data), ['Students']);
// المستخدمين: لا كلمات مرور، والمعلم لا يرى المستخدمين
const u = ok(gas.call({ action: 'addUser', token: admin, versions: del.versions, data: { username: 'x2', password: '1234', role: 'staff' } }));
assert(u.changes.Users.full.every(x => !('Password_Hash' in x)));
const tc = ok(gas.call({ action: 'changePassword', token: tl.token, versions: {}, data: { oldPassword: '5678', newPassword: '5678' } }));
assert.deepStrictEqual(tc.changes.Users.full, []);
// حذف مستخدم ينهي جلسته فوراً رغم الكاش
const x2 = ok(gas.call({ action: 'login', data: { username: 'x2', password: '1234' } }));
ok(gas.call({ action: 'getData', token: x2.token, data: {} }));
ok(A('deleteUser', { username: 'x2' }));
fail(gas.call({ action: 'getData', token: x2.token, data: {} }), /انتهت الجلسة/);
// الكتابة الفاشلة بعد كتابة جزئية ترفع الإصدار أيضاً
const vb = ok(A('getData', { force: true })).versions;
fail(A('bulkImport', { subjects: [{ _row: 2, Name: 'مادة جزئية' }], teachers: [{ _row: 2, Name: '' }] }), /اسم المعلم/);
assert(ok(A('getData', { versions: vb })).data.Subjects, 'partial write bumps version');
// الحفظ من طابور الجهاز: رقم الإيصال من الجهاز، وإعادة الإرسال لا تكرر الدفعة
const pay = { ID: 'RCP-ABC123XYZ', Date: '2026-12-02', Student_ID: st.ID, Amount: 150 };
const nPay = () => ok(A('getData', { force: true })).data.FeePayments.length;
const before0 = nPay();
let r1 = ok(gas.call({ action: 'saveFeePayment', token: admin, requestId: 'req12345abc', data: pay }));
assert.strictEqual(r1.id, 'RCP-ABC123XYZ');
let r2 = ok(gas.call({ action: 'saveFeePayment', token: admin, requestId: 'req12345abc', data: pay }));
assert(r2.duplicate && r2.id === 'RCP-ABC123XYZ', 'same requestId -> duplicate');
r2 = ok(gas.call({ action: 'saveFeePayment', token: admin, requestId: 'other999999', data: pay }));
assert(r2.duplicate, 'same receipt id -> duplicate');
assert.strictEqual(nPay(), before0 + 1, 'payment saved once');
fail(A('saveFeePayment', Object.assign({}, pay, { ID: 'BAD id' })), /رقم غير صالح/);
const exq = ok(A('saveExpense', { ID: 'EXP-QQ1234', Date: '2026-12-02', Description: 'كهرباء', Amount: 50 }));
assert.strictEqual(exq.id, 'EXP-QQ1234');
assert(ok(A('saveExpense', { ID: 'EXP-QQ1234', Date: '2026-12-02', Description: 'كهرباء', Amount: 50 })).duplicate);
// الأرشفة: since يحمّل الحضور والمالية من تاريخ معين فقط
ok(A('saveAttendance', { Date: '2024-10-01', Kind: 'طلاب', Class_ID: cls, Records: {} }));
ok(A('saveFeePayment', { Date: '2024-10-01', Student_ID: st.ID, Amount: 10 }));
let all = ok(A('getData', { force: true })).data;
let cur = ok(gas.call({ action: 'getData', token: admin, since: '2026-08-01', data: { force: true } })).data;
assert(all.Attendance.some(r => r.Date === '2024-10-01') && !cur.Attendance.some(r => r.Date < '2026-08-01'));
assert(all.FeePayments.length > cur.FeePayments.length && cur.FeePayments.every(r => r.Date >= '2026-08-01'));
assert.strictEqual(cur.Students.length, all.Students.length, 'undated sheets not filtered');
const ws = ok(gas.call({ action: 'saveAttendance', token: admin, since: '2026-08-01', versions: {}, data: { Date: '2026-12-05', Kind: 'طلاب', Class_ID: cls, Records: {} } }));
assert(ws.changes.Attendance.full.every(r => r.Date >= '2026-08-01'), 'full change respects since');
console.log('all backend tests passed');
