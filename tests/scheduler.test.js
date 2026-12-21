// اختبار محرك الجدول: node tests/scheduler.test.js
const assert = require('assert');
const S = require('../scheduler.js');

function check(input, res) {
  const P = input.periods;
  const cls = {}, tch = {}, perDay = {};
  const asg = Object.fromEntries(input.assignments.map(a => [a.id, a]));
  const unav = Object.fromEntries(input.teachers.map(t => [t.id, new Set(t.unavailable || [])]));
  for (const p of res.placements) {
    const k = p.day * P + p.period;
    assert(!cls[p.classId + '|' + k], 'class clash'); cls[p.classId + '|' + k] = 1;
    assert(!tch[p.teacherId + '|' + k], 'teacher clash'); tch[p.teacherId + '|' + k] = 1;
    assert(!unav[p.teacherId].has(p.day + '-' + p.period) || p.locked, 'unavailable');
    const a = asg[p.assignmentId];
    const max = a.maxPerDay || Math.ceil(a.periods / input.days);
    const dk = p.assignmentId + '|' + p.day;
    perDay[dk] = (perDay[dk] || 0) + 1;
    assert(perDay[dk] <= max, 'max per day');
  }
}

function school(nClasses, days, periods, opts = {}) {
  const subjects = [['ar', 6], ['ma', 6], ['en', 5], ['sc', 4], ['so', 3], ['re', 2], ['co', 2], ['ar2', 2], ['pe', 2]];
  if (opts.full) subjects.push(['xx', days * periods - 32]);
  const classes = Array.from({ length: nClasses }, (_, i) => ({ id: 'C' + i, name: 'C' + i }));
  const teachers = [], assignments = [];
  subjects.forEach(([sub, n]) => {
    const per = Math.max(1, Math.floor((opts.teacherCap || 24) / n));
    for (let i = 0; i < nClasses; i++) {
      const tid = sub + '-T' + Math.floor(i / per);
      if (!teachers.find(t => t.id === tid)) teachers.push({ id: tid, name: tid, unavailable: [] });
      assignments.push({ id: 'A' + i + sub, classId: 'C' + i, subjectId: sub, teacherId: tid, periods: n });
    }
  });
  if (opts.unavailable) teachers.forEach((t, i) => { t.unavailable = [(i % days) + '-' + (periods - 1), ((i + 2) % days) + '-0']; });
  return { days, periods, classes, teachers, assignments, seed: 7, timeLimitMs: 6000 };
}

const cases = [
  ['demo 6 classes', school(6, 5, 7)],
  ['18 classes + unavailability', school(18, 5, 7, { unavailable: true })],
  ['24 classes full 35/35 slots', school(24, 5, 7, { full: true, teacherCap: 30 })],
  ['30 classes 6 days', school(30, 6, 7, { unavailable: true, teacherCap: 28 })]
];
let failed = 0;
for (const [name, input] of cases) {
  const res = S.generate(input);
  try { check(input, res); } catch (e) { failed++; console.log('FAIL', name, e.message); continue; }
  const st = res.stats;
  console.log(`${res.unplaced.length ? 'PARTIAL' : 'OK'}  ${name}: placed ${st.placed}/${st.total}, classGaps=${st.classGaps}, repeats=${st.repeats}, teacherGaps=${st.teacherGaps}, ${st.ms}ms, attempts=${st.attempts}, errors=${res.errors.length}`);
  if (res.unplaced.length && !res.errors.length) failed++;
}
// locked placement stays put
const inp = school(6, 5, 7);
inp.locked = [{ classId: 'C0', day: 2, period: 3, assignmentId: 'A0ma' }];
const r = S.generate(inp);
assert(r.placements.find(p => p.locked && p.classId === 'C0' && p.day === 2 && p.period === 3 && p.assignmentId === 'A0ma'), 'locked kept');
// overload detection
const bad = school(2, 5, 7); bad.assignments[0].periods = 40;
assert(S.generate(bad).errors.some(e => e.type === 'classOverload'));
// locked cells that no longer fit the plan are reported, not silently lost
{
  const i2 = school(6, 5, 7);
  i2.locked = [{ classId: 'C0', day: 0, period: 0, assignmentId: 'GONE' }, { classId: 'C0', day: 9, period: 0, assignmentId: 'A0ma' }, { classId: 'C1', day: 0, period: 1, assignmentId: 'A0ma' }];
  const r2 = S.generate(i2);
  assert.strictEqual(r2.warnings.filter(w => w.type === 'lockedDropped').length, 3, 'lockedDropped');
}
// subject split across two teachers in the same class is still spread over the week (one per day)
{
  const i3 = { days: 5, periods: 7, seed: 3, timeLimitMs: 1500, classes: [{ id: 'C', name: 'C' }],
    teachers: [{ id: 'T1' }, { id: 'T2' }, { id: 'T3' }],
    assignments: [{ id: 'X1', classId: 'C', subjectId: 'ar', teacherId: 'T1', periods: 3 }, { id: 'X2', classId: 'C', subjectId: 'ar', teacherId: 'T2', periods: 2 },
      { id: 'Y', classId: 'C', subjectId: 'ma', teacherId: 'T3', periods: 5 }] };
  const r3 = S.generate(i3);
  assert.strictEqual(r3.unplaced.length, 0);
  const perDay = {}; r3.placements.filter(p => p.subjectId === 'ar').forEach(p => { perDay[p.day] = (perDay[p.day] || 0) + 1; });
  assert(Object.values(perDay).every(n => n === 1), 'split subject spread: ' + JSON.stringify(perDay));
}
// "fill missing": every existing cell is kept where it is, only missing units are added
{
  const i4 = school(6, 5, 7);
  const full = S.generate(i4);
  const keep = full.placements.filter((p, i) => i % 3);              // drop a third
  i4.locked = keep.map(p => ({ classId: p.classId, day: p.day, period: p.period, assignmentId: p.assignmentId }));
  const r4 = S.generate(i4);
  check(i4, r4);
  assert.strictEqual(r4.unplaced.length, 0, 'fill placed all');
  keep.forEach(p => assert(r4.placements.find(q => q.classId === p.classId && q.day === p.day && q.period === p.period && q.assignmentId === p.assignmentId), 'kept'));
}
// مدرسة ابتدائي بالخطة الافتراضية (الفترة = حصتان، حد المادة 2 في اليوم): لا مادة متفرقة في اليوم أبداً، ووضع الفترة يعطي حصصاً متتالية
{
  const G13 = [['ar', 9], ['en', 5], ['ma', 7], ['re', 5], ['pe', 2], ['to', 1]];
  const G46 = [['ar', 9], ['en', 4], ['ma', 6], ['sc', 3], ['so', 3], ['re', 4], ['art', 2], ['ict', 1], ['maj', 1], ['mu', 1], ['pe', 2]];
  const classes = [], teachers = [], assignments = [], plan = [];
  for (let g = 1; g <= 6; g++) for (let k = 0; k < 3; k++) { const id = 'C' + g + k; classes.push({ id, name: id }); (g <= 3 ? G13 : G46).forEach(([sb, n]) => plan.push({ c: id, sb, n })); }
  const bySub = {}; plan.forEach(r => (bySub[r.sb] = bySub[r.sb] || []).push(r));
  Object.keys(bySub).forEach(sb => { let t = null, load = 0, i = 0;
    bySub[sb].forEach(r => { if (!t || load + r.n > 24) { t = sb + '-T' + (i++); teachers.push({ id: t, name: t, unavailable: [] }); load = 0; } load += r.n; assignments.push({ id: r.c + r.sb, classId: r.c, subjectId: r.sb, teacherId: t, periods: r.n, maxPerDay: 2 }); }); });
  const base = { days: 5, periods: 8, classes, teachers, assignments, seed: 5, timeLimitMs: 3000 };
  const splitDays = res => { const g = {}; res.placements.forEach(p => { const k = p.classId + p.subjectId + '|' + p.day; (g[k] = g[k] || []).push(p.period); });
    let split = 0, dbl = 0; Object.values(g).forEach(l => { if (l.length > 1) { l.sort((a, b) => a - b); dbl++; if (l[l.length - 1] - l[0] !== l.length - 1) split++; } }); return { split, dbl }; };
  for (const pairs of [false, true]) {
    const inp = Object.assign({}, base, { pairs });
    const res = S.generate(inp);
    check(inp, res);
    const x = splitDays(res);
    assert.strictEqual(res.unplaced.length, 0, 'primary placed all');
    assert.strictEqual(x.split, 0, 'no split subject in a day (pairs=' + pairs + ')');
    assert.strictEqual(res.stats.splits, 0);
    console.log(`OK  primary plan pairs=${pairs}: placed ${res.stats.placed}/${res.stats.total}, doubles=${x.dbl}, singles=${res.stats.singles}, classGaps=${res.stats.classGaps}, teacherGaps=${res.stats.teacherGaps}, ${res.stats.ms}ms`);
    if (pairs) assert(res.stats.singles <= 63 + 15, 'pairs mostly doubles: singles=' + res.stats.singles);
  }
  // 36 حصة على 7 حصص يومياً: خطأ واضح بالفصل والعدد
  const ov = S.generate(Object.assign({}, base, { periods: 7, timeLimitMs: 800 }));
  assert(ov.errors.some(e => e.type === 'classOverload' && e.load === 36 && e.slots === 35));
}
// أولوية المواد (النجمة): العربي والرياضيات في أول حصص اليوم ولا تسبقهما مادة أخرى في يوم الفصل
{
  const G = [['ar', 8], ['ma', 6], ['en', 5], ['sc', 4], ['so', 3], ['re', 3], ['art', 2], ['pe', 2]];
  const classes = [], teachers = [], assignments = [];
  for (let k = 0; k < 6; k++) classes.push({ id: 'C' + k, name: 'C' + k });
  G.forEach(([sb, n]) => { for (let k = 0; k < 6; k++) { const t = sb + '-T' + (sb === 'ar' || sb === 'ma' ? k : Math.floor(k / 3)); if (!teachers.find(x => x.id === t)) teachers.push({ id: t, name: t, unavailable: [] }); assignments.push({ id: 'C' + k + sb, classId: 'C' + k, subjectId: sb, teacherId: t, periods: n, priority: sb === 'ar' || sb === 'ma' }); } });
  const inp = { days: 5, periods: 7, classes, teachers, assignments, seed: 9, timeLimitMs: 3000, priorityFirst: true };
  const res = S.generate(inp);
  check(inp, res);
  assert.strictEqual(res.unplaced.length, 0, 'priority placed all');
  const late = rs => { let n = 0; const g = {}; rs.placements.forEach(p => { (g[p.classId + '|' + p.day] = g[p.classId + '|' + p.day] || []).push(p); });
    Object.values(g).forEach(l => { const pr = l.filter(p => p.subjectId === 'ar' || p.subjectId === 'ma').map(p => p.period), other = l.filter(p => !(p.subjectId === 'ar' || p.subjectId === 'ma')).map(p => p.period);
      pr.forEach(p => { n += other.filter(o => o < p).length; if (p >= pr.length) n++; }); }); return n; };
  assert.strictEqual(late(res), 0, 'priority subjects first in every class day');
  assert.strictEqual(res.stats.priorityLate, 0);
  const off = S.generate(Object.assign({}, inp, { priorityFirst: false }));
  console.log(`OK  priority first: late=${late(res)} (without option: ${late(off)}), classGaps=${res.stats.classGaps}, teacherGaps=${res.stats.teacherGaps}, ${res.stats.ms}ms`);
  assert(late(off) > 0, 'option changes the result');
}
// القاعدة الإلزامية في حالة مستحيلة جزئياً: معلم عربي واحد لثلاثة فصول — قد تبقى حصص أو فراغات أول اليوم، لكن لا نجمة بعد مادة عادية أبداً
{
  const G = [['ar', 8], ['ma', 6], ['en', 5], ['sc', 4], ['so', 3], ['re', 3], ['art', 2], ['pe', 2]];
  const classes = [], teachers = [], assignments = [];
  for (let k = 0; k < 3; k++) classes.push({ id: 'C' + k, name: 'C' + k });
  G.forEach(([sb, n]) => { for (let k = 0; k < 3; k++) { const t = sb + '-T' + (sb === 'ar' ? 0 : k); if (!teachers.find(x => x.id === t)) teachers.push({ id: t, name: t, unavailable: [] }); assignments.push({ id: 'C' + k + sb, classId: 'C' + k, subjectId: sb, teacherId: t, periods: n, priority: sb === 'ar' }); } });
  const inp = { days: 5, periods: 7, classes, teachers, assignments, seed: 3, timeLimitMs: 2000, priorityFirst: true };
  const res = S.generate(inp);
  check(inp, res);
  let inv = 0; const g = {};
  res.placements.forEach(p => { (g[p.classId + '|' + p.day] = g[p.classId + '|' + p.day] || []).push(p); });
  Object.values(g).forEach(l => l.filter(p => p.subjectId === 'ar').forEach(p => { inv += l.filter(o => o.subjectId !== 'ar' && o.period < p.period).length; }));
  assert.strictEqual(inv, 0, 'hard rule: no star lesson after a normal lesson');
  assert.strictEqual(res.stats.priorityLate, 0);
  console.log(`OK  priority hard rule (1 shared star teacher): inversions=0, unplaced=${res.unplaced.length}, lateStart=${res.stats.priorityLateStart}, ${res.stats.ms}ms`);
}
// أقصى جهد: معلم عربي ومعلم رياضيات لكل 3 فصول (معلمو النجمة مشتركون) — الحل الكامل ممكن ويجب أن يصل إليه:
// لا مخالفات، ولا حصص متبقية، ولا يوم فيه حصة فارغة قبل مادة النجمة
{
  const subs = [['ar', 6], ['ma', 6], ['en', 5], ['sc', 4], ['so', 3], ['re', 2], ['ict', 2], ['art', 2], ['pe', 2]];
  const classes = [], teachers = [], assignments = [];
  for (let k = 0; k < 6; k++) classes.push({ id: 'C' + k, name: 'C' + k });
  subs.forEach(([sb, n]) => classes.forEach((c, k) => {
    const t = sb + '-T' + (['ar', 'ma', 'en'].includes(sb) ? Math.floor(k / 3) : 0);
    if (!teachers.find(x => x.id === t)) teachers.push({ id: t, name: t, unavailable: [] });
    assignments.push({ id: c.id + sb, classId: c.id, subjectId: sb, teacherId: t, periods: n, priority: sb === 'ar' || sb === 'ma' });
  }));
  const inp = { days: 5, periods: 7, classes, teachers, assignments, seed: 21, timeLimitMs: 4000, priorityFirst: true };
  const res = S.generate(inp);
  check(inp, res);
  const by = {}; let inv = 0, late = 0;
  const isPr = p => p.subjectId === 'ar' || p.subjectId === 'ma';
  res.placements.forEach(p => { (by[p.classId + '|' + p.day] = by[p.classId + '|' + p.day] || []).push(p); });
  Object.values(by).forEach(l => { const occ = new Set(l.map(p => p.period)), pr = l.filter(isPr);
    pr.forEach(p => { inv += l.filter(o => o.period < p.period && !isPr(o)).length; });
    if (pr.some(p => { for (let q = 0; q < p.period; q++) if (!occ.has(q)) return true; return false; })) late++; });
  assert.strictEqual(res.unplaced.length, 0, 'all placed');
  assert.strictEqual(inv, 0, 'hard rule');
  assert.strictEqual(res.stats.priorityLateStart, late, 'stat = days with an empty period before a star lesson');
  assert.strictEqual(late, 0, 'shared star teachers: every star lesson at the start of the day with no empty period before it');
  console.log(`OK  priority max effort (shared star teachers): lateDays=0, rebuilds=${res.stats.rebuilds}, classGaps=${res.stats.classGaps}, repeats=${res.stats.repeats}, ${res.stats.ms}ms`);
}
// عدد حصص مختلف ليوم معيّن: الخميس (اليوم 4) 5 حصص لكل الفصول، ويوم 8 حصص لفصل واحد
{
  const inp = school(6, 5, 8);
  inp.classes.forEach(c => { c.periods = 7; c.dayPeriods = [7, 7, 7, 7, 5]; });
  inp.classes[0].dayPeriods = [8, 7, 7, 7, 5];
  inp.timeLimitMs = 3000;
  const res = S.generate(inp);
  check(inp, res);
  const lim = (c, d) => inp.classes.find(x => x.id === c).dayPeriods[d];
  assert(res.placements.every(p => p.period < lim(p.classId, p.day)), 'no lesson after the day end');
  assert.strictEqual(res.unplaced.length, 0, 'fixed short day: all placed');
  assert(res.placements.some(p => p.classId === 'C0' && p.day === 0 && p.period === 7) || res.stats.placed === res.stats.total, 'long day usable');
  console.log(`OK  fixed day periods: Thu=5 (C0 Sun=8), placed ${res.stats.placed}/${res.stats.total}, ${res.stats.ms}ms`);
}
// يوم تلقائي: يوم واحد 4 حصص للمدرسة كلها، والمعلم ma-T0 غير متاح يوم الاثنين كله ← الأفضل أن يكون الاثنين هو اليوم القصير
{
  const inp = school(6, 5, 7);
  const t = inp.teachers.find(x => x.id === 'ma-T0');
  t.unavailable = [0, 1, 2, 3, 4, 5, 6].map(p => '1-' + p);
  inp.autoDays = [{ classIds: [], periods: 4, count: 1 }];
  inp.timeLimitMs = 5000;
  const res = S.generate(inp);
  check(inp, res);
  assert(Array.isArray(res.chosenDays) && res.chosenDays.length === 1 && res.chosenDays[0].days.length === 1, JSON.stringify(res.chosenDays));
  const d = res.chosenDays[0].days[0];
  assert(res.placements.every(p => p.day !== d || p.period < 4), 'chosen short day respected');
  assert.strictEqual(res.unplaced.length, 0, 'auto day: all placed');
  console.log(`OK  auto short day: chose day ${d} of ${res.stats.candidates} candidates, classGaps=${res.stats.classGaps}, ${res.stats.ms}ms`);
}
// نطاق الحصص: الرياضيات من الحصة 1 للحصة 3 (0..2) قدر الإمكان
{
  const inp = school(6, 5, 7);
  inp.assignments.forEach(a => { if (a.subjectId === 'ma') a.range = [0, 2]; });
  inp.timeLimitMs = 3000;
  const res = S.generate(inp);
  check(inp, res);
  const ma = res.placements.filter(p => p.subjectId === 'ma'), out = ma.filter(p => p.period > 2).length;
  assert.strictEqual(res.unplaced.length, 0, 'range: all placed');
  assert.strictEqual(res.stats.rangeOut, out, 'stat = lessons outside the range');
  // الحد الأدنى الممكن: معلم الرياضيات له 3 خانات داخل النطاق في اليوم فقط (15 في الأسبوع)
  const load = {}; ma.forEach(p => { load[p.teacherId] = (load[p.teacherId] || 0) + 1; });
  const minOut = Object.values(load).reduce((n, l) => n + Math.max(0, l - 3 * inp.days), 0);
  assert(out <= minOut + 1, 'range respected as much as possible: ' + out + ' (min ' + minOut + ')');
  const base = S.generate(Object.assign(school(6, 5, 7), { timeLimitMs: 3000 }));
  const baseOut = base.placements.filter(p => p.subjectId === 'ma' && p.period > 2).length;
  console.log(`OK  subject period range: math outside 1-3 = ${out}/${ma.length} (without range: ${baseOut}), classGaps=${res.stats.classGaps}`);
}
// توازن أيام الفصل: 32 حصة على 5 أيام × 8 = 6 أو 7 كل يوم، ومع يوم قصير بنسبة حصصه
{
  const perDay = (inp, res) => { const m = {}; res.placements.forEach(p => { const k = p.classId; (m[k] = m[k] || Array(inp.days).fill(0))[p.day]++; }); return m; };
  const spread = m => Math.max(...Object.values(m).map(a => Math.max(...a) - Math.min(...a)));
  const star = inp => { inp.priorityFirst = true; inp.assignments.forEach(a => { if (a.subjectId === 'ar' || a.subjectId === 'ma') a.priority = true; }); return inp; };
  // بدون أولوية، ومع أولوية النجمة ومعلمو النجمة يكفون لبدء كل الأيام بها: متوازن تماماً بلا فراغات ولا أيام متأخرة
  for (const prio of [false, true]) {
    const inp = prio ? star(school(6, 5, 8, { teacherCap: 12 })) : school(6, 5, 8); inp.timeLimitMs = 3000;
    const res = S.generate(inp); check(inp, res);
    assert.strictEqual(res.unplaced.length, 0);
    const m = perDay(inp, res);
    assert(Object.values(m).every(a => a.every(n => n === 6 || n === 7)), 'balanced days: ' + JSON.stringify(m));
    assert.strictEqual(res.stats.dayImbalance, 0); assert.strictEqual(res.stats.classGaps, 0); assert.strictEqual(res.stats.splits, 0);
    if (prio) { assert.strictEqual(res.stats.priorityLate, 0); assert.strictEqual(res.stats.priorityLateStart, 0); }
    console.log(`OK  balanced days${prio ? ' + priority' : ''}: per day ${JSON.stringify(Object.values(m)[0])}, spread=${spread(m)}, imbalance=${res.stats.dayImbalance}, classGaps=${res.stats.classGaps}, late=${res.stats.priorityLate || 0}`);
  }
  // حالة صعبة: معلم النجمة مشترك بين 4 فصول فبعض الأيام تبدأ متأخرة حتماً — التوازن لا يكسر القاعدة أبداً ويقترب من التساوي
  {
    const inp = star(school(6, 5, 8)); inp.timeLimitMs = 3000;
    const res = S.generate(inp); check(inp, res);
    const m = perDay(inp, res);
    assert(res.unplaced.length === 0 && res.stats.priorityLate === 0 && res.stats.dayImbalance <= 8, 'hard priority balance: ' + JSON.stringify(m) + ' ' + res.stats.dayImbalance);
    console.log(`OK  balanced days + shared star teachers: spread=${spread(m)}, imbalance=${res.stats.dayImbalance}, classGaps=${res.stats.classGaps}, lateDays=${res.stats.priorityLateStart}, inversions=0`);
  }
  // يوم مخصص: الخميس 4 حصص ← نصيبه أقل (32 × 4/36 ≈ 3.6) وباقي الأيام 7.1
  const inp = school(6, 5, 8); inp.timeLimitMs = 3000;
  inp.classes.forEach(c => { c.dayPeriods = [8, 8, 8, 8, 4]; });
  const res = S.generate(inp); check(inp, res);
  const m = perDay(inp, res);
  assert(Object.values(m).every(a => a[4] <= 4 && a.slice(0, 4).every(n => n >= 7 && n <= 8)), 'proportional days: ' + JSON.stringify(m));
  console.log(`OK  custom short day keeps proportion: ${JSON.stringify(Object.values(m)[0])}, imbalance=${res.stats.dayImbalance}`);
}
// كسر النجمة لتوازن الأيام (priorityBalance): فصل 30 حصة (6 يومياً)، مادة نجمة حصة كل يوم ومعلمها غير متاح
// أول 4 حصص يوم 0 — مع الالتزام بالقاعدة يبدأ يوم 0 متأخراً وحصصه أقل؛ مع الخيار تُكسر نجمة واحدة فقط
{
  const forced = (pb, nMax, unav) => {
    const teachers = [{ id: 'TS', name: 'TS', unavailable: unav === false ? [] : ['0-0', '0-1', '0-2', '0-3'] }];
    const assignments = [{ id: 'AS', classId: 'C0', subjectId: 'S', teacherId: 'TS', periods: 5, maxPerDay: 1, priority: true }];
    for (let i = 1; i <= 5; i++) { teachers.push({ id: 'T' + i, name: 'T' + i, unavailable: [] }); assignments.push({ id: 'A' + i, classId: 'C0', subjectId: 'N' + i, teacherId: 'T' + i, periods: 5, maxPerDay: nMax }); }
    return { days: 5, periods: 8, classes: [{ id: 'C0', name: 'C0' }], teachers, assignments, priorityFirst: true, priorityBalance: pb, seed: 3, timeLimitMs: 2000 };
  };
  const days = r => { const m = Array(5).fill(0); r.placements.forEach(p => m[p.day]++); return m; };
  // بدون الخيار: القاعدة لا تُكسر أبداً (يوم 0 = النجمة في الحصة 5 وقبلها فراغ)
  const strict = S.generate(forced(false, 2)); check(forced(false, 2), strict);
  assert.strictEqual(strict.stats.priorityLate, 0, 'strict: no star after normal');
  assert(strict.stats.dayImbalance >= 2, 'strict: day 0 is short ' + JSON.stringify(days(strict)));
  // مع الخيار: الأيام متساوية بكسر نجمة واحدة في أقرب مكان متاح لمعلمها (الحصة 5)، بلا فراغات ولا أيام متأخرة
  const bal = S.generate(forced(true, 2)); check(forced(true, 2), bal);
  assert.deepStrictEqual(days(bal), [6, 6, 6, 6, 6], 'balanced with one break: ' + JSON.stringify(days(bal)));
  assert.strictEqual(bal.stats.priorityBroken, 1, 'exactly one star broken'); assert.strictEqual(bal.stats.priorityBrokenNew, 1);
  assert.strictEqual(bal.stats.priorityBalance, true);
  assert(bal.stats.strictImbalance >= 2 && bal.stats.priorityBroken <= bal.stats.strictImbalance - bal.stats.dayImbalance, 'breaks never exceed the balance gain');
  assert.strictEqual(bal.placements.find(p => p.subjectId === 'S' && p.day === 0).period, 4, 'star as early as its teacher allows');
  assert.strictEqual(bal.stats.classGaps, 0); assert.strictEqual(bal.stats.priorityLateStart, 0);
  // مستحيل مع القاعدة (حد المادة حصة في اليوم): حصة تبقى غير موزعة — ومع الخيار تكتمل بكسر نجمة واحدة
  const s1 = S.generate(forced(false, 1)), b1 = S.generate(forced(true, 1));
  assert.strictEqual(s1.stats.placed, 29, 'strict leaves the star lesson that cannot fit'); assert.strictEqual(s1.stats.priorityLate, 0);
  assert.strictEqual(b1.stats.placed, 30, 'with the option all lessons are placed'); assert.strictEqual(b1.stats.priorityBroken, 1);
  // الخيار مفعل لكن التوازن ممكن مع القاعدة: لا كسر إطلاقاً
  const none = S.generate(forced(true, 2, false)); check(forced(true, 2, false), none);
  assert.strictEqual(none.stats.priorityLate, 0, 'no break when not needed'); assert.strictEqual(none.stats.priorityBalance, false); assert.strictEqual(none.stats.dayImbalance, 0);
  console.log(`OK  break star only for day balance: strict ${JSON.stringify(days(strict))} imbalance=${strict.stats.dayImbalance} → ${JSON.stringify(days(bal))} with ${bal.stats.priorityBroken} break; impossible case placed ${s1.stats.placed} → ${b1.stats.placed}; not needed → 0 breaks`);
}
console.log(failed ? `${failed} failed` : 'all scheduler tests passed');
process.exit(failed ? 1 : 0);
