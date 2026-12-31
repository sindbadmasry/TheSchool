/**
 * تشغيل التطبيق على Firebase (خطة Spark المجانية) بدون أي سيرفر.
 *
 * الفكرة: منطق التطبيق (engine.js: التحقق، الحسابات، الاستيراد...) يعمل داخل المتصفح،
 * وهذا الملف يحفظ نتيجته في Firestore:
 *  - القراءة للتحقق تتم من البيانات الموجودة على الجهاز (بدون تكلفة قراءات).
 *  - الكتابة تتم في معاملة Firestore واحدة تقرأ المستندات المتأثرة فقط وتدمج الصفوف المعدلة.
 *  - البيانات مجمّعة في مستندات قليلة (مجموعات) لتوفير القراءات: الطلاب 8 مجموعات،
 *    الحضور لكل فصل في كل شهر، المدفوعات والمصروفات والامتحانات لكل شهر، والباقي مستند واحد.
 *  - meta/state فيه عداد يزيد مع كل كتابة + رقم إصدار لكل جدول، فالمزامنة تجلب المجموعات المتغيرة فقط.
 *  - الحماية بقواعد الأمان (firestore.rules) حسب الدور: مدير / موظف / معلم.
 *  - منصة لأكثر من مدرسة (SaaS): المدرسة الأساسية في الجذر كما هي، وكل مدرسة أخرى بكودها تحت
 *    schools/{الكود}/... (نفس الشكل تماماً)، ومستند schools/{الكود} فيه اسمها واشتراكها (يديره مالك المنصة).
 *
 * يعمل في المتصفح (Firebase compat من CDN) وفي Node للاختبارات (حزمة firebase).
 */
(function (root) {
  'use strict';

  const STUDENT_BUCKETS = 8;
  const MAX_DOCS = 450;
  const FINANCE = { FeePlans: 1, FeePayments: 1, Expenses: 1 };
  /** الجداول التي يمكن للمدير تفريغها (الإعدادات والمستخدمون مستبعدون دائماً) */
  const WIPEABLE = { Classes: 1, Subjects: 1, Teachers: 1, Students: 1, Assignments: 1, Timetable: 1, Assignments_X: 1, Timetable_X: 1, Attendance: 1, Exams: 1, FeePlans: 1, FeePayments: 1, Expenses: 1, Substitutes: 1, Warnings: 1, Duties: 1, Control: 1, Forms: 1, Letters: 1, CheckIns: 1 };
  const NETWORK_CODES = { unavailable: 1, 'deadline-exceeded': 1, 'auth/network-request-failed': 1 };
  const AUTH_ERRORS = { 'auth/wrong-password': 1, 'auth/invalid-credential': 1, 'auth/user-not-found': 1, 'auth/invalid-login-credentials': 1, 'auth/invalid-email': 1 };
  /** كود المدرسة: حروف إنجليزية صغيرة وأرقام و - (يظهر في رابط الدخول) */
  const CODE_RE = /^[a-z0-9][a-z0-9-]{2,29}$/;
  const normCode = c => String(c === undefined || c === null ? '' : c).trim().toLowerCase();
  const SUB_MSG = {
    expired: 'انتهى اشتراك المدرسة — البرنامج للعرض فقط. للتجديد تواصل مع إدارة المنصة.',
    suspended: 'حساب المدرسة موقوف. تواصل مع إدارة المنصة.',
    missing: 'المدرسة غير موجودة على المنصة.'
  };
  /** تاريخ (Timestamp من Firestore أو Date أو نص أو رقم) ← ملّي ثانية */
  function ms(v) {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number') return v;
    const t = Date.parse(v);
    return isNaN(t) ? 0 : t;
  }
  /** تاريخ انتهاء الاشتراك من النموذج: yyyy-mm-dd ← نهاية ذلك اليوم */
  function toDate(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    const s = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const d = new Date(s + 'T23:59:59'); return isNaN(d.getTime()) ? null : d; }
    const t = ms(v);
    return t ? new Date(t) : null;
  }
  const DEFAULT_SETTINGS = [
    { Key: 'School_Name', Value: 'مدرستي' },
    { Key: 'Days', Value: JSON.stringify(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']) },
    { Key: 'Periods_Per_Day', Value: '7' },
    { Key: 'Absence_Alert', Value: '5' },
    { Key: 'Terms', Value: 'الترم الأول,الترم الثاني' },
    { Key: 'Fees_Mode', Value: 'gov' }
  ];

  /* ---- توزيع الصفوف على المستندات ---- */
  function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
  const monthOf = d => (/^\d{4}-\d{2}/.test(String(d || '')) ? String(d).slice(0, 7) : '');
  const safeId = s => String(s).replace(/[\/.#$\[\]]/g, '_').slice(0, 200) || '_';
  function bucketOf(name, row) {
    switch (name) {
      case 'Students': return 'h' + (hashStr(String(row.ID)) % STUDENT_BUCKETS);
      case 'Attendance': return safeId((monthOf(row.Date) || 'nodate') + '_' + (row.Kind === 'معلمين' ? 'T' : row.Class_ID));
      // الكنترول: مستند لكل (عام × امتحان × صف) لأن أرقام الجلوس قد تكون كبيرة
      case 'Control': return safeId(row.ID);
      case 'Exams': case 'FeePayments': case 'Expenses': case 'Substitutes': case 'Warnings': case 'Letters': return monthOf(row.Date) || 'nodate';
      // تسجيل الحضور بالتطبيق: مستند لكل (شهر × معلم) — المعلم يكتب ويقرأ مستنده فقط
      case 'CheckIns': return safeId((monthOf(row.Date) || 'nodate') + '_' + row.Teacher_ID);
      default: return 'all';
    }
  }
  /** حقل m للفلترة بالتاريخ (الأرشفة): الشهر، أو 9999 لما ليس له تاريخ فيظهر دائماً */
  const bucketMonth = (name, bid) => (/^\d{4}-\d{2}/.test(bid) ? bid.slice(0, 7) : '9999');

  /* ---- حجم المستندات: حد Firestore ‏1 ميجا للمستند، فالمجموعة الكبيرة تُقسَّم تلقائياً لأجزاء ---- */
  const DOC_LIMIT = 1048576;
  /** أقصى حجم لجزء واحد (هامش أمان تحت الحد) */
  const PART_BYTES = 700 * 1024;
  /** حجم الحقول الثابتة واسم المستند (تقدير بزيادة) */
  const DOC_OVERHEAD = 1024;
  /** أقصى حجم لكتابة واحدة (حد Firestore ‏10 ميجا للمعاملة) */
  const TX_BYTES = 9 * 1024 * 1024;
  /** الجزء رقم k من المجموعة bid: bid~k (الجزء الأول هو المستند الأصلي) */
  const partId = (bid, k) => (k ? bid + '~' + k : bid);
  const baseId = id => String(id).replace(/~\d+$/, '');
  function utf8Len(str) {
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2; else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; } else n += 3;
    }
    return n;
  }
  /** حجم القيمة في تخزين Firestore (نص = بايتات UTF-8 + 1، رقم 8، خريطة = مفاتيحها وقيمها) */
  function valueBytes(v) {
    if (v === null || v === undefined || typeof v === 'boolean') return 1;
    if (typeof v === 'string') return utf8Len(v) + 1;
    if (typeof v !== 'object' || v instanceof Date) return 8;
    if (Array.isArray(v)) { let n = 0; for (const x of v) n += valueBytes(x); return n; }
    let n = 0; for (const k of Object.keys(v)) n += utf8Len(k) + 1 + valueBytes(v[k]); return n;
  }
  /** حجم صف داخل المستند (مع مفتاحه في خريطة الصفوف) */
  const rowBytes = (id, row) => (id === undefined ? 0 : utf8Len(String(id)) + 1) + valueBytes(row);
  /** تقسيم الصفوف [مفتاح، صف] على أجزاء لا يتجاوز كل منها PART_BYTES */
  function chunkRows(entries) {
    const parts = [[]];
    let size = DOC_OVERHEAD;
    entries.forEach(e => {
      const b = rowBytes(e[0], e[1]);
      if (b + DOC_OVERHEAD > PART_BYTES) {
        const err = new Error('سجل واحد كبير جداً (' + Math.round(b / 1024) + ' ك.ب) ولا يمكن حفظه — الحد للسجل الواحد ' + Math.round(PART_BYTES / 1024) + ' ك.ب. قلّل النص الطويل فيه.');
        err.tooBig = true; throw err;
      }
      if (size + b > PART_BYTES && parts[parts.length - 1].length) { parts.push([]); size = DOC_OVERHEAD; }
      parts[parts.length - 1].push(e); size += b;
    });
    return parts;
  }

  function friendlyError(e) {
    const code = e && e.code;
    if (code && NETWORK_CODES[code]) return { success: false, network: true, error: 'فشل الاتصال بالخادم. تأكد من الإنترنت.' };
    if (code === 'permission-denied') return { success: false, error: 'ليس لديك صلاحية لهذه العملية. لو كان يجب أن تكون مسموحة: أعد نشر قواعد الأمان (firestore.rules) من آخر تحديث.' };
    if (code === 'auth/too-many-requests') return { success: false, error: 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى' };
    if (code === 'auth/weak-password') return { success: false, error: 'كلمة المرور ضعيفة (6 أحرف على الأقل)' };
    if (code === 'auth/operation-not-allowed') return { success: false, error: 'فعّل تسجيل الدخول بالبريد وكلمة المرور (Email/Password) من Firebase Console ← Authentication' };
    return { success: false, error: String((e && e.message) || e) };
  }

  /**
   * @param {{firebase: object, config?: object, app?: object, engine?: object, name?: string}} opts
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
    const core = opts.engine || (typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.SchoolEngine);
    const SHEET_NAMES = Object.keys(core.SHEETS);
    /* ---- المدارس: الأساسية ('') في الجذر، والأخرى تحت schools/{الكود} بنفس الشكل ---- */
    const paths = sid => {
      const reg = sid ? db.collection('schools').doc(sid) : null;
      const col = n => (reg ? reg.collection(n) : db.collection(n));
      return { sid, reg, meta: col('meta').doc('state'), names: col('names'), users: col('users'), requests: col('requests'), buckets: n => col('data').doc(n).collection('buckets') };
    };
    let T = paths('');
    let me = null;
    /** اشتراك المدرسة الحالية (آخر قراءة) */
    let sub = null, subAt = 0;
    /** اختيار المدرسة: من شاشة الدخول أو الجلسة المحفوظة (كل طلب يحدد مدرسته) */
    function useSchool(code) {
      const sid = normCode(code);
      if (sid && !CODE_RE.test(sid)) throw Object.assign(new Error('كود المدرسة غير صحيح'), { badCode: true });
      if (sid !== T.sid) { T = paths(sid); me = null; sub = null; subAt = 0; }
      return T;
    }
    const logins = uid => db.collection('logins').doc(uid);

    let authReadyResolve;
    const authReady = new Promise(r => { authReadyResolve = r; });
    auth.onAuthStateChanged(() => authReadyResolve());

    const emailFor = async username => {
      const s = await T.names.doc(username).get();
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
      const s = await logins(u.uid).get();
      if (!s.exists || s.data().active !== true) return null;
      const d = s.data();
      // الحساب تابع لمدرسة غير المختارة
      if (normCode(d.school) !== T.sid) return null;
      me = { username: d.username, role: core.ROLES.indexOf(d.role) >= 0 ? d.role : 'staff', teacherId: String(d.teacherId || '') };
      if (T.sid) me.school = T.sid;
      if (me.role !== 'admin' && d.perms && typeof d.perms === 'object') me.perms = core.cleanPerms(d.perms);
      return me;
    }

    /** اشتراك المدرسة: active / expired (للعرض فقط) / suspended (موقوفة) / missing — المدرسة الأساسية بلا اشتراك */
    async function loadSub() {
      if (!T.sid) return null;
      const s = await T.reg.get();
      const d = s.exists ? s.data() : null;
      const exp = d ? ms(d.expiresAt) : 0;
      sub = !d ? { code: T.sid, status: 'missing', name: '', expiresAt: 0 }
        : { code: T.sid, name: String(d.name || ''), expiresAt: exp, status: d.status === 'suspended' ? 'suspended' : (!exp || Date.now() >= exp ? 'expired' : 'active') };
      subAt = Date.now();
      return sub;
    }
    async function currentSub() { return sub && Date.now() - subAt < 300000 ? sub : loadSub(); }
    const subError = s => ({ success: false, subscription: s.status, school: s, error: SUB_MSG[s.status] || SUB_MSG.missing });

    function fullVersions(v) {
      const out = {};
      SHEET_NAMES.forEach(n => { out[n] = Number((v || {})[n]) || 0; });
      return out;
    }

    function rowsOfDocs(name, docs) {
      const out = [];
      // أجزاء المجموعة الواحدة بترتيبها (bid ثم bid~1 ثم bid~2 ...)
      const key = d => [baseId(d.id), Number((d.data() || {}).part) || 0];
      docs.slice().sort((a, b) => { const x = key(a), y = key(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]; }).forEach(d => {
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
      let school = null;
      if (T.sid) {
        school = await loadSub();
        if (school.status === 'suspended' || school.status === 'missing') { me = null; await auth.signOut().catch(() => {}); return Object.assign(subError(school), { authError: true }); }
      }
      const metaSnap = await T.meta.get();
      if (!metaSnap.exists) return { success: false, error: 'قاعدة البيانات غير مهيأة' };
      const versions = fullVersions(metaSnap.data().versions);
      const sinceDay = /^\d{4}-\d{2}-\d{2}$/.test(String(since || '')) ? String(since) : '';
      const data = {};
      await Promise.all(SHEET_NAMES.map(async n => {
        if (!force && known && String(known[n]) === String(versions[n])) return;
        if (n === 'Users') {
          if (user.role !== 'admin') { data.Users = []; return; }
          const s = await T.users.get();
          data.Users = s.docs.map(userRow);
          return;
        }
        if (FINANCE[n] && !core.can(user, 'finance', 'v')) { data[n] = []; return; }
        if (n === 'Letters' && !core.can(user, 'forms', 'v')) { data[n] = []; return; }
        // تسجيلات حضور المعلمين: من يرى حضور المعلمين يقرأ الكل، والمعلم يقرأ مستنداته هو فقط (آخر 3 شهور)
        if (n === 'CheckIns' && !core.can(user, 'tattendance', 'v')) {
          if (!user.teacherId) { data[n] = []; return; }
          const months = [0, 1, 2].map(k => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); });
          const snaps = await Promise.all(months.map(m => T.buckets(n).doc(safeId(m + '_' + user.teacherId)).get()));
          let own = rowsOfDocs(n, snaps.filter(x => x.exists));
          if (sinceDay) own = own.filter(r => String(r.Date || '').slice(0, 10) >= sinceDay);
          data[n] = sortRows(n, own);
          return;
        }
        const prev = cache && cache[n];
        const full = force || !known || known[n] === undefined || !Array.isArray(prev);
        let rows;
        if (full) {
          let q = T.buckets(n);
          if (core.DATED_SHEETS[n] && sinceDay) q = q.where('m', '>=', sinceDay.slice(0, 7));
          rows = rowsOfDocs(n, (await q.get()).docs);
        } else {
          const s = await T.buckets(n).where('v', '>', Number(known[n]) || 0).get();
          const changed = {};
          s.docs.forEach(d => { changed[baseId(d.id)] = 1; });
          rows = prev.filter(r => !changed[bucketOf(n, r)]).concat(rowsOfDocs(n, s.docs));
        }
        if (core.DATED_SHEETS[n] && sinceDay) rows = rows.filter(r => { const d = String(r.Date || '').slice(0, 10); return !d || d >= sinceDay; });
        data[n] = sortRows(n, rows);
      }));
      return { success: true, me: user, versions, data, school };
    }

    /* ================= الكتابة ================= */
    /** يحوّل ما عدّله المنطق (engine.js) إلى عمليات على المستندات */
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

    /**
     * دمج ثلاثي للصف: الجهاز يرسل الصف كاملاً من نسخته المحلية، وقد تكون قديمة (جهاز آخر عدّل بعدها).
     * نأخذ صف الخادم الحالي ونطبق عليه فقط الحقول التي غيّرها هذا الجهاز فعلاً (مقارنة بما كان عنده قبل العملية)،
     * فلا تمسح نسخة قديمة تعديلات جهاز آخر (مثل نصاب معلم عدّله المدير من جهاز آخر).
     */
    function mergeRow(server, base, mine) {
      if (!server || !base) return mine;
      const out = Object.assign({}, server);
      const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
      new Set(Object.keys(mine).concat(Object.keys(base))).forEach(k => {
        if (!same(mine[k], base[k])) { if (mine[k] === undefined) delete out[k]; else out[k] = mine[k]; }
      });
      return out;
    }

    async function commit(plan, ctx) {
      const names = Object.keys(plan);
      const t = T;
      const buckets = t.buckets;
      const reqRef = ctx.requestId ? t.requests.doc(auth.currentUser.uid + '_' + ctx.requestId) : null;
      return db.runTransaction(async tx => {
        const metaSnap = await tx.get(t.meta);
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
        // المجموعة المقسّمة: نقرأ باقي أجزائها (كل القراءات قبل أي كتابة)
        const extra = await Promise.all(refs.map((x, i) => {
          const parts = snaps[i].exists ? Number(snaps[i].data().parts) || 1 : 1;
          return Promise.all(Array.from({ length: parts - 1 }, (_, k) => tx.get(buckets(x.n).doc(partId(x.bid, k + 1)))));
        }));
        const meta = metaSnap.data();
        const counter = (Number(meta.counter) || 0) + 1;
        const before = fullVersions(meta.versions);
        const versions = Object.assign({}, meta.versions || {});
        let dupRow = false;
        const merged = {};
        const writes = [];
        refs.forEach((x, i) => {
          const p = plan[x.n];
          const oldParts = 1 + extra[i].length;
          // الكتابة بأجزاء: الأول في المستند الأصلي (ومعه عدد الأجزاء)، والباقي bid~k، والأجزاء الزائدة تُحذف
          const put = (chunks, field, m) => {
            chunks.forEach((c, k) => {
              const doc = { v: counter, m, [field]: field === 'list' ? c.map(e => e[1]) : Object.fromEntries(c) };
              if (k) doc.part = k; else if (chunks.length > 1) doc.parts = chunks.length;
              writes.push({ ref: k ? buckets(x.n).doc(partId(x.bid, k)) : x.ref, doc });
            });
            for (let k = chunks.length; k < oldParts; k++) writes.push({ ref: buckets(x.n).doc(partId(x.bid, k)), del: true });
          };
          if (p.list) { put(chunkRows(p.list.map(r => [undefined, r])), 'list', '9999'); return; }
          const rows = {};
          [snaps[i]].concat(extra[i]).forEach(sn => { if (sn.exists) Object.assign(rows, sn.data().rows || {}); });
          const b = p.buckets[x.bid];
          Object.keys(b.del).forEach(id => { delete rows[id]; });
          Object.keys(b.set).forEach(id => {
            // الإيصالات والمصروفات برقم من الجهاز: لو موجودة لا نكررها
            if ((x.n === 'FeePayments' || x.n === 'Expenses') && rows[id] && !ctx.base[x.n][id]) { dupRow = true; return; }
            const v = mergeRow(rows[id], ctx.base[x.n] && ctx.base[x.n][id], b.set[id]);
            rows[id] = v; merged[x.n + '\u0000' + id] = v;
          });
          put(chunkRows(Object.keys(rows).map(id => [id, rows[id]])), 'rows', bucketMonth(x.n, x.bid));
        });
        if (writes.length > MAX_DOCS) throw Object.assign(new Error('العملية كبيرة جداً لمرة واحدة (' + writes.length + ' مستند). قسّم الملف إلى أكثر من ملف.'), { tooBig: true });
        if (writes.reduce((n, w) => n + (w.del ? 0 : valueBytes(w.doc)), 0) > TX_BYTES) throw Object.assign(new Error('حجم العملية أكبر من المسموح في كتابة واحدة. قسّم الملف إلى أكثر من ملف — مثلاً لكل ترم أو لكل صف.'), { tooBig: true });
        writes.forEach(w => { if (w.del) tx.delete(w.ref); else tx.set(w.ref, w.doc); });
        names.forEach(n => { versions[n] = counter; });
        tx.update(t.meta, { counter, versions, at: new Date().toISOString() });
        if (reqRef) tx.set(reqRef, { at: new Date().toISOString(), action: ctx.action, result: ctx.small || {} });
        return { counter, before, dupRow, merged };
      });
    }

    async function write(action, data, ctx) {
      const user = me || await loadMe();
      if (!user) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
      let out;
      // رقم الطلب يثبّت أرقام السجلات الجديدة: نفس العملية على الجهاز (بدون نت) وعلى الخادم تعطي نفس الأرقام
      try { out = core.run(action, data, user, ctx.cache || {}, ctx.requestId ? { seed: ctx.requestId, at: ctx.at } : null); }
      catch (e) { return { success: false, error: String(e.message || e) }; }
      const result = Object.assign({ success: true }, out.result);
      const plan = planOf(out);
      if (!Object.keys(plan).length) return result;
      // حد Firestore: 500 مستند في المعاملة الواحدة
      const nDocs = Object.keys(plan).reduce((n, k) => n + (plan[k].list ? 1 : Object.keys(plan[k].buckets).length), 0);
      if (nDocs > MAX_DOCS) return { success: false, error: 'العملية كبيرة جداً لمرة واحدة (' + nDocs + ' مستند). قسّم الملف إلى أكثر من ملف — مثلاً الحضور أو الدرجات لكل ترم على حدة.' };
      const small = result.id ? { id: result.id } : {};
      let c;
      try { c = await commit(plan, { requestId: ctx.requestId, action, base: out.base, small }); }
      catch (e) { if (e && e.tooBig) return { success: false, error: e.message }; throw e; }
      if (c.duplicate) return Object.assign({ success: true, duplicate: true, changes: {} }, c.result);
      const changes = {}, versions = {};
      Object.keys(plan).forEach(n => {
        const key = core.KEY_COLS[n] || 'ID';
        changes[n] = plan[n].list ? { full: plan[n].list } : { rows: plan[n].rows.map(r => c.merged[n + '\u0000' + String(r[key])] || r), deleted: plan[n].deleted };
        // نعتمد الإصدار الجديد فقط لو كانت نسخة الجهاز محدثة؛ وإلا تجلب المزامنة القادمة ما فاته
        if (ctx.versions && String(ctx.versions[n]) === String(c.before[n])) versions[n] = c.counter;
      });
      if (c.dupRow) result.duplicate = true;
      result.changes = changes;
      result.versions = versions;
      return result;
    }

    /* ================= المستخدمين ================= */
    const userRow = d => ({ Username: d.id, Role: d.data().Role, Teacher_ID: String(d.data().Teacher_ID || ''), Perms: d.data().Perms || '' });
    /** حسابات المدارس الأخرى: مستند الدخول يحمل كود مدرستها (تقرؤه قواعد الأمان) */
    const schoolField = () => (T.sid ? { school: T.sid } : {});
    /** حقول الصلاحيات في مستند الدخول (تقرؤها قواعد الأمان): perms + w الجداول المسموح الكتابة فيها + rf قراءة المالية + rl قراءة سجل الصادر والوارد */
    function loginPerms(role, perms) {
      if (role === 'admin' || !perms) return {};
      return { perms, w: core.permSheets(perms), rf: core.can({ role, perms }, 'finance', 'v'), rl: core.can({ role, perms }, 'forms', 'v'), rc: core.can({ role, perms }, 'tattendance', 'v') };
    }
    function parsePerms(v) {
      if (v === null || v === undefined || v === '') return null;
      if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } }
      return core.cleanPerms(v);
    }
    /** تعديل صلاحيات مستخدم (أو الرجوع لصلاحيات دوره بـ perms = null) */
    async function setUserPerms(data) {
      const username = core.clean(data.username);
      const ref = T.users.doc(username);
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(T.meta);
        const s = await tx.get(ref);
        if (!s.exists) throw new Error('المستخدم غير موجود');
        const u = s.data();
        if (u.Role === 'admin') throw new Error('المدير له كل الصلاحيات دائماً');
        const perms = parsePerms(data.perms);
        const uids = u.uids || [];
        const ls = await Promise.all(uids.map(uid => tx.get(logins(uid))));
        ls.forEach((l, i) => {
          if (!l.exists) return;
          const doc = Object.assign({}, l.data());
          delete doc.perms; delete doc.w; delete doc.rf; delete doc.rl; delete doc.rc;
          tx.set(logins(uids[i]), Object.assign(doc, loginPerms(u.Role, perms)));
        });
        tx.update(ref, { Perms: perms ? JSON.stringify(perms) : '' });
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    async function bumpUsers(tx, metaSnap) {
      const meta = metaSnap.data();
      const counter = (Number(meta.counter) || 0) + 1;
      const versions = Object.assign({}, meta.versions || {}, { Users: counter });
      tx.update(T.meta, { counter, versions, at: new Date().toISOString() });
      return counter;
    }
    /** بعد تعديل المستخدمين: نرجع القائمة كاملة (عددها صغير) */
    async function usersResult(counter) {
      const s = await T.users.get();
      const full = s.docs.map(userRow);
      return { success: true, changes: { Users: { full } }, versions: { Users: counter } };
    }

    async function login(data) {
      await authReady;
      const username = core.clean(data.username), password = String(data.password || '');
      if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
      const meta = await T.meta.get();
      if (!meta.exists) return T.sid ? { success: false, badCode: true, error: 'كود المدرسة غير صحيح' } : { success: false, needsSetup: true, error: 'لا يوجد حساب مدير بعد' };
      const email = await emailFor(username);
      if (!email) return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
      try { await auth.signInWithEmailAndPassword(email, password); }
      catch (e) { if (AUTH_ERRORS[e.code]) return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }; throw e; }
      me = null;
      const u = await loadMe();
      if (!u) { await auth.signOut(); return { success: false, error: 'هذا الحساب موقوف أو محذوف' }; }
      let school = null;
      if (T.sid) {
        school = await loadSub();
        if (school.status === 'suspended' || school.status === 'missing') { me = null; await auth.signOut(); return subError(school); }
      }
      return { success: true, user: u, token: 'firebase', school };
    }

    /** أول تشغيل: إنشاء حساب المدير والإعدادات الافتراضية */
    async function setup(data) {
      const username = core.clean(data.username), password = String(data.password || '');
      if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      if (T.sid) return { success: false, error: 'حساب مدير المدرسة يُنشأ من لوحة المنصة' };
      if ((await T.meta.get()).exists) return { success: false, error: 'تم إنشاء حساب المدير من قبل. سجّل الدخول.' };
      const email = newEmail();
      const cred = await auth.createUserWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      const now = new Date().toISOString();
      const settings = {};
      DEFAULT_SETTINGS.forEach(s => { settings[s.Key] = s; });
      const b = db.batch();
      b.set(T.meta, { counter: 1, versions: { Settings: 1, Users: 1 }, setupBy: uid, createdAt: now, schema: 1 });
      b.set(T.users.doc(username), { Role: 'admin', Teacher_ID: '', Created_At: now, uids: [uid] });
      b.set(T.names.doc(username), { email });
      b.set(logins(uid), { username, role: 'admin', teacherId: '', active: true });
      b.set(T.buckets('Settings').doc('all'), { v: 1, m: '9999', rows: settings });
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
      if ((await T.names.doc(username).get()).exists) return { success: false, error: 'اسم المستخدم موجود بالفعل' };
      const perms = role === 'admin' ? null : parsePerms(data.perms);
      const login = await createLogin(password);
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(T.meta);
        const nameSnap = await tx.get(T.names.doc(username));
        if (nameSnap.exists) throw new Error('اسم المستخدم موجود بالفعل');
        tx.set(T.users.doc(username), { Role: role, Teacher_ID: teacherId, Created_At: new Date().toISOString(), uids: [login.uid], Perms: perms ? JSON.stringify(perms) : '' });
        tx.set(T.names.doc(username), { email: login.email });
        tx.set(logins(login.uid), Object.assign({ username, role, teacherId, active: true }, schoolField(), loginPerms(role, perms)));
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    async function deleteUser(data) {
      const username = core.clean(data.username);
      if (me && username === me.username) return { success: false, error: 'لا يمكنك حذف حسابك الحالي' };
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(T.meta);
        const ref = T.users.doc(username);
        const s = await tx.get(ref);
        if (!s.exists) throw new Error('المستخدم غير موجود');
        (s.data().uids || []).forEach(uid => tx.delete(logins(uid)));
        tx.delete(ref);
        tx.delete(T.names.doc(username));
        return bumpUsers(tx, metaSnap);
      });
      return usersResult(counter);
    }

    /** تغيير كلمة مرور مستخدم آخر: حساب دخول جديد له، والقديم يفقد صلاحيته فوراً */
    async function resetPassword(data) {
      const username = core.clean(data.username), password = String(data.password || '').trim();
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      const ref = T.users.doc(username);
      const s = await ref.get();
      if (!s.exists) return { success: false, error: 'المستخدم غير موجود' };
      if (me && username === me.username) return { success: false, error: 'لتغيير كلمة مرورك استخدم «تغيير كلمة المرور»' };
      const login = await createLogin(password);
      const counter = await db.runTransaction(async tx => {
        const metaSnap = await tx.get(T.meta);
        const cur = await tx.get(ref);
        if (!cur.exists) throw new Error('المستخدم غير موجود');
        const u = cur.data();
        (u.uids || []).forEach(uid => tx.delete(logins(uid)));
        tx.set(logins(login.uid), Object.assign({ username, role: u.Role, teacherId: String(u.Teacher_ID || ''), active: true }, schoolField(), loginPerms(u.Role, parsePerms(u.Perms))));
        tx.set(T.names.doc(username), { email: login.email });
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

    /* ================= المنصة (SaaS): مالك المنصة يدير المدارس واشتراكاتها ================= */
    // المالك: مدير في المدرسة الأساسية اسمه في owners/{اسم المستخدم}. أول مدير يفعّل اللوحة يصبح المالك.
    // المالك لا يقرأ بيانات المدارس (طلاب، درجات...)؛ يدير فقط اسمها واشتراكها وحساب مديرها.
    const ownerRef = username => db.collection('owners').doc(username);
    const platformRef = db.collection('platform').doc('state');
    async function platformInfo() {
      const user = me || await loadMe();
      if (!user || T.sid || user.role !== 'admin') return { success: true, owner: false, claimable: false };
      try {
        const [o, p] = await Promise.all([ownerRef(user.username).get(), platformRef.get()]);
        return { success: true, owner: o.exists, claimable: !p.exists };
      } catch (e) {
        // قواعد الأمان القديمة لا تعرف المنصة: يلزم نشر firestore.rules الجديد
        if (e && e.code === 'permission-denied') return { success: true, owner: false, claimable: false, rulesOutdated: true };
        throw e;
      }
    }
    async function claimOwner() {
      const at = new Date().toISOString();
      const b = db.batch();
      b.set(ownerRef(me.username), { at, uid: auth.currentUser.uid });
      b.set(platformRef, { owner: me.username, at });
      try { await b.commit(); }
      catch (e) { if (e && e.code === 'permission-denied') return { success: false, error: 'تعذر التفعيل: المنصة لها مالك بالفعل، أو قواعد الأمان الجديدة لم تُنشر بعد' }; throw e; }
      return { success: true, owner: true };
    }
    const schoolRow = (code, x, meta) => ({
      code, name: String(x.name || ''), status: x.status === 'suspended' ? 'suspended' : 'active', expiresAt: ms(x.expiresAt),
      createdAt: String(x.createdAt || ''), admin: String(x.admin || ''), phone: String(x.phone || ''), notes: String(x.notes || ''),
      writes: meta ? Number(meta.counter) || 0 : 0, lastAt: meta ? ms(meta.at) || ms(meta.createdAt) : 0
    });
    async function listSchools() {
      const s = await db.collection('schools').get();
      const rows = await Promise.all(s.docs.map(async d => {
        let meta = null;
        try { const m = await paths(d.id).meta.get(); meta = m.exists ? m.data() : null; } catch (e) { /* */ }
        return schoolRow(d.id, d.data(), meta);
      }));
      rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.code.localeCompare(b.code));
      return { success: true, schools: rows };
    }
    /** مدرسة جديدة: سجلها واشتراكها + حساب مديرها + الإعدادات الأولى (معاملة واحدة) */
    async function createSchool(data) {
      const code = normCode(data.code);
      if (!CODE_RE.test(code)) return { success: false, error: 'كود المدرسة: حروف إنجليزية صغيرة وأرقام وشرطة (-) فقط، من 3 إلى 30 حرفاً، ويبدأ بحرف أو رقم' };
      const name = core.clean(data.name);
      if (!name) return { success: false, error: 'اكتب اسم المدرسة' };
      const username = core.clean(data.adminUser) || 'admin';
      if (/[\/]/.test(username) || username.length > 60) return { success: false, error: 'اسم المستخدم غير صالح' };
      const password = String(data.adminPassword || '').trim();
      if (password.length < 6) return { success: false, error: 'كلمة مرور المدير قصيرة (6 أحرف على الأقل)' };
      const exp = toDate(data.expiresAt);
      if (!exp) return { success: false, error: 'حدد تاريخ انتهاء الاشتراك' };
      const t = paths(code);
      const [r, m] = await Promise.all([t.reg.get(), t.meta.get()]);
      if (r.exists || m.exists) return { success: false, error: 'كود المدرسة مستخدم بالفعل — اختر كوداً آخر' };
      const login = await createLogin(password);
      const now = new Date().toISOString();
      const settings = {};
      DEFAULT_SETTINGS.forEach(x => { settings[x.Key] = Object.assign({}, x); });
      settings.School_Name = { Key: 'School_Name', Value: name };
      const b = db.batch();
      b.set(t.reg, { name, status: 'active', expiresAt: exp, createdAt: now, createdBy: me.username, admin: username, phone: core.clean(data.phone), notes: core.clean(data.notes) });
      b.set(t.meta, { counter: 1, versions: { Settings: 1, Users: 1 }, setupBy: auth.currentUser.uid, createdAt: now, at: now, schema: 1 });
      b.set(t.users.doc(username), { Role: 'admin', Teacher_ID: '', Created_At: now, uids: [login.uid] });
      b.set(t.names.doc(username), { email: login.email });
      b.set(logins(login.uid), { username, role: 'admin', teacherId: '', active: true, school: code });
      b.set(t.buckets('Settings').doc('all'), { v: 1, m: '9999', rows: settings });
      await b.commit();
      return Object.assign(await listSchools(), { created: schoolRow(code, { name, status: 'active', expiresAt: exp, createdAt: now, admin: username }, { counter: 1, at: now }) });
    }
    /** تعديل اسم المدرسة أو اشتراكها: status = active/suspended، expiresAt = yyyy-mm-dd */
    async function updateSchool(data) {
      const code = normCode(data.code);
      if (!CODE_RE.test(code)) return { success: false, error: 'كود المدرسة غير صحيح' };
      const ref = paths(code).reg;
      if (!(await ref.get()).exists) return { success: false, error: 'المدرسة غير موجودة' };
      const patch = { updatedAt: new Date().toISOString() };
      if (data.name !== undefined) { const n = core.clean(data.name); if (!n) return { success: false, error: 'اكتب اسم المدرسة' }; patch.name = n; }
      if (data.status !== undefined) patch.status = data.status === 'suspended' ? 'suspended' : 'active';
      if (data.expiresAt !== undefined) { const d = toDate(data.expiresAt); if (!d) return { success: false, error: 'تاريخ غير صحيح' }; patch.expiresAt = d; }
      ['phone', 'notes'].forEach(k => { if (data[k] !== undefined) patch[k] = core.clean(data[k]); });
      await ref.update(patch);
      return listSchools();
    }
    /** حسابات مدرسة (للمالك: لاختيار الحساب عند نسيان كلمة المرور) */
    async function schoolUsers(data) {
      const t = paths(normCode(data.code));
      if (!t.sid) return { success: false, error: 'كود المدرسة غير صحيح' };
      const s = await t.users.get();
      return { success: true, users: s.docs.map(d => ({ username: d.id, role: d.data().Role || '' })) };
    }
    /** كلمة مرور جديدة لحساب في مدرسة (مثلاً مديرها نسي كلمة المرور) */
    async function resetSchoolUser(data) {
      const code = normCode(data.code);
      if (!CODE_RE.test(code)) return { success: false, error: 'كود المدرسة غير صحيح' };
      const t = paths(code);
      const username = core.clean(data.username);
      const password = String(data.password || '').trim();
      if (!username) return { success: false, error: 'اختر الحساب' };
      if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      if (!(await t.users.doc(username).get()).exists) return { success: false, error: 'الحساب غير موجود في هذه المدرسة' };
      const login = await createLogin(password);
      await db.runTransaction(async tx => {
        const metaSnap = await tx.get(t.meta);
        const ref = t.users.doc(username);
        const cur = await tx.get(ref);
        if (!cur.exists) throw new Error('الحساب غير موجود في هذه المدرسة');
        const u = cur.data();
        (u.uids || []).forEach(uid => tx.delete(logins(uid)));
        tx.set(logins(login.uid), Object.assign({ username, role: u.Role, teacherId: String(u.Teacher_ID || ''), active: true, school: code }, loginPerms(u.Role, parsePerms(u.Perms))));
        tx.set(t.names.doc(username), { email: login.email });
        tx.update(ref, { uids: [login.uid] });
        const meta = metaSnap.data() || {};
        const counter = (Number(meta.counter) || 0) + 1;
        tx.update(t.meta, { counter, versions: Object.assign({}, meta.versions || {}, { Users: counter }), at: new Date().toISOString() });
      });
      return { success: true };
    }

    /* ================= النسخة الكاملة وحذف البيانات (المدير فقط) ================= */
    /** كل البيانات من قاعدة البيانات مباشرة (كل السنوات، وليس ما على الجهاز فقط) */
    async function exportAll() {
      const out = {};
      await Promise.all(SHEET_NAMES.filter(n => n !== 'Users').map(async n => {
        out[n] = sortRows(n, rowsOfDocs(n, (await T.buckets(n).get()).docs));
      }));
      out.Users = (await T.users.get()).docs.map(d => ({ Username: d.id, Role: d.data().Role, Teacher_ID: String(d.data().Teacher_ID || ''), Created_At: d.data().Created_At || '' }));
      return { success: true, data: out, exportedAt: new Date().toISOString() };
    }

    /**
     * تفريغ جداول كاملة (كل السنوات). الإعدادات والمستخدمون لا يُحذفون أبداً.
     * المستندات تُفرَّغ (لا تُحذف) برقم إصدار جديد، فتلتقط المزامنة التفاضلية على باقي الأجهزة الحذف.
     */
    async function wipeData(data) {
      const sheets = Array.from(new Set((data && data.sheets) || [])).filter(n => WIPEABLE[n]);
      if (!sheets.length) return { success: false, error: 'اختر البيانات المطلوب حذفها' };
      const start = (await T.meta.get()).data();
      const v = (Number(start.counter) || 0) + 1;
      const refs = [];
      let rowsDeleted = 0;
      for (const n of sheets) {
        (await T.buckets(n).get()).docs.forEach(d => {
          const x = d.data();
          const cnt = Array.isArray(x.list) ? x.list.length : Object.keys(x.rows || {}).length;
          if (!cnt) return;
          rowsDeleted += cnt;
          // أجزاء المجموعات المقسّمة تُحذف (المستند الأصلي يُفرَّغ برقم إصدار جديد)
          if (baseId(d.id) !== d.id) refs.push({ ref: d.ref, del: true });
          else refs.push({ ref: d.ref, doc: core.FULL_SHEETS[n] ? { v, m: '9999', list: [] } : { v, m: bucketMonth(n, d.id), rows: {} } });
        });
      }
      for (let i = 0; i < refs.length; i += MAX_DOCS) {
        const b = db.batch();
        refs.slice(i, i + MAX_DOCS).forEach(x => { if (x.del) b.delete(x.ref); else b.set(x.ref, x.doc); });
        await b.commit();
      }
      const counter = await db.runTransaction(async tx => {
        const meta = (await tx.get(T.meta)).data();
        const c = (Number(meta.counter) || 0) + 1; // قواعد الأمان: العداد يزيد 1 فقط (يساوي v ما لم يكتب أحد أثناء الحذف)
        const versions = Object.assign({}, meta.versions || {});
        sheets.forEach(n => { versions[n] = c; });
        tx.update(T.meta, { counter: c, versions, at: new Date().toISOString() });
        return c;
      });
      const changes = {}, versions = {};
      sheets.forEach(n => { changes[n] = { full: [] }; versions[n] = counter; });
      return { success: true, rowsDeleted, sheets, changes, versions };
    }

    /* ================= نقطة الدخول ================= */
    async function call(action, data, ctx) {
      ctx = ctx || {};
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { success: false, network: true, error: 'لا يوجد اتصال بالإنترنت' };
      try {
        // كل طلب يحدد مدرسته: الدخول من النموذج، والباقي من الجلسة ('' = المدرسة الأساسية)
        useSchool(action === 'login' ? (data || {}).school : ctx.school);
        switch (action) {
          case 'ping': await T.meta.get(); return { success: true, message: 'تم الاتصال بنجاح' };
          case 'login': return await login(data || {});
          case 'setup': return await setup(data || {});
          case 'getData': return await getData((data || {}).versions, (data || {}).force, ctx.since, ctx.cache);
        }
        const user = me || await loadMe();
        if (!user) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
        if (action === 'changePassword') return await changePassword(data || {});
        const platform = { platformInfo, claimOwner, listSchools, createSchool, updateSchool, schoolUsers, resetSchoolUser };
        if (platform[action]) {
          // لوحة المنصة لمديري المدرسة الأساسية فقط (وقواعد الأمان تسمح للمالك وحده)
          if (T.sid || user.role !== 'admin') return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
          return await platform[action](data || {});
        }
        // المدرسة المنتهي اشتراكها: للعرض فقط (والنسخة الكاملة مسموحة)
        if (T.sid && action !== 'exportAll') {
          const st = await currentSub();
          if (st.status !== 'active') return subError(st);
        }
        const adminOnly = { addUser: addUser, deleteUser: deleteUser, resetPassword: resetPassword, setUserPerms: setUserPerms, exportAll: exportAll, wipeData: wipeData };
        if (adminOnly[action]) {
          if (user.role !== 'admin') return { success: false, error: 'ليس لديك صلاحية لهذه العملية' };
          return await adminOnly[action](data || {});
        }
        return await write(action, data, ctx);
      } catch (e) {
        if (e && e.badCode) return { success: false, badCode: true, error: e.message };
        // رفض من الخادم لمدرسة انتهى اشتراكها أثناء العمل: رسالة واضحة بدل «ليس لديك صلاحية»
        if (e && e.code === 'permission-denied' && T.sid) {
          const st = await loadSub().catch(() => null);
          if (st && st.status !== 'active') return subError(st);
        }
        return friendlyError(e);
      }
    }

    async function logout() { me = null; try { await auth.signOut(); } catch (e) { /* ignore */ } }

    /**
     * فرق ساعة الجهاز عن وقت الخادم بالمللي ثانية (لتسجيل حضور المعلمين بوقت الخادم):
     * من وقت إصدار رمز الدخول بعد تجديده — يعمل في المتصفح وبرنامج الكمبيوتر. null لو تعذّر
     */
    async function serverOffset() {
      await authReady;
      const u = auth.currentUser;
      if (!u) return null;
      const t0 = Date.now();
      const r = await u.getIdTokenResult(true);
      const t1 = Date.now();
      const iat = Date.parse(r.issuedAtTime);
      return isFinite(iat) ? Math.round(iat + 500 - (t0 + t1) / 2) : null;
    }

    return { call, logout, authReady, app, db, auth, bucketOf, serverOffset, school: () => T.sid };
  }

  const api = { create, bucketOf, rowBytes, DOC_LIMIT, PART_BYTES, CODE_RE, normCode };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SchoolFirebase = api;
})(typeof window !== 'undefined' ? window : globalThis);
