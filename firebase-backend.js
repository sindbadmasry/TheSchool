/**
 * تشغيل التطبيق على Firebase (خطة Spark المجانية) بدون أي سيرفر.
 *
 * الفكرة: منطق Code.gs نفسه (التحقق، الحسابات، الاستيراد...) يعمل داخل المتصفح،
 * ونستبدل فقط طبقة القراءة والكتابة في الشيت بطبقة Firestore:
 *  - القراءة للتحقق تتم من البيانات الموجودة على الجهاز (بدون تكلفة قراءات).
 *  - الكتابة تتم في معاملة Firestore واحدة تقرأ المستندات المتأثرة فقط وتدمج الصفوف المعدلة.
 *  - البيانات مجمّعة في مستندات قليلة (مجموعات) لتوفير القراءات: الطلاب 8 مجموعات،
 *    الحضور لكل فصل في كل شهر، المدفوعات والمصروفات والامتحانات لكل شهر، والباقي مستند واحد.
 *  - meta/state فيه عداد يزيد مع كل كتابة + رقم إصدار لكل شيت، فالمزامنة تجلب المجموعات المتغيرة فقط.
 *  - الحماية بقواعد الأمان (firestore.rules) حسب الدور: مدير / موظف / معلم.
 *
 * يعمل في المتصفح (Firebase compat من CDN) وفي Node للاختبارات (حزمة firebase).
 */
(function (root) {
  'use strict';

  const STUDENT_BUCKETS = 8;
  const FINANCE = { FeePlans: 1, FeePayments: 1, Expenses: 1 };
  const NETWORK_CODES = { unavailable: 1, 'deadline-exceeded': 1, 'auth/network-request-failed': 1 };
  const AUTH_ERRORS = { 'auth/wrong-password': 1, 'auth/invalid-credential': 1, 'auth/user-not-found': 1, 'auth/invalid-login-credentials': 1, 'auth/invalid-email': 1 };
  const DEFAULT_SETTINGS = [
    { Key: 'School_Name', Value: 'مدرستي' },
    { Key: 'Days', Value: JSON.stringify(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']) },
    { Key: 'Periods_Per_Day', Value: '7' },
    { Key: 'Absence_Alert', Value: '5' },
    { Key: 'Terms', Value: 'الترم الأول,الترم الثاني' }
  ];

  /* ---- بدائل بسيطة لخدمات Apps Script التي يستخدمها منطق Code.gs ---- */
  const tzNow = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
  const Utilities = {
    formatDate(d, tz, fmt) {
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz === 'GMT' ? 'UTC' : tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
      return fmt.replace('yyyy', p.year).replace('yy', p.year.slice(2)).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
    }
  };
  const Session = { getScriptTimeZone: tzNow };

  /**
   * يُلحق بنهاية Code.gs داخل نفس النطاق: الدوال المعرّفة هنا تحل محل نظيراتها في Code.gs
   * (آخر تعريف للدالة هو المعتمد)، فيبقى منطق العمليات كما هو ويتغير التخزين فقط.
   */
  const OVERRIDES = `
;
let MEM_ = {}, BASE_ = {}, DEL_ = {};
function fbVal_(h, v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return TEXT_COLS[h] ? dateKey_(v) : v.toISOString();
  if (TEXT_COLS[h] && typeof v === 'number') return String(v);
  return v;
}
function fbNorm_(name, obj) {
  const o = {};
  SHEETS[name].forEach(h => { if (h !== 'Password_Hash') o[h] = fbVal_(h, obj[h]); });
  return o;
}
function fbKey_(name) { return KEY_COLS[name] || 'ID'; }
function fbBegin_(cache) {
  READ_ = {}; TOUCH_ = {}; MEM_ = {}; BASE_ = {}; DEL_ = {};
  Object.keys(SHEETS).forEach(n => {
    MEM_[n] = (cache[n] || []).map(r => fbNorm_(n, r));
    const key = fbKey_(n);
    BASE_[n] = {};
    MEM_[n].forEach(r => { BASE_[n][String(r[key])] = Object.assign({}, r); });
  });
}
function readSheet_(name) { return MEM_[name].map((r, i) => Object.assign({ _row: i + 2 }, r)); }
function appendObj_(name, obj) { appendRows_(name, [obj]); }
function appendRows_(name, objs) {
  if (!objs.length) return;
  const key = fbKey_(name);
  objs.forEach(o => MEM_[name].push(fbNorm_(name, o)));
  touch_(name, objs.map(o => o[key]));
}
function updateRow_(name, rowNum, obj) {
  const r = MEM_[name][rowNum - 2];
  if (!r) throw new Error('السجل غير موجود');
  Object.keys(obj).forEach(k => { if (SHEETS[name].indexOf(k) >= 0) r[k] = fbVal_(k, obj[k]); });
  touch_(name, [r[fbKey_(name)]]);
}
function writeAll_(name, objs) {
  MEM_[name] = objs.map(o => fbNorm_(name, o));
  touch_(name);
}
function deleteRow_(name, row) {
  const key = fbKey_(name), id = String(row[key]);
  const i = MEM_[name].findIndex(r => String(r[key]) === id);
  if (i >= 0) { (DEL_[name] = DEL_[name] || {})[id] = MEM_[name][i]; MEM_[name].splice(i, 1); }
  touch_(name, [], [id]);
}
function upsert_(name, items, keys, build) {
  const all = readSheet_(name);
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
  const key = fbKey_(name);
  Object.keys(changed).forEach(i => { MEM_[name][i] = fbNorm_(name, all[i]); });
  if (updated) touch_(name, Object.keys(changed).map(i => all[i][key]));
  appendRows_(name, all.slice(existingCount));
  return { added: added, updated: updated, all: all };
}
function newId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), 'GMT', 'yyMMddHHmmss') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
}
const FB_ACTIONS_ = {
  saveClass: d => saveClass_(d), deleteClass: d => deleteClass_(d),
  saveSubject: d => saveSubject_(d), deleteSubject: d => deleteSubject_(d),
  saveTeacher: d => saveTeacher_(d), deleteTeacher: d => deleteTeacher_(d),
  saveStudent: d => saveStudent_(d), importStudents: d => importStudents_(d),
  bulkImport: (d, u) => bulkImport_(d, u), deleteStudent: d => deleteStudent_(d),
  saveAssignment: d => saveAssignment_(d), deleteAssignment: d => deleteById_('Assignments', d.id),
  saveTimetable: d => saveTimetable_(d),
  saveAttendance: (d, u) => saveAttendance_(d, u), deleteAttendance: d => deleteById_('Attendance', d.id),
  saveExam: (d, u) => saveExam_(d, u), deleteExam: d => deleteById_('Exams', d.id),
  saveFeePlan: d => saveFeePlan_(d), deleteFeePlan: d => deleteById_('FeePlans', d.id),
  saveFeePayment: (d, u) => saveFeePayment_(d, u), deleteFeePayment: d => deleteById_('FeePayments', d.id),
  saveExpense: (d, u) => saveExpense_(d, u), deleteExpense: d => deleteById_('Expenses', d.id),
  saveSettings: d => saveSettings_(d), loadDemoData: () => loadDemoData_()
};
function fbRun_(action, data, user, cache) {
  const fn = FB_ACTIONS_[action];
  if (!fn) throw new Error('إجراء غير معروف: ' + action);
  if (user.role !== 'admin' && (PERMS[user.role] || []).indexOf(action) < 0) throw new Error('ليس لديك صلاحية لهذه العملية');
  fbBegin_(cache || {});
  const result = fn(data || {}, user);
  return { result: result, touched: TOUCH_, mem: MEM_, base: BASE_, del: DEL_ };
}
return { run: fbRun_, norm: fbNorm_, SHEETS: SHEETS, KEY_COLS: KEY_COLS, FULL_SHEETS: FULL_SHEETS, DATED_SHEETS: DATED_SHEETS, PERMS: PERMS, ROLES: ROLES, clean: clean_ };
`;

  function loadCore(codeSource) {
    // eslint-disable-next-line no-new-func
    const factory = new Function('Utilities', 'Session', codeSource + OVERRIDES);
    return factory(Utilities, Session);
  }

  /* ---- توزيع الصفوف على المستندات ---- */
  function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
  const monthOf = d => (/^\d{4}-\d{2}/.test(String(d || '')) ? String(d).slice(0, 7) : '');
  const safeId = s => String(s).replace(/[\/.#$\[\]]/g, '_').slice(0, 200) || '_';
  function bucketOf(name, row) {
    switch (name) {
      case 'Students': return 'h' + (hashStr(String(row.ID)) % STUDENT_BUCKETS);
      case 'Attendance': return safeId((monthOf(row.Date) || 'nodate') + '_' + (row.Kind === 'معلمين' ? 'T' : row.Class_ID));
      case 'Exams': case 'FeePayments': case 'Expenses': return monthOf(row.Date) || 'nodate';
      default: return 'all';
    }
  }
  /** حقل m للفلترة بالتاريخ (الأرشفة): الشهر، أو 9999 لما ليس له تاريخ فيظهر دائماً */
  const bucketMonth = (name, bid) => (/^\d{4}-\d{2}/.test(bid) ? bid.slice(0, 7) : '9999');

  function friendlyError(e) {
    const code = e && e.code;
    if (code && NETWORK_CODES[code]) return { success: false, network: true, error: 'فشل الاتصال بالخادم. تأكد من الإنترنت.' };
    if (code === 'permission-denied') return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
    if (code === 'auth/too-many-requests') return { success: false, error: 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى' };
    if (code === 'auth/weak-password') return { success: false, error: 'كلمة المرور ضعيفة (6 أحرف على الأقل)' };
    if (code === 'auth/operation-not-allowed') return { success: false, error: 'فعّل تسجيل الدخول بالبريد وكلمة المرور (Email/Password) من Firebase Console ← Authentication' };
    return { success: false, error: String((e && e.message) || e) };
  }

  /**
   * @param {{firebase: object, config?: object, app?: object, codeSource: string, name?: string}} opts
   * firebase: مساحة أسماء compat (window.firebase أو require('firebase/compat/app'))
   */
  function create(opts) {
    const fb = opts.firebase;
    const app = opts.app || fb.initializeApp(opts.config, opts.name || '[DEFAULT]');
    const db = app.firestore();
    const auth = app.auth();
    // للاختبارات المحلية فقط: الاتصال بمحاكي Firebase
    const emu = (opts.config && opts.config.emulator) || null;
    if (emu) {
      const [h, p] = emu.firestore.split(':');
      db.useEmulator(h, Number(p));
      auth.useEmulator(emu.auth, { disableWarnings: true });
      opts.emulatorAuth = emu.auth;
    }
    const core = loadCore(opts.codeSource);
    const SHEET_NAMES = Object.keys(core.SHEETS);
    const metaRef = db.collection('meta').doc('state');
    const buckets = name => db.collection('data').doc(name).collection('buckets');
    let me = null;

    let authReadyResolve;
    const authReady = new Promise(r => { authReadyResolve = r; });
    auth.onAuthStateChanged(() => authReadyResolve());

    const emailFor = async username => {
      const s = await db.collection('names').doc(username).get();
      return s.exists ? s.data().email : null;
    };
    const newEmail = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + '@school-users.example.com';

    /** حساب دخول جديد بدون تغيير جلسة المستخدم الحالي (تطبيق Firebase ثانوي مؤقت) */
    async function createLogin(password) {
      const sec = fb.initializeApp(app.options, 'sec-' + Date.now() + Math.random().toString(36).slice(2));
      try {
        const a = sec.auth();
        if (opts.emulatorAuth) a.useEmulator(opts.emulatorAuth);
        await a.setPersistence(fb.auth.Auth.Persistence.NONE);
        const email = newEmail();
        const cred = await a.createUserWithEmailAndPassword(email, password);
        await a.signOut();
        return { uid: cred.user.uid, email };
      } finally {
        sec.delete().catch(() => {});
      }
    }

    async function loadMe() {
      await authReady;
      const u = auth.currentUser;
      if (!u) return null;
      const s = await db.collection('logins').doc(u.uid).get();
      if (!s.exists || s.data().active !== true) return null;
      const d = s.data();
      me = { username: d.username, role: core.ROLES.indexOf(d.role) >= 0 ? d.role : 'staff', teacherId: String(d.teacherId || '') };
      return me;
    }

    function fullVersions(v) {
      const out = {};
      SHEET_NAMES.forEach(n => { out[n] = Number((v || {})[n]) || 0; });
      return out;
    }

    function rowsOfDocs(name, docs) {
      const out = [];
      docs.forEach(d => {
        const x = d.data();
        if (Array.isArray(x.list)) x.list.forEach(r => out.push(r));
        else Object.keys(x.rows || {}).forEach(k => out.push(x.rows[k]));
      });
      return out;
    }
    const sortRows = (name, rows) => rows.sort((a, b) => String(a.Created_At || '').localeCompare(String(b.Created_At || '')) || String(a[core.KEY_COLS[name] || 'ID'] || '').localeCompare(String(b[core.KEY_COLS[name] || 'ID'] || '')));

    /* ================= القراءة ================= */
    async function getData(known, force, since, cache) {
      const user = await loadMe();
      if (!user) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
      const metaSnap = await metaRef.get();
      if (!metaSnap.exists) return { success: false, error: 'قاعدة البيانات غير مهيأة' };
      const versions = fullVersions(metaSnap.data().versions);
      const sinceDay = /^\d{4}-\d{2}-\d{2}$/.test(String(since || '')) ? String(since) : '';
      const data = {};
      await Promise.all(SHEET_NAMES.map(async n => {
        if (!force && known && String(known[n]) === String(versions[n])) return;
        if (n === 'Users') {
          if (user.role !== 'admin') { data.Users = []; return; }
          const s = await db.collection('users').get();
          data.Users = s.docs.map(d => ({ Username: d.id, Role: d.data().Role, Teacher_ID: String(d.data().Teacher_ID || '') }));
          return;
        }
        if (user.role === 'teacher' && FINANCE[n]) { data[n] = []; return; }
        const prev = cache && cache[n];
        const full = force || !known || known[n] === undefined || !Array.isArray(prev);
        let rows;
        if (full) {
          let q = buckets(n);
          if (core.DATED_SHEETS[n] && sinceDay) q = q.where('m', '>=', sinceDay.slice(0, 7));
          rows = rowsOfDocs(n, (await q.get()).docs);
        } else {
          const s = await buckets(n).where('v', '>', Number(known[n]) || 0).get();
          const changed = {};
          s.docs.forEach(d => { changed[d.id] = 1; });
          rows = prev.filter(r => !changed[bucketOf(n, r)]).concat(rowsOfDocs(n, s.docs));
        }
        if (core.DATED_SHEETS[n] && sinceDay) rows = rows.filter(r => { const d = String(r.Date || '').slice(0, 10); return !d || d >= sinceDay; });
        data[n] = sortRows(n, rows);
      }));
      return { success: true, me: user, versions, data };
    }

    /* ================= الكتابة ================= */
    /** يحوّل ما عدّله منطق Code.gs إلى عمليات على المستندات */
    function planOf(out) {
      const plan = {};
      Object.keys(out.touched).forEach(name => {
        const t = out.touched[name];
        const key = core.KEY_COLS[name] || 'ID';
        if (core.FULL_SHEETS[name]) { plan[name] = { list: out.mem[name] }; return; }
        if (t.full) throw new Error('عملية غير مدعومة على ' + name);
        const p = plan[name] = { buckets: {}, rows: [], deleted: [] };
        const B = bid => (p.buckets[bid] = p.buckets[bid] || { set: {}, del: {} });
        const memIdx = {};
        out.mem[name].forEach(r => { memIdx[String(r[key])] = r; });
        Object.keys(t.ids).forEach(id => {
          const row = memIdx[id];
          if (!row) return;
          const nb = bucketOf(name, row);
          B(nb).set[id] = row;
          const old = out.base[name][id];
          if (old && bucketOf(name, old) !== nb) B(bucketOf(name, old)).del[id] = 1;
          p.rows.push(row);
        });
        Object.keys(t.deleted).forEach(id => {
          if (memIdx[id]) return;
          const old = (out.del[name] && out.del[name][id]) || out.base[name][id];
          if (old) B(bucketOf(name, old)).del[id] = 1;
          p.deleted.push(id);
        });
      });
      return plan;
    }

    async function commit(plan, ctx) {
      const names = Object.keys(plan);
      const reqRef = ctx.requestId ? db.collection('requests').doc(auth.currentUser.uid + '_' + ctx.requestId) : null;
      return db.runTransaction(async tx => {
        const metaSnap = await tx.get(metaRef);
        if (!metaSnap.exists) throw new Error('قاعدة البيانات غير مهيأة');
        if (reqRef) {
          const r = await tx.get(reqRef);
          if (r.exists) return { duplicate: true, result: r.data().result || {} };
        }
        const refs = [];
        names.forEach(n => {
          if (plan[n].list) refs.push({ n, bid: 'all', ref: buckets(n).doc('all') });
          else Object.keys(plan[n].buckets).forEach(bid => refs.push({ n, bid, ref: buckets(n).doc(bid) }));
        });
        const snaps = await Promise.all(refs.map(x => tx.get(x.ref)));
        const meta = metaSnap.data();
        const counter = (Number(meta.counter) || 0) + 1;
        const before = fullVersions(meta.versions);
        const versions = Object.assign({}, meta.versions || {});
        let dupRow = false;
        refs.forEach((x, i) => {
          const p = plan[x.n];
          if (p.list) { tx.set(x.ref, { v: counter, m: '9999', list: p.list }); return; }
          const rows = Object.assign({}, snaps[i].exists ? snaps[i].data().rows : {});
          const b = p.buckets[x.bid];
          Object.keys(b.del).forEach(id => { delete rows[id]; });
          Object.keys(b.set).forEach(id => {
            // الإيصالات والمصروفات برقم من الجهاز: لو موجودة لا نكررها
            if ((x.n === 'FeePayments' || x.n === 'Expenses') && rows[id] && !ctx.base[x.n][id]) { dupRow = true; return; }
            rows[id] = b.set[id];
          });
          tx.set(x.ref, { v: counter, m: bucketMonth(x.n, x.bid), rows });
        });
        names.forEach(n => { versions[n] = counter; });
        tx.update(metaRef, { counter, versions });
        if (reqRef) tx.set(reqRef, { at: new Date().toISOString(), action: ctx.action, result: ctx.small || {} });
        return { counter, before, dupRow };
      });
    }

    async function write(action, data, ctx) {
      const user = me || await loadMe();
      if (!user) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
      let out;
      try { out = core.run(action, data, user, ctx.cache || {}); }
      catch (e) { return { success: false, error: String(e.message || e) }; }
      const result = Object.assign({ success: true }, out.result);
      const plan = planOf(out);
      if (!Object.keys(plan).length) return result;
      const small = result.id ? { id: result.id } : {};
      const c = await commit(plan, { requestId: ctx.requestId, action, base: out.base, small });
      if (c.duplicate) return Object.assign({ success: true, duplicate: true, changes: {} }, c.result);
      const changes = {}, versions = {};
      Object.keys(plan).forEach(n => {
        changes[n] = plan[n].list ? { full: plan[n].list } : { rows: plan[n].rows, deleted: plan[n].deleted };
        // نعتمد الإصدار الجديد فقط لو كانت نسخة الجهاز محدثة؛ وإلا تجلب المزامنة القادمة ما فاته
        if (ctx.versions && String(ctx.versions[n]) === String(c.before[n])) versions[n] = c.counter;
      });
      if (c.dupRow) result.duplicate = true;
      result.changes = changes;
      result.versions = versions;
      return result;
    }

    /* ================= المستخدمين ================= */
    async function bumpUsers(tx, metaSnap) {
      const meta = metaSnap.data();
      const counter = (Number(meta.counter) || 0) + 1;
      const versions = Object.assign({}, meta.versions || {}, { Users: counter });
      tx.update(metaRef, { counter, versions });
      return counter;
    }
    /** بعد تعديل المستخدمين: نرجع القائمة كاملة (عددها صغير) مثل نسخة Google Sheets */
    async function usersResult(counter) {
      const s = await db.collection('users').get();
      const full = s.docs.map(d => ({ Username: d.id, Role: d.data().Role, Teacher_ID: String(d.data().Teacher_ID || '') }));
      return { success: true, changes: { Users: { full } }, versions: { Users: counter } };
    }

    async function login(data) {
      await authReady;
      const username = core.clean(data.username), password = String(data.password || '');
      if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
      const meta = await metaRef.get();
      if (!meta.exists) return { success: false, needsSetup: true, error: 'لا يوجد حساب مدير بعد' };
      const email = await emailFor(username);
      if (!email) return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
      try { await auth.signInWithEmailAndPassword(email, password); }
      catch (e) { if (AUTH_ERRORS[e.code]) return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }; throw e; }
      const u = await loadMe();
      if (!u) { await auth.signOut(); return { success: false, error: 'هذا الحساب موقوف أو محذوف' }; }
      return { success: true, user: u, token: 'firebase' };
    }

    /** أول تشغيل: إنشاء حساب المدير والإعدادات الافتراضية */
    async function setup(data) {
      const username = core.clean(data.username), password = String(data.password || '');
      if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      if ((await metaRef.get()).exists) return { success: false, error: 'تم إنشاء حساب المدير من قبل. سجّل الدخول.' };
      const email = newEmail();
      const cred = await auth.createUserWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      const now = new Date().toISOString();
      const settings = {};
      DEFAULT_SETTINGS.forEach(s => { settings[s.Key] = s; });
      const b = db.batch();
      b.set(metaRef, { counter: 1, versions: { Settings: 1, Users: 1 }, setupBy: uid, createdAt: now, schema: 1 });
      b.set(db.collection('users').doc(username), { Role: 'admin', Teacher_ID: '', Created_At: now, uids: [uid] });
      b.set(db.collection('names').doc(username), { email });
      b.set(db.collection('logins').doc(uid), { username, role: 'admin', teacherId: '', active: true });
      b.set(buckets('Settings').doc('all'), { v: 1, m: '9999', rows: settings });
      await b.commit();
      const u = await loadMe();
      return { success: true, user: u, token: 'firebase' };
    }

    async function addUser(data) {
      const username = core.clean(data.username), password = String(data.password || '').trim();
      if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
      if (/[\/]/.test(username) || username.length > 60) return { success: false, error: 'اسم المستخدم غير صالح' };
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      const role = core.ROLES.indexOf(data.role) >= 0 ? data.role : 'staff';
      const teacherId = role === 'teacher' ? core.clean(data.teacherId) : '';
      if (role === 'teacher' && !teacherId) return { success: false, error: 'اختر المعلم المرتبط بهذا الحساب' };
      if ((await db.collection('names').doc(username).get()).exists) return { success: false, error: 'اسم المستخدم موجود بالفعل' };
      const login = await createLogin(password);
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(metaRef);
        const nameSnap = await tx.get(db.collection('names').doc(username));
        if (nameSnap.exists) throw new Error('اسم المستخدم موجود بالفعل');
        tx.set(db.collection('users').doc(username), { Role: role, Teacher_ID: teacherId, Created_At: new Date().toISOString(), uids: [login.uid] });
        tx.set(db.collection('names').doc(username), { email: login.email });
        tx.set(db.collection('logins').doc(login.uid), { username, role, teacherId, active: true });
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    async function deleteUser(data) {
      const username = core.clean(data.username);
      if (me && username === me.username) return { success: false, error: 'لا يمكنك حذف حسابك الحالي' };
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(metaRef);
        const ref = db.collection('users').doc(username);
        const s = await tx.get(ref);
        if (!s.exists) throw new Error('المستخدم غير موجود');
        (s.data().uids || []).forEach(uid => tx.delete(db.collection('logins').doc(uid)));
        tx.delete(ref);
        tx.delete(db.collection('names').doc(username));
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    /** تغيير كلمة مرور مستخدم آخر: حساب دخول جديد له، والقديم يفقد صلاحيته فوراً */
    async function resetPassword(data) {
      const username = core.clean(data.username), password = String(data.password || '').trim();
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      const ref = db.collection('users').doc(username);
      const s = await ref.get();
      if (!s.exists) return { success: false, error: 'المستخدم غير موجود' };
      if (me && username === me.username) return { success: false, error: 'لتغيير كلمة مرورك استخدم «تغيير كلمة المرور»' };
      const login = await createLogin(password);
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(metaRef);
        const cur = await tx.get(ref);
        if (!cur.exists) throw new Error('المستخدم غير موجود');
        const u = cur.data();
        (u.uids || []).forEach(uid => tx.delete(db.collection('logins').doc(uid)));
        tx.set(db.collection('logins').doc(login.uid), { username, role: u.Role, teacherId: String(u.Teacher_ID || ''), active: true });
        tx.set(db.collection('names').doc(username), { email: login.email });
        tx.update(ref, { uids: [login.uid] });
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    async function changePassword(data) {
      const u = auth.currentUser;
      if (!u) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
      const np = String(data.newPassword || '').trim();
      if (np.length < 6) return { success: false, error: 'كلمة المرور الجديدة قصيرة (6 أحرف على الأقل)' };
      try { await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, String(data.oldPassword || ''))); }
      catch (e) { if (AUTH_ERRORS[e.code]) return { success: false, error: 'كلمة المرور الحالية غير صحيحة' }; throw e; }
      await u.updatePassword(np);
      return { success: true };
    }

    /* ================= نقل البيانات من Google Sheets ================= */
    async function importAll(data) {
      const user = me || await loadMe();
      if (!user || user.role !== 'admin') return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
      const src = data.data || {};
      const metaSnap = await metaRef.get();
      const counter = (Number(metaSnap.data().counter) || 0) + 1;
      const ops = [];
      for (const n of SHEET_NAMES) {
        if (n === 'Users' || !Array.isArray(src[n])) continue;
        (await buckets(n).get()).docs.forEach(d => ops.push(b => b.delete(d.ref)));
        const rows = src[n].map(r => core.norm(n, r));
        if (core.FULL_SHEETS[n]) { ops.push(b => b.set(buckets(n).doc('all'), { v: counter, m: '9999', list: rows })); continue; }
        const key = core.KEY_COLS[n] || 'ID';
        const groups = {};
        rows.forEach(r => { if (r[key] === '' || r[key] === undefined) return; const bid = bucketOf(n, r); (groups[bid] = groups[bid] || {})[String(r[key])] = r; });
        Object.keys(groups).forEach(bid => ops.push(b => b.set(buckets(n).doc(bid), { v: counter, m: bucketMonth(n, bid), rows: groups[bid] })));
      }
      for (let i = 0; i < ops.length; i += 400) {
        const b = db.batch();
        ops.slice(i, i + 400).forEach(f => f(b));
        await b.commit();
      }
      await db.runTransaction(async tx => {
        const m = await tx.get(metaRef);
        const c = Math.max(counter, (Number(m.data().counter) || 0) + 1);
        const versions = Object.assign({}, m.data().versions || {});
        SHEET_NAMES.forEach(n => { if (n !== 'Users' && Array.isArray(src[n])) versions[n] = c; });
        tx.update(metaRef, { counter: c, versions });
      });
      return { success: true };
    }

    /* ================= نقطة الدخول: نفس أسماء عمليات Code.gs ================= */
    async function call(action, data, ctx) {
      ctx = ctx || {};
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { success: false, network: true, error: 'لا يوجد اتصال بالإنترنت' };
      try {
        switch (action) {
          case 'ping': await metaRef.get(); return { success: true, message: 'تم الاتصال بنجاح' };
          case 'login': return await login(data || {});
          case 'setup': return await setup(data || {});
          case 'getData': return await getData((data || {}).versions, (data || {}).force, ctx.since, ctx.cache);
        }
        const user = me || await loadMe();
        if (!user) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
        const adminOnly = { addUser: addUser, deleteUser: deleteUser, resetPassword: resetPassword, importAll: importAll };
        if (adminOnly[action]) {
          if (user.role !== 'admin') return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
          return await adminOnly[action](data || {});
        }
        if (action === 'changePassword') return await changePassword(data || {});
        return await write(action, data, ctx);
      } catch (e) {
        return friendlyError(e);
      }
    }

    async function logout() { me = null; try { await auth.signOut(); } catch (e) { /* ignore */ } }

    return { call, logout, authReady, app, db, auth, bucketOf };
  }

  const api = { create, bucketOf, loadCore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SchoolFirebase = api;
})(typeof window !== 'undefined' ? window : globalThis);
