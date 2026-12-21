/**
 * محرك توليد جدول الحصص تلقائياً
 * ------------------------------------------------------------
 * يعمل بالكامل في المتصفح (بدون خادم) على مرحلتين:
 *  1) الإنشاء: توزيع كل الحصص مع احترام القيود الإلزامية بطريقة "الإزاحة" (ejection chains):
 *     لو الحصة لا تجد خانة فاضية، تأخذ أنسب خانة وتُزيح الحصص المتعارضة لتُعاد جدولتها، مع قائمة تابو تمنع الدوران.
 *  2) التحسين: محاكاة التلدين (simulated annealing) بتبديل/نقل الحصص لتقليل:
 *     الفراغات في يوم الفصل، تكرار المادة في نفس اليوم، والفراغات في يوم المعلم.
 *
 * القيود الإلزامية:
 *  - لا يدرّس المعلم فصلين في نفس الحصة، ولا يكون للفصل حصتان في نفس الوقت.
 *  - أوقات عدم تواجد المعلم.
 *  - الحد الأقصى لحصص المادة في اليوم (تلقائي = ceil(حصص الأسبوع / عدد الأيام)).
 *  - الحد الأقصى لحصص المعلم في اليوم (اختياري).
 *  - الحصص المثبتة (المقفولة) لا تتحرك.
 *
 * أولوية المواد (priorityFirst + assignment.priority) — قيد إلزامي:
 *  - في يوم الفصل لا تأتي حصة مادة «نجمة» أبداً بعد حصة مادة عادية (النجمة كلها أولاً ثم العادية).
 *  - الخانة الفارغة قبل مادة النجمة مسموحة لكنها مكلفة جداً (يحاول التوليد أن تبدأ النجمة من الحصة الأولى).
 *  - لو تعذّر توزيع حصة مع احترام القيد تبقى «غير موزعة» ولا يُكسر القيد (عدا حصص مثبتة يدوياً).
 *  - البحث يبذل جهداً أكبر: محاولات إنشاء كثيرة ثم «إصلاح» بسلاسل الإزاحة للحصص المتبقية، ثم تحسين،
 *    ثم «هدم وإعادة بناء» لأيام الفصول التي فيها خانة فارغة قبل حصة نجمة، ثم تحسين نهائي لا يزيد هذه الأيام.
 *
 * عدد حصص مختلف لكل يوم:
 *  - class.dayPeriods = [عدد حصص الفصل في كل يوم] (اختياري، وإلا class.periods أو periods لكل الأيام).
 *  - autoDays = [{ classIds, periods, count }]: «count يوم في الأسبوع بعدد periods حصة» بدون تحديد اليوم —
 *    التوليد يجرّب اختيارات الأيام ويأخذ الأفضل (الأقل في غير الموزع ثم مخالفات الأولوية ثم التكلفة)، ويرجعه في chosenDays.
 *
 * توازن أيام الفصل — تفضيل قوي:
 *  حصص الفصل تتوزع على الأيام بالتساوي قدر الإمكان (مثلاً 37 حصة على 5 أيام = 7 أو 8 كل يوم).
 *  لو للأيام أعداد حصص مخصصة (dayPeriods/autoDays) يكون نصيب اليوم بنسبة حصصه (اليوم القصير يأخذ أقل).
 *  يرجع مجموع البعد عن النصيب في stats.dayImbalance (0 = متوازن تماماً).
 *
 * نطاق حصص المادة (assignment.range = [من، إلى] بالترقيم من 0) — تفضيل وليس قيداً:
 *  الحصة خارج النطاق مكلفة (أكثر كلما بعدت)، فيضعها التوليد داخله قدر الإمكان، ويرجع عدد الخارجة في stats.rangeOut.
 */
(function (root) {
  'use strict';

  const W_CLASS_GAP = 10;   // خانة فارغة في يوم الفصل قبل آخر حصة
  const W_SPREAD = 4;       // كل حصة إضافية لنفس المادة في نفس اليوم
  const W_TEACHER_GAP = 2;  // فراغ في يوم المعلم بين أول وآخر حصة
  const W_SPLIT = 12;       // نفس المادة مرتين في اليوم لكن غير متتاليتين (مثلاً الحصة 1 والحصة 5)
  const W_SINGLE = 3;       // وضع «الفترة»: حصة منفردة لمادة يمكن جعلها فترة (حصتان متتاليتان)
  const W_PRIORITY = 1000;  // حصة نجمة بعد حصة عادية (لا تحدث إلا مع حصص مثبتة يدوياً — القيد إلزامي)
  const W_PRIORITY_GAP = 8; // خانة فارغة قبل حصة نجمة في يوم الفصل (فوق تكلفة الفراغ العادية)
  const W_RANGE = 8;        // حصة خارج نطاق حصص المادة المفضل
  const W_RANGE_D = 4;      // + لكل حصة بُعد عن النطاق
  const W_DAY_BAL = 14;     // توازن أيام الفصل: كل حصة زيادة/نقص عن نصيب اليوم (وتتضاعف مع البعد)

  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  /** تجهيز المدخلات وفحصها قبل التوليد */
  function prepare(input) {
    const D = Math.max(1, input.days | 0), P = Math.max(1, input.periods | 0), S = D * P;
    const errors = [], warnings = [];
    const classIdx = {}, teacherIdx = {};
    // periods (اختياري): عدد حصص الفصل في اليوم لو أقل من حصص اليوم العامة — الحصص بعده مغلقة للفصل
    // dayPeriods (اختياري): عدد حصص الفصل لكل يوم على حدة
    const classes = (input.classes || []).map((c, i) => {
      classIdx[c.id] = i;
      const pc = c.periods > 0 ? Math.min(P, c.periods | 0) : P;
      const dp = [];
      for (let d = 0; d < D; d++) { const v = c.dayPeriods && c.dayPeriods[d] > 0 ? c.dayPeriods[d] | 0 : pc; dp.push(Math.min(P, v)); }
      const avail = new Uint8Array(S);
      for (let s = 0; s < S; s++) avail[s] = s % P < dp[(s / P) | 0] ? 1 : 0;
      return { id: c.id, name: c.name || c.id, load: 0, periods: pc, dayPeriods: dp, avail, slots: dp.reduce((a, b) => a + b, 0) };
    });
    const teachers = (input.teachers || []).map((t, i) => {
      teacherIdx[t.id] = i;
      const avail = new Uint8Array(S).fill(1);
      (t.unavailable || []).forEach(k => {
        const m = /^(\d+)-(\d+)$/.exec(String(k));
        if (m && +m[1] < D && +m[2] < P) avail[(+m[1]) * P + (+m[2])] = 0;
      });
      let availCount = 0; for (let s = 0; s < S; s++) availCount += avail[s];
      return { id: t.id, name: t.name || t.id, maxPerDay: Math.max(0, t.maxPerDay | 0), avail, availCount, load: 0 };
    });

    const assignments = [], groupIdx = {}, groupTotal = [], groupClass = [];
    let G = 0;
    (input.assignments || []).forEach(a => {
      const c = classIdx[a.classId], t = teacherIdx[a.teacherId];
      const n = Math.max(0, a.periods | 0);
      if (c === undefined || t === undefined || !n) { warnings.push({ type: 'skip', assignmentId: a.id }); return; }
      const maxPerDay = a.maxPerDay > 0 ? a.maxPerDay | 0 : Math.ceil(n / D);
      // المجموعة = الفصل + المادة (لو المادة مقسومة على أكثر من معلم يبقى التوزيع على الأيام للمادة كلها)
      const gk = c + '|' + a.subjectId;
      const g = groupIdx[gk] === undefined ? (groupIdx[gk] = G++) : groupIdx[gk];
      groupTotal[g] = (groupTotal[g] || 0) + n; groupClass[g] = c;
      // نطاق الحصص المفضل [من، إلى] (يُقص على حدود اليوم)
      let range = null;
      if (Array.isArray(a.range) && a.range.length === 2) {
        const lo = Math.max(0, a.range[0] | 0), hi = Math.min(P - 1, a.range[1] | 0);
        if (lo <= hi && (lo > 0 || hi < P - 1)) range = [lo, hi];
      }
      assignments.push({ id: a.id, c, t, g, subjectId: a.subjectId, n, maxPerDay, label: a.label || a.subjectId, priority: !!(input.priorityFirst && a.priority), range });
      classes[c].load += n; teachers[t].load += n;
    });

    classes.forEach(c => { if (c.load > c.slots) errors.push({ type: 'classOverload', name: c.name, load: c.load, slots: c.slots, periods: c.periods }); });
    teachers.forEach(t => {
      if (t.load > t.availCount) errors.push({ type: 'teacherOverload', name: t.name, load: t.load, slots: t.availCount });
      else if (t.maxPerDay && t.load > t.maxPerDay * D) errors.push({ type: 'teacherDayLimit', name: t.name, load: t.load, slots: t.maxPerDay * D });
    });
    assignments.forEach(a => {
      if (a.n > a.maxPerDay * D) errors.push({ type: 'assignmentDayLimit', name: classes[a.c].name + ' / ' + a.label, load: a.n, slots: a.maxPerDay * D });
    });
    return { D, P, S, G, groupTotal, groupClass, classes, teachers, assignments, errors, warnings, classIdx };
  }

  /**
   * التوليد مع «يوم تلقائي»: يجرّب اختيارات الأيام (بحث قصير لكل اختيار) ثم يكمل على أفضلها بباقي الوقت.
   * بدون autoDays = توليد عادي.
   */
  function generate(input) {
    const rules = (input.autoDays || []).filter(r => r && r.periods > 0 && r.count > 0);
    const D = Math.max(1, input.days | 0);
    if (!rules.length) return generateOne(input);
    const started = now(), total = input.timeLimitMs || 5000;
    // اختيارات كل قاعدة: كل مجموعات count يوم من الأسبوع
    const combos = k => { const out = []; const rec = (start, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let d = start; d < D; d++) { cur.push(d); rec(d + 1, cur); cur.pop(); } }; rec(0, []); return out; };
    const perRule = rules.map(r => combos(Math.min(D, r.count | 0)));
    let cands = [[]];
    perRule.forEach(opts => { const next = []; cands.forEach(c => opts.forEach(o => next.push(c.concat([o])))); cands = next; });
    // اختيارات كثيرة: عينة ثابتة (نفس البذرة = نفس العينة)
    const MAX_C = 16;
    if (cands.length > MAX_C) {
      const r = rng(((input.seed >>> 0) || 12345) ^ 0x51ed27);
      for (let i = cands.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = cands[i]; cands[i] = cands[j]; cands[j] = t; }
      cands = cands.slice(0, MAX_C);
    }
    const withDays = choice => {
      const P = Math.max(1, input.periods | 0);
      const classes = (input.classes || []).map(c => {
        const base = c.periods > 0 ? Math.min(P, c.periods | 0) : P;
        const dp = []; for (let d = 0; d < D; d++) dp.push(c.dayPeriods && c.dayPeriods[d] > 0 ? c.dayPeriods[d] | 0 : base);
        return Object.assign({}, c, { dayPeriods: dp });
      });
      rules.forEach((r, i) => {
        const ids = r.classIds && r.classIds.length ? new Set(r.classIds.map(String)) : null;
        classes.forEach(c => { if (!ids || ids.has(String(c.id))) choice[i].forEach(d => { c.dayPeriods[d] = r.periods | 0; }); });
      });
      return Object.assign({}, input, { classes, autoDays: null });
    };
    const keyOf = res => { const un = res.unplaced.reduce((n, x) => n + x.count, 0) + (res.errors.length ? 1e6 : 0); return [un, res.stats.priorityLate || 0, res.stats.priorityLateStart || 0, res.stats.score]; };
    const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
    const share = Math.max(150, (total * 0.45) / cands.length);
    let best = null, bestKey = null, bestChoice = null;
    cands.forEach(choice => {
      const res = generateOne(Object.assign(withDays(choice), { timeLimitMs: share }));
      const k = keyOf(res);
      if (!best || less(k, bestKey)) { best = res; bestKey = k; bestChoice = choice; }
    });
    // تكملة البحث على أفضل اختيار بباقي الوقت (ونحتفظ بالأفضل من الاثنين)
    const left = total - (now() - started);
    if (left > 300) {
      const res = generateOne(Object.assign(withDays(bestChoice), { timeLimitMs: left, seed: ((input.seed >>> 0) || 12345) + 7 }));
      if (!less(bestKey, keyOf(res))) best = res;
    }
    best.chosenDays = rules.map((r, i) => ({ index: i, days: bestChoice[i], periods: r.periods | 0 }));
    best.stats.candidates = cands.length;
    best.stats.ms = Math.round(now() - started);
    return best;
  }

  function generateOne(input) {
    const started = now();
    const timeLimit = input.timeLimitMs || 5000;
    const prep = prepare(input);
    const { D, P, S, G, groupTotal, groupClass, classes, teachers, assignments } = prep;
    // «الفترة»: المادة تأتي حصتين متتاليتين في اليوم بدل حصة واحدة كل يوم
    const pairs = !!input.pairs;
    const C = classes.length, T = teachers.length, A = assignments.length;

    // الحصص (وحدات)
    const unitA = [], unitLocked = [], lockedSlot = [];
    const placedCount = new Array(A).fill(0);
    const asgIndex = {}; assignments.forEach((a, i) => { asgIndex[a.id] = i; });
    // الحصص المقفولة أولاً
    (input.locked || []).forEach(l => {
      const ai = asgIndex[l.assignmentId];
      if (ai === undefined || placedCount[ai] >= assignments[ai].n || l.day >= D || l.period >= P || (l.classId !== undefined && String(l.classId) !== String(classes[assignments[ai].c].id))) {
        prep.warnings.push({ type: 'lockedDropped', assignmentId: l.assignmentId, classId: l.classId, day: l.day, period: l.period });
        return;
      }
      placedCount[ai]++;
      unitA.push(ai); unitLocked.push(1); lockedSlot.push(l.day * P + l.period);
    });
    assignments.forEach((a, ai) => {
      for (let k = placedCount[ai]; k < a.n; k++) { unitA.push(ai); unitLocked.push(0); lockedSlot.push(-1); }
    });
    const U = unitA.length;
    const unitC = unitA.map(ai => assignments[ai].c), unitT = unitA.map(ai => assignments[ai].t), unitG = unitA.map(ai => assignments[ai].g);
    const unitPr = new Uint8Array(U); for (let u = 0; u < U; u++) unitPr[u] = assignments[unitA[u]].priority ? 1 : 0;
    const anyPr = unitPr.some(x => x);
    // نطاق الحصص المفضل لكل حصة (-1 = بدون)
    const unitLo = new Int8Array(U).fill(-1), unitHi = new Int8Array(U).fill(-1);
    for (let u = 0; u < U; u++) { const r = assignments[unitA[u]].range; if (r) { unitLo[u] = r[0]; unitHi[u] = r[1]; } }
    const anyRange = unitLo.some(x => x >= 0);
    const rangeCost = (u, p) => { if (unitLo[u] < 0) return 0; const dist = p < unitLo[u] ? unitLo[u] - p : p > unitHi[u] ? p - unitHi[u] : 0; return dist ? W_RANGE + dist * W_RANGE_D : 0; };
    const PL = { inv: 0, gap: 0 }; // نتيجة priorityLate (كائن واحد يعاد استخدامه)
    // نصيب كل يوم من حصص الفصل: [balLo، balHi] — متساوٍ، أو بنسبة حصص اليوم لو الأيام مختلفة
    const cLoad = new Int32Array(C);
    for (let u = 0; u < U; u++) cLoad[unitC[u]]++;
    const balLo = new Int16Array(C * D), balHi = new Int16Array(C * D);
    for (let c = 0; c < C; c++) {
      const dp = classes[c].dayPeriods, sum = dp.reduce((x, y) => x + y, 0);
      for (let d = 0; d < D; d++) {
        const t = sum ? cLoad[c] * dp[d] / sum : 0;
        balLo[c * D + d] = Math.floor(t + 1e-9); balHi[c * D + d] = Math.min(dp[d], Math.ceil(t - 1e-9));
      }
    }
    const balDev = (c, d, n) => { const k = c * D + d; return n > balHi[k] ? n - balHi[k] : n < balLo[k] ? balLo[k] - n : 0; };
    // مع أولوية النجمة: التوازن يُفعَّل في التحسين النهائي فقط (بعد ضمان بداية اليوم بالنجمة، ومحمياً بعقوبة اليوم المتأخر)
    let balW = anyPr ? 0 : 1, gapMul = 1;
    const balCost = (c, d, n) => { const v = balDev(c, d, n); return v && balW ? balW * W_DAY_BAL * v * (v + 1) / 2 : 0; };
    const classDayN = (st, c, d) => { let n = 0; const b = c * S + d * P; for (let p = 0; p < P; p++) if (st.classOcc[b + p] >= 0) n++; return n; };
    let lateDayW = 0; // عقوبة «يوم متأخر» (خانة فارغة قبل نجمة) — تُرفع في التحسين النهائي حتى لا يزيد عدد هذه الأيام

    let best = null;
    let attempt = 0, repairs = 0, rebuilds = 0;
    const baseSeed = (input.seed >>> 0) || 12345;
    const end = started + timeLimit;
    // لو الفحص المسبق أثبت استحالة توزيع الكل (فصل/معلم أكبر من الخانات) لا فائدة من محاولات كثيرة
    const maxAttempts = prep.errors.length ? 3 : (anyPr ? 400 : 30);
    const conEnd = started + timeLimit * (anyPr ? 0.35 : 0.6);
    do {
      const r = construct(baseSeed + attempt * 7919, conEnd);
      if (anyPr) r.score = fullScore(r.state).score;
      if (!best || r.unplaced.length < best.unplaced.length || (anyPr && r.unplaced.length === best.unplaced.length && r.score < best.score)) best = r;
      attempt++;
    } while ((best.unplaced.length || (anyPr && now() - started < timeLimit * 0.12)) && attempt < maxAttempts && now() < conEnd);

    const st = best.state;
    const rand = rng(baseSeed ^ 0x9e3779b9);
    // الإصلاح: حصص لم توزع → سلاسل إزاحة أطول على أفضل حل، مع تحسين قصير بينها يفتح أماكن جديدة
    if (!prep.errors.length) {
      let stall = 0;
      while (best.unplaced.some(u => !unitLocked[u]) && now() < started + timeLimit * 0.8 && stall < 12) {
        const before = best.unplaced.length, snap = cloneState(st);
        const fixedLocked = best.unplaced.filter(u => unitLocked[u]);
        const left = search(st, best.locked, best.unplaced.filter(u => !unitLocked[u]), rng(baseSeed + 104729 * (++repairs)), 120 * U + 20000, started + timeLimit * 0.8);
        if (left.length + fixedLocked.length <= before) best.unplaced = fixedLocked.concat(left);
        else { restoreState(st, snap); }
        if (best.unplaced.length < before) stall = 0; else stall++;
        if (best.unplaced.some(u => !unitLocked[u])) improve(st, rand, Math.min(started + timeLimit * 0.8, now() + timeLimit * 0.04));
      }
    }
    if (anyPr) {
      // أقصى جهد لقاعدة الأولوية: تحسين ← هدم وإعادة بناء الأيام المتأخرة ← تحسين نهائي لا يزيدها
      const tA = now(), rest = Math.max(0, end - tA);
      improve(st, rand, tA + rest * 0.35);
      rebuildLate(st, best, rand, tA + rest * 0.85);
      // التحسين النهائي: توازن الأيام بدون زيادة فراغات الطلاب (فراغ الطالب أغلى بكثير هنا)
      lateDayW = 1000; balW = 1; gapMul = 4;
      improve(st, rand, end, 0.6);
      lateDayW = 0; gapMul = 1;
    } else {
      const tA = now();
      improve(st, rand, tA + (end - tA) * 0.6);
      gapMul = 4;
      improve(st, rand, end, 0.6);
      gapMul = 1;
    }

    const placements = [];
    for (let u = 0; u < U; u++) {
      const s = st.unitSlot[u];
      if (s < 0) continue;
      const a = assignments[unitA[u]];
      placements.push({ classId: classes[a.c].id, day: Math.floor(s / P), period: s % P, assignmentId: a.id, subjectId: a.subjectId, teacherId: teachers[a.t].id, locked: !!unitLocked[u] });
    }
    const unplacedMap = {};
    for (let u = 0; u < U; u++) {
      if (st.unitSlot[u] >= 0) continue;
      const a = assignments[unitA[u]];
      unplacedMap[a.id] = unplacedMap[a.id] || { assignmentId: a.id, classId: classes[a.c].id, teacherId: teachers[a.t].id, subjectId: a.subjectId, count: 0 };
      unplacedMap[a.id].count++;
    }
    const score = fullScore(st);
    return {
      placements,
      unplaced: Object.keys(unplacedMap).map(k => unplacedMap[k]),
      errors: prep.errors,
      warnings: prep.warnings,
      stats: Object.assign({ total: U, placed: placements.length, attempts: attempt, repairs, rebuilds, ms: Math.round(now() - started) }, score)
    };

    /* ---------------- الحالة ---------------- */
    function newState() {
      return {
        classOcc: new Int32Array(C * S).fill(-1),
        teachOcc: new Int32Array(T * S).fill(-1),
        unitSlot: new Int32Array(U).fill(-1),
        dayA: new Int16Array(A * D),
        dayG: new Int16Array(Math.max(1, G) * D),
        dayT: new Int16Array(T * D)
      };
    }
    function cloneState(st) {
      return { classOcc: st.classOcc.slice(), teachOcc: st.teachOcc.slice(), unitSlot: st.unitSlot.slice(), dayA: st.dayA.slice(), dayG: st.dayG.slice(), dayT: st.dayT.slice() };
    }
    function restoreState(st, x) {
      st.classOcc.set(x.classOcc); st.teachOcc.set(x.teachOcc); st.unitSlot.set(x.unitSlot); st.dayA.set(x.dayA); st.dayG.set(x.dayG); st.dayT.set(x.dayT);
    }
    /** قيد الأولوية: النجمة لا تأتي بعد حصة عادية، والعادية لا تأتي قبل حصة نجمة (في نفس يوم الفصل) */
    function prOK(st, u, s) {
      const base = unitC[u] * S + ((s / P) | 0) * P, p0 = s % P;
      if (unitPr[u]) { for (let p = 0; p < p0; p++) { const x = st.classOcc[base + p]; if (x >= 0 && !unitPr[x]) return false; } }
      else { for (let p = p0 + 1; p < P; p++) { const x = st.classOcc[base + p]; if (x >= 0 && unitPr[x]) return false; } }
      return true;
    }
    function place(st, u, s) {
      const d = (s / P) | 0;
      st.classOcc[unitC[u] * S + s] = u; st.teachOcc[unitT[u] * S + s] = u; st.unitSlot[u] = s;
      st.dayA[unitA[u] * D + d]++; st.dayG[unitG[u] * D + d]++; st.dayT[unitT[u] * D + d]++;
    }
    function remove(st, u) {
      const s = st.unitSlot[u]; if (s < 0) return;
      const d = (s / P) | 0;
      st.classOcc[unitC[u] * S + s] = -1; st.teachOcc[unitT[u] * S + s] = -1; st.unitSlot[u] = -1;
      st.dayA[unitA[u] * D + d]--; st.dayG[unitG[u] * D + d]--; st.dayT[unitT[u] * D + d]--;
    }
    function canPlace(st, u, s) {
      const t = unitT[u], a = assignments[unitA[u]], d = (s / P) | 0;
      if (st.classOcc[unitC[u] * S + s] >= 0 || st.teachOcc[t * S + s] >= 0) return false;
      if (!unitLocked[u] && (!teachers[t].avail[s] || !classes[unitC[u]].avail[s])) return false;
      if (st.dayA[unitA[u] * D + d] >= a.maxPerDay) return false;
      const tm = teachers[t].maxPerDay;
      if (tm && st.dayT[t * D + d] >= tm) return false;
      if (anyPr && !unitLocked[u] && !prOK(st, u, s)) return false;
      return true;
    }

    /* ---------------- المرحلة 1: الإنشاء ---------------- */
    function construct(seed, deadline) {
      const rand = rng(seed);
      const st = newState();
      const locked = new Uint8Array(U);
      const unplaced = [];
      for (let u = 0; u < U; u++) {
        if (unitLocked[u]) {
          const s = lockedSlot[u];
          if (st.classOcc[unitC[u] * S + s] < 0 && st.teachOcc[unitT[u] * S + s] < 0) { place(st, u, s); locked[u] = 1; }
          else unplaced.push(u);
        }
      }
      // ترتيب الصعوبة: المعلم الأكثر ضغطاً (حمل / خانات متاحة) والمادة الأكثر حصصاً أولاً
      const difficulty = new Float64Array(U);
      for (let u = 0; u < U; u++) {
        const t = teachers[unitT[u]], a = assignments[unitA[u]];
        difficulty[u] = t.load / Math.max(1, t.availCount) * 10 + a.n / a.maxPerDay / D + classes[unitC[u]].load / classes[unitC[u]].slots + rand() * 0.5 + (unitPr[u] ? 100 : 0);
      }
      const queue = [];
      for (let u = 0; u < U; u++) if (!locked[u] && st.unitSlot[u] < 0 && !unitLocked[u]) queue.push(u);
      queue.sort((x, y) => difficulty[x] - difficulty[y]); // نسحب من آخر القائمة (الأصعب أولاً)
      const left = search(st, locked, queue, rand, 60 * U + 5000, deadline);
      return { state: st, locked, unplaced: unplaced.concat(left) };
    }

    /**
     * بحث الإزاحة (ejection chains): كل حصة في الطابور تأخذ أنسب خانة، ولو مشغولة تُزيح الحصص المتعارضة
     * (فصل/معلم/حد يومي/قيد الأولوية) فتعود للطابور، مع قائمة تابو تمنع الدوران. يرجع ما لم يوزع.
     */
    function search(st, locked, queue, rand, maxIter, deadline) {
      const tabu = new Int32Array(U * S);
      const ejected = new Int32Array(U);
      const unplaced = [];
      let iter = 0;
      const conf = [];
      while (queue.length && iter < maxIter) {
        iter++;
        if ((iter & 255) === 0 && now() > deadline) break;
        const u = queue.pop();
        const c = unitC[u], t = unitT[u], ai = unitA[u], a = assignments[ai];
        const tm = teachers[t].maxPerDay;
        let bestS = -1, bestCost = Infinity, bestConf = null;
        for (let pass = 0; pass < 2 && bestS < 0; pass++) {
          for (let s = 0; s < S; s++) {
            if (!teachers[t].avail[s] || !classes[c].avail[s]) continue;
            if (pass === 0 && tabu[u * S + s] > iter) continue;
            const d = (s / P) | 0;
            conf.length = 0;
            const co = st.classOcc[c * S + s];
            if (co >= 0) { if (locked[co]) continue; conf.push(co); }
            const to = st.teachOcc[t * S + s];
            if (to >= 0 && to !== co) { if (locked[to]) continue; conf.push(to); }
            // قيد الأولوية: حصص عادية قبل النجمة (أو نجمة بعد العادية) في نفس يوم الفصل تُزاح
            if (anyPr) {
              const base = c * S + d * P, p0 = s % P;
              let bad = false;
              if (unitPr[u]) { for (let p = 0; p < p0; p++) { const x = st.classOcc[base + p]; if (x >= 0 && !unitPr[x] && conf.indexOf(x) < 0) { if (locked[x]) { bad = true; break; } conf.push(x); } } }
              else { for (let p = p0 + 1; p < P; p++) { const x = st.classOcc[base + p]; if (x >= 0 && unitPr[x] && conf.indexOf(x) < 0) { if (locked[x]) { bad = true; break; } conf.push(x); } } }
              if (bad) continue;
            }
            // حد المادة في اليوم
            let sameA = st.dayA[ai * D + d];
            for (let k = 0; k < conf.length; k++) if (unitA[conf[k]] === ai) sameA--;
            if (sameA >= a.maxPerDay) {
              let pick = -1;
              for (let p = 0; p < P; p++) {
                const x = st.classOcc[c * S + d * P + p];
                if (x >= 0 && unitA[x] === ai && !locked[x] && conf.indexOf(x) < 0) { pick = x; break; }
              }
              if (pick < 0) continue;
              conf.push(pick);
            }
            // حد المعلم في اليوم
            if (tm) {
              let sameT = st.dayT[t * D + d];
              for (let k = 0; k < conf.length; k++) if (unitT[conf[k]] === t) sameT--;
              if (sameT >= tm) {
                let pick = -1;
                for (let p = 0; p < P; p++) {
                  const x = st.teachOcc[t * S + d * P + p];
                  if (x >= 0 && !locked[x] && conf.indexOf(x) < 0) { pick = x; break; }
                }
                if (pick < 0) continue;
                conf.push(pick);
              }
            }
            let cost = 0;
            for (let k = 0; k < conf.length; k++) cost += 10 + ejected[conf[k]] * 2;
            cost += sameDayCost(st, u, s, conf) + (s % P) * 0.15 + rand() * 0.5;
            if (anyPr) cost += priorityPlaceCost(st, u, s, conf);
            if (anyRange) cost += rangeCost(u, s % P);
            {
              const c = unitC[u], d = (s / P) | 0, x = st.classOcc[c * S + s];
              const n = classDayN(st, c, d) - (x >= 0 && conf.indexOf(x) >= 0 ? 1 : 0);
              cost += balCost(c, d, n + 1) - balCost(c, d, n);
            }
            if (cost < bestCost) { bestCost = cost; bestS = s; bestConf = conf.slice(); }
          }
        }
        if (bestS < 0) { unplaced.push(u); continue; }
        for (let k = 0; k < bestConf.length; k++) {
          const x = bestConf[k];
          const old = st.unitSlot[x];
          remove(st, x);
          ejected[x]++;
          tabu[x * S + old] = iter + 8 + ((rand() * 10) | 0);
          queue.push(x);
        }
        place(st, u, bestS);
      }
      while (queue.length) unplaced.push(queue.pop());
      return unplaced;
    }

    /* ---------------- التكلفة ---------------- */
    /** تكلفة وضع الوحدة u في الخانة s بالنسبة لحصص نفس المادة في نفس اليوم (للإنشاء) */
    function sameDayCost(st, u, s, conf) {
      const g = unitG[u], c = unitC[u], d = (s / P) | 0, p0 = s % P;
      let n = 0, adj = false;
      for (let p = 0; p < P; p++) {
        const x = st.classOcc[c * S + d * P + p];
        if (x < 0 || unitG[x] !== g || conf.indexOf(x) >= 0) continue;
        n++; if (p === p0 - 1 || p === p0 + 1) adj = true;
      }
      if (!n) return 0;
      if (!adj) return W_SPLIT + n * 3;
      return pairs ? (n === 1 ? -4 : (n - 1) * W_SPREAD) : n * W_SPREAD / 2;
    }
    /**
     * أولوية المواد عند الإنشاء: النجمة تفضّل أول اليوم وتتجنب ترك خانات فارغة قبلها،
     * والعادية تتجنب الخانات التي قبلها فراغ لم تملؤه النجمة بعد (حتى لا تحجز مكان النجمة)
     */
    function priorityPlaceCost(st, u, s, conf) {
      const base = unitC[u] * S + ((s / P) | 0) * P, p0 = s % P;
      let empty = 0;
      for (let p = 0; p < p0; p++) { const x = st.classOcc[base + p]; if (x < 0 || conf.indexOf(x) >= 0) empty++; }
      return unitPr[u] ? p0 * 2 + empty * 6 : empty * 1.5;
    }
    /** في يوم الفصل: inv = (حصة نجمة، حصة عادية قبلها)، gap = (حصة نجمة، خانة فارغة قبلها) */
    function priorityLate(st, c, d) {
      let normal = 0, empty = 0, inv = 0, gap = 0;
      const base = c * S + d * P, avail = classes[c].avail;
      for (let p = 0; p < P; p++) {
        const x = st.classOcc[base + p];
        if (x < 0) { if (avail[d * P + p]) empty++; }
        else if (unitPr[x]) { inv += normal; gap += empty; }
        else normal++;
      }
      PL.inv = inv; PL.gap = gap;
      return PL;
    }
    function classDayCost(st, c, d) {
      let last = -1;
      for (let p = P - 1; p >= 0; p--) if (st.classOcc[c * S + d * P + p] >= 0) { last = p; break; }
      let gaps = 0, rc = 0;
      for (let p = 0; p < last; p++) if (st.classOcc[c * S + d * P + p] < 0) gaps++;
      if (anyRange) for (let p = 0; p <= last; p++) { const x = st.classOcc[c * S + d * P + p]; if (x >= 0) rc += rangeCost(x, p); }
      rc += balCost(c, d, last + 1 - gaps);
      if (!anyPr) return gaps * W_CLASS_GAP * gapMul + rc;
      const x = priorityLate(st, c, d);
      return gaps * W_CLASS_GAP * gapMul + rc + x.inv * W_PRIORITY + x.gap * W_PRIORITY_GAP + (x.gap > 0 ? lateDayW : 0);
    }
    function teacherDayCost(st, t, d) {
      let first = -1, last = -1, n = 0;
      for (let p = 0; p < P; p++) if (st.teachOcc[t * S + d * P + p] >= 0) { if (first < 0) first = p; last = p; n++; }
      return first < 0 ? 0 : (last - first + 1 - n) * W_TEACHER_GAP;
    }
    /** حصص المادة في يوم: تكرار زائد + تفريق (غير متتالية) + (وضع الفترة) حصة منفردة */
    function dayParts(st, g, d) {
      const n = st.dayG[g * D + d];
      if (!n) return { rep: 0, split: 0, single: 0 };
      let first = -1, last = -1;
      if (n > 1) {
        const c = groupClass[g];
        for (let p = 0; p < P; p++) { const x = st.classOcc[c * S + d * P + p]; if (x >= 0 && unitG[x] === g) { if (first < 0) first = p; last = p; } }
      }
      const split = n > 1 ? last - first + 1 - n : 0;
      if (pairs) return { rep: Math.max(0, n - 2), split, single: n === 1 && groupTotal[g] >= 2 ? 1 : 0 };
      return { rep: n - 1, split, single: 0 };
    }
    function assignDayCost(st, g, d) {
      const x = dayParts(st, g, d);
      return x.rep * W_SPREAD + x.split * W_SPLIT + x.single * W_SINGLE;
    }
    function fullScore(st) {
      let classGaps = 0, teacherGaps = 0, repeats = 0, splits = 0, singles = 0, priorityLateN = 0, priorityGapN = 0, priorityDaysLateStart = 0, rangeOut = 0, rangeCostSum = 0, dayImbalance = 0, balSum = 0;
      for (let c = 0; c < C; c++) for (let d = 0; d < D; d++) {
        let last = -1;
        for (let p = P - 1; p >= 0; p--) if (st.classOcc[c * S + d * P + p] >= 0) { last = p; break; }
        let gapsCD = 0;
        for (let p = 0; p < last; p++) if (st.classOcc[c * S + d * P + p] < 0) { classGaps++; gapsCD++; }
        dayImbalance += balDev(c, d, last + 1 - gapsCD); balSum += balCost(c, d, last + 1 - gapsCD);
        if (anyRange) for (let p = 0; p <= last; p++) { const x = st.classOcc[c * S + d * P + p]; if (x >= 0) { const k = rangeCost(x, p); if (k) { rangeOut++; rangeCostSum += k; } } }
        if (anyPr) {
          const x = priorityLate(st, c, d);
          priorityLateN += x.inv; priorityGapN += x.gap;
          // «يوم متأخر»: حصة نجمة قبلها خانة فارغة (اليوم لا يبدأ بها، أو فراغ بين حصص النجمة)
          if (x.gap > 0) priorityDaysLateStart++;
        }
      }
      for (let t = 0; t < T; t++) for (let d = 0; d < D; d++) teacherGaps += teacherDayCost(st, t, d) / W_TEACHER_GAP;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) { const x = dayParts(st, g, d); repeats += x.rep; splits += x.split ? 1 : 0; singles += x.single; }
      let score = classGaps * W_CLASS_GAP + teacherGaps * W_TEACHER_GAP + priorityLateN * W_PRIORITY + priorityGapN * W_PRIORITY_GAP + rangeCostSum + balSum;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) score += assignDayCost(st, g, d);
      return { classGaps, teacherGaps, repeats, splits, singles, pairs, priorityLate: priorityLateN, priorityGaps: priorityGapN, priorityLateStart: priorityDaysLateStart, rangeOut, dayImbalance, score };
    }

    /**
     * هدم وإعادة بناء (LNS) لقاعدة الأولوية: يختار يوم فصل فيه خانة فارغة قبل حصة نجمة، ويفرّغ ذلك اليوم
     * لكل الفصول التي تشاركه معلمي النجمة (ومعه يوم آخر عشوائي)، ثم يعيد التوزيع بسلاسل الإزاحة (النجمة أولاً).
     * يُقبل الناتج لو لم يزد (غير الموزع، المخالفات، الأيام المتأخرة) — وعند التساوي بتكلفة لا تزيد كثيراً — وإلا يُسترجع.
     */
    function rebuildLate(st, best, rand, deadline) {
      const tClasses = []; for (let t = 0; t < T; t++) tClasses.push([]);
      for (let u = 0; u < U; u++) if (unitPr[u] && tClasses[unitT[u]].indexOf(unitC[u]) < 0) tClasses[unitT[u]].push(unitC[u]);
      const keyOf = un => { const f = fullScore(st); return [un, f.priorityLate, f.priorityLateStart, f.score]; };
      let cur = keyOf(best.unplaced.length);
      const late = [], grp = [], days = [], q = [];
      while (now() < deadline) {
        late.length = 0;
        for (let c = 0; c < C; c++) for (let d = 0; d < D; d++) { const x = priorityLate(st, c, d); if (x.gap > 0 || x.inv > 0) late.push(c * D + d); }
        if (!late.length) break;
        const k = late[(rand() * late.length) | 0], c = (k / D) | 0, d = k % D;
        grp.length = 0; grp.push(c);
        for (let s = 0; s < S; s++) { const x = st.classOcc[c * S + s]; if (x >= 0 && unitPr[x]) tClasses[unitT[x]].forEach(cc => { if (grp.indexOf(cc) < 0) grp.push(cc); }); }
        days.length = 0; days.push(d);
        if (D > 1) { let dd = (rand() * (D - 1)) | 0; if (dd >= d) dd++; days.push(dd); }
        const snap = cloneState(st), unSnap = best.unplaced;
        q.length = 0;
        for (let i = 0; i < grp.length; i++) for (let j = 0; j < days.length; j++) for (let p = 0; p < P; p++) {
          const x = st.classOcc[grp[i] * S + days[j] * P + p];
          if (x >= 0 && !best.locked[x] && !unitLocked[x]) { remove(st, x); q.push(x); }
        }
        for (let i = 0; i < unSnap.length; i++) if (!unitLocked[unSnap[i]]) q.push(unSnap[i]);
        // ترتيب عشوائي، والنجمة في آخر الطابور (تُسحب أولاً)
        for (let i = q.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0, tmp = q[i]; q[i] = q[j]; q[j] = tmp; }
        q.sort((x, y) => unitPr[x] - unitPr[y]);
        const left = search(st, best.locked, q.slice(), rand, 40 * q.length + 2000, deadline);
        const un = unSnap.filter(u => unitLocked[u]).concat(left);
        const nk = keyOf(un.length);
        let better = false, i = 0;
        for (; i < 3; i++) if (nk[i] !== cur[i]) { better = nk[i] < cur[i]; break; }
        if (i === 3) better = nk[3] <= cur[3] + 6 * rand();
        if (better) { cur = nk; best.unplaced = un; rebuilds++; }
        else { restoreState(st, snap); best.unplaced = unSnap; }
      }
    }

    /* ---------------- المرحلة 2: التحسين ---------------- */
    function improve(st, rand, deadline, tf) {
      const movable = [];
      for (let u = 0; u < U; u++) if (!unitLocked[u] && st.unitSlot[u] >= 0) movable.push(u);
      if (!movable.length) return;
      // مع أولوية المواد: أقصى جهد — البحث يستمر حتى نهاية الوقت ويستخدم سلاسل كيمبي أيضاً
      const iters = anyPr ? 2e9 : Math.min(4000000, 4000 * movable.length);
      const T0 = 3 * (tf || 1), T1 = 0.05; // tf < 1: تحسين نهائي يبدأ بحرارة أقل
      const keysC = [], keysT = [], keysA = [];
      const addKey = (arr, k) => { if (arr.indexOf(k) < 0) arr.push(k); };
      const localCost = () => {
        let sum = 0;
        for (let i = 0; i < keysC.length; i++) sum += classDayCost(st, (keysC[i] / D) | 0, keysC[i] % D);
        for (let i = 0; i < keysT.length; i++) sum += teacherDayCost(st, (keysT[i] / D) | 0, keysT[i] % D);
        for (let i = 0; i < keysA.length; i++) sum += assignDayCost(st, (keysA[i] / D) | 0, keysA[i] % D);
        return sum;
      };
      /**
       * سلسلة كيمبي بين خانتين لنفس الفصل: كل حصة تنتقل للخانة الأخرى، ومعها حصة نفس المعلم وحصة نفس الفصل
       * الموجودة هناك… حتى تنغلق السلسلة — فلا ينشأ تعارض فصل/معلم، ويمكن إعادة ترتيب أيام عدة فصول معاً.
       */
      const kSet = [], kFrom = [];
      const kempe = (c, s1, s2) => {
        kSet.length = 0; kFrom.length = 0;
        const add = (x, from) => { if (x < 0 || kSet.indexOf(x) >= 0) return true; if (unitLocked[x] || kSet.length >= 30) return false; kSet.push(x); kFrom.push(from); return true; };
        if (!add(st.classOcc[c * S + s1], s1) || !add(st.classOcc[c * S + s2], s2)) return false;
        for (let i = 0; i < kSet.length; i++) {
          const x = kSet[i], to = kFrom[i] === s1 ? s2 : s1;
          if (!add(st.teachOcc[unitT[x] * S + to], to) || !add(st.classOcc[unitC[x] * S + to], to)) return false;
        }
        return kSet.length > 0;
      };
      // الحرارة تنخفض حسب التقدم في عدد المحاولات أو الوقت (أيهما أسبق) حتى لو انتهى الوقت مبكراً
      const t0 = now(), span = Math.max(1, deadline - t0);
      let prog = 0;
      for (let it = 0; it < iters; it++) {
        if ((it & 1023) === 0) { const tn = now(); if (tn > deadline) break; prog = Math.max(it / iters, (tn - t0) / span); }
        const temp = T0 * Math.pow(T1 / T0, Math.max(prog, it / iters));
        if (anyPr && rand() < 0.35) {
          const u = movable[(rand() * movable.length) | 0], s1 = st.unitSlot[u];
          // غالباً داخل نفس اليوم (إعادة ترتيب اليوم لعدة فصول معاً) وأحياناً مع يوم آخر
          const s2 = rand() < 0.6 ? ((s1 / P) | 0) * P + ((rand() * P) | 0) : (rand() * S) | 0;
          if (s2 === s1 || !kempe(unitC[u], s1, s2)) continue;
          const d1 = (s1 / P) | 0, d2 = (s2 / P) | 0;
          keysC.length = 0; keysT.length = 0; keysA.length = 0;
          for (let i = 0; i < kSet.length; i++) {
            const x = kSet[i];
            addKey(keysC, unitC[x] * D + d1); addKey(keysC, unitC[x] * D + d2);
            addKey(keysT, unitT[x] * D + d1); addKey(keysT, unitT[x] * D + d2);
            addKey(keysA, unitG[x] * D + d1); addKey(keysA, unitG[x] * D + d2);
          }
          const before = localCost();
          for (let i = 0; i < kSet.length; i++) remove(st, kSet[i]);
          let k = 0;
          for (; k < kSet.length; k++) { const x = kSet[k], to = kFrom[k] === s1 ? s2 : s1; if (!canPlace(st, x, to)) break; place(st, x, to); }
          if (k < kSet.length) { for (let i = 0; i < k; i++) remove(st, kSet[i]); for (let i = 0; i < kSet.length; i++) place(st, kSet[i], kFrom[i]); continue; }
          const delta = localCost() - before;
          if (delta <= 0 || rand() < Math.exp(-delta / temp)) continue;
          for (let i = 0; i < kSet.length; i++) remove(st, kSet[i]);
          for (let i = 0; i < kSet.length; i++) place(st, kSet[i], kFrom[i]);
          continue;
        }
        const u = movable[(rand() * movable.length) | 0];
        const s1 = st.unitSlot[u];
        const c = unitC[u];
        const s2 = (rand() * S) | 0;
        if (s2 === s1) continue;
        const v = st.classOcc[c * S + s2];
        if (v >= 0 && unitLocked[v]) continue;
        const d1 = (s1 / P) | 0, d2 = (s2 / P) | 0;
        keysC.length = 0; keysT.length = 0; keysA.length = 0;
        addKey(keysC, c * D + d1); addKey(keysC, c * D + d2);
        addKey(keysT, unitT[u] * D + d1); addKey(keysT, unitT[u] * D + d2);
        addKey(keysA, unitG[u] * D + d1); addKey(keysA, unitG[u] * D + d2);
        if (v >= 0) {
          addKey(keysT, unitT[v] * D + d1); addKey(keysT, unitT[v] * D + d2);
          addKey(keysA, unitG[v] * D + d1); addKey(keysA, unitG[v] * D + d2);
        }
        const before = localCost();
        remove(st, u); if (v >= 0) remove(st, v);
        let ok = canPlace(st, u, s2);
        if (ok) { place(st, u, s2); if (v >= 0) { ok = canPlace(st, v, s1); if (ok) place(st, v, s1); else remove(st, u); } }
        if (!ok) { place(st, u, s1); if (v >= 0) place(st, v, s2); continue; }
        const delta = localCost() - before;
        if (delta <= 0 || rand() < Math.exp(-delta / temp)) continue;
        // تراجع
        remove(st, u); if (v >= 0) remove(st, v);
        place(st, u, s1); if (v >= 0) place(st, v, s2);
      }
    }
  }

  const api = { generate, prepare };
  root.SchoolScheduler = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
