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
 *    التوليد يجرّب اختيارات الأيام ويأخذ الأفضل (الأقل في غير الموزع ثم مخالفات الأولوية ثم فراغات الطلاب ثم البعد
 *    عن توازن الأيام ثم التكلفة)، ويرجعه في chosenDays.
 *
 * توازن أيام الفصل — أقوى التفضيلات بعد فراغات الطلاب وقاعدة النجمة:
 *  حصص الفصل تتوزع على الأيام بالتساوي قدر الإمكان (مثلاً 37 حصة على 5 أيام = 7 أو 8 كل يوم).
 *  لو للأيام أعداد حصص مخصصة (dayPeriods/autoDays) يكون نصيب اليوم بنسبة حصصه (اليوم القصير يأخذ أقل).
 *  مرحلة التوازن (الأخيرة) فيها: حركة «نقل مركبة» — آخر حصة في اليوم الزائد تنتقل لآخر اليوم الناقص بسلاسل كيمبي
 *  مع تمهيد/ترتيب يحفظ قاعدة النجمة وبدون فراغات — داخل التلدين، وبحث شامل دوري لكل الفصول غير المتوازنة
 *  مع «سلسلة إزاحة للتوازن» (لو انتقل البعد لفصل آخر يُكمَل بإصلاحه حتى مستويين)، ثم «إعادة بناء الفصل كله»
 *  ببحث شامل محدود للفصل الذي بقي غير متوازن (rebuildClass)، وأخيراً صقل يزيل تفريق المادة في اليوم (fixSplits).
 *  تفريق المادة مسموح مؤقتاً أثناء البحث لأنه يسهّل نقل الحصص، ثم يُزال بتبديلات داخل اليوم لا تغير التوازن.
 *  يرجع مجموع البعد عن النصيب في stats.dayImbalance (0 = متوازن تماماً).
 *
 * كسر النجمة للتوازن (priorityBalance، اختياري مع priorityFirst):
 *  لو بقي بُعد عن التوازن مع الالتزام الكامل بالنجمة، تُجرَّب مرحلة يُسمح فيها بنجمة بعد مادة عادية —
 *  كل نجمة مكسورة لازم يقابلها نقص حصة على الأقل في البعد، وبأقرب مكان ممكن. الناتج يُقبل فقط لو قلّ البعد
 *  ولم تزد الأيام المتأخرة ولا فراغات الطلاب ولا تفريق المواد؛ وإلا يبقى الجدول الملتزم. يرجع stats.priorityBroken (كل النجمات المكسورة،
 *  ومنها المثبتة) و stats.priorityBrokenNew (المكسورة بهذه المرحلة) و stats.strictImbalance (البعد مع الالتزام الكامل)
 *  و stats.priorityBalance (هل كُسرت نجمة جديدة فعلاً).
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
  const DEEP_EVERY = 250;   // كل كم ms يعمل البحث الشامل للتوازن أثناء التلدين
  const DEEP_BUDGET = 60;    // وأقصى زمن له في كل مرة (ms)
  const REBUILD_NODES = 30000; // حد البحث الشامل لإعادة بناء فصل كامل (لكل توزيع أيام)
  const CHAIN_SLACK = 2;    // سلسلة التوازن: أقصى زيادة مؤقتة في التكلفة (بوحدات حصة توازن) تُكمَّل منها بحركة تالية
  // أوزان مرحلة التوازن (الأخيرة): حصة بُعد عن التوازن = 8×14 = 112 (أكبر من فراغات المعلم وتكرار المادة)،
  // وفراغ الطالب = 25×10 = 250 (لا يُضحّى به للتوازن إلا نادراً)، واليوم المتأخر (نجمة بعد فراغ) = 3000
  const STAGE_BAL = 8, STAGE_GAP = 25, STAGE_LATE = 3000;
  // صقل التوازن: تفريق المادة = 16×12 = 192 — أقل من حصتي توازن (224) فلا يُفك توازن فصل لإصلاح تفريق،
  // وأكبر من حصة واحدة فيُصلح بتبديل داخل اليوم
  const STAGE_SPLIT = 16;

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
    // المقارنة بين المحاولات: الحصص الموزعة، ثم قاعدة النجمة، ثم فراغات الطلاب، ثم توازن أيام الفصل، ثم باقي الجودة
    // (مع «كسر النجمة للتوازن»: التوازن قبل عدد النجمات المكسورة)
    const keyOf = res => {
      const un = res.unplaced.reduce((n, x) => n + x.count, 0) + (res.errors.length ? 1e6 : 0), st = res.stats;
      return input.priorityBalance && input.priorityFirst ? [un, st.dayImbalance, st.priorityBroken || 0, st.priorityLateStart || 0, st.classGaps, st.score]
        : [un, st.priorityLate || 0, st.priorityLateStart || 0, st.classGaps, st.dayImbalance, st.score];
    };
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
    // مع أولوية النجمة: التوازن يُفعَّل في مرحلة التوازن فقط (بعد ضمان بداية اليوم بالنجمة، ومحمياً بعقوبة اليوم المتأخر)
    let balW = anyPr ? 0 : 1, gapMul = 1, splitMul = 1;
    const balCost = (c, d, n) => { const v = balDev(c, d, n); return v && balW ? balW * W_DAY_BAL * v * (v + 1) / 2 : 0; };
    const classDayN = (st, c, d) => { let n = 0; const b = c * S + d * P; for (let p = 0; p < P; p++) if (st.classOcc[b + p] >= 0) n++; return n; };
    let lateDayW = 0; // عقوبة «يوم متأخر» (خانة فارغة قبل نجمة) — تُرفع في التحسين النهائي حتى لا يزيد عدد هذه الأيام
    // قاعدة النجمة: إلزامية (prOK في canPlace). مع خيار priorityBalance تصبح مرحلة «كسر النجمة للتوازن» مرنة (relaxPr)
    // بتكلفة لكل نجمة بعد عادية (brkW) أقل من تكلفة حصة بُعد عن التوازن — ولا تزيد النجمات المكسورة إلا مع نقص فعلي في البعد.
    let prW = W_PRIORITY, brkW = 0, relaxPr = false;
    // prFree: الحركات المركبة تمر بحالات وسيطة تكسر ترتيب النجمة — يُسمح بها مؤقتاً ثم يُفحص الناتج النهائي
    let prFree = false;
    const wantRelax = anyPr && !!input.priorityBalance;
    let strictImbalance = -1, strictBroken = 0, relaxUsed = false, deepFixes = 0;
    // حالة مشتركة لأدوات التحسين (بدون حجز ذاكرة في الحلقات)
    const keysC = [], keysT = [], keysA = [], kSet = [], kFrom = [], imb = [];
    let lcInv = 0, lcBad = 0, lcImb = 0;
    const touched = new Int32Array(C); let touchStamp = 0;
    let classUnits = null; // حصص كل فصل (غير المثبتة) — لإعادة بناء فصل كامل (rebuildClass)

    const R4 = newRec();
    // إطار لكل مستوى من سلسلة التوازن (حركة مركبة + معلومات أيام الفصل) — المستوى 0 يستخدمه التلدين أيضاً
    const FR = [newFrame(), newFrame(), newFrame()];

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
    fillFree(st);
    if (anyPr) {
      // أقصى جهد لقاعدة الأولوية: تحسين ← هدم وإعادة بناء الأيام المتأخرة ← تحسين نهائي لا يزيدها
      const tA = now(), rest = Math.max(0, end - tA);
      improve(st, rand, tA + rest * 0.15);
      rebuildLate(st, best, rand, tA + rest * 0.75);
      // مرحلة التوازن: توازن الأيام أهم من باقي التفضيلات، لكن بدون زيادة فراغات الطلاب أو الأيام المتأخرة
      lateDayW = STAGE_LATE; balW = STAGE_BAL; gapMul = STAGE_GAP;
      balanceStage(st, rand, end);
      lateDayW = 0; balW = 1; gapMul = 1; splitMul = 1;
    } else {
      const tA = now();
      improve(st, rand, tA + (end - tA) * 0.6);
      balW = STAGE_BAL; gapMul = STAGE_GAP;
      balanceStage(st, rand, end);
      balW = 1; gapMul = 1; splitMul = 1;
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
      stats: Object.assign({ total: U, placed: placements.length, attempts: attempt, repairs, rebuilds, deepFixes, ms: Math.round(now() - started) }, score,
        // خيار «كسر النجمة للتوازن»: هل كُسرت النجمة فعلاً، وكم كان البعد عن التوازن مع الالتزام الكامل بها
        wantRelax ? { priorityBalance: relaxUsed && score.priorityBroken > strictBroken, priorityBrokenNew: relaxUsed ? score.priorityBroken - strictBroken : 0,
          strictImbalance: relaxUsed ? strictImbalance : score.dayImbalance } : {})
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
      if (anyPr && !prFree && !unitLocked[u] && !prOK(st, u, s)) return false;
      return true;
    }

    /**
     * حصص لم توزع ولها الآن خانة فارغة صالحة (بدون إزاحة أي حصة) توضع مباشرة —
     * مهم لما يستحيل توزيع الكل: سلاسل الإزاحة قد تترك حصة ثانية بلا مكان رغم وجود خانة لها.
     * الأفضل خانة لا تترك فراغاً (تملأ فراغاً أو بعد آخر حصة مباشرة) في اليوم الأقل حصصاً.
     */
    function fillFree(st) {
      if (!best.unplaced.length) return;
      const left = [];
      for (let i = 0; i < best.unplaced.length; i++) {
        const u = best.unplaced[i], c = unitC[u];
        let bs = -1, bc = Infinity;
        if (!unitLocked[u]) for (let s = 0; s < S; s++) {
          if (!canPlace(st, u, s)) continue;
          const d = (s / P) | 0, p0 = s % P, b = c * S + d * P;
          let last = -1, n = 0;
          for (let p = 0; p < P; p++) if (st.classOcc[b + p] >= 0) { last = p; n++; }
          const gapD = p0 < last ? -1 : p0 - last - 1;
          const cost = gapD * 10 + n + p0 * 0.01;
          if (cost < bc) { bc = cost; bs = s; }
        }
        if (bs >= 0) place(st, u, bs); else left.push(u);
      }
      best.unplaced = left;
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
    /**
     * في يوم الفصل: inv = (حصة نجمة، حصة عادية قبلها)، gap = (حصة نجمة، خانة فارغة قبلها)،
     * bad = عدد حصص النجمة التي جاءت بعد حصة عادية (النجمات «المكسورة»)
     */
    function priorityLate(st, c, d) {
      let normal = 0, empty = 0, inv = 0, gap = 0, bad = 0;
      const base = c * S + d * P, avail = classes[c].avail;
      for (let p = 0; p < P; p++) {
        const x = st.classOcc[base + p];
        if (x < 0) { if (avail[d * P + p]) empty++; }
        else if (unitPr[x]) { inv += normal; gap += empty; if (normal) bad++; }
        else normal++;
      }
      PL.inv = inv; PL.gap = gap; PL.bad = bad;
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
      lcInv += x.inv; lcBad += x.bad; lcImb += balDev(c, d, last + 1 - gaps);
      return gaps * W_CLASS_GAP * gapMul + rc + x.inv * prW + x.bad * brkW + x.gap * W_PRIORITY_GAP + (x.gap > 0 ? lateDayW : 0);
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
      return x.rep * W_SPREAD + x.split * W_SPLIT * splitMul + x.single * W_SINGLE;
    }
    function fullScore(st) {
      let classGaps = 0, teacherGaps = 0, repeats = 0, splits = 0, singles = 0, priorityLateN = 0, priorityGapN = 0, priorityDaysLateStart = 0, priorityBroken = 0, rangeOut = 0, rangeCostSum = 0, dayImbalance = 0, balSum = 0;
      for (let c = 0; c < C; c++) for (let d = 0; d < D; d++) {
        let last = -1;
        for (let p = P - 1; p >= 0; p--) if (st.classOcc[c * S + d * P + p] >= 0) { last = p; break; }
        let gapsCD = 0;
        for (let p = 0; p < last; p++) if (st.classOcc[c * S + d * P + p] < 0) { classGaps++; gapsCD++; }
        dayImbalance += balDev(c, d, last + 1 - gapsCD); balSum += balCost(c, d, last + 1 - gapsCD);
        if (anyRange) for (let p = 0; p <= last; p++) { const x = st.classOcc[c * S + d * P + p]; if (x >= 0) { const k = rangeCost(x, p); if (k) { rangeOut++; rangeCostSum += k; } } }
        if (anyPr) {
          const x = priorityLate(st, c, d);
          priorityLateN += x.inv; priorityGapN += x.gap; priorityBroken += x.bad;
          // «يوم متأخر»: حصة نجمة قبلها خانة فارغة (اليوم لا يبدأ بها، أو فراغ بين حصص النجمة)
          if (x.gap > 0) priorityDaysLateStart++;
        }
      }
      for (let t = 0; t < T; t++) for (let d = 0; d < D; d++) teacherGaps += teacherDayCost(st, t, d) / W_TEACHER_GAP;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) { const x = dayParts(st, g, d); repeats += x.rep; splits += x.split ? 1 : 0; singles += x.single; }
      let score = classGaps * W_CLASS_GAP + teacherGaps * W_TEACHER_GAP + priorityLateN * prW + priorityBroken * brkW + priorityGapN * W_PRIORITY_GAP + rangeCostSum + balSum;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) score += assignDayCost(st, g, d);
      return { classGaps, teacherGaps, repeats, splits, singles, pairs, priorityLate: priorityLateN, priorityGaps: priorityGapN, priorityLateStart: priorityDaysLateStart, priorityBroken, rangeOut, dayImbalance, score };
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
      // توقف مبكر لو لم يتحسن (غير الموزع، المخالفات، الأيام المتأخرة) فترة — فيبقى وقت أكبر لتوازن الأيام
      const t0 = now(), stallMs = Math.max(250, (deadline - t0) * 0.3);
      let lastGain = t0;
      while (now() < deadline && now() - lastGain < stallMs) {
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
        else if (better) lastGain = now();
        if (better) { cur = nk; best.unplaced = un; rebuilds++; }
        else { restoreState(st, snap); best.unplaced = unSnap; }
      }
    }

    /* ---------------- المرحلة 2: التحسين ---------------- */
    // مفاتيح الأيام التي تتأثر بالحركة: (فصل، يوم) و(معلم، يوم) و(مادة الفصل، يوم) — التكلفة الكلية مجموع تكاليفها
    function addKey(arr, k) { if (arr.indexOf(k) < 0) arr.push(k); }
    function clearKeys() { keysC.length = 0; keysT.length = 0; keysA.length = 0; }
    function addUnitKeys(x, d1, d2) {
      addKey(keysC, unitC[x] * D + d1); addKey(keysC, unitC[x] * D + d2);
      addKey(keysT, unitT[x] * D + d1); addKey(keysT, unitT[x] * D + d2);
      addKey(keysA, unitG[x] * D + d1); addKey(keysA, unitG[x] * D + d2);
    }
    /** تكلفة الأيام المتأثرة (ويجمع معها: مخالفات النجمة، النجمات المكسورة، البعد عن التوازن في lcInv/lcBad/lcImb) */
    function localCost(st) {
      lcInv = 0; lcBad = 0; lcImb = 0;
      let sum = 0;
      for (let i = 0; i < keysC.length; i++) sum += classDayCost(st, (keysC[i] / D) | 0, keysC[i] % D);
      for (let i = 0; i < keysT.length; i++) sum += teacherDayCost(st, (keysT[i] / D) | 0, keysT[i] % D);
      for (let i = 0; i < keysA.length; i++) sum += assignDayCost(st, (keysA[i] / D) | 0, keysA[i] % D);
      return sum;
    }
    // مرحلة كسر النجمة: لا تزيد النجمات المكسورة إلا بقدر النقص في البعد عن التوازن (في الأيام المتأثرة) أو أقل
    function relaxOK(dBad, dImb) { return !relaxPr || dBad <= 0 || dBad <= -dImb; }
    /**
     * سلسلة كيمبي بين خانتين لنفس الفصل: كل حصة تنتقل للخانة الأخرى، ومعها حصة نفس المعلم وحصة نفس الفصل
     * الموجودة هناك… حتى تنغلق السلسلة — فلا ينشأ تعارض فصل/معلم، ويمكن إعادة ترتيب أيام عدة فصول معاً.
     */
    function kempe(st, c, s1, s2) {
      kSet.length = 0; kFrom.length = 0;
      const add = (x, from) => { if (x < 0 || kSet.indexOf(x) >= 0) return true; if (unitLocked[x] || kSet.length >= 30) return false; kSet.push(x); kFrom.push(from); return true; };
      if (!add(st.classOcc[c * S + s1], s1) || !add(st.classOcc[c * S + s2], s2)) return false;
      for (let i = 0; i < kSet.length; i++) {
        const x = kSet[i], to = kFrom[i] === s1 ? s2 : s1;
        if (!add(st.teachOcc[unitT[x] * S + to], to) || !add(st.classOcc[unitC[x] * S + to], to)) return false;
      }
      return kSet.length > 0;
    }
    function newRec() { return { n: 0, set: [], from: [], delta: 0, inv: 0, bad: 0, imb: 0 }; }
    /** تنفيذ سلسلة كيمبي مع فرق التكلفة والمخالفات في rec (للتراجع لاحقاً)؛ false لو تعذرت والحالة كما هي */
    function chainApply(st, c, s1, s2, rec) {
      if (s1 === s2 || !kempe(st, c, s1, s2)) return false;
      const d1 = (s1 / P) | 0, d2 = (s2 / P) | 0, n = kSet.length;
      clearKeys();
      for (let i = 0; i < n; i++) addUnitKeys(kSet[i], d1, d2);
      const before = localCost(st), inv0 = lcInv, bad0 = lcBad, imb0 = lcImb;
      for (let i = 0; i < n; i++) remove(st, kSet[i]);
      let k = 0;
      for (; k < n; k++) { const x = kSet[k], to = kFrom[k] === s1 ? s2 : s1; if (!canPlace(st, x, to)) break; place(st, x, to); }
      if (k < n) { for (let i = 0; i < k; i++) remove(st, kSet[i]); for (let i = 0; i < n; i++) place(st, kSet[i], kFrom[i]); return false; }
      rec.n = n;
      for (let i = 0; i < n; i++) { rec.set[i] = kSet[i]; rec.from[i] = kFrom[i]; }
      rec.delta = localCost(st) - before; rec.inv = lcInv - inv0; rec.bad = lcBad - bad0; rec.imb = lcImb - imb0;
      return true;
    }
    function chainUndo(st, rec) {
      for (let i = 0; i < rec.n; i++) remove(st, rec.set[i]);
      for (let i = 0; i < rec.n; i++) place(st, rec.set[i], rec.from[i]);
    }

    /* ---------------- توازن أيام الفصل: حركات مركبة وبحث شامل ---------------- */
    function newFrame() {
      return { R1: newRec(), R2: newRec(), R3: newRec(), R5: newRec(), pre: false, post: false, fix: false, inv: 0, bad: 0, imb: 0, cnt: new Int16Array(D), last: new Int16Array(D) };
    }
    function dayInfo(st, c, F) {
      for (let d = 0; d < D; d++) {
        let n = 0, last = -1; const b = c * S + d * P;
        for (let p = 0; p < P; p++) if (st.classOcc[b + p] >= 0) { n++; last = p; }
        F.cnt[d] = n; F.last[d] = last;
      }
    }
    /** التحسن في البعد عن التوازن لو انتقلت حصة من d1 إلى d2 (بعد dayInfo) */
    function moveGain(c, d1, d2, F) { return balDev(c, d1, F.cnt[d1]) + balDev(c, d2, F.cnt[d2]) - balDev(c, d1, F.cnt[d1] - 1) - balDev(c, d2, F.cnt[d2] + 1); }
    function classImb(st, c) { let v = 0; for (let d = 0; d < D; d++) v += balDev(c, d, classDayN(st, c, d)); return v; }
    function refreshImb(st) {
      imb.length = 0;
      for (let c = 0; c < C; c++) if (classImb(st, c)) imb.push(c);
    }
    /**
     * نقل حصة من يوم d1 إلى يوم d2 لنفس الفصل كحركة مركبة من سلاسل كيمبي:
     *  تمهيد اختياري (a↔b): تبديل داخل d1 يجعل حصة أخرى هي الأخيرة، أو تبديل بين اليومين
     *  النقل: آخر حصة في d1 ← أول خانة فارغة في d2 (فلا ينشأ فراغ)
     *  ترتيب: لو وصلت نجمة بعد حصة عادية تُبدَّل مع أول حصة عادية في d2،
     *         ولو بقيت في d1 حصة عادية قبل نجمة (بعد التمهيد) تُبدَّل مع آخر نجمة
     * الحالات الوسيطة قد تكسر ترتيب النجمة مؤقتاً؛ الناتج يُرفض لو زادت المخالفات (compoundOK).
     * يرجع فرق التكلفة والحالة مطبقة (undoCompound للتراجع)، أو NaN لو تعذرت والحالة كما هي.
     */
    function compound(st, c, d1, d2, a, b, F) {
      F.pre = false; F.post = false; F.fix = false;
      const keepFree = prFree;
      prFree = anyPr;
      let delta = NaN;
      do {
        if (a >= 0) { if (!chainApply(st, c, a, b, F.R1)) break; F.pre = true; }
        const base = c * S, av = classes[c].avail;
        let last = -1, free = -1;
        for (let p = P - 1; p >= 0; p--) if (st.classOcc[base + d1 * P + p] >= 0) { last = p; break; }
        for (let p = 0; p < P; p++) if (st.classOcc[base + d2 * P + p] < 0 && av[d2 * P + p]) { free = p; break; }
        if (last < 0 || free < 0 || !chainApply(st, c, d1 * P + last, d2 * P + free, F.R2)) { if (F.pre) chainUndo(st, F.R1); break; }
        const x = st.classOcc[base + d2 * P + free];
        if (anyPr && x >= 0 && unitPr[x]) {
          let q = -1;
          for (let p = 0; p < free; p++) { const y = st.classOcc[base + d2 * P + p]; if (y >= 0 && !unitPr[y]) { q = p; break; } }
          if (q >= 0) {
            if (!chainApply(st, c, d2 * P + q, d2 * P + free, F.R3)) { chainUndo(st, F.R2); if (F.pre) chainUndo(st, F.R1); break; }
            F.post = true;
          }
        }
        if (anyPr) {
          let q = -1, r = -1;
          for (let p = 0; p < P; p++) { const y = st.classOcc[base + d1 * P + p]; if (y < 0) continue; if (!unitPr[y]) { if (q < 0) q = p; } else if (q >= 0) r = p; }
          if (q >= 0 && r > q) {
            if (!chainApply(st, c, d1 * P + q, d1 * P + r, F.R5)) { if (F.post) chainUndo(st, F.R3); chainUndo(st, F.R2); if (F.pre) chainUndo(st, F.R1); break; }
            F.fix = true;
          }
        }
        delta = F.R2.delta; F.inv = F.R2.inv; F.bad = F.R2.bad; F.imb = F.R2.imb;
        if (F.pre) { delta += F.R1.delta; F.inv += F.R1.inv; F.bad += F.R1.bad; F.imb += F.R1.imb; }
        if (F.post) { delta += F.R3.delta; F.inv += F.R3.inv; F.bad += F.R3.bad; F.imb += F.R3.imb; }
        if (F.fix) { delta += F.R5.delta; F.inv += F.R5.inv; F.bad += F.R5.bad; F.imb += F.R5.imb; }
      } while (false);
      prFree = keepFree;
      return delta;
    }
    function undoCompound(st, F) { if (F.fix) chainUndo(st, F.R5); if (F.post) chainUndo(st, F.R3); chainUndo(st, F.R2); if (F.pre) chainUndo(st, F.R1); }
    /** القيد الإلزامي: لا مخالفة نجمة جديدة — وفي مرحلة كسر النجمة: لا كسر إلا مع نقص التوازن */
    function compoundOK(F) { return relaxPr ? relaxOK(F.bad, F.imb) : F.inv <= 0; }
    /** حركة توازن داخل التلدين: فصل غير متوازن، نقل يحسّن (وأحياناً محايد يفتح طريقاً آخر)، وتمهيد عشوائي */
    function balanceMove(st, rand, temp) {
      const c = imb[(rand() * imb.length) | 0], F = FR[0];
      dayInfo(st, c, F);
      const wantGain = rand() < 0.75;
      let d1 = -1, d2 = -1, seen = 0;
      for (let x = 0; x < D; x++) {
        if (!F.cnt[x]) continue;
        for (let y = 0; y < D; y++) {
          if (x === y) continue;
          const g = moveGain(c, x, y, F);
          if (wantGain ? g <= 0 : g !== 0) continue;
          if (rand() * ++seen < 1) { d1 = x; d2 = y; }
        }
      }
      if (d1 < 0) return;
      const l1 = F.last[d1], l2 = F.last[d2], r = rand();
      let a = -1, b = -1;
      if (r < 0.35 && l1 > 0) { a = d1 * P + ((rand() * l1) | 0); b = d1 * P + l1; }
      else if (r < 0.65 && l2 >= 0) { a = d1 * P + ((rand() * (l1 + 1)) | 0); b = d2 * P + ((rand() * (l2 + 1)) | 0); }
      const delta = compound(st, c, d1, d2, a, b, F);
      if (delta !== delta) return;
      if (compoundOK(F) && (delta <= 0 || rand() < Math.exp(-delta / temp))) return;
      undoCompound(st, F);
    }
    /**
     * كل حركات النقل المركبة لفصل (كل تمهيد داخل اليوم أو بين اليومين)؛ تُقبل الحركة لو فرق التكلفة < budget.
     * «سلسلة إزاحة للتوازن»: لو الحركة لم تكفِ (مثلاً نقلت البعد لفصل آخر أو تركت فراغاً عند فصل آخر)
     * نكمل منها بحركة تالية على الفصل المتأثر (حتى مستويين إضافيين) ونقبل لو المجموع تحسّن.
     */
    function fixClass(st, c, deadline, level, budget) {
      const F = FR[level];
      dayInfo(st, c, F);
      for (let d1 = 0; d1 < D; d1++) {
        if (!F.cnt[d1]) continue;
        for (let d2 = 0; d2 < D; d2++) {
          if (d1 === d2 || moveGain(c, d1, d2, F) <= 0) continue;
          const l1 = F.last[d1], l2 = F.last[d2], nOpt = 1 + Math.max(0, l1) + (l1 + 1) * (l2 + 1);
          for (let k = 0; k < nOpt; k++) {
            let a = -1, b = -1;
            if (k > 0 && k <= l1) { a = d1 * P + k - 1; b = d1 * P + l1; }
            else if (k > l1) { const j = k - 1 - Math.max(0, l1); a = d1 * P + ((j / (l2 + 1)) | 0); b = d2 * P + j % (l2 + 1); }
            if ((k & 7) === 0 && now() > deadline) return false;
            const delta = compound(st, c, d1, d2, a, b, F);
            if (delta !== delta) continue;
            if (compoundOK(F)) {
              if (delta < budget - 1e-9) return true;
              if (level + 1 < FR.length && delta < budget + CHAIN_SLACK * W_DAY_BAL * balW && chase(st, c, F, deadline, level, budget - delta)) return true;
            }
            undoCompound(st, F);
          }
        }
      }
      return false;
    }
    /** متابعة سلسلة التوازن: الفصول التي مستها الحركة — إصلاح فراغ نشأ عندها، أو نقل يحسّن توازنها */
    function chase(st, c, F, deadline, level, budget) {
      touchStamp++;
      const list = [];
      const mark = R => { for (let i = 0; i < R.n; i++) { const cc = unitC[R.set[i]]; if (touched[cc] !== touchStamp) { touched[cc] = touchStamp; list.push(cc); } } };
      if (F.pre) mark(F.R1);
      mark(F.R2); if (F.post) mark(F.R3); if (F.fix) mark(F.R5);
      const G = FR[level + 1];
      for (let i = 0; i < list.length; i++) {
        const cc = list[i];
        // فراغ في يوم الفصل: آخر حصة في اليوم تنتقل للفراغ (سلسلة كيمبي داخل اليوم)
        for (let d = 0; d < D; d++) {
          const base = cc * S + d * P;
          let last = -1, gap = -1;
          for (let p = P - 1; p >= 0; p--) if (st.classOcc[base + p] >= 0) { last = p; break; }
          for (let p = 0; p < last; p++) if (st.classOcc[base + p] < 0) { gap = p; break; }
          if (gap < 0) continue;
          const prev = prFree; prFree = anyPr;
          const ok = chainApply(st, cc, d * P + gap, d * P + last, G.R2);
          prFree = prev;
          if (!ok) continue;
          if (G.R2.delta < budget - 1e-9 && (relaxPr ? relaxOK(G.R2.bad, G.R2.imb) : G.R2.inv <= 0)) return true;
          chainUndo(st, G.R2);
        }
        if (classImb(st, cc) && fixClass(st, cc, deadline, level + 1, budget)) return true;
        if (now() > deadline) return false;
      }
      return false;
    }
    /** بحث شامل (VND) على كل الفصول غير المتوازنة حتى لا يوجد تحسين أو ينتهي الوقت */
    /**
     * إعادة بناء فصل كامل (بحث شامل محدود): فصل بقي غير متوازن بعد الحركات المركبة تُرفع كل حصصه (غير المثبتة)
     * ثم تُرتَّب يوماً يوماً وحصة حصة من الأولى — بعدد متوازن لكل يوم، بلا فراغات، بقاعدة النجمة، والمادة المكررة
     * في اليوم متتالية — مع تثبيت باقي الفصول. الأيام التي لا يتغير عددها تُملأ أولاً، وكل خانة تجرّب مادتها الحالية
     * أولاً (أقل تغيير ممكن). يُقبل الترتيب لو قلّت التكلفة الكلية، وإلا تعود الحالة كما كانت.
     */
    function rebuildClass(st, c, deadline, budget) {
      if (prFree) return false;
      if (!classUnits) {
        classUnits = []; for (let k = 0; k < C; k++) classUnits.push([]);
        for (let u = 0; u < U; u++) if (!unitLocked[u]) classUnits[unitC[u]].push(u);
      }
      const mine = classUnits[c];
      if (!mine.length) return false;
      for (let i = 0; i < mine.length; i++) if (st.unitSlot[mine[i]] < 0) return false;
      const b = c * S, cur = new Int16Array(D), lockP = new Int16Array(D).fill(-1);
      let total = 0;
      for (let d = 0; d < D; d++) for (let p = 0; p < P; p++) {
        const x = st.classOcc[b + d * P + p];
        if (x >= 0) { cur[d]++; total++; if (unitLocked[x]) lockP[d] = p; }
      }
      // توزيعات العدد المتوازنة (كل يوم بين balLo و balHi) مرتبة بأقل تغيير عن الحالي
      const combos = [], vec = new Int16Array(D);
      (function gen(d, left) {
        if (combos.length > 64) return;
        if (d === D) { if (!left) combos.push(Array.from(vec)); return; }
        for (let n = balLo[c * D + d]; n <= balHi[c * D + d] && n <= left; n++) { if (lockP[d] >= n) continue; vec[d] = n; gen(d + 1, left - n); }
      })(0, total);
      if (!combos.length) return false;
      const chg = v => { let x = 0; for (let d = 0; d < D; d++) x += Math.abs(v[d] - cur[d]); return x; };
      combos.sort((x, y) => chg(x) - chg(y));
      // المواد (التكليفات) في الفصل: مجمعة لأن حصص نفس التكليف متماثلة
      const la = [], lu = [], kOf = {};
      for (let i = 0; i < mine.length; i++) {
        const ai = unitA[mine[i]];
        if (kOf[ai] === undefined) { kOf[ai] = la.length; la.push(ai); lu.push([]); }
        lu[kOf[ai]].push(mine[i]);
      }
      const K = la.length;
      const origK = new Int16Array(D * P).fill(-1), origDay = new Uint8Array(K * D);
      for (let d = 0; d < D; d++) for (let p = 0; p < P; p++) {
        const x = st.classOcc[b + d * P + p];
        if (x >= 0 && !unitLocked[x]) { const k = kOf[unitA[x]]; origK[d * P + p] = k; origDay[k * D + d] = 1; }
      }
      const snap = cloneState(st), f0 = fullScore(st).score;
      for (let i = 0; i < mine.length; i++) remove(st, mine[i]);
      let nodes = 0, stop = false;
      const order = [], pref = [];
      const prefOf = s => {
        const d = (s / P) | 0, o = origK[s], l = [];
        if (o >= 0) l.push(o);
        for (let k = 0; k < K; k++) if (k !== o && origDay[k * D + d]) l.push(k);
        for (let k = 0; k < K; k++) if (k !== o && !origDay[k * D + d]) l.push(k);
        return l;
      };
      // نفس المادة مرتين في اليوم: متتالية فقط
      const seqOK = (u, s, d, p) => { const g = unitG[u]; if (!st.dayG[g * D + d]) return true; const y = p > 0 ? st.classOcc[b + s - 1] : -1; return y >= 0 && unitG[y] === g; };
      const dfs = i => {
        if (stop) return false;
        if (++nodes > budget || ((nodes & 1023) === 0 && now() > deadline)) { stop = true; return false; }
        if (i === order.length) return fullScore(st).score < f0 - 1e-9;
        const s = order[i], d = (s / P) | 0, p = s % P, l = pref[i];
        for (let j = 0; j < l.length; j++) {
          const k = l[j], q = lu[k];
          if (!q.length) continue;
          const u = q[q.length - 1];
          if (!seqOK(u, s, d, p) || !canPlace(st, u, s)) continue;
          q.pop(); place(st, u, s);
          if (dfs(i + 1)) return true;
          remove(st, u); q.push(u);
          if (stop) return false;
        }
        // معلم المادة مشغول بفصل آخر في هذه الخانة: تبديل حصتين في يوم ذلك الفصل يحرره
        // (نفس اليوم فلا يتغير توازنه، وبلا فراغ ولا تفريق مادة ولا كسر لترتيب النجمة)
        for (let j = 0; j < l.length; j++) {
          const k = l[j], q = lu[k];
          if (!q.length) continue;
          const u = q[q.length - 1], x = st.teachOcc[unitT[u] * S + s];
          if (x < 0 || unitLocked[x] || unitC[x] === c || !seqOK(u, s, d, p)) continue;
          const b2 = unitC[x] * S + d * P;
          for (let p2 = 0; p2 < P; p2++) {
            const s2 = d * P + p2, y = st.classOcc[b2 + p2];
            if (s2 === s || y < 0 || unitLocked[y]) continue;
            remove(st, x); remove(st, y);
            let okX = false, okY = false;
            if (canPlace(st, x, s2)) { place(st, x, s2); okX = true; if (canPlace(st, y, s)) { place(st, y, s); okY = true; } }
            if (okY && canPlace(st, u, s) && !dayParts(st, unitG[x], d).split && !dayParts(st, unitG[y], d).split) {
              q.pop(); place(st, u, s);
              if (dfs(i + 1)) return true;
              remove(st, u); q.push(u);
            }
            if (okY) remove(st, y);
            if (okX) remove(st, x);
            place(st, x, s); place(st, y, s2);
            if (stop) return false;
          }
        }
        return false;
      };
      for (let ci = 0; ci < combos.length && ci < 6 && !stop; ci++) {
        const v = combos[ci];
        // الأيام التي لا يتغير عددها أولاً (تحتفظ بترتيبها لو أمكن)، ثم الأيام المتغيرة
        const days = [];
        for (let d = 0; d < D; d++) if (v[d] === cur[d]) days.push(d);
        for (let d = 0; d < D; d++) if (v[d] !== cur[d]) days.push(d);
        order.length = 0; pref.length = 0;
        for (let i = 0; i < D; i++) { const d = days[i]; for (let p = 0; p < v[d]; p++) if (st.classOcc[b + d * P + p] < 0) { order.push(d * P + p); pref.push(prefOf(d * P + p)); } }
        if (order.length !== mine.length) continue;
        if (dfs(0)) return true;
      }
      restoreState(st, snap);
      return false;
    }
    function deepBalance(st, rand, deadline) {
      for (let round = 0; round < 50; round++) {
        refreshImb(st);
        if (!imb.length) return;
        const list = imb.slice();
        for (let i = list.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0, t = list[i]; list[i] = list[j]; list[j] = t; }
        let any = false;
        for (let i = 0; i < list.length; i++) {
          if (now() > deadline) return;
          if (classImb(st, list[i]) && (fixClass(st, list[i], deadline, 0, 0) || rebuildClass(st, list[i], deadline, REBUILD_NODES))) { any = true; deepFixes++; }
        }
        if (!any) return;
      }
    }
    /**
     * إصلاح تفريق المادة في اليوم (نفس المادة مرتين غير متتاليتين): سلسلة كيمبي داخل نفس اليوم تنقل إحدى الحصتين
     * بجوار الأخرى — لا يتغير توازن أي فصل. يُنفَّذ أفضل نقل لو قلّت التكلفة (بأوزان الصقل التي تجعل التفريق مكلفاً)،
     * وإلا يُعاد بناء الفصل كله (rebuildClass).
     */
    function fixSplits(st, deadline) {
      if (!G) return;
      // فراغ الطالب أغلى بكثير من التفريق هنا: الإصلاح لا يصنع فراغاً
      const gm = gapMul; gapMul = Math.max(gapMul, STAGE_GAP) * 4;
      fixSplits_(st, deadline);
      gapMul = gm;
    }
    function fixSplits_(st, deadline) {
      const R = FR[0].R5;
      for (let round = 0; round < 3; round++) {
        let any = false;
        for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) {
          if (st.dayG[g * D + d] < 2 || !dayParts(st, g, d).split) continue;
          if (now() > deadline) return;
          const b = groupClass[g] * S + d * P, ps = [];
          for (let p = 0; p < P; p++) { const y = st.classOcc[b + p]; if (y >= 0 && unitG[y] === g) ps.push(p); }
          let bd = -1e-9, ba = -1, bt = -1;
          for (let i = 0; i < ps.length; i++) for (let j = 0; j < ps.length; j++) {
            if (i === j) continue;
            for (let e = -1; e <= 1; e += 2) {
              const pt = ps[j] + e;
              if (pt < 0 || pt >= P || ps.indexOf(pt) >= 0) continue;
              if (!chainApply(st, groupClass[g], d * P + ps[i], d * P + pt, R)) continue;
              const dl = R.delta; chainUndo(st, R);
              if (dl < bd) { bd = dl; ba = ps[i]; bt = pt; }
            }
          }
          if (ba >= 0 && chainApply(st, groupClass[g], d * P + ba, d * P + bt, R)) any = true;
          // لم يُصلح بنقل حصة واحدة: إعادة بناء الفصل كله (لا تنتج تفريقاً، وتُقبل فقط لو قلّت التكلفة)
          else if (rebuildClass(st, groupClass[g], Math.min(now() + 80, deadline), REBUILD_NODES)) any = true;
        }
        if (!any) return;
      }
    }
    /**
     * مرحلة التوازن (الأخيرة): تلدين مع حركات النقل المركبة وبحث شامل دوري، ثم بحث شامل نهائي وصقل.
     * مع خيار priorityBalance: لو بقي بُعد عن التوازن بعد 75% من المرحلة، تُجرَّب «كسر النجمة للتوازن» على نسخة،
     * ويُقبل الناتج فقط لو قلّ البعد فعلاً بعدد لا يقل عن النجمات المكسورة، ولم تزد الأيام المتأخرة ولا فراغات الطلاب
     * — وإلا يُسترجع الجدول الملتزم بالقاعدة.
     */
    function balanceStage(st, rand, end) {
      const tB = now(), hardEnd = wantRelax ? tB + (end - tB) * 0.75 : end;
      // تفريق المادة في اليوم مسموح مؤقتاً أثناء البحث (يسهّل نقل الحصص بين الأيام)، ثم يُزال في الصقل
      // بتكلفة عالية — غالباً بتبديل داخل اليوم لا يغير التوازن
      splitMul = 1;
      improve(st, rand, hardEnd - (hardEnd - tB) * 0.12, 0.6, true);
      deepBalance(st, rand, hardEnd - (hardEnd - tB) * 0.08);
      splitMul = STAGE_SPLIT;
      if (now() < hardEnd - 30) improve(st, rand, hardEnd, 0.1, true);
      fixSplits(st, now() + Math.max(40, (hardEnd - tB) * 0.04));
      if (!wantRelax) return;
      const f0 = fullScore(st);
      strictImbalance = f0.dayImbalance; strictBroken = f0.priorityBroken;
      if (!f0.dayImbalance) { improve(st, rand, end, 0.1, true); return; }
      const snap = cloneState(st), unSnap = best.unplaced.slice(), w = [prW, brkW];
      // نفس أوزان مرحلة التوازن، والنجمة المكسورة (90 + 5 لكل حصة عادية قبلها) أقل قليلاً من حصة توازن (112):
      // تُكسر النجمة فقط لو قلّ البعد بقدرها على الأقل (relaxOK)، وبأقل عدد وأقرب مكان ممكن
      relaxPr = true; prFree = true;
      prW = 5; brkW = 90;
      // حصة تعذّر توزيعها بسبب القاعدة تُكمل يومها الناقص (ويُحسب كسرها ضمن الشرط النهائي)
      fillFree(st);
      const tR = now();
      splitMul = 1;
      improve(st, rand, end - (end - tR) * 0.2, 0.6, true);
      deepBalance(st, rand, end - (end - tR) * 0.1);
      splitMul = STAGE_SPLIT;
      improve(st, rand, end, 0.1, true);
      relaxPr = false; prFree = false;
      fixSplits(st, now() + Math.max(40, (end - tR) * 0.04));
      prW = w[0]; brkW = w[1];
      const f1 = fullScore(st);
      // يُقبل فقط لو قلّ البعد، وعدد النجمات المكسورة الجديدة (غير المثبتة سابقاً) لا يزيد عن مقدار النقص،
      // ولم تزد الأيام المتأخرة ولا فراغات الطلاب ولا تفريق المواد
      if (f1.dayImbalance < f0.dayImbalance && f1.priorityBroken - f0.priorityBroken <= f0.dayImbalance - f1.dayImbalance && f1.priorityLateStart <= f0.priorityLateStart && f1.classGaps <= f0.classGaps && f1.splits <= f0.splits) relaxUsed = true;
      else { restoreState(st, snap); best.unplaced = unSnap; }
    }

    function improve(st, rand, deadline, tf, timeOnly) {
      const movable = [];
      for (let u = 0; u < U; u++) if (!unitLocked[u] && st.unitSlot[u] >= 0) movable.push(u);
      if (!movable.length) return;
      // مع أولوية المواد أو في مرحلة التوازن: أقصى جهد — البحث يستمر حتى نهاية الوقت
      const iters = anyPr || timeOnly ? 2e9 : Math.min(4000000, 4000 * movable.length);
      const T0 = 3 * (tf || 1), T1 = 0.05; // tf < 1: تحسين نهائي يبدأ بحرارة أقل
      const balOn = balW > 0;
      if (balOn) refreshImb(st);
      // الحرارة تنخفض حسب التقدم في عدد المحاولات أو الوقت (أيهما أسبق) حتى لو انتهى الوقت مبكراً
      const t0 = now(), span = Math.max(1, deadline - t0);
      let prog = 0, lastDeep = t0;
      for (let it = 0; it < iters; it++) {
        if ((it & 1023) === 0) {
          const tn = now(); if (tn > deadline) break;
          prog = Math.max(it / iters, (tn - t0) / span);
          if (balOn && (it & 8191) === 0) {
            refreshImb(st);
            // بحث شامل دوري للفصول غير المتوازنة (حركات مركبة يصعب أن يصلها التلدين عشوائياً)
            if (imb.length && tn - lastDeep > DEEP_EVERY) { deepBalance(st, rand, Math.min(deadline, tn + DEEP_BUDGET)); lastDeep = now(); refreshImb(st); }
          }
        }
        const temp = T0 * Math.pow(T1 / T0, Math.max(prog, it / iters));
        if (balOn && imb.length && rand() < 0.2) { balanceMove(st, rand, temp); continue; }
        if (anyPr && rand() < 0.35) {
          const u = movable[(rand() * movable.length) | 0], s1 = st.unitSlot[u];
          // غالباً داخل نفس اليوم (إعادة ترتيب اليوم لعدة فصول معاً) وأحياناً مع يوم آخر
          const s2 = rand() < 0.6 ? ((s1 / P) | 0) * P + ((rand() * P) | 0) : (rand() * S) | 0;
          if (!chainApply(st, unitC[u], s1, s2, R4)) continue;
          if (relaxOK(R4.bad, R4.imb) && (R4.delta <= 0 || rand() < Math.exp(-R4.delta / temp))) continue;
          chainUndo(st, R4);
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
        clearKeys();
        addUnitKeys(u, d1, d2);
        if (v >= 0) addUnitKeys(v, d1, d2);
        const before = localCost(st), bad0 = lcBad, imb0 = lcImb;
        remove(st, u); if (v >= 0) remove(st, v);
        let ok = canPlace(st, u, s2);
        if (ok) { place(st, u, s2); if (v >= 0) { ok = canPlace(st, v, s1); if (ok) place(st, v, s1); else remove(st, u); } }
        if (!ok) { place(st, u, s1); if (v >= 0) place(st, v, s2); continue; }
        const delta = localCost(st) - before;
        if (relaxOK(lcBad - bad0, lcImb - imb0) && (delta <= 0 || rand() < Math.exp(-delta / temp))) continue;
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
