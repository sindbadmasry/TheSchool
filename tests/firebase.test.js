/**
 * اختبار تشغيل التطبيق على Firebase (بدون سيرفر) على المحاكي الحقيقي لـ Firestore و Auth مع قواعد الأمان.
 * التشغيل: npm run test:firebase   (يتطلب Java)
 */
const assert = require('assert');
const firebase = require('firebase/compat/app');
require('firebase/compat/auth');
require('firebase/compat/firestore');
firebase.firestore.setLogLevel('silent');
const SchoolFirebase = require('../firebase-backend.js');

const FS_HOST = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
const AUTH_URL = 'http://' + (process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-school';
const config = { apiKey: 'demo-key', authDomain: PROJECT + '.firebaseapp.com', projectId: PROJECT, appId: 'demo-app' };

let n = 0;
function newApp() {
  const app = firebase.initializeApp(config, 'c' + (n++));
  app.firestore().useEmulator(FS_HOST[0], Number(FS_HOST[1]));
  app.auth().useEmulator(AUTH_URL, { disableWarnings: true });
  return app;
}

/** عميل مبسّط يحاكي ما يفعله app.js: كاش البيانات + الإصدارات + تطبيق التغييرات */
function client(school) {
  const app = newApp();
  const b = SchoolFirebase.create({ firebase, app, emulatorAuth: AUTH_URL });
  const c = {
    b, app, versions: {}, data: {}, since: '', school: school || '',
    call(action, data, requestId) {
      if (action === 'login') data = Object.assign({ school: c.school }, data);
      return b.call(action, data, { versions: c.versions, since: c.since, requestId, cache: c.data, school: c.school });
    },
    async sync(force) {
      const r = await b.call('getData', { versions: force ? {} : c.versions, force: !!force }, { since: c.since, cache: c.data, school: c.school });
      ok(r);
      Object.assign(c.data, r.data);
      c.versions = r.versions;
      return r;
    },
    async run(action, data, requestId) {
      const r = await c.call(action, data, requestId);
      if (r.success) c.apply(r);
      return r;
    },
    apply(res) {
      Object.keys(res.changes || {}).forEach(name => {
        const ch = res.changes[name];
        if (ch.full) { c.data[name] = ch.full; return; }
        const key = { Users: 'Username', Settings: 'Key' }[name] || 'ID';
        let arr = (c.data[name] || []).slice();
        (ch.rows || []).forEach(r => { const i = arr.findIndex(x => String(x[key]) === String(r[key])); if (i >= 0) arr[i] = r; else arr.push(r); });
        const del = new Set((ch.deleted || []).map(String));
        arr = arr.filter(r => !del.has(String(r[key])));
        c.data[name] = arr;
        if (res.versions && res.versions[name] !== undefined) c.versions[name] = res.versions[name];
      });
    }
  };
  return c;
}
const ok = r => { assert(r && r.success, JSON.stringify(r)); return r; };
const fail = (r, re) => { assert(r && !r.success, 'expected failure: ' + JSON.stringify(r)); if (re) assert(re.test(r.error), r.error); return r; };
const denied = async p => { try { await p; } catch (e) { assert.strictEqual(e.code, 'permission-denied', e.message); return; } assert.fail('expected permission-denied'); };

async function clearEmulators() {
  const http = require('http');
  const del = url => new Promise((res, rej) => { const r = http.request(url, { method: 'DELETE' }, x => { x.resume(); x.on('end', res); }); r.on('error', rej); r.end(); });
  await del(`http://${FS_HOST.join(':')}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
  await del(`${AUTH_URL}/emulator/v1/projects/${PROJECT}/accounts`);
}

async function main() {
  await clearEmulators();
  const step = async (name, fn) => { process.stdout.write('• ' + name + ' ... '); await fn(); console.log('ok'); };

  const A = client();
  await step('أول تشغيل: إنشاء حساب المدير', async () => {
    ok(await A.call('ping'));
    const r = await A.call('login', { username: 'admin', password: 'secret1' });
    assert(r.needsSetup, JSON.stringify(r));
    fail(await A.call('setup', { username: 'admin', password: '123' }), /6 أحرف/);
    ok(await A.call('setup', { username: 'admin', password: 'secret1' }));
    fail(await client().call('setup', { username: 'x', password: 'secret2' }), /من قبل/);
    const s = await A.sync();
    assert.strictEqual(s.me.role, 'admin');
    assert(A.data.Settings.find(x => x.Key === 'School_Name'));
    assert.deepStrictEqual(A.data.Users.map(u => u.Username), ['admin']);
  });

  await step('تسجيل الدخول من جهاز آخر', async () => {
    const X = client();
    fail(await X.call('login', { username: 'admin', password: 'wrong12' }), /غير صحيحة/);
    fail(await X.call('login', { username: 'nobody', password: 'wrong12' }), /غير صحيحة/);
    ok(await X.call('login', { username: 'admin', password: 'secret1' }));
  });

  let cls, st;
  await step('بيانات تجريبية + منطق engine.js', async () => {
    ok(await A.run('loadDemoData', {}));
    assert.strictEqual(A.data.Students.length, 72);
    assert.strictEqual(A.data.Classes.length, 6);
    fail(await A.run('loadDemoData', {}), /فارغة/);
    cls = A.data.Classes[0].ID;
    st = A.data.Students.find(s => s.Class_ID === cls);
    // جهاز آخر يقرأ نفس البيانات من Firestore
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    assert.strictEqual(B.data.Students.length, 72);
    assert.strictEqual(B.data.Assignments.length, A.data.Assignments.length);
    assert.strictEqual(B.data.Students.find(s => s.ID === st.ID).Guardian_Phone, st.Guardian_Phone, 'phones stay text');
    assert(/^0/.test(st.Guardian_Phone));
  });

  await step('جهاز بنسخة قديمة لا يمسح تعديلات جهاز آخر (دمج الحقول المعدلة فقط)', async () => {
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    const t = A.data.Teachers[0], s0 = A.data.Students[0];
    // A يعدّل نصاب المعلم وهاتف ولي الأمر
    ok(await A.run('saveTeacher', Object.assign({}, t, { Quota: 20 })));
    ok(await A.run('saveStudent', Object.assign({}, s0, { Guardian_Phone: '01111111111' })));
    // B (لم يتزامن) يعدّل حقولاً أخرى في نفس الصفوف من نسخته القديمة
    const tb = B.data.Teachers.find(x => x.ID === t.ID), sb = B.data.Students.find(x => x.ID === s0.ID);
    assert.strictEqual(tb.Quota, '', 'B is stale');
    const wb = ok(await B.run('saveTeacher', Object.assign({}, tb, { Phone: '01299999999' })));
    assert.strictEqual(wb.changes.Teachers.rows[0].Quota, 20, 'B gets the merged row back');
    ok(await B.run('saveStudent', Object.assign({}, sb, { Notes: 'ملاحظة' })));
    await A.sync();
    const ta = A.data.Teachers.find(x => x.ID === t.ID), sa = A.data.Students.find(x => x.ID === s0.ID);
    assert.strictEqual(ta.Quota, 20); assert.strictEqual(ta.Phone, '01299999999');
    assert.strictEqual(sa.Guardian_Phone, '01111111111'); assert.strictEqual(sa.Notes, 'ملاحظة');
    // وتعديل نفس الحقل: آخر حفظ هو المعتمد
    ok(await B.run('saveTeacher', Object.assign({}, B.data.Teachers.find(x => x.ID === t.ID), { Quota: 18 })));
    await A.sync();
    assert.strictEqual(A.data.Teachers.find(x => x.ID === t.ID).Quota, 18);
  });

  await step('الحفظ يرجع ما تغيّر فقط + المزامنة التفاضلية', async () => {
    const before = await A.sync();
    assert.strictEqual(Object.keys(before.data).length, 0, 'nothing changed');
    const w = ok(await A.run('saveAttendance', { Date: '2026-12-01', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'غ' } }));
    assert.deepStrictEqual(Object.keys(w.changes), ['Attendance']);
    assert.strictEqual(w.changes.Attendance.rows.length, 1);
    const row = w.changes.Attendance.rows[0];
    assert.strictEqual(row.ID, 'ATT-2026-12-01-' + cls);
    assert.strictEqual(row.Absent, 1); assert.strictEqual(row.Present, 11);
    assert(w.versions.Attendance > 0);
    assert.strictEqual(Object.keys((await A.sync()).data).length, 0, 'adopted version');
    // هروب وخروج بإذن (التعديل خلال اليوم يعيد كتابة نفس الصف)
    const ew = ok(await A.run('saveAttendance', { Date: '2026-12-01', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ه' } }));
    const er = ew.changes.Attendance.rows[0];
    assert.strictEqual(er.ID, row.ID); assert.strictEqual(er.Escaped, 1); assert.strictEqual(er.Absent, 0); assert.strictEqual(er.Present, 12);
    ok(await A.run('saveAttendance', { Date: '2026-12-01', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'غ' } }));
    await A.sync();
    // مستخدم آخر يعدّل الحضور: المزامنة تجلب شيت الحضور فقط وتدمج الصفوف
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    ok(await B.run('saveAttendance', { Date: '2026-12-02', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    ok(await B.run('saveAttendance', { Date: '2026-12-01', Kind: 'طلاب', Class_ID: cls, Records: { [st.ID]: 'ت' } }));
    const d = await A.sync();
    assert.deepStrictEqual(Object.keys(d.data), ['Attendance']);
    assert.strictEqual(A.data.Attendance.length, 2);
    assert.strictEqual(A.data.Attendance.find(r => r.Date === '2026-12-01').Late, 1);
    // حفظ من نسخة قديمة: الصف يرجع لكن بدون اعتماد الإصدار، فالمزامنة التالية تكمل الناقص
    ok(await B.run('saveAttendance', { Date: '2026-12-03', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    const w2 = ok(await A.run('saveAttendance', { Date: '2026-12-04', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    assert.strictEqual(w2.versions.Attendance, undefined, 'stale -> no version');
    await A.sync();
    assert.strictEqual(A.data.Attendance.length, 4);
    // الحذف
    const del = ok(await A.run('deleteAttendance', { id: 'ATT-2026-12-04-' + cls }));
    assert.deepStrictEqual(del.changes.Attendance.deleted, ['ATT-2026-12-04-' + cls]);
    await B.sync();
    assert.strictEqual(B.data.Attendance.length, 3);
  });

  await step('منع التكرار: نفس الطلب أو نفس رقم الإيصال', async () => {
    await A.sync();
    const pay = { ID: 'RCP-ABC123XYZ', Date: '2026-12-02', Student_ID: st.ID, Amount: 150 };
    const r1 = ok(await A.run('saveFeePayment', pay, 'req12345abc'));
    assert.strictEqual(r1.id, 'RCP-ABC123XYZ');
    const r2 = ok(await A.call('saveFeePayment', pay, 'req12345abc'));
    assert(r2.duplicate && r2.id === 'RCP-ABC123XYZ', JSON.stringify(r2));
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    const r3 = ok(await B.call('saveFeePayment', pay, 'other999999'));
    assert(r3.duplicate, 'same receipt id');
    // جهاز لم يرَ الإيصال بعد (كاش قديم) يرسل نفس الرقم: لا يتكرر في Firestore
    const C = client();
    ok(await C.call('login', { username: 'admin', password: 'secret1' }));
    await C.sync();
    C.data.FeePayments = [];
    ok(await C.call('saveFeePayment', pay, 'third999999'));
    await A.sync();
    assert.strictEqual(A.data.FeePayments.filter(p => p.ID === pay.ID).length, 1);
    assert.strictEqual(A.data.FeePayments.find(p => p.ID === pay.ID).Amount, 150);
    // كل عمليات الكتابة (وليس الإيصالات فقط) تحمل رقم طلب: العملية التي وصلت وانقطع ردها ثم أُعيد إرسالها من طابور الجهاز
    // لا تتكرر، وأرقام السجلات الجديدة هي نفسها على الجهاز (بدون نت) وعلى الخادم
    const SchoolEngine = require('../engine.js');
    const at = Date.parse('2026-12-02T10:00:00Z'), rq = 'reqclass00001';
    const before = JSON.parse(JSON.stringify(A.data));
    const cls = { Name: 'فصل برقم طلب', Grade: 'الأول' };
    const local = SchoolEngine.run('saveClass', cls, { username: 'admin', role: 'admin' }, before, { seed: rq, at });
    const localId = local.mem.Classes.find(c => c.Name === cls.Name).ID;
    ok(await A.b.call('saveClass', cls, { versions: A.versions, requestId: rq, at, cache: before, school: '' }));
    const again = ok(await A.b.call('saveClass', cls, { versions: A.versions, requestId: rq, at, cache: before, school: '' }));
    assert(again.duplicate, 'retried request applied twice: ' + JSON.stringify(again));
    await A.sync(true);
    const made = A.data.Classes.filter(c => c.Name === cls.Name);
    assert(made.length === 1 && made[0].ID === localId, JSON.stringify({ made, localId }));
    ok(await A.run('deleteClass', { id: localId }));
  });

  let staff, teacher, tch;
  await step('المستخدمين والصلاحيات', async () => {
    tch = A.data.Teachers[0].ID;
    fail(await A.call('addUser', { username: 'sara', password: '12', role: 'staff' }), /6 أحرف/);
    ok(await A.run('addUser', { username: 'sara', password: 'pass123', role: 'staff' }));
    ok(await A.run('addUser', { username: 'mona', password: 'pass123', role: 'teacher', teacherId: tch }));
    fail(await A.call('addUser', { username: 'sara', password: 'pass123', role: 'staff' }), /موجود/);
    await A.sync();
    assert.deepStrictEqual(A.data.Users.map(u => u.Username).sort(), ['admin', 'mona', 'sara']);
    staff = client(); ok(await staff.call('login', { username: 'sara', password: 'pass123' })); await staff.sync();
    teacher = client(); const tl = ok(await teacher.call('login', { username: 'mona', password: 'pass123' })); await teacher.sync();
    assert.strictEqual(tl.user.teacherId, tch);
    // المعلم لا يرى المالية ولا المستخدمين
    assert.strictEqual(teacher.data.FeePayments.length, 0);
    assert.strictEqual(teacher.data.Users.length, 0);
    assert.strictEqual(teacher.data.Students.length, 72);
    await denied(teacher.app.firestore().collection('data').doc('FeePayments').collection('buckets').get());
    await denied(teacher.app.firestore().collection('users').get());
    // المعلم يسجل الحضور والدرجات فقط
    ok(await teacher.run('saveAttendance', { Date: '2026-12-05', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    fail(await teacher.call('saveAttendance', { Date: '2026-12-05', Kind: 'معلمين', Records: {} }), /حضور المعلمين/);
    fail(await teacher.call('saveStudent', { Name: 'x', Class_ID: cls }), /صلاحية/);
    // المعلم يستورد الدرجات والحضور من Excel (قواعد الأمان تسمح بالامتحانات وحضور الطلاب فقط)
    const cName = A.data.Classes.find(c => c.ID === cls).Name, sName = A.data.Subjects[0].Name;
    const im = ok(await teacher.run('bulkImport', {
      exams: [{ _row: 2, Exam: 'من Excel', Class: cName, Subject: sName, Max_Score: 10, Code: st.Code, Score: 8 }],
      attendance: [{ _row: 2, Date: '2026-12-06', Class: cName, Code: st.Code, Status: 'خروج بإذن' }]
    }));
    assert.deepStrictEqual(Object.keys(im.changes).sort(), ['Attendance', 'Exams']);
    await A.sync();
    assert.deepStrictEqual(JSON.parse(A.data.Exams.find(e => e.Name === 'من Excel').Scores), { [st.ID]: 8 });
    assert.strictEqual(A.data.Attendance.find(r => r.ID === 'ATT-2026-12-06-' + cls).Permitted, 1);
    fail(await teacher.call('bulkImport', { students: [{ _row: 2, Name: 'x', Class: cName }] }), /صلاحية استيراد الطلاب/);
    // ملف ضخم يتجاوز حد مستندات المعاملة: رسالة واضحة بدل فشل غامض
    const many = Array.from({ length: 460 }, (_, i) => ({ _row: i + 2, Date: (1990 + Math.floor(i / 12)) + '-' + String(i % 12 + 1).padStart(2, '0') + '-01', Class: cName, Code: st.Code, Status: 'غائب' }));
    fail(await A.call('bulkImport', { attendance: many }), /قسّم الملف/);
    // حتى لو تجاوز التطبيق: قواعد الأمان تمنع الكتابة المباشرة
    const tdb = teacher.app.firestore();
    await denied(tdb.collection('data').doc('Students').collection('buckets').doc('h0').set({ v: 1, rows: {} }));
    await denied(tdb.collection('data').doc('Attendance').collection('buckets').doc('2026-12_T').set({ v: 1, rows: {} }));
    await denied(tdb.collection('logins').doc(teacher.app.auth().currentUser.uid).update({ role: 'admin' }));
    await denied(tdb.collection('meta').doc('state').update({ counter: 999999 }));
    // الأدوات الجديدة: الموظف يكتب الاحتياط والإنذارات والإشراف (قواعد الأمان الجديدة)، والمعلم لا
    ok(await staff.run('saveDuties', { items: [{ Day: 0, Place: 'الفسحة', Teacher_ID: tch }] }));
    ok(await staff.run('issueWarnings', { Date: '2026-12-01', items: [{ Student_ID: st.ID, Level: 1, Absent_Days: 5 }] }));
    ok(await staff.run('saveSubstitutes', { Date: '2026-12-06', items: [] }));
    ok(await staff.run('transferStudent', { id: st.ID, To: 'مدرسة أخرى' }));
    ok(await staff.run('transferStudent', { id: st.ID, undo: true }));
    fail(await staff.call('promoteStudents', { items: [{ ID: st.ID, Class_ID: cls }] }), /صلاحية/);
    fail(await teacher.call('saveDuties', { items: [] }), /صلاحية/);
    await denied(tdb.collection('data').doc('Duties').collection('buckets').doc('all').set({ v: 1, rows: {} }));
    await denied(tdb.collection('data').doc('Warnings').collection('buckets').doc('2026-12').set({ v: 1, rows: {} }));
    await teacher.sync();
    assert.strictEqual(teacher.data.Duties.length, 1);
    assert.strictEqual(teacher.data.Warnings.length, 1);
    // الموظف: طلاب ومالية، بدون حذف أو إعدادات
    ok(await staff.run('saveStudent', { Name: 'طالب الموظف', Class_ID: cls, Guardian_Phone: '01001234567' }));
    ok(await staff.run('saveFeePayment', { Date: '2026-12-06', Student_ID: st.ID, Amount: 50 }));
    fail(await staff.call('saveClass', { Name: 'x' }), /صلاحية/);
    fail(await staff.call('addUser', { username: 'z', password: 'pass123' }), /صلاحية/);
    await denied(staff.app.firestore().collection('data').doc('Classes').collection('buckets').doc('all').set({ v: 1, rows: {} }));
    // النماذج والمراسلات: الموظف (السكرتير) يحفظ نماذج المدرسة ويسجل الصادر والوارد بأرقام مسلسلة، والمعلم لا.
    // PREV_RULES=pre-forms: على القواعد المنشورة قبل قسم النماذج — المدير يعمل والموظف يُرفض حتى تُنشر القواعد الجديدة
    if (process.env.PREV_RULES === 'pre-forms') {
      fail(await staff.call('saveLetter', { Kind: 'out', Subject: 'من الموظف' }));
      ok(await A.run('saveForm', { Base: 'enroll', Name: 'إفادة قيد', Category: 'students', Body: '<p>نص المدير</p>' }));
      assert.strictEqual(ok(await A.run('saveLetter', { Kind: 'out', Subject: 'من المدير' })).no, 1);
    } else {
      const fm = ok(await staff.run('saveForm', { Base: 'enroll', Name: 'إفادة قيد', Category: 'students', Body: '<p>نص المدرسة</p>', Options: { num: 1 } }));
      const out = ok(await staff.run('saveLetter', { Kind: 'out', Date: '2026-12-06', items: [{ Subject: 'استدعاء ولي أمر', Ref: 'S:' + st.ID, Form_ID: 'summon' }, { Subject: 'إخطار بالغياب' }] }));
      assert.deepStrictEqual(out.nos, [1, 2]);
      assert.strictEqual(ok(await staff.run('saveLetter', { Kind: 'in', Date: '2026-12-06', Subject: 'تعليمات', Ext_Ref: '12/أ' })).no, 1);
      fail(await staff.call('deleteLetter', { id: out.id }), /صلاحية/);
      fail(await teacher.call('saveLetter', { Kind: 'out', Subject: 'x' }), /صلاحية/);
      fail(await teacher.call('saveForm', { Name: 'x', Body: '<p>x</p>' }), /صلاحية/);
      await denied(tdb.collection('data').doc('Letters').collection('buckets').doc('2026-12').set({ v: 1, rows: {} }));
      await denied(tdb.collection('data').doc('Forms').collection('buckets').doc('all').set({ v: 1, rows: {} }));
      await staff.sync();
      assert(staff.data.Forms.some(f => f.ID === fm.id && f.Body === '<p>نص المدرسة</p>'), 'staff sees saved form');
      assert.deepStrictEqual(staff.data.Letters.filter(l => l.Kind === 'out').map(l => +l.No).sort(), [1, 2]);
      // المعلم لا يقرأ سجل الصادر والوارد (فيه لفت نظر وإنذارات): التطبيق لا يجلبه وقواعد الأمان تمنعه
      await teacher.sync(true);
      assert.strictEqual((teacher.data.Letters || []).length, 0);
      await denied(tdb.collection('data').doc('Letters').collection('buckets').get());
    }
    // مستخدم غريب سجّل حساباً بنفسه لا يرى أي شيء
    const stranger = newApp();
    await stranger.auth().createUserWithEmailAndPassword('hacker@example.com', 'pass123');
    await denied(stranger.firestore().collection('data').doc('Students').collection('buckets').get());
    await denied(stranger.firestore().collection('logins').doc(stranger.auth().currentUser.uid).set({ username: 'h', role: 'admin', active: true }));
    await denied(stranger.firestore().collection('meta').doc('state').update({ counter: 1 }));
  });

  await step('صلاحيات مخصصة لكل صفحة', async () => {
    // مستخدم بصلاحية حضور الطلاب وعرض الطلاب فقط، بدون المالية
    ok(await A.run('addUser', { username: 'att', password: 'pass123', role: 'staff', perms: { attendance: 've', students: 'v' } }));
    await A.sync();
    assert.strictEqual(A.data.Users.find(u => u.Username === 'att').Perms, JSON.stringify({ students: 'v', attendance: 've' }));
    const U = client(); const l = ok(await U.call('login', { username: 'att', password: 'pass123' })); await U.sync();
    assert.deepStrictEqual(l.user.perms, { students: 'v', attendance: 've' });
    assert.strictEqual(U.data.FeePayments.length, 0);
    const udb = U.app.firestore();
    await denied(udb.collection('data').doc('FeePayments').collection('buckets').get());
    ok(await U.run('saveAttendance', { Date: '2026-12-07', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    fail(await U.call('saveAttendance', { Date: '2026-12-07', Kind: 'معلمين', Records: {} }), /صلاحية/);
    fail(await U.call('saveStudent', { Name: 'x', Class_ID: cls }), /صلاحية/);
    // سجل الصادر والوارد: لمن له صلاحية صفحة النماذج فقط
    if (process.env.PREV_RULES !== 'pre-forms') {
      assert.strictEqual(U.data.Letters.length, 0);
      await denied(udb.collection('data').doc('Letters').collection('buckets').get());
      ok(await A.run('addUser', { username: 'frm', password: 'pass123', role: 'staff', perms: { forms: 've' } }));
      const FU = client(); ok(await FU.call('login', { username: 'frm', password: 'pass123' })); await FU.sync();
      assert(FU.data.Letters.length >= 3, 'forms user reads the register: ' + FU.data.Letters.length);
      assert.strictEqual(ok(await FU.run('saveLetter', { Kind: 'in', Date: '2026-12-07', Subject: 'وارد بصلاحية مخصصة' })).no, 2);
      fail(await FU.call('saveStudent', { Name: 'x', Class_ID: cls }), /صلاحية/);
      await denied(FU.app.firestore().collection('data').doc('FeePayments').collection('buckets').get());
      ok(await A.run('deleteUser', { username: 'frm' }));
    }
    fail(await U.call('saveFeePayment', { Date: '2026-12-06', Student_ID: st.ID, Amount: 5 }), /صلاحية/);
    await denied(udb.collection('data').doc('Students').collection('buckets').doc('h0').set({ v: 1, rows: {} }));
    await denied(udb.collection('data').doc('Attendance').collection('buckets').doc('2026-12_T').set({ v: 1, rows: {} }));
    await denied(udb.collection('logins').doc(U.app.auth().currentUser.uid).update({ w: ['Students'] }));
    // المدير يعدّل الصلاحيات: إضافة الطلاب والمالية بالعرض والحذف
    fail(await U.call('setUserPerms', { username: 'att', perms: {} }), /صلاحية/);
    ok(await A.run('setUserPerms', { username: 'att', perms: { attendance: 've', students: 've', finance: 'vd' } }));
    assert.deepStrictEqual((await U.call('getData', { force: true })).me.perms, { students: 've', attendance: 've', finance: 'vd' });
    ok(await U.run('saveStudent', { Name: 'طالب الصلاحيات', Class_ID: cls }));
    assert.ok((await U.call('getData', { force: true })).data.FeePayments.length > 0);
    fail(await U.call('saveFeePayment', { Date: '2026-12-06', Student_ID: st.ID, Amount: 5 }), /صلاحية/);
    // الرجوع لصلاحيات الدور (موظف)
    ok(await A.run('setUserPerms', { username: 'att', perms: null }));
    await A.sync();
    assert.strictEqual(A.data.Users.find(u => u.Username === 'att').Perms, '');
    await U.sync();
    ok(await U.run('saveFeePayment', { Date: '2026-12-06', Student_ID: st.ID, Amount: 5 }));
    ok(await A.run('deleteUser', { username: 'att' }));
  });

  await step('تسجيل حضور المعلمين بالتطبيق: لنفسه فقط، اليوم فقط، مرة واحدة، وبوقت الخادم', async () => {
    const E = require('../engine.js');
    const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).format(d);
    const today = ymd(new Date()), yest = ymd(new Date(Date.now() - 864e5)), mon = today.slice(0, 7);
    const tdb = teacher.app.firestore(), ciCol = db => db.collection('data').doc('CheckIns').collection('buckets');
    const key = (t, d) => 'CI-' + d + '-' + t;
    const raw = (t, d, extra) => ({ v: 1, m: d.slice(0, 7), rows: { [key(t, d)]: Object.assign(E.norm('CheckIns', { ID: key(t, d), Date: d, Teacher_ID: t, In: '07:10', In_Ms: Date.now() }), extra || {}) } });
    const other = A.data.Teachers.find(t => t.ID !== tch).ID;
    // فرق الساعة من رمز الدخول (المحاكي على نفس الجهاز: قريب من الصفر)
    const off = await teacher.b.serverOffset();
    assert(off !== null && Math.abs(off) < 5000, 'server offset ' + off);
    // مباشرة على Firestore: لا يكتب لمعلم آخر، ولا بوقت قديم، ولا ليوم سابق، ولا حقول الإدارة
    await denied(ciCol(tdb).doc(mon + '_' + other).set(raw(other, today)));
    await denied(ciCol(tdb).doc(mon + '_' + tch).set(raw(tch, today, { In_Ms: Date.now() - 10 * 60000 })));
    await denied(ciCol(tdb).doc(yest.slice(0, 7) + '_' + tch).set(raw(tch, yest)));
    await denied(ciCol(tdb).doc(mon + '_' + tch).set(raw(tch, today, { Note: 'إجازة', Leave: 'عارضة' })));
    await denied(ciCol(tdb).doc(mon + '_' + tch).set(raw(tch, today, { In_By: 'admin' })));
    // التطبيق: المعلم يسجّل حضوره بوقت الخادم (لم تُحدد الإدارة موقع المدرسة بعد: الوقت فقط)
    // PREV_RULES: على القواعد المنشورة قبل هذه الميزة — المعلم يُرفض برسالة واضحة والمدير يسجّل يدوياً
    if (process.env.PREV_RULES) {
      fail(await teacher.call('checkIn', { kind: 'in', at: Date.now() + off }), /صلاحية|قواعد/);
      const m = ok(await A.run('saveTeacherDay', { date: today, teacherId: tch, in: '07:20', status: 'p' }));
      assert(m.id);
      return;
    }
    fail(await staff.call('checkIn', { kind: 'in', at: Date.now() }), /مربوط/);
    fail(await teacher.call('checkIn', { kind: 'out', at: Date.now() }), /حضورك أولاً/);
    const r1 = ok(await teacher.run('checkIn', { kind: 'in', at: Date.now() + off, lat: 30.05, lng: 31.23, acc: 12 }));
    assert.strictEqual(r1.id, key(tch, today));
    const mine = teacher.data.CheckIns.find(r => r.ID === r1.id);
    assert(mine && mine.In_Ms > 0 && mine.In_By === '' && mine.In_Dist === '', JSON.stringify(mine));
    fail(await teacher.call('checkIn', { kind: 'in', at: Date.now() }), /سجّلت حضورك/);
    // بعد التسجيل: لا يغيّر وقته ولا يضيف ملاحظة
    const snap = await ciCol(tdb).doc(mon + '_' + tch).get();
    const row = snap.data().rows[r1.id];
    await denied(ciCol(tdb).doc(mon + '_' + tch).set({ v: 99, m: mon, rows: { [r1.id]: Object.assign({}, row, { In_Ms: row.In_Ms - 3600000, In: '06:00' }) } }));
    await denied(ciCol(tdb).doc(mon + '_' + tch).set({ v: 99, m: mon, rows: { [r1.id]: Object.assign({}, row, { Note: 'x' }) } }));
    await denied(ciCol(tdb).doc(mon + '_' + tch).delete());
    // الانصراف مرة واحدة وبوقت الخادم
    await denied(ciCol(tdb).doc(mon + '_' + tch).set({ v: 99, m: mon, rows: { [r1.id]: Object.assign({}, row, { Out: '23:00', Out_Ms: Date.now() + 3600000 }) } }));
    ok(await teacher.run('checkIn', { kind: 'out', at: Date.now() + off }));
    fail(await teacher.call('checkIn', { kind: 'out', at: Date.now() }), /انصرافك/);
    // المعلم يقرأ مستنده فقط، ولا يقرأ تسجيلات زملائه
    await teacher.sync(true);
    assert.deepStrictEqual(teacher.data.CheckIns.map(r => r.Teacher_ID), [tch]);
    await denied(ciCol(tdb).get());
    await denied(ciCol(tdb).doc(mon + '_' + other).get());
    // الموقع: المدير يحدد المدرسة ونطاقها؛ من خارج النطاق يحتاج سبباً يظهر للمدير، أو يُمنع لو أوقف المدير ذلك
    ok(await A.run('saveSettings', { values: { Check_Rules: { lat: 30.0444, lng: 31.2357, r: 150, start: '07:30', grace: 15, end: '13:30' } } }));
    fail(await A.call('saveSettings', { values: { Check_Rules: { lat: 30.0444, lng: '', r: 150 } } }), /معاً/);
    fail(await A.call('saveSettings', { values: { Check_Rules: { start: '13:00', end: '08:00' } } }), /بعد بدايته/);
    ok(await A.run('addUser', { username: 'hoda', password: 'pass123', role: 'teacher', teacherId: other }));
    const H = client(); ok(await H.call('login', { username: 'hoda', password: 'pass123' })); await H.sync();
    fail(await H.call('checkIn', { kind: 'in', at: Date.now(), lat: 30.06, lng: 31.25, acc: 10 }), /خارج نطاق المدرسة.*السبب/);
    const r2 = ok(await H.run('checkIn', { kind: 'in', at: Date.now(), lat: 30.06, lng: 31.25, acc: 10, why: 'مأمورية بالإدارة' }));
    assert(r2.far && r2.dist > 1500, JSON.stringify(r2));
    const hr = H.data.CheckIns.find(r => r.ID === r2.id);
    assert.strictEqual(hr.In_Far, '1'); assert.strictEqual(hr.In_Why, 'مأمورية بالإدارة');
    ok(await A.run('saveSettings', { values: { Check_Rules: { lat: 30.0444, lng: 31.2357, r: 150, far: 0, start: '07:30', grace: 15 } } }));
    await H.sync();
    fail(await H.call('checkIn', { kind: 'out', at: Date.now(), lat: 30.06, lng: 31.25, acc: 10, why: 'x' }), /خارج نطاق المدرسة/);
    ok(await H.run('checkIn', { kind: 'out', at: Date.now(), lat: 30.0446, lng: 31.2359, acc: 20 }));
    // الإدارة (الموظف) ترى الكل وتسجّل يدوياً: حضور بوقت، إجازة، ثم اعتماد الكشف (الباقي غياب)
    await staff.sync();
    assert.strictEqual(staff.data.CheckIns.filter(r => r.Date === today).length, 2);
    const third = A.data.Teachers.find(t => t.ID !== tch && t.ID !== other).ID, fourth = A.data.Teachers.find(t => ![tch, other, third].includes(t.ID)).ID;
    ok(await staff.run('saveTeacherDay', { date: today, teacherId: third, in: '08:05', status: 'p', note: 'نسي الموبايل' }));
    ok(await staff.run('saveTeacherDay', { date: today, teacherId: fourth, status: 'ع', leave: 'مرضية' }));
    let att = staff.data.Attendance.find(r => r.ID === 'ATT-' + today + '-TEACHERS');
    assert.strictEqual(att.Live, '1');
    assert.deepStrictEqual(JSON.parse(att.Records), { [third]: 'ت', [fourth]: 'ع' });
    fail(await staff.call('saveTeacherDay', { date: today, teacherId: third, out: '07:00' }), /قبل وقت الحضور/);
    // تعديل يدوي لا يمس تسجيل المعلم بموقعه لو الوقت كما هو
    ok(await staff.run('saveTeacherDay', { date: today, teacherId: tch, in: E.ciTime(staff.data.CheckIns.find(r => r.ID === r1.id), 'In'), note: 'ملاحظة' }));
    const kept = staff.data.CheckIns.find(r => r.ID === r1.id);
    assert(kept.In_Ms > 0 && kept.In_By === '' && kept.Note === 'ملاحظة' && kept.By === 'sara', JSON.stringify(kept));
    // المعلم لا يسجّل لغيره ولا يعتمد
    fail(await teacher.call('saveTeacherDay', { date: today, teacherId: tch, in: '07:00' }), /صلاحية/);
    fail(await teacher.call('approveTeacherDay', { date: today }), /صلاحية/);
    // بعد ملاحظة الإدارة: المعلم ما زال لا يكتب في صفه إلا ما يخصه (الحقول محمية)
    const ap = ok(await staff.run('approveTeacherDay', { date: today }));
    att = staff.data.Attendance.find(r => r.ID === 'ATT-' + today + '-TEACHERS');
    const rec = JSON.parse(att.Records);
    assert.strictEqual(att.Live, '');
    assert.strictEqual(rec[fourth], 'ع'); assert.strictEqual(rec[third], 'ت');
    assert(!rec[tch] || rec[tch] === 'ت', 'mona present or late: ' + rec[tch]);
    assert.strictEqual(ap.absent, A.data.Teachers.length - 4);
    assert.strictEqual(att.Absent, ap.absent);
    // الاحتياط يرى الغائبين من الكشف المعتمد
    fail(await staff.call('approveTeacherDay', { date: ymd(new Date(Date.now() + 2 * 864e5)) }), /لم يأتِ/);
    // مستخدم بصلاحية عرض حضور المعلمين فقط: يقرأ الكل ولا يسجّل يدوياً
    ok(await A.run('addUser', { username: 'tv', password: 'pass123', role: 'staff', perms: { tattendance: 'v' } }));
    const V = client(); ok(await V.call('login', { username: 'tv', password: 'pass123' })); await V.sync();
    assert(V.data.CheckIns.length >= 3, 'viewer reads check-ins: ' + V.data.CheckIns.length);
    fail(await V.call('saveTeacherDay', { date: today, teacherId: tch, in: '07:00' }), /صلاحية/);
    await denied(ciCol(V.app.firestore()).doc(mon + '_' + tch).set({ v: 1, m: mon, rows: {} }));
    ok(await A.run('deleteUser', { username: 'tv' }));
    ok(await A.run('deleteUser', { username: 'hoda' }));
    // مسح تسجيل يوم معلم (الإدارة)
    ok(await staff.run('saveTeacherDay', { date: today, teacherId: third, clear: true }));
    assert(!staff.data.CheckIns.some(r => r.ID === key(third, today)));
    assert(!JSON.parse(staff.data.Attendance.find(r => r.ID === 'ATT-' + today + '-TEACHERS').Records)[third]);
  });

  await step('تغيير كلمات المرور وحذف المستخدم', async () => {
    fail(await staff.call('changePassword', { oldPassword: 'bad', newPassword: 'newpass1' }), /الحالية/);
    ok(await staff.call('changePassword', { oldPassword: 'pass123', newPassword: 'newpass1' }));
    ok(await client().call('login', { username: 'sara', password: 'newpass1' }));
    // المدير يغيّر كلمة مرور المعلم: الجلسة القديمة تنتهي فوراً
    ok(await A.run('resetPassword', { username: 'mona', password: 'reset99' }));
    const r = await teacher.call('getData', { versions: teacher.versions });
    assert(r.authError, JSON.stringify(r));
    fail(await client().call('login', { username: 'mona', password: 'pass123' }), /غير صحيحة/);
    teacher = client(); ok(await teacher.call('login', { username: 'mona', password: 'reset99' }));
    // حذف المستخدم ينهي جلسته فوراً
    fail(await A.call('deleteUser', { username: 'admin' }), /حسابك الحالي/);
    ok(await A.run('deleteUser', { username: 'sara' }));
    assert((await staff.call('getData', {})).authError);
    fail(await client().call('login', { username: 'sara', password: 'newpass1' }), /غير صحيحة/);
    await A.sync();
    assert.deepStrictEqual(A.data.Users.map(u => u.Username).sort(), ['admin', 'mona']);
  });

  await step('تعديل تاريخ امتحان ينقله لمستند الشهر الجديد', async () => {
    const sub = A.data.Subjects[0].ID;
    const x = ok(await A.run('saveExam', { Name: 'شهر نوفمبر', Term: 'الترم الأول', Class_ID: cls, Subject_ID: sub, Date: '2026-11-20', Max_Score: 20, Pass_Score: 10 }));
    ok(await A.run('saveExam', { ID: x.id, Name: 'شهر نوفمبر', Term: 'الترم الأول', Class_ID: cls, Subject_ID: sub, Date: '2026-12-20', Max_Score: 20, Pass_Score: 10, Scores: { [st.ID]: 15 } }));
    const db = A.app.firestore();
    const nov = await db.collection('data').doc('Exams').collection('buckets').doc('2026-11').get();
    const dec = await db.collection('data').doc('Exams').collection('buckets').doc('2026-12').get();
    assert(!nov.data().rows[x.id] && dec.data().rows[x.id], 'moved');
    await teacher.sync();
    const ex = teacher.data.Exams.filter(e => e.ID === x.id);
    assert(ex.length === 1 && JSON.parse(ex[0].Scores)[st.ID] === 15);
  });

  await step('الأرشفة: تحميل العام الحالي فقط', async () => {
    ok(await A.run('saveAttendance', { Date: '2024-10-01', Kind: 'طلاب', Class_ID: cls, Records: {} }));
    ok(await A.run('saveFeePayment', { Date: '2024-10-01', Student_ID: st.ID, Amount: 10 }));
    const C = client();
    ok(await C.call('login', { username: 'admin', password: 'secret1' }));
    C.since = '2026-08-01';
    await C.sync();
    assert(!C.data.Attendance.some(r => r.Date < '2026-08-01'));
    assert(C.data.FeePayments.every(r => r.Date >= '2026-08-01'));
    assert.strictEqual(C.data.Students.length, A.data.Students.length);
    C.since = '';
    delete C.versions.Attendance; delete C.versions.FeePayments;
    await C.sync();
    assert(C.data.Attendance.some(r => r.Date === '2024-10-01'));
  });

  await step('الاستيراد من Excel والجدول والإعدادات', async () => {
    const r = ok(await A.run('bulkImport', {
      subjects: [{ _row: 2, Name: 'مادة جديدة' }],
      teachers: [{ _row: 2, Name: 'معلم جديد', Phone: '01234567890' }],
      classes: [{ _row: 2, Name: 'رابع أ', Homeroom: 'معلم جديد' }],
      students: [{ _row: 2, Name: 'طالب مستورد', Class: 'رابع أ', Guardian_Phone: '01022223333', Birth_Date: '2016-01-02' }]
    }));
    assert.deepStrictEqual(r.result.students, { added: 1, updated: 0 });
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    const s = B.data.Students.find(x => x.Name === 'طالب مستورد');
    assert(s && s.Guardian_Phone === '01022223333' && s.Birth_Date === '2016-01-02');
    assert.strictEqual(B.data.Teachers.find(t => t.Name === 'معلم جديد').Phone, '01234567890');
    const rows = A.data.Assignments.slice(0, 3).map((a, i) => ({ Class_ID: a.Class_ID, Day: 0, Period: i, Subject_ID: a.Subject_ID, Teacher_ID: a.Teacher_ID, Assignment_ID: a.ID, Locked: i === 0 }));
    const t = ok(await A.run('saveTimetable', { rows }));
    assert(Array.isArray(t.changes.Timetable.full) && t.changes.Timetable.full.length === 3);
    ok(await A.run('saveSettings', { values: { School_Name: 'مدرسة النور', Periods_Per_Day: 6 } }));
    await B.sync();
    assert.strictEqual(B.data.Timetable.length, 3);
    assert.strictEqual(B.data.Timetable.filter(x => x.Locked === 'نعم').length, 1);
    assert.strictEqual(B.data.Settings.find(x => x.Key === 'School_Name').Value, 'مدرسة النور');
    fail(await A.call('deleteClass', { id: cls }), /به طلاب/);
  });

  await step('المستند الكبير يتقسم تلقائياً لأجزاء (حد 1 ميجا) ويرجع كاملاً', async () => {
    const tb = A.app.firestore().collection('data').doc('Teachers').collection('buckets');
    const B = client(); ok(await B.call('login', { username: 'admin', password: 'secret1' })); await B.sync();
    // 5 معلمين بملاحظات 200 ك.ب لكل واحد = أكبر من 700 ك.ب ← المجموعة "all" تتقسم
    const big = k => (String(k).repeat(10) + 'ملاحظة طويلة '.repeat(8000)).trim();
    const ids = [];
    for (let k = 0; k < 5; k++) ids.push(ok(await A.run('saveTeacher', { Name: 'معلم كبير ' + k, Notes: big(k) })).id);
    const parts = (await tb.get()).docs.map(d => d.id).sort();
    assert(parts.includes('all~1'), parts.join());
    assert((await tb.doc('all').get()).data().parts === parts.length, 'parts count');
    // جهاز جديد (تحميل كامل) وجهاز بمزامنة تفاضلية: كل المعلمين كاملين
    const F = client(); ok(await F.call('login', { username: 'admin', password: 'secret1' })); await F.sync(true);
    await B.sync();
    [A, F, B].forEach(c => ids.forEach((id, k) => assert.strictEqual(c.data.Teachers.find(t => t.ID === id).Notes, big(k))));
    assert.strictEqual(F.data.Teachers.length, A.data.Teachers.length);
    // تعديل صغير على معلم عادي يعيد كتابة الأجزاء، والمزامنة التفاضلية سليمة
    const t0 = A.data.Teachers.find(t => !ids.includes(t.ID));
    ok(await A.run('saveTeacher', Object.assign({}, t0, { Phone: '01000000123' })));
    await B.sync();
    assert.strictEqual(B.data.Teachers.length, A.data.Teachers.length);
    assert.strictEqual(B.data.Teachers.find(t => t.ID === t0.ID).Phone, '01000000123');
    // سجل واحد أكبر من حد الجزء: يُرفض برسالة واضحة ولا يُحفظ شيء
    fail(await A.call('saveTeacher', { Name: 'معلم ضخم', Notes: 'ب'.repeat(400000) }), /كبير جداً/);
    // الحذف يصغّر المجموعة فتُحذف الأجزاء الزائدة
    for (const id of ids) ok(await A.run('deleteTeacher', { id }));
    assert.deepStrictEqual((await tb.get()).docs.map(d => d.id), ['all']);
    assert.strictEqual((await tb.doc('all').get()).data().parts, undefined);
    await B.sync(); await F.sync();
    [B, F].forEach(c => { assert.strictEqual(c.data.Teachers.length, A.data.Teachers.length); assert(!c.data.Teachers.some(t => ids.includes(t.ID))); });
    // قواعد الأمان: جزء حضور المعلمين (_T~1) محمي مثل الأصل
    await denied(teacher.app.firestore().collection('data').doc('Attendance').collection('buckets').doc('2026-12_T~1').set({ v: 1, rows: {} }));
  });

  await step('المزامنة بدون تغييرات لا تجلب أي بيانات', async () => {
    await A.sync();
    const before = await A.sync();
    assert.strictEqual(Object.keys(before.data).length, 0);
  });

  await step('النسخة الكاملة وحذف البيانات (المدير فقط)', async () => {
    fail(await teacher.call('exportAll', {}), /صلاحية/);
    fail(await teacher.call('wipeData', { sheets: ['Students'] }), /صلاحية/);
    const B = client();
    ok(await B.call('login', { username: 'admin', password: 'secret1' }));
    await B.sync();
    const fresh = client();
    ok(await fresh.call('login', { username: 'admin', password: 'secret1' }));
    await fresh.sync(true);
    const exp = ok(await A.call('exportAll', {}));
    // النسخة الكاملة من قاعدة البيانات = كل البيانات (بما فيها السنوات القديمة والإعدادات والمستخدمين)
    assert.strictEqual(exp.data.Students.length, fresh.data.Students.length);
    assert.strictEqual(exp.data.Attendance.length, fresh.data.Attendance.length);
    assert(exp.data.Attendance.some(r => r.Date === '2024-10-01'));
    assert(exp.data.Settings.some(r => r.Key === 'School_Name'));
    assert(exp.data.Users.some(u => u.Username === 'admin'));
    fail(await A.call('wipeData', { sheets: ['Settings', 'Users'] }), /اختر/);
    const classes = B.data.Classes.length;
    const r = ok(await A.run('wipeData', { sheets: ['Students', 'Attendance', 'Exams', 'FeePayments', 'Warnings', 'Timetable', 'Duties'] }));
    assert(r.rowsDeleted > 70, String(r.rowsDeleted));
    assert.strictEqual(A.data.Students.length, 0);
    // باقي الأجهزة تلتقط الحذف بالمزامنة التفاضلية العادية
    await B.sync();
    ['Students', 'Attendance', 'Exams', 'FeePayments', 'Timetable'].forEach(n => assert.strictEqual(B.data[n].length, 0, n));
    assert.strictEqual(B.data.Classes.length, classes);
    assert.strictEqual(B.data.Settings.find(x => x.Key === 'School_Name').Value, 'مدرسة النور');
    // والدخول والمستخدمون كما هم، والإضافة بعد الحذف تعمل
    ok(await client().call('login', { username: 'mona', password: 'reset99' }));
    ok(await A.run('saveStudent', { Name: 'طالب بعد الحذف', Class_ID: A.data.Classes[0].ID }));
    await B.sync();
    assert.deepStrictEqual(B.data.Students.map(x => x.Name), ['طالب بعد الحذف']);
    const F = client();
    ok(await F.call('login', { username: 'admin', password: 'secret1' }));
    await F.sync(true);
    assert.strictEqual(F.data.Students.length, 1);
    assert.strictEqual(F.data.Attendance.length, 0);
  });


  await step('منصة لأكثر من مدرسة: المالك، إنشاء مدرسة، العزل التام، والاشتراك (منتهٍ = للعرض فقط، موقوف = ممنوع)', async () => {
    // OLD_RULES=1: نفس الاختبارات على قواعد الأمان السابقة (قبل نشر القواعد الجديدة): المدرسة الأساسية تعمل،
    // واللوحة تقول إن القواعد تحتاج نشراً
    if (process.env.OLD_RULES) {
      assert.deepStrictEqual(ok(await A.call('platformInfo', {})), { success: true, owner: false, claimable: false, rulesOutdated: true });
      fail(await A.call('claimOwner', {}), /قواعد الأمان/);
      return;
    }
    const fs = A.app.firestore();
    const day = 86400000, iso = t => new Date(t).toISOString().slice(0, 10);
    // قبل التفعيل: لا أحد مالك، والموظف لا يرى اللوحة
    assert.deepStrictEqual(ok(await A.call('platformInfo', {})), { success: true, owner: false, claimable: true });
    fail(await staff.call('listSchools', {}), /صلاحية/);
    fail(await A.call('listSchools', {}), /صلاحية/);
    // مدير آخر في المدرسة الأساسية (لن يصبح مالكاً بعد التفعيل)
    ok(await A.run('addUser', { username: 'admin2', password: 'pass123', role: 'admin' }));
    const A2 = client(); ok(await A2.call('login', { username: 'admin2', password: 'pass123' }));
    ok(await A.call('claimOwner', {}));
    assert.deepStrictEqual(ok(await A.call('platformInfo', {})), { success: true, owner: true, claimable: false });
    fail(await A2.call('claimOwner', {}), /مالك بالفعل/);
    assert.strictEqual(ok(await A2.call('platformInfo', {})).owner, false);
    fail(await A2.call('listSchools', {}), /صلاحية/);
    assert.deepStrictEqual(ok(await A.call('listSchools', {})).schools, []);

    // إنشاء مدرسة: التحقق من البيانات ثم الإنشاء
    const until = iso(Date.now() + 30 * day);
    fail(await A.call('createSchool', { code: 'B!', name: 'س', adminUser: 'admin', adminPassword: 'pass123', expiresAt: until }), /كود المدرسة/);
    fail(await A.call('createSchool', { code: 'beta', name: '', adminUser: 'admin', adminPassword: 'pass123', expiresAt: until }), /اسم المدرسة/);
    fail(await A.call('createSchool', { code: 'beta', name: 'مدرسة بيتا', adminUser: 'admin', adminPassword: '12', expiresAt: until }), /6 أحرف/);
    fail(await A.call('createSchool', { code: 'beta', name: 'مدرسة بيتا', adminUser: 'admin', adminPassword: 'pass123', expiresAt: '' }), /تاريخ/);
    const cr = ok(await A.call('createSchool', { code: 'Beta', name: 'مدرسة بيتا', adminUser: 'admin', adminPassword: 'betapass', expiresAt: until, phone: '01000000000' }));
    assert.strictEqual(cr.created.code, 'beta');
    assert.deepStrictEqual(cr.schools.map(x => [x.code, x.name, x.status, x.admin]), [['beta', 'مدرسة بيتا', 'active', 'admin']]);
    assert(Math.abs(cr.schools[0].expiresAt - new Date(until + 'T23:59:59').getTime()) < 1000);
    fail(await A.call('createSchool', { code: 'beta', name: 'تكرار', adminUser: 'admin', adminPassword: 'pass123', expiresAt: until }), /مستخدم بالفعل/);
    // المدير الآخر (ليس مالكاً) لا ينشئ مدارس
    fail(await A2.call('createSchool', { code: 'gamma', name: 'جاما', adminUser: 'admin', adminPassword: 'pass123', expiresAt: until }), /صلاحية/);

    // الدخول بكود المدرسة: نفس اسم المستخدم admin موجود في المدرستين بكلمتي مرور مختلفتين
    const B = client('beta');
    fail(await client('nope').call('login', { username: 'admin', password: 'betapass' }), /كود المدرسة غير صحيح/);
    fail(await client('a/b').call('login', { username: 'admin', password: 'betapass' }), /كود المدرسة غير صحيح/);
    fail(await B.call('login', { username: 'admin', password: 'secret1' }), /غير صحيحة/);
    const bl = ok(await B.call('login', { username: 'admin', password: 'betapass' }));
    assert.strictEqual(bl.user.school, 'beta');
    assert.strictEqual(bl.school.name, 'مدرسة بيتا');
    assert.strictEqual(bl.school.status, 'active');
    const bs = await B.sync();
    assert.strictEqual(bs.school.status, 'active');
    assert.strictEqual(B.data.Settings.find(x => x.Key === 'School_Name').Value, 'مدرسة بيتا');
    assert.strictEqual(B.data.Students.length, 0);
    assert.deepStrictEqual(B.data.Users.map(u => u.Username), ['admin']);
    // حساب مدرسة بيتا لا يدخل المدرسة الأساسية، والعكس
    fail(await client().call('login', { username: 'admin', password: 'betapass' }), /غير صحيحة/);
    // بيانات بيتا منفصلة: إضافة فصل وطالب ومستخدم معلم
    ok(await B.run('saveClass', { Name: 'أولى أ', Grade: '1' }));
    ok(await B.run('saveStudent', { Name: 'طالب بيتا', Class_ID: B.data.Classes[0].ID }));
    ok(await B.run('saveTeacher', { Name: 'معلم بيتا' }));
    ok(await B.run('addUser', { username: 'mona', password: 'monabeta', role: 'teacher', teacherId: B.data.Teachers[0].ID }));
    const Bt = client('beta');
    assert.strictEqual(ok(await Bt.call('login', { username: 'mona', password: 'monabeta' })).user.teacherId, B.data.Teachers[0].ID);
    await Bt.sync();
    assert.deepStrictEqual(Bt.data.Students.map(x => x.Name), ['طالب بيتا']);
    // المدرسة الأساسية لم تتأثر
    const mainCount = (await A.sync(true), A.data.Students.length);
    assert(!A.data.Students.some(x => x.Name === 'طالب بيتا'));
    assert.strictEqual(A.data.Settings.find(x => x.Key === 'School_Name').Value, 'مدرسة النور');

    // العزل في قواعد الأمان نفسها (قراءة وكتابة مباشرة على Firestore)
    const bfs = B.app.firestore();
    await denied(bfs.collection('data').doc('Students').collection('buckets').get());
    await denied(bfs.collection('users').get());
    await denied(bfs.collection('data').doc('Students').collection('buckets').doc('h0').set({ v: 1, m: '9999', rows: {} }));
    await denied(fs.collection('schools').doc('beta').collection('data').doc('Students').collection('buckets').get()); // المالك لا يقرأ بيانات المدارس
    await denied(A2.app.firestore().collection('schools').doc('beta').get());
    // مدير بيتا لا يمد اشتراكه ولا يغيّر حالته ولا يرى المدارس الأخرى
    await denied(bfs.collection('schools').doc('beta').update({ expiresAt: new Date(Date.now() + 999 * day) }));
    await denied(bfs.collection('schools').get());
    // ولا ينشئ حساب دخول لمدرسة أخرى أو للمدرسة الأساسية
    await denied(bfs.collection('logins').doc('fake-uid').set({ username: 'x', role: 'admin', teacherId: '', active: true }));
    await denied(bfs.collection('logins').doc('fake-uid').set({ username: 'x', role: 'admin', teacherId: '', active: true, school: 'other' }));
    // ولا يتحول من مدرسته لمدرسة أخرى
    const myLogin = (await bfs.collection('logins').doc(B.app.auth().currentUser.uid).get()).data();
    await denied(bfs.collection('logins').doc(B.app.auth().currentUser.uid).set(Object.assign({}, myLogin, { school: '' })));
    // ومدير المدرسة الأساسية لا يكتب في بيتا
    await denied(fs.collection('schools').doc('beta').collection('data').doc('Classes').collection('buckets').doc('all').set({ v: 9, m: '9999', rows: {} }));

    // انتهاء الاشتراك: للعرض فقط
    ok(await A.call('updateSchool', { code: 'beta', expiresAt: iso(Date.now() - 2 * day) }));
    const B2 = client('beta');
    const el = ok(await B2.call('login', { username: 'admin', password: 'betapass' }));
    assert.strictEqual(el.school.status, 'expired');
    await B2.sync();
    assert.deepStrictEqual(B2.data.Students.map(x => x.Name), ['طالب بيتا']);
    const ex = fail(await B2.call('saveClass', { Name: 'ثانية أ', Grade: '2' }), /انتهى اشتراك/);
    assert.strictEqual(ex.subscription, 'expired');
    fail(await B2.call('addUser', { username: 'z', password: 'pass123', role: 'staff' }), /انتهى اشتراك/);
    ok(await B2.call('exportAll', {}));
    // جهاز عرف الاشتراك نشطاً قبل الانتهاء: الخادم يرفض والرسالة واضحة
    fail(await B.call('saveClass', { Name: 'ثانية ب', Grade: '2' }), /انتهى اشتراك/);
    await denied(bfs.collection('schools').doc('beta').collection('data').doc('Classes').collection('buckets').doc('all').set({ v: 99, m: '9999', rows: {} }));

    // الإيقاف: لا دخول ولا قراءة
    ok(await A.call('updateSchool', { code: 'beta', status: 'suspended', expiresAt: iso(Date.now() + 60 * day) }));
    fail(await client('beta').call('login', { username: 'admin', password: 'betapass' }), /موقوف/);
    const sr = fail(await B2.call('getData', { versions: {} }), /موقوف/);
    assert(sr.authError);
    await denied(Bt.app.firestore().collection('schools').doc('beta').collection('data').doc('Students').collection('buckets').get());

    // إعادة التفعيل والتمديد: يعمل من جديد
    const li = ok(await A.call('updateSchool', { code: 'beta', status: 'active' }));
    assert.strictEqual(li.schools[0].status, 'active');
    const B3 = client('beta');
    ok(await B3.call('login', { username: 'admin', password: 'betapass' }));
    await B3.sync();
    ok(await B3.run('saveClass', { Name: 'ثانية أ', Grade: '2' }));
    assert.strictEqual(B3.data.Classes.length, 2);

    // نسي مدير المدرسة كلمة المرور: المالك يعيّن كلمة جديدة
    assert.deepStrictEqual(ok(await A.call('schoolUsers', { code: 'beta' })).users.map(u => u.username).sort(), ['admin', 'mona']);
    fail(await A2.call('resetSchoolUser', { code: 'beta', username: 'admin', password: 'newpass1' }), /صلاحية/);
    ok(await A.call('resetSchoolUser', { code: 'beta', username: 'admin', password: 'newpass1' }));
    fail(await client('beta').call('login', { username: 'admin', password: 'betapass' }), /غير صحيحة/);
    const B4 = client('beta');
    ok(await B4.call('login', { username: 'admin', password: 'newpass1' }));
    await B4.sync();
    assert.strictEqual(B4.data.Classes.length, 2);
    // آخر نشاط وعدد الكتابات يظهران للمالك
    const row = ok(await A.call('listSchools', {})).schools[0];
    assert(row.writes >= 6 && row.lastAt > Date.now() - 600000, JSON.stringify(row));
    // المدرسة الأساسية تعمل كما هي
    ok(await A.run('saveStudent', { Name: 'طالب المدرسة الأساسية', Class_ID: A.data.Classes[0].ID }));
    assert.strictEqual(A.data.Students.length, mainCount + 1);
  });

  console.log('all firebase tests passed');
  await Promise.all(firebase.apps.map(a => a.delete()));
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
