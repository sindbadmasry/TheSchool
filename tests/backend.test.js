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
console.log('all backend tests passed');
