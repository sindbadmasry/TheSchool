/**
 * مركز الكنترول: النتائج والإحصاءات والتقارير من بيانات قاعدة البيانات (الامتحانات والدرجات المرصودة).
 * يُدمج في مكوّن التطبيق مع tools.js. كل التقارير تُبنى مرة واحدة (spec) وتُصدَّر:
 *  - Excel منسق بالألوان (ExcelJS) — ورقة لكل جدول، اتجاه من اليمين، تجميد العناوين، فلترة، طباعة على عرض الصفحة.
 *  - PDF ملف مباشر (html2pdf) — أو طباعة (حفظ كـ PDF من المتصفح بجودة النص الأصلية).
 */
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const HTML2PDF_URL = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
/** التقديرات وألوانها (نص، خلفية) */
const GRADE_TONES = { 'ممتاز': ['047857', 'D1FAE5'], 'جيد جداً': ['0369A1', 'E0F2FE'], 'جيد': ['4338CA', 'E0E7FF'], 'مقبول': ['B45309', 'FEF3C7'], 'ضعيف': ['B91C1C', 'FEE2E2'] };
const GRADE_ORDER = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
const CTL_THEME = { ink: '1E1B4B', head: '312E81', accent: '4F46E5', zebra: 'F5F3FF', line: 'C7D2FE', soft: 'EEF2FF', pass: '047857', passBg: 'ECFDF5', fail: 'B91C1C', failBg: 'FEF2F2', gold: 'B45309', goldBg: 'FEF3C7' };
const CTL_REPORTS = [
  { k: 'sheet', icon: 'fa-table-cells', t: 'شيت النتيجة', d: 'كل الطلاب × كل المواد مع المجموع والنسبة والتقدير والترتيب والحالة' },
  { k: 'top', icon: 'fa-trophy', t: 'كشف الأوائل', d: 'الأعلى نسبة مرتبين مع التقدير' },
  { k: 'fail', icon: 'fa-rotate', t: 'كشف الدور الثاني', d: 'الطلاب الراسبون في مادة أو أكثر بالدرجات' },
  { k: 'stats', icon: 'fa-chart-pie', t: 'إحصائية النتيجة', d: 'لكل فصل ولكل مادة: العدد والنجاح والتقديرات' },
  { k: 'entry', icon: 'fa-list-check', t: 'متابعة الرصد', d: 'كل امتحان: المرصود والمتبقي ونسبة الإنجاز' },
  { k: 'blank', icon: 'fa-file-pen', t: 'كشوف رصد فارغة', d: 'كشف لكل فصل بأسماء الطلاب لكتابة الدرجات يدوياً' }
];

function controlTools() {
  return {
    ctl: { view: 'dash', term: '', scope: '', sort: 'rank', q: '', topN: 10, failSub: '', limit: 80, busy: '' },
    _ctlMemo: null,

    get ctlReports() { return CTL_REPORTS; },
    get ctlViews() {
      const v = [['dash', 'لوحة الكنترول', 'fa-gauge-high'], ['exams', 'الرصد', 'fa-pen-to-square'], ['sheet', 'شيت النتيجة', 'fa-table-cells'], ['top', 'الأوائل', 'fa-trophy'],
        ['fail', 'الدور الثاني', 'fa-rotate'], ['analysis', 'التحليل', 'fa-chart-column'], ['certs', 'الشهادات', 'fa-award'], ['exports', 'التقارير', 'fa-file-export']];
      if (this.isStaff) v.splice(6, 0, ['seats', 'اللجان', 'fa-chair']);
      return v.map(x => ({ id: x[0], name: x[1], icon: x[2] }));
    },
    get ctlScopes() {
      const out = [{ v: '', t: 'كل المدرسة' }];
      this.grades.forEach(g => {
        out.push({ v: 'g:' + g, t: g });
        this.classes.filter(c => c.Grade === g).forEach(c => out.push({ v: 'c:' + c.ID, t: '— فصل ' + c.Name }));
      });
      this.classes.filter(c => !c.Grade).forEach(c => out.push({ v: 'c:' + c.ID, t: 'فصل ' + c.Name }));
      return out;
    },
    get ctlScopeName() {
      const s = this.ctl.scope;
      if (!s) return 'كل المدرسة';
      if (s.startsWith('g:')) return s.slice(2);
      return 'فصل ' + this.className(s.slice(2));
    },
    get ctlTermName() { return this.ctl.term || 'كل الفترات'; },
    ctlInScope(s) {
      const sc = this.ctl.scope;
      if (!sc) return true;
      if (sc.startsWith('g:')) return this.studentGrade(s) === sc.slice(2);
      return String(s.Class_ID) === sc.slice(2);
    },
    ctlExamInScope(x) {
      const sc = this.ctl.scope;
      if (this.ctl.term && x.Term !== this.ctl.term) return false;
      if (!sc) return true;
      if (sc.startsWith('g:')) { const c = this.classById(x.Class_ID); return !!c && c.Grade === sc.slice(2); }
      return String(x.Class_ID) === sc.slice(2);
    },

    /* ================= حساب النتائج (مع حفظ مؤقت حتى تتغير البيانات) ================= */
    get ctlData() {
      const m = this._ctlMemo, d = this.data;
      if (m && m.ex === d.Exams && m.st === d.Students && m.cl === d.Classes && m.set === d.Settings && m.term === this.ctl.term && m.scope === this.ctl.scope) return m.out;
      const out = this.ctlCompute();
      this._ctlMemo = { ex: d.Exams, st: d.Students, cl: d.Classes, set: d.Settings, term: this.ctl.term, scope: this.ctl.scope, out };
      return out;
    },
    ctlCompute() {
      const term = this.ctl.term;
      const students = this.activeStudents.filter(s => this.ctlInScope(s));
      const subjects = {};
      const rows = students.map(s => {
        const rc = this.reportCard(s, term);
        const cells = {};
        let fails = 0, absentAll = 0;
        rc.rows.forEach(r => {
          subjects[r.subjectId] = subjects[r.subjectId] || { id: r.subjectId, name: this.subjectName(r.subjectId), maxes: {} };
          subjects[r.subjectId].maxes[r.max] = 1;
          const fail = r.score < r.pass;
          if (fail) fails++;
          cells[r.subjectId] = { score: Math.round(r.score * 10) / 10, max: r.max, pass: Math.round(r.pass * 10) / 10, fail, absent: r.absent };
          if (r.absent && !r.score) absentAll++;
        });
        const has = rc.max > 0;
        const pct = has ? rc.percent : null;
        return {
          s, id: s.ID, name: s.Name, code: s.Code, classId: s.Class_ID, className: this.className(s.Class_ID), cells,
          total: Math.round(rc.score * 10) / 10, max: rc.max, pct, grade: has ? this.gradeLabel(pct) : '', fails,
          status: !has ? 'لا نتيجة' : fails ? 'دور ثان' : 'ناجح', rank: null
        };
      });
      const ranked = rows.filter(r => r.max).sort((a, b) => b.pct - a.pct || a.fails - b.fails);
      ranked.forEach((r, i) => { r.rank = i && r.pct === ranked[i - 1].pct && r.fails === ranked[i - 1].fails ? ranked[i - 1].rank : i + 1; });
      const subs = Object.values(subjects).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      subs.forEach(sb => { const mx = Object.keys(sb.maxes); sb.max = mx.length === 1 ? +mx[0] : null; });
      // الإحصاءات
      const withRes = ranked.length, pass = rows.filter(r => r.status === 'ناجح').length, second = rows.filter(r => r.status === 'دور ثان').length;
      const dist = {}; GRADE_ORDER.forEach(g => { dist[g] = 0; }); ranked.forEach(r => { dist[r.grade]++; });
      const avg = withRes ? Math.round(ranked.reduce((a, r) => a + r.pct, 0) / withRes * 10) / 10 : 0;
      const bySubject = subs.map(sb => {
        const list = rows.filter(r => r.cells[sb.id]);
        const pcts = list.map(r => r.cells[sb.id].max ? r.cells[sb.id].score / r.cells[sb.id].max * 100 : 0);
        const fl = list.filter(r => r.cells[sb.id].fail).length;
        return { id: sb.id, name: sb.name, n: list.length, avg: list.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / list.length * 10) / 10 : 0, rate: list.length ? Math.round((list.length - fl) / list.length * 100) : 0, fails: fl };
      });
      const classIds = [...new Set(rows.map(r => r.classId))];
      const byClass = classIds.map(id => {
        const list = rows.filter(r => r.classId === id), res = list.filter(r => r.max);
        const d = {}; GRADE_ORDER.forEach(g => { d[g] = res.filter(r => r.grade === g).length; });
        const p = res.filter(r => r.status === 'ناجح').length;
        const top = res.slice().sort((a, b) => b.pct - a.pct)[0];
        return { id, name: this.className(id), n: list.length, res: res.length, pass: p, second: res.length - p, rate: res.length ? Math.round(p / res.length * 100) : 0,
          avg: res.length ? Math.round(res.reduce((a, r) => a + r.pct, 0) / res.length * 10) / 10 : 0, dist: d, top: top ? top.name : '' };
      }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar', { numeric: true }));
      // متابعة الرصد
      const exams = this.data.Exams.filter(x => this.ctlExamInScope(x)).map(x => {
        const st = this.examStats(x);
        return { x, name: x.Name, cls: this.className(x.Class_ID), sub: this.subjectName(x.Subject_ID), entered: Math.min(st.entered, st.students), students: st.students, pct: st.students ? Math.round(Math.min(st.entered, st.students) / st.students * 100) : 0, avg: st.avg, passRate: st.passRate };
      }).sort((a, b) => a.pct - b.pct || String(a.cls).localeCompare(String(b.cls), 'ar', { numeric: true }));
      const expected = exams.reduce((a, e) => a + e.students, 0), entered = exams.reduce((a, e) => a + e.entered, 0);
      return {
        rows, ranked, subjects: subs, exams,
        stats: { students: rows.length, withRes, pass, second, none: rows.length - withRes, rate: withRes ? Math.round(pass / withRes * 100) : 0, avg, dist, bySubject, byClass,
          examCount: exams.length, entry: expected ? Math.round(entered / expected * 100) : 0, missing: expected - entered, incomplete: exams.filter(e => e.pct < 100).length }
      };
    },
    get ctlRows() {
      const q = this.ctl.q.trim().toLowerCase();
      let list = this.ctlData.rows.filter(r => !q || String(r.name).toLowerCase().includes(q) || String(r.code) === q);
      const byRank = (a, b) => (a.rank || 1e9) - (b.rank || 1e9) || String(a.name).localeCompare(String(b.name), 'ar');
      if (this.ctl.sort === 'name') list = list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
      else if (this.ctl.sort === 'class') list = list.slice().sort((a, b) => String(a.className).localeCompare(String(b.className), 'ar', { numeric: true }) || byRank(a, b));
      else list = list.slice().sort(byRank);
      return list;
    },
    get ctlTop() { return this.ctlData.ranked.filter(r => r.rank <= (Math.max(1, Math.floor(this.num(this.ctl.topN))) || 10)); },
    get ctlFails() {
      const out = [];
      this.ctlData.rows.forEach(r => Object.keys(r.cells).forEach(sid => { const c = r.cells[sid]; if (c.fail && (!this.ctl.failSub || this.ctl.failSub === sid)) out.push({ r, sid, sub: this.subjectName(sid), c }); }));
      return out.sort((a, b) => a.sub.localeCompare(b.sub, 'ar') || String(a.r.className).localeCompare(String(b.r.className), 'ar', { numeric: true }) || String(a.r.name).localeCompare(String(b.r.name), 'ar'));
    },
    get ctlFailStudents() { return this.ctlData.rows.filter(r => r.fails).length; },
    gradeTone(g) { const t = GRADE_TONES[g]; return t ? 'color:#' + t[0] + ';background:#' + t[1] : ''; },
    medal(rank) { return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : ''; },
    /** حلقة نسبة مئوية (conic-gradient) */
    ring(p, color) { const v = Math.max(0, Math.min(100, +p || 0)); return 'background:conic-gradient(' + (color || '#4f46e5') + ' ' + v * 3.6 + 'deg,#e0e7ff 0deg)'; },
    get ctlDistBar() {
      const st = this.ctlData.stats, tot = st.withRes || 1;
      return GRADE_ORDER.map(g => ({ g, n: st.dist[g], w: st.dist[g] / tot * 100, c: '#' + GRADE_TONES[g][0] }));
    },
    openCtl(view) { this.ctl.view = view; this.ctl.limit = 80; if (this.currentTab !== 'grades') this.goTab('grades'); },

    /* ================= مواصفات التقارير (تُصدّر Excel و PDF وطباعة من نفس التعريف) ================= */
    ctlSub() { return [this.ctlScopeName, this.ctlTermName, this.setting('Academic_Year', '') ? 'العام الدراسي ' + this.setting('Academic_Year', '') : ''].filter(Boolean).join(' — '); },
    reportSpec(kind) {
      const D = this.ctlData, sub = this.ctlSub(), multiClass = !this.ctl.scope.startsWith('c:');
      const gradeCell = g => ({ v: g, tone: g ? 'g:' + g : '' });
      if (kind === 'sheet') {
        const subs = D.subjects;
        const cols = [{ h: 'الترتيب', w: 8 }, { h: 'الكود', w: 12 }, { h: 'اسم الطالب', w: 30, left: 1 }];
        if (multiClass) cols.push({ h: 'الفصل', w: 9 });
        subs.forEach(sb => cols.push({ h: sb.name + (sb.max ? ' (' + sb.max + ')' : ''), w: Math.max(9, Math.min(16, sb.name.length + 4)) }));
        cols.push({ h: 'المجموع', w: 12 }, { h: 'النسبة %', w: 9 }, { h: 'التقدير', w: 11 }, { h: 'الحالة', w: 11 });
        const rows = this.ctlRows.map(r => {
          const cells = [{ v: r.rank || '—', tone: r.rank && r.rank <= 3 ? 'top' : '' }, { v: r.code }, { v: r.name }];
          if (multiClass) cells.push({ v: r.className });
          subs.forEach(sb => { const c = r.cells[sb.id]; cells.push(c ? { v: c.absent && !c.score ? 'غ' : c.score, tone: c.fail ? 'fail' : '' } : { v: '—' }); });
          cells.push({ v: r.max ? r.total + ' / ' + r.max : '—' }, { v: r.pct === null ? '—' : r.pct, tone: r.pct === null ? '' : 'bold' }, gradeCell(r.grade), { v: r.status, tone: r.status === 'ناجح' ? 'pass' : r.status === 'دور ثان' ? 'fail' : '' });
          return cells;
        });
        const st = D.stats;
        return { kind, file: 'شيت النتيجة', title: 'شيت النتيجة', sub, landscape: cols.length > 8, sheets: [{ name: 'شيت النتيجة', cols, rows,
          summary: [['عدد الطلاب', st.students], ['لهم نتيجة', st.withRes], ['ناجح', st.pass], ['دور ثان', st.second], ['نسبة النجاح', st.rate + '%'], ['المتوسط العام', st.avg + '%']] }] };
      }
      if (kind === 'top') {
        const cols = [{ h: 'الترتيب', w: 9 }, { h: 'اسم الطالب', w: 32, left: 1 }, { h: 'الكود', w: 12 }, { h: 'الفصل', w: 10 }, { h: 'المجموع', w: 13 }, { h: 'النسبة %', w: 10 }, { h: 'التقدير', w: 11 }];
        const rows = this.ctlTop.map(r => [{ v: (this.medal(r.rank) ? this.medal(r.rank) + ' ' : '') + r.rank, tone: r.rank <= 3 ? 'top' : '' }, { v: r.name, tone: r.rank <= 3 ? 'bold' : '' }, { v: r.code }, { v: r.className }, { v: r.total + ' / ' + r.max }, { v: r.pct, tone: 'bold' }, gradeCell(r.grade)]);
        return { kind, file: 'كشف الأوائل', title: 'كشف الأوائل', sub, sheets: [{ name: 'الأوائل', cols, rows }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'fail') {
        const cols = [{ h: 'م', w: 6 }, { h: 'اسم الطالب', w: 30, left: 1 }, { h: 'الكود', w: 12 }, { h: 'الفصل', w: 10 }, { h: 'المادة', w: 16 }, { h: 'الدرجة', w: 9 }, { h: 'النهاية الصغرى', w: 12 }, { h: 'النهاية العظمى', w: 12 }];
        const rows = this.ctlFails.map((x, i) => [{ v: i + 1 }, { v: x.r.name }, { v: x.r.code }, { v: x.r.className }, { v: x.sub, tone: 'bold' }, { v: x.c.absent && !x.c.score ? 'غ' : x.c.score, tone: 'fail' }, { v: x.c.pass }, { v: x.c.max }]);
        return { kind, file: 'كشف الدور الثاني', title: 'كشف الدور الثاني', sub, sheets: [{ name: 'الدور الثاني', cols, rows, summary: [['عدد الطلاب', this.ctlFailStudents], ['عدد المواد', rows.length]] }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'stats') {
        const st = D.stats;
        const c1 = [{ h: 'الفصل', w: 10 }, { h: 'العدد', w: 8 }, { h: 'لهم نتيجة', w: 10 }, { h: 'ناجح', w: 8 }, { h: 'دور ثان', w: 9 }, { h: 'نسبة النجاح', w: 11 }, { h: 'المتوسط %', w: 10 }].concat(GRADE_ORDER.map(g => ({ h: g, w: 9 }))).concat([{ h: 'الأول', w: 26, left: 1 }]);
        const r1 = st.byClass.map(c => [{ v: c.name, tone: 'bold' }, { v: c.n }, { v: c.res }, { v: c.pass, tone: 'pass' }, { v: c.second, tone: c.second ? 'fail' : '' }, { v: c.rate + '%', tone: 'bold' }, { v: c.avg }].concat(GRADE_ORDER.map(g => ({ v: c.dist[g], tone: 'g:' + g }))).concat([{ v: c.top }]));
        r1.push([{ v: 'الإجمالي', tone: 'total' }, { v: st.students, tone: 'total' }, { v: st.withRes, tone: 'total' }, { v: st.pass, tone: 'total' }, { v: st.second, tone: 'total' }, { v: st.rate + '%', tone: 'total' }, { v: st.avg, tone: 'total' }].concat(GRADE_ORDER.map(g => ({ v: st.dist[g], tone: 'total' }))).concat([{ v: '', tone: 'total' }]));
        const c2 = [{ h: 'المادة', w: 18, left: 1 }, { h: 'عدد الطلاب', w: 11 }, { h: 'المتوسط %', w: 10 }, { h: 'نسبة النجاح', w: 11 }, { h: 'راسبون', w: 9 }];
        const r2 = st.bySubject.map(x => [{ v: x.name, tone: 'bold' }, { v: x.n }, { v: x.avg }, { v: x.rate + '%', tone: x.rate < 50 ? 'fail' : 'pass' }, { v: x.fails, tone: x.fails ? 'fail' : '' }]);
        return { kind, file: 'إحصائية النتيجة', title: 'إحصائية النتيجة', sub, landscape: true, sheets: [{ name: 'حسب الفصول', title: 'إحصائية النتيجة حسب الفصول', cols: c1, rows: r1 }, { name: 'حسب المواد', title: 'إحصائية النتيجة حسب المواد', cols: c2, rows: r2 }], signs: ['رئيس الكنترول', 'مدير المدرسة'] };
      }
      if (kind === 'entry') {
        const cols = [{ h: 'م', w: 6 }, { h: 'الامتحان', w: 22, left: 1 }, { h: 'الفصل', w: 10 }, { h: 'المادة', w: 16 }, { h: 'الطلاب', w: 9 }, { h: 'المرصود', w: 9 }, { h: 'المتبقي', w: 9 }, { h: 'الإنجاز', w: 9 }, { h: 'المتوسط', w: 9 }, { h: 'نسبة النجاح', w: 11 }];
        const rows = D.exams.map((e, i) => [{ v: i + 1 }, { v: e.name, tone: 'bold' }, { v: e.cls }, { v: e.sub }, { v: e.students }, { v: e.entered }, { v: e.students - e.entered, tone: e.students - e.entered ? 'fail' : '' }, { v: e.pct + '%', tone: e.pct >= 100 ? 'pass' : 'fail' }, { v: e.entered ? e.avg : '—' }, { v: e.entered ? e.passRate + '%' : '—' }]);
        return { kind, file: 'متابعة الرصد', title: 'متابعة رصد الدرجات', sub, landscape: true, sheets: [{ name: 'متابعة الرصد', cols, rows, summary: [['عدد الامتحانات', D.exams.length], ['غير مكتملة', D.stats.incomplete], ['نسبة الرصد', D.stats.entry + '%']] }] };
      }
      if (kind === 'blank') {
        const ids = this.ctl.scope.startsWith('c:') ? [this.ctl.scope.slice(2)] : [...new Set(this.activeStudents.filter(s => this.ctlInScope(s) && this.classById(s.Class_ID)).map(s => s.Class_ID))]
          .sort((a, b) => String(this.className(a)).localeCompare(String(this.className(b)), 'ar', { numeric: true }));
        const cols = [{ h: 'م', w: 6 }, { h: 'الكود', w: 12 }, { h: 'اسم الطالب', w: 32, left: 1 }, { h: 'الدرجة', w: 10 }, { h: 'الدرجة بالحروف', w: 18 }, { h: 'ملاحظات', w: 16 }];
        return { kind, file: 'كشوف رصد فارغة', title: 'كشف رصد درجات', sub: this.ctlTermName + (this.setting('Academic_Year', '') ? ' — العام الدراسي ' + this.setting('Academic_Year', '') : ''),
          sheets: ids.map(id => ({ name: 'فصل ' + this.className(id), title: 'كشف رصد درجات — فصل ' + this.className(id), extra: 'المادة: ........................   الامتحان: ........................   النهاية العظمى: ........',
            cols, rows: this.classStudents(id).map((s, i) => [{ v: i + 1 }, { v: s.Code }, { v: s.Name }, { v: '' }, { v: '' }, { v: '' }]) })), signs: ['معلم المادة', 'المراجع', 'رئيس الكنترول'], pageEach: true };
      }
      return null;
    },

    /* ================= التصدير ================= */
    async ctlExport(kind, fmt) {
      if (this.ctl.busy) return;
      const spec = this.reportSpec(kind);
      if (!spec || !spec.sheets.length || spec.sheets.every(sh => !sh.rows.length)) return this.notify('لا توجد بيانات لهذا التقرير', 'error');
      this.ctl.busy = kind + ':' + fmt;
      try {
        if (fmt === 'xlsx') await this.exportExcel(spec);
        else if (fmt === 'pdf') await this.exportPdf(spec);
        else this.printHtml(spec.title, this.reportHtml(spec), spec.landscape);
      } catch (e) {
        this.notify((e && e.message) || 'تعذر التصدير', 'error');
      } finally { this.ctl.busy = ''; }
    },
    ctlFileName(spec, ext) { return (spec.file + ' - ' + this.ctlScopeName + (this.ctl.term ? ' - ' + this.ctl.term : '') + ' - ' + this.today()).replace(/[\\/:*?"<>|]/g, '-') + '.' + ext; },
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
