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
    ctlSetup: null,
    seatF: { start: '', size: 20, committeeStart: '', gender: 'mixed', order: 'name' },
    entry: { key: '', map: {}, base: {} },
    rooms: {},

    /* ================= عام ================= */
    get ctlSessions() { return CTL_SESS; },
    get ctlReports() { return CTL_REPORTS; },
    get ctlYear() { return String(this.setting('Academic_Year', '') || '').trim() || String(new Date().getFullYear()); },
    ctlSessionName(id) { const s = CTL_SESS.find(x => x.id === (id || this.ctl.session)); return s ? s.full : ''; },
    get ctlViews() {
      const main = [['dash', 'لوحة الكنترول', 'fa-gauge-high'], ['setup', 'المواد والدرجات', 'fa-sliders'], ['seats', 'اللجان والجلوس', 'fa-chair'], ['entry', 'الرصد', 'fa-pen-to-square'],
        ['result', 'النتيجة', 'fa-table-cells'], ['top', 'الأوائل', 'fa-trophy'], ['fail', 'الراسبون', 'fa-rotate'], ['certs', 'الشهادات', 'fa-award'], ['reports', 'الكشوف', 'fa-file-export']];
      const gen = [['exams', 'التقييمات', 'fa-clipboard-list'], ['analysis', 'أعمال السنة', 'fa-chart-column'], ['cards', 'شهادات الفترات', 'fa-id-card']];
      return (this.isStaff ? main.concat(gen) : gen).map((x, i) => ({ id: x[0], name: x[1], icon: x[2], gen: gen.some(g => g[0] === x[0]), sep: this.isStaff && x[0] === gen[0][0] }));
    },
    get ctlIsGeneral() { return ['exams', 'analysis', 'cards'].includes(this.ctl.view); },
    /** الصف المختار (أول صف لو لم يُختر) */
    get cg() { return this.grades.includes(this.ctl.grade) ? this.ctl.grade : (this.grades[0] || ''); },
    ctlSetGrade(g) { this.ctl.grade = g; this.ctlReset(); },
    ctlSetSession(s) { this.ctl.session = s; this.ctlReset(); },
    ctlReset() { this.ctlSetup = null; this.entry = { key: '', map: {}, base: {} }; this.ctl.upload = null; this.ctl.limit = 120; this.ctl.subject = ''; this.ctlSeatDefaults(); if (this.ctl.view === 'entry') this.ctlEntryOpen(); if (this.ctl.view === 'setup') this.ctlSetupOpen(); },
    openCtl(view) {
      if (this.currentTab !== 'grades') this.goTab('grades');
      this.ctlGo(view || (this.isStaff ? 'dash' : 'exams'));
    },
    ctlGo(view) {
      this.ctl.view = view; this.ctl.limit = 120;
      if (view === 'entry') this.ctlEntryOpen();
      if (view === 'setup') this.ctlSetupOpen();
      if (view === 'seats') { this.ctlSeatDefaults(); this.ctlRoomsOpen(); }
      if (view === 'analysis' && !this.cwForm.classId && this.classes[0]) this.cwForm.classId = this.classes[0].ID;
      if (!this.isStaff && !['exams', 'analysis', 'cards'].includes(view)) this.ctl.view = 'exams';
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
    ctlSetupOpen() {
      const grade = this.cg, session = this.ctl.session === 'second' ? 'final' : this.ctl.session;
      const cfg = this.ctlCfgOf(grade, session);
      const saved = {}; cfg.subjects.forEach((x, i) => { saved[x.id] = Object.assign({ i }, x); });
      // المواد المقترحة: مواد خطة الحصص لفصول الصف، وإلا كل المواد
      const cls = this.classes.filter(c => c.Grade === grade).map(c => c.ID);
      const taught = new Set(this.data.Assignments.filter(a => cls.includes(a.Class_ID)).map(a => a.Subject_ID));
      const other = this.ctlCfgOf(grade, session === 'mid' ? 'final' : 'mid').subjects;
      const list = this.subjects.map(sb => {
        const s = saved[sb.ID], o = other.find(x => x.id === sb.ID);
        return { id: sb.ID, name: sb.Name, on: s ? true : !cfg.subjects.length && (!taught.size || taught.has(sb.ID)), max: s ? s.max : o ? o.max : 50, pass: s ? s.pass : o ? o.pass : 25, total: s ? s.total : o ? o.total : 1, date: s ? s.date || '' : '', time: s ? s.time || '' : '', i: s ? s.i : 100 };
      }).sort((a, b) => a.i - b.i || (b.on - a.on) || a.name.localeCompare(b.name, 'ar'));
      this.ctlSetup = { grade, session, list, combine: this.ctlCfgOf(grade, 'final').combine };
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
        const gs = new Set(list.map(r => r.gender));
        const type = (cfg.com.types || {})[no] || (gs.size === 1 && gs.has('ذكر') ? 'بنين' : gs.size === 1 && gs.has('أنثى') ? 'بنات' : 'مشتركة');
        return { no, type, room: (cfg.com.rooms || {})[no] || '', list, from: list[0].seat, to: list[list.length - 1].seat };
      });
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
      if (!spec || !spec.sheets.length || spec.sheets.every(sh => !sh.rows.length)) return this.notify('لا توجد بيانات لهذا الكشف', 'error');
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
      const w = window.open('', '_blank');
      if (!w) return this.notify('اسمح بالنوافذ المنبثقة للطباعة', 'error');
      w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${this.escape(title)}</title>${CTL_FONTS}
        <style>@page{size:${landscape ? 'A4 landscape' : 'A4'};margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font-family:Cairo,Tahoma,Arial,sans-serif;color:#1e1b4b}</style></head>
        <body>${body}<script>window.onload=function(){var go=function(){window.print()};(document.fonts&&document.fonts.ready?Promise.race([document.fonts.ready,new Promise(function(r){setTimeout(r,1500)})]):Promise.resolve()).then(go)}<\/script></body></html>`);
      w.document.close();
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

    /* ================= التصدير ================= */
    saveBlob(blob, name) {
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
