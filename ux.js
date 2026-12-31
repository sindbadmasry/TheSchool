/**
 * تجربة الاستخدام (تُدمج في المكوّن عبر withTools في tools.js):
 *  - التنقل: شريط الموبايل (4 أقسام + «المزيد») والقائمة الجانبية المجمّعة في الكمبيوتر مع الأقسام الفرعية.
 *  - البحث السريع (Ctrl+K): طالب / معلم / فصل / صفحة، ويفتح المكان المناسب مباشرة.
 */
/** ترتيب الأقسام في القائمة الجانبية وشريط الموبايل (الأهم أولاً؛ ما بعد الرابع يذهب لـ«المزيد» في الموبايل) */
const UX_ORDER = ['home', 'attendance', 'timetable', 'students', 'grades', 'finance', 'forms', 'admin'];
const UX_BOTTOM_MAX = 5;
/** مجموعات القائمة الجانبية */
const UX_GROUPS = [['main', '', ['home']], ['daily', 'اليومي', ['attendance', 'timetable']], ['academic', 'الأكاديمي', ['students', 'grades']], ['manage', 'الإدارة', ['finance', 'forms', 'admin']]];
const UX_QS_MAX = 6;
/** حالة غير تفاعلية (مؤقتات وأعلام) خارج بيانات Alpine */
const UX_STATE = { init: false, flashT: 0, del: null, delT: 0, fe: '', autoT: 0, autoBusy: false, autoAgain: false };
/** رصد الكنترول: الحفظ التلقائي بعد توقف الكتابة، وتفضيلات الجهاز */
const UX_AUTO_MS = 1500;
const UX_AUTO_KEY = 'school_ctl_autosave';
const UX_GRID_KEY = 'school_ctl_grid';
/** مهلة «تراجع» بعد الحذف البسيط */
const UX_UNDO_MS = 5000;
/** معالج الإعداد: إخفاؤه على هذا الجهاز، والصفوف والمواد المقترحة للإضافة السريعة */
const UX_WIZ_KEY = 'school_setup_hide';
/** المظهر على هذا الجهاز: light / dark / auto (حسب إعداد الجهاز) — يُطبَّق مبكراً من سكربت صغير في رأس index.html */
const UX_THEME_KEY = 'school_theme';
const UX_THEMES = [['light', 'فاتح', 'fa-sun'], ['dark', 'داكن', 'fa-moon'], ['auto', 'تلقائي', 'fa-circle-half-stroke']];
/** الاسم الافتراضي عند إنشاء قاعدة البيانات (firebase-backend.js) لا يُحسب «بيانات مدرسة» */
const UX_DEFAULT_SCHOOL = 'مدرستي';
const UX_GRADES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'].map(x => 'الصف ' + x);
const UX_SUBJECTS = ['لغة عربية', 'رياضيات', 'لغة إنجليزية', 'علوم', 'دراسات اجتماعية', 'تربية دينية', 'حاسب آلي', 'تربية فنية', 'تربية رياضية', 'لغة فرنسية', 'مهارات مهنية', 'تربية موسيقية'];
/** رسالة الخطأ ← خانتها في النموذج المفتوح (نفس رسائل الخادم والتحقق المحلي) */
const UX_FIELDS = {
  stu: [[/اسم الطالب/, 'Name'], [/الفصل أو الصف|الفصل غير موجود/, 'Class'], [/الرقم القومي/, 'NID']],
  cls: [[/اسم الفصل|فصل بنفس الاسم/, 'Name']],
  sub: [[/اسم المادة|المادة موجودة/, 'Name'], [/نطاق الحصص/, 'Range']],
  tch: [[/اسم المعلم/, 'Name'], [/«المواد والفصول»|عدد حصص|اختر فصول مادة|مكررة في فصل/, 'Teaching']],
  exam: [[/اسم الامتحان/, 'Name'], [/اختر الفصل|الفصل غير موجود/, 'Class'], [/اختر المادة/, 'Subject'], [/الترم/, 'Term'], [/الدرجة النهائية/, 'Max'], [/درجة النجاح/, 'Pass']],
  pay: [[/اختر الطالب|الطالب غير موجود/, 'Student'], [/المبلغ/, 'Amount']],
  fee: [[/اسم البند/, 'Name'], [/المبلغ/, 'Amount']],
  exp: [[/البيان/, 'Description'], [/المبلغ/, 'Amount']],
  usr: [[/اسم المستخدم وكلمة المرور/, a => (String(a.userForm.username || '').trim() ? 'password' : 'username')], [/اسم المستخدم/, 'username'], [/كلمة المرور/, 'password'], [/المعلم المرتبط/, 'teacher']],
  wiz: [[/اسم المدرسة/, 'School_Name'], [/عدد الحصص/, 'Periods_Per_Day'], [/المواد|المادة/, 'subjects'], [/المعلم/, 'teachers']]
};

function uxTools() {
  return {
    moreOpen: false,
    qs: { show: false, q: '', i: 0 },
    /** شاشة كمبيوتر (1024 فأكثر): القائمة الجانبية لا تُرسم إلا فيها */
    wide: false,
    // الجدول: خيارات التوليد المتقدمة، الخانة المضيئة، السحب والإفلات، و«المزيد» في قائمة التعارضات
    genAdv: false, ttFlash: '', ttDrag: null, ttDragOver: '', ttIssueMore: {},
    // الحذف البسيط مع «تراجع»: الصفوف المخفية مؤقتاً وشريط التراجع
    delPending: {}, undoBox: { show: false, text: '', key: '' },
    // أخطاء الخانات: «نموذج.خانة» ← الرسالة (تظهر تحت الخانة بإطار أحمر)
    fe: {},
    // رصد الكنترول: الحفظ التلقائي وحالته، وعرض كل المواد كجدول (كمبيوتر)
    ctlAuto: true, ctlSaveSt: '', ctlGrid: false,
    // معالج الإعداد لأول مرة: الخطوة المختارة، مفتوح في هذه الجلسة، مخفي على هذا الجهاز، وخانات الإضافة السريعة
    wiz: { step: '', open: false, hide: false }, wizCls: { grade: '', n: 2 }, wizSub: '', wizTch: '',
    // المظهر: الاختيار المحفوظ والحالي الفعلي (داكن أم لا)
    theme: 'light', isDark: false,

    initUx() {
      // Alpine يستدعي init() تلقائياً ومن x-init أيضاً: نسجّل المستمعين مرة واحدة فقط
      if (UX_STATE.init) return;
      UX_STATE.init = true;
      window.addEventListener('keydown', e => this.uxKey(e));
      const mq = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
      this.wide = !!(mq && mq.matches);
      if (mq) {
        const f = e => { this.wide = e.matches; if (e.matches) this.moreOpen = false; };
        if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f);
      }
      // حذف معلّق ينتظر مهلة التراجع: يُرسل فوراً لو خرج المستخدم من الصفحة أو التطبيق
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.commitDel(); });
      window.addEventListener('pagehide', () => this.commitDel());
      this.themeInit();
      try { this.ctlAuto = localStorage.getItem(UX_AUTO_KEY) !== '0'; this.ctlGrid = localStorage.getItem(UX_GRID_KEY) === '1'; this.wiz.hide = localStorage.getItem(UX_WIZ_KEY) === '1'; } catch (e) {}
      // خطأ الخانة يختفي أول ما يعدّلها المستخدم، وكل الأخطاء تُمسح عند فتح نموذج أو غلقه
      const clr = e => this.feClear(e);
      document.addEventListener('input', clr, true);
      document.addEventListener('change', clr, true);
      this.$watch('feScope', () => { if (Object.keys(this.fe).length) this.fe = {}; });
    },
    /* ---------- المظهر: فاتح / داكن / تلقائي ---------- */
    get themes() { return UX_THEMES.map(x => ({ k: x[0], name: x[1], icon: x[2], on: this.theme === x[0] })); },
    themeInit() {
      try { const t = localStorage.getItem(UX_THEME_KEY); if (UX_THEMES.some(x => x[0] === t)) this.theme = t; } catch (e) {}
      const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
      UX_STATE.darkMq = mq;
      if (mq) { const f = () => { if (this.theme === 'auto') this.themeApply(); }; if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f); }
      this.themeApply();
    },
    themeApply() {
      const mq = UX_STATE.darkMq, dark = this.theme === 'dark' || (this.theme === 'auto' && !!(mq && mq.matches));
      this.isDark = dark;
      document.documentElement.classList.toggle('dark', dark);
      const m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', dark ? '#0a0f1c' : '#ffffff');
    },
    setTheme(t) {
      if (!UX_THEMES.some(x => x[0] === t)) return;
      this.theme = t;
      try { localStorage.setItem(UX_THEME_KEY, t); } catch (e) {}
      this.themeApply();
    },
    /** زر سريع: يبدّل بين الفاتح والداكن */
    toggleTheme() { this.setTheme(this.isDark ? 'light' : 'dark'); },
    /** اختصارات لوحة المفاتيح: Ctrl/⌘+K للبحث، والأسهم و Enter و Esc داخل نافذة البحث */
    uxKey(e) {
      if (!this.isLoggedIn) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyK' || String(e.key).toLowerCase() === 'k')) {
        e.preventDefault();
        if (this.qs.show) this.closeQs(); else this.openQs();
        return;
      }
      if (!this.qs.show) return;
      const k = e.key;
      if (k === 'Escape') { e.preventDefault(); this.closeQs(); }
      else if (k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        const n = this.qsResults.length;
        if (n) this.qs.i = (this.qs.i + (k === 'ArrowDown' ? 1 : n - 1)) % n;
        this.$nextTick(() => { const el = document.querySelector('[data-qs-row][data-on="1"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); });
      } else if (k === 'Enter') {
        const r = this.qsResults[this.qs.i];
        if (r) { e.preventDefault(); this.qsGo(r); }
      }
    },

    /* ================= الحذف مع «تراجع» ================= */
    /**
     * حذف بسيط لعنصر واحد: يختفي الصف فوراً ويظهر شريط «تراجع» 5 ثوانٍ، ثم يُرسل الحذف للخادم.
     * لو رفض الخادم يرجع الصف مع رسالة الخطأ. العمليات الكبيرة أو التي تمسح بيانات مرتبطة تبقى برسالة تأكيد.
     */
    softDelete(key, text, send) {
      this.commitDel();
      this.delPending = Object.assign({}, this.delPending, { [key]: true });
      UX_STATE.del = { key, send };
      this.undoBox = { show: true, text, key };
      clearTimeout(UX_STATE.delT);
      UX_STATE.delT = setTimeout(() => this.commitDel(), UX_UNDO_MS);
    },
    /** إرسال الحذف المعلّق الآن */
    async commitDel() {
      const d = UX_STATE.del;
      if (!d) return false;
      UX_STATE.del = null; clearTimeout(UX_STATE.delT);
      if (this.undoBox.key === d.key) this.undoBox.show = false;
      let res = false;
      try { if (this.isLoggedIn) res = await d.send(); }
      finally { const p = Object.assign({}, this.delPending); delete p[d.key]; this.delPending = p; }
      return res;
    },
    undoDel() {
      const d = UX_STATE.del;
      if (!d) return;
      UX_STATE.del = null; clearTimeout(UX_STATE.delT);
      const p = Object.assign({}, this.delPending); delete p[d.key]; this.delPending = p;
      this.undoBox.show = false;
      this.notify('تم التراجع عن الحذف');
    },
    isDel(key) { return !!this.delPending[key]; },
    /** يجهّز طلب الحذف الآن (بوضع الخطة الحالي) ويُرسله لاحقاً بدون شاشة التحميل */
    quietCall(action, payload) {
      if (MODE_ACTIONS[action] && this.custom) payload = Object.assign({}, payload, { _mode: 'custom' });
      return async () => {
        const res = await this.callApi(action, payload);
        if (res && res.success) { this.applyChanges(res); return res; }
        if (res && !res.authError && res.error !== 'no url') this.notify(res.error || 'حدث خطأ', 'error');
        return false;
      };
    },

    /* ================= الحالات الفارغة ================= */
    /** عدد الامتحانات والتقييمات (بدون درجات الكنترول التي تُدار من الكنترول) */
    get examCount() { return this.data.Exams.filter(x => String(x.ID).indexOf('CTX_') !== 0).length; },

    /* ================= أخطاء الخانات ================= */
    /** النموذج المفتوح الآن (لربط رسالة الخطأ بخانتها) */
    get openForm() {
      if (this.stuModal.show) return 'stu';
      if (this.clsModal.show) return 'cls';
      if (this.subModal.show) return 'sub';
      if (this.tchModal.show) return 'tch';
      if (this.examModal.show) return 'exam';
      if (this.payModal.show) return 'pay';
      if (this.planModal.show) return 'fee';
      if (this.expModal.show) return 'exp';
      return '';
    },
    /** تغيّر النموذج أو الصفحة يمسح أخطاء الخانات القديمة */
    get feScope() { return this.openForm + '|' + this.currentTab + '|' + this.admView; },
    /** نموذج داخل الصفحة (ليس نافذة): أخطاء العملية تُربط بخاناته أثناء تنفيذها فقط */
    async withFe(form, fn) { UX_STATE.fe = form; try { return await fn(); } finally { UX_STATE.fe = ''; } },
    /** يُستدعى مع كل رسالة خطأ: لو تخص خانة في النموذج المفتوح تظهر تحتها ويُنقل التركيز إليها */
    fieldErr(msg) {
      const f = this.openForm || UX_STATE.fe, m = String(msg || '');
      if (!f || /^لم يُحفظ/.test(m)) return false;
      const r = (UX_FIELDS[f] || []).find(x => x[0].test(m));
      if (!r) return false;
      const k = f + '.' + (typeof r[1] === 'function' ? r[1](this) : r[1]);
      this.fe = { [k]: m };
      this.$nextTick(() => {
        const el = document.querySelector('[data-fe="' + k + '"]');
        if (!el || !el.offsetParent) return;
        if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (el.focus) el.focus({ preventScroll: true });
      });
      return true;
    },
    feClear(e) {
      if (!Object.keys(this.fe).length) return;
      const el = e && e.target && e.target.closest ? e.target.closest('[data-fe]') : null;
      const k = el && el.getAttribute('data-fe');
      if (k && this.fe[k]) { const o = Object.assign({}, this.fe); delete o[k]; this.fe = o; }
      // الصف أو الفصل للطالب: أي منهما يكفي
      else if (this.fe['stu.Class'] && e.target && /stuForm\.Grade/.test(e.target.getAttribute('x-model') || '')) this.fe = {};
    },

    /* ================= رصد الكنترول: تنقل كالجدول + حفظ تلقائي ================= */
    setCtlAuto(on) {
      this.ctlAuto = !!on;
      try { localStorage.setItem(UX_AUTO_KEY, on ? '1' : '0'); } catch (e) {}
      if (!on) { clearTimeout(UX_STATE.autoT); UX_STATE.autoT = 0; this.ctlSaveSt = ''; }
    },
    setCtlGrid(on) { this.ctlGrid = !!on; this.ctl.limit = 120; try { localStorage.setItem(UX_GRID_KEY, on ? '1' : '0'); } catch (e) {} },
    /** جدول كل المواد (كمبيوتر فقط) */
    get ctlGridOn() { return this.wide && this.ctlGrid; },
    /** صفوف جدول كل المواد: نفس فلتر الفصل والبحث، وكل طالب له مادة واحدة على الأقل */
    get ctlGridRows() {
      const q = this.ctl.q.trim().toLowerCase(), m = this.entry.map;
      return this.ctlRes.rows.filter(r => this.ctlSubjects.some(sb => m[sb.id] && r.id in m[sb.id]) && (!this.ctl.cls || r.classId === this.ctl.cls) && (!q || String(r.name).toLowerCase().includes(q) || String(r.seat) === q || String(r.code) === q))
        .sort((a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar'));
    },
    /** لون خانة الدرجة: خطأ أحمر، تعديل لم يُحفظ برتقالي */
    ctlCellCls(sub, sid, grid) {
      const v = (this.entry.map[sub] || {})[sid];
      if (this.ctlBad(sub, v)) return 'border-rose-500 bg-rose-50 text-rose-700';
      return String(v) !== (this.entry.base[sub] || {})[sid] ? 'border-amber-400 bg-amber-50' : (grid ? 'border-slate-200 bg-white' : '');
    },
    /** الكتابة في خانة درجة: تحدّث المسودة وتجهّز الحفظ التلقائي */
    ctlEntryInput(sub, sid, v) {
      const m = this.entry.map[sub];
      if (!m) return;
      m[sid] = v;
      this.ctlArm();
    },
    /** الحفظ التلقائي بعد توقف الكتابة (لا يعمل أثناء مراجعة شيت مرفوع ولا بعد الاعتماد) */
    ctlArm() {
      if (!this.ctlAuto || this.ctlCfg.locked || this.ctl.upload) return;
      this.ctlSaveSt = 'wait';
      clearTimeout(UX_STATE.autoT);
      UX_STATE.autoT = setTimeout(() => this.ctlAutoSave(), UX_AUTO_MS);
    },
    /** قبل تغيير الصف أو الامتحان أو الشاشة: ما كُتب ولم يُحفظ بعد يُرسل فوراً */
    ctlFlushAuto() { if (UX_STATE.autoT) this.ctlAutoSave(); },
    async ctlAutoSave() {
      clearTimeout(UX_STATE.autoT); UX_STATE.autoT = 0;
      if (UX_STATE.autoBusy) { UX_STATE.autoAgain = true; return; }
      if (!this.ctlAuto || this.ctlCfg.locked || this.ctl.upload || !this.entry.key) { if (this.ctlSaveSt === 'wait') this.ctlSaveSt = ''; return; }
      const ch = this.ctlChanges;
      if (!ch.n) { this.ctlSaveSt = ch.bad ? 'bad' : ''; return; }
      // نحتفظ بما كُتب لحظة الإرسال: ما يُكتب بعدها لا يُستبدل عند وصول الرد
      const ent = this.entry, key = ent.key, session = this.ctl.session, snap = {};
      Object.keys(ch.scores).forEach(sub => { snap[sub] = {}; Object.keys(ch.scores[sub]).forEach(sid => { snap[sub][sid] = ent.map[sub][sid]; }); });
      UX_STATE.autoBusy = true; this.ctlSaveSt = 'saving';
      let res = null;
      // بدون اتصال: يُحفظ على الجهاز (نفس حساب الخادم) ويُرسل عند عودة الاتصال
      try { res = await this.write('saveControlScores', { Year: this.ctlYear, Session: session, Grade: this.cg, Scores: ch.scores }, { quiet: true }); }
      catch (e) { res = { success: false, error: e.message }; }
      finally { UX_STATE.autoBusy = false; }
      if (res && res.success) {
        this.applyChanges(res);
        const cur = this.entry;
        if (cur.key === key) {
          const sc = this.ctlScoresOf(session);
          Object.keys(snap).forEach(sub => Object.keys(snap[sub]).forEach(sid => {
            if (!cur.base[sub] || !cur.map[sub] || !(sid in cur.map[sub])) return;
            const v = (sc[sub] || {})[sid], stored = v === undefined ? '' : String(v);
            // نفس المسودة: الخانة لم تتغير بعد الإرسال ← القيمة المحفوظة. مسودة أُعيد فتحها: الخانة التي لم يلمسها المستخدم ← المحفوظة
            if (cur === ent ? cur.map[sub][sid] === snap[sub][sid] : cur.map[sub][sid] === cur.base[sub][sid]) cur.map[sub][sid] = stored;
            cur.base[sub][sid] = stored;
          }));
        }
        this.ctlSaveSt = this.ctlSaveSt === 'wait' ? 'wait' : (ch.bad ? 'bad' : res.pending ? 'local' : 'saved');
      } else {
        this.ctlSaveSt = res && res.network ? 'offline' : 'error';
        if (res && !res.network && !res.authError && res.error !== 'no url') this.notify(res.error || 'حدث خطأ', 'error');
      }
      if (UX_STATE.autoAgain) { UX_STATE.autoAgain = false; this.ctlAutoSave(); }
    },
    get ctlSaveText() {
      return { wait: 'جاري الكتابة…', saving: 'جاري الحفظ…', saved: 'اتحفظ ✓', local: 'اتحفظ على الجهاز ✓ — يُرسل عند عودة الاتصال', bad: 'فيه درجات غلط (بالأحمر) لم تُحفظ', offline: 'لم يُحفظ — لا يوجد اتصال، اضغط حفظ بعد عودته', error: 'لم يُحفظ تلقائياً — اضغط حفظ' }[this.ctlSaveSt] || '';
    },
    /**
     * التنقل بين خانات الدرجات كالجدول: Enter أو ↓ للتالي، ↑ أو Shift+Enter للسابق،
     * وفي جدول كل المواد ← → للمادة المجاورة عند طرف النص. الانتقال يحدد الدرجة لتُكتب فوقها.
     */
    ctlEntryKey(e) {
      const k = e.key, el = e.target;
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const r = Number(el.dataset.gr), c = Number(el.dataset.gc || 0);
      if (isNaN(r)) return;
      let dr = 0, dc = 0;
      if (k === 'Enter') dr = e.shiftKey ? -1 : 1;
      else if (k === 'ArrowDown') dr = 1;
      else if (k === 'ArrowUp') dr = -1;
      else if ((k === 'ArrowLeft' || k === 'ArrowRight') && el.closest('#ctlGrid')) {
        const len = String(el.value).length, all = el.selectionStart === 0 && el.selectionEnd === len;
        // الاتجاه من اليمين لليسار: ← المادة التالية، → السابقة
        const atEdge = all || (k === 'ArrowLeft' ? el.selectionEnd === len : el.selectionStart === 0);
        if (!atEdge) return;
        dc = k === 'ArrowLeft' ? 1 : -1;
      } else return;
      e.preventDefault();
      const box = el.closest('#ctlGrid') || el.closest('#ctlEntryList');
      if (!box) return;
      const go = (rr, cc) => box.querySelector('input[data-gr="' + rr + '"]' + (dc || box.id === 'ctlGrid' ? '[data-gc="' + cc + '"]' : ''));
      let rr = r + dr, cc = c + dc, t = null;
      // خانة فارغة (الطالب ليس له هذه المادة): نتخطاها في نفس الاتجاه
      for (let i = 0; i < 400 && rr >= 0 && cc >= 0; i++) {
        t = go(rr, cc);
        if (t || (dr && !box.querySelector('input[data-gr="' + rr + '"]')) || (dc && cc > 60)) break;
        rr += dr; cc += dc;
      }
      if (!t && dr > 0) {
        // آخر صف معروض: نعرض المزيد ثم ننتقل
        const total = (box.id === 'ctlGrid' ? this.ctlGridRows : this.ctlEntryRows).length;
        if (total > this.ctl.limit) { this.ctl.limit += 200; this.$nextTick(() => { const n = go(r + 1, c); if (n) { n.focus(); n.select(); } }); }
        return;
      }
      if (t && !t.disabled) { t.focus(); if (t.select) t.select(); if (t.scrollIntoView) t.scrollIntoView({ block: 'nearest' }); }
    },

    /* ================= التنقل ================= */
    /** الأقسام المتاحة بترتيب الأهمية */
    get navTabs() { const t = this.tabs; return UX_ORDER.map(id => t.find(x => x.id === id)).filter(Boolean).concat(t.filter(x => !UX_ORDER.includes(x.id))); },
    /** مجموعات القائمة الجانبية (المجموعة الفارغة لا تظهر) */
    get navGroups() {
      const t = this.navTabs, used = new Set();
      const out = UX_GROUPS.map(([key, name, ids]) => {
        const tabs = ids.map(id => t.find(x => x.id === id)).filter(Boolean);
        tabs.forEach(x => used.add(x.id));
        return { key, name, tabs };
      });
      const rest = t.filter(x => !used.has(x.id));
      if (rest.length) out.push({ key: 'other', name: 'أخرى', tabs: rest });
      return out.filter(g => g.tabs.length);
    },
    /** شريط الموبايل: كل الأقسام لو 5 أو أقل، وإلا أهم 4 + «المزيد» */
    get bottomTabs() { const t = this.navTabs; return t.length <= UX_BOTTOM_MAX ? t : t.slice(0, UX_BOTTOM_MAX - 1); },
    get moreTabs() { const t = this.navTabs; return t.length <= UX_BOTTOM_MAX ? [] : t.slice(UX_BOTTOM_MAX - 1); },
    get moreActive() { return this.moreTabs.some(t => t.id === this.currentTab); },
    navTo(id) { this.moreOpen = false; this.goTab(id); },
    /** الأقسام الفرعية لكل صفحة (نفس أزرار أعلى الصفحة بنفس الصلاحيات) */
    subLinks(id) {
      let l = [], cur = '';
      if (id === 'attendance') {
        cur = this.attView;
        l = [['take', 'تسجيل الحضور', 'fa-clipboard-check'], ['report', 'التقارير', 'fa-chart-pie'], this.can('tattendance') && ['tci', 'حضور المعلمين', 'fa-user-clock'], this.can('subs') && ['subs', 'الاحتياط', 'fa-people-arrows'], this.can('warn') && ['warn', 'الإنذارات', 'fa-triangle-exclamation']];
      } else if (id === 'timetable') {
        cur = this.ttView;
        l = [['grid', 'الجدول', 'fa-table-cells'], this.can('plan') && ['plan', 'خطة الحصص', 'fa-list-check'], ['duty', 'الإشراف', 'fa-person-chalkboard'], this.can('plan') && ['quota', 'النصاب', 'fa-scale-balanced']];
      } else if (id === 'grades') {
        cur = this.ctl && this.ctl.view;
        l = (this.ctlViews || []).map(v => [v.id, v.name, v.icon]);
      } else if (id === 'finance') {
        if (this.isGovFees) return [];
        cur = this.finView;
        l = [['collect', 'التحصيل', 'fa-money-bill-wave'], ['expenses', 'المصروفات', 'fa-receipt'], this.can('finance', 'e') && ['plans', 'بنود الرسوم', 'fa-list-ul']];
      } else if (id === 'forms') {
        cur = this.fm.view;
        l = [['lib', 'مكتبة النماذج', 'fa-layer-group'], ['out', 'سجل الصادر', 'fa-paper-plane'], ['in', 'سجل الوارد', 'fa-inbox']];
      } else if (id === 'admin') {
        if (!(this.isAdmin || this.can('data'))) return [];
        cur = this.admView === 'settings' && this.setSec === 'platform' ? 'platform' : this.admView;
        l = [['classes', 'الفصول', 'fa-door-open'], ['subjects', 'المواد', 'fa-book'], ['teachers', 'المعلمين', 'fa-chalkboard-user'], this.isAdmin && ['users', 'المستخدمين', 'fa-users'], ['settings', 'الإعدادات', 'fa-sliders'], this.isAdmin && ['yearEnd', 'نهاية العام', 'fa-graduation-cap'], this.platTile && ['platform', 'المدارس المشتركة', 'fa-building-columns']];
      }
      return l.filter(Boolean).map(x => ({ k: x[0], name: x[1], icon: x[2], on: this.currentTab === id && cur === x[0] }));
    },
    goSub(id, k) {
      this.moreOpen = false;
      if (this.currentTab !== id) this.goTab(id);
      if (id === 'attendance') { this.attView = k; if (k === 'subs') this.loadSubs(); }
      else if (id === 'timetable') { this.ttView = k; if (k === 'duty') this.loadDuty(); }
      else if (id === 'grades') this.ctlGo(k);
      else if (id === 'finance') this.finView = k;
      else if (id === 'forms') this.fm.view = k;
      else if (id === 'admin') { if (k === 'yearEnd') this.openPromotion(); else if (k === 'platform') this.openPlatform(); else this.admView = k; }
    },

    /* ================= البحث السريع ================= */
    openQs() { this.moreOpen = false; this.qs = { show: true, q: '', i: 0 }; this.$nextTick(() => { const el = document.querySelector('[data-qs-input]'); if (el) el.focus(); }); },
    closeQs() { this.qs.show = false; },
    setQs(v) { this.qs.q = v; this.qs.i = 0; },
    /** الصفحات والأقسام الفرعية والأوامر السريعة (حسب الصلاحيات) */
    get qsPages() {
      const out = [];
      this.navTabs.forEach(t => {
        out.push({ key: 'p:' + t.id, kind: 'page', name: t.name, hint: 'صفحة', icon: t.icon, go: () => this.navTo(t.id) });
        this.subLinks(t.id).forEach(s => out.push({ key: 'p:' + t.id + ':' + s.k, kind: 'page', name: s.name, hint: t.name, icon: 'fa-solid ' + s.icon, go: () => this.goSub(t.id, s.k) }));
      });
      const cmd = (ok, key, name, icon, go) => { if (ok) out.push({ key: 'c:' + key, kind: 'cmd', name, hint: 'أمر', icon: 'fa-solid ' + icon, go }); };
      cmd(this.can('students', 'e'), 'stu', 'طالب جديد', 'fa-user-plus', () => { this.goTab('students'); this.openStudentModal(); });
      cmd(this.can('timetable', 'e'), 'gen', 'توليد الجدول تلقائياً', 'fa-wand-magic-sparkles', () => { this.goTab('timetable'); this.ttView = 'grid'; this.openGenerate(); });
      cmd(this.can('attendance', 'e'), 'att', 'تسجيل حضور اليوم', 'fa-clipboard-check', () => this.openAttFor(this.attForm.classId));
      cmd(this.ciCanSelf, 'ciMe', 'تسجيل حضوري / انصرافي', 'fa-fingerprint', () => this.ciOpen());
      cmd(this.ciCanBoard, 'ciBoard', 'كشف حضور المعلمين اليوم', 'fa-user-clock', () => this.openCiBoard(this.today()));
      cmd(this.isStaff && this.can('attendance'), 'msg', 'رسائل أولياء الأمور (واتساب)', 'fa-comments', () => this.openMsg('absent'));
      cmd(this.can('finance', 'e') && !this.isGovFees, 'pay', 'تحصيل مصروفات', 'fa-money-bill-wave', () => { this.goTab('finance'); this.openPayModal(); });
      cmd(this.isAdmin, 'backup', 'تنزيل نسخة احتياطية', 'fa-download', () => this.doBackup());
      cmd(this.isAdmin, 'wiz', 'معالج إعداد المدرسة', 'fa-rocket', () => this.wizOpen());
      cmd(true, 'theme', this.isDark ? 'الوضع الفاتح' : 'الوضع الداكن', this.isDark ? 'fa-sun' : 'fa-moon', () => this.toggleTheme());
      cmd(true, 'sync', 'تحديث البيانات الآن', 'fa-sync', () => this.fetchData());
      return out;
    },
    /** نتائج البحث: الكلمات كلها لازم تكون موجودة (بدون همزات أو تشكيل) */
    get qsResults() {
      const raw = String(this.qs.q || ''), words = nameKey(raw).split(' ').filter(Boolean);
      const pages = this.qsPages;
      if (!words.length) return pages.filter(p => p.kind === 'page' && !p.key.slice(2).includes(':')).concat(pages.filter(p => p.kind === 'cmd'));
      const match = h => words.every(w => h.includes(w));
      const out = [];
      // الطلاب: الاسم أو الكود أو هاتف ولي الأمر
      if (this.can('students')) {
        const S = this.data.Students, keys = memo_(S, 'qsKey', () => S.map(s => nameKey(s.Name)));
        const digits = nameKey(raw).replace(/\D/g, ''), code = nameKey(raw).replace(/\s/g, '');
        const hit = [];
        for (let i = 0; i < S.length && hit.length < 40; i++) {
          const s = S[i];
          if (match(keys[i]) || String(s.Code) === code || (digits.length >= 5 && String(s.Guardian_Phone || '').replace(/\D/g, '').includes(digits))) hit.push(s);
        }
        hit.sort((a, b) => (INACTIVE[a.Status] ? 1 : 0) - (INACTIVE[b.Status] ? 1 : 0) || this.byName(a, b)).slice(0, UX_QS_MAX).forEach(s => out.push({
          key: 's:' + s.ID, kind: 'student', name: s.Name, hint: (this.classById(s.Class_ID) ? this.className(s.Class_ID) : this.studentGrade(s) || 'بدون فصل') + (s.Code ? ' • ' + s.Code : '') + (INACTIVE[s.Status] ? ' • ' + s.Status : ''),
          icon: 'fa-solid fa-user-graduate', go: () => { this.goTab('students'); this.openProfile(s); }
        }));
      }
      // المعلمون: جدوله (أو بياناته لمن يدير البيانات)
      const tt = this.tabs.some(t => t.id === 'timetable'), editT = this.can('data', 'e');
      if (tt || editT) {
        this.teachers.filter(t => match(nameKey(t.Name + ' ' + (t.Specialty || '')))).slice(0, UX_QS_MAX).forEach(t => out.push({
          key: 't:' + t.ID, kind: 'teacher', name: t.Name, hint: 'معلم' + (t.Specialty ? ' • ' + t.Specialty : ''), icon: 'fa-solid fa-chalkboard-user',
          go: tt ? () => this.qsTeacherWeek(t.ID) : () => { this.goSub('admin', 'teachers'); this.openTeacherModal(t); },
          acts: [tt && editT && { icon: 'fa-pen', title: 'بيانات المعلم', go: () => { this.goSub('admin', 'teachers'); this.openTeacherModal(t); } }].filter(Boolean)
        }));
      }
      // الفصول: الطلاب، وجدول الفصل، وتسجيل حضوره
      this.classes.filter(c => match(nameKey((c.Grade || '') + ' ' + c.Name)) || match(nameKey(c.Name))).slice(0, UX_QS_MAX).forEach(c => {
        const n = this.activeStudents.filter(s => String(s.Class_ID) === String(c.ID)).length;
        const acts = [tt && { icon: 'fa-calendar-days', title: 'جدول الفصل', go: () => this.qsClassWeek(c.ID) }, this.can('attendance', 'e') && { icon: 'fa-clipboard-check', title: 'تسجيل الحضور', go: () => this.openAttFor(c.ID) }].filter(Boolean);
        const main = this.can('students') ? () => { this.goTab('students'); this.stuSearch = ''; this.stuStatus = 'نشط'; this.stuClass = String(c.ID); } : acts.length ? acts[0].go : null;
        if (main) out.push({ key: 'c:' + c.ID, kind: 'class', name: 'فصل ' + c.Name, hint: (c.Grade ? c.Grade + ' • ' : '') + n + ' طالب', icon: 'fa-solid fa-door-open', go: main, acts: this.can('students') ? acts : acts.slice(1) });
      });
      // النماذج: تفتح في المحرر مباشرة
      if (this.can('forms') && this.fmTemplates) {
        this.fmTemplates.filter(t => match(nameKey(t.t + ' ' + t.d))).slice(0, UX_QS_MAX).forEach(t => out.push({
          key: 'f:' + t.key, kind: 'form', name: t.t, hint: this.fmCat(t.cat).t, icon: 'fa-solid ' + t.icon, go: () => this.fmOpen(t.key)
        }));
      }
      pages.filter(p => match(nameKey(p.name + ' ' + (p.kind === 'page' ? p.hint : '')))).slice(0, 8).forEach(p => out.push(p));
      return out;
    },
    qsTeacherWeek(id) { this.ttMode = 'teacher'; this.ttTeacher = id; this.goTab('timetable'); this.ttView = 'grid'; },
    qsClassWeek(id) { this.ttMode = 'class'; this.ttClass = id; this.goTab('timetable'); this.ttView = 'grid'; },
    qsGo(r, act) {
      this.qs.show = false;
      this.moreOpen = false;
      const fn = act ? act.go : r.go;
      if (fn) fn();
    },
    qsKindName(k) { return { student: 'طالب', teacher: 'معلم', class: 'فصل', page: 'صفحة', cmd: 'أمر', form: 'نموذج' }[k] || ''; },

    /* ================= الرئيسية: «مطلوب اليوم» ================= */
    /** ألوان موحدة في كل التطبيق: أحمر = تعارض/خطأ، برتقالي = تنبيه، أخضر = تمام، رمادي = غير نشط، نيلي = خطوة إعداد */
    lvl(l, part) { return (UX_LVL[l] || UX_LVL.info)[part || 'box']; },
    /** كل ما يحتاج تصرفاً الآن، وكل بند يفتح مكان الحل مباشرة (حسب الصلاحيات) */
    get todoItems() {
      const out = [], add = (lvl, key, icon, title, hint, btn, go) => out.push({ lvl, key, icon, title, hint: hint || '', btn, go });
      const list = (a, n) => a.slice(0, n).join('، ') + (a.length > n ? ' …' : '');
      // البيانات والنسخة الاحتياطية (المدير)
      if (this.sizeWarn) add('danger', 'size', 'fa-database', 'تحذير: حجم البيانات يقترب من الحد', this.sizeWarn[0], 'التفاصيل', () => { this.goTab('admin'); this.admView = 'settings'; this.setSec = 'size'; });
      if (this.backupDue) add('warn', 'backup', 'fa-shield-halved', 'حان وقت النسخة الاحتياطية الأسبوعية', this.backupText, 'تنزيل', () => this.doBackup());
      // الحضور والاحتياط (للإدارة والموظفين؛ المعلم يرى جدوله فقط)
      const sd = this.schoolDay;
      if (sd && sd.isToday && this.isStaff) {
        if (this.can('attendance', 'e') && this.classes.length) {
          const miss = this.missingClasses;
          if (miss.length) add('warn', 'att', 'fa-clipboard-check', miss.length === this.classes.length ? 'لم يُسجَّل حضور أي فصل اليوم' : miss.length + ' فصل لم يُسجَّل حضورها اليوم', list(miss.map(c => c.Name), 6), 'سجّل الآن', () => this.openAttFor(miss[0].ID));
        }
        if (this.can('tattendance', 'e') && this.data.Teachers.length) {
          const tr = this.data.Attendance.find(r => r.Kind === 'معلمين' && r.Date === this.today());
          // تسجيل الحضور بالتطبيق: التذكير يفتح كشف حضور المعلمين حتى يُعتمد (والشاشة القديمة كما هي من تسجيل الحضور ← المعلمين)
          if (this.ciR.on && (!tr || String(tr.Live) === '1'))
            add('warn', 'tatt', 'fa-user-clock', tr ? 'كشف حضور المعلمين اليوم لم يُعتمد بعد' : 'لم يُسجَّل حضور المعلمين اليوم', 'حضر ' + this.ciTodayBadge.replace('/', ' من ') + ' — اعتمد الكشف حتى يظهر الاحتياط المطلوب', 'الكشف', () => this.openCiBoard(this.today()));
          else if (!tr) add('warn', 'tatt', 'fa-chalkboard-user', 'لم يُسجَّل حضور المعلمين اليوم', 'سجّل الغياب أولاً حتى يظهر الاحتياط المطلوب', 'سجّل الآن', () => this.openTeacherAtt());
        }
        const subs = this.todoSubs;
        if (subs) add('warn', 'subs', 'fa-people-arrows', subs + ' حصة احتياط بدون بديل اليوم', 'حصص معلمين غائبين اليوم', 'وزّع الاحتياط', () => this.goSub('attendance', 'subs'));
      }
      // الجدول والخطة
      if (this.tabs.some(t => t.id === 'timetable') && this.classes.length) {
        const conf = this.ttConflicts, warn = this.ttWarnings;
        if (this.ttDirty && this.can('timetable', 'e')) add('warn', 'ttDirty', 'fa-floppy-disk', 'تعديلات على الجدول لم تُحفظ', 'احفظ الجدول حتى يظهر للجميع', 'فتح الجدول', () => this.goSub('timetable', 'grid'));
        if (!this.tt.length) { if (this.ttRequired && this.can('timetable', 'e')) add('info', 'ttNone', 'fa-wand-magic-sparkles', 'خطة الحصص جاهزة ولم يُولَّد الجدول بعد', this.ttRequired + ' حصة في الخطة', 'توليد الجدول', () => { this.goSub('timetable', 'grid'); this.openGenerate(); }); }
        else if (conf) add('danger', 'ttConf', 'fa-triangle-exclamation', 'الجدول فيه ' + conf + ' حصة متعارضة', warn ? 'و' + warn + ' تنبيه آخر' : 'اضغط لعرض التعارضات وإصلاحها', 'عرض', () => this.goTtIssues());
        else if (warn) add('warn', 'ttWarn', 'fa-circle-exclamation', 'الجدول فيه ' + warn + ' تنبيه', 'ليست تعارضات، لكن تستحق المراجعة', 'عرض', () => this.goTtIssues());
        if (this.tt.length && this.ttMissingTotal) add('warn', 'ttMissing', 'fa-puzzle-piece', this.ttMissingTotal + ' حصة من الخطة غير موزعة في الجدول', 'أكملها دون تغيير الموجود', 'عرض', () => this.goTtIssues());
        if (this.ttVacantPeriods && this.can('plan')) add('warn', 'vacant', 'fa-user-slash', this.ttVacantPeriods + ' حصة في الخطة «تحتاج مدرس»', 'لن تدخل الجدول حتى يُحدَّد لها معلم', 'خطة الحصص', () => this.goSub('timetable', 'plan'));
      }
      // الطلاب
      if (this.can('students')) {
        const none = this.activeStudents.filter(s => !this.classById(s.Class_ID)).length;
        if (none) add('warn', 'noClass', 'fa-user-clock', none + ' طالب بدون فصل', 'وزّعهم على الفصول', 'عرض', () => { this.goTab('students'); this.stuSearch = ''; this.stuStatus = 'نشط'; this.stuClass = '__none'; });
      }
      if (this.can('attendance') && this.alertStudents.length) add('warn', 'absAlert', 'fa-bell', this.alertStudents.length + ' طالب تجاوزوا ' + this.absenceAlert + ' أيام غياب هذا الشهر', list(this.alertStudents.map(x => x.s.Name.split(' ').slice(0, 2).join(' ')), 3), 'عرض', () => this.scrollHome('#absAlerts'));
      // المصروفات
      if (this.can('finance')) {
        if (this.isGovFees) {
          const n = this.activeStudents.filter(s => this.feeStatus(s) === 'لم يسدد').length;
          if (n) add('warn', 'fees', 'fa-wallet', 'مصروفات لم تُسدَّد: ' + n + ' طالب', this.academicYear ? 'العام الدراسي ' + this.academicYear : '', 'عرض', () => { this.goTab('finance'); this.finClass = ''; this.finSearch = ''; this.feeFilter = 'لم يسدد'; });
        } else {
          const n = this.activeStudents.filter(s => this.studentDue(s) - this.studentPaid(s) > 0).length;
          if (n) add('warn', 'fees', 'fa-wallet', 'متأخرات مصروفات: ' + n + ' طالب', 'الإجمالي ' + this.fmt(this.finStats.outstanding), 'عرض', () => { this.goTab('finance'); this.finView = 'collect'; this.finClass = ''; this.finSearch = ''; });
        }
      }
      this.ctlTodo.forEach(x => out.push(x));
      const rank = { danger: 0, warn: 1, info: 2 };
      return out.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
    },
    /** يظهر للإدارة دائماً (حتى «كله تمام»)، وللمعلم فقط لو فيه مطلوب */
    get todoShow() { return this.todoItems.length > 0 || (this.isStaff && this.data.Classes.length > 0); },
    /** حصص المعلمين الغائبين اليوم التي لم يُحفظ لها بديل */
    get todoSubs() {
      if (!this.can('subs')) return 0;
      const date = this.today(), d = this.dateDayIndex(date);
      if (d < 0) return 0;
      const absent = this.teacherAbsentOn(date).filter(id => this.teacherById(id));
      if (!absent.length) return 0;
      const covered = new Set(this.data.Substitutes.filter(r => r.Date === date && r.Sub_Teacher_ID).map(r => r.Class_ID + '|' + r.Period));
      const seen = {};
      let need = 0;
      absent.forEach(tid => this.basePeriodList.forEach(p => this.savedCells(tid, d, p).forEach(r => {
        const k = r.Class_ID + '|' + p;
        if (seen[k]) return;
        seen[k] = 1;
        if (!covered.has(k)) need++;
      })));
      return need;
    },
    openTeacherAtt() { this.attForm.kind = 'معلمين'; this.attForm.date = this.today(); this.attView = 'take'; this.loadAttForm(); this.goTab('attendance'); },
    /** يفتح الجدول وينزل لقائمة التعارضات والتنبيهات */
    goTtIssues() {
      this.goSub('timetable', 'grid');
      this.$nextTick(() => setTimeout(() => { const el = document.querySelector('[data-tt-issues]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60));
    },
    /* ================= الجدول: خطوات العمل + تعارضات قابلة للضغط + سحب وإفلات ================= */
    /** الخطة ← التوليد ← المراجعة والحفظ، ولكل خطوة حالتها (تمام / تنبيه / تعارض / مطلوبة / لاحقاً) */
    get ttSteps() {
      const req = this.ttRequired, vac = this.ttVacantPeriods, over = this.ttOverloaded.list.length;
      const st = (o, s, sub) => Object.assign(o, { st: s, sub });
      const plan = { k: 'plan', n: 1, name: 'الخطة' }, gen = { k: 'gen', n: 2, name: 'التوليد' }, rev = { k: 'rev', n: 3, name: 'المراجعة والحفظ' };
      if (!req) st(plan, 'info', 'اكتب حصص كل فصل');
      else if (over) st(plan, 'danger', over + ' فصل حصصه أكثر من الخانات');
      else if (vac) st(plan, 'warn', vac + ' حصة تحتاج مدرس');
      else st(plan, 'ok', req + ' حصة');
      if (!this.tt.length) st(gen, req ? 'info' : 'off', req ? 'لم يُولَّد بعد' : 'بعد الخطة');
      else if (this.ttMissingTotal) st(gen, 'warn', 'ناقص ' + this.ttMissingTotal + ' حصة');
      else st(gen, 'ok', this.tt.length + ' حصة موزعة');
      if (!this.tt.length) st(rev, 'off', 'بعد التوليد');
      else if (this.ttConflicts) st(rev, 'danger', this.ttConflicts + ' تعارض');
      else if (this.ttDirty) st(rev, 'warn', 'لم يُحفظ بعد');
      else if (this.ttWarnings) st(rev, 'warn', this.ttWarnings + ' تنبيه • محفوظ');
      else st(rev, 'ok', 'محفوظ');
      return [plan, gen, rev];
    },
    ttStepGo(k) {
      if (k === 'plan') { this.ttView = 'plan'; return; }
      if (k === 'gen') { this.ttView = 'grid'; this.openGenerate(this.tt.length && this.ttMissingTotal && !this.ttConflicts ? 'fill' : 'full'); return; }
      this.goTtIssues();
    },
    /** ملخص الخيارات المتقدمة المفعّلة في نافذة التوليد */
    get genAdvText() {
      const g = this.genModal, l = [], locked = this.tt.filter(e => e.locked).length;
      if (g.mode !== 'fill' && locked) l.push(g.keepLocked ? 'المثبتة تبقى (' + locked + ')' : 'المثبتة تتغير');
      if (g.thorough) l.push('بحث أعمق');
      if (this.priorityActive && g.starBalance) l.push('كسر ★ للتوازن');
      return l.join(' • ') || 'الإعدادات العادية';
    },
    /** خانات كل نوع تعارض/تنبيه مرتبة بالفصل ثم اليوم ثم الحصة */
    get ttIssueCells() {
      const by = {};
      rawOf_(this.tt).forEach(e => this.cellIssues(e).forEach(k => { (by[k] = by[k] || []).push(e); }));
      Object.keys(by).forEach(k => by[k].sort((a, b) => AR_COLLATOR_.compare(String(this.className(a.classId)), String(this.className(b.classId))) || a.day - b.day || a.period - b.period));
      return by;
    },
    ttCellLabel(e) { return this.className(e.classId) + ' • ' + (this.days[e.day] || 'يوم ' + (e.day + 1)) + ' ح' + (e.period + 1) + ' • ' + this.subjectName(e.subjectId); },
    /** يفتح جدول فصل الخانة ويحددها بوميض */
    goCell(e) {
      this.ttView = 'grid'; this.ttMode = 'class'; this.ttClass = e.classId; this.swapFrom = null;
      const key = e.classId + '|' + e.day + '|' + e.period;
      this.ttFlash = key;
      clearTimeout(UX_STATE.flashT);
      UX_STATE.flashT = setTimeout(() => { if (this.ttFlash === key) this.ttFlash = ''; }, 3000);
      this.$nextTick(() => setTimeout(() => { const el = document.querySelector('[data-cell="' + key + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }, 40));
    },
    goClassTT(classId) {
      this.ttView = 'grid'; this.ttMode = 'class'; this.ttClass = classId;
      this.$nextTick(() => { const el = document.querySelector('[data-tt-grid]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    },
    /** السحب والإفلات (الكمبيوتر): نقل/تبديل حصتين في نفس الفصل بنفس قواعد التبديل */
    ttCanDrag(d, p) { const e = this.wide && this.ttMode === 'class' && this.can('timetable', 'e') && this.cellAt(this.ttClass, d, p); return !!e && !e.locked; },
    ttDragStart(ev, d, p) {
      if (!this.ttCanDrag(d, p)) { ev.preventDefault(); return; }
      this.ttDrag = { classId: this.ttClass, d, p }; this.swapFrom = null;
      try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', d + '|' + p); } catch (x) {}
    },
    ttDragEnter(d, p) { if (this.ttDrag) this.ttDragOver = d + '|' + p; },
    ttDropOn(d, p) {
      const a = this.ttDrag;
      this.ttDrag = null; this.ttDragOver = '';
      if (!a || a.classId !== this.ttClass || (a.d === d && a.p === p) || p >= this.classDayP(this.ttClass, d)) return;
      this.swapCells(this.ttClass, a.d, a.p, d, p);
    },
    ttDragEnd() { this.ttDrag = null; this.ttDragOver = ''; },
    /* ================= الكنترول: مسار الخطوات + تقدم الرصد لكل فصل ================= */
    /** المواد ← الجلوس ← الرصد ← النتيجة ← الشهادات، بحالة كل خطوة للصف والامتحان المختارين */
    get ctlPath() {
      if (!this.ctlStaff) return [];
      const o = this.ctlOverview.find(x => x.g === this.cg) || { subs: 0, n: 0, seated: 0, unseated: 0, entry: 0, rate: 0, done: 0, locked: '' };
      const v = {}; (this.ctlViews || []).forEach(x => { v[x.id] = x; });
      const st = (id, s, sub, extra) => Object.assign({ id, name: (v[id] || {}).name || id, icon: (v[id] || {}).icon || '', st: s, sub }, extra || {});
      const ready = o.subs > 0 && o.n > 0;
      return [
        o.subs ? st('setup', 'ok', o.subs + ' مادة') : st('setup', 'info', 'ابدأ هنا'),
        !ready ? st('seats', 'off', o.subs ? 'لا طلاب' : 'بعد المواد') : !o.seated ? st('seats', 'info', 'وزّع الأرقام') : o.unseated ? st('seats', 'warn', o.unseated + ' بدون رقم') : st('seats', 'ok', o.seated + ' طالب'),
        !ready ? st('entry', 'off', 'بعد المواد') : o.entry >= 100 ? st('entry', 'ok', 'مكتمل', { pct: 100 }) : st('entry', 'info', 'رصد ' + o.entry + '%', { pct: o.entry }),
        o.locked ? st('result', 'ok', 'معتمدة') : ready && o.entry >= 100 ? st('result', 'info', 'راجع واعتمد') : st('result', 'off', 'بعد الرصد'),
        o.locked ? st('certs', 'info', 'جاهزة') : st('certs', 'off', 'بعد الاعتماد')
      ];
    },
    /** باقي أدوات الكنترول (اللوحة، الأوائل، الراسبون، الكشوف) والتقييمات العامة */
    get ctlToolViews() { const path = this.ctlPath.map(x => x.id); return (this.ctlViews || []).filter(v => !path.includes(v.id)); },
    /** نسبة الرصد لكل فصل في الصف الحالي: لمادة محددة (من الدرجات المكتوبة الآن) أو لكل المواد */
    ctlClassProgress(sub) {
      const by = {}, m = sub ? (this.entry.map[sub] || {}) : null;
      this.ctlRes.rows.forEach(r => {
        const k = String(r.classId || '');
        const x = by[k] = by[k] || { id: k, name: r.className, n: 0, done: 0 };
        if (sub) { if (r.cells[sub] && r.id in m) { x.n++; if (String(m[r.id] === undefined ? '' : m[r.id]).trim() !== '') x.done++; } }
        else { x.n += r.need; x.done += r.entered; }
      });
      return Object.values(by).filter(x => x.n).map(x => Object.assign(x, { pct: Math.round(x.done / x.n * 100) }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar', { numeric: true }));
    },
    /** بنود الكنترول في «مطلوب اليوم»: رصد بدأ ولم يكتمل، ونتيجة اكتمل رصدها ولم تُعتمد */
    get ctlTodo() {
      if (!this.ctlStaff || !this.grades.length || !this.data.Control.length) return [];
      const out = [];
      (this.ctlSessions || []).forEach(ss => {
        const rows = this.grades.map(g => { const r = this.ctlResultOf(g, ss.id); return { g, subs: r.subs.length, n: r.stats.students, entry: r.stats.entry, locked: r.cfg.locked }; }).filter(x => x.subs && x.n);
        const part = rows.filter(x => x.entry > 0 && x.entry < 100), done = rows.filter(x => x.entry >= 100 && !x.locked);
        const go = (g, view) => () => { this.goTab('grades'); this.ctlSetSession(ss.id); this.ctlSetGrade(g); this.ctlGo(view); };
        if (part.length) out.push({ lvl: 'warn', key: 'ctlEntry-' + ss.id, icon: 'fa-pen-to-square', title: 'رصد ' + ss.full.replace('امتحان ', '') + ' لم يكتمل: ' + part.length + ' صف', hint: part.slice(0, 4).map(x => x.g + ' ' + x.entry + '%').join('، '), btn: 'أكمل الرصد', go: go(part[0].g, 'entry') });
        if (done.length) out.push({ lvl: 'info', key: 'ctlLock-' + ss.id, icon: 'fa-lock', title: 'نتيجة ' + ss.full.replace('امتحان ', '') + ' جاهزة للاعتماد: ' + done.length + ' صف', hint: done.slice(0, 4).map(x => x.g).join('، '), btn: 'راجع واعتمد', go: go(done[0].g, 'result') });
      });
      return out;
    },
    /* ================= معالج الإعداد لأول مرة ================= */
    /**
     * بيانات المدرسة ← الفصول ← المواد والمعلمين ← الخطة ← التوليد.
     * حالة كل خطوة محسوبة من البيانات نفسها، فتكتمل تلقائياً أياً كان مكان الإضافة (المعالج، الإدارة، Excel).
     */
    get wizSteps() {
      const name = this.wizSchoolName(this.setting('School_Name', ''));
      const nc = this.classes.length, ns = this.subjects.length, nt = this.teachers.length;
      const req = this.ttRequired, plan = this.ttSteps[0];
      const mk = (k, label, icon, done, st, sub) => ({ k, name: label, icon, done, st: done && st === 'info' ? 'ok' : st, sub });
      // فصول بدون أي حصة في الخطة (تنبيه فقط: قد تكون فصولاً لا تحتاج جدولاً)
      const noPlan = req ? nc - this.wizPlanClasses : 0;
      const planDone = req > 0 && plan.st !== 'danger';
      const planSt = !nc || !ns ? 'off' : plan.st === 'danger' ? 'danger' : !req ? 'info' : plan.st === 'warn' || noPlan ? 'warn' : 'ok';
      const planSub = !nc || !ns ? 'بعد الفصول والمواد' : plan.st === 'ok' && noPlan ? noPlan + ' فصل بدون خطة' : plan.sub;
      const tt = this.tt.length, saved = tt > 0 && !this.ttDirty;
      const genSt = !tt ? (req ? 'info' : 'off') : this.ttDirty ? 'warn' : this.ttConflicts ? 'danger' : this.ttMissingTotal ? 'warn' : 'ok';
      const genSub = !tt ? (req ? 'لم يُولَّد بعد' : 'بعد الخطة') : this.ttDirty ? 'لم يُحفظ بعد' : this.ttConflicts ? this.ttConflicts + ' تعارض' : this.ttMissingTotal ? 'ناقص ' + this.ttMissingTotal + ' حصة' : tt + ' حصة • محفوظ';
      return [
        mk('school', 'بيانات المدرسة', 'fa-school', !!name, 'info', name || 'الاسم والأيام والحصص'),
        mk('classes', 'الفصول', 'fa-door-open', nc > 0, 'info', nc ? nc + ' فصل' : 'أضف فصول المدرسة'),
        mk('staff', 'المواد والمعلمين', 'fa-chalkboard-user', ns > 0 && nt > 0, 'info', ns + ' مادة • ' + nt + ' معلم'),
        mk('plan', 'الخطة', 'fa-table-list', planDone, planSt, planSub),
        mk('gen', 'التوليد', 'fa-wand-magic-sparkles', saved, genSt, genSub)
      ];
    },
    /** عدد الفصول التي لها حصص في الخطة */
    get wizPlanClasses() { const has = new Set(this.planA.filter(a => this.num(a.Periods) > 0).map(a => String(a.Class_ID))); return this.classes.filter(c => has.has(String(c.ID))).length; },
    get wizDone() { return this.wizSteps.filter(s => s.done).length; },
    /** اسم المدرسة الفعلي (الاسم الافتراضي «مدرستي» = لم يُكتب بعد) */
    wizSchoolName(v) { const n = String(v || '').trim(); return n === UX_DEFAULT_SCHOOL ? '' : n; },
    get wizPct() { return Math.round(this.wizDone / this.wizSteps.length * 100); },
    get wizAll() { return this.wizDone === this.wizSteps.length; },
    /** يظهر للمدير في الرئيسية حتى يكتمل الإعداد أو يخفيه، ويُفتح لاحقاً من الإعدادات أو البحث السريع */
    get wizShow() { return this.isAdmin && !this.wiz.hide && (!this.wizAll || this.wiz.open); },
    /** الخطوة المعروضة: ما اختاره المستخدم، وإلا أول خطوة لم تكتمل، وبعد آخر خطوة «الختام» */
    get wizCur() {
      const s = this.wizSteps, k = this.wiz.step;
      if (k === 'done' || s.some(x => x.k === k)) return k;
      const f = s.find(x => !x.done);
      return f ? f.k : 'done';
    },
    get wizStep() { return this.wizSteps.find(x => x.k === this.wizCur) || { k: 'done', done: true, st: 'ok', sub: '' }; },
    /** الخطوة التالية تكون الزر الرئيسي فقط لو الحالية مكتملة بلا تنبيه، وإلا زر الخطوة نفسها */
    get wizNextMain() { const s = this.wizStep; return this.wizCur !== 'school' && s.done && s.st === 'ok'; },
    get wizNextName() { return (this.wizSteps.find(x => !x.done) || {}).name || ''; },
    wizDot(s) {
      if (s.done || s.st === 'warn' || s.st === 'danger') return this.lvl(s.st, 'icon');
      if (s.k === this.wizCur) return 'bg-indigo-600 text-white';
      return s.st === 'off' ? 'bg-slate-200 text-slate-500' : 'bg-white border-2 border-indigo-200 text-indigo-700';
    },
    wizGo(k) { this.wiz.open = true; this.wiz.step = k; this.fe = {}; },
    /** الخطوة السابقة/التالية بالترتيب (from: الخطوة قبل الحفظ، لأن الحفظ قد يغيّر «أول خطوة لم تكتمل») */
    wizMove(d, from) {
      const s = this.wizSteps, cur = from || this.wizCur, i = (cur === 'done' ? s.length : s.findIndex(x => x.k === cur)) + d;
      this.wizGo(i >= s.length ? 'done' : s[Math.max(0, i)].k);
      this.$nextTick(() => { const el = document.querySelector('#wizCard'); if (el && el.scrollIntoView && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    },
    wizHide() {
      this.wiz.hide = true; this.wiz.open = false;
      try { localStorage.setItem(UX_WIZ_KEY, '1'); } catch (e) {}
      this.notify('تم إخفاء معالج الإعداد — يفتح في أي وقت من الإدارة ← الإعدادات');
    },
    wizOpen(k) {
      this.wiz.hide = false; this.wiz.open = true; this.wiz.step = k || '';
      try { localStorage.removeItem(UX_WIZ_KEY); } catch (e) {}
      this.scrollHome('#wizCard');
    },
    /** «إنهاء» بعد اكتمال كل الخطوات: يختفي المعالج من الرئيسية */
    wizFinish() { this.wiz.open = false; this.wiz.step = ''; },
    /** يترك المعالج لشاشة أخرى ويُظهر شريط «رجوع للمعالج» أعلاها */
    wizAway(fn) { this.wiz.open = true; fn(); },
    /** الخطوة 1: نفس «حفظ الإعدادات» ثم الخطوة التالية */
    async wizSaveSchool() {
      const f = this.settingsForm;
      if (!this.wizSchoolName(f.School_Name)) return this.withFe('wiz', () => this.notify(String(f.School_Name || '').trim() ? 'اكتب اسم المدرسة الحقيقي بدل «' + UX_DEFAULT_SCHOOL + '»' : 'أدخل اسم المدرسة', 'error'));
      if (!(f.days || []).length) return this.notify('اختر أيام الدراسة', 'error');
      const p = this.num(f.Periods_Per_Day), from = this.wizCur;
      if (!(p >= 1 && p <= 12)) return this.withFe('wiz', () => this.notify('أدخل عدد الحصص في اليوم (من 1 إلى 12)', 'error'));
      if (await this.saveSettings()) this.wizMove(1, from);
    },
    get wizGrades() { return UX_GRADES; },
    gradeClassCount(g) { return this.classes.filter(c => c.Grade === g).length; },
    /** أول صف ليس له فصول بعد (اختيار الإضافة السريعة) */
    wizNextGrade() { return UX_GRADES.find(g => !this.gradeClassCount(g)) || UX_GRADES[0]; },
    /** أسماء الفصول الجديدة بنظام «رقم الصف/رقم الفصل» مع تخطي الأسماء الموجودة */
    get wizClsNames() {
      const i = UX_GRADES.indexOf(this.wizCls.grade), n = Math.min(20, Math.max(0, Math.floor(this.num(this.wizCls.n))));
      if (i < 0 || !n) return [];
      const used = new Set(this.classes.map(c => nameKey(c.Name))), out = [];
      for (let k = 1; out.length < n && k < 100; k++) { const nm = (i + 1) + '/' + k; if (!used.has(nameKey(nm))) out.push(nm); }
      return out;
    },
    /** فصول صف كامل مرة واحدة (نفس استيراد Excel على الخادم: الأسماء الموجودة لا تتكرر) */
    async wizAddClasses() {
      const names = this.wizClsNames, g = this.wizCls.grade;
      if (!names.length) return this.notify('اختر الصف وعدد الفصول', 'error');
      if (await this.run('bulkImport', { classes: names.map(Name => ({ Name, Grade: g })) }, 'تمت إضافة ' + names.length + ' فصل: ' + names.join('، '))) this.wizCls.grade = this.wizNextGrade();
    },
    /** قائمة أسماء مكتوبة بفاصلة أو سطر، بدون تكرار وبدون الموجود فعلاً */
    wizNames(text, have) {
      const seen = new Set(have.map(x => nameKey(x.Name))), out = [];
      String(text || '').split(/[,،\n]+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach(x => {
        const k = nameKey(x.split(/\s+-\s+/)[0]);
        if (k && !seen.has(k)) { seen.add(k); out.push(x); }
      });
      return out;
    },
    get wizSubList() { return this.wizNames(this.wizSub, this.subjects); },
    get wizSubSuggest() { const have = new Set(this.subjects.map(s => nameKey(s.Name))); return UX_SUBJECTS.filter(n => !have.has(nameKey(n))); },
    wizSubPicked(n) { return this.wizSubList.some(x => nameKey(x) === nameKey(n)); },
    wizSubToggle(n) {
      const l = this.wizSubList;
      this.wizSub = (this.wizSubPicked(n) ? l.filter(x => nameKey(x) !== nameKey(n)) : l.concat(n)).join('، ');
    },
    async wizAddSubjects() {
      const l = this.wizSubList;
      if (!l.length) return this.withFe('wiz', () => this.notify(this.wizSub.trim() ? 'المواد المكتوبة موجودة بالفعل' : 'اكتب أسماء المواد أو اختر من المقترحة', 'error'));
      if (await this.withFe('wiz', () => this.run('bulkImport', { subjects: l.map(Name => ({ Name })) }, 'تمت إضافة ' + l.length + ' مادة'))) this.wizSub = '';
    },
    /** معلم في كل سطر، والتخصص اختياري بعد شرطة: «أحمد محمود - رياضيات» */
    get wizTchList() {
      return this.wizNames(this.wizTch, this.teachers).map(x => { const p = x.split(/\s+-\s+/); return { Name: p[0].trim(), Specialty: p.slice(1).join(' - ').trim() }; }).filter(x => x.Name);
    },
    async wizAddTeachers() {
      const l = this.wizTchList;
      if (!l.length) return this.withFe('wiz', () => this.notify(this.wizTch.trim() ? 'المعلمون المكتوبون موجودون بالفعل' : 'اكتب أسماء المعلمين (اسم في كل سطر)', 'error'));
      if (await this.withFe('wiz', () => this.run('bulkImport', { teachers: l }, 'تمت إضافة ' + l.length + ' معلم'))) this.wizTch = '';
    },
    /** الخطة لكل الفصول مرة واحدة (إعدادات الخطة: الصفوف × المواد) */
    wizPlanAll() { this.wizAway(() => { this.goTab('timetable'); this.ttView = 'plan'; this.$nextTick(() => this.openPs()); }); },
    get wizGenText() {
      if (!this.tt.length) return 'توليد الجدول';
      if (this.ttDirty) return 'مراجعة الجدول وحفظه';
      if (this.ttConflicts) return 'عرض التعارضات وإصلاحها';
      if (this.ttMissingTotal) return 'إكمال الحصص الناقصة';
      return 'فتح الجدول';
    },
    wizGen() {
      this.wizAway(() => {
        if (this.tt.length && this.ttConflicts && !this.ttDirty) return this.goTtIssues();
        this.goSub('timetable', 'grid');
        if (!this.tt.length) this.openGenerate();
        else if (!this.ttDirty && this.ttMissingTotal) this.openGenerate('fill');
      });
    },
    scrollHome(sel) {
      if (this.currentTab !== 'home') this.goTab('home');
      this.$nextTick(() => { const el = document.querySelector(sel); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    }
  };
}
/** ألوان المستويات (الصندوق، الأيقونة، الزر) */
const UX_LVL = {
  danger: { box: 'bg-rose-50 border-rose-200 text-rose-900', icon: 'bg-rose-600 text-white', btn: 'bg-rose-600 text-white', txt: 'text-rose-700', mark: 'fa-xmark' },
  warn: { box: 'bg-amber-50 border-amber-200 text-amber-900', icon: 'bg-amber-600 text-white', btn: 'bg-amber-600 text-white', txt: 'text-amber-700', mark: 'fa-exclamation' },
  ok: { box: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: 'bg-emerald-600 text-white', btn: 'bg-emerald-600 text-white', txt: 'text-emerald-700', mark: 'fa-check' },
  off: { box: 'bg-slate-50 border-slate-200 text-slate-500', icon: 'bg-slate-200 text-slate-500', btn: 'bg-slate-200 text-slate-600', txt: 'text-slate-400', mark: '' },
  info: { box: 'bg-indigo-50 border-indigo-100 text-indigo-900', icon: 'bg-indigo-600 text-white', btn: 'bg-indigo-600 text-white', txt: 'text-indigo-700', mark: '' }
};
