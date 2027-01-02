/**
 * الكنترول: امتحانات نصف العام وآخر العام والدور الثاني.
 *  1) الإعداد: مواد كل صف ونهايتها العظمى والصغرى وجدول الامتحانات.
 *  2) اللجان وأرقام الجلوس: توزيع تلقائي (مشتركة / بنين وبنات منفصلة)، إضافة الطلاب الجدد بدون تغيير الموجود، أماكن اللجان.
 *  3) الرصد: بأرقام الجلوس على الشاشة أو من شيت Excel (تنزيل الشيت ← ملؤه ← رفعه).
 *  4) النتيجة: المجموع والنسبة والتقدير والترتيب والحالة، الأوائل، الدور الثاني، الإحصاءات، الاعتماد.
 *  5) الشهادات والكشوف: شهادات نجاح وتفوق وإشعارات الدور الثاني، وكل الكشوف Excel / PDF / طباعة.
 * البيانات: جدول Control (إعداد + أرقام الجلوس) والدرجات في Exams (ID = CTX_عام_امتحان_مادة_فصل) — راجع engine.js.
 */
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const HTML2PDF_URL = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
/** التقديرات وألوانها (نص، خلفية) */
const GRADE_TONES = { 'ممتاز': ['047857', 'D1FAE5'], 'جيد جداً': ['0369A1', 'E0F2FE'], 'جيد': ['4338CA', 'E0E7FF'], 'مقبول': ['B45309', 'FEF3C7'], 'ضعيف': ['B91C1C', 'FEE2E2'] };
const GRADE_ORDER = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
const CTL_THEME = { ink: '1E1B4B', head: '312E81', accent: '4F46E5', zebra: 'F5F3FF', line: 'C7D2FE', soft: 'EEF2FF', pass: '047857', passBg: 'ECFDF5', fail: 'B91C1C', failBg: 'FEF2F2', gold: 'B45309', goldBg: 'FEF3C7' };
const CTL_SESS = [
  { id: 'mid', t: 'نصف العام', full: 'امتحان نصف العام', icon: 'fa-hourglass-half' },
  { id: 'final', t: 'آخر العام', full: 'امتحان آخر العام', icon: 'fa-flag-checkered' },
  { id: 'second', t: 'الدور الثاني', full: 'امتحان الدور الثاني', icon: 'fa-rotate' }
];
/** حالة الطالب في كل امتحان: [ناجح، راسب] */
const CTL_STATUS = { mid: ['ناجح', 'دون المستوى'], final: ['ناجح', 'دور ثان'], second: ['ناجح', 'باق للإعادة'] };
const CTL_REPORTS = [
  { k: 'result', icon: 'fa-table-cells', t: 'شيت النتيجة', d: 'كل الطلاب بأرقام الجلوس × كل المواد: المجموع والنسبة والتقدير والترتيب والحالة' },
  { k: 'top', icon: 'fa-trophy', t: 'كشف الأوائل', d: 'الأعلى نسبة مرتبين مع المجموع والتقدير' },
  { k: 'fail', icon: 'fa-rotate', t: 'كشف الراسبين / الدور الثاني', d: 'كل طالب ومواد الرسوب بالدرجة والنهاية الصغرى' },
  { k: 'stats', icon: 'fa-chart-pie', t: 'إحصائية النتيجة', d: 'لكل فصل ولكل مادة: العدد والنجاح والمتوسط والتقديرات' },
  { k: 'absent', icon: 'fa-user-xmark', t: 'كشف الغياب في الامتحان', d: 'الطلاب الغائبون في كل مادة' },
  { k: 'entry', icon: 'fa-list-check', t: 'متابعة الرصد', d: 'لكل مادة: المرصود والمتبقي ونسبة الإنجاز' },
  { k: 'blank', icon: 'fa-file-pen', t: 'كشوف رصد الدرجات', d: 'كشف لكل مادة بأرقام الجلوس والأسماء (بالدرجات المرصودة إن وجدت)' },
  { k: 'committees', icon: 'fa-chair', t: 'كشوف اللجان (المناداة والتوقيع)', d: 'لكل لجنة: أرقام الجلوس والأسماء وخانة توقيع لكل مادة' },
  { k: 'seats', icon: 'fa-hashtag', t: 'أرقام الجلوس للفصول', d: 'لكل فصل: الطالب ورقم جلوسه ولجنته ومكانها (للوحة الإعلانات)' },
  { k: 'comSummary', icon: 'fa-door-open', t: 'بيان توزيع اللجان', d: 'كل لجنة: النوع والمكان وأرقام الجلوس من/إلى والعدد' },
  { k: 'timetable', icon: 'fa-calendar-days', t: 'جدول الامتحانات', d: 'المواد بالتاريخ والوقت والنهاية العظمى والصغرى' }
];
/** أنواع اللجان */
const CTL_COM_TYPES = ['مشتركة', 'بنين', 'بنات', 'غير محدد النوع'];
/** أوراق شيت الكنترول الكامل */
const CTL_BOOK = { info: 'تعليمات', grades: 'الصفوف', subs: 'المواد والدرجات', coms: 'اللجان', meta: 'ctl_meta' };
const CTL_FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;700;900&display=swap">';
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
/** كاش الحسابات خارج حالة Alpine (التبعيات = مراجع المصفوفات) */
const CTL_CACHE = {};
function ctlMemo(key, deps, fn) {
  const c = CTL_CACHE[key];
  if (c && c.deps.length === deps.length && c.deps.every((d, i) => d === deps[i])) return c.v;
  const v = fn();
  CTL_CACHE[key] = { deps, v };
  return v;
}
const ctlYearKey = y => String(y).replace(/[^0-9A-Za-z؀-ۿ]+/g, '-');
const r1 = v => Math.round(v * 10) / 10;

function controlTools() {
  return {
    ctl: { view: 'dash', session: 'mid', grade: '', q: '', sort: 'seat', cls: '', subject: '', busy: '', limit: 120, topN: 10, failSub: '', certStyle: 'gold', upload: null },
    // فارغ بدل null: عناصر القسم قد تُقيَّم لحظة إغلاقه
    ctlSetup: { empty: true, grade: '', session: '', list: [], combine: false },
    seatF: { start: '', size: 20, committeeStart: '', gender: 'mixed', order: 'name' },
    entry: { key: '', map: {}, base: {} },
    rooms: {},
    // شيت الكنترول الكامل: ملخص الملف المرفوع للمراجعة قبل الحفظ
    ctlBook: { show: false, file: '', session: '', year: '', grades: [], errors: [], warnings: [], busy: false, stopped: '' },

    /* ================= عام ================= */
    get ctlSessions() { return CTL_SESS; },
    get ctlReports() { return CTL_REPORTS; },
    get ctlYear() { return String(this.setting('Academic_Year', '') || '').trim() || String(new Date().getFullYear()); },
    ctlSessionName(id) { const s = CTL_SESS.find(x => x.id === (id || this.ctl.session)); return s ? s.full : ''; },
    get ctlViews() {
      const main = [['dash', 'لوحة الكنترول', 'fa-gauge-high'], ['setup', 'المواد والدرجات', 'fa-sliders'], ['seats', 'اللجان والجلوس', 'fa-chair'], ['entry', 'الرصد', 'fa-pen-to-square'],
        ['result', 'النتيجة', 'fa-table-cells'], ['top', 'الأوائل', 'fa-trophy'], ['fail', 'الراسبون', 'fa-rotate'], ['certs', 'الشهادات', 'fa-award'], ['reports', 'الكشوف', 'fa-file-export']];
      const gen = [['exams', 'التقييمات', 'fa-clipboard-list'], ['analysis', 'أعمال السنة', 'fa-chart-column'], ['cards', 'شهادات الفترات', 'fa-id-card']];
      return (this.ctlStaff ? main.concat(gen) : gen).map((x, i) => ({ id: x[0], name: x[1], icon: x[2], gen: gen.some(g => g[0] === x[0]), sep: this.ctlStaff && x[0] === gen[0][0] }));
    },
    get ctlIsGeneral() { return ['exams', 'analysis', 'cards'].includes(this.ctl.view); },
    /** الصف المختار (أول صف لو لم يُختر) */
    get cg() { return this.grades.includes(this.ctl.grade) ? this.ctl.grade : (this.grades[0] || ''); },
    ctlSetGrade(g) { this.ctl.grade = g; this.ctlReset(); },
    ctlSetSession(s) { this.ctl.session = s; this.ctlReset(); },
    ctlReset() { if (this.ctlFlushAuto) this.ctlFlushAuto(); this.ctlSetup = { empty: true, grade: '', session: '', list: [], combine: false }; this.entry = { key: '', map: {}, base: {} }; this.ctl.upload = null; this.ctl.limit = 120; this.ctl.subject = ''; this.ctlSeatDefaults(); if (this.ctl.view === 'entry') this.ctlEntryOpen(); if (this.ctl.view === 'setup') this.ctlSetupOpen(); },
    openCtl(view) {
      if (this.currentTab !== 'grades') this.goTab('grades');
      this.ctlGo(view || (this.ctlStaff ? 'dash' : 'exams'));
    },
    ctlGo(view) {
      if (this.ctlFlushAuto) this.ctlFlushAuto();
      this.ctl.view = view; this.ctl.limit = 120;
      if (view === 'entry') this.ctlEntryOpen();
      if (view === 'setup') this.ctlSetupOpen();
      if (view === 'seats') { this.ctlSeatDefaults(); this.ctlRoomsOpen(); }
      if (view === 'analysis' && !this.cwForm.classId && this.classes[0]) this.cwForm.classId = this.classes[0].ID;
      if (!this.ctlStaff && !['exams', 'analysis', 'cards'].includes(view)) this.ctl.view = 'exams';
    },
    get ctlTitle() { return this.ctlSessionName() + ' — ' + this.cg + ' — العام الدراسي ' + this.ctlYear; },

    /* ================= الإعداد والدرجات المحفوظة ================= */
    ctlRowOf(grade, session) { return this.data.Control.find(r => r.Year === this.ctlYear && r.Session === session && r.Grade === grade); },
    ctlCfgOf(grade, session) {
      const row = this.ctlRowOf(grade, session);
      return ctlMemo('cfg|' + grade + '|' + session, [row, this.data.Subjects, this.ctlYear], () => {
        const subjects = (row ? parseJson(row.Subjects, []) : []).filter(x => this.data.Subjects.some(s => s.ID === x.id))
          .map(x => Object.assign({ name: this.subjectName(x.id) }, x, { max: Number(x.max), pass: Number(x.pass), total: x.total === 0 ? 0 : 1 }));
        return { row, subjects, seats: row ? parseJson(row.Seats, {}) : {}, com: row ? parseJson(row.Committees, {}) : {}, locked: row ? row.Locked || '' : '', combine: !!(row && row.Combine) };
      });
    },
    get ctlCfg() { return this.ctlCfgOf(this.cg, this.ctl.session); },
    /** مواد الامتحان: الدور الثاني يستخدم مواد آخر العام */
    ctlSubjectsOf(grade, session) { return this.ctlCfgOf(grade, session === 'second' ? 'final' : session).subjects; },
    get ctlSubjects() { return this.ctlSubjectsOf(this.cg, this.ctl.session); },
    /** الدرجات المرصودة: {مادة: {طالب: درجة}} من صفوف Exams الخاصة بالكنترول */
    ctlScoresOf(session) {
      const pre = 'CTX_' + ctlYearKey(this.ctlYear) + '_' + session + '_';
      return ctlMemo('sc|' + session, [this.data.Exams, this.ctlYear], () => {
        const out = {};
        this.data.Exams.forEach(x => {
          if (String(x.ID).indexOf(pre) !== 0) return;
          const sub = String(x.ID).slice(pre.length).split('_')[0];
          const sc = x._scores || parseJson(x.Scores, {});
          const o = out[sub] = out[sub] || {};
          Object.keys(sc).forEach(sid => { o[sid] = sc[sid]; });
        });
        return out;
      });
    },
    ctlGradeStudents(grade) { return this.activeStudents.filter(s => this.studentGrade(s) === grade); },

    /* ================= حساب النتيجة ================= */
    ctlResultOf(grade, session) {
      const d = this.data;
      return ctlMemo('res|' + grade + '|' + session, [d.Exams, d.Students, d.Control, d.Classes, d.Subjects, this.ctlYear, this.data.Settings], () => this.ctlCompute(grade, session));
    },
    get ctlRes() { return this.ctlResultOf(this.cg, this.ctl.session); },
    ctlCompute(grade, session) {
      const cfg = this.ctlCfgOf(grade, session), subs = this.ctlSubjectsOf(grade, session), sc = this.ctlScoresOf(session);
      const [okLabel, badLabel] = CTL_STATUS[session];
      // الدور الثاني: طلاب "دور ثان" في آخر العام، وكل طالب في مواد رسوبه فقط
      const fin = session === 'second' ? this.ctlResultOf(grade, 'final') : null;
      const students = fin ? fin.rows.filter(r => r.status === 'دور ثان').map(r => r.s) : this.ctlGradeStudents(grade);
      const finById = {}; if (fin) fin.rows.forEach(r => { finById[r.id] = r; });
      // آخر العام بمجموع الترمين: درجة المادة = نصف العام + آخر العام
      const mid = session === 'final' && cfg.combine ? { subs: this.ctlSubjectsOf(grade, 'mid'), sc: this.ctlScoresOf('mid') } : null;
      const rows = students.map(s => {
        const seat = cfg.seats[s.ID] || null;
        const list = fin ? subs.filter(sb => finById[s.ID].cells[sb.id] && finById[s.ID].cells[sb.id].fail) : subs;
        const cells = {};
        let total = 0, max = 0, fails = 0, missing = 0, absent = 0, entered = 0;
        list.forEach(sb => {
          const parts = [{ v: (sc[sb.id] || {})[s.ID], max: sb.max, pass: sb.pass, main: true }];
          if (mid) { const m = mid.subs.find(x => x.id === sb.id); if (m) parts.unshift({ v: (mid.sc[sb.id] || {})[s.ID], max: m.max, pass: m.pass }); }
          const c = { max: parts.reduce((a, p) => a + p.max, 0), pass: parts.reduce((a, p) => a + p.pass, 0), score: 0, missing: false, absent: false, fail: false, raw: parts[parts.length - 1].v, parts: parts.map(p => p.v) };
          parts.forEach(p => { if (p.v === undefined || p.v === '') c.missing = true; else if (p.v === 'غ') { if (p.main) c.absent = true; } else c.score += Number(p.v); });
          c.score = r1(c.score);
          if (parts[parts.length - 1].v !== undefined && parts[parts.length - 1].v !== '') entered++;
          if (c.missing) missing++;
          else {
            c.fail = c.absent || c.score < c.pass;
            if (c.fail) fails++;
            if (c.absent) absent++;
          }
          if (fin) { const f = finById[s.ID].cells[sb.id]; c.before = f.score; c.beforeMax = f.max; c.beforePass = f.pass; }
          if (sb.total && !fin) { total += c.score; max += c.max; }
          cells[sb.id] = c;
        });
        const need = list.length, complete = need > 0 && !missing;
        let pct = complete && max ? r1(total / max * 100) : null;
        let status = !need ? 'لا مواد' : !entered ? 'لم ترصد' : missing ? 'غير مكتمل' : absent === need ? 'غائب' : fails ? badLabel : okLabel;
        let after = null;
        if (fin) {
          // الناجح في الدور الثاني تُحسب له النهاية الصغرى في المادة
          const f = finById[s.ID];
          total = f.total; max = f.max;
          if (complete && !fails) list.forEach(sb => { const c = cells[sb.id], fc = f.cells[sb.id]; if (subs.find(x => x.id === sb.id).total) total += fc.pass - fc.score; });
          total = r1(total);
          pct = complete && max ? r1(total / max * 100) : null;
          after = { total, max };
        }
        return { s, id: s.ID, name: s.Name, code: s.Code, gender: this.studentGenderOf(s), seat: seat ? seat[0] : null, com: seat ? seat[1] : null, classId: s.Class_ID,
          className: this.classById(s.Class_ID) ? this.className(s.Class_ID) : 'بدون فصل', cells, subs: list.map(x => x.id), total: r1(total), max, pct, grade: pct === null ? '' : this.gradeLabel(pct),
          fails, missing, entered, need, complete, status, after, rank: null };
      });
      const ranked = rows.filter(r => r.complete && r.pct !== null && r.status !== 'غائب').sort((a, b) => b.pct - a.pct || a.fails - b.fails || String(a.name).localeCompare(String(b.name), 'ar'));
      ranked.forEach((r, i) => { r.rank = i && r.pct === ranked[i - 1].pct && r.fails === ranked[i - 1].fails ? ranked[i - 1].rank : i + 1; });
      // الإحصاءات
      const done = rows.filter(r => r.complete), pass = done.filter(r => r.status === okLabel).length;
      const dist = {}; GRADE_ORDER.forEach(g => { dist[g] = 0; }); ranked.forEach(r => { dist[r.grade]++; });
      const needCells = rows.reduce((a, r) => a + r.need, 0), enteredCells = rows.reduce((a, r) => a + r.entered, 0);
      const bySubject = subs.map(sb => {
        const list = rows.filter(r => r.cells[sb.id]);
        const got = list.filter(r => !r.cells[sb.id].missing);
        const fl = got.filter(r => r.cells[sb.id].fail).length, ab = list.filter(r => r.cells[sb.id].absent).length;
        const pcts = got.map(r => r.cells[sb.id].max ? r.cells[sb.id].score / r.cells[sb.id].max * 100 : 0);
        return { id: sb.id, name: sb.name, max: sb.max, pass: sb.pass, n: list.length, entered: list.filter(r => r.cells[sb.id].raw !== undefined && r.cells[sb.id].raw !== '').length,
          avg: got.length ? r1(pcts.reduce((a, b) => a + b, 0) / got.length) : 0, rate: got.length ? Math.round((got.length - fl) / got.length * 100) : 0, fails: fl, absent: ab };
      }).filter(x => x.n);
      const classIds = [...new Set(rows.map(r => r.classId))];
      const byClass = classIds.map(id => {
        const list = rows.filter(r => r.classId === id), res = list.filter(r => r.complete);
        const dd = {}; GRADE_ORDER.forEach(g => { dd[g] = res.filter(r => r.grade === g).length; });
        const p = res.filter(r => r.status === okLabel).length;
        const top = res.filter(r => r.rank).sort((a, b) => a.rank - b.rank)[0];
        return { id, name: list[0].className, n: list.length, res: res.length, pass: p, fail: res.length - p, rate: res.length ? Math.round(p / res.length * 100) : 0,
          avg: res.filter(r => r.pct !== null).length ? r1(res.filter(r => r.pct !== null).reduce((a, r) => a + r.pct, 0) / res.filter(r => r.pct !== null).length) : 0, dist: dd, top: top ? top.name : '' };
      }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar', { numeric: true }));
      const seated = rows.filter(r => r.seat).length;
      return { grade, session, cfg, subs, rows, ranked, okLabel, badLabel,
        stats: { students: rows.length, done: done.length, pass, fail: done.length - pass, rate: done.length ? Math.round(pass / done.length * 100) : 0,
          avg: ranked.length ? r1(ranked.reduce((a, r) => a + r.pct, 0) / ranked.length) : 0, dist, bySubject, byClass, seated, unseated: rows.length - seated,
          entry: needCells ? Math.round(enteredCells / needCells * 100) : 0, missing: needCells - enteredCells, absent: rows.filter(r => r.status === 'غائب').length } };
    },
    /** صفوف شيت النتيجة بعد البحث والترتيب */
    get ctlRows() {
      const q = this.ctl.q.trim().toLowerCase();
      let list = this.ctlRes.rows.filter(r => (!this.ctl.cls || r.classId === this.ctl.cls) && (!q || String(r.name).toLowerCase().includes(q) || String(r.code) === q || String(r.seat) === q));
      const bySeat = (a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar');
      const byRank = (a, b) => (a.rank || 1e9) - (b.rank || 1e9) || bySeat(a, b);
      const s = this.ctl.sort;
      return list.slice().sort(s === 'rank' ? byRank : s === 'name' ? (a, b) => String(a.name).localeCompare(String(b.name), 'ar') : s === 'class' ? (a, b) => String(a.className).localeCompare(String(b.className), 'ar', { numeric: true }) || bySeat(a, b) : bySeat);
    },
    get ctlTop() { const n = Math.max(1, Math.floor(this.num(this.ctl.topN))) || 10; return this.ctlRes.ranked.filter(r => r.rank <= n && r.status === this.ctlRes.okLabel); },
    get ctlFails() {
      const out = [];
      this.ctlRes.rows.forEach(r => r.subs.forEach(sid => { const c = r.cells[sid]; if (c && c.fail && (!this.ctl.failSub || this.ctl.failSub === sid)) out.push({ r, sid, sub: this.subjectName(sid), c }); }));
      return out.sort((a, b) => (a.r.seat || 1e9) - (b.r.seat || 1e9) || String(a.r.name).localeCompare(String(b.r.name), 'ar') || a.sub.localeCompare(b.sub, 'ar'));
    },
    get ctlFailStudents() { return this.ctlRes.rows.filter(r => r.complete && r.fails).length; },
    /** لوحة الكنترول: حالة كل صف في الامتحان المختار */
    get ctlOverview() {
      return this.grades.map(g => {
        const r = this.ctlResultOf(g, this.ctl.session), cfg = r.cfg;
        const step = !r.subs.length ? 1 : r.stats.unseated === r.stats.students && r.stats.students ? 2 : r.stats.entry < 100 ? 3 : !cfg.locked ? 4 : 5;
        return { g, n: r.stats.students, subs: r.subs.length, seated: r.stats.seated, unseated: r.stats.unseated, entry: r.stats.entry, rate: r.stats.rate, done: r.stats.done, locked: cfg.locked, step };
      });
    },
    gradeTone(g) { const t = GRADE_TONES[g]; return t ? 'color:#' + t[0] + ';background:#' + t[1] : ''; },
    medal(rank) { return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : ''; },
    ring(p, color) { const v = Math.max(0, Math.min(100, +p || 0)); return 'background:conic-gradient(' + (color || '#4f46e5') + ' ' + v * 3.6 + 'deg,#e0e7ff 0deg)'; },
    get ctlDistBar() {
      const st = this.ctlRes.stats, tot = this.ctlRes.ranked.length || 1;
      return GRADE_ORDER.map(g => ({ g, n: st.dist[g], w: st.dist[g] / tot * 100, c: '#' + GRADE_TONES[g][0] }));
    },
    ctlStatusClass(st) { return st === 'ناجح' ? 'bg-emerald-100 text-emerald-700' : ['دور ثان', 'باق للإعادة', 'دون المستوى', 'غائب'].includes(st) ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-500'; },
    ctlCellText(c) { return !c ? '—' : c.missing ? (c.raw === undefined || c.raw === '' ? '' : c.raw) || '…' : c.absent ? 'غ' : c.score; },

    /* ================= 1) المواد والدرجات وجدول الامتحانات ================= */
    /** مواد الإعداد: المحفوظة بترتيبها، وإن لم تُعد فالمقترحة (مواد خطة الحصص لفصول الصف، وإلا كل المواد) */
    ctlSetupList(grade, session) {
      const cfg = this.ctlCfgOf(grade, session);
      const saved = {}; cfg.subjects.forEach((x, i) => { saved[x.id] = Object.assign({ i }, x); });
      const cls = this.classes.filter(c => c.Grade === grade).map(c => c.ID);
      const taught = new Set(this.data.Assignments.filter(a => cls.includes(a.Class_ID)).map(a => a.Subject_ID));
      // الامتحان الآخر لو أُعد: نفس مواده وترتيبه ونهاياته
      const other = this.ctlCfgOf(grade, session === 'mid' ? 'final' : 'mid').subjects, base = other.length ? new Set(other.map(x => x.id)) : taught;
      return this.subjects.map(sb => {
        const s = saved[sb.ID], o = other.find(x => x.id === sb.ID);
        return { id: sb.ID, name: sb.Name, on: s ? true : !cfg.subjects.length && (!base.size || base.has(sb.ID)), max: s ? s.max : o ? o.max : 50, pass: s ? s.pass : o ? o.pass : 25, total: s ? s.total : o ? o.total : 1, date: s ? s.date || '' : '', time: s ? s.time || '' : '', i: s ? s.i : o ? 50 + other.indexOf(o) : 100 };
      }).sort((a, b) => a.i - b.i || (b.on - a.on) || a.name.localeCompare(b.name, 'ar'));
    },
    ctlSetupOpen() {
      const grade = this.cg, session = this.ctl.session === 'second' ? 'final' : this.ctl.session;
      this.ctlSetup = { grade, session, list: this.ctlSetupList(grade, session), combine: this.ctlCfgOf(grade, 'final').combine };
    },
    ctlSetupMove(i, d) { const l = this.ctlSetup.list, j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; },
    ctlSetupAll(on) { this.ctlSetup.list.forEach(x => { x.on = on; }); },
    async ctlSetupSave() {
      const f = this.ctlSetup;
      const list = f.list.filter(x => x.on).map(x => ({ id: x.id, max: this.num(x.max), pass: this.num(x.pass), total: x.total ? 1 : 0, date: x.date, time: x.time }));
      if (!list.length) return this.notify('اختر مادة واحدة على الأقل', 'error');
      const bad = list.find(x => !(x.max > 0) || x.pass < 0 || x.pass > x.max);
      if (bad) return this.notify('راجع درجات مادة "' + this.subjectName(bad.id) + '": الصغرى بين 0 والعظمى', 'error');
      const data = { Year: this.ctlYear, Session: f.session, Grade: f.grade, Subjects: list };
      if (f.session === 'final') data.Combine = !!f.combine;
      if (await this.run('saveControl', data, 'تم حفظ مواد ' + this.ctlSessionName(f.session) + ' — ' + f.grade)) this.ctlSetupOpen();
    },
    /** نسخ نفس المواد والدرجات لكل الصفوف (للصفوف التي لم تُعد بعد) */
    async ctlSetupCopyAll() {
      const f = this.ctlSetup;
      const list = f.list.filter(x => x.on).map(x => ({ id: x.id, max: this.num(x.max), pass: this.num(x.pass), total: x.total ? 1 : 0, date: '', time: '' }));
      const targets = this.grades.filter(g => g !== f.grade && !this.ctlCfgOf(g, f.session).subjects.length);
      if (!targets.length) return this.notify('كل الصفوف معدة بالفعل', 'error');
      this.confirmAction('تطبيق نفس المواد والدرجات على: ' + targets.join('، ') + '؟', async () => {
        for (const g of targets) if (!(await this.run('saveControl', { Year: this.ctlYear, Session: f.session, Grade: g, Subjects: list }))) return;
        this.notify('تم إعداد ' + targets.length + ' صف');
      });
    },

    /* ================= 2) اللجان وأرقام الجلوس ================= */
    ctlSeatDefaults() {
      const com = this.ctlCfg.com || {}, n = gradeRank(this.cg) || (this.grades.indexOf(this.cg) + 1);
      // أول رقم لجنة: بعد آخر لجنة في الصفوف الأخرى لنفس الامتحان
      const others = this.grades.filter(g => g !== this.cg).map(g => Object.values(this.ctlCfgOf(g, this.ctl.session).seats).reduce((m, v) => Math.max(m, v[1]), 0));
      this.seatF = {
        start: com.start || n * 1000 + (this.ctl.session === 'second' ? 801 : 1),
        size: com.size || 20, committeeStart: com.committeeStart || (Math.max(0, ...others) + 1), gender: com.gender || 'mixed', order: com.order || 'name'
      };
    },
    ctlRoomsOpen() { this.rooms = Object.assign({}, (this.ctlCfg.com || {}).rooms || {}); },
    /** يوزع الطلاب على اللجان ويعطي أرقام الجلوس (لا يحفظ) */
    ctlSeatPlan() {
      const f = this.seatF, size = Math.max(1, Math.floor(this.num(f.size)) || 20);
      const list = this.ctlRes.rows.map(r => r.s);
      const cn = s => (this.classById(s.Class_ID) ? this.className(s.Class_ID) : '');
      list.sort((a, b) => (f.order === 'class' ? cn(a).localeCompare(cn(b), 'ar', { numeric: true }) : 0) || this.byName(a, b));
      const gOf = s => this.studentGenderOf(s);
      let groups;
      if (f.gender === 'mixed') groups = [{ type: 'مشتركة', list }];
      else groups = [{ type: 'بنين', list: list.filter(s => gOf(s) === 'ذكر') }, { type: 'بنات', list: list.filter(s => gOf(s) === 'أنثى') }, { type: 'غير محدد النوع', list: list.filter(s => !gOf(s)) }];
      let seat = Math.floor(this.num(f.start)) || 1, com = Math.floor(this.num(f.committeeStart)) || 1;
      const seats = {}, types = {};
      groups.filter(g => g.list.length).forEach(g => {
        g.list.forEach((s, i) => { const c = com + Math.floor(i / size); seats[s.ID] = [seat++, c]; types[c] = g.type; });
        com += Math.ceil(g.list.length / size);
      });
      return { seats, types, size };
    },
    async ctlSeatRun() {
      if (!this.ctlRes.rows.length) return this.notify(this.ctl.session === 'second' ? 'لا يوجد طلاب دور ثان في هذا الصف' : 'لا يوجد طلاب في ' + this.cg, 'error');
      const plan = this.ctlSeatPlan(), f = this.seatF, had = this.ctlRes.stats.seated;
      const go = () => this.run('saveControl', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Seats: plan.seats,
        Committees: { start: this.num(f.start), size: plan.size, committeeStart: this.num(f.committeeStart), gender: f.gender, order: f.order, types: plan.types, rooms: this.rooms } },
        'تم توزيع ' + Object.keys(plan.seats).length + ' طالب على ' + Object.keys(plan.types).length + ' لجنة');
      if (had) this.confirmAction('إعادة توزيع أرقام الجلوس واللجان من جديد؟ الأرقام المطبوعة سابقاً ستتغير (الدرجات المرصودة لا تتأثر).', go);
      else await go();
    },
    /** إضافة الطلاب الجدد (بدون رقم جلوس) في آخر الأرقام بدون تغيير الموجود */
    async ctlSeatAddNew() {
      const cfg = this.ctlCfg, seats = Object.assign({}, cfg.seats), com = Object.assign({ types: {} }, cfg.com);
      const fresh = this.ctlRes.rows.filter(r => !r.seat).map(r => r.s).sort(this.byName);
      if (!fresh.length) return this.notify('كل الطلاب لهم أرقام جلوس');
      const size = Math.floor(this.num(com.size)) || 20, types = Object.assign({}, com.types || {});
      let seat = Math.max(0, ...Object.values(seats).map(v => v[0])) + 1;
      const count = {}; Object.values(seats).forEach(v => { count[v[1]] = (count[v[1]] || 0) + 1; });
      let maxCom = Math.max(this.num(com.committeeStart) - 1, ...Object.keys(count).map(Number));
      fresh.forEach(s => {
        const g = this.studentGenderOf(s), type = com.gender === 'mixed' || !com.gender ? 'مشتركة' : g === 'ذكر' ? 'بنين' : g === 'أنثى' ? 'بنات' : 'غير محدد النوع';
        let c = Object.keys(count).map(Number).sort((a, b) => b - a).find(k => count[k] < size && (types[k] || 'مشتركة') === type);
        if (!c) { c = ++maxCom; count[c] = 0; types[c] = type; }
        count[c]++; seats[s.ID] = [seat++, c];
      });
      com.types = types;
      await this.run('saveControl', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Seats: seats, Committees: com }, 'تمت إضافة ' + fresh.length + ' طالب جديد');
    },
    async ctlSaveRooms() {
      const com = Object.assign({}, this.ctlCfg.com, { rooms: Object.assign({}, this.rooms) });
      await this.run('saveControl', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Committees: com }, 'تم حفظ أماكن اللجان');
    },
    ctlClearSeats() {
      this.confirmAction('حذف أرقام الجلوس واللجان لـ ' + this.cg + '؟', () => this.run('saveControl', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Seats: {}, Committees: {} }, 'تم الحذف'));
    },
    /** اللجان المحفوظة: الرقم والنوع والمكان والطلاب */
    get ctlCommittees() {
      const cfg = this.ctlCfg, rows = this.ctlRes.rows.filter(r => r.seat), g = {};
      rows.forEach(r => { (g[r.com] = g[r.com] || []).push(r); });
      return Object.keys(g).map(Number).sort((a, b) => a - b).map(no => {
        const list = g[no].sort((a, b) => a.seat - b.seat);
        return { no, type: this.ctlComType(cfg, no, list), room: (cfg.com.rooms || {})[no] || '', list, from: list[0].seat, to: list[list.length - 1].seat };
      });
    },
    /** نوع اللجنة: المحفوظ، وإلا من نوع طلابها */
    ctlComType(cfg, no, list) {
      const t = ((cfg.com || {}).types || {})[no];
      if (t) return t;
      const gs = new Set(list.map(r => r.gender));
      return gs.size === 1 && gs.has('ذكر') ? 'بنين' : gs.size === 1 && gs.has('أنثى') ? 'بنات' : 'مشتركة';
    },
    get ctlSeatPreview() { const p = this.ctlSeatPlan(); return { n: Object.keys(p.seats).length, coms: Object.keys(p.types).length }; },

    /* ================= 3) الرصد ================= */
    ctlEntryOpen() {
      const key = this.ctlYear + '|' + this.ctl.session + '|' + this.cg;
      const sc = this.ctlScoresOf(this.ctl.session), map = {}, base = {};
      this.ctlSubjects.forEach(sb => {
        map[sb.id] = {}; base[sb.id] = {};
        this.ctlRes.rows.forEach(r => { if (!r.cells[sb.id]) return; const v = (sc[sb.id] || {})[r.id]; map[sb.id][r.id] = base[sb.id][r.id] = v === undefined ? '' : String(v); });
      });
      this.entry = { key, map, base };
      if (!this.ctlSubjects.some(x => x.id === this.ctl.subject)) this.ctl.subject = this.ctlSubjects[0] ? this.ctlSubjects[0].id : '';
    },
    get ctlEntryRows() {
      const sub = this.ctl.subject, q = this.ctl.q.trim().toLowerCase();
      return this.ctlRes.rows.filter(r => r.cells[sub] && this.entry.map[sub] && r.id in this.entry.map[sub] && (!this.ctl.cls || r.classId === this.ctl.cls) && (!q || String(r.name).toLowerCase().includes(q) || String(r.seat) === q || String(r.code) === q))
        .sort((a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar'));
    },
    /** قيمة خاطئة: ليست رقماً من 0 إلى النهاية العظمى ولا "غ" */
    ctlBad(sub, v) {
      v = String(v === undefined ? '' : v).trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
      if (v === '' || v === 'غ' || v === 'غائب') return false;
      const sb = this.ctlSubjects.find(x => x.id === sub), n = Number(v);
      return isNaN(n) || n < 0 || !sb || n > sb.max;
    },
    get ctlChanges() {
      const out = {}; let n = 0, bad = 0;
      Object.keys(this.entry.map).forEach(sub => Object.keys(this.entry.map[sub]).forEach(sid => {
        const v = String(this.entry.map[sub][sid]).trim();
        if (v === this.entry.base[sub][sid]) return;
        if (this.ctlBad(sub, v)) { bad++; return; }
        (out[sub] = out[sub] || {})[sid] = v.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
        n++;
      }));
      return { scores: out, n, bad };
    },
    get ctlSubjectProgress() {
      const m = this.entry.map;
      return this.ctlSubjects.map(sb => { const ids = Object.keys(m[sb.id] || {}); return { id: sb.id, name: sb.name, n: ids.length, done: ids.filter(i => String(m[sb.id][i]).trim() !== '').length }; });
    },
    ctlAbsent(sid) { const m = this.entry.map[this.ctl.subject]; if (m) m[sid] = m[sid] === 'غ' ? '' : 'غ'; },
    async ctlEntrySave() {
      const ch = this.ctlChanges;
      if (ch.bad) return this.notify('يوجد ' + ch.bad + ' درجة غير صحيحة (باللون الأحمر). صححها أولاً', 'error');
      if (!ch.n) return this.notify('لا توجد تعديلات');
      if (await this.run('saveControlScores', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Scores: ch.scores }, 'تم حفظ ' + ch.n + ' درجة')) { this.ctlEntryOpen(); this.ctl.upload = null; }
    },
    /** شيت Excel للرصد: كل المواد في ورقة واحدة بأرقام الجلوس، مع منع الدرجات الخاطئة */
    async ctlEntryTemplate() {
      if (!this.ctlSubjects.length) return this.notify('أعد المواد أولاً', 'error');
      const ExcelJS = await loadScriptOnce(EXCELJS_URL, 'ExcelJS');
      const T = CTL_THEME, subs = this.ctlSubjects, rows = this.ctlRes.rows.slice().sort((a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar'));
      const sc = this.ctlScoresOf(this.ctl.session);
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('رصد ' + this.cg.replace('الصف ', ''), { views: [{ rightToLeft: true }], pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
      const n = 4 + subs.length;
      ws.columns = [{ width: 12 }, { width: 12 }, { width: 32 }, { width: 10 }].concat(subs.map(sb => ({ width: Math.max(10, sb.name.length + 6) })));
      const band = (text, f, fill) => { const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, n); const c = r.getCell(1); c.font = Object.assign({ name: 'Arial', size: 11 }, f); c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + fill } }; r.height = 22; };
      band(this.schoolName, { bold: true, size: 14, color: { argb: 'FF' + T.ink } });
      band('شيت رصد ' + this.ctlTitle, { bold: true, size: 13, color: { argb: 'FFFFFFFF' } }, T.head);
      band('اكتب الدرجة رقماً أو "غ" للغائب. لا تغيّر أرقام الجلوس ولا عناوين المواد. بعد الملء: الكنترول ← الرصد ← رفع شيت Excel', { size: 10, color: { argb: 'FF475569' } }, T.soft);
      const hr = ws.addRow(['رقم الجلوس', 'الكود', 'اسم الطالب', 'الفصل'].concat(subs.map(sb => sb.name + ' (' + sb.max + ')')));
      hr.height = 30;
      hr.eachCell(c => { c.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + T.ink } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
      ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: hr.number, xSplit: 3 }];
      const thin = { style: 'thin', color: { argb: 'FF' + T.line } };
      rows.forEach((r, i) => {
        const vals = subs.map(sb => { if (!r.cells[sb.id]) return null; const v = (sc[sb.id] || {})[r.id]; return v === undefined ? null : v === 'غ' ? 'غ' : Number(v); });
        const row = ws.addRow([r.seat || '', String(r.code || ''), r.name, r.className].concat(vals));
        row.eachCell({ includeEmpty: true }, (c, j) => {
          c.border = { top: thin, left: thin, bottom: thin, right: thin };
          c.alignment = { horizontal: j === 3 ? 'right' : 'center', vertical: 'middle' };
          if (i % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + T.zebra } };
          if (j > 4) {
            const sb = subs[j - 5];
            if (!r.cells[sb.id]) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }; return; }
            const ref = c.address;
            c.dataValidation = { type: 'custom', allowBlank: true, showErrorMessage: true, errorTitle: 'درجة غير صحيحة', error: 'اكتب رقماً من 0 إلى ' + sb.max + ' أو غ', formulae: ['OR(' + ref + '="غ",AND(ISNUMBER(' + ref + '),' + ref + '>=0,' + ref + '<=' + sb.max + '))'] };
          } else c.font = { name: 'Arial', bold: j === 1 };
        });
      });
      const buf = await wb.xlsx.writeBuffer();
      this.saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ('شيت رصد ' + this.ctlTitle).replace(/[\\/:*?"<>|]/g, '-') + '.xlsx');
      this.notify('تم تنزيل شيت الرصد');
    },
    /** رفع شيت الرصد: يملأ الخانات (بدون حفظ) لتراجعها ثم تضغط حفظ */
    async ctlEntryUpload(ev) {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      let X, wb;
      try { X = await loadXlsx(); wb = X.read(await f.arrayBuffer(), { type: 'array' }); } catch (e) { return this.notify('تعذر قراءة الملف', 'error'); }
      const subs = this.ctlSubjects, K = v => headerKey(v);
      const subKey = {}; subs.forEach(sb => { subKey[K(sb.name)] = sb.id; });
      const bySeat = {}, byCode = {}, byName = {};
      this.ctlRes.rows.forEach(r => { if (r.seat) bySeat[String(r.seat)] = r; byCode[String(r.code)] = r; (byName[nameKey(r.name)] = byName[nameKey(r.name)] || []).push(r); });
      let filled = 0, unknown = 0, cols = 0;
      const bad = [];
      wb.SheetNames.forEach(n => {
        const aoa = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
        const h = aoa.findIndex(r => r.some(v => [K('رقم الجلوس'), K('الكود'), K('كود الطالب')].includes(K(v))));
        if (h < 0) return;
        const head = aoa[h].map(K);
        const ci = t => head.findIndex(v => t.includes(v));
        const seatC = ci([K('رقم الجلوس'), K('الجلوس')]), codeC = ci([K('الكود'), K('كود الطالب')]), nameC = ci([K('اسم الطالب'), K('الاسم')]);
        const subC = {}; head.forEach((v, j) => { const id = subKey[v] || subKey[K(String(aoa[h][j]).split('(')[0])]; if (id && subC[id] === undefined) subC[id] = j; });
        cols = Math.max(cols, Object.keys(subC).length);
        for (let i = h + 1; i < aoa.length; i++) {
          const row = aoa[i];
          if (!row.some(v => String(v).trim() !== '')) continue;
          const seat = seatC >= 0 ? String(row[seatC]).trim() : '', code = codeC >= 0 ? String(row[codeC]).trim() : '', name = nameC >= 0 ? String(row[nameC]).trim() : '';
          const r = (seat && bySeat[seat]) || (code && byCode[code]) || (name && byName[nameKey(name)] && byName[nameKey(name)].length === 1 ? byName[nameKey(name)][0] : null);
          if (!r) { if (Object.keys(subC).some(id => String(row[subC[id]]).trim() !== '')) unknown++; continue; }
          Object.keys(subC).forEach(id => {
            let v = String(row[subC[id]] === undefined ? '' : row[subC[id]]).trim();
            if (v === '' || !r.cells[id] || !this.entry.map[id]) return;
            if (v === 'غائب') v = 'غ';
            if (this.ctlBad(id, v)) { bad.push(r.name + ' — ' + this.subjectName(id) + ': ' + v); }
            this.entry.map[id][r.id] = v;
            filled++;
          });
        }
      });
      this.ctl.upload = { file: f.name, filled, unknown, bad, cols };
      if (!cols) this.notify('لم أجد أعمدة المواد في الملف. نزّل شيت الرصد من البرنامج واملأه', 'error');
      else this.notify('تمت تعبئة ' + filled + ' درجة من الملف — راجعها ثم اضغط حفظ' + (bad.length ? ' (' + bad.length + ' غير صحيحة)' : '') + (unknown ? ' — ' + unknown + ' صف لم يُعرف طالبه' : ''), bad.length || unknown ? 'error' : undefined);
    },

    /* ================= شيت الكنترول الكامل (Excel): كل الصفوف في ملف واحد — تنزيل، ملء، رفع بمراجعة ================= */
    /** بيانات كل صف للشيت: المواد (المحفوظة أو المقترحة) والطلاب واللجان */
    ctlBookData(session) {
      const second = session === 'second';
      return this.grades.map(g => {
        const cfg = this.ctlCfgOf(g, session), res = this.ctlResultOf(g, session), saved = this.ctlSubjectsOf(g, session);
        const suggested = !second && !saved.length;
        const rows = res.rows.slice().sort((a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar'));
        let subs = suggested ? this.ctlSetupList(g, session).filter(x => x.on).map(x => ({ id: x.id, name: x.name, max: this.num(x.max), pass: this.num(x.pass), total: x.total ? 1 : 0, date: x.date || '', time: x.time || '' })) : saved;
        // الدور الثاني: المواد التي يرصد فيها طالب واحد على الأقل
        if (second) subs = subs.filter(sb => rows.some(r => r.cells[sb.id]));
        const com = cfg.com || {}, by = {};
        rows.forEach(r => { if (r.com) (by[r.com] = by[r.com] || []).push(r); });
        Object.keys(Object.assign({}, com.rooms, com.types)).forEach(no => { if (Number(no) > 0 && !by[no]) by[no] = []; });
        const committees = Object.keys(by).map(Number).sort((a, b) => a - b).map(no => {
          const seats = by[no].map(r => r.seat).sort((a, b) => a - b);
          return { no, type: this.ctlComType(cfg, no, by[no]), room: (com.rooms || {})[no] || '', from: seats[0] || null, to: seats[seats.length - 1] || null, n: seats.length };
        });
        return { g, cfg, res, rows, subs, suggested: suggested && subs.length > 0, committees, locked: cfg.locked, combine: this.ctlCfgOf(g, 'final').combine };
      });
    },
    /** تنزيل شيت الكنترول الكامل للامتحان المختار: تعليمات، الصفوف، المواد، اللجان، وورقة رصد لكل صف */
    async ctlBookExport() {
      const session = this.ctl.session, second = session === 'second', fin = session === 'final', year = this.ctlYear;
      const data = this.ctlBookData(session).filter(d => !second || d.rows.length);
      if (!data.length) return this.notify(second ? 'لا يوجد طلاب دور ثان في نتيجة آخر العام' : 'لا توجد صفوف دراسية', 'error');
      const ExcelJS = await loadScriptOnce(EXCELJS_URL, 'ExcelJS');
      const T = CTL_THEME, B = CTL_BOOK, wb = new ExcelJS.Workbook();
      wb.calcProperties.fullCalcOnLoad = true;
      const C = c => ({ argb: 'FF' + c }), solid = c => ({ type: 'pattern', pattern: 'solid', fgColor: C(c) });
      const thin = { style: 'thin', color: C(T.line) }, box = { top: thin, left: thin, bottom: thin, right: thin };
      const F = o => Object.assign({ name: 'Arial', size: 10 }, o || {});
      const head = this.ctlSessionName(session) + ' — العام الدراسي ' + year;
      const sheet = (name, tab, widths) => {
        const ws = wb.addWorksheet(name, { properties: { tabColor: C(tab) }, views: [{ rightToLeft: true }], pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
        ws.columns = widths.map(width => ({ width }));
        return ws;
      };
      const band = (ws, n, text, font, fill, h) => {
        const r = ws.addRow([text]); if (n > 1) ws.mergeCells(r.number, 1, r.number, n);
        const c = r.getCell(1); c.font = F(font); c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl', wrapText: true }; if (fill) c.fill = solid(fill);
        r.height = h || 22; return r;
      };
      const title = (ws, n, text) => { band(ws, n, this.schoolName, { bold: true, size: 14, color: C(T.ink) }); band(ws, n, text, { bold: true, size: 13, color: C('FFFFFF') }, T.head, 26); };
      const header = (ws, vals) => {
        const r = ws.addRow(vals); r.height = 30;
        r.eachCell(c => { c.font = F({ bold: true, color: C('FFFFFF') }); c.fill = solid(T.ink); c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl', wrapText: true }; c.border = box; });
        return r;
      };
      // الخانات القابلة للتعديل بيضاء، والباقي رمادي فاتح للقراءة فقط
      const paint = (r, n, edit, i) => {
        for (let j = 1; j <= n; j++) { const c = r.getCell(j); c.border = box; c.font = F(edit.includes(j) ? {} : { color: C('475569') }); c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' }; c.fill = solid(edit.includes(j) ? (i % 2 ? T.zebra : 'FFFFFF') : 'F1F5F9'); }
      };
      const valid = (ws, range, v) => ws.dataValidations.add(range, Object.assign({ allowBlank: true, showErrorMessage: true, errorTitle: 'قيمة غير صحيحة' }, v));
      // القوائم المنسدلة من ورقة مخفية (لا حد لطولها)
      const grades = this.grades, subNames = this.subjects.map(s => s.Name);
      const ref = (col, n) => "'" + B.meta + "'!$" + col + '$3:$' + col + '$' + (2 + Math.max(1, n));
      const L = { g: ref('D', grades.length), s: ref('E', subNames.length), yn: ref('F', 2), t: ref('G', CTL_COM_TYPES.length) };
      const list = (ws, range, f, error) => valid(ws, range, { type: 'list', formulae: [f], error });

      /* التعليمات */
      const info = sheet(B.info, T.accent, [22, 100]);
      title(info, 2, 'شيت الكنترول الكامل — ' + head);
      info.addRow([]);
      [['الامتحان', this.ctlSessionName(session)], ['العام الدراسي', year], ['تاريخ التنزيل', this.today()], ['الصفوف', data.map(d => d.g).join('، ')]].forEach(kv => {
        const r = info.addRow(kv);
        [1, 2].forEach(j => { const c = r.getCell(j); c.border = box; c.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl', wrapText: true }; c.font = F(j === 1 ? { bold: true, color: C(T.ink) } : { bold: true }); });
        r.getCell(1).fill = solid(T.soft);
      });
      info.addRow([]);
      band(info, 2, 'طريقة الاستخدام', { bold: true, size: 12, color: C(T.ink) }, T.soft);
      [
        '1) ورقة «' + B.grades + '»: ملخص كل صف' + (fin ? '، وعمود «مجموع الترمين» (نعم / لا): نتيجة آخر العام = درجة نصف العام + آخر العام في كل مادة.' : '.'),
        second ? '2) مواد الدور الثاني ونهاياتها هي مواد امتحان آخر العام (تُعدّل من شيت آخر العام أو من البرنامج).'
          : '2) ورقة «' + B.subs + '»: سطر لكل مادة في كل صف: النهاية العظمى والصغرى، وهل تضاف للمجموع، وتاريخ ووقت الامتحان. لإضافة مادة أضف سطراً، ولحذفها احذف سطرها. الصف الذي ليس له أي سطر يبقى كما هو. السطور الصفراء مواد مقترحة لصف لم تُعد مواده بعد.',
        '3) ورقة «' + B.coms + '»: نوع كل لجنة ومكانها. للجنة جديدة أضف سطراً برقمها وصفها.',
        '4) ورقة لكل صف: رقم الجلوس ورقم اللجنة لكل طالب، ودرجات المواد. اكتب الدرجة رقماً أو «غ» للغائب.' + (second ? ' الخانات الرمادية مواد نجح فيها الطالب ولا تُرصد.' : '') + (fin ? ' في الصفوف بمجموع الترمين اكتب درجة آخر العام فقط.' : ''),
        '5) الخانة الفاضية لا تمسح أي بيانات محفوظة (درجة أو رقم جلوس). لمسح درجة امسحها من البرنامج.',
        '6) لا تغيّر عمود «الكود» ولا أسماء الأوراق. الطالب يُعرف بكوده، وترتيب السطور حر.',
        '7) بعد الملء: الكنترول ← لوحة الكنترول ← «شيت الكنترول الكامل» ← رفع الشيت. يظهر ملخص التغييرات والأخطاء للمراجعة قبل الحفظ.',
        '8) الصفوف المعتمدة نتيجتها لا تتعدل إلا بعد إلغاء الاعتماد.'
      ].forEach(t => { const r = info.addRow([t]); info.mergeCells(r.number, 1, r.number, 2); const c = r.getCell(1); c.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl', wrapText: true }; c.font = F({ size: 11 }); r.height = Math.max(22, Math.ceil(t.length / 95) * 18); });

      /* الصفوف */
      const gn = fin ? 7 : 6, gw = sheet(B.grades, '0EA5E9', [20, 10, 10, 12, 12, 16].concat(fin ? [16] : []));
      title(gw, gn, 'الصفوف — ' + head);
      const gh = header(gw, ['الصف الدراسي', 'الطلاب', 'المواد', 'برقم جلوس', 'نسبة الرصد', 'الحالة'].concat(fin ? ['مجموع الترمين'] : []));
      data.forEach((d, i) => {
        const st = d.res.stats;
        const r = gw.addRow([d.g, st.students, d.subs.length, st.seated, d.res.subs.length ? st.entry + '%' : '—', d.locked ? 'معتمدة' : d.suggested ? 'مواد مقترحة' : '—'].concat(fin ? [d.combine ? 'نعم' : 'لا'] : []));
        paint(r, gn, fin ? [7] : [], i);
        r.getCell(1).font = F({ bold: true });
      });
      if (fin && data.length) list(gw, 'G' + (gh.number + 1) + ':G' + (gh.number + data.length), L.yn, 'اختر نعم أو لا');
      gw.views = [{ rightToLeft: true, state: 'frozen', ySplit: gh.number }];

      /* المواد والدرجات وجدول الامتحانات */
      const subRow = {};
      if (!second) {
        const sw = sheet(B.subs, '8B5CF6', [18, 24, 13, 13, 13, 15, 14, 36]);
        title(sw, 8, 'المواد والدرجات وجدول الامتحانات — ' + head);
        const sh = header(sw, ['الصف الدراسي', 'المادة', 'النهاية العظمى', 'النهاية الصغرى', 'تضاف للمجموع', 'تاريخ الامتحان', 'وقت الامتحان', 'ملاحظة']);
        let i = 0;
        data.forEach(d => d.subs.forEach(sb => {
          const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sb.date || '');
          const r = sw.addRow([d.g, sb.name, sb.max, sb.pass, sb.total ? 'نعم' : 'لا', dm ? new Date(Date.UTC(+dm[1], +dm[2] - 1, +dm[3])) : sb.date || null, sb.time || null,
            d.locked ? 'النتيجة معتمدة' : d.suggested ? 'مقترحة — احذف السطر لو المادة ليست في الامتحان' : null]);
          paint(r, 8, [1, 2, 3, 4, 5, 6, 7], i++);
          if (d.suggested) for (let j = 1; j <= 7; j++) r.getCell(j).fill = solid(T.goldBg);
          r.getCell(2).font = F({ bold: true });
          r.getCell(6).numFmt = 'yyyy-mm-dd';
          (subRow[d.g] = subRow[d.g] || {})[sb.id] = r.number;
        }));
        const a = sh.number + 1, b = sh.number + i + 300;
        list(sw, 'A' + a + ':A' + b, L.g, 'اختر صفاً من القائمة');
        list(sw, 'B' + a + ':B' + b, L.s, 'اختر مادة من القائمة (المادة الجديدة تضاف أولاً من الإدارة ← المواد)');
        valid(sw, 'C' + a + ':C' + b, { type: 'decimal', operator: 'between', formulae: [0.01, 1000], error: 'النهاية العظمى رقم من 1 إلى 1000' });
        valid(sw, 'D' + a + ':D' + b, { type: 'custom', formulae: ['AND(ISNUMBER(D' + a + '),D' + a + '>=0,D' + a + '<=C' + a + ')'], error: 'النهاية الصغرى من 0 إلى النهاية العظمى' });
        list(sw, 'E' + a + ':E' + b, L.yn, 'اختر نعم أو لا');
        sw.views = [{ rightToLeft: true, state: 'frozen', ySplit: sh.number }];
      }

      /* اللجان */
      const cw = sheet(B.coms, 'F59E0B', [12, 18, 18, 30, 12, 12, 10]);
      title(cw, 7, 'اللجان وأماكنها — ' + head);
      const ch = header(cw, ['رقم اللجنة', 'الصف الدراسي', 'النوع', 'المكان', 'من رقم', 'إلى رقم', 'العدد']);
      let ci = 0;
      data.forEach(d => d.committees.forEach(c => { const r = cw.addRow([c.no, d.g, c.type, c.room || null, c.from, c.to, c.n]); paint(r, 7, [3, 4], ci++); r.getCell(1).font = F({ bold: true }); }));
      {
        const a = ch.number + 1, b = ch.number + ci + 200;
        valid(cw, 'A' + a + ':A' + b, { type: 'whole', operator: 'greaterThanOrEqual', formulae: [1], error: 'رقم اللجنة رقم صحيح من 1' });
        list(cw, 'B' + a + ':B' + b, L.g, 'اختر صفاً من القائمة');
        list(cw, 'C' + a + ':C' + b, L.t, 'اختر النوع من القائمة');
      }
      cw.views = [{ rightToLeft: true, state: 'frozen', ySplit: ch.number }];

      /* ورقة رصد لكل صف */
      const used = new Set(Object.values(B)), sheetOf = {}, sc = this.ctlScoresOf(session);
      data.forEach(d => {
        let nm = d.g.replace(/[\\/?*[\]:]/g, '-').replace(/^'+|'+$/g, '').slice(0, 31) || 'صف';
        for (let k = 2; used.has(nm); k++) nm = d.g.slice(0, 26) + ' (' + k + ')';
        used.add(nm); sheetOf[d.g] = nm;
        const subs = d.subs, n = 5 + subs.length;
        const ws = sheet(nm, d.locked ? T.pass : T.accent, [11, 10, 10, 30, 12].concat(subs.map(sb => Math.max(9, String(sb.name).length + 4))));
        title(ws, n, d.g + ' — ' + head + (d.locked ? ' (معتمدة — لا تُعدّل)' : ''));
        band(ws, n, 'اكتب الدرجة رقماً أو «غ» للغائب • الخانة الفاضية لا تمسح درجة محفوظة • لا تغيّر عمود الكود' + (second ? ' • الخانات الرمادية لا تُرصد' : ''), { size: 10, color: C('475569') }, T.soft);
        header(ws, ['رقم الجلوس', 'رقم اللجنة', 'الكود', 'اسم الطالب', 'الفصل'].concat(subs.map(sb => sb.name)));
        // النهاية العظمى والصغرى مربوطة بورقة المواد: تعديلها هناك يغيّر التحقق هنا
        const lim = (label, key, col) => {
          const r = ws.addRow([label]); ws.mergeCells(r.number, 1, r.number, 5);
          subs.forEach((sb, j) => { const at = (subRow[d.g] || {})[sb.id]; r.getCell(6 + j).value = at ? { formula: "'" + B.subs + "'!$" + col + '$' + at, result: sb[key] } : sb[key]; });
          for (let j = 1; j <= n; j++) { const c = r.getCell(j); c.font = F({ bold: true, color: C(T.head) }); c.fill = solid(T.soft); c.border = box; c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' }; }
          return r;
        };
        const maxR = lim('النهاية العظمى', 'max', 'C'), passR = lim('النهاية الصغرى', 'pass', 'D');
        const top = passR.number + 1, last = top + d.rows.length - 1;
        // الدور الثاني: الطالب يُرصد في مواد رسوبه فقط
        const can = (row, sb) => !second || !!row.cells[sb.id];
        d.rows.forEach((row, i) => {
          const vals = subs.map(sb => { if (!can(row, sb)) return null; const v = (sc[sb.id] || {})[row.id]; return v === undefined || v === '' ? null : v === 'غ' ? 'غ' : Number(v); });
          const r = ws.addRow([row.seat || null, row.com || null, String(row.code || ''), row.name, row.className].concat(vals));
          paint(r, n, [1, 2].concat(subs.map((sb, j) => 6 + j)), i);
          r.getCell(4).alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
          r.getCell(4).font = F({ bold: true });
          subs.forEach((sb, j) => { if (!can(row, sb)) r.getCell(6 + j).fill = solid('CBD5E1'); });
        });
        if (d.rows.length) {
          valid(ws, 'A' + top + ':A' + last, { type: 'whole', operator: 'greaterThanOrEqual', formulae: [1], error: 'رقم الجلوس رقم صحيح من 1' });
          valid(ws, 'B' + top + ':B' + last, { type: 'whole', operator: 'greaterThanOrEqual', formulae: [1], error: 'رقم اللجنة رقم صحيح من 1' });
          subs.forEach((sb, j) => {
            const col = ws.getColumn(6 + j).letter;
            // كل مدى متصل (يُرصد / لا يُرصد) له تحقق واحد معادلته نسبية لأول خانة فيه
            for (let s = 0; s < d.rows.length;) {
              const ok = can(d.rows[s], sb); let e = s;
              while (e + 1 < d.rows.length && can(d.rows[e + 1], sb) === ok) e++;
              const c0 = col + (top + s), rng = c0 + ':' + col + (top + e);
              valid(ws, rng, ok ? { type: 'custom', formulae: ['OR(' + c0 + '="غ",' + c0 + '="غائب",AND(ISNUMBER(' + c0 + '),' + c0 + '>=0,' + c0 + '<=' + col + '$' + maxR.number + '))'], errorTitle: 'درجة غير صحيحة', error: 'اكتب رقماً من 0 إلى النهاية العظمى أو «غ» للغائب' }
                : { type: 'custom', formulae: ['LEN(' + c0 + ')=0'], errorTitle: 'لا يُرصد', error: 'الطالب ليس له دور ثان في هذه المادة' });
              s = e + 1;
            }
            // الدرجة الأقل من النهاية الصغرى بالأحمر (ليس مع مجموع الترمين: النجاح على المجموع)
            if (!(fin && d.combine)) ws.addConditionalFormatting({ ref: col + top + ':' + col + last, rules: [{ type: 'expression', priority: 1, formulae: ['AND(ISNUMBER(' + col + top + '),' + col + top + '<' + col + '$' + passR.number + ')'], style: { font: { color: C(T.fail), bold: true } } }] });
          });
        }
        ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: passR.number, xSplit: 4 }];
      });

      /* بيانات التعريف (مخفية): العام والامتحان وأوراق الصفوف والقوائم */
      const mw = wb.addWorksheet(B.meta);
      mw.state = 'hidden';
      mw.addRow(['CTLFULL', 1, year, session]);
      mw.addRow(['الورقة', 'الصف الدراسي', null, 'الصفوف', 'المواد', 'نعم/لا', 'نوع اللجنة']);
      for (let i = 0, n = Math.max(data.length, grades.length, subNames.length, CTL_COM_TYPES.length); i < n; i++) {
        mw.addRow([data[i] ? sheetOf[data[i].g] : null, data[i] ? data[i].g : null, null, grades[i] || null, subNames[i] || null, ['نعم', 'لا'][i] || null, CTL_COM_TYPES[i] || null]);
      }
      const buf = await wb.xlsx.writeBuffer();
      this.saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ('شيت الكنترول الكامل - ' + this.ctlSessionName(session) + ' - ' + year).replace(/[\\/:*?"<>|]/g, '-') + '.xlsx');
      this.notify('تم تنزيل شيت الكنترول الكامل (' + data.length + ' صف)');
    },
    /** رفع شيت الكنترول الكامل: يقرأ كل الأوراق ويعرض ملخص التغييرات للمراجعة (لا يحفظ شيئاً) */
    async ctlBookImport(ev) {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      let X, wb, plan;
      try { X = await loadXlsx(); wb = X.read(await f.arrayBuffer(), { type: 'array' }); } catch (e) { return this.notify('تعذر قراءة الملف', 'error'); }
      try { plan = this.ctlBookPlan(this.ctlBookRead(X, wb)); } catch (e) { return this.notify(e.message || 'تعذر قراءة الملف', 'error'); }
      this.ctlBook = Object.assign({ show: true, file: f.name, busy: false, stopped: '' }, plan);
    },
    /** قراءة أوراق الشيت كما هي (بدون مقارنة بالمحفوظ) */
    ctlBookRead(X, wb) {
      const K = headerKey, B = CTL_BOOK;
      const cell = (r, j) => (j >= 0 && r[j] !== undefined && r[j] !== null ? r[j] : '');
      const digits = v => String(v === undefined || v === null ? '' : v).trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
      const memo = {}, aoa = n => memo[n] || (memo[n] = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
      const out = { errors: [], warnings: [], grades: {}, coms: [] };
      // الخطأ المرتبط بصف يستبعد هذا الصف فقط، والعام يمنع الحفظ كله
      const err = (m, g) => out.errors.push({ m, g: g || '' }), warn = m => out.warnings.push(m);
      // بيانات التعريف: العام والامتحان وأوراق الصفوف
      const metaName = wb.SheetNames.find(n => { const c = wb.Sheets[n] && wb.Sheets[n].A1; return !!c && String(c.v).trim() === 'CTLFULL'; });
      const meta = metaName ? aoa(metaName) : null;
      out.year = meta ? String(cell(meta[0], 2)).trim() : this.ctlYear;
      out.session = meta ? String(cell(meta[0], 3)).trim() : this.ctl.session;
      if (!CTL_SESS.some(x => x.id === out.session)) throw new Error('الامتحان في الملف غير معروف — نزّل الشيت من البرنامج');
      if (out.year !== this.ctlYear) throw new Error('الملف للعام الدراسي ' + out.year + ' والعام الحالي ' + this.ctlYear + ' — نزّل شيتاً جديداً');
      if (!meta) warn('الملف ليس من تنزيل البرنامج — اعتبرته شيت ' + this.ctlSessionName(out.session));
      const session = out.session;
      // مطابقة الصف والمادة بالاسم (مع تجاهل الهمزات والمسافات و"ال")
      const gKey = {}; this.grades.forEach(g => { gKey[nameKey(g)] = g; });
      const gradeOf = v => {
        const s = String(v === undefined || v === null ? '' : v).trim();
        if (!s) return '';
        if (gKey[nameKey(s)]) return gKey[nameKey(s)];
        const l = /^\d+$/.test(digits(s)) ? this.grades.filter(g => gradeRank(g) === +digits(s)) : [];
        return l.length === 1 ? l[0] : null;
      };
      const subFns = [x => String(x).trim(), x => K(x), x => subjectKey(String(x).split('(')[0])], subMaps = [{}, {}, {}];
      this.data.Subjects.forEach(sb => subFns.forEach((fn, i) => { const k = fn(sb.Name); if (k) subMaps[i][k] = subMaps[i][k] && subMaps[i][k] !== sb.ID ? '?' : sb.ID; }));
      const subOf = v => { const s = String(v === undefined || v === null ? '' : v).trim(); if (!s) return ''; for (let i = 0; i < 3; i++) { const id = subMaps[i][subFns[i](s)]; if (id && id !== '?') return id; } return null; };
      const num = v => { if (typeof v === 'number') return v; const s = digits(v).replace(/[٫,]/g, '.'); return s === '' ? null : Number(s); };
      const yes = v => { const s = nameKey(v); return ['نعم', 'ايوه', 'yes', 'y', 'true', '1', '✓', '✔'].includes(s) ? 1 : ['لا', 'no', 'n', 'false', '0', '×', '✗'].includes(s) ? 0 : null; };
      const iso = (y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d)); return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null; };
      const dateOf = v => {
        if (v === '' || v === null || v === undefined) return '';
        if (typeof v === 'number') return v > 0 && v < 2958466 ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : null;
        const s = digits(v); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
        if (m) return iso(m[1], m[2], m[3]);
        m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
        return m ? iso(m[3], m[2], m[1]) : null;
      };
      const timeOf = v => { if (typeof v === 'number' && v > 0 && v < 1) { const t = Math.round(v * 1440); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); } return String(v === undefined || v === null ? '' : v).trim().slice(0, 40); };
      const sheetOf = name => wb.SheetNames.find(n => K(n) === K(name));
      const headAt = (a, need) => a.findIndex(r => need.every(t => r.some(v => K(v) === K(t))));
      const col = (row, names) => row.findIndex(v => names.some(t => K(v) === K(t)));
      const G = g => out.grades[g] = out.grades[g] || { subs: null, combine: undefined, rows: [], sheet: '' };

      // الصفوف: مجموع الترمين (آخر العام فقط)
      const gs = session === 'final' && sheetOf(B.grades);
      if (gs) {
        const a = aoa(gs), h = headAt(a, ['الصف الدراسي', 'مجموع الترمين']);
        if (h >= 0) {
          const cg = col(a[h], ['الصف الدراسي']), cc = col(a[h], ['مجموع الترمين']);
          for (let i = h + 1; i < a.length; i++) {
            const gv = String(cell(a[i], cg)).trim(), v = String(cell(a[i], cc)).trim();
            if (!gv || !v) continue;
            const g = gradeOf(gv), y = yes(v);
            if (!g) err(B.grades + ' سطر ' + (i + 1) + ': صف غير معروف «' + gv + '»');
            else if (y === null) err(B.grades + ' سطر ' + (i + 1) + ': «مجموع الترمين» اكتب نعم أو لا', g);
            else G(g).combine = !!y;
          }
        }
      }
      // المواد: سطر لكل مادة في كل صف (الصف الذي ليس له سطور يبقى كما هو)
      const ss = session !== 'second' && sheetOf(B.subs);
      if (ss) {
        const a = aoa(ss), h = headAt(a, ['الصف الدراسي', 'المادة', 'النهاية العظمى']);
        if (h < 0) err('ورقة «' + ss + '»: لم أجد عناوين الأعمدة (الصف الدراسي، المادة، النهاية العظمى)');
        else {
          const r0 = a[h], c = { g: col(r0, ['الصف الدراسي']), s: col(r0, ['المادة']), max: col(r0, ['النهاية العظمى']), pass: col(r0, ['النهاية الصغرى']), total: col(r0, ['تضاف للمجموع']), date: col(r0, ['تاريخ الامتحان']), time: col(r0, ['وقت الامتحان']) };
          for (let i = h + 1; i < a.length; i++) {
            const r = a[i], at = B.subs + ' سطر ' + (i + 1) + ': ', gv = String(cell(r, c.g)).trim(), sv = String(cell(r, c.s)).trim();
            if (!gv && !sv) continue;
            const g = gradeOf(gv), id = subOf(sv);
            if (!g) { err(at + (gv ? 'صف غير معروف «' + gv + '»' : 'اكتب الصف الدراسي')); continue; }
            if (!id) { err(at + (sv ? 'مادة غير موجودة «' + sv + '» — أضفها أولاً من الإدارة ← المواد' : 'اكتب اسم المادة'), g); continue; }
            const list = G(g).subs = G(g).subs || [];
            if (list.some(x => x.id === id)) { err(at + 'المادة «' + sv + '» مكررة في ' + g, g); continue; }
            const max = num(cell(r, c.max)), pass = num(cell(r, c.pass));
            if (!(max > 0) || max > 1000) { err(at + 'النهاية العظمى لـ «' + sv + '» غير صحيحة', g); continue; }
            if (pass === null || !(pass >= 0) || pass > max) { err(at + 'النهاية الصغرى لـ «' + sv + '» من 0 إلى ' + max, g); continue; }
            const tv = String(cell(r, c.total)).trim(), total = tv === '' ? 1 : yes(tv);
            if (total === null) { err(at + '«تضاف للمجموع» اكتب نعم أو لا', g); continue; }
            const date = dateOf(cell(r, c.date));
            if (date === null) { err(at + 'تاريخ غير مفهوم «' + cell(r, c.date) + '» — اكتبه مثل 2027-01-15', g); continue; }
            list.push({ id, max, pass, total, date, time: timeOf(cell(r, c.time)) });
          }
        }
      }
      // اللجان: النوع والمكان
      const cs = sheetOf(B.coms);
      if (cs) {
        const a = aoa(cs), h = headAt(a, ['رقم اللجنة']);
        if (h >= 0) {
          const r0 = a[h], c = { no: col(r0, ['رقم اللجنة']), g: col(r0, ['الصف الدراسي']), type: col(r0, ['النوع']), room: col(r0, ['المكان']) };
          for (let i = h + 1; i < a.length; i++) {
            const r = a[i], nv = digits(cell(r, c.no));
            if (!nv) continue;
            const at = B.coms + ' سطر ' + (i + 1) + ': ', no = Number(nv), gv = String(cell(r, c.g)).trim(), g = gradeOf(gv);
            if (g === null) { err(at + 'صف غير معروف «' + gv + '»'); continue; }
            if (!Number.isInteger(no) || no < 1) { err(at + 'رقم لجنة غير صحيح «' + nv + '»', g); continue; }
            const type = c.type >= 0 ? String(cell(r, c.type)).trim() : '';
            if (type && !CTL_COM_TYPES.includes(type)) { err(at + 'النوع: ' + CTL_COM_TYPES.join(' أو '), g); continue; }
            out.coms.push({ no, g, type, room: c.room >= 0 ? String(cell(r, c.room)).trim().slice(0, 80) : undefined, at });
          }
        }
      }
      // أوراق الصفوف: أرقام الجلوس والدرجات
      const map = {};
      if (meta) meta.slice(2).forEach(r => {
        const n = String(cell(r, 0)).trim(), g = String(cell(r, 1)).trim();
        if (!n || !g) return;
        if (!this.grades.includes(g)) warn('الصف «' + g + '» غير موجود الآن في البرنامج — تم تجاهل ورقته');
        else if (wb.Sheets[n]) map[n] = g;
      });
      wb.SheetNames.forEach(n => { if (!map[n] && n !== metaName && !Object.values(B).some(x => K(x) === K(n))) { const g = gradeOf(n); if (g) map[n] = g; } });
      Object.keys(map).forEach(n => {
        const g = map[n], p = G(g);
        if (p.sheet) return err('الصف ' + g + ' له أكثر من ورقة («' + p.sheet + '» و«' + n + '»)', g);
        p.sheet = n;
        const a = aoa(n), h = a.findIndex(r => r.some(v => K(v) === K('الكود')));
        if (h < 0) return err('ورقة «' + n + '»: لم أجد عمود «الكود»', g);
        const r0 = a[h], c = { seat: col(r0, ['رقم الجلوس']), com: col(r0, ['رقم اللجنة']), code: col(r0, ['الكود']), name: col(r0, ['اسم الطالب']) };
        const fixed = new Set(Object.values(c).concat(col(r0, ['الفصل']))), subC = {};
        r0.forEach((v, j) => {
          if (fixed.has(j) || String(v).trim() === '') return;
          const id = subOf(v);
          if (!id) return;
          if (subC[id] !== undefined) err('ورقة «' + n + '»: عمود المادة «' + v + '» مكرر', g);
          else subC[id] = j;
        });
        for (let i = h + 1; i < a.length; i++) {
          const r = a[i], lbl = String(cell(r, 0)).trim();
          if (lbl === 'النهاية العظمى' || lbl === 'النهاية الصغرى' || !r.some(v => String(v).trim() !== '')) continue;
          const vals = {};
          Object.keys(subC).forEach(id => { const v = cell(r, subC[id]); if (String(v).trim() !== '') vals[id] = v; });
          p.rows.push({ line: i + 1, code: digits(cell(r, c.code)), name: String(cell(r, c.name)).trim(), seat: digits(cell(r, c.seat)), com: digits(cell(r, c.com)), vals });
        }
      });
      if (!meta && !Object.keys(map).length && !ss && !cs && !gs) throw new Error('الملف ليس شيت الكنترول الكامل — نزّله من البرنامج أولاً');
      return out;
    },
    /** مقارنة الشيت بالمحفوظ: التغييرات لكل صف، والأخطاء التي تمنع الحفظ */
    ctlBookPlan(inp) {
      const session = inp.session, second = session === 'second', errors = inp.errors.slice(), warnings = inp.warnings.slice();
      const err = (m, g) => errors.push({ m, g: g || '' }), warn = m => warnings.push(m);
      const sc = this.ctlScoresOf(session), name = id => this.subjectName(id);
      const stById = {}, stGrade = {}, byCode = {};
      this.data.Students.forEach(s => { stById[s.ID] = s; stGrade[s.ID] = this.studentGrade(s); if (String(s.Code || '').trim()) byCode[nameKey(s.Code)] = s; });
      const norm = x => [x.id, +x.max, +x.pass, x.total ? 1 : 0, x.date || '', x.time || ''].join('|');
      // 1) الطلاب: المطابقة بالكود (أو بالاسم لو الكود فاضي) وأرقام الجلوس الجديدة
      const W = {};
      this.grades.forEach(g => {
        const p = inp.grades[g] || { subs: null, rows: [], sheet: '' }, R = this.ctlResultOf(g, session), cur = this.ctlCfgOf(g, session);
        const w = W[g] = { g, p, R, cur, seats: Object.assign({}, cur.seats), moved: [], vals: [], coms: [] };
        Object.keys(w.seats).forEach(id => { if (!stById[id]) delete w.seats[id]; });   // طالب محذوف من البرنامج
        const inR = {}, byNm = {};
        R.rows.forEach(r => { inR[r.id] = r; (byNm[nameKey(r.name)] = byNm[nameKey(r.name)] || []).push(r); });
        const seen = {};
        p.rows.forEach(x => {
          const at = p.sheet + ' سطر ' + x.line + ': ', s = x.code ? byCode[nameKey(x.code)] : null;
          let r = s ? inR[s.ID] : null;
          if (!x.code && x.name) { const l = byNm[nameKey(x.name)]; r = l && l.length === 1 ? l[0] : null; }
          if (!r) {
            if (x.seat || x.com || Object.keys(x.vals).length) warn(at + (x.name || x.code) + ' — ' + (!s ? (x.code ? 'كود غير موجود' : 'اسم غير معروف أو مكرر') : stGrade[s.ID] !== g ? 'ليس في ' + g : second ? 'ليس من طلاب الدور الثاني' : 'ليس طالباً حالياً') + ' (تم تجاهل السطر)');
            return;
          }
          if (seen[r.id]) return err(at + r.name + ' مكرر في الورقة', g);
          seen[r.id] = 1;
          if (x.seat !== '' || x.com !== '') {
            const seat = x.seat === '' ? r.seat : Number(x.seat), com = x.com === '' ? r.com : Number(x.com);
            if (x.seat !== '' && !(Number.isInteger(seat) && seat > 0)) err(at + r.name + ': رقم جلوس غير صحيح «' + x.seat + '»', g);
            else if (x.com !== '' && !(Number.isInteger(com) && com > 0)) err(at + r.name + ': رقم لجنة غير صحيح «' + x.com + '»', g);
            else if (!seat || !com) err(at + r.name + ': اكتب رقم الجلوس ورقم اللجنة معاً', g);
            else if (seat !== r.seat || com !== r.com) { w.seats[r.id] = [seat, com]; w.moved.push(r.id); }
          }
          Object.keys(x.vals).forEach(id => w.vals.push({ id, r, v: x.vals[id], at }));
        });
        if (w.moved.length) {
          const used = {};
          Object.keys(w.seats).forEach(id => { const k = w.seats[id][0]; (used[k] = used[k] || []).push(id); });
          Object.keys(used).filter(k => used[k].length > 1).forEach(k => err('رقم الجلوس ' + k + ' مكرر (' + used[k].map(id => (stById[id] || { Name: id }).Name).join('، ') + ')', g));
        }
      });
      // رقم جلوس مستخدم في صف آخر لنفس الامتحان (تنبيه)
      const seatG = {};
      Object.values(W).forEach(w => Object.values(w.seats).forEach(v => { (seatG[v[0]] = seatG[v[0]] || new Set()).add(w.g); }));
      Object.values(W).forEach(w => w.moved.forEach(id => { const k = w.seats[id][0]; if (seatG[k].size > 1) warn(w.g + ': رقم الجلوس ' + k + ' مستخدم أيضاً في ' + [...seatG[k]].filter(x => x !== w.g).join('، ')); }));
      // 2) اللجان: صف اللجنة من عمود الصف، وإلا من أرقام الجلوس
      inp.coms.forEach(x => {
        let g = x.g;
        if (!g) {
          const l = this.grades.filter(k => Object.values(W[k].seats).some(v => v[1] === x.no));
          if (l.length !== 1) return err(x.at + (l.length ? 'رقم اللجنة ' + x.no + ' في أكثر من صف — اكتب الصف الدراسي' : 'اكتب الصف الدراسي للجنة ' + x.no));
          g = l[0];
        }
        W[g].coms.push(x);
      });
      // 3) لكل صف: المواد، مجموع الترمين، اللجان، الدرجات
      const out = [];
      this.grades.forEach(g => {
        const w = W[g], p = w.p, cur = w.cur, oldSubs = this.ctlSubjectsOf(g, session);
        const subs = !second && p.subs ? p.subs : null, newSubs = subs || oldSubs;
        const same = !subs || subs.map(norm).join('~') === oldSubs.map(norm).join('~');
        const add = subs ? subs.filter(x => !oldSubs.some(o => o.id === x.id)).map(x => name(x.id)) : [];
        const del = subs ? oldSubs.filter(o => !subs.some(x => x.id === o.id)) : [];
        const edit = subs ? subs.filter(x => { const o = oldSubs.find(y => y.id === x.id); return o && norm(o) !== norm(x); }).map(x => name(x.id)) : [];
        del.forEach(o => { const n = Object.keys(sc[o.id] || {}).filter(id => stGrade[id] === g).length; if (n) warn(g + ': حذف مادة «' + o.name + '» — لها ' + n + ' درجة مرصودة لن تظهر في النتيجة'); });
        const combine = session === 'final' && p.combine !== undefined && p.combine !== this.ctlCfgOf(g, 'final').combine ? p.combine : undefined;
        // اللجان: المكان (الفاضي يمسحه) والنوع (الفاضي = بدون تغيير)
        const com = JSON.parse(JSON.stringify(cur.com || {})), rooms = com.rooms = Object.assign({}, com.rooms), types = com.types = Object.assign({}, com.types), seenCom = {};
        let roomN = 0;
        w.coms.forEach(x => {
          if (seenCom[x.no]) return err(x.at + 'اللجنة ' + x.no + ' مكررة لـ ' + g, g);
          seenCom[x.no] = 1;
          let ch = false;
          if (x.room !== undefined && x.room !== (rooms[x.no] || '')) { if (x.room) rooms[x.no] = x.room; else delete rooms[x.no]; ch = true; }
          if (x.type && x.type !== this.ctlComType(cur, x.no, w.R.rows.filter(r => r.com === x.no))) { types[x.no] = x.type; ch = true; }
          if (ch) roomN++;
        });
        // الدرجات: تُراجع على النهاية العظمى الجديدة، والفاضي لا يغيّر شيئاً
        const subBy = {}; newSubs.forEach(x => { subBy[x.id] = x; });
        const scores = {}, ignored = {};
        let scoreN = 0;
        w.vals.forEach(({ id, r, v, at }) => {
          const sb = subBy[id];
          if (!sb) { ignored[id] = 1; return; }
          if (second && !r.cells[id]) return err(at + r.name + ' ليس له دور ثان في «' + name(id) + '»', g);
          let val = String(v).trim();
          const n = typeof v === 'number' ? v : Number(val.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[٫,]/g, '.'));
          if (val === 'غ' || val === 'غائب') val = 'غ';
          else if (!isNaN(n)) val = Math.round(n * 100) / 100;
          const old = (sc[id] || {})[r.id];
          if (old !== undefined && String(old) === String(val)) return;
          if (val !== 'غ' && (isNaN(n) || n < 0 || n > sb.max)) return err(at + r.name + ' — ' + name(id) + ': «' + String(v).trim() + '» (من 0 إلى ' + sb.max + ' أو غ)', g);
          (scores[id] = scores[id] || {})[r.id] = val;
          scoreN++;
        });
        Object.keys(ignored).forEach(id => warn((p.sheet || g) + ': عمود «' + name(id) + '» ليس من مواد ' + g + ' — تم تجاهل درجاته'));
        // لا تقل النهاية العظمى الجديدة عن درجات محفوظة (بعد تعديلات الشيت)
        if (subs) subs.forEach(x => [session].concat(session === 'final' ? ['second'] : []).forEach(ss => {
          const sv = this.ctlScoresOf(ss)[x.id] || {};
          const over = Object.keys(sv).filter(id => {
            if (stGrade[id] !== g) return false;
            const v = ss === session && scores[x.id] && scores[x.id][id] !== undefined ? scores[x.id][id] : sv[id];
            return v !== 'غ' && v !== '' && Number(v) > x.max;
          }).length;
          if (over) err('النهاية العظمى الجديدة لـ «' + name(x.id) + '» (' + x.max + ') أقل من ' + over + ' درجة محفوظة' + (ss === 'second' ? ' في الدور الثاني' : '') + ' — عدّل الدرجات في الشيت أو ارفع النهاية', g);
        }));
        const changed = !same || combine !== undefined || w.moved.length || roomN || scoreN;
        // صف لم يُعد ومواده في الشيت هي المقترحة كما نزلت وبدون أي تعديل آخر: لا يُحفظ إلا لو اختاره المستخدم
        const onlySuggested = !!subs && !oldSubs.length && combine === undefined && !w.moved.length && !roomN && !scoreN
          && subs.map(norm).join('~') === this.ctlSetupList(g, session).filter(x => x.on).map(x => norm({ id: x.id, max: this.num(x.max), pass: this.num(x.pass), total: x.total, date: x.date, time: x.time })).join('~');
        if (changed && cur.locked) err('النتيجة معتمدة — ألغِ الاعتماد أولاً لتعديلها', g);
        const ge = errors.filter(e => e.g === g).map(e => e.m);
        if (!changed && !ge.length) return;
        // ترتيب الحفظ: درجات المواد التي قلّت نهايتها أولاً (صحيحة على النهاية القديمة)، ثم الإعداد، ثم باقي الدرجات
        const lowered = new Set(subs ? subs.filter(x => { const o = oldSubs.find(y => y.id === x.id); return o && x.max < o.max; }).map(x => x.id) : []);
        const phase1 = {}, phase3 = {};
        Object.keys(scores).forEach(id => { (lowered.has(id) ? phase1 : phase3)[id] = scores[id]; });
        const ctl = {};
        if (!same) ctl.Subjects = subs;
        if (combine !== undefined) ctl.Combine = combine;
        if (w.moved.length) ctl.Seats = w.seats;
        if (roomN) ctl.Committees = com;
        out.push({ g, add, del: del.map(o => o.name), edit, order: !same && !add.length && !del.length && !edit.length, combine, seats: w.moved.length, rooms: roomN, scores: scoreN, ctl, phase1, phase3,
          errors: ge, on: !ge.length && !onlySuggested, saved: false, suggested: !!subs && !oldSubs.length, onlySuggested });
      });
      // أخطاء لا تخص صفاً بعينه تمنع الحفظ كله
      return { session, year: inp.year, grades: out, errors: errors.filter(e => !e.g).map(e => e.m), warnings };
    },
    /** الصفوف التي ستُحفظ (المختارة بدون أخطاء) */
    get ctlBookReady() { return this.ctlBook.grades.filter(x => x.on && !x.errors.length && !x.saved); },
    get ctlBookSum() {
      const l = this.ctlBook.grades.filter(x => x.on && !x.errors.length);
      return { grades: l.length, scores: l.reduce((a, x) => a + x.scores, 0), seats: l.reduce((a, x) => a + x.seats, 0), rooms: l.reduce((a, x) => a + x.rooms, 0), errors: this.ctlBook.errors.length + this.ctlBook.grades.reduce((a, x) => a + x.errors.length, 0) };
    },
    /** حفظ كل التغييرات صفاً صفاً (يتوقف عند أول خطأ، والصفوف المحفوظة تُعلَّم) */
    async ctlBookSave() {
      const B = this.ctlBook, list = this.ctlBookReady;
      if (B.busy || B.errors.length || !list.length) return;
      B.busy = true; B.stopped = '';
      let n = 0;
      for (const x of list) {
        const args = { Year: B.year, Session: B.session, Grade: x.g };
        const ok = (!Object.keys(x.phase1).length || await this.run('saveControlScores', Object.assign({ Scores: x.phase1 }, args)))
          && (!Object.keys(x.ctl).length || await this.run('saveControl', Object.assign({}, x.ctl, args)))
          && (!Object.keys(x.phase3).length || await this.run('saveControlScores', Object.assign({ Scores: x.phase3 }, args)));
        if (!ok) { B.busy = false; B.stopped = x.g; return; }
        x.saved = true; n++;
      }
      B.busy = false; B.show = false;
      this.ctlSetSession(B.session);
      this.notify('تم حفظ شيت الكنترول: ' + n + ' صف');
    },

    /* ================= 4) الاعتماد ================= */
    ctlLock(on) {
      const msg = on ? 'اعتماد نتيجة ' + this.ctlTitle + '؟ بعد الاعتماد لا يمكن تعديل الدرجات أو أرقام الجلوس إلا بإلغاء الاعتماد.' : 'إلغاء اعتماد النتيجة للسماح بالتعديل؟';
      this.confirmAction(msg, () => this.run('saveControl', { Year: this.ctlYear, Session: this.ctl.session, Grade: this.cg, Locked: !!on }, on ? 'تم اعتماد النتيجة' : 'تم إلغاء الاعتماد'));
    },

    /* ================= 5) الكشوف (Excel / PDF / طباعة من نفس التعريف) ================= */
    ctlSub() { return this.ctlSessionName() + ' — ' + this.cg + ' — العام الدراسي ' + this.ctlYear; },
    reportSpec(kind) {
      const R = this.ctlRes, sub = this.ctlSub(), subs = R.subs, e = x => (x === undefined || x === null ? '' : x);
      const gradeCell = g => ({ v: g, tone: g ? 'g:' + g : '' });
      const bySeat = (a, b) => (a.seat || 1e9) - (b.seat || 1e9) || String(a.name).localeCompare(String(b.name), 'ar');
      const second = R.session === 'second';
      if (kind === 'result') {
        const cols = [{ h: 'رقم الجلوس', w: 10 }, { h: 'اسم الطالب', w: 30, left: 1 }, { h: 'الفصل', w: 9 }];
        if (second) cols.push({ h: 'مواد الدور الثاني', w: 30, left: 1 });
        else subs.forEach(sb => cols.push({ h: sb.name + ' (' + (R.rows.find(r => r.cells[sb.id]) || { cells: { [sb.id]: sb } }).cells[sb.id].max + ')' + (sb.total ? '' : ' *'), w: Math.max(9, Math.min(16, sb.name.length + 5)) }));
        cols.push({ h: 'المجموع', w: 12 }, { h: 'النسبة %', w: 9 }, { h: 'التقدير', w: 10 }, { h: 'الترتيب', w: 8 }, { h: 'الحالة', w: 12 });
        const rows = this.ctlRows.map(r => {
          const cells = [{ v: e(r.seat) || '—', tone: 'bold' }, { v: r.name }, { v: r.className }];
          if (second) cells.push({ v: r.subs.map(id => this.subjectName(id) + ': ' + this.ctlCellText(r.cells[id])).join(' ، ') });
          else subs.forEach(sb => { const c = r.cells[sb.id]; cells.push(c ? { v: this.ctlCellText(c), tone: c.fail ? 'fail' : '' } : { v: '—' }); });
          cells.push({ v: r.max ? r.total + ' / ' + r.max : '—' }, { v: r.pct === null ? '—' : r.pct, tone: r.pct === null ? '' : 'bold' }, gradeCell(r.grade), { v: r.rank || '—', tone: r.rank && r.rank <= 3 ? 'top' : '' },
            { v: r.status, tone: r.status === R.okLabel ? 'pass' : r.status === R.badLabel || r.status === 'غائب' ? 'fail' : '' });
          return cells;
        });
        const st = R.stats;
        return { kind, file: 'شيت النتيجة', title: 'شيت نتيجة ' + this.ctlSessionName(), sub, landscape: true, sheets: [{ name: 'شيت النتيجة', cols, rows,
          extra: subs.some(x => !x.total) ? '* مادة لا تضاف للمجموع (يلزم النجاح فيها)' : '',
          summary: [['عدد الطلاب', st.students], ['اكتملت نتيجتهم', st.done], [R.okLabel, st.pass], [R.badLabel, st.fail], ['نسبة النجاح', st.rate + '%'], ['المتوسط العام', st.avg + '%']] }], signs: ['رئيس الكنترول', 'المراجع', 'مدير المدرسة'] };
      }
      if (kind === 'top') {
        const cols = [{ h: 'الترتيب', w: 9 }, { h: 'اسم الطالب', w: 32, left: 1 }, { h: 'رقم الجلوس', w: 11 }, { h: 'الفصل', w: 10 }, { h: 'المجموع', w: 13 }, { h: 'النسبة %', w: 10 }, { h: 'التقدير', w: 11 }];
        const rows = this.ctlTop.map(r => [{ v: (this.medal(r.rank) ? this.medal(r.rank) + ' ' : '') + r.rank, tone: r.rank <= 3 ? 'top' : '' }, { v: r.name, tone: r.rank <= 3 ? 'bold' : '' }, { v: e(r.seat) }, { v: r.className }, { v: r.total + ' / ' + r.max }, { v: r.pct, tone: 'bold' }, gradeCell(r.grade)]);
        return { kind, file: 'كشف الأوائل', title: 'كشف أوائل ' + this.ctlSessionName(), sub, sheets: [{ name: 'الأوائل', cols, rows }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'fail') {
        const cols = [{ h: 'م', w: 6 }, { h: 'رقم الجلوس', w: 10 }, { h: 'اسم الطالب', w: 30, left: 1 }, { h: 'الفصل', w: 9 }, { h: 'المادة', w: 16 }, { h: 'الدرجة', w: 9 }, { h: 'النهاية الصغرى', w: 12 }, { h: 'النهاية العظمى', w: 12 }];
        const rows = this.ctlFails.map((x, i) => [{ v: i + 1 }, { v: e(x.r.seat) }, { v: x.r.name }, { v: x.r.className }, { v: x.sub, tone: 'bold' }, { v: this.ctlCellText(x.c), tone: 'fail' }, { v: x.c.pass }, { v: x.c.max }]);
        return { kind, file: 'كشف الراسبين', title: (R.session === 'final' ? 'كشف طلاب الدور الثاني — ' : 'كشف الراسبين — ') + this.ctlSessionName(), sub, sheets: [{ name: 'الراسبون', cols, rows, summary: [['عدد الطلاب', this.ctlFailStudents], ['عدد المواد', rows.length]] }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'stats') {
        const st = R.stats;
        const c1 = [{ h: 'الفصل', w: 10 }, { h: 'العدد', w: 8 }, { h: 'اكتملت', w: 9 }, { h: R.okLabel, w: 8 }, { h: R.badLabel, w: 10 }, { h: 'نسبة النجاح', w: 11 }, { h: 'المتوسط %', w: 10 }].concat(GRADE_ORDER.map(g => ({ h: g, w: 9 }))).concat([{ h: 'الأول', w: 26, left: 1 }]);
        const rows1 = st.byClass.map(c => [{ v: c.name, tone: 'bold' }, { v: c.n }, { v: c.res }, { v: c.pass, tone: 'pass' }, { v: c.fail, tone: c.fail ? 'fail' : '' }, { v: c.rate + '%', tone: 'bold' }, { v: c.avg }].concat(GRADE_ORDER.map(g => ({ v: c.dist[g], tone: 'g:' + g }))).concat([{ v: c.top }]));
        rows1.push([{ v: 'الإجمالي', tone: 'total' }, { v: st.students, tone: 'total' }, { v: st.done, tone: 'total' }, { v: st.pass, tone: 'total' }, { v: st.fail, tone: 'total' }, { v: st.rate + '%', tone: 'total' }, { v: st.avg, tone: 'total' }].concat(GRADE_ORDER.map(g => ({ v: st.dist[g], tone: 'total' }))).concat([{ v: '', tone: 'total' }]));
        const c2 = [{ h: 'المادة', w: 18, left: 1 }, { h: 'العظمى', w: 8 }, { h: 'الصغرى', w: 8 }, { h: 'الطلاب', w: 8 }, { h: 'المتوسط %', w: 10 }, { h: 'نسبة النجاح', w: 11 }, { h: 'راسبون', w: 9 }, { h: 'غائبون', w: 9 }];
        const rows2 = st.bySubject.map(x => [{ v: x.name, tone: 'bold' }, { v: x.max }, { v: x.pass }, { v: x.n }, { v: x.avg }, { v: x.rate + '%', tone: x.rate < 50 ? 'fail' : 'pass' }, { v: x.fails, tone: x.fails ? 'fail' : '' }, { v: x.absent }]);
        return { kind, file: 'إحصائية النتيجة', title: 'إحصائية نتيجة ' + this.ctlSessionName(), sub, landscape: true, sheets: [{ name: 'حسب الفصول', title: 'الإحصائية حسب الفصول', cols: c1, rows: rows1 }, { name: 'حسب المواد', title: 'الإحصائية حسب المواد', cols: c2, rows: rows2 }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'absent') {
        const cols = [{ h: 'م', w: 6 }, { h: 'المادة', w: 16 }, { h: 'رقم الجلوس', w: 10 }, { h: 'اسم الطالب', w: 30, left: 1 }, { h: 'الفصل', w: 9 }, { h: 'اللجنة', w: 8 }];
        const out = [];
        subs.forEach(sb => R.rows.filter(r => r.cells[sb.id] && r.cells[sb.id].raw === 'غ').sort(bySeat).forEach(r => out.push([{ v: out.length + 1 }, { v: sb.name, tone: 'bold' }, { v: e(r.seat) }, { v: r.name }, { v: r.className }, { v: e(r.com) }])));
        return { kind, file: 'كشف الغياب', title: 'كشف الغياب في ' + this.ctlSessionName(), sub, sheets: [{ name: 'الغياب', cols, rows: out, summary: [['حالات الغياب', out.length]] }], signs: ['رئيس الكنترول'] };
      }
      if (kind === 'entry') {
        const cols = [{ h: 'المادة', w: 18, left: 1 }, { h: 'الطلاب', w: 9 }, { h: 'المرصود', w: 9 }, { h: 'المتبقي', w: 9 }, { h: 'الإنجاز', w: 9 }, { h: 'المتوسط %', w: 10 }];
        const rows = R.stats.bySubject.map(x => { const p = x.n ? Math.round(x.entered / x.n * 100) : 0; return [{ v: x.name, tone: 'bold' }, { v: x.n }, { v: x.entered }, { v: x.n - x.entered, tone: x.n - x.entered ? 'fail' : '' }, { v: p + '%', tone: p >= 100 ? 'pass' : 'fail' }, { v: x.entered ? x.avg : '—' }]; });
        return { kind, file: 'متابعة الرصد', title: 'متابعة رصد ' + this.ctlSessionName(), sub, sheets: [{ name: 'متابعة الرصد', cols, rows, summary: [['نسبة الرصد', R.stats.entry + '%'], ['درجات متبقية', R.stats.missing]] }] };
      }
      if (kind === 'blank') {
        const cols = [{ h: 'م', w: 6 }, { h: 'رقم الجلوس', w: 11 }, { h: 'اسم الطالب', w: 32, left: 1 }, { h: 'الفصل', w: 9 }, { h: 'الدرجة', w: 10 }, { h: 'الدرجة بالحروف', w: 20 }, { h: 'ملاحظات', w: 14 }];
        return { kind, file: 'كشوف رصد الدرجات', title: 'كشف رصد درجات', sub, pageEach: true, signs: ['المصحح', 'المراجع', 'رئيس الكنترول'],
          sheets: subs.map(sb => ({ name: sb.name, title: 'كشف رصد درجات مادة ' + sb.name, extra: 'النهاية العظمى: ' + sb.max + '   النهاية الصغرى: ' + sb.pass,
            cols, rows: R.rows.filter(r => r.cells[sb.id]).sort(bySeat).map((r, i) => { const c = r.cells[sb.id]; return [{ v: i + 1 }, { v: e(r.seat) }, { v: r.name }, { v: r.className }, { v: c.raw === undefined ? '' : c.raw, tone: c.fail ? 'fail' : '' }, { v: '' }, { v: '' }]; }) })) };
      }
      if (kind === 'committees') {
        const short = subs.length <= 9;
        const cols = [{ h: 'م', w: 5 }, { h: 'رقم الجلوس', w: 10 }, { h: 'اسم الطالب', w: 30, left: 1 }, { h: 'الفصل', w: 8 }].concat(short ? subs.map(sb => ({ h: sb.name, w: Math.max(8, sb.name.length + 2) })) : [{ h: 'توقيع الطالب', w: 18 }]);
        return { kind, file: 'كشوف اللجان', title: 'كشف لجنة', sub, landscape: short && subs.length > 4, pageEach: true, signs: ['الملاحظ الأول', 'الملاحظ الثاني', 'رئيس اللجنة'],
          sheets: this.ctlCommittees.map(c => ({ name: 'لجنة ' + c.no, title: 'كشف لجنة رقم ' + c.no + (c.type !== 'مشتركة' ? ' (' + c.type + ')' : ''),
            extra: 'المكان: ' + (c.room || '..............') + '   —   أرقام الجلوس من ' + c.from + ' إلى ' + c.to + '   —   العدد: ' + c.list.length + (short ? '   —   توقيع الطالب تحت كل مادة' : ''),
            cols, rows: c.list.map((r, i) => [{ v: i + 1 }, { v: r.seat, tone: 'bold' }, { v: r.name }, { v: r.className }].concat(short ? subs.map(() => ({ v: '' })) : [{ v: '' }])) })) };
      }
      if (kind === 'seats') {
        const cols = [{ h: 'م', w: 6 }, { h: 'اسم الطالب', w: 32, left: 1 }, { h: 'رقم الجلوس', w: 12 }, { h: 'رقم اللجنة', w: 10 }, { h: 'مكان اللجنة', w: 18 }];
        const rooms = (R.cfg.com || {}).rooms || {};
        const byClass = {}; R.rows.filter(r => r.seat).forEach(r => { (byClass[r.className] = byClass[r.className] || []).push(r); });
        return { kind, file: 'أرقام الجلوس', title: 'أرقام الجلوس', sub, pageEach: true,
          sheets: Object.keys(byClass).sort((a, b) => a.localeCompare(b, 'ar', { numeric: true })).map(cn => ({ name: 'فصل ' + cn, title: 'أرقام الجلوس — فصل ' + cn, cols,
            rows: byClass[cn].sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')).map((r, i) => [{ v: i + 1 }, { v: r.name }, { v: r.seat, tone: 'bold' }, { v: r.com }, { v: rooms[r.com] || '' }]) })) };
      }
      if (kind === 'comSummary') {
        const cols = [{ h: 'رقم اللجنة', w: 10 }, { h: 'النوع', w: 12 }, { h: 'المكان', w: 22, left: 1 }, { h: 'من رقم', w: 11 }, { h: 'إلى رقم', w: 11 }, { h: 'العدد', w: 9 }];
        const list = this.ctlCommittees;
        const rows = list.map(c => [{ v: c.no, tone: 'bold' }, { v: c.type }, { v: c.room || '' }, { v: c.from }, { v: c.to }, { v: c.list.length }]);
        return { kind, file: 'بيان اللجان', title: 'بيان توزيع اللجان', sub, sheets: [{ name: 'اللجان', cols, rows, summary: [['عدد اللجان', list.length], ['عدد الطلاب', list.reduce((a, c) => a + c.list.length, 0)]] }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'timetable') {
        const cols = [{ h: 'اليوم', w: 11 }, { h: 'التاريخ', w: 12 }, { h: 'المادة', w: 20, left: 1 }, { h: 'الوقت', w: 16 }, { h: 'النهاية العظمى', w: 12 }, { h: 'النهاية الصغرى', w: 12 }];
        const list = subs.slice().sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
        const day = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return ''; const t = new Date(d + 'T12:00:00'); return AR_DAYS[t.getDay()]; };
        const rows = list.map(sb => [{ v: day(sb.date), tone: 'bold' }, { v: sb.date || '' }, { v: sb.name, tone: 'bold' }, { v: sb.time || '' }, { v: sb.max }, { v: sb.pass }]);
        return { kind, file: 'جدول الامتحانات', title: 'جدول ' + this.ctlSessionName(), sub, sheets: [{ name: 'جدول الامتحانات', cols, rows }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      return null;
    },
    async ctlExport(kind, fmt) {
      if (this.ctl.busy) return;
      const spec = this.reportSpec(kind);
      if (!spec || !spec.sheets.length || spec.sheets.every(sh => !sh.rows.length)) {
        if (fmt === 'xlsx') return this.xpOpen(null, ((spec && spec.file) || 'ملف Excel') + '.xlsx', spec ? this.reportHtml(spec) : '');
        return this.notify('لا توجد بيانات لهذا الكشف', 'error');
      }
      this.ctl.busy = kind + ':' + fmt;
      try {
        if (fmt === 'xlsx') await this.exportExcel(spec);
        else if (fmt === 'pdf') await this.exportPdf(spec);
        else this.printHtml(spec.title, this.reportHtml(spec), spec.landscape);
      } catch (e) {
        this.notify((e && e.message) || 'تعذر التصدير', 'error');
      } finally { this.ctl.busy = ''; }
    },
    ctlFileName(spec, ext) { return (spec.file + ' - ' + this.ctlSessionName() + ' - ' + this.cg + ' - ' + this.ctlYear).replace(/[\\/:*?"<>|]/g, '-') + '.' + ext; },

    /* ================= 6) الشهادات وبطاقات الجلوس ================= */
    /** طباعة بخطوط عربية جميلة (تنتظر تحميل الخطوط) */
    ctlPrintDoc(title, body, landscape) {
      openPrint(title, `${CTL_FONTS}<style>@page{size:${landscape ? 'A4 landscape' : 'A4'};margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font-family:Cairo,Tahoma,Arial,sans-serif;color:#1e1b4b}</style>`, body);
    },
    /** الطلاب المختارون للشهادات: كل الصف أو فصل */
    get ctlCertRows() { return this.ctlRes.rows.filter(r => r.complete && (!this.ctl.cls || r.classId === this.ctl.cls)).sort((a, b) => String(a.className).localeCompare(String(b.className), 'ar', { numeric: true }) || String(a.name).localeCompare(String(b.name), 'ar')); },
    /** kind: result (حسب حالة كل طالب) / pass (الناجحون فقط) / honor (شهادات تفوق للأوائل) / notice (إشعارات الراسبين) */
    ctlCerts(kind, rows) {
      const R = this.ctlRes;
      let list = rows || this.ctlCertRows;
      if (kind === 'pass') list = list.filter(r => r.status === R.okLabel);
      if (kind === 'honor') list = this.ctlTop.filter(r => !this.ctl.cls || r.classId === this.ctl.cls);
      if (kind === 'notice') list = list.filter(r => r.status !== R.okLabel);
      if (!list.length) return this.notify('لا يوجد طلاب لهذه الشهادات', 'error');
      const pages = list.map(r => (kind === 'honor' ? this.ctlHonorPage(r) : kind === 'notice' ? this.ctlNoticePage(r) : r.status === R.okLabel || R.session === 'mid' ? this.ctlCertPage(r) : this.ctlNoticePage(r))).join('');
      this.ctlPrintDoc(kind === 'honor' ? 'شهادات التفوق' : 'شهادات ' + this.ctlSessionName(), this.ctlCertCss() + pages, kind === 'honor');
    },
    ctlCertCss() {
      const st = this.ctl.certStyle;
      const pal = st === 'green' ? ['#064e3b', '#0f766e', '#b7791f', '#ecfdf5'] : st === 'navy' ? ['#0f172a', '#1e3a8a', '#b45309', '#eff6ff'] : ['#3b0764', '#4c1d95', '#b7791f', '#faf5ff'];
      const [ink, main, gold, soft] = pal;
      return `<style>
        .cp{width:210mm;height:297mm;padding:9mm;page-break-after:always;position:relative;overflow:hidden;background:#fff}.cp:last-child{page-break-after:auto}
        .cp.l{width:297mm;height:210mm}
        .fr{position:absolute;inset:9mm;border:3px solid ${main};border-radius:4mm;box-shadow:inset 0 0 0 2.2mm #fff,inset 0 0 0 2.8mm ${gold}}
        .fr::before{content:'';position:absolute;inset:4.5mm;border:1px dashed ${gold};border-radius:2.5mm}
        .co{position:absolute;width:20mm;height:20mm;border:3px solid ${gold};border-radius:50%;background:radial-gradient(circle,${gold} 0 18%,#fff 19% 34%,${main} 35% 44%,#fff 45%)}
        .co.a{top:5mm;right:5mm}.co.b{top:5mm;left:5mm}.co.c{bottom:5mm;right:5mm}.co.d{bottom:5mm;left:5mm}
        .wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Amiri,serif;font-size:120px;font-weight:700;color:${main};opacity:.04;transform:rotate(-24deg)}
        .in{position:relative;height:100%;padding:13mm 15mm;display:flex;flex-direction:column}
        .hd{display:flex;justify-content:space-between;align-items:flex-start;font-size:12.5px;font-weight:700;color:${ink};line-height:1.7}
        .hd .yr{text-align:left}
        .tt{text-align:center;margin-top:3mm}
        .tt h1{font-family:Amiri,serif;font-size:44px;margin:0;color:${main};line-height:1.25;text-shadow:0 1px 0 #fff}
        .tt .rb{display:inline-block;margin-top:1.5mm;background:linear-gradient(90deg,${main},${ink});color:#fff;padding:1.5mm 9mm;border-radius:999px;font-weight:900;font-size:13.5px;box-shadow:0 0 0 1.2mm ${soft},0 0 0 1.6mm ${gold}}
        .tx{margin-top:6mm;font-size:16px;line-height:2.2;text-align:center;font-weight:700;color:#1f2937}
        .tx b.nm{font-family:Amiri,serif;font-size:27px;color:${main};padding:0 2mm;border-bottom:2px dotted ${gold}}
        .tx b{color:${ink}}
        table.sc{width:100%;border-collapse:separate;border-spacing:0;margin-top:5mm;font-size:13px;border:1.5px solid ${main};border-radius:3mm;overflow:hidden}
        .sc th{background:${main};color:#fff;padding:2mm;font-weight:900}.sc td{padding:1.6mm;text-align:center;border-top:1px solid #e5e7eb;font-weight:700}
        .sc tr:nth-child(even) td{background:${soft}}.sc td.s{text-align:right;padding-right:4mm}.sc td.f{color:#b91c1c}.sc td.ok{color:#047857}
        .sm{display:flex;gap:3mm;margin-top:5mm}.sm div{flex:1;text-align:center;border:1.5px solid ${gold};border-radius:3mm;padding:2mm;background:${soft}}
        .sm small{display:block;font-size:11px;color:#6b7280;font-weight:700}.sm b{font-size:20px;color:${main}}
        .sg{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:13px;font-weight:900;color:${ink}}
        .sg>div{text-align:center;width:27%}.sg span{display:block;border-bottom:1.5px dotted #6b7280;height:11mm}
        .st{width:25mm!important;height:25mm;border:2px dashed ${gold};border-radius:50%;display:flex;align-items:center;justify-content:center;color:${gold};font-size:11px}
        .ft{text-align:center;font-size:10px;color:#9ca3af;margin-top:3mm}
        .hn .tx{font-size:20px;line-height:2.1;margin-top:5mm}.hn .tx b.nm{font-size:38px}
        .hn .rk{margin:3mm auto 6mm;width:28mm;height:28mm;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff7d6,${gold});display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-weight:900;box-shadow:0 0 0 2mm #fff,0 0 0 2.8mm ${gold}}
        .hn .rk b{font-size:30px;line-height:1}.hn .st{width:21mm!important;height:21mm}.hn .rk small{font-size:12px}
        .nt .tx{text-align:right;font-size:15px}
      </style>`;
    },
    ctlCertHead(r) {
      const e = x => this.escape(x), gov = this.govLine;
      return `<div class="hd"><div>${gov ? e(gov).split(' — ').join('<br>') + '<br>' : ''}${e(this.schoolName)}</div><div class="yr">العام الدراسي<br>${e(this.ctlYear)}${r && r.seat ? '<br>رقم الجلوس: ' + e(r.seat) : ''}</div></div>`;
    },
    ctlSigns(extra) {
      const p = this.principalName;
      return `<div class="sg"><div>رئيس الكنترول<span></span></div><div class="st">خاتم المدرسة</div><div>مدير المدرسة<span>${p ? this.escape(p) : ''}</span></div></div>${extra || ''}`;
    },
    ctlScoreTable(r, only) {
      const e = x => this.escape(x), ids = only || r.subs;
      const rows = ids.map(id => { const c = r.cells[id], sb = this.ctlRes.subs.find(x => x.id === id) || {};
        return `<tr><td class="s">${e(this.subjectName(id))}${sb.total === 0 ? ' *' : ''}</td><td>${c.max}</td><td>${c.pass}</td><td class="${c.fail ? 'f' : 'ok'}">${e(this.ctlCellText(c))}</td><td class="${c.fail ? 'f' : 'ok'}">${c.missing ? '' : c.fail ? (c.absent ? 'غائب' : 'دون الصغرى') : this.gradeLabel(c.max ? c.score / c.max * 100 : 0)}</td></tr>`; }).join('');
      return `<table class="sc"><tr><th style="text-align:right;padding-right:4mm">المادة</th><th>النهاية العظمى</th><th>النهاية الصغرى</th><th>درجة الطالب</th><th>التقدير</th></tr>${rows}</table>`;
    },
    ctlCertPage(r) {
      const e = x => this.escape(x), f = r.gender === 'أنثى', R = this.ctlRes;
      const title = R.session === 'mid' ? 'بيان درجات' : 'شهادة نجاح';
      const verb = R.session === 'mid' ? (f ? 'أدت' : 'أدى') + ' ' + this.ctlSessionName() : (f ? 'نجحت' : 'نجح') + ' في ' + this.ctlSessionName() + (R.session === 'second' ? ' (الدور الثاني)' : '');
      const tot = R.session === 'second' && r.after ? r.after : { total: r.total, max: r.max };
      return `<div class="cp"><div class="fr"></div><div class="co a"></div><div class="co b"></div><div class="co c"></div><div class="co d"></div><div class="wm">${e(this.schoolName)}</div><div class="in">
        ${this.ctlCertHead(r)}
        <div class="tt"><h1>${title}</h1><span class="rb">${e(this.ctlSessionName())} — ${e(this.cg)}</span></div>
        <div class="tx">تشهد إدارة ${e(this.schoolName)} بأن ${f ? 'الطالبة' : 'الطالب'} / <b class="nm">${e(r.name)}</b><br>
        ${f ? 'المقيدة' : 'المقيد'} ب<b>${e(this.cg)}</b>${r.className !== 'بدون فصل' ? ' — فصل <b>' + e(r.className) + '</b>' : ''} قد ${verb}<br>للعام الدراسي <b>${e(this.ctlYear)}</b>${r.max ? ` بمجموع <b>${tot.total}</b> من <b>${tot.max}</b>` : ''}${r.grade ? ' وتقدير <b>' + e(r.grade) + '</b>' : ''}</div>
        ${R.session === 'second' ? '' : this.ctlScoreTable(r)}
        <div class="sm"><div><small>المجموع</small><b>${tot.total} / ${tot.max}</b></div><div><small>النسبة</small><b>${r.pct === null ? '—' : r.pct + '%'}</b></div><div><small>التقدير</small><b>${e(r.grade || '—')}</b></div>${r.rank && R.session !== 'second' ? `<div><small>الترتيب على الصف</small><b>${r.rank}</b></div>` : ''}</div>
        ${this.ctlSigns(`<div class="ft">${R.subs.some(x => !x.total) ? '* مادة لا تضاف للمجموع — ' : ''}تحريراً في ${e(this.today())}</div>`)}
      </div></div>`;
    },
    ctlHonorPage(r) {
      const e = x => this.escape(x), f = r.gender === 'أنثى';
      return `<div class="cp l hn"><div class="fr"></div><div class="co a"></div><div class="co b"></div><div class="co c"></div><div class="co d"></div><div class="wm">${e(this.schoolName)}</div><div class="in">
        ${this.ctlCertHead(null)}
        <div class="tt"><h1>شهادة تفوق وتقدير</h1><span class="rb">${e(this.ctlSessionName())} — ${e(this.cg)}</span></div>
        <div class="tx">يسر إدارة ${e(this.schoolName)} أن تتقدم بخالص التهنئة ${f ? 'للطالبة المتفوقة' : 'للطالب المتفوق'}<br><b class="nm">${e(r.name)}</b><br>
        لحصول${f ? 'ها' : 'ه'} على <b>المركز ${['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'][r.rank] || r.rank}</b> على ${e(this.cg)} بنسبة <b>${r.pct}%</b> وتقدير <b>${e(r.grade)}</b><br>متمنين ل${f ? 'ها' : 'ه'} دوام التفوق والنجاح</div>
        <div class="rk"><b>${r.rank}</b><small>المركز</small></div>
        ${this.ctlSigns()}
      </div></div>`;
    },
    ctlNoticePage(r) {
      const e = x => this.escape(x), f = r.gender === 'أنثى', R = this.ctlRes;
      const failed = r.subs.filter(id => r.cells[id].fail);
      const last = R.session === 'second';
      return `<div class="cp nt"><div class="fr"></div><div class="co a"></div><div class="co b"></div><div class="co c"></div><div class="co d"></div><div class="in">
        ${this.ctlCertHead(r)}
        <div class="tt"><h1>${last ? 'إشعار بنتيجة الدور الثاني' : R.session === 'mid' ? 'إشعار بالمستوى الدراسي' : 'إشعار دور ثان'}</h1><span class="rb">${e(this.ctlSessionName())} — ${e(this.cg)}</span></div>
        <div class="tx">السيد ولي أمر ${f ? 'الطالبة' : 'الطالب'} / <b class="nm">${e(r.name)}</b> ${r.className !== 'بدون فصل' ? '— فصل <b>' + e(r.className) + '</b>' : ''}<br>
        تحية طيبة وبعد، نحيط سيادتكم علماً بأن ${f ? 'نجلتكم' : 'نجلكم'} ${last ? '<b>لم ' + (f ? 'تجتز' : 'يجتز') + ' امتحان الدور الثاني</b> ' + (f ? 'وتبقى' : 'ويبقى') + ' للإعادة في ' + e(this.cg) : 'لم ' + (f ? 'تحصل' : 'يحصل') + ' على النهاية الصغرى في ' + failed.length + ' مادة، ' + (R.session === 'final' ? 'ويلزم ' + (f ? 'حضورها' : 'حضوره') + ' <b>امتحان الدور الثاني</b> في المواد الآتية:' : 'ونرجو متابعة ' + (f ? 'مستواها' : 'مستواه') + ' في المواد الآتية:')}</div>
        ${this.ctlScoreTable(r, failed)}
        ${this.ctlSigns('<div class="ft">توقيع ولي الأمر بالعلم: ........................................ — تحريراً في ' + e(this.today()) + '</div>')}
      </div></div>`;
    },
    /** ملصقات أرقام الجلوس (توضع على الدكك) */
    ctlSeatCards() {
      const rows = this.ctlRes.rows.filter(r => r.seat).sort((a, b) => a.seat - b.seat);
      if (!rows.length) return this.notify('وزّع أرقام الجلوس أولاً', 'error');
      const e = x => this.escape(x), rooms = (this.ctlCfg.com || {}).rooms || {};
      const card = r => `<div class="sc"><div class="h">${e(this.schoolName)}</div><div class="t">${e(this.ctlSessionName())} — ${e(this.ctlYear)}</div><div class="n">${r.seat}</div><div class="m">${e(r.name)}</div><div class="c">${e(this.cg)} — ${e(r.className)} — لجنة ${r.com}${rooms[r.com] ? ' (' + e(rooms[r.com]) + ')' : ''}</div></div>`;
      const css = `<style>.g{display:grid;grid-template-columns:1fr 1fr;gap:4mm;padding:8mm}.sc{border:2px solid #312e81;border-radius:4mm;padding:3mm;text-align:center;height:38mm;page-break-inside:avoid;background:linear-gradient(#fff,#f5f3ff)}
        .h{font-size:12px;font-weight:900;color:#312e81}.t{font-size:10px;color:#6b7280;font-weight:700}.n{font-size:36px;font-weight:900;color:#1e1b4b;line-height:1.15;letter-spacing:0}.m{font-size:14px;font-weight:900}.c{font-size:10px;color:#374151;font-weight:700}</style>`;
      this.ctlPrintDoc('ملصقات أرقام الجلوس', css + `<div class="g">${rows.map(card).join('')}</div>`);
    },

    /** "8:30 - 10" ← {from:'8:30', to:'10:00', dur:'ساعة ونصف'} */
    ctlExamTime(t) {
      const m = String(t || '').match(/(\d{1,2})(?:[:.](\d{1,2}))?\s*[-–—إلى]+\s*(\d{1,2})(?:[:.](\d{1,2}))?/);
      if (!m) return { from: String(t || ''), to: '', dur: '' };
      const a = +m[1] * 60 + +(m[2] || 0); let b = +m[3] * 60 + +(m[4] || 0);
      if (b <= a) b += 12 * 60;
      const f = x => Math.floor(x / 60) % 24 + ':' + String(x % 60).padStart(2, '0'), d = b - a, h = Math.floor(d / 60), mi = d % 60;
      const hs = h === 0 ? '' : h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : h + ' ساعات';
      const ms = mi === 30 ? 'نصف' : mi === 15 ? 'ربع' : mi === 45 ? 'ثلاثة أرباع' : mi ? mi + ' دقيقة' : '';
      return { from: f(a), to: f(b), dur: hs && ms ? hs + ' و' + ms : hs || (mi === 30 ? 'نصف ساعة' : mi === 15 ? 'ربع ساعة' : ms) };
    },
    /** كروت الامتحانات: 3 كروت في ورقة A4 — بيانات الطالب + جدول امتحاناته */
    ctlExamCards() {
      const rows = this.ctlRes.rows.filter(r => r.seat).sort((a, b) => a.seat - b.seat);
      if (!rows.length) return this.notify('وزّع أرقام الجلوس أولاً', 'error');
      const e = x => this.escape(x), rooms = (this.ctlCfg.com || {}).rooms || {};
      const subs = this.ctlSubjects.slice().sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
      const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? AR_DAYS[new Date(d + 'T12:00:00').getDay()] : '';
      const dt = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.split('-').reverse().map(Number).join('/') : (d || '');
      const table = '<table><tr><th rowspan="2">اليوم</th><th rowspan="2">التاريخ</th><th rowspan="2">المادة</th><th colspan="3">الوقت</th></tr><tr><th>من</th><th>إلى</th><th>الزمن</th></tr>'
        + subs.map(sb => { const t = this.ctlExamTime(sb.time); return `<tr><td class="b">${e(day(sb.date))}</td><td dir="ltr">${e(dt(sb.date))}</td><td class="b s">${e(this.subjectName(sb.id))}</td><td dir="ltr">${e(t.from)}</td><td dir="ltr">${e(t.to)}</td><td>${e(t.dur)}</td></tr>`; }).join('') + '</table>';
      const gov = this.govLine, p = this.principalName;
      const card = r => `<div class="ec"><div class="in">
        <div class="side">
          <div class="hd">${gov ? e(gov).split(' — ').join('<br>') + '<br>' : ''}<b>${e(this.schoolName)}</b></div>
          <div class="tt">كارت امتحان<small>${e(this.ctlSessionName())} — ${e(this.cg)}</small><small>العام الدراسي ${e(this.ctlYear)}</small></div>
          <div class="nm"><span>اسم الطالب</span><b>${e(r.name)}</b></div>
          <div class="kv"><div class="seat"><span>رقم الجلوس</span><b>${r.seat}</b></div><div><span>رقم اللجنة</span><b>${e(r.com)}</b></div></div>
          <div class="kv"><div><span>الفصل</span><b>${e(r.className)}</b></div><div><span>مقر اللجنة</span><b>${e(rooms[r.com] || '—')}</b></div></div>
          <ul class="rl"><li>الحضور قبل موعد الامتحان بوقت كافٍ ومعك هذا الكارت</li><li>الالتزام بالزي المدرسي</li><li>ممنوع اصطحاب الهاتف المحمول</li></ul>
        </div>
        <div class="main">${table}
          <div class="sg"><div>رئيس الكنترول<span>..................</span></div><div class="st">خاتم المدرسة</div><div>مدير المدرسة<span>${p ? e(p) : '..................'}</span></div></div>
        </div></div></div>`;
      // ارتفاع الصف والخط حسب عدد المواد: الجدول + التوقيعات داخل ارتفاع الكارت دائماً
      const rh = Math.min(6.5, 69 / (subs.length + 2)), fs = Math.min(10.5, rh * 2);
      const css = `<style>.pg{height:297mm;padding:5mm 7mm;display:flex;flex-direction:column;gap:0;page-break-after:always}.pg:last-child{page-break-after:auto}
        .ec{height:95.6mm;padding:2.5mm 0;border-bottom:1px dashed #94a3b8}.ec:last-child{border-bottom:0}
        .in{height:100%;display:flex;gap:3mm;border:2px solid #312e81;border-radius:4mm;padding:2.5mm;background:#fff;overflow:hidden;line-height:1.4}
        .side{width:68mm;display:flex;flex-direction:column;gap:1.6mm;background:linear-gradient(#eef2ff,#f8fafc);border-radius:3mm;padding:2.5mm}
        .hd{font-size:9px;font-weight:700;color:#475569;text-align:center;line-height:1.35}.hd b{font-size:11px;color:#1e1b4b}
        .tt{background:#312e81;color:#fff;border-radius:2.5mm;text-align:center;font-weight:900;font-size:15px;padding:1.2mm;line-height:1.3}.tt small{display:block;font-size:9px;font-weight:700;opacity:.9}
        .nm{background:#fff;border:1px solid #c7d2fe;border-radius:2mm;padding:1.2mm 2mm}.nm span,.kv span{display:block;font-size:8.5px;color:#64748b;font-weight:700}.nm b{font-size:12.5px;font-weight:900}
        .kv{display:grid;grid-template-columns:1fr 1fr;gap:1.6mm}.kv>div{background:#fff;border:1px solid #c7d2fe;border-radius:2mm;padding:1mm 2mm;text-align:center}.kv b{font-size:11.5px;font-weight:900}
        .kv .seat{background:#1e1b4b;border-color:#1e1b4b}.kv .seat span{color:#c7d2fe}.kv .seat b{color:#fff;font-size:17px}
        .main{flex:1;display:flex;flex-direction:column;min-width:0}
        table{width:100%;border-collapse:collapse;font-size:${fs.toFixed(2)}px;line-height:1.15}tr{height:${rh.toFixed(2)}mm}th{background:#312e81;color:#fff;font-weight:800;padding:0 1mm;border:1px solid #312e81}
        td{border:1px solid #c7d2fe;padding:0 1mm;text-align:center;font-weight:600}tr:nth-child(odd) td{background:#f5f3ff}td.b{font-weight:900}td.s{color:#1e1b4b}
        .rl{margin:auto 0 0;padding:0 3.5mm 0 0;font-size:8px;color:#475569;font-weight:700;line-height:1.45}
        .sg{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:10px;font-weight:900;color:#1e1b4b}.sg span{display:block;font-size:9.5px;font-weight:700;color:#334155}
        .sg .st{width:13mm;height:13mm;border:1.5px dashed #a5b4fc;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:7px;line-height:1.2;color:#818cf8;text-align:center}</style>`;
      const pages = []; for (let i = 0; i < rows.length; i += 3) pages.push(rows.slice(i, i + 3));
      this.ctlPrintDoc('كروت الامتحانات', css + pages.map(pg => `<div class="pg">${pg.map(card).join('')}</div>`).join(''));
    },

    /* ================= التصدير ================= */
    saveBlob(blob, name, direct) {
      // أي ملف Excel: معاينة أولاً ثم التنزيل من زر المعاينة
      if (!direct && /\.xlsx$/i.test(name) && window.SCHOOL_XLSX_PREVIEW !== false) return this.xpOpen(blob, name);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    },
    /** Excel منسق: رأس المدرسة، عنوان ملون، عناوين أعمدة داكنة، صفوف متبادلة الألوان، ألوان النجاح/الرسوب/التقديرات، ملخص */
    async exportExcel(spec) {
      const ExcelJS = await loadScriptOnce(EXCELJS_URL, 'ExcelJS');
      const T = CTL_THEME;
      const wb = new ExcelJS.Workbook();
      wb.creator = this.schoolName; wb.created = new Date();
      const used = {};
      spec.sheets.forEach(sh => {
        let name = String(sh.name).replace(/[\[\]:*?\/\\]/g, '-').slice(0, 31) || 'ورقة';
        while (used[name]) name = name.slice(0, 28) + '-' + (++used[name]);
        used[name] = 1;
        const n = sh.cols.length;
        const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true }], properties: { defaultRowHeight: 20 },
          pageSetup: { paperSize: 9, orientation: spec.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
          headerFooter: { oddFooter: '&C&8' + this.schoolName + ' — صفحة &P من &N' } });
        ws.columns = sh.cols.map(c => ({ width: c.w || 12 }));
        const font = (o) => Object.assign({ name: 'Arial', size: 11 }, o);
        const band = (text, f, fill, h) => {
          const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, n);
          r.height = h || 20;
          const c = r.getCell(1); c.font = font(f); c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
          if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + fill } };
          return r;
        };
        if (this.govLine) band(this.govLine, { size: 10, color: { argb: 'FF64748B' }, bold: true });
        band(this.schoolName, { size: 15, bold: true, color: { argb: 'FF' + T.ink } }, null, 24);
        band(sh.title || spec.title, { size: 14, bold: true, color: { argb: 'FFFFFFFF' } }, T.head, 28);
        band(spec.sub, { size: 10, italic: true, color: { argb: 'FF475569' } }, T.soft);
        if (sh.extra) band(sh.extra, { size: 10, color: { argb: 'FF334155' } });
        ws.addRow([]);
        const hr = ws.addRow(sh.cols.map(c => c.h));
        hr.height = 30;
        const thin = { style: 'thin', color: { argb: 'FF' + T.line } };
        const box = { top: thin, left: thin, bottom: thin, right: thin };
        hr.eachCell(c => {
          c.font = font({ bold: true, color: { argb: 'FFFFFFFF' }, size: 11 });
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + T.ink } };
          c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
          c.border = box;
        });
        ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: hr.number, xSplit: 0 }];
        sh.rows.forEach((cells, i) => {
          const r = ws.addRow(cells.map(x => (x.v === '' || x.v === null || x.v === undefined ? '' : (typeof x.v === 'number' || (/^-?\d+(\.\d+)?$/.test(String(x.v)) && String(x.v).length < 9) ? Number(x.v) : String(x.v)))));
          r.height = 20;
          cells.forEach((x, j) => {
            const c = r.getCell(j + 1);
            c.border = box;
            c.alignment = { horizontal: sh.cols[j].left ? 'right' : 'center', vertical: 'middle', readingOrder: 'rtl' };
            c.font = font({ size: 11 });
            let bg = i % 2 ? T.zebra : 'FFFFFF';
            const tone = x.tone || '';
            if (tone === 'fail') { c.font = font({ bold: true, color: { argb: 'FF' + T.fail } }); bg = T.failBg; }
            else if (tone === 'pass') c.font = font({ bold: true, color: { argb: 'FF' + T.pass } });
            else if (tone === 'top') { c.font = font({ bold: true, color: { argb: 'FF' + T.gold } }); bg = T.goldBg; }
            else if (tone === 'bold') c.font = font({ bold: true, color: { argb: 'FF' + T.ink } });
            else if (tone === 'total') { c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); bg = T.head; }
            else if (tone.startsWith('g:') && GRADE_TONES[tone.slice(2)]) { const g = GRADE_TONES[tone.slice(2)]; c.font = font({ bold: true, color: { argb: 'FF' + g[0] } }); bg = g[1]; }
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + bg } };
          });
        });
        if (sh.rows.length) ws.autoFilter = { from: { row: hr.number, column: 1 }, to: { row: hr.number + sh.rows.length, column: n } };
        if (sh.summary && sh.summary.length) {
          ws.addRow([]);
          sh.summary.forEach(([k, v]) => {
            const r = ws.addRow([]);
            const span = Math.max(1, Math.floor(n / 2));
            ws.mergeCells(r.number, 1, r.number, span);
            if (n > span + 1) ws.mergeCells(r.number, span + 1, r.number, n);
            r.getCell(1).value = k; r.getCell(span + 1).value = v;
            [1, span + 1].forEach((ci, idx) => {
              const c = r.getCell(ci);
              c.font = font({ bold: true, color: { argb: 'FF' + (idx ? T.accent : T.ink) } });
              c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + T.soft } };
              c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
              c.border = box;
            });
          });
        }
        if (spec.signs) {
          ws.addRow([]); ws.addRow([]);
          const r = ws.addRow([]);
          const per = Math.max(1, Math.floor(n / spec.signs.length));
          spec.signs.forEach((sg, k) => {
            const from = k * per + 1, to = k === spec.signs.length - 1 ? n : (k + 1) * per;
            if (to > from) ws.mergeCells(r.number, from, r.number, to);
            const c = r.getCell(from); c.value = sg + ': ....................'; c.font = font({ bold: true }); c.alignment = { horizontal: 'center' };
          });
        }
        const f = ws.addRow([]);
        ws.mergeCells(f.number, 1, f.number, n);
        f.getCell(1).value = 'تاريخ الإصدار: ' + this.today() + ' — ' + this.schoolName;
        f.getCell(1).font = font({ size: 9, color: { argb: 'FF94A3B8' } }); f.getCell(1).alignment = { horizontal: 'center' };
      });
      const buf = await wb.xlsx.writeBuffer();
      this.saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), this.ctlFileName(spec, 'xlsx'));
      this.notify('تم تنزيل ملف Excel');
    },
    /** HTML التقرير (للطباعة والـ PDF) بنفس الألوان */
    reportHtml(spec) {
      const e = x => this.escape(x == null ? '' : x);
      const tone = t => (!t ? '' : t.startsWith('g:') ? 'g' + (GRADE_ORDER.indexOf(t.slice(2)) + 1) : t);
      const head = sh => `<div class="rp-head"><div class="rp-org">${this.govLine ? `<small>${e(this.govLine)}</small>` : ''}<b>${e(this.schoolName)}</b></div>
        <div class="rp-title">${e(sh.title || spec.title)}</div><div class="rp-sub">${e(spec.sub)}</div>${sh.extra ? `<div class="rp-extra">${e(sh.extra)}</div>` : ''}</div>`;
      const table = sh => `<table class="rp-t"><thead><tr>${sh.cols.map(c => `<th>${e(c.h)}</th>`).join('')}</tr></thead><tbody>${sh.rows.map((cells, i) => `<tr class="${i % 2 ? 'z' : ''}">${cells.map((x, j) => `<td class="${[tone(x.tone), sh.cols[j].left ? 'l' : ''].filter(Boolean).join(' ')}">${e(x.v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const summary = sh => sh.summary && sh.summary.length ? `<div class="rp-sum">${sh.summary.map(([k, v]) => `<div><small>${e(k)}</small><b>${e(v)}</b></div>`).join('')}</div>` : '';
      const signs = spec.signs ? `<div class="rp-signs">${spec.signs.map(s => `<div>${e(s)}<i></i></div>`).join('')}</div>` : '';
      const foot = `<div class="rp-foot">تاريخ الإصدار: ${e(this.today())} — ${e(this.schoolName)}</div>`;
      const css = `<style>
        .rp{font-family:Tahoma,Arial,sans-serif;color:#0f172a}
        .rp-page{page-break-after:always;padding:2mm 0}.rp-page:last-child{page-break-after:auto}
        .rp-head{text-align:center;margin-bottom:4mm}
        .rp-org{display:flex;flex-direction:column;align-items:center;gap:1mm}.rp-org small{color:#64748b;font-weight:bold;font-size:11px}.rp-org b{font-size:19px;color:#1e1b4b}
        .rp-title{display:inline-block;margin-top:2.5mm;padding:2mm 9mm;border-radius:999px;background:linear-gradient(90deg,#312e81,#6d28d9);color:#fff;font-size:17px;font-weight:900}
        .rp-sub{margin-top:2mm;color:#475569;font-size:12px;font-weight:bold}.rp-extra{margin-top:2mm;font-size:12px;color:#334155}
        table.rp-t{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;margin-top:2mm;border:1px solid #c7d2fe;border-radius:8px;overflow:hidden}
        .rp-t th{background:#1e1b4b;color:#fff;font-weight:900;padding:6px 4px;border:0;border-left:1px solid #3730a3}
        .rp-t td{padding:5px 4px;border:0;border-top:1px solid #e0e7ff;border-left:1px solid #e0e7ff;text-align:center}
        .rp-t tr.z td{background:#f5f3ff}.rp-t td.l{text-align:right}
        .rp-t td.fail{color:#b91c1c;background:#fef2f2;font-weight:bold}.rp-t td.pass{color:#047857;font-weight:bold}.rp-t td.bold{font-weight:900;color:#1e1b4b}
        .rp-t td.top{color:#b45309;background:#fef3c7;font-weight:900}.rp-t td.total{background:#312e81;color:#fff;font-weight:900}
        .rp-t td.g1{color:#047857;background:#d1fae5;font-weight:bold}.rp-t td.g2{color:#0369a1;background:#e0f2fe;font-weight:bold}.rp-t td.g3{color:#4338ca;background:#e0e7ff;font-weight:bold}.rp-t td.g4{color:#b45309;background:#fef3c7;font-weight:bold}.rp-t td.g5{color:#b91c1c;background:#fee2e2;font-weight:bold}
        .rp-t tr{page-break-inside:avoid}
        .rp-sum{display:flex;flex-wrap:wrap;gap:2mm;margin-top:3mm}.rp-sum div{flex:1;min-width:24mm;background:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;padding:2mm;text-align:center}
        .rp-sum small{display:block;color:#64748b;font-size:10px;font-weight:bold}.rp-sum b{font-size:15px;color:#4f46e5}
        .rp-signs{display:flex;justify-content:space-around;margin-top:9mm;font-weight:bold;font-size:12px}.rp-signs div{display:flex;flex-direction:column;align-items:center;gap:8mm;width:28%}.rp-signs i{display:block;width:100%;border-bottom:1.5px dotted #334155}
        .rp-foot{margin-top:5mm;text-align:center;color:#94a3b8;font-size:9.5px}
      </style>`;
      const sheets = spec.sheets.filter(sh => sh.rows.length);
      const pages = spec.pageEach ? sheets.map(sh => `<div class="rp-page">${head(sh)}${table(sh)}${summary(sh)}${signs}${foot}</div>`)
        : [`<div class="rp-page">${sheets.map((sh, i) => (i ? `<div class="rp-title" style="margin:6mm auto 0;display:table;font-size:14px">${e(sh.title || sh.name)}</div>` : head(sh)) + table(sh) + summary(sh)).join('')}${signs}${foot}</div>`];
      return css + `<div class="rp">${pages.join('')}</div>`;
    },
    /** PDF مباشر: يرسم التقرير بنفس التصميم ويحفظه كملف (المسافات غير القابلة للكسر تحافظ على تباعد الكلمات العربية) */
    async exportPdf(spec) {
      const h2p = await loadScriptOnce(HTML2PDF_URL, 'html2pdf');
      const holder = document.createElement('div');
      holder.setAttribute('dir', 'rtl');
      holder.style.cssText = 'position:fixed;top:0;left:-20000px;background:#fff;width:' + (spec.landscape ? '277mm' : '190mm');
      holder.innerHTML = this.reportHtml(spec);
      document.body.appendChild(holder);
      try {
        const w = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
        let nd;
        while ((nd = w.nextNode())) if (nd.parentNode.nodeName !== 'STYLE') nd.nodeValue = nd.nodeValue.replace(/ /g, ' ');
        await h2p().set({
          margin: [8, 10, 10, 10], filename: this.ctlFileName(spec, 'pdf'),
          image: { type: 'jpeg', quality: 0.96 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: spec.landscape ? 'landscape' : 'portrait' },
          pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.rp-sum', '.rp-signs'] }
        }).from(holder.firstElementChild.nextElementSibling || holder).save();
        this.notify('تم تنزيل ملف PDF');
      } finally { holder.remove(); }
    }
  };
}
