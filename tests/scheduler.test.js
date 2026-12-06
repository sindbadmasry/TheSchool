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
console.log(failed ? `${failed} failed` : 'all scheduler tests passed');
process.exit(failed ? 1 : 0);
