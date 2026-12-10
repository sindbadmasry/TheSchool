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
 * أولوية المواد (priorityFirst + assignment.priority): مواد «النجمة» تأتي في أول حصص اليوم للفصل،
 * ولا تسبقها مادة عادية أو خانة فارغة (تكلفة عالية جداً يحاول التوليد جعلها صفراً).
 */
(function (root) {
  'use strict';

  const W_CLASS_GAP = 10;   // خانة فارغة في يوم الفصل قبل آخر حصة
  const W_SPREAD = 4;       // كل حصة إضافية لنفس المادة في نفس اليوم
  const W_TEACHER_GAP = 2;  // فراغ في يوم المعلم بين أول وآخر حصة
  const W_SPLIT = 12;       // نفس المادة مرتين في اليوم لكن غير متتاليتين (مثلاً الحصة 1 والحصة 5)
  const W_SINGLE = 3;       // وضع «الفترة»: حصة منفردة لمادة يمكن جعلها فترة (حصتان متتاليتان)
  const W_PRIORITY = 40;    // حصة مادة لها أولوية تسبقها حصة عادية أو خانة فارغة في يوم الفصل (لكل حصة سابقة)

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
    const classes = (input.classes || []).map((c, i) => {
      classIdx[c.id] = i;
      const pc = c.periods > 0 ? Math.min(P, c.periods | 0) : P;
      const avail = new Uint8Array(S);
      for (let s = 0; s < S; s++) avail[s] = s % P < pc ? 1 : 0;
      return { id: c.id, name: c.name || c.id, load: 0, periods: pc, avail, slots: D * pc };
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
      assignments.push({ id: a.id, c, t, g, subjectId: a.subjectId, n, maxPerDay, label: a.label || a.subjectId, priority: !!(input.priorityFirst && a.priority) });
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

  function generate(input) {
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

    let best = null;
    let attempt = 0;
    const baseSeed = (input.seed >>> 0) || 12345;
    do {
      const r = construct(baseSeed + attempt * 7919);
      if (!best || r.unplaced.length < best.unplaced.length) best = r;
      attempt++;
      // لو الفحص المسبق أثبت استحالة توزيع الكل (فصل/معلم أكبر من الخانات) لا فائدة من محاولات كثيرة
    } while (best.unplaced.length && attempt < (prep.errors.length ? 3 : 30) && now() - started < timeLimit * 0.6);

    const st = best.state;
    const rand = rng(baseSeed ^ 0x9e3779b9);
    improve(st, rand, started + timeLimit);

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
      stats: Object.assign({ total: U, placed: placements.length, attempts: attempt, ms: Math.round(now() - started) }, score)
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
      return true;
    }

    /* ---------------- المرحلة 1: الإنشاء ---------------- */
    function construct(seed) {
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

      const tabu = new Int32Array(U * S);
      const ejected = new Int32Array(U);
      const maxIter = 60 * U + 5000;
      let iter = 0;
      const conf = [];
      while (queue.length && iter < maxIter) {
        iter++;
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
      return { state: st, unplaced };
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
    /** أولوية المواد عند الإنشاء: مادة النجمة تفضّل أول اليوم، والعادية تتجنب أن تسبق مادة نجمة */
    function priorityPlaceCost(st, u, s, conf) {
      const c = unitC[u], d = (s / P) | 0, p0 = s % P;
      let n = 0;
      for (let p = 0; p < P; p++) {
        if (p === p0) continue;
        const x = st.classOcc[c * S + d * P + p];
        if (x < 0 || conf.indexOf(x) >= 0) continue;
        if (unitPr[u] ? (p < p0 && !unitPr[x]) : (p > p0 && unitPr[x])) n++;
      }
      return n * W_PRIORITY / 2 + (unitPr[u] ? p0 * 2 : 0);
    }
    /** عدد مرات سبق حصة عادية أو خانة فارغة لحصة مادة لها أولوية في يوم الفصل */
    function priorityLate(st, c, d) {
      let before = 0, late = 0;
      for (let p = 0; p < P; p++) {
        const x = st.classOcc[c * S + d * P + p];
        if (x >= 0 && unitPr[x]) late += before;
        else before++;
      }
      return late;
    }
    function classDayCost(st, c, d) {
      let last = -1;
      for (let p = P - 1; p >= 0; p--) if (st.classOcc[c * S + d * P + p] >= 0) { last = p; break; }
      let gaps = 0;
      for (let p = 0; p < last; p++) if (st.classOcc[c * S + d * P + p] < 0) gaps++;
      return gaps * W_CLASS_GAP + (anyPr ? priorityLate(st, c, d) * W_PRIORITY : 0);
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
      let classGaps = 0, teacherGaps = 0, repeats = 0, splits = 0, singles = 0, priorityLateN = 0;
      for (let c = 0; c < C; c++) for (let d = 0; d < D; d++) { const pl = anyPr ? priorityLate(st, c, d) : 0; priorityLateN += pl; classGaps += (classDayCost(st, c, d) - pl * W_PRIORITY) / W_CLASS_GAP; }
      for (let t = 0; t < T; t++) for (let d = 0; d < D; d++) teacherGaps += teacherDayCost(st, t, d) / W_TEACHER_GAP;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) { const x = dayParts(st, g, d); repeats += x.rep; splits += x.split ? 1 : 0; singles += x.single; }
      let score = classGaps * W_CLASS_GAP + teacherGaps * W_TEACHER_GAP + priorityLateN * W_PRIORITY;
      for (let g = 0; g < G; g++) for (let d = 0; d < D; d++) score += assignDayCost(st, g, d);
      return { classGaps, teacherGaps, repeats, splits, singles, pairs, priorityLate: priorityLateN, score };
    }

    /* ---------------- المرحلة 2: التحسين ---------------- */
    function improve(st, rand, deadline) {
      const movable = [];
      for (let u = 0; u < U; u++) if (!unitLocked[u] && st.unitSlot[u] >= 0) movable.push(u);
      if (!movable.length) return;
      const iters = Math.min(4000000, 4000 * movable.length);
      const T0 = 3, T1 = 0.05;
      const keysC = [], keysT = [], keysA = [];
      const addKey = (arr, k) => { if (arr.indexOf(k) < 0) arr.push(k); };
      const localCost = () => {
        let sum = 0;
        for (let i = 0; i < keysC.length; i++) sum += classDayCost(st, (keysC[i] / D) | 0, keysC[i] % D);
        for (let i = 0; i < keysT.length; i++) sum += teacherDayCost(st, (keysT[i] / D) | 0, keysT[i] % D);
        for (let i = 0; i < keysA.length; i++) sum += assignDayCost(st, (keysA[i] / D) | 0, keysA[i] % D);
        return sum;
      };
      // الحرارة تنخفض حسب التقدم في عدد المحاولات أو الوقت (أيهما أسبق) حتى لو انتهى الوقت مبكراً
      const t0 = now(), span = Math.max(1, deadline - t0);
      let prog = 0;
      for (let it = 0; it < iters; it++) {
        if ((it & 1023) === 0) { const tn = now(); if (tn > deadline) break; prog = Math.max(it / iters, (tn - t0) / span); }
        const temp = T0 * Math.pow(T1 / T0, Math.max(prog, it / iters));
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
