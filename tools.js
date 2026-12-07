/**
 * أدوات إدارية إضافية تُدمج في مكوّن التطبيق (schoolApp):
 * الاحتياط، الرسائل الجماعية، إنذارات الغياب، أعمال السنة والتحليل، اللجان وأرقام الجلوس،
 * بطاقة الطالب (QR) والمسح، إفادة القيد والنقل، ترحيل آخر العام، النسخة الاحتياطية، النصاب، الإشراف اليومي.
 */
const QR_URL = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
const BACKUP_KEY = 'school_last_backup';
const EXAM_CATEGORIES = ['امتحان', 'شهري', 'أعمال سنة', 'شفوي', 'واجبات', 'مواظبة وسلوك'];
const WARN_NAMES = ['', 'الأول', 'الثاني', 'الثالث (الأخير)'];
const DEFAULT_DUTY_PLACES = 'الطابور الصباحي,الفسحة - الفناء,الفسحة - الممرات,الانصراف';
const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
/** مجموعات حذف البيانات؛ needs = ما يُحذف معها إجبارياً حتى لا تبقى سجلات بلا أصل */
const WIPE_GROUPS = [
  { k: 'att', label: 'الحضور والغياب والإنذارات والاحتياط', sheets: ['Attendance', 'Warnings', 'Substitutes'] },
  { k: 'exams', label: 'الامتحانات والدرجات والكنترول (اللجان وأرقام الجلوس)', sheets: ['Exams', 'Control'] },
  { k: 'fin', label: 'المالية: المدفوعات والمصروفات وبنود الرسوم', sheets: ['FeePayments', 'Expenses', 'FeePlans'] },
  { k: 'students', label: 'الطلاب', sheets: ['Students'], needs: ['att', 'exams', 'fin'] },
  { k: 'tt', label: 'الجدول وخطة الحصص والإشراف', sheets: ['Timetable', 'Assignments', 'Duties'] },
  { k: 'base', label: 'الفصول والمواد والمعلمين', sheets: ['Classes', 'Subjects', 'Teachers'], needs: ['att', 'exams', 'fin', 'students', 'tt'] }
];
const scriptOnce = {};
function loadScriptOnce(src, global) {
  if (window[global]) return Promise.resolve(window[global]);
  if (!scriptOnce[src]) {
    scriptOnce[src] = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = src;
      sc.onload = () => resolve(window[global]);
      sc.onerror = () => { delete scriptOnce[src]; reject(new Error('تعذر تحميل المكتبة. تأكد من الاتصال بالإنترنت.')); };
      document.head.appendChild(sc);
    });
  }
  return scriptOnce[src];
}
/** الرقم القومي المصري ← النوع وتاريخ الميلاد (نفس منطق engine.js) */
function nidInfo(v) {
  const n = String(v || '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/\s+/g, '');
  if (!/^[23]\d{13}$/.test(n)) return null;
  const y = (n[0] === '2' ? 1900 : 2000) + +n.slice(1, 3), mo = +n.slice(3, 5), d = +n.slice(5, 7);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { id: n, gender: +n[12] % 2 ? 'ذكر' : 'أنثى', birth: y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0') };
}
/** رقم الصف الدراسي من اسمه (الصف الأول / الثاني الإعدادي / 3) لاقتراح الترحيل */
function gradeRank(g) {
  const s = String(g || '');
  const d = /(\d+)/.exec(s);
  if (d) return +d[1];
  for (let i = ORDINALS.length - 1; i >= 0; i--) if (s.includes(ORDINALS[i])) return i + 1;
  return 0;
}

/**
 * الخطة الافتراضية لخطة الحصص (المرحلة الابتدائية). العدد بالحصص الأسبوعية، والفترة = حصتان افتراضياً.
 * المدرسة تعدّل الأعداد والمواد وربطها بموادها، وتُحفظ في الإعدادات (Default_Plan).
 * a: أسماء بديلة لمطابقة مواد المدرسة تلقائياً أول مرة.
 */
const DEFAULT_PLAN = {
  factor: 2,
  groups: [
    { label: 'الصفوف الأول والثاني والثالث', grades: [1, 2, 3], rows: [
      { name: 'اللغة العربية', periods: 9, a: ['عربي', 'لغة عربية'] },
      { name: 'اللغة الإنجليزية', periods: 5, a: ['انجليزي', 'لغة انجليزية', 'لغة إنجليزية'] },
      { name: 'الرياضيات', periods: 7, a: ['رياضيات', 'حساب'] },
      { name: 'التربية الدينية', periods: 5, a: ['دين', 'تربية دينية', 'الدين'] },
      { name: 'التربية البدنية والصحية', periods: 2, a: ['تربية رياضية', 'التربية الرياضية', 'ألعاب', 'تربية بدنية', 'التربية البدنية'] },
      { name: 'أنشطة التوكاتسو', periods: 1, a: ['التوكاتسو', 'توكاتسو', 'أنشطة'] }] },
    { label: 'الصفوف الرابع والخامس والسادس', grades: [4, 5, 6], rows: [
      { name: 'اللغة العربية', periods: 9, a: ['عربي', 'لغة عربية'] },
      { name: 'اللغة الإنجليزية', periods: 4, a: ['انجليزي', 'لغة انجليزية', 'لغة إنجليزية'] },
      { name: 'الرياضيات', periods: 6, a: ['رياضيات', 'حساب'] },
      { name: 'العلوم', periods: 3, a: ['علوم'] },
      { name: 'الدراسات الاجتماعية', periods: 3, a: ['دراسات', 'دراسات اجتماعية', 'الدراسات'] },
      { name: 'التربية الدينية', periods: 4, a: ['دين', 'تربية دينية', 'الدين'] },
      { name: 'التربية الفنية', periods: 2, a: ['تربية فنية', 'رسم', 'فنون'] },
      { name: 'تكنولوجيا الاتصال والمعلومات', periods: 1, a: ['تكنولوجيا المعلومات', 'حاسب آلي', 'الحاسب الآلي', 'كمبيوتر', 'الكمبيوتر', 'ICT'] },
      { name: 'المجالات', periods: 1, a: ['مجالات', 'المهارات', 'مهارات حياتية'] },
      { name: 'التربية الموسيقية', periods: 1, a: ['تربية موسيقية', 'موسيقى', 'الموسيقى'] },
      { name: 'التربية البدنية والصحية', periods: 2, a: ['تربية رياضية', 'التربية الرياضية', 'ألعاب', 'تربية بدنية', 'التربية البدنية'] }] }
  ],
  lang: { name: 'اللغة الإنجليزية (Connect Plus)', periods: 4, a: ['Connect Plus', 'كونكت بلس', 'كونكت'] }
};
const TPL_COLORS = ['#ef4444', '#8b5cf6', '#3b82f6', '#14b8a6', '#84cc16', '#f97316', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#0ea5e9', '#a855f7', '#64748b'];
/** نفس مفتاح المطابقة في engine.js: بدون "ال" والهمزات */
const subjectKey = n => nameKey(n).split(' ').map(w => w.replace(/^ال(?=..)/, '')).join(' ');

function schoolTools() {
  return {
    /* ================= الحالة ================= */
    subState: { date: '', absent: [], items: [], loaded: '', dirty: false },
    msg: { show: false, audience: 'absent', classId: '', examId: '', text: '', sent: {} },
    warnClass: '',
    anaTerm: '', cwForm: { classId: '', subjectId: '', term: '' },
    scan: { show: false, status: '', last: '', count: 0, error: '' },
    enroll: { show: false, to: '' },
    trf: { show: false, To: '', Reason: '', Date: '' },
    prom: { term: '', keepFailed: true, map: {}, newYear: '', done: '' },
    duty: { grid: {}, dirty: false },
    backupAt: 0,
    dist: { grade: '', boys: 0, girls: 0, mixed: 2, plan: null, error: '', done: false },
    quotaEdit: { id: '', v: '' },
    planFix: { show: false, target: 0, res: null, busy: false },
    tpl: { show: false, tab: 'plan', classes: {}, lang: false, teachers: {}, remove: false, done: null, factor: 2, groups: [], langRow: null, dirty: false },
    wipe: { show: false, groups: {}, backupDone: false, backupBusy: false, code: '', input: '', busy: false, done: '' },

    initTools() {
      this.backupAt = Number(this.storageGet(BACKUP_KEY)) || 0;
      this.subState.date = this.today();
      const open = () => {
        const m = /^#s=([^&]+)/.exec(location.hash || '');
        if (!m || !this.isLoggedIn) return;
        const code = decodeURIComponent(m[1]);
        const s = this.data.Students.find(x => String(x.Code) === code);
        if (!s) return;
        history.replaceState(null, '', location.pathname + location.search);
        this.goTab('students');
        this.openProfile(s);
      };
      window.addEventListener('hashchange', open);
      this.$watch('data.Students', () => open());
    },

    /* ================= عام ================= */
    dateDayIndex(date) { return this.days.indexOf(this.dayName(date)); },
    isUnavailable(t, d, p) { return !!t && (t._unav || []).indexOf(d + '-' + p) >= 0; },
    signRow(extra) {
      const p = this.principalName;
      return `<div class="sign">${(extra || []).map(x => `<span>${x}: ............</span>`).join('')}<span>مدير المدرسة: ${p ? this.escape(p) : '............'}</span></div>`;
    },

    /* ================= 1) الاحتياط ================= */
    teacherAbsentOn(date) {
      const r = this.data.Attendance.find(x => x.Kind === 'معلمين' && x.Date === date);
      const rec = r ? (r._rec || parseJson(r.Records, {})) : {};
      return Object.keys(rec).filter(id => rec[id] === 'غ' || rec[id] === 'ع');
    },
    /** الجدول المحفوظ (وليس تعديلات الجدول غير المحفوظة) — نفس ما يتحقق منه الخادم */
    savedCells(tid, d, p) {
      const m = memo_(this.data.Timetable, 'byTDP', () => {
        const o = {};
        this.data.Timetable.forEach(r => { const k = r.Teacher_ID + '|' + this.num(r.Day) + '|' + this.num(r.Period); (o[k] = o[k] || []).push(r); });
        return o;
      });
      return m[tid + '|' + d + '|' + p] || [];
    },
    loadSubs() {
      const date = this.subState.date || this.today();
      this.subState.date = date; this.subState.dirty = false;
      const saved = this.data.Substitutes.filter(r => r.Date === date);
      const absent = new Set(this.teacherAbsentOn(date).concat(saved.map(r => String(r.Absent_Teacher_ID))));
      this.subState.absent = Array.from(absent).filter(id => this.teacherById(id));
      this.subState.loaded = date;
      this.buildSubItems(saved);
    },
    buildSubItems(saved) {
      const date = this.subState.date, d = this.dateDayIndex(date);
      const old = {};
      (saved || this.subState.items).forEach(r => { old[r.Class_ID + '|' + r.Period] = r.Sub_Teacher_ID; });
      const items = [], seen = {};
      const absent = new Set(this.subState.absent);
      if (d >= 0) {
        this.subState.absent.forEach(tid => {
          this.periodList.forEach(p => {
            this.savedCells(tid, d, p).forEach(r => {
              const k = r.Class_ID + '|' + p;
              if (seen[k]) return;
              seen[k] = 1;
              // البديل المحفوظ لا يبقى لو صار غائباً أو مشغولاً الآن
              let sub = old[k] || '';
              const st = sub && this.teacherById(sub);
              if (sub && (!st || absent.has(sub) || this.savedCells(sub, d, p).length || this.isUnavailable(st, d, p))) sub = '';
              items.push({ Period: p, Class_ID: String(r.Class_ID), Subject_ID: String(r.Subject_ID), Absent_Teacher_ID: tid, Sub_Teacher_ID: sub });
            });
          });
        });
      }
      this.subState.items = items.sort((a, b) => a.Period - b.Period || this.className(a.Class_ID).localeCompare(this.className(b.Class_ID), 'ar'));
    },
    toggleSubAbsent(tid) {
      const a = this.subState.absent.slice(), i = a.indexOf(tid);
      if (i >= 0) a.splice(i, 1); else a.push(tid);
      this.subState.absent = a; this.subState.dirty = true;
      this.buildSubItems();
    },
    get subDayIndex() { return this.dateDayIndex(this.subState.date || this.today()); },
    /** عدد مرات الاحتياط لكل معلم في شهر التاريخ المختار (المحفوظ + الحالي) */
    get subMonthCounts() {
      const date = this.subState.date || this.today(), month = date.slice(0, 7), c = {};
      this.data.Substitutes.forEach(r => { if (String(r.Date).slice(0, 7) === month && r.Date !== date) c[r.Sub_Teacher_ID] = (c[r.Sub_Teacher_ID] || 0) + 1; });
      this.subState.items.forEach(r => { if (r.Sub_Teacher_ID) c[r.Sub_Teacher_ID] = (c[r.Sub_Teacher_ID] || 0) + 1; });
      return c;
    },
    dayLoad(tid, d) { return this.periodList.filter(p => this.savedCells(tid, d, p).length).length; },
    setSub(it, v) { it.Sub_Teacher_ID = v; this.subState.items = this.subState.items.slice(); this.subState.dirty = true; },
    /** المعلمون المتاحون لحصة: ليس غائباً، ولا يدرّس، ولا غير متاح، ولا محجوز احتياطاً في نفس الحصة — الأقل احتياطاً أولاً */
    subCandidates(it) {
      const d = this.subDayIndex, absent = new Set(this.subState.absent);
      const taken = new Set(this.subState.items.filter(x => x !== it && x.Period === it.Period && x.Sub_Teacher_ID).map(x => x.Sub_Teacher_ID));
      const counts = this.subMonthCounts, subj = this.subjectName(it.Subject_ID);
      const today = {}; this.subState.items.forEach(x => { if (x !== it && x.Sub_Teacher_ID) today[x.Sub_Teacher_ID] = (today[x.Sub_Teacher_ID] || 0) + 1; });
      return this.teachers.filter(t => !absent.has(t.ID) && !taken.has(t.ID) && !this.savedCells(t.ID, d, it.Period).length && !this.isUnavailable(t, d, it.Period))
        .map(t => ({ t, n: (counts[t.ID] || 0) - (it.Sub_Teacher_ID === t.ID ? 1 : 0), load: this.dayLoad(t.ID, d) + (today[t.ID] || 0), spec: this.hasSpec(t, subj) }))
        .sort((a, b) => a.n - b.n || (b.spec - a.spec) || a.load - b.load || this.byName(a.t, b.t));
    },
    autoSubs(all) {
      if (all) this.subState.items.forEach(it => { it.Sub_Teacher_ID = ''; });
      this.subState.items.forEach(it => {
        if (it.Sub_Teacher_ID) return;
        const c = this.subCandidates(it)[0];
        if (c) it.Sub_Teacher_ID = c.t.ID;
      });
      this.subState.items = this.subState.items.slice(); this.subState.dirty = true;
      const miss = this.subState.items.filter(x => !x.Sub_Teacher_ID).length;
      this.notify(miss ? 'تم التوزيع، وبقيت ' + miss + ' حصة بدون معلم متاح' : 'تم توزيع الاحتياط');
    },
    async saveSubs() {
      const items = this.subState.items.filter(x => x.Sub_Teacher_ID);
      const missing = this.subState.items.length - items.length;
      const ok = await this.run('saveSubstitutes', { Date: this.subState.date, items }, 'تم حفظ الاحتياط (' + items.length + ' حصة)' + (missing ? ' — ' + missing + ' حصة بدون بديل' : ''));
      if (ok) this.subState.dirty = false;
      return ok;
    },
    printSubs() {
      const e = x => this.escape(x), date = this.subState.date;
      const rows = this.subState.items.map((it, i) => `<tr><td>${i + 1}</td><td>${it.Period + 1}</td><td>${e(this.className(it.Class_ID))}</td><td>${e(this.subjectName(it.Subject_ID))}</td><td>${e(this.teacherName(it.Absent_Teacher_ID))}</td><td><b>${e(this.teacherName(it.Sub_Teacher_ID) || '—')}</b></td><td></td></tr>`).join('');
      this.printHtml('جدول الاحتياط', `${this.printHeader('جدول الاحتياط — ' + this.dayName(date) + ' ' + date)}
        <table><tr><th>#</th><th>الحصة</th><th>الفصل</th><th>المادة</th><th>المعلم الغائب</th><th>المعلم البديل</th><th>التوقيع بالعلم</th></tr>${rows || '<tr><td colspan="7">لا توجد حصص احتياط</td></tr>'}</table>
        ${this.signRow(['وكيل المدرسة'])}`);
    },
    /** حصص الاحتياط للمعلم المسجل اليوم */
    get mySubsToday() {
      const tid = this.user.teacherId, t = this.today();
      if (!tid) return [];
      return this.data.Substitutes.filter(r => r.Sub_Teacher_ID === tid && r.Date === t).sort((a, b) => a.Period - b.Period);
    },

    /* ================= 2) الرسائل الجماعية ================= */
    get msgAudiences() {
      return [['absent', 'غائبو اليوم'], ['alert', 'تجاوزوا حد الغياب'], ['unpaid', this.isGovFees ? 'لم يسدد المصروفات' : 'عليهم متأخرات'], ['failed', 'راسبون في امتحان'], ['class', 'كل أولياء أمور فصل']];
    },
    msgTemplate(a) {
      const t = {
        absent: 'السيد ولي أمر الطالب/ {الطالب}\nنحيطكم علماً بغياب الطالب اليوم {التاريخ}.\n{المدرسة}',
        alert: 'السيد ولي أمر الطالب/ {الطالب}\nنحيطكم علماً بأن عدد أيام غياب الطالب هذا الشهر {الأيام} يوم. نرجو المتابعة.\n{المدرسة}',
        unpaid: this.isGovFees ? 'السيد ولي أمر الطالب/ {الطالب} — فصل {الفصل}\nنرجو التكرم بسداد المصروفات الدراسية للعام {العام}.\n{المدرسة}' : 'السيد ولي أمر الطالب/ {الطالب}\nنرجو سداد المتبقي من الرسوم: {المبلغ} جنيه.\n{المدرسة}',
        failed: 'السيد ولي أمر الطالب/ {الطالب}\nحصل الطالب على {الدرجة} في {الامتحان}. نرجو المتابعة والاهتمام.\n{المدرسة}',
        class: 'السيد ولي أمر الطالب/ {الطالب} — فصل {الفصل}\n\n{المدرسة}'
      };
      return t[a] || '';
    },
    openMsg(audience) {
      this.msg = { show: true, audience: audience || 'absent', classId: this.classes[0] ? this.classes[0].ID : '', examId: '', text: this.msgTemplate(audience || 'absent'), sent: {} };
    },
    setMsgAudience(a) { this.msg.audience = a; this.msg.text = this.msgTemplate(a); this.msg.sent = {}; },
    get msgExams() { return this.data.Exams.slice().sort((a, b) => String(b.Date).localeCompare(String(a.Date))); },
    get msgTargets() {
      const m = this.msg, today = this.today();
      let list = [];
      if (m.audience === 'absent') {
        this.data.Attendance.filter(r => r.Kind !== 'معلمين' && r.Date === today).forEach(r => {
          Object.keys(r._rec || {}).forEach(id => { if (r._rec[id] === 'غ') { const s = this.studentById(id); if (s) list.push({ s }); } });
        });
      } else if (m.audience === 'alert') list = this.alertStudents.map(x => ({ s: x.s, days: x.n }));
      else if (m.audience === 'unpaid') {
        list = this.activeStudents.filter(s => this.isGovFees ? this.feeStatus(s) === 'لم يسدد' : this.studentRemaining(s) > 0)
          .map(s => ({ s, amount: this.isGovFees ? '' : this.fmt(this.studentRemaining(s)) }));
      } else if (m.audience === 'failed') {
        const x = this.examById(m.examId);
        if (x) this.classStudents(x.Class_ID).forEach(s => {
          const v = (x._scores || {})[s.ID];
          if (v === 'غ' || (v !== undefined && this.num(v) < this.passMark(x))) list.push({ s, score: v === 'غ' ? 'غياب' : v + ' من ' + x.Max_Score, exam: x.Name + ' (' + this.subjectName(x.Subject_ID) + ')' });
        });
      } else if (m.audience === 'class') list = this.classStudents(m.classId).map(s => ({ s }));
      const fill = x => String(m.text || '')
        .replace(/{الطالب}/g, x.s.Name).replace(/{الفصل}/g, this.className(x.s.Class_ID)).replace(/{المدرسة}/g, this.schoolName)
        .replace(/{التاريخ}/g, today).replace(/{العام}/g, this.academicYear).replace(/{الأيام}/g, x.days || '')
        .replace(/{المبلغ}/g, x.amount || '').replace(/{الدرجة}/g, x.score || '').replace(/{الامتحان}/g, x.exam || '');
      return list.sort((a, b) => this.className(a.s.Class_ID).localeCompare(this.className(b.s.Class_ID), 'ar') || this.byName(a.s, b.s))
        .map(x => ({ s: x.s, phone: x.s.Guardian_Phone, text: fill(x), key: m.audience + '|' + x.s.ID }));
    },
    sendMsg(x) {
      if (!x.phone) return;
      this.msg.sent = Object.assign({}, this.msg.sent, { [x.key]: 1 });
      window.open(this.waLink(x.phone, x.text), '_blank');
    },
    sendNextMsg() {
      const x = this.msgTargets.find(t => t.phone && !this.msg.sent[t.key]);
      if (!x) return this.notify('تم فتح كل الرسائل');
      this.sendMsg(x);
    },
    copyMsgPhones() {
      const phones = this.msgTargets.filter(x => x.phone).map(x => x.phone).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(phones).then(() => this.notify('تم نسخ ' + phones.split('\n').filter(Boolean).length + ' رقم'), () => this.notify('تعذر النسخ', 'error'));
    },

    /* ================= 3) إنذارات الغياب ================= */
    get warnLevels() {
      const v = String(this.setting('Warn_Levels', '5,10,15')).split(/[,،\s]+/).map(Number).filter(n => n > 0);
      return v.length ? v.slice(0, 3) : [5, 10, 15];
    },
    get warnYear() { return this.academicYear || this.today().slice(0, 4); },
    issuedLevels(sid) {
      return this.data.Warnings.filter(w => w.Student_ID === sid && String(w.Year) === String(this.warnYear)).map(w => +w.Level);
    },
    /** الطلاب المستحقون لإنذار لم يُصدر بعد (أقل مستوى لم يصدر من المستويات التي وصلوا لها) */
    get warnDue() {
      const lv = this.warnLevels;
      return this.activeStudents.filter(s => !this.warnClass || s.Class_ID === this.warnClass).map(s => {
        const n = this.absCount(s.ID), issued = this.issuedLevels(s.ID);
        let level = 0;
        lv.forEach((x, i) => { if (n >= x && !level && issued.indexOf(i + 1) < 0) level = i + 1; });
        return { s, n, level };
      }).filter(x => x.level).sort((a, b) => b.n - a.n);
    },
    get warnIssued() {
      return this.data.Warnings.filter(w => String(w.Year) === String(this.warnYear)).map(w => ({ w, s: this.studentById(w.Student_ID) }))
        .filter(x => x.s && (!this.warnClass || x.s.Class_ID === this.warnClass)).sort((a, b) => String(b.w.Date).localeCompare(String(a.w.Date)) || b.w.Level - a.w.Level);
    },
    async issueWarn(list) {
      if (!list.length) return this.notify('لا يوجد طلاب مستحقون', 'error');
      const res = await this.run('issueWarnings', { Date: this.today(), items: list.map(x => ({ Student_ID: x.s.ID, Level: x.level, Absent_Days: x.n })) }, 'تم إصدار ' + list.length + ' إنذار');
      if (res) this.printWarnLetters(list.map(x => ({ s: x.s, level: x.level, days: x.n, date: this.today() })));
    },
    printWarnLetters(list) {
      const e = x => this.escape(x), last = this.warnLevels.length;
      const pages = list.map(x => {
        const final = x.level >= last;
        return `<div class="page">${this.printHeader('إنذار غياب ' + WARN_NAMES[x.level] + (final && x.level < 3 ? ' (الأخير)' : ''))}
          <p class="muted">التاريخ: ${e(x.date)}</p>
          <p style="font-size:15px;line-height:2.1;margin-top:18px">السيد / ولي أمر الطالب: <b>${e(x.s.Name)}</b> &nbsp; المقيد بفصل: <b>${e(this.className(x.s.Class_ID))}</b></p>
          <p style="font-size:15px;line-height:2.1">تحية طيبة وبعد،<br>نحيط سيادتكم علماً بأن نجلكم قد تغيب عن المدرسة <b>${x.days}</b> يوماً بدون عذر مقبول حتى تاريخه،
          وهذا هو <b>الإنذار ${e(WARN_NAMES[x.level])}</b>.
          ${final ? 'وفي حالة استمرار الغياب ستضطر المدرسة لاتخاذ الإجراءات المقررة طبقاً للوائح والقرارات الوزارية المنظمة لذلك.' : 'نرجو التكرم بالحضور إلى المدرسة لمتابعة انتظام الطالب، حرصاً على مستقبله الدراسي.'}</p>
          <p style="font-size:15px">وتفضلوا بقبول فائق الاحترام،</p>
          ${this.signRow(['شؤون الطلاب', 'الأخصائي الاجتماعي'])}
          <div style="margin-top:40px;border-top:2px dashed #888;padding-top:14px;font-size:13px">
            <b>إقرار استلام</b> — استلمت أنا ولي أمر الطالب/ ${e(x.s.Name)} (${e(this.className(x.s.Class_ID))}) إنذار الغياب ${e(WARN_NAMES[x.level])} بتاريخ ......../......../........
            <div class="sign"><span>الاسم: ......................</span><span>التوقيع: ..............</span><span>الهاتف: ..............</span></div>
          </div></div>`;
      }).join('');
      this.printHtml('إنذارات الغياب', pages);
    },
    warnWa(x) {
      return this.waLink(x.s.Guardian_Phone, 'السيد ولي أمر الطالب/ ' + x.s.Name + '\nنحيطكم علماً بصدور إنذار الغياب ' + WARN_NAMES[x.level || x.w.Level] + ' لنجلكم لغيابه ' + (x.n || x.w.Absent_Days) + ' يوماً. نرجو الحضور للمدرسة.\n' + this.schoolName);
    },

    /* ================= 4) أعمال السنة والأوزان ================= */
    get gradeWeights() {
      const w = parseJson(this.setting('Grade_Weights', ''), {});
      return w && typeof w === 'object' && Object.keys(w).length ? w : null;
    },
    examCategory(x) { return x.Category || 'امتحان'; },
    /** كشف أعمال السنة لفصل ومادة: لكل طالب مجموع كل نوع تقييم ثم النسبة الموزونة */
    get courseworkSheet() {
      const f = this.cwForm;
      if (!f.classId || !f.subjectId) return null;
      const exams = this.data.Exams.filter(x => x.Class_ID === f.classId && x.Subject_ID === f.subjectId && (!f.term || x.Term === f.term));
      const cats = EXAM_CATEGORIES.filter(c => exams.some(x => this.examCategory(x) === c));
      const w = this.gradeWeights;
      const rows = this.classStudents(f.classId).map(s => {
        const per = {};
        cats.forEach(c => {
          let sc = 0, mx = 0, has = false;
          exams.filter(x => this.examCategory(x) === c).forEach(x => { const v = (x._scores || {})[s.ID]; if (v === undefined) return; has = true; mx += this.num(x.Max_Score); if (v !== 'غ') sc += this.num(v); });
          per[c] = has ? { sc, mx } : null;
        });
        const pct = this.weightedPct(per, w);
        return { s, per, pct };
      });
      return { cats, rows, exams: exams.length, weighted: !!w };
    },
    weightedPct(per, w) {
      let num = 0, den = 0;
      Object.keys(per).forEach(c => {
        const x = per[c]; if (!x || !x.mx) return;
        const wt = w ? this.num(w[c]) : x.mx;
        if (!wt) return;
        num += wt * x.sc / x.mx; den += wt;
      });
      return den ? Math.round(num / den * 1000) / 10 : null;
    },
    printCoursework() {
      const cw = this.courseworkSheet, e = x => this.escape(x), f = this.cwForm;
      if (!cw) return;
      const w = this.gradeWeights;
      const head = cw.cats.map(c => `<th>${e(c)}${w && w[c] ? '<br><small>' + w[c] + '%</small>' : ''}</th>`).join('');
      const rows = cw.rows.map((r, i) => `<tr><td>${i + 1}</td><td class="left">${e(r.s.Name)}</td>${cw.cats.map(c => `<td>${r.per[c] ? this.fmt(r.per[c].sc) + ' / ' + r.per[c].mx : '—'}</td>`).join('')}<td><b>${r.pct === null ? '—' : r.pct + '%'}</b></td><td>${r.pct === null ? '' : this.gradeLabel(r.pct)}</td></tr>`).join('');
      this.printHtml('كشف أعمال السنة', `${this.printHeader('كشف أعمال السنة — ' + this.subjectName(f.subjectId) + ' — فصل ' + this.className(f.classId) + (f.term ? ' — ' + f.term : ''))}
        <table><tr><th>#</th><th>الطالب</th>${head}<th>النسبة</th><th>التقدير</th></tr>${rows}</table>
        <p class="muted">${w ? 'النسبة موزونة حسب أوزان التقييم في الإعدادات' : 'النسبة = مجموع الدرجات ÷ مجموع النهايات (لم تُحدد أوزان في الإعدادات)'}</p>
        ${this.signRow(['معلم المادة', 'الموجه'])}`, cw.cats.length > 4);
    },

    /* ================= 6) تحليل ومقارنة النتائج ================= */
    /** نتيجة كل طالب في كل مادة لفترة: [{s, classId, subjectId, pct, passed}] */
    subjectResults(term) {
      const out = [];
      this.activeStudents.forEach(s => {
        this.reportCard(s, term).rows.forEach(r => { if (r.max) out.push({ s, classId: s.Class_ID, subjectId: r.subjectId, pct: r.score / r.max * 100, passed: r.score >= r.pass }); });
      });
      return out;
    },
    groupStats(list, keyFn) {
      const g = {};
      list.forEach(x => { const k = keyFn(x); if (k === null || k === undefined) return; const a = g[k] = g[k] || { n: 0, sum: 0, pass: 0 }; a.n++; a.sum += x.pct; if (x.passed) a.pass++; });
      return Object.keys(g).map(k => ({ key: k, n: g[k].n, avg: Math.round(g[k].sum / g[k].n * 10) / 10, rate: Math.round(g[k].pass / g[k].n * 100) }));
    },
    get analytics() {
      const term = this.anaTerm, res = this.subjectResults(term);
      if (!res.length) return null;
      const teacherOf = {};
      this.data.Assignments.forEach(a => { if (!this.isVacant(a)) teacherOf[a.Class_ID + '|' + a.Subject_ID] = a.Teacher_ID; });
      // الفصل: نسبة الطالب الكلية، والناجح من نجح في كل المواد
      const perStudent = {};
      res.forEach(x => { const p = perStudent[x.s.ID] = perStudent[x.s.ID] || { s: x.s, sum: 0, n: 0, fail: 0 }; p.sum += x.pct; p.n++; if (!x.passed) p.fail++; });
      const studs = Object.values(perStudent).map(p => ({ s: p.s, classId: p.s.Class_ID, pct: p.sum / p.n, passed: !p.fail }));
      const byClass = this.groupStats(studs, x => x.classId).map(r => {
        const top = studs.filter(x => x.classId === r.key).sort((a, b) => b.pct - a.pct)[0];
        return Object.assign(r, { name: this.className(r.key), top: top ? top.s.Name : '' });
      }).sort((a, b) => b.avg - a.avg);
      const bySubject = this.groupStats(res, x => x.subjectId).map(r => Object.assign(r, { name: this.subjectName(r.key) })).sort((a, b) => b.avg - a.avg);
      const byTeacher = this.groupStats(res, x => teacherOf[x.classId + '|' + x.subjectId] || null).map(r => Object.assign(r, { name: this.teacherName(r.key) })).sort((a, b) => b.avg - a.avg);
      const weak = studs.filter(x => !x.passed).sort((a, b) => a.pct - b.pct);
      let compare = null;
      if (this.terms.length >= 2 && !term) {
        const [t1, t2] = this.terms;
        const a = this.groupStats(this.subjectResults(t1), x => x.classId), b = this.groupStats(this.subjectResults(t2), x => x.classId);
        const bm = {}; b.forEach(r => { bm[r.key] = r; });
        compare = { t1, t2, rows: a.filter(r => bm[r.key]).map(r => ({ name: this.className(r.key), a: r.avg, b: bm[r.key].avg, diff: Math.round((bm[r.key].avg - r.avg) * 10) / 10 })) };
      }
      return { byClass, bySubject, byTeacher, weak, compare, students: studs.length, rate: Math.round(studs.filter(x => x.passed).length / studs.length * 100) };
    },
    printAnalytics() {
      const a = this.analytics, e = x => this.escape(x);
      if (!a) return this.notify('لا توجد درجات', 'error');
      const tbl = (title, list, extra) => `<h3 style="margin-top:14px">${title}</h3><table><tr><th>#</th><th>الاسم</th><th>عدد النتائج</th><th>المتوسط</th><th>نسبة النجاح</th>${extra ? '<th>' + extra[0] + '</th>' : ''}</tr>${list.map((r, i) => `<tr><td>${i + 1}</td><td class="left">${e(r.name)}</td><td>${r.n}</td><td>${r.avg}%</td><td>${r.rate}%</td>${extra ? '<td>' + e(r[extra[1]]) + '</td>' : ''}</tr>`).join('')}</table>`;
      let cmp = '';
      if (a.compare && a.compare.rows.length) cmp = `<h3 style="margin-top:14px">مقارنة ${e(a.compare.t1)} و${e(a.compare.t2)}</h3><table><tr><th>الفصل</th><th>${e(a.compare.t1)}</th><th>${e(a.compare.t2)}</th><th>التغير</th></tr>${a.compare.rows.map(r => `<tr><td>${e(r.name)}</td><td>${r.a}%</td><td>${r.b}%</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</table>`;
      this.printHtml('تحليل النتائج', `${this.printHeader('تحليل النتائج' + (this.anaTerm ? ' — ' + this.anaTerm : ''))}
        <p class="muted">عدد الطلاب: ${a.students} — نسبة النجاح العامة: ${a.rate}%</p>
        ${tbl('الفصول', a.byClass, ['الأول على الفصل', 'top'])}${tbl('المواد', a.bySubject)}${tbl('المعلمون', a.byTeacher)}${cmp}`);
    },

    /* ================= 5) الصفوف (اللجان وأرقام الجلوس انتقلت إلى control.js) ================= */
    get gradeNames() { return this.grades; },
    /** اقتراحات الصف: الموجودة + الصفوف القياسية */
    get gradeOptions() { return Array.from(new Set(this.grades.concat(ORDINALS.map(o => 'الصف ' + o)))); },

    /* ================= 7) بطاقة الطالب (QR) والمسح ================= */
    studentLink(s) { return location.origin + location.pathname + '#s=' + encodeURIComponent(s.Code); },
    async printIdCards(students) {
      if (!students.length) return this.notify('لا يوجد طلاب', 'error');
      let qr;
      try { qr = await loadScriptOnce(QR_URL, 'qrcode'); } catch (err) { return this.notify(err.message, 'error'); }
      const e = x => this.escape(x), year = this.academicYear;
      const svg = s => { const q = qr(0, 'M'); q.addData(this.studentLink(s)); q.make(); return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true }); };
      const css = `<style>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.cards{display:grid;grid-template-columns:repeat(2,85.6mm);gap:5mm;justify-content:center}
        .idc{width:85.6mm;height:54mm;border-radius:3mm;border:1px solid #c7d2fe;overflow:hidden;box-sizing:border-box;page-break-inside:avoid;font-family:Tahoma,Arial;display:flex;flex-direction:column}
        .idh{background:#1e3a8a;color:#fff;padding:2mm 3mm;font-size:10px;font-weight:bold;display:flex;justify-content:space-between}.idb{display:flex;gap:3mm;padding:3mm;flex:1;align-items:center}
        .idq{width:24mm;height:24mm;flex-shrink:0}.idq svg{width:100%;height:100%}.idi{flex:1;font-size:10px;line-height:1.7}.idi b{font-size:13px;display:block;color:#111}.idf{background:#b8860b;height:2mm}</style>`;
      const cards = students.map(s => `<div class="idc"><div class="idh"><span>${e(this.schoolName)}</span><span>بطاقة طالب ${e(year)}</span></div>
        <div class="idb"><div class="idi"><b>${e(s.Name)}</b>الكود: ${e(s.Code)}<br>الفصل: ${e(this.className(s.Class_ID))}${s.Guardian_Phone ? '<br>ولي الأمر: <span dir="ltr">' + e(s.Guardian_Phone) + '</span>' : ''}</div><div class="idq">${svg(s)}</div></div><div class="idf"></div></div>`).join('');
      this.printHtml('بطاقات الطلاب', css + `<div class="cards">${cards}</div>`);
    },
    /** نتيجة المسح: رابط الطالب أو كوده ← حاضر في كشف الحضور المفتوح */
    scanHit(text) {
      const m = /#s=([^&]+)/.exec(String(text)), code = m ? decodeURIComponent(m[1]) : String(text).trim();
      const s = this.data.Students.find(x => String(x.Code) === code);
      if (!s) { this.scan.status = 'بطاقة غير معروفة'; return false; }
      if (this.attForm.kind !== 'طلاب' || String(s.Class_ID) !== String(this.attForm.classId)) { this.scan.status = s.Name + ' ليس من فصل ' + this.className(this.attForm.classId); return false; }
      if (this.scan.last === s.ID) return true;
      this.scan.last = s.ID;
      this.setMark(s.ID, '');
      this.scan.count++;
      this.scan.status = '✓ ' + s.Name;
      if (navigator.vibrate) navigator.vibrate(80);
      return true;
    },
    async openScan() {
      if (this.attForm.kind !== 'طلاب' || !this.attForm.classId) return this.notify('اختر فصلاً أولاً', 'error');
      this.scan = { show: true, status: 'وجّه الكاميرا إلى بطاقة الطالب', last: '', count: 0, error: '' };
      this.confirmAction('بدء التسجيل بالمسح: هل نبدأ بتسجيل كل طلاب الفصل "غائب" ثم يصبح كل من تُمسح بطاقته "حاضر"؟', () => this.markAll('غ'));
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        this._scanStream = stream;
        const v = document.getElementById('scanVideo');
        v.srcObject = stream; await v.play();
        let detect;
        if ('BarcodeDetector' in window) { const bd = new window.BarcodeDetector({ formats: ['qr_code'] }); detect = async () => { const r = await bd.detect(v); return r[0] && r[0].rawValue; }; }
        else {
          const jsQR = await loadScriptOnce(JSQR_URL, 'jsQR');
          const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
          detect = async () => { c.width = v.videoWidth; c.height = v.videoHeight; if (!c.width) return null; ctx.drawImage(v, 0, 0); const r = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height); return r && r.data; };
        }
        const loop = async () => {
          if (!this.scan.show) return;
          try { const t = await detect(); if (t) this.scanHit(t); } catch (err) { /* إطار غير جاهز */ }
          setTimeout(loop, 250);
        };
        loop();
      } catch (err) { this.scan.error = 'تعذر فتح الكاميرا: اسمح للتطبيق باستخدام الكاميرا (يتطلب https).'; }
    },
    closeScan() {
      this.scan.show = false;
      if (this._scanStream) { this._scanStream.getTracks().forEach(t => t.stop()); this._scanStream = null; }
    },

    /* ================= 8) إفادة القيد والنقل ================= */
    openEnroll() { this.enroll = { show: true, to: '' }; },
    printEnroll() {
      const s = this.profileStudent, e = x => this.escape(x);
      if (!s) return;
      const cls = this.classById ? this.classById(s.Class_ID) : this.data.Classes.find(c => c.ID === s.Class_ID);
      const to = String(this.enroll.to || '').trim();
      this.enroll.show = false;
      this.printHtml('إفادة قيد', `${this.printHeader('إفادة قيد')}
        <p class="muted">التاريخ: ${e(this.today())}</p>
        <p style="font-size:16px;line-height:2.3;margin-top:24px;text-align:justify">تفيد إدارة ${e(this.schoolName)} بأن الطالب/ة: <b>${e(s.Name)}</b>
        ${s.Birth_Date ? '— المولود/ة بتاريخ <b>' + e(s.Birth_Date) + '</b> ' : ''}مقيد/ة بالمدرسة بالصف <b>${e((cls && cls.Grade) || '')}</b> فصل <b>${e(this.className(s.Class_ID))}</b>
        ${this.academicYear ? 'للعام الدراسي <b>' + e(this.academicYear) + '</b>' : ''}، برقم كود (${e(s.Code)})، وحالته: <b>${e(s.Status || 'نشط')}</b>.</p>
        <p style="font-size:16px;line-height:2.3">وقد أُعطيت له هذه الإفادة بناءً على طلبه${to ? ' لتقديمها إلى: <b>' + e(to) + '</b>' : ''}، دون أدنى مسؤولية على المدرسة.</p>
        ${this.signRow(['شؤون الطلاب'])}<p class="muted" style="margin-top:30px">خاتم المدرسة</p>`);
    },
    openTransfer() { this.trf = { show: true, To: '', Reason: '', Date: this.today() }; },
    async saveTransfer() {
      const s = this.profileStudent, f = this.trf;
      const res = await this.run('transferStudent', { id: s.ID, To: f.To, Reason: f.Reason, Date: f.Date }, 'تم نقل الطالب');
      if (res) { this.trf.show = false; this.confirmBox = { show: true, ok: true, message: 'طباعة ملف الطالب (بيان النقل)؟', fn: () => this.printTransferFile(this.studentById(s.ID)) }; }
    },
    undoTransfer() {
      const s = this.profileStudent;
      this.confirmAction('إلغاء نقل ' + s.Name + ' وإعادته طالباً نشطاً؟', () => this.run('transferStudent', { id: s.ID, undo: true }, 'تمت إعادة الطالب'));
    },
    printTransferFile(s) {
      if (!s) return;
      const e = x => this.escape(x), att = this.studentAtt(s.ID);
      const info = [['الاسم', s.Name], ['الكود', s.Code], ['الفصل', this.className(s.Class_ID)], ['النوع', s.Gender], ['تاريخ الميلاد', s.Birth_Date], ['ولي الأمر', s.Guardian_Name], ['هاتف ولي الأمر', s.Guardian_Phone], ['العنوان', s.Address],
        ['منقول إلى', s.Transfer_To], ['تاريخ النقل', s.Transfer_Date], ['سبب النقل', s.Transfer_Reason], ['المصروفات', this.isGovFees ? this.feeStatus(s) + (this.feeNote(s) ? ' (' + this.feeNote(s) + ')' : '') : 'المتبقي ' + this.fmt(this.studentRemaining(s))]];
      const terms = (this.terms.length ? this.terms : ['']).map(t => {
        const rc = this.reportCard(s, t);
        if (!rc.rows.length) return '';
        return `<h3 style="margin-top:12px">الدرجات${t ? ' — ' + e(t) : ''}</h3><table><tr><th>المادة</th><th>الدرجة</th><th>النهائية</th><th>النسبة</th></tr>${rc.rows.map(r => `<tr><td class="left">${e(this.subjectName(r.subjectId))}</td><td>${this.fmt(r.score)}</td><td>${r.max}</td><td>${r.max ? Math.round(r.score / r.max * 100) : 0}%</td></tr>`).join('')}<tr><th>المجموع</th><th>${this.fmt(rc.score)}</th><th>${rc.max}</th><th>${rc.percent}%</th></tr></table>`;
      }).join('');
      this.printHtml('ملف الطالب', `${this.printHeader('بيان حالة طالب (ملف نقل)')}
        <table>${info.filter(x => x[1]).map(x => `<tr><th style="width:30%">${x[0]}</th><td class="left">${e(x[1])}</td></tr>`).join('')}</table>
        <h3 style="margin-top:12px">الحضور</h3><table><tr><th>أيام مسجلة</th><th>غياب</th><th>بعذر</th><th>تأخير</th><th>نسبة الحضور</th></tr><tr><td>${att.days}</td><td>${att.absent}</td><td>${att.excused}</td><td>${att.late}</td><td>${att.rate}%</td></tr></table>
        ${terms}${this.signRow(['شؤون الطلاب'])}`);
    },

    /* ================= 9) ترحيل آخر العام ================= */
    /** آخر صف في المرحلة (من الإعدادات) — 0 لو المرحلة غير محددة */
    get stageLastGrade() {
      const st = String(this.setting('Stage', '')).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
      return /ابتدا/.test(st) ? 6 : /اعدا/.test(st) ? 3 : /ثانو/.test(st) ? 3 : /رياض|حضان/.test(st) ? 2 : 0;
    },
    nextGradeName(g) { const r = gradeRank(g); return r && ORDINALS[r] ? 'الصف ' + ORDINALS[r] : ''; },
    openPromotion() {
      // الافتراضي: الناجحون ينتقلون للصف التالي بدون فصل (ثم توزيع تلقائي جديد)، وآخر صف في المرحلة يتخرج.
      // لو المرحلة غير محددة: آخر صف موجود يبقى كما هو (لا نخرّج أحداً بالتخمين)
      const map = {}, last = this.stageLastGrade;
      const top = Math.max(0, ...this.classes.map(c => gradeRank(c.Grade)));
      this.classes.forEach(c => {
        const r = gradeRank(c.Grade);
        if (!r) map[c.ID] = '';
        else if (last) map[c.ID] = r >= last ? 'grad' : 'next';
        else map[c.ID] = r < top ? 'next' : '';
      });
      this.prom = { term: this.terms[this.terms.length - 1] || '', keepFailed: true, map, newYear: '', done: '' };
      this.admView = 'yearEnd';
    },
    failedStudent(s, term) { return this.reportCard(s, term).rows.some(r => r.score < r.pass); },
    get promPlan() {
      const p = this.prom;
      return this.classes.map(c => {
        const target = p.map[c.ID] || '';
        const list = this.classStudents(c.ID);
        const failed = p.keepFailed ? list.filter(s => this.failedStudent(s, p.term)) : [];
        const fset = new Set(failed.map(s => s.ID));
        const moving = target ? list.filter(s => !fset.has(s.ID)) : [];
        return { c, target, total: list.length, moving, failed };
      });
    },
    runPromotion() {
      const plan = this.promPlan;
      const items = [], graduate = [];
      plan.forEach(r => r.moving.forEach(s => {
        if (r.target === 'grad') graduate.push(s.ID);
        else if (r.target === 'next') items.push({ ID: s.ID, Grade: this.nextGradeName(r.c.Grade) });
        else items.push({ ID: s.ID, Class_ID: r.target });
      }));
      if (!items.length && !graduate.length) return this.notify('لا يوجد طلاب للترحيل. اختر الفصل التالي لكل فصل.', 'error');
      const stay = plan.reduce((n, r) => n + (r.target ? r.failed.length : 0), 0);
      this.confirmAction('ترحيل ' + items.length + ' طالب للصف التالي وتخرج ' + graduate.length + (stay ? '، ويبقى ' + stay + ' راسب في فصولهم' : '') + '. لا يمكن التراجع تلقائياً. متابعة؟', async () => {
        const res = await this.run('promoteStudents', { items, graduate }, 'تم الترحيل');
        // منع الترحيل مرتين بالخطأ: كل الفصول ترجع "يبقى كما هو"
        if (res) { this.prom.map = {}; this.prom.done = 'تم ترحيل ' + items.length + ' طالب وتخرج ' + graduate.length + ' بتاريخ ' + this.today() + '. لا تنفّذ الترحيل مرة أخرى لنفس العام.'; }
        if (res && String(this.prom.newYear || '').trim()) await this.run('saveSettings', { values: { Academic_Year: this.prom.newYear.trim() } }, 'تم تغيير العام الدراسي');
      });
    },

    /* ================= 10) النسخة الاحتياطية ================= */
    get backupDue() { return this.isAdmin && this.data.Students.length > 0 && this.clock - this.backupAt > 7 * 86400000; },
    async doBackup() {
      await this.downloadTemplate(true);
      this.backupAt = Date.now();
      this.storageSet(BACKUP_KEY, String(this.backupAt));
    },
    get backupText() {
      if (!this.backupAt) return 'لم تُنزّل نسخة احتياطية من هذا الجهاز بعد';
      return 'آخر نسخة: ' + this.dateKey(new Date(this.backupAt));
    },

    /* ================= الرقم القومي ================= */
    /** عند كتابة الرقم القومي في نموذج الطالب: النوع وتاريخ الميلاد تلقائياً */
    applyNid(form) {
      const i = nidInfo(form.National_ID);
      if (!i) return;
      form.Gender = i.gender;
      form.Birth_Date = i.birth;
    },
    nidState(v) { return !String(v || '').trim() ? '' : (nidInfo(v) ? 'ok' : 'bad'); },
    studentGenderOf(s) { if (s.Gender === 'ذكر' || s.Gender === 'أنثى') return s.Gender; const i = nidInfo(s.National_ID); return i ? i.gender : ''; },

    /* ================= توزيع الطلاب على الفصول ================= */
    get unassignedCount() { return this.data.Students.filter(s => !INACTIVE[s.Status] && !this.classById(s.Class_ID)).length; },
    gradeStudents(grade) { return this.data.Students.filter(s => !INACTIVE[s.Status] && this.studentGrade(s) === grade); },
    get distStats() {
      const list = this.dist.grade ? this.gradeStudents(this.dist.grade) : [];
      const g = list.map(s => this.studentGenderOf(s));
      return {
        total: list.length, boys: g.filter(x => x === 'ذكر').length, girls: g.filter(x => x === 'أنثى').length, unknown: g.filter(x => !x).length,
        unassigned: list.filter(s => !this.classById(s.Class_ID)).length, classes: this.classes.filter(c => c.Grade === this.dist.grade).length
      };
    },
    get distTotalClasses() { return ['boys', 'girls', 'mixed'].reduce((n, k) => n + (Math.max(0, Math.floor(this.num(this.dist[k]))) || 0), 0); },
    openDist(grade) {
      const g = grade || this.dist.grade || this.grades[0] || '';
      this.dist = { grade: g, boys: 0, girls: 0, mixed: 0, plan: null, error: '', done: false };
      this.distSuggest();
      this.admView = 'classes';
    },
    /** اقتراح: عدد فصول الصف الحالي أو فصل لكل 40 طالب، مشترك */
    distSuggest() {
      const st = this.distStats;
      const cur = this.classes.filter(c => c.Grade === this.dist.grade);
      const by = m => cur.filter(c => c.Gender_Mode === m).length;
      if (cur.length && (by('بنين') || by('بنات'))) { this.dist.boys = by('بنين'); this.dist.girls = by('بنات'); this.dist.mixed = cur.length - by('بنين') - by('بنات'); }
      else { this.dist.boys = 0; this.dist.girls = 0; this.dist.mixed = cur.length || Math.max(1, Math.ceil(st.total / 40)); }
      this.dist.plan = null; this.dist.error = ''; this.dist.done = false;
    },
    distPayload() { return { grade: this.dist.grade, boys: this.num(this.dist.boys), girls: this.num(this.dist.girls), mixed: this.num(this.dist.mixed) }; },
    /** معاينة بنفس منطق الحفظ على نسخة من البيانات (لا يُحفظ شيء) */
    async previewDist() {
      this.dist.plan = null; this.dist.error = ''; this.dist.done = false;
      try {
        if (!window.SchoolEngine) await loadScript('engine.js');
        this.dist.plan = window.SchoolEngine.run('distributeStudents', this.distPayload(), this.user, this.serverData()).result;
      } catch (e) { this.dist.error = e.message; }
    },
    runDist() {
      const st = this.distStats, n = this.distTotalClasses;
      this.confirmAction('سيتم توزيع كل طلاب ' + this.dist.grade + ' (' + st.total + ' طالب) على ' + n + ' فصل، وتُرقّم الفصول من جديد. متابعة؟', async () => {
        const res = await this.run('distributeStudents', this.distPayload(), 'تم توزيع الطلاب على الفصول');
        if (res) { this.dist.plan = res; this.dist.done = true; }
      });
    },

    /* ================= الكشف الرسمي بأسماء الطلاب حسب الفصل ================= */
    get rosterYear() {
      const y = String(this.setting('Academic_Year', '')).trim();
      if (y) return y.replace(/\s*[\/\\]\s*/, '-');
      const d = new Date(), Y = d.getFullYear();
      return d.getMonth() >= 7 ? Y + '-' + (Y + 1) : (Y - 1) + '-' + Y;
    },
    /** ترتيب الكشف: البنين أبجدياً ثم البنات أبجدياً */
    rosterList(classId) {
      const list = this.classStudents(classId);
      const rank = s => { const g = this.studentGenderOf(s); return g === 'ذكر' ? 0 : g === 'أنثى' ? 1 : 2; };
      return list.slice().sort((a, b) => rank(a) - rank(b) || String(a.Name).localeCompare(String(b.Name), 'ar'));
    },
    printRoster(classIds) {
      const ids = (classIds || []).filter(id => this.classById(id));
      if (!ids.length) return this.notify('اختر فصلاً', 'error');
      if (!ids.some(id => this.classStudents(id).length)) {
        const free = this.activeStudents.filter(s => !this.classById(s.Class_ID)).length;
        return this.notify('لا يوجد طلاب مسجلون في ' + (ids.length === 1 ? 'هذا الفصل' : 'هذه الفصول') + (free ? ' — يوجد ' + free + ' طالب بدون فصل: وزّعهم من «توزيع الطلاب على الفصول» أو عدّل فصل كل طالب' : ''), 'error');
      }
      const e = x => this.escape(x == null ? '' : x);
      const gov = this.setting('Governorate', ''), edu = this.setting('Edu_Admin', ''), aff = this.setting('Affiliation', '') || 'رسمى', stage = this.setting('Stage', '');
      const now = new Date(), date = (now.getMonth() + 1) + '/' + now.getDate() + '/' + now.getFullYear();
      const PER = 60, HALF = 30;
      const pages = [];
      ids.forEach(id => {
        const c = this.classById(id), list = this.rosterList(id);
        const nPages = Math.max(1, Math.ceil(list.length / PER));
        const clsName = String(c.Name).replace(/\s*\/\s*/g, ' / ');
        for (let p = 0; p < nPages; p++) {
          const chunk = list.slice(p * PER, (p + 1) * PER);
          const table = (from, part) => part.length ? `<table class="rt"><tr><th class="n">م</th><th class="c">كود الطالب</th><th>اسم الطالب</th></tr>${part.map((s, i) => `<tr><td class="n">${from + i + 1}</td><td class="c">${e(s.Code)}</td><td class="nm">${e(s.Name)}</td></tr>`).join('')}</table>` : '<div class="rt"></div>';
          pages.push(`<div class="rp">
            <div class="rh">
              <div class="org">${gov ? `<b>مديرية التربية والتعليم ب${e(gov)}</b>` : ''}${edu ? `<span>إدارة ${e(edu)} التعليمية</span>` : ''}<span>${e(this.schoolName)}</span></div>
              <div class="ttl">كشف بأسماء الطلاب حسب الفصل (${e(this.rosterYear)})</div>
            </div>
            <div class="rc"><span class="cl">فصل: <b dir="ltr">${e(clsName)}</b></span><span class="cnt">عدد الطلبة (${list.length}) طالب</span></div>
            <div class="info"><table>
              <tr><td class="k">المديرية:</td><td>${e(gov)}</td><td class="k">الإدارة:</td><td>${e(edu)}</td></tr>
              <tr><td class="k">التبعية:</td><td>${e(aff)}</td><td class="k">المرحلة:</td><td>${e(stage)}</td></tr>
              <tr><td class="k">المدرسة:</td><td>${e(this.schoolName)}</td><td></td><td class="g">${e(c.Grade)}</td></tr>
            </table></div>
            <div class="cols">${table(p * PER, chunk.slice(0, HALF))}${table(p * PER + HALF, chunk.slice(HALF))}</div>
            <div class="rf">
              <div class="l1"><span>تمت مراجعة بيانات الطلبة بمعرفة شئون الطلبة والبيانات مطابقة لما ورد بملفات الطلبة</span><span>صفحة: ${p + 1} من ${nPages}</span><span>${date}</span></div>
              <div class="sg"><div>شئون الطلبة<i></i></div><div>مسئول المعلومات<i></i></div><div class="pr">مدير المدرسة<i></i></div></div>
            </div>
          </div>`);
        }
      });
      const css = `<style>@page{size:A4;margin:8mm 9mm}
        .rp{height:261mm;display:flex;break-inside:avoid;flex-direction:column;page-break-after:always;font-family:Arial,Tahoma,sans-serif;color:#000;box-sizing:border-box}.rp:last-child{page-break-after:auto}
        .rh{display:flex;justify-content:space-between;align-items:center;gap:6mm}
        .org{display:flex;flex-direction:column;font-size:12px;line-height:1.5;text-align:right}.org b{font-size:13px}
        .ttl{background:#d9d9d9;border-radius:10px;padding:3mm 6mm;font-size:19px;font-weight:900;white-space:nowrap}
        .rc{display:flex;justify-content:space-around;align-items:baseline;margin:2mm 0 1mm;font-weight:bold}.rc .cl{font-size:20px}.rc .cl b{font-size:26px;font-weight:900}.rc .cnt{font-size:14px}
        .info{border:3px double #000;padding:1mm 2mm;margin:0 18mm 3mm}.info table{width:100%;border-collapse:collapse;margin:0;font-size:14px}
        .info td{border:0;border-bottom:1px solid #000;padding:1.4mm 2mm;text-align:right}.info tr:last-child td{border-bottom:0}.info td.k{font-weight:900;width:16%;font-size:15px}.info td.g{text-align:center;font-weight:bold}
        .cols{display:flex;gap:5mm;align-items:flex-start}.cols>*{flex:1}
        .rt{border-collapse:collapse;margin:0;font-size:12.5px;width:100%}.rt th,.rt td{border:1px solid #000;padding:0 1.5mm;height:5.45mm;text-align:center}
        .rt th{background:#fff;font-weight:900}.rt .n{width:8mm}.rt .c{width:24mm;font-weight:bold;letter-spacing:.3px}.rt td.nm{text-align:right;font-weight:bold;white-space:nowrap;overflow:hidden}
        .rf{margin-top:auto;font-size:12px;font-weight:bold}.rf .l1{display:flex;justify-content:space-between;gap:4mm;align-items:baseline}.rf .l1 span:first-child{font-size:13px}
        .sg{display:flex;justify-content:space-between;margin-top:2mm;padding:0 4mm}.sg div{display:flex;flex-direction:column;align-items:center;gap:6mm;width:30%}.sg i{display:block;width:100%;border-bottom:1.5px dotted #000}.sg .pr{margin-top:4mm}</style>`;
      this.printHtml('كشف بأسماء الطلاب حسب الفصل', css + pages.join(''));
    },
    printGradeRosters(grade) { this.printRoster(this.classes.filter(c => c.Grade === grade).map(c => c.ID)); },

    /* ================= حذف البيانات (بعد نسخة احتياطية + كود تأكيد) ================= */
    get wipeGroups() { return WIPE_GROUPS; },
    openWipe() {
      this.wipe = { show: true, groups: {}, backupDone: false, backupBusy: false, code: '', input: '', busy: false, done: '' };
    },
    /** المجموعة محددة إجبارياً لأن مجموعة أخرى محددة تحتاجها */
    wipeForced(k) { return WIPE_GROUPS.some(g => this.wipe.groups[g.k] && (g.needs || []).includes(k)); },
    wipeOn(k) { return !!this.wipe.groups[k] || this.wipeForced(k); },
    toggleWipe(k) {
      if (this.wipeForced(k)) return;
      this.wipe.groups = Object.assign({}, this.wipe.groups, { [k]: !this.wipe.groups[k] });
      this.wipe.input = '';
    },
    wipeAll() {
      const all = WIPE_GROUPS.every(g => this.wipeOn(g.k));
      const groups = {};
      if (!all) WIPE_GROUPS.forEach(g => { groups[g.k] = true; });
      this.wipe.groups = groups;
      this.wipe.input = '';
    },
    get wipeSheets() {
      const out = [];
      WIPE_GROUPS.forEach(g => { if (this.wipeOn(g.k)) g.sheets.forEach(n => out.push(n)); });
      return out;
    },
    wipeCount(g) { return g.sheets.reduce((n, sh) => n + ((this.data[sh] || []).length), 0); },
    get wipeReady() { return this.wipeSheets.length > 0 && this.wipe.backupDone && !!this.wipe.code && this.wipe.input.trim() === this.wipe.code && !this.wipe.busy; },
    /** نسخة كاملة من قاعدة البيانات نفسها (كل السنوات وكل الجداول) + نسخة Excel المعتادة */
    async wipeBackup() {
      if (this.wipe.backupBusy) return;
      this.wipe.backupBusy = true;
      try {
        const res = await this.callApi('exportAll', {});
        if (!res || !res.success) { this.notify((res && res.error) || 'تعذر تنزيل النسخة الاحتياطية', 'error'); return; }
        const file = { app: 'school', type: 'full-backup', school: this.schoolName, exportedAt: res.exportedAt, data: res.data };
        const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'نسخة-كاملة-' + this.today() + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        try { await this.doBackup(); } catch (e) { /* ملف Excel إضافي؛ النسخة الكاملة نزلت */ }
        this.wipe.backupDone = true;
        this.wipe.code = String(100000 + Math.floor(Math.random() * 900000));
        this.wipe.input = '';
        this.notify('تم تنزيل النسخة الاحتياطية');
      } finally { this.wipe.backupBusy = false; }
    },
    async runWipe() {
      if (!this.isAdmin) return;
      if (!this.wipe.backupDone) return this.notify('نزّل النسخة الاحتياطية أولاً', 'error');
      if (this.wipe.input.trim() !== this.wipe.code) return this.notify('كود التأكيد غير صحيح', 'error');
      if (this.outbox && this.outbox.length) return this.notify('توجد عمليات لم تُرسل بعد. انتظر حتى تُرسل ثم احذف.', 'error');
      const sheets = this.wipeSheets;
      this.wipe.busy = true;
      const res = await this.run('wipeData', { sheets });
      this.wipe.busy = false;
      this.wipe.code = '';
      this.wipe.input = '';
      if (res) {
        this.wipe.groups = {};
        this.wipe.done = 'تم حذف ' + res.rowsDeleted + ' سجل. الإعدادات وحسابات المستخدمين لم تُحذف.';
      } else {
        // كود جديد قبل أي محاولة أخرى
        this.wipe.code = String(100000 + Math.floor(Math.random() * 900000));
      }
    },

    /* ================= الخطة الافتراضية (خطة الحصص) ================= */
    /** رقم الصف الابتدائي (1-6) أو 0 لو الصف إعدادي/ثانوي */
    tplRank(grade) {
      const g = nameKey(grade), st = nameKey(this.setting('Stage', ''));
      if (/اعداد|ثانو/.test(g)) return 0;
      if (!/ابتدا/.test(g) && /اعداد|ثانو/.test(st)) return 0;
      const r = gradeRank(grade);
      return r >= 1 && r <= 6 ? r : 0;
    },
    /** الصف ينتمي للمجموعة باسمه (من شاشة التعديل) أو برقمه 1-6 (الخطة الأصلية قبل ربطها بصفوف المدرسة) */
    tplInGroup(g, grade) { const k = nameKey(grade), r = this.tplRank(grade); return g.grades.some(x => typeof x === 'number' ? x === r : nameKey(x) === k); },
    tplGroupOf(c) { return this.tpl.groups.find(g => this.tplInGroup(g, c.Grade)) || null; },
    get tplClasses() {
      const gi = c => this.tpl.groups.indexOf(this.tplGroupOf(c));
      return this.classes.filter(c => this.tplGroupOf(c)).sort((a, b) => gi(a) - gi(b) || this.grades.indexOf(a.Grade) - this.grades.indexOf(b.Grade) || String(a.Name).localeCompare(String(b.Name), 'ar', { numeric: true }));
    },
    /** الصفوف التابعة للمجموعة من صفوف المدرسة */
    tplGroupGrades(g) { return this.grades.filter(x => this.tplInGroup(g, x)); },
    /** تفعيل/إلغاء صف في مجموعة (الصف في مجموعة واحدة فقط) */
    tplToggleGrade(g, grade) {
      const on = this.tplInGroup(g, grade);
      this.tpl.groups.forEach(x => { x.grades = this.tplGroupGrades(x).filter(n => n !== grade); });
      if (!on) g.grades.push(grade);
      this.tpl.dirty = true;
    },
    tplAddGroup() { this.tpl.groups.push({ label: 'مجموعة صفوف ' + (this.tpl.groups.length + 1), grades: [], rows: [{ name: '', periods: 2, subjectId: '' }] }); this.tpl.dirty = true; },
    tplDelGroup(i) {
      const g = this.tpl.groups[i];
      this.confirmAction('حذف «' + (g.label || 'المجموعة') + '» وموادها من الخطة الافتراضية؟', () => { this.tpl.groups.splice(i, 1); this.tpl.dirty = true; });
    },
    /** صفوف المدرسة غير الموجودة في أي مجموعة */
    get tplFreeGrades() { return this.grades.filter(x => !this.tpl.groups.some(g => this.tplInGroup(g, x))); },
    /** مادة المدرسة المطابقة للاسم أو أحد أسمائه البديلة */
    tplMatch(name, alias) {
      const keys = [name].concat(alias || []).map(subjectKey);
      const s = this.subjects.find(x => subjectKey(x.Name) === keys[0]) || this.subjects.find(x => keys.includes(subjectKey(x.Name)));
      return s ? s.ID : '';
    },
    /** الخطة المحفوظة في الإعدادات أو الافتراضية، مع ربط كل مادة بمادة المدرسة */
    tplLoad(fresh) {
      let p = null;
      if (!fresh) try { p = JSON.parse(this.setting('Default_Plan', '') || 'null'); } catch (e) { p = null; }
      if (!p || !Array.isArray(p.groups)) p = JSON.parse(JSON.stringify(DEFAULT_PLAN));
      const fix = r => ({ name: String(r.name || ''), periods: Math.max(1, Math.round(this.num(r.periods)) || 1), subjectId: r.subjectId && this.subjects.some(x => x.ID === r.subjectId) ? r.subjectId : this.tplMatch(r.name, r.a) });
      const base = DEFAULT_PLAN.groups;
      this.tpl.factor = Math.max(1, Math.round(this.num(p.factor)) || 2);
      this.tpl.groups = p.groups.map((g, i) => ({ label: g.label || (base[i] || {}).label || '', grades: (g.grades || (base[i] || {}).grades || []).map(x => typeof x === 'number' || /^\d+$/.test(String(x)) ? Number(x) : String(x)), rows: (g.rows || []).map(fix) }));
      this.tpl.langRow = fix(p.lang || DEFAULT_PLAN.lang);
      this.tpl.dirty = !!fresh;
    },
    openTpl() {
      this.tpl = Object.assign(this.tpl, { show: true, tab: 'plan', classes: {}, lang: /لغات/.test(String(this.setting('Affiliation', ''))), teachers: {}, remove: false, done: null });
      this.tplLoad(false);
      this.tplClasses.forEach(c => { this.tpl.classes[c.ID] = true; });
    },
    tplFatra(r) { return Math.round(r.periods / this.tpl.factor * 100) / 100; },
    tplSetFatra(r, v) { const n = Math.round(this.num(v) * this.tpl.factor); if (n >= 1) { r.periods = n; this.tpl.dirty = true; } },
    tplSetPeriods(r, v) { const n = Math.round(this.num(v)); if (n >= 1) { r.periods = n; this.tpl.dirty = true; } },
    tplSetName(r, v) { r.name = v; if (!r.subjectId) r.subjectId = this.tplMatch(v); this.tpl.dirty = true; },
    tplSetSubject(r, id) { r.subjectId = id; if (id) r.name = this.subjectName(id); this.tpl.dirty = true; },
    tplAddRow(g) { g.rows.push({ name: '', periods: 2, subjectId: '' }); this.tpl.dirty = true; },
    tplDelRow(g, i) { g.rows.splice(i, 1); this.tpl.dirty = true; },
    tplGroupTotal(g) { return g.rows.reduce((t, r) => t + this.num(r.periods), 0); },
    tplReset() { this.confirmAction('استعادة الخطة الافتراضية الأصلية (المواد والأعداد)؟ تعديلاتك غير المحفوظة ستضيع.', () => this.tplLoad(true)); },
    tplPlanJson() {
      const row = r => ({ name: String(r.name).trim(), periods: Math.round(this.num(r.periods)), subjectId: r.subjectId || '' });
      return JSON.stringify({ factor: this.tpl.factor, groups: this.tpl.groups.map(g => ({ label: String(g.label || '').trim(), grades: this.tplGroupGrades(g).length ? this.tplGroupGrades(g) : g.grades, rows: g.rows.filter(r => String(r.name).trim()).map(row) })), lang: row(this.tpl.langRow) });
    },
    async tplSave(silent) {
      const bad = this.tpl.groups.some(g => g.rows.some(r => String(r.name).trim() && !(this.num(r.periods) >= 1)));
      if (bad) { this.notify('راجع عدد الحصص (حصة واحدة على الأقل لكل مادة)', 'error'); return false; }
      const ok = await this.run('saveSettings', { values: { Default_Plan: this.tplPlanJson() } }, silent ? '' : 'تم حفظ الخطة الافتراضية');
      if (ok) this.tpl.dirty = false;
      return !!ok;
    },
    /** المعاينة: لكل فصل مختار بنود الخطة، والمعلم المقترح، والفرق مع خطته الحالية */
    get tplPreview() {
      const load = {}, quota = {}, qFirst = this.quotaFirst;
      const out = { rows: [], classes: [], subjects: [], missingTeacher: {}, others: [], quotaMiss: [], over: [], totals: { add: 0, update: 0, same: 0, skip: 0, newSubs: 0, vacant: 0 } };
      this.teachers.forEach(t => { load[t.ID] = this.teacherLoad(t.ID); quota[t.ID] = this.teacherQuota(t); });
      const subs = {};
      this.tplClasses.filter(c => this.tpl.classes[c.ID]).forEach(c => {
        const g = this.tplGroupOf(c), cur = this.classAssignments(c.ID);
        const rows = g.rows.concat(this.tpl.lang && this.tpl.langRow ? [this.tpl.langRow] : []).filter(r => String(r.name).trim() && this.num(r.periods) >= 1);
        const used = new Set();
        let total = 0;
        rows.forEach((row, i) => {
          const sub = row.subjectId ? this.subjects.find(x => x.ID === row.subjectId) : null;
          const name = sub ? sub.Name : String(row.name).trim(), key = sub ? sub.ID : 'new:' + subjectKey(name);
          const periods = Math.round(this.num(row.periods));
          total += periods;
          if (!subs[key]) subs[key] = { key, name, exists: !!sub, color: TPL_COLORS[Object.keys(subs).length % TPL_COLORS.length] };
          // بند المعلم وبند «يحتاج مدرس» (إن وجد) لنفس المادة
          const ex = sub ? cur.find(a => String(a.Subject_ID) === String(sub.ID) && !this.isVacant(a)) : null;
          const vac = sub ? cur.find(a => String(a.Subject_ID) === String(sub.ID) && this.isVacant(a)) : null;
          if (ex) used.add(ex.ID);
          if (vac) used.add(vac.ID);
          const exP = ex ? this.num(ex.Periods) : 0, vacP = vac ? this.num(vac.Periods) : 0;
          // المتبقي في نصاب المعلم (مع إرجاع حصصه الحالية في نفس البند)
          const room = id => (quota[id] ? quota[id] - (load[id] || 0) + (ex && String(ex.Teacher_ID) === String(id) ? exP : 0) : 1e6);
          let teacher = ex ? ex.Teacher_ID : (this.tpl.teachers[key] || '');
          if (!ex && teacher && qFirst && room(teacher) <= 0) teacher = '';
          if (!teacher) {
            // المتخصصون: من يسع نصابه المادة كلها أولاً، ثم الأكثر متبقياً، ثم الأقل حصصاً
            const cand = this.teachers.filter(t => this.hasSpec(t, name) || this.hasSpec(t, row.name))
              .sort((a, b) => ((room(b.ID) >= periods) - (room(a.ID) >= periods)) || (room(b.ID) - room(a.ID)) || ((load[a.ID] || 0) - (load[b.ID] || 0)));
            const pick = qFirst ? cand.find(t => room(t.ID) > 0) : cand[0];
            if (pick) teacher = pick.ID;
          }
          // أولوية النصاب: المعلم يأخذ ما يسعه نصابه فقط، والباقي «يحتاج مدرس»
          const give = !teacher ? 0 : qFirst ? Math.max(0, Math.min(periods, room(teacher))) : periods;
          const vacant = qFirst ? periods - give : 0;
          if (teacher) load[teacher] = (load[teacher] || 0) + give - exP;
          const status = !qFirst && !teacher ? 'skip'
            : exP === give && vacP === vacant && (ex || !give) ? 'same' : !ex && !vac ? 'add' : 'update';
          if (!teacher) out.missingTeacher[key] = name;
          if (vacant) { out.quotaMiss.push(c.Name + ' — ' + name + ' (' + vacant + ')'); out.totals.vacant += vacant; }
          out.totals[status]++;
          out.rows.push({ classId: c.ID, className: c.Name, key, subjectId: sub ? sub.ID : '', name, periods, old: exP, teacher, give, vacant, status, color: subs[key].color });
        });
        const others = cur.filter(a => !used.has(a.ID));
        others.forEach(a => out.others.push({ id: a.ID, className: c.Name, name: this.subjectName(a.Subject_ID), periods: this.num(a.Periods) }));
        out.classes.push({ id: c.ID, name: c.Name, grade: c.Grade, total, others: others.reduce((t, a) => t + this.num(a.Periods), 0) });
      });
      // حذف المواد غير الموجودة في الخطة يخفف الحمل قبل الحكم على النصاب
      if (this.tpl.remove) out.others.forEach(o => { const a = this.data.Assignments.find(x => x.ID === o.id); if (a) load[a.Teacher_ID] = (load[a.Teacher_ID] || 0) - this.num(a.Periods); });
      out.over = this.teachers.filter(t => quota[t.ID] && load[t.ID] > quota[t.ID]).map(t => ({ id: t.ID, name: t.Name, load: load[t.ID], q: quota[t.ID] }));
      out.subjects = Object.values(subs);
      out.totals.newSubs = out.subjects.filter(x => !x.exists).length;
      return out;
    },
    tplToggleAll(on) { this.tplClasses.forEach(c => { this.tpl.classes[c.ID] = on; }); },
    async tplApply() {
      const pv = this.tplPreview;
      // أولوية النصاب: المواد بدون معلم تُرسل أيضاً لتُسجل «يحتاج مدرس»
      const rows = pv.rows.filter(r => (r.teacher || this.quotaFirst) && r.status !== 'same').map(r => ({ Class_ID: r.classId, Subject_ID: r.subjectId, Subject_Name: r.subjectId ? '' : r.name, Color: r.color, Teacher_ID: r.teacher, Periods: r.periods, Max_Per_Day: this.tpl.factor, Notes: 'الخطة الافتراضية' }));
      const remove = this.tpl.remove ? pv.others.map(o => o.id) : [];
      if (!rows.length && !remove.length) return this.notify(pv.totals.skip ? 'حدد معلماً للمواد التي بدون معلم أولاً' : 'الخطة مطبقة بالفعل على الفصول المختارة', 'error');
      const go = async () => {
        if (this.tpl.dirty && !(await this.tplSave(true))) return;
        const res = await this.run('applyPlanTemplate', { Rows: JSON.stringify(rows), Remove: remove });
        if (!res) return;
        const r = res.result || res;
        this.tpl.done = r;
        // المواد الجديدة صار لها معرف: نربط الخطة بها ونحفظ الربط
        const fixIds = x => { if (!x.subjectId) x.subjectId = this.tplMatch(x.name); };
        this.tpl.groups.forEach(g => g.rows.forEach(fixIds)); if (this.tpl.langRow) fixIds(this.tpl.langRow);
        if (r.subjects) await this.tplSave(true);
        this.notify('تم تطبيق الخطة الافتراضية: ' + (r.added || 0) + ' مادة جديدة، ' + (r.updated || 0) + ' تعديل' + (r.subjects ? '، ' + r.subjects + ' مادة أُنشئت' : '') + (r.removed ? '، حُذف ' + r.removed : '') + (r.vacant ? ' — ⚠️ ' + r.vacant + ' حصة تحتاج مدرس' : ''), r.vacant ? 'error' : 'ok');
      };
      const over = pv.classes.filter(c => c.total + (this.tpl.remove ? 0 : c.others) > this.totalSlots);
      const msg = 'تطبيق الخطة الافتراضية على ' + pv.classes.length + ' فصل؟' +
        (pv.over.length ? ' — ⚠️ فوق النصاب: ' + pv.over.map(t => t.name + ' ' + t.load + '/' + t.q).join('، ') : '') +
        (pv.totals.vacant ? ' — ' + pv.totals.vacant + ' حصة ستبقى «يحتاج مدرس» لإكمال النصاب' : '') + (over.length ? ' — ⚠️ الحصص أكثر من خانات الجدول (' + this.totalSlots + ') في: ' + over.map(c => c.name).join('، ') : '') + (remove.length ? ' — سيُحذف ' + remove.length + ' بند ليس في الخطة.' : '');
      this.confirmAction(msg, go);
    },


    /* ================= اقتراح تحسين الخطة ================= */
    openPlanFix() {
      if (this.ttDirty) return this.notify('احفظ تعديلات الجدول أو تراجع عنها أولاً', 'error');
      this.planFix = { show: true, target: this.totalSlots, res: null, busy: false };
      this.buildPlanFix();
    },
    /**
     * أقرب تعديل للخطة يجعل: حصص كل فصل ≤ الهدف (خانات الأسبوع)، وحصص كل معلم ≤ نصابه وخاناته المتاحة وحده اليومي.
     * 1) الفصل الزائد: تقليل حصة واحدة في كل خطوة من أكبر مادة (من «يحتاج مدرس» أولاً، ثم من معلم فوق نصابه).
     * 2) «يحتاج مدرس»: تعيين معلم متخصص (أو يدرّس المادة) عنده مكان في نصابه.
     * 3) المعلم فوق نصابه: نقل بنود كاملة لمعلم مؤهل عنده مكان؛ وإلا (أولوية النصاب) الزيادة إلى «يحتاج مدرس».
     * 4) حدود يومية تمنع التوزيع: رفع الحد اليومي للمادة/المعلم للحد الأدنى الممكن.
     */
    buildPlanFix() {
      const D = this.days.length, P = this.periodsPerDay, slots = D * P;
      const target = Math.max(1, Math.min(slots, Math.floor(this.num(this.planFix.target)) || slots));
      this.planFix.target = target;
      const A = this.data.Assignments.map(a => ({ id: String(a.ID), c: String(a.Class_ID), s: String(a.Subject_ID), t: String(a.Teacher_ID == null ? '' : a.Teacher_ID).trim(), p: this.num(a.Periods), md: this.num(a.Max_Per_Day) }))
        .map(a => Object.assign(a, { p0: a.p, t0: a.t, md0: a.md, vac: 0, sp: [] }));
      const T = {};
      this.teachers.forEach(t => {
        const unav = (t._unav || []).filter(k => { const m = /^(\d+)-(\d+)$/.exec(k); return m && +m[1] < D && +m[2] < P; }).length;
        const q = this.teacherQuota(t), md = this.num(t.Max_Per_Day);
        T[t.ID] = { t, q, avail: slots - unav, md, cap: Math.min(q || Infinity, slots - unav) };
      });
      const load = id => A.reduce((n, a) => n + (a.t === id ? a.p : 0) + a.sp.reduce((m, x) => m + (x.t === id ? x.k : 0), 0), 0);
      const out_ = a => a.vac + a.sp.reduce((m, x) => m + x.k, 0);
      const room = id => T[id] ? T[id].cap - load(id) : -Infinity;
      const over = id => T[id] ? load(id) - T[id].cap : 0;
      const qualified = (tid, sid) => { const t = T[tid] && T[tid].t; return !!t && (this.hasSpec(t, this.subjectName(sid)) || A.some(a => a.t === tid && a.s === sid && a.p > 0)); };
      const notes = [];
      const before = this.planFixStats_(A, T, target);

      // 1) الفصول الزائدة عن الهدف
      this.classes.forEach(c => {
        const mine = A.filter(a => a.c === c.ID && a.p > 0);
        let excess = mine.reduce((n, a) => n + a.p, 0) - target;
        while (excess > 0) {
          const bySub = {};
          mine.forEach(a => { if (a.p > 0) bySub[a.s] = (bySub[a.s] || 0) + a.p; });
          const subs = Object.keys(bySub).filter(k => bySub[k] > 1).sort((x, y) => bySub[y] - bySub[x] ||
            Math.max(...mine.filter(a => a.s === y).map(a => over(a.t))) - Math.max(...mine.filter(a => a.s === x).map(a => over(a.t))));
          if (!subs.length) { notes.push('فصل ' + c.Name + ': لا يمكن تقليله أكثر (كل مادة حصة واحدة)'); break; }
          const parts = mine.filter(a => a.s === subs[0] && a.p > 0).sort((x, y) => (x.t ? 1 : 0) - (y.t ? 1 : 0) || over(y.t) - over(x.t) || y.p - x.p);
          parts[0].p--; excess--;
        }
      });
      // 2) «يحتاج مدرس» ← معلم مؤهل عنده مكان
      A.filter(a => !a.t && a.p > 0).forEach(a => {
        const cand = Object.keys(T).filter(id => qualified(id, a.s) && room(id) >= a.p)
          .sort((x, y) => (this.hasSpec(T[y].t, this.subjectName(a.s)) ? 1 : 0) - (this.hasSpec(T[x].t, this.subjectName(a.s)) ? 1 : 0) || room(y) - room(x));
        if (cand.length) a.t = cand[0];
      });
      // 3) المعلمون فوق نصابهم/خاناتهم
      Object.keys(T).forEach(id => {
        const tried = new Set();
        for (let guard = 0; over(id) > 0 && guard < 60; guard++) {
          const ex = over(id);
          const mine = A.filter(a => a.t === id && a.p > 0 && !tried.has(a));
          if (!mine.length) break;
          mine.sort((x, y) => x.p - y.p);
          const a = mine.find(x => x.p >= ex) || mine[mine.length - 1];
          tried.add(a);
          const cand = Object.keys(T).filter(r => r !== id && qualified(r, a.s) && room(r) >= a.p)
            .sort((x, y) => (this.hasSpec(T[y].t, this.subjectName(a.s)) ? 1 : 0) - (this.hasSpec(T[x].t, this.subjectName(a.s)) ? 1 : 0) || room(y) - room(x));
          if (cand.length) { a.t = cand[0]; continue; }
          // لا يوجد من يأخذ البند كاملاً: نقسمه مع معلم مؤهل عنده مكان (لنفس الفصل والمادة)
          const part = Object.keys(T).filter(r => r !== id && qualified(r, a.s) && room(r) >= 1)
            .sort((x, y) => (this.hasSpec(T[y].t, this.subjectName(a.s)) ? 1 : 0) - (this.hasSpec(T[x].t, this.subjectName(a.s)) ? 1 : 0) || room(y) - room(x));
          if (part.length && a.p > 1) {
            const k = Math.min(ex, a.p - 1, room(part[0]));
            a.p -= k; const sp = a.sp.find(x => x.t === part[0]); if (sp) sp.k += k; else a.sp.push({ t: part[0], k });
            tried.delete(a); continue;
          }
          // فوق خاناته المتاحة (مستحيل التوزيع): أي معلم عنده مكان ولو غير متخصص
          if (load(id) > T[id].avail) {
            const any = Object.keys(T).filter(r => r !== id && room(r) >= 1 && !(T[r].t._unav || []).length).sort((x, y) => room(y) - room(x));
            if (any.length && a.p > 1) {
              const k = Math.min(load(id) - T[id].avail, a.p - 1, room(any[0]));
              a.p -= k; const sp = a.sp.find(x => x.t === any[0]); if (sp) sp.k += k; else a.sp.push({ t: any[0], k, other: true });
              tried.delete(a); continue;
            }
          }
          if (this.quotaFirst) { const k = Math.min(ex, a.p); a.p -= k; a.vac += k; continue; }
        }
        if (over(id) > 0) notes.push(T[id].t.Name + ': زيادة ' + over(id) + ' حصة عن ' + (T[id].q && T[id].q <= T[id].avail ? 'نصابه (' + T[id].q + ')' : 'خاناته المتاحة (' + T[id].avail + ')') + ' ولا يوجد معلم مؤهل عنده مكان — أضف معلماً للمادة أو زِد النصاب' + (this.quotaFirst ? '' : '، أو فعّل أولوية النصاب لتصبح الزيادة «يحتاج مدرس»'));
      });
      // 4) الحدود اليومية
      A.forEach(a => { if (a.t && a.p > 0 && a.md && a.p > a.md * D) a.md = Math.ceil(a.p / D); });
      const tMax = [];
      Object.keys(T).forEach(id => { const x = T[id], l = load(id); if (x.md && l > x.md * D) tMax.push({ id, from: x.md, to: Math.ceil(l / D) }); });

      // العمليات بالترتيب الآمن + نصوص للعرض
      const ops = [], items = [];
      const cn = a => this.className(a.c) + ' — ' + this.subjectName(a.s);
      const tn = id => id ? this.teacherName(id) : 'يحتاج مدرس';
      A.forEach(a => { if (a.p + out_(a) !== a.p0) { ops.push({ op: 'periods', ID: a.id, Periods: a.p + out_(a) }); items.push({ k: 'reduce', text: cn(a) + ' (' + tn(a.t0) + '): ' + a.p0 + ' ← ' + (a.p + out_(a)) + ' حصة' }); } });
      A.forEach(a => { if (a.p + out_(a) > 0 && a.md !== a.md0) { ops.push({ op: 'maxDay', ID: a.id, Max_Per_Day: a.md }); items.push({ k: 'maxDay', text: cn(a) + ': الحد اليومي ' + a.md0 + ' ← ' + a.md }); } });
      A.forEach(a => { if (a.vac > 0) { ops.push({ op: 'vacant', ID: a.id, n: a.vac }); items.push({ k: 'vacant', text: cn(a) + ': ' + a.vac + ' حصة من ' + tn(a.t0) + ' ← «يحتاج مدرس»' }); } });
      A.forEach(a => a.sp.forEach(x => { ops.push({ op: 'split', ID: a.id, Teacher_ID: x.t, n: x.k }); items.push({ k: 'split', text: cn(a) + ': ' + x.k + ' حصة من ' + tn(a.t0) + ' ← ' + tn(x.t) + (x.other ? ' (غير متخصص، لأن ' + tn(a.t0) + ' حصصه أكثر من خانات الأسبوع)' : '') + ' (يبقى ' + a.p + ')' }); }));
      A.forEach(a => { if (a.p + out_(a) > 0 && a.t !== a.t0) { ops.push({ op: 'teacher', ID: a.id, Teacher_ID: a.t }); items.push({ k: a.t0 ? 'move' : 'assign', text: cn(a) + ' (' + a.p + ' حصة): ' + tn(a.t0) + ' ← ' + tn(a.t) }); } });
      tMax.forEach(x => { ops.push({ op: 'teacherMax', ID: x.id, Max_Per_Day: x.to }); items.push({ k: 'tmax', text: this.teacherName(x.id) + ': حده اليومي ' + x.from + ' ← ' + x.to + ' (حصصه ' + load(x.id) + ')' }); });
      const free = Object.keys(T).filter(id => T[id].q && load(id) < T[id].q).map(id => this.teacherName(id) + ' (' + (T[id].q - load(id)) + ')');
      this.planFix.res = { ops, items, notes, free, before, after: this.planFixStats_(A, T, target), target };
    },
    planFixStats_(A, T, target) {
      const cl = {}, tl = {};
      A.forEach(a => { cl[a.c] = (cl[a.c] || 0) + a.p + (a.vac || 0) + (a.sp || []).reduce((m, x) => m + x.k, 0); if (a.t) tl[a.t] = (tl[a.t] || 0) + a.p; (a.sp || []).forEach(x => { tl[x.t] = (tl[x.t] || 0) + x.k; }); });
      return {
        classes: this.classes.filter(c => (cl[c.ID] || 0) > target).length,
        teachers: Object.keys(T).filter(id => (tl[id] || 0) > T[id].cap).length,
        vacant: A.reduce((n, a) => n + (a.t ? 0 : a.p) + (a.vac || 0), 0)
      };
    },
    planFixLabel(k) { return { reduce: 'تقليل حصص', maxDay: 'حد يومي للمادة', vacant: 'إلى «يحتاج مدرس»', move: 'نقل لمعلم آخر', split: 'تقسيم مع معلم', assign: 'تعيين مدرس', tmax: 'حد يومي للمعلم' }[k] || k; },
    async applyPlanFix() {
      const r = this.planFix.res;
      if (!r || !r.ops.length) return;
      this.planFix.busy = true;
      const res = await this.run('applyPlanFix', { ops: r.ops }, 'تم تحسين الخطة (' + r.ops.length + ' تعديل). أعد توليد الجدول الآن.');
      this.planFix.busy = false;
      if (res) { this.planFix.show = false; this.ttView = 'grid'; this.openGenerate(); }
    },

    /* ================= 11) النصاب ================= */
    get defaultQuota() { return Math.floor(this.num(this.setting('Default_Quota', ''))) || 0; },
    /** أولوية النصاب: لا يُسند لمعلم أكثر من نصابه؛ وإلا (الافتراضي) الخطة أولاً مع تنبيه */
    get quotaFirst() { return this.setting('Quota_Priority', '') === 'quota'; },
    async setQuotaPriority(v) {
      if ((v === 'quota') === this.quotaFirst) return;
      const ok = await this.run('saveSettings', { values: { Quota_Priority: v } }, v === 'quota' ? 'أولوية النصاب: لن يُسند لمعلم أكثر من نصابه' : 'أولوية الخطة: تكتمل الخطة مع تنبيه عند تجاوز النصاب');
      // الخطة الحالية فيها معلمون فوق النصاب: نعرض إلزامها بالنصاب فوراً
      if (ok && v === 'quota' && (this.overQuota.length || this.ttOverQuota.length)) this.enforceQuota();
    },
    /** المعلمون فوق نصابهم الآن */
    get overQuota() { return this.quotaRows.filter(r => r.q && r.diff > 0); },
    /** المعلمون الذين خاناتهم في الجدول المحفوظ أكثر من نصابهم (مثلاً خانات قديمة لم يُعد توليدها) */
    get ttOverQuota() {
      const n = {};
      this.data.Timetable.forEach(e => { n[e.Teacher_ID] = (n[e.Teacher_ID] || 0) + 1; });
      return this.teachers.map(t => ({ t, q: this.teacherQuota(t), cells: n[t.ID] || 0 })).filter(x => x.q && x.cells > x.q);
    },
    /** حصص «يحتاج مدرس» مجمعة بالمادة: { name, total, classes: [{ name, n }] } */
    get vacantSummary() {
      const by = {};
      this.data.Assignments.filter(a => this.isVacant(a)).forEach(a => {
        const k = String(a.Subject_ID), g = by[k] = by[k] || { id: k, name: this.subjectName(a.Subject_ID), total: 0, classes: [] };
        g.total += this.num(a.Periods); g.classes.push({ id: a.Class_ID, name: this.className(a.Class_ID), n: this.num(a.Periods) });
      });
      return Object.values(by).sort((a, b) => b.total - a.total || AR_COLLATOR_.compare(a.name, b.name));
    },
    get vacantTotal() { return this.vacantSummary.reduce((n, g) => n + g.total, 0); },
    /** إلزام الخطة الحالية بالنصاب: الزيادة تصبح «يحتاج مدرس» وتُحذف خاناتها من الجدول */
    enforceQuota() {
      const over = this.overQuota, ttOver = this.ttOverQuota.filter(x => !over.some(r => r.t.ID === x.t.ID));
      if (!over.length && !ttOver.length) return this.notify('كل المعلمين في حدود نصابهم');
      if (this.ttDirty) return this.notify('احفظ تعديلات الجدول أو تراجع عنها أولاً', 'error');
      const moved = over.reduce((n, r) => n + r.diff, 0);
      this.confirmAction('إلزام الخطة الحالية بالنصاب: ' +
        (over.length ? over.length + ' معلم فوق نصابه في الخطة (' + over.map(r => r.t.Name + ' +' + r.diff).join('، ') + '). تُنقل ' + moved + ' حصة إلى «يحتاج مدرس» (من آخر فصول كل معلم) وتُترك خاناتها فارغة في الجدول. ' : '') +
        (ttOver.length ? 'وفي الجدول خانات زائدة عن النصاب لـ: ' + ttOver.map(x => x.t.Name + ' ' + x.cells + '/' + x.q).join('، ') + ' (خانات قديمة لم يعد بندها في الخطة) ستُحذف. ' : '') + 'متابعة؟', async () => {
        const res = await this.run('enforceQuota', {});
        if (!res) return;
        const r = res.result || res;
        this.notify('تم: نُقلت ' + r.moved + ' حصة إلى «يحتاج مدرس»' + (r.cells ? ' وأُفرغت ' + r.cells + ' خانة في الجدول' : '') + ' — عيّن لها مدرسين من خطة الحصص', 'error');
      });
    },
    editQuota(t) { this.quotaEdit = { id: t.ID, v: t.Quota === '' || t.Quota === null || t.Quota === undefined ? '' : String(t.Quota) }; },
    /** حفظ نصاب المعلم من صفحة النصاب (فارغ = النصاب الافتراضي) */
    async saveQuota(t) {
      const v = String(this.quotaEdit.v === null || this.quotaEdit.v === undefined ? '' : this.quotaEdit.v).trim();
      if (v !== '' && !(/^\d+$/.test(v) && +v <= 60)) return this.notify('النصاب رقم من 0 إلى 60 (أو فارغ للافتراضي)', 'error');
      const row = Object.assign({}, t, { Unavailable: (t._unav || []).slice(), Quota: v });
      if (await this.run('saveTeacher', row, 'تم حفظ نصاب ' + t.Name + (v === '' ? ' (الافتراضي)' : ': ' + v))) this.quotaEdit = { id: '', v: '' };
    },
    /** نص الحمل للمعلم في القوائم: 18/24 */
    loadText(t) { const q = this.teacherQuota(t), l = this.teacherLoad(t.ID); return q ? l + '/' + q : String(l); },
    teacherQuota(t) { return t && t.Quota !== '' && t.Quota !== undefined && t.Quota !== null ? this.num(t.Quota) : this.defaultQuota; },
    get quotaRows() {
      return this.teachers.map(t => {
        const load = this.teacherLoad(t.ID), q = this.teacherQuota(t), diff = q ? load - q : 0;
        return { t, load, q, diff, state: !q ? 'غير محدد' : diff > 0 ? 'زيادة' : diff < 0 ? 'عجز' : 'مكتمل' };
      }).sort((a, b) => b.diff - a.diff || this.byName(a.t, b.t));
    },
    get quotaSummary() {
      const c = { 'زيادة': 0, 'عجز': 0, 'مكتمل': 0, 'غير محدد': 0 };
      this.quotaRows.forEach(r => { c[r.state]++; });
      return c;
    },
    quotaChip(st) { return { 'زيادة': 'bg-rose-100 text-rose-700', 'عجز': 'bg-amber-100 text-amber-800', 'مكتمل': 'bg-emerald-100 text-emerald-700' }[st] || 'bg-slate-100 text-slate-500'; },
    printQuota() {
      const e = x => this.escape(x);
      const rows = this.quotaRows.map((r, i) => `<tr><td>${i + 1}</td><td class="left">${e(r.t.Name)}</td><td>${e(r.t.Specialty)}</td><td>${r.q || '—'}</td><td>${r.load}</td><td>${r.q ? (r.diff > 0 ? '+' : '') + r.diff : ''}</td><td>${r.state}</td></tr>`).join('');
      this.printHtml('نصاب المعلمين', `${this.printHeader('بيان نصاب المعلمين من الحصص الأسبوعية')}
        <table><tr><th>#</th><th>المعلم</th><th>التخصص</th><th>النصاب المقرر</th><th>الحصص الفعلية</th><th>الفرق</th><th>الحالة</th></tr>${rows}</table>${this.signRow(['وكيل المدرسة'])}`);
    },

    /* ================= 12) الإشراف اليومي ================= */
    get dutyPlaces() { return String(this.setting('Duty_Places', DEFAULT_DUTY_PLACES)).split(/[,،]/).map(x => x.trim()).filter(Boolean); },
    loadDuty() {
      const g = {};
      this.data.Duties.forEach(r => { g[r.Day + '|' + r.Place] = r.Teacher_ID; });
      this.duty = { grid: g, dirty: false };
    },
    setDuty(d, place, tid) { this.duty.grid = Object.assign({}, this.duty.grid, { [d + '|' + place]: tid }); this.duty.dirty = true; },
    dutyCount(tid) { return Object.values(this.duty.grid).filter(x => x === tid).length; },
    dutyBusyDay(tid, d, place) { return this.dutyPlaces.some(pl => pl !== place && this.duty.grid[d + '|' + pl] === tid); },
    autoDuty() {
      const g = {}, cnt = {};
      this.days.forEach((dn, d) => {
        const used = new Set();
        this.dutyPlaces.forEach(pl => {
          const cand = this.teachers.filter(t => !used.has(t.ID) && !this.periodList.every(p => this.isUnavailable(t, d, p)) && this.teacherLoad(t.ID) > 0)
            .sort((a, b) => (cnt[a.ID] || 0) - (cnt[b.ID] || 0) || this.dayLoad(a.ID, d) - this.dayLoad(b.ID, d) || this.byName(a, b));
          if (!cand.length) return;
          const t = cand[0];
          g[d + '|' + pl] = t.ID; used.add(t.ID); cnt[t.ID] = (cnt[t.ID] || 0) + 1;
        });
      });
      this.duty = { grid: g, dirty: true };
      this.notify('تم التوزيع. راجعه ثم اضغط حفظ');
    },
    async saveDuty() {
      const items = [];
      Object.keys(this.duty.grid).forEach(k => { const [d, ...pl] = k.split('|'); const tid = this.duty.grid[k]; if (tid && this.dutyPlaces.includes(pl.join('|'))) items.push({ Day: +d, Place: pl.join('|'), Teacher_ID: tid }); });
      const res = await this.run('saveDuties', { items }, 'تم حفظ جدول الإشراف');
      if (res) this.duty.dirty = false;
    },
    printDuty() {
      const e = x => this.escape(x);
      const head = this.dutyPlaces.map(p => `<th>${e(p)}</th>`).join('');
      const rows = this.days.map((dn, d) => `<tr><th>${e(dn)}</th>${this.dutyPlaces.map(p => `<td>${e(this.teacherName(this.duty.grid[d + '|' + p]) || '')}</td>`).join('')}</tr>`).join('');
      this.printHtml('جدول الإشراف', `${this.printHeader('جدول الإشراف اليومي (المناوبة)')}<table><tr><th>اليوم</th>${head}</tr>${rows}</table>${this.signRow(['وكيل المدرسة'])}`, this.dutyPlaces.length > 4);
    },
    /** إشراف المعلم المسجل اليوم */
    get myDutyToday() {
      const tid = this.user.teacherId, sd = this.schoolDay;
      if (!tid || !sd || !sd.isToday) return [];
      return this.data.Duties.filter(r => r.Teacher_ID === tid && +r.Day === sd.d).map(r => r.Place);
    }
  };
}
/** دمج الأدوات في المكوّن مع الحفاظ على الـ getters */
function withTools(base) {
  Object.defineProperties(base, Object.getOwnPropertyDescriptors(schoolTools()));
  if (typeof controlTools === 'function') Object.defineProperties(base, Object.getOwnPropertyDescriptors(controlTools()));
  return base;
}
