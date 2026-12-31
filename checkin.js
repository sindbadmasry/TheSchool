/**
 * تسجيل حضور المعلمين بالتطبيق (بفكرة أنظمة الحضور الحكومية بالموقع):
 * - المعلم: «تسجيل الحضور» ثم «تسجيل الانصراف» من موبايله — من داخل نطاق المدرسة (GPS) وبوقت الخادم
 *   (قواعد الأمان ترفض أي وقت غير وقت الخادم، ولا يسجّل إلا لنفسه ولليوم فقط ومرة واحدة)، ومن خارج النطاق بسبب يظهر للإدارة
 *   أو ممنوع لو أوقفت الإدارة ذلك. ويرى سجل حضوره الشهري. لا تُحفظ إحداثيات المعلم، فقط بعده عن المدرسة ودقة الموقع.
 * - الإدارة: كشف اليوم (حضر / متأخر / لم يحضر / إجازة / انصرف) بالأوقات والموقع، تسجيل يدوي لأي معلم،
 *   اعتماد الكشف (يكتب الحالة الرسمية في حضور المعلمين فيستخدمها الاحتياط والتقارير)، طباعة وExcel، وتقرير شهري.
 * - الإعدادات (المدير): موقع المدرسة ونطاقها، ومواعيد الدوام ومهلة التأخير، والسماح بالتسجيل من الخارج، ويوم الراحة.
 */
const CI_ST_ = {
  present: { name: 'حاضر', chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', ring: 'border-emerald-200', icon: 'fa-circle-check', ic: 'bg-emerald-100 text-emerald-700' },
  late: { name: 'متأخر', chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500', ring: 'border-amber-200', icon: 'fa-clock', ic: 'bg-amber-100 text-amber-700' },
  missing: { name: 'لم يحضر', chip: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500', ring: 'border-rose-200', icon: 'fa-user-xmark', ic: 'bg-rose-100 text-rose-700' },
  absent: { name: 'غائب', chip: 'bg-rose-600 text-white', dot: 'bg-rose-600', ring: 'border-rose-300', icon: 'fa-user-xmark', ic: 'bg-rose-600 text-white' },
  leave: { name: 'إجازة', chip: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500', ring: 'border-sky-200', icon: 'fa-umbrella-beach', ic: 'bg-sky-100 text-sky-700' },
  permit: { name: 'خروج بإذن', chip: 'bg-teal-100 text-teal-800', dot: 'bg-teal-500', ring: 'border-teal-200', icon: 'fa-door-open', ic: 'bg-teal-100 text-teal-700' },
  rest: { name: 'راحة (بلا حصص)', chip: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400', ring: 'border-slate-200', icon: 'fa-mug-hot', ic: 'bg-slate-100 text-slate-500' },
  waiting: { name: 'لم يسجّل بعد', chip: 'bg-slate-100 text-slate-600', dot: 'bg-slate-300', ring: 'border-slate-200', icon: 'fa-hourglass-half', ic: 'bg-slate-100 text-slate-500' }
};
/** ترتيب الكشف: من يحتاج تصرفاً أولاً */
const CI_ORDER_ = { missing: 0, absent: 1, waiting: 2, late: 3, present: 4, permit: 5, leave: 6, rest: 7 };
const CI_FILTERS_ = [['', 'الكل'], ['in', 'حضروا'], ['late', 'متأخر'], ['no', 'لم يحضر'], ['leave', 'إجازة / إذن'], ['out', 'انصرف'], ['far', 'من خارج المدرسة'], ['manual', 'تسجيل يدوي']];
const CI_FILTER_FN_ = {
  in: x => x.st === 'present' || x.st === 'late', late: x => x.st === 'late', no: x => x.st === 'missing' || x.st === 'absent' || x.st === 'waiting',
  leave: x => x.st === 'leave' || x.st === 'permit', out: x => !!x.outT, far: x => x.far, manual: x => x.manual
};
/** حالات التسجيل اليدوي من الإدارة */
const CI_EDIT_ST_ = [['p', 'حاضر', 'fa-circle-check'], ['غ', 'غائب', 'fa-user-xmark'], ['ع', 'إجازة', 'fa-umbrella-beach'], ['إ', 'خروج بإذن', 'fa-door-open']];
/** إعدادات الحضور محللة (تُعاد فقط لو تغيّر نص الإعداد) — خارج Alpine حتى لا تُكتب حالة أثناء العرض */
const CI_CACHE_ = { raw: null, pt: null, v: null };
/** فهرس تسجيلات كل يوم (يتجدد مع تغيّر الجدول نفسه) */
const ciPad_ = n => String(n).padStart(2, '0');
const ciHM_ = d => ciPad_(d.getHours()) + ':' + ciPad_(d.getMinutes());
const ciDistText_ = d => (d === null || d === undefined || d === '' ? '' : +d >= 1000 ? (Math.round(+d / 100) / 10) + ' كم' : Math.round(+d) + ' م');

/** رابط خرائط جوجل أو «خط العرض، خط الطول» ← إحداثيات */
function ciParseLoc_(s) {
  s = String(s || '').trim();
  if (!s) return null;
  const pats = [/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i, /(-?\d{1,2}\.\d{3,})\s*[,،\s]\s*(-?\d{1,3}\.\d{3,})/];
  for (const re of pats) {
    const m = re.exec(s);
    if (m) {
      const lat = +m[1], lng = +m[2];
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
    }
  }
  return null;
}

function checkinTools() {
  return {
    CI_ST: CI_ST_, CI_FILTERS: CI_FILTERS_, CI_EDIT_ST: CI_EDIT_ST_, CI_LEAVES: (window.SchoolEngine && SchoolEngine.CI_LEAVES) || [],
    /** شاشة التسجيل للمعلم: view = now (التسجيل) / log (سجلي) */
    ci: { show: false, kind: 'in', view: 'now', loc: null, locing: false, locErr: '', why: '', busy: false, done: null, err: '', off: 0, offAt: 0, offOk: null, tick: 0, month: '' },
    /** كشف الإدارة: mode = day / month */
    ciB: { mode: 'day', date: '', f: '', q: '', month: '' },
    ciEd: { show: false, date: '', tid: '', name: '', st: 'p', in: '', out: '', leave: '', note: '', info: null, had: false },
    ciSet: { on: true, lat: '', lng: '', r: 200, far: true, start: '', grace: 15, end: '', rest: false, link: '', msg: '', locing: false },

    /* ================= الإعدادات والصلاحيات ================= */
    get ciR() {
      const raw = this.setting('Check_Rules', ''), pt = this.setting('Period_Times', '');
      if (CI_CACHE_.raw !== raw || CI_CACHE_.pt !== pt || !CI_CACHE_.v) { CI_CACHE_.raw = raw; CI_CACHE_.pt = pt; CI_CACHE_.v = SchoolEngine.ciRules(raw, pt); }
      return CI_CACHE_.v;
    },
    /** المعلم المرتبط حسابه بقائمة المعلمين يسجّل حضوره بنفسه */
    get ciCanSelf() { return !!(this.user.teacherId && this.ciR.on && this.teacherById(this.user.teacherId)); },
    get ciCanBoard() { return this.can('tattendance'); },
    get ciCanEdit() { return this.can('tattendance', 'e'); },
    /** الوقت الآن بوقت الخادم (فرق ساعة الجهاز محسوب عند فتح شاشة التسجيل) */
    ciNowMs() { return Date.now() + (this.ci.off || 0); },
    ciStName(x) {
      if (!x) return '';
      if (x.st === 'late') return 'متأخر' + (x.late ? ' ' + x.late + ' د' : '');
      if (x.st === 'leave') return 'إجازة' + (x.leave ? ' ' + x.leave : '');
      if (x.st === 'permit') return 'خروج بإذن' + (x.outT ? ' ' + x.outT : '');
      return CI_ST_[x.st].name;
    },
    ciDist: ciDistText_,

    /* ================= حالة المعلم في يوم ================= */
    /** سياق يوم: كشف المعلمين (ومعتمد أم لا)، وتسجيلات اليوم، ومن يوم راحته، وهل فات موعد الحضور */
    ciDayCtx_(date) {
      const R = this.ciR, att = this.data.Attendance.find(r => r.Kind === 'معلمين' && r.Date === date) || null;
      const C = this.data.CheckIns || [];
      const rows = memo_(C, 'ciOn:' + date, () => { const m = {}; C.forEach(r => { if (String(r.Date).slice(0, 10) === date) m[String(r.Teacher_ID)] = r; }); return m; });
      const today = this.today(), now = new Date();
      const past = date < today || (date === today && now.getHours() * 60 + now.getMinutes() > SchoolEngine.hmMin(R.start) + R.grace);
      return { R, date, att, rec: att ? (att._rec || parseJson(att.Records, {}) || {}) : {}, live: !att || String(att.Live || '') === '1', rows, free: R.rest ? this.ciFree_(date) : {}, past };
    },
    /** المعلمون الذين ليس لهم حصص في اليوم (يوم راحتهم) — فقط لو الجدول موجود */
    ciFree_(date) {
      const TT = this.data.Timetable;
      return memo_(TT, 'ciFree:' + date, () => {
        const d = this.days.indexOf(this.dayName(date));
        if (d < 0 || !TT.length) return {};
        const busy = {}, out = {};
        TT.forEach(t => { if (+t.Day === d) busy[String(t.Teacher_ID)] = 1; });
        this.data.Teachers.forEach(t => { if (!busy[String(t.ID)]) out[String(t.ID)] = 1; });
        return out;
      }, [this.data.Teachers]);
    },
    /** حالة معلم في يوم: من الكشف الرسمي + تسجيل الحضور (نفس منطق الاعتماد في engine.js) */
    ciStatus_(t, c) {
      const E = SchoolEngine, R = c.R, id = String(t.ID), row = c.rows[id] || null, code = c.rec[id] || '';
      const inT = row ? E.ciTime(row, 'In') : '', outT = row ? E.ciTime(row, 'Out') : '';
      const late = inT ? E.ciLateMin(R, inT) : 0, early = outT ? E.ciEarlyMin(R, outT) : 0;
      let st;
      if (code === 'ع') st = 'leave';
      else if (code === 'إ') st = 'permit';
      else if (inT) st = late ? 'late' : 'present';
      else if (code === 'غ') st = 'absent';
      else if (code === 'ت') st = 'late';
      else if (c.att && !c.live) st = 'present';       // كشف كامل من شاشة الحضور: من لا رمز له حاضر
      else if (c.free[id]) st = 'rest';
      else st = c.past ? 'missing' : 'waiting';
      const self = P => !!row && +row[P + '_Ms'] > 0;
      // وقت التسجيل (من الخادم) لا يطابق تاريخ الصف: لا يُعتد به
      const bad = P => self(P) && this.dateKey(new Date(+row[P + '_Ms'])) !== String(row.Date).slice(0, 10);
      return {
        t, id, row, code, st, inT, outT, late, early,
        conflict: code === 'غ' && !!inT,
        inSelf: self('In'), outSelf: self('Out'), inBy: row ? String(row.In_By || '') : '', outBy: row ? String(row.Out_By || '') : '',
        far: !!row && (String(row.In_Far) === '1' || String(row.Out_Far) === '1'),
        why: row ? [row.In_Why, row.Out_Why].filter(Boolean).join(' — ') : '',
        dist: row && row.In_Dist !== '' && row.In_Dist !== undefined ? +row.In_Dist : null,
        acc: row && row.In_Acc !== '' && row.In_Acc !== undefined ? +row.In_Acc : null,
        leave: row ? String(row.Leave || '') : '', note: row ? String(row.Note || '') : '', by: row ? String(row.By || '') : '',
        bad: bad('In') || bad('Out'), manual: !!row && !!(row.In_By || row.Out_By)
      };
    },

    /* ================= المعلم: حضوري ================= */
    /** حالتي اليوم للبطاقة في الرئيسية */
    get ciMe() {
      if (!this.ciCanSelf) return null;
      this.clock;
      const date = this.dateKey(new Date(this.ciNowMs())), t = this.teacherById(this.user.teacherId);
      const x = this.ciStatus_(t, this.ciDayCtx_(date));
      return Object.assign(x, { date, R: this.ciR });
    },
    /** نص الحالة في بطاقة المعلم */
    get ciMeText() {
      const x = this.ciMe;
      if (!x) return '';
      if (x.outT) return 'حضور ' + x.inT + ' • انصراف ' + x.outT + (x.early ? ' (قبل الموعد بـ ' + x.early + ' د)' : '');
      if (x.inT) return 'سجّلت حضورك الساعة ' + x.inT + (x.late ? ' — متأخر ' + x.late + ' دقيقة' : ' — في الموعد');
      if (x.st === 'leave') return 'مسجّل لك اليوم: إجازة' + (x.leave ? ' ' + x.leave : '');
      if (x.st === 'absent') return 'مسجّل غياب اليوم — لو حضرت سجّل حضورك';
      return 'بداية الدوام ' + x.R.start + (x.R.grace ? ' (مهلة ' + x.R.grace + ' دقيقة)' : '');
    },
    async ciOpen(view) {
      if (!this.ciCanSelf) { if (this.user.teacherId || this.user.role === 'teacher') this.notify(this.ciR.on ? 'حسابك غير مربوط ببياناتك في قائمة المعلمين — اطلب من المدير ربطه' : 'تسجيل الحضور من التطبيق متوقف — راجع المدير', 'error'); return; }
      const me = this.ciMe;
      Object.assign(this.ci, { show: true, view: view || 'now', kind: me && me.inT ? 'out' : 'in', loc: null, locErr: '', why: '', busy: false, done: null, err: '', month: this.ci.month || this.today().slice(0, 7) });
      this.ciTickStart_();
      if ((view || 'now') === 'now' && !(me && me.outT)) { this.ciSync(); this.ciLocate(); }
    },
    ciClose() {
      this.ci.show = false;
      this.ciLocStop_();
      if (this._ciT) { clearInterval(this._ciT); this._ciT = null; }
    },
    ciTickStart_() {
      if (this._ciT) clearInterval(this._ciT);
      this._ciT = setInterval(() => { this.ci.tick++; if (!this.ci.show) { clearInterval(this._ciT); this._ciT = null; } }, 1000);
    },
    /** الساعة الآن بوقت الخادم */
    get ciClock() { this.ci.tick; const d = new Date(this.ciNowMs()); return ciHM_(d) + ':' + ciPad_(d.getSeconds()); },
    /**
     * فرق ساعة الجهاز عن الخادم: من رمز الدخول (Firebase)، أو تاريخ رد موقع التطبيق نفسه. يُعاد كل 5 دقائق.
     * قواعد الأمان ترفض أي تسجيل بوقت مختلف عن وقت الخادم بأكثر من 3 دقائق، فلا يفيد تغيير ساعة الموبايل.
     */
    async ciSync(force) {
      if (!force && this.ci.offAt && Date.now() - this.ci.offAt < 5 * 60000) return this.ci.off;
      let off = null;
      try { const fb = await this.fb(); if (fb && fb.serverOffset) off = await fb.serverOffset(); } catch (e) { off = null; }
      if (off === null && /^https?:$/.test(location.protocol)) {
        try {
          const t0 = Date.now(), r = await fetch('./?_t=' + t0, { method: 'HEAD', cache: 'no-store' }), t1 = Date.now();
          const d = Date.parse(r.headers.get('Date') || '');
          if (d) off = Math.round(d + 500 - (t0 + t1) / 2);
        } catch (e) { off = null; }
      }
      if (off !== null) { this.ci.off = Math.abs(off) < 1500 ? 0 : off; this.ci.offAt = Date.now(); this.ci.offOk = true; }
      else this.ci.offOk = false;
      return this.ci.off;
    },
    /** فرق الساعة بالدقائق (للتنبيه فقط) */
    get ciSkewMin() { return Math.round((this.ci.off || 0) / 60000); },
    /** الموقع: أفضل قراءة خلال 20 ثانية (يتوقف عند دقة 25 متر) — لا يُرسل للخادم إلا البعد عن المدرسة */
    ciLocate() {
      const R = this.ciR;
      this.ciLocStop_();
      this.ci.loc = null; this.ci.locErr = '';
      if (R.lat === null) return;
      if (!navigator.geolocation) { this.ci.locErr = 'هذا الجهاز لا يدعم تحديد الموقع'; return; }
      this.ci.locing = true;
      const take = p => {
        const c = p.coords, acc = Math.round(c.accuracy || 0);
        if (this.ci.loc && this.ci.loc.acc <= acc) return;
        const dist = Math.round(SchoolEngine.geoDist(R.lat, R.lng, c.latitude, c.longitude));
        this.ci.loc = { lat: c.latitude, lng: c.longitude, acc, dist, inside: SchoolEngine.ciInside(R, dist, acc) };
        this.ci.locErr = '';
        if (acc <= 25) this.ciLocStop_();
      };
      const fail = e => {
        if (this.ci.loc) { this.ciLocStop_(); return; }
        this.ci.locing = false;
        // نسخة الكمبيوتر (app://) لا تحدد الموقع أصلاً: التسجيل من الموبايل
        this.ci.locErr = location.protocol === 'app:' ? 'نسخة الكمبيوتر لا تحدد مكانك — سجّل حضورك من الموبايل (افتح موقع البرنامج على الموبايل)'
          : e && e.code === 1 ? 'لم تسمح للتطبيق باستخدام الموقع — اسمح به من إعدادات المتصفح (رمز القفل بجوار العنوان) ثم أعد المحاولة'
          : e && e.code === 3 ? 'استغرق تحديد الموقع وقتاً طويلاً — شغّل الموقع (GPS) واقترب من مكان مفتوح ثم أعد المحاولة'
          : 'تعذّر تحديد موقعك — شغّل الموقع (GPS) ثم أعد المحاولة';
        this.ciLocStop_();
      };
      try {
        this._ciW = navigator.geolocation.watchPosition(take, fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        this._ciWT = setTimeout(() => { if (this.ci.loc) this.ciLocStop_(); else fail({ code: 3 }); }, 20000);
      } catch (e) { fail(e); }
    },
    ciLocStop_() {
      if (this._ciW !== undefined && this._ciW !== null && navigator.geolocation) navigator.geolocation.clearWatch(this._ciW);
      this._ciW = null;
      if (this._ciWT) { clearTimeout(this._ciWT); this._ciWT = null; }
      this.ci.locing = false;
    },
    /** حالة الموقع: داخل النطاق / جاري التحديد / خارج النطاق أو تعذّر */
    get ciLocState() {
      const R = this.ciR, l = this.ci.loc;
      if (R.lat === null) return { lvl: 'info', text: 'لم تحدد الإدارة موقع المدرسة — سيُسجَّل الوقت فقط' };
      if (l && l.inside) return { lvl: 'ok', text: 'داخل نطاق المدرسة' + (l.dist ? ' — على بعد ' + ciDistText_(l.dist) : '') + ' (دقة ±' + l.acc + ' م)' };
      // ننتظر قراءة أدق قبل الحكم بأنه خارج المدرسة
      if (this.ci.locing) return { lvl: 'info', wait: true, text: l ? 'جاري تحسين دقة الموقع… (±' + l.acc + ' م)' : 'جاري تحديد موقعك…' };
      const where = l ? 'خارج نطاق المدرسة — على بعد ' + ciDistText_(l.dist) + (l.acc > 60 ? ' (دقة الموقع ضعيفة ±' + l.acc + ' م)' : '') : (this.ci.locErr || 'لم يُحدَّد موقعك');
      return { lvl: R.far ? 'warn' : 'danger', text: where, retry: true, out: true };
    },
    /** المطلوب قبل الإرسال: إنترنت، وداخل النطاق أو سبب لو من الخارج ومسموح */
    get ciGate() {
      const s = this.ciLocState;
      if (!this.online) return { ok: false, text: 'لا يوجد اتصال بالإنترنت — التسجيل يحتاج الإنترنت لأخذ وقت الخادم' };
      if (s.wait) return { ok: false, text: 'انتظر تحديد الموقع…' };
      if (!s.out) return { ok: true };
      if (!this.ciR.far) return { ok: false, text: 'التسجيل من داخل المدرسة فقط — اقترب من المدرسة وأعد تحديد الموقع' };
      return { ok: String(this.ci.why || '').trim().length >= 3, needWhy: true, text: 'اكتب سبب التسجيل من خارج المدرسة' };
    },
    /** سطر الوقت في شاشة التسجيل */
    get ciTimeText() {
      if (this.ci.offOk === null) return 'جاري ضبط الوقت مع الخادم…';
      if (this.ci.offOk === false) return 'تعذّر ضبط الوقت الآن — يُعتمد وقت الخادم عند الحفظ';
      const m = this.ciSkewMin;
      return m ? 'ساعة جهازك ' + (m > 0 ? 'متأخرة' : 'متقدمة') + ' ' + Math.abs(m) + ' دقيقة — المعروض هو وقت الخادم' : 'الوقت مضبوط على وقت الخادم';
    },
    ciView(v) {
      this.ci.view = v;
      const me = this.ciMe;
      if (v === 'now' && !this.ci.done && !this.ci.loc && !this.ci.locing && !(me && me.outT)) { this.ciSync(); this.ciLocate(); }
    },
    /** من الكشف للإعدادات مباشرة (قسم حضور المعلمين) */
    ciGoSettings() {
      this.goSub('admin', 'settings');
      this.setSec = 'checkin';
      this.ciSetLoad();
      this.$nextTick(() => { const el = document.querySelector('[data-sec="checkin"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    },
    async ciSubmit() {
      const g = this.ciGate;
      if (this.ci.busy || !g.ok) return;
      this.ci.busy = true; this.ci.err = '';
      await this.ciSync();
      const l = this.ci.loc, p = { kind: this.ci.kind, at: this.ciNowMs() };
      if (l) Object.assign(p, { lat: l.lat, lng: l.lng, acc: l.acc });
      if (g.needWhy) p.why = String(this.ci.why || '').trim();
      const res = await this.write('checkIn', p);
      this.ci.busy = false;
      if (res && res.success) {
        this.applyChanges(res);
        this.ci.done = res;
        this.ciLocStop_();
        return;
      }
      // رفض الخادم (غالباً ساعة الجهاز أو قواعد أمان قديمة): نعيد حساب الفرق ونوضح السبب
      this.ci.offAt = 0;
      this.ci.err = res && res.network ? 'لا يوجد اتصال بالإنترنت — حاول مرة أخرى'
        : res && /صلاحية|permission/i.test(res.error || '') ? 'رفض الخادم التسجيل — غالباً ساعة الموبايل غير مضبوطة: فعّل «الوقت التلقائي» من إعدادات الموبايل ثم أعد المحاولة. لو تكرر أبلغ المدير.'
        : (res && res.error) || 'تعذّر التسجيل';
    },

    /* ================= سجل الشهر ================= */
    /** أيام الشهر التي فيها كشف معلمين أو تسجيل حضور (حتى اليوم) */
    ciMonthDates(month) {
      const today = this.today(), set = new Set();
      this.data.Attendance.forEach(r => { if (r.Kind === 'معلمين' && String(r.Date).startsWith(month) && r.Date <= today) set.add(r.Date); });
      (this.data.CheckIns || []).forEach(r => { const d = String(r.Date).slice(0, 10); if (d.startsWith(month) && d <= today) set.add(d); });
      return [...set].sort();
    },
    /** إحصاء معلم في أيام: حضور، تأخير، غياب، إجازات، إذن، انصراف مبكر */
    ciStats_(t, ctxs) {
      const s = { t, days: 0, present: 0, late: 0, lateMin: 0, absent: 0, leave: 0, leaves: {}, permit: 0, early: 0, earlyMin: 0, far: 0, manual: 0, rest: 0, list: [] };
      ctxs.forEach(c => {
        const x = this.ciStatus_(t, c);
        x.date = c.date;
        s.list.push(x);
        if (x.st === 'waiting') return;
        if (x.st === 'rest') { s.rest++; return; }
        s.days++;
        if (x.st === 'present' || x.st === 'late' || x.st === 'permit') s.present++;
        if (x.st === 'late') { s.late++; s.lateMin += x.late; }
        if (x.st === 'missing' || x.st === 'absent') s.absent++;
        if (x.st === 'leave') { s.leave++; const k = x.leave || 'بدون نوع'; s.leaves[k] = (s.leaves[k] || 0) + 1; }
        if (x.st === 'permit') s.permit++;
        if (x.early) { s.early++; s.earlyMin += x.early; }
        if (x.far) s.far++;
        if (x.manual) s.manual++;
      });
      return s;
    },
    ciLeavesText(s) { return Object.keys(s.leaves).map(k => k + ' ' + s.leaves[k]).join('، '); },
    /** شهور للاختيار: الحالي وما قبله (5 شهور) */
    get ciMonths() {
      const out = [], d = new Date(); d.setDate(1);
      for (let i = 0; i < 6; i++) { out.push(d.getFullYear() + '-' + ciPad_(d.getMonth() + 1)); d.setMonth(d.getMonth() - 1); }
      return out;
    },
    ciMonthName(m) { const [y, mo] = String(m).split('-').map(Number); return (['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][mo - 1] || '') + ' ' + y; },
    /** سجلي (المعلم): أيام الشهر بالأحدث أولاً + المجموع */
    get ciMyLog() {
      if (!this.ciCanSelf) return null;
      const t = this.teacherById(this.user.teacherId), m = this.ci.month || this.today().slice(0, 7);
      const s = this.ciStats_(t, this.ciMonthDates(m).map(d => this.ciDayCtx_(d)));
      s.list = s.list.filter(x => x.st !== 'waiting').reverse();
      return s;
    },

    /* ================= كشف الإدارة ================= */
    openCiBoard(date) {
      if (!this.ciCanBoard) { this.ciOpen(); return; }
      this.ciB.date = date || this.ciB.date || this.today();
      this.ciB.mode = 'day';
      this.goSub('attendance', 'tci');
    },
    ciShift(n) { const d = new Date((this.ciB.date || this.today()) + 'T12:00:00'); d.setDate(d.getDate() + n); this.ciB.date = this.dateKey(d); },
    get ciDate() { return this.ciB.date || this.today(); },
    /** كل المعلمين بحالاتهم في يوم */
    ciBoardOn(date) {
      const c = this.ciDayCtx_(date);
      const list = this.teachers.map(t => this.ciStatus_(t, c));
      list.ctx = c;
      return list;
    },
    /** كشف اليوم المختار */
    get ciBoard() { this.clock; return this.ciBoardOn(this.ciDate); },
    get ciCounts() { return this.ciCountsOf(this.ciBoard); },
    ciCountsOf(list) {
      const c = { all: 0, in: 0, late: 0, no: 0, leave: 0, out: 0, far: 0, manual: 0, waiting: 0, missing: 0, rest: 0 };
      list.forEach(x => {
        c.all++;
        if (x.st === 'present' || x.st === 'late') c.in++;
        if (x.st === 'late') c.late++;
        if (x.st === 'missing' || x.st === 'absent' || x.st === 'waiting') c.no++;
        if (x.st === 'waiting') c.waiting++;
        if (x.st === 'missing') c.missing++;
        if (x.st === 'leave' || x.st === 'permit') c.leave++;
        if (x.st === 'rest') c.rest++;
        if (x.outT) c.out++;
        if (x.far) c.far++;
        if (x.manual) c.manual++;
      });
      return c;
    },
    ciFilterCount(k) { const c = this.ciCounts; return k ? c[k] : c.all; },
    /** الكشف بعد الفلتر والبحث: من يحتاج تصرفاً أولاً، ثم بوقت الحضور */
    get ciList() {
      const f = CI_FILTER_FN_[this.ciB.f], words = nameKey(this.ciB.q || '').split(' ').filter(Boolean);
      return this.ciBoard.filter(x => (!f || f(x)) && (!words.length || words.every(w => nameKey(x.t.Name + ' ' + (x.t.Specialty || '')).includes(w))))
        .sort((a, b) => CI_ORDER_[a.st] - CI_ORDER_[b.st] || String(a.inT || '99').localeCompare(String(b.inT || '99')) || this.byName(a.t, b.t));
    },
    /** حالة الكشف الرسمي لليوم: none لم يُسجَّل / live فيه بعض الحالات / final معتمد */
    get ciLive() { const c = this.ciBoard.ctx; return !c.att ? 'none' : c.live ? 'live' : 'final'; },
    /** المعتمد لا يطابق التسجيلات الحالية (حضر أحد بعد الاعتماد...) */
    get ciStale() {
      const c = this.ciBoard.ctx;
      if (!c.att || c.live) return 0;
      const codes = this.ciApproveCodes_(c);
      return this.teachers.filter(t => (c.rec[t.ID] || '') !== (codes[t.ID] || '')).length;
    },
    ciApproveCodes_(c) {
      const inTimes = {};
      Object.keys(c.rows).forEach(id => { inTimes[id] = SchoolEngine.ciTime(c.rows[id], 'In'); });
      return SchoolEngine.ciApproveCodes(this.teachers.map(t => String(t.ID)), c.rec, inTimes, c.R, c.free);
    },
    /** اعتماد الكشف: معاينة بالأسماء ثم الحفظ (نفس حساب الخادم) */
    ciApprove() {
      const date = this.ciDate;
      if (date > this.today()) { this.notify('لا يمكن اعتماد يوم لم يأتِ بعد', 'error'); return; }
      const codes = this.ciApproveCodes_(this.ciDayCtx_(date));
      const pick = c => this.teachers.filter(t => codes[t.ID] === c);
      const names = l => l.slice(0, 10).map(t => t.Name).join('، ') + (l.length > 10 ? ' و' + (l.length - 10) + ' آخرين' : '');
      const ab = pick('غ'), lt = pick('ت'), lv = pick('ع');
      const msg = 'اعتماد كشف حضور المعلمين — ' + this.dayName(date) + ' ' + date + '\n\n'
        + (ab.length ? '• غياب (' + ab.length + '): ' + names(ab) : '• لا يوجد غياب') + '\n'
        + (lt.length ? '• تأخير (' + lt.length + '): ' + names(lt) + '\n' : '')
        + (lv.length ? '• إجازات (' + lv.length + ')\n' : '')
        + '\nالكشف المعتمد يستخدمه الاحتياط والتقارير، ويمكنك تعديل أي معلم بعد ذلك.';
      this.confirmBox = { show: true, ok: true, icon: 'fa-clipboard-check', message: msg, fn: () => this.run('approveTeacherDay', { date }, 'تم اعتماد كشف المعلمين') };
    },
    /** التسجيل اليدوي: يفتح على حالة المعلم الحالية */
    ciEdit(x) {
      if (!this.ciCanEdit || !x) return;
      const date = this.ciDate, R = this.ciR, now = new Date();
      const st = x.code === 'غ' && !x.inT ? 'غ' : x.code === 'ع' ? 'ع' : x.code === 'إ' ? 'إ' : 'p';
      const def = date === this.today() && now.getHours() >= 5 ? ciHM_(now) : R.start;
      this.ciEd = { show: true, date, tid: x.id, name: x.t.Name, st, in: x.inT || def, out: x.outT || '', leave: x.leave || this.CI_LEAVES[0] || '', note: x.note || '', info: x, had: !!(x.row || x.code) };
    },
    async ciEdSave() {
      const e = this.ciEd, p = { date: e.date, teacherId: e.tid, status: e.st, note: e.note };
      if (e.st === 'p' || e.st === 'إ') { p.in = e.in; p.out = e.out; }
      if (e.st === 'ع') p.leave = e.leave;
      const res = await this.run('saveTeacherDay', p, 'تم حفظ ' + e.name);
      if (res) e.show = false;
    },
    ciEdClear() {
      const e = this.ciEd;
      this.confirmBox = { show: true, message: 'مسح كل تسجيلات ' + e.name + ' يوم ' + e.date + '؟ (وقت الحضور والانصراف والحالة والملاحظة)', fn: async () => { const res = await this.run('saveTeacherDay', { date: e.date, teacherId: e.tid, clear: true }, 'تم المسح'); if (res) e.show = false; } };
    },
    /** سطر الموقع/المصدر تحت الوقت */
    ciSrcText(x, P) {
      if (!x.row) return '';
      const by = P === 'In' ? x.inBy : x.outBy, self = P === 'In' ? x.inSelf : x.outSelf;
      if (by) return 'يدوي: ' + by;
      if (!self) return '';
      const r = x.row, far = String(r[P + '_Far']) === '1', d = r[P + '_Dist'];
      if (far) return 'من خارج المدرسة' + (d !== '' ? ' (' + ciDistText_(d) + ')' : '') + (r[P + '_Why'] ? ': ' + r[P + '_Why'] : '');
      return d !== '' && d !== undefined ? 'بالموقع — ' + ciDistText_(d) : 'من التطبيق';
    },
    /** ملاحظات المعلم في الكشف: مصدر الحضور والانصراف (بالموقع / من الخارج وسببه / يدوي) + الملاحظة */
    ciNotes(x) {
      const a = this.ciSrcText(x, 'In'), b = this.ciSrcText(x, 'Out');
      const src = a && b && a !== b ? 'الحضور ' + a + ' — الانصراف ' + b : a || (b ? 'الانصراف ' + b : '');
      return [src, x.note].filter(Boolean).join(' — ');
    },
    /** شارة الرئيسية: حضر كذا من المطلوب حضورهم اليوم */
    get ciTodayBadge() {
      if (!this.ciCanBoard || !this.data.Teachers.length) return '';
      this.clock;
      const c = this.ciCountsOf(this.ciBoardOn(this.today()));
      return c.in + '/' + (c.all - c.rest - c.leave);
    },

    /* ================= التقرير الشهري ================= */
    get ciMonthRows() {
      const m = this.ciB.month || this.today().slice(0, 7);
      const ctxs = this.ciMonthDates(m).map(d => this.ciDayCtx_(d));
      const rows = this.teachers.map(t => this.ciStats_(t, ctxs));
      rows.days = ctxs.length;
      return rows;
    },

    /* ================= الطباعة وExcel ================= */
    printCiDay() {
      const e = s => this.escape(s), date = this.ciDate, c = this.ciCounts;
      const list = this.ciBoard.slice().sort((a, b) => this.byName(a.t, b.t));
      const rows = list.map((x, i) => `<tr><td>${i + 1}</td><td class="left">${e(x.t.Name)}</td><td>${e(x.inT)}</td><td>${e(x.outT)}</td><td>${e(this.ciStName(x))}</td><td>${x.early ? x.early : ''}</td><td class="left">${e(this.ciNotes(x))}</td><td></td></tr>`).join('');
      const title = 'كشف حضور وانصراف المعلمين — ' + this.dayName(date) + ' ' + date;
      const sum = 'حضر ' + c.in + ' من ' + c.all + ' — متأخر ' + c.late + ' — لم يحضر ' + c.no + ' — إجازة/إذن ' + c.leave + (this.ciLive === 'final' ? ' — الكشف معتمد' : ' — الكشف غير معتمد بعد');
      this.printHtml(title, `${this.printHeader(title)}<p class="muted">${e(sum)} — بداية الدوام ${e(this.ciR.start)}</p>
        <table><tr><th>#</th><th>المعلم</th><th>الحضور</th><th>الانصراف</th><th>الحالة</th><th>انصراف مبكر (د)</th><th>ملاحظات</th><th>توقيع</th></tr>${rows}</table>${this.signRow(['شئون العاملين'])}`);
    },
    printCiMonth() {
      const e = s => this.escape(s), m = this.ciB.month || this.today().slice(0, 7), R = this.ciMonthRows;
      const rows = R.slice().sort((a, b) => this.byName(a.t, b.t)).map((s, i) => `<tr><td>${i + 1}</td><td class="left">${e(s.t.Name)}</td><td>${s.present}</td><td>${s.late}</td><td>${s.lateMin}</td><td>${s.absent}</td><td>${s.leave}${s.leave ? ' <small>(' + e(this.ciLeavesText(s)) + ')</small>' : ''}</td><td>${s.permit}</td><td>${s.early}</td><td>${s.far}</td></tr>`).join('');
      const title = 'تقرير حضور المعلمين — ' + this.ciMonthName(m);
      this.printHtml(title, `${this.printHeader(title)}<p class="muted">أيام العمل المسجلة: ${R.days} — بداية الدوام ${e(this.ciR.start)} ومهلة التأخير ${this.ciR.grace} دقيقة</p>
        <table><tr><th>#</th><th>المعلم</th><th>أيام الحضور</th><th>مرات التأخير</th><th>دقائق التأخير</th><th>الغياب</th><th>الإجازات</th><th>إذن خروج</th><th>انصراف مبكر</th><th>من خارج المدرسة</th></tr>${rows}</table>${this.signRow(['شئون العاملين'])}`);
    },
    /** سجل معلم واحد في الشهر (للمدير من التقرير، وللمعلم من سجلي) */
    printCiTeacher(tid, month) {
      const e = s => this.escape(s), t = this.teacherById(tid);
      if (!t) return;
      const m = month || this.today().slice(0, 7), s = this.ciStats_(t, this.ciMonthDates(m).map(d => this.ciDayCtx_(d)));
      const rows = s.list.filter(x => x.st !== 'waiting').map(x => `<tr><td>${e(this.dayName(x.date))}</td><td>${e(x.date)}</td><td>${e(x.inT)}</td><td>${e(x.outT)}</td><td>${e(this.ciStName(x))}</td><td class="left">${e(this.ciNotes(x))}</td></tr>`).join('');
      const title = 'سجل حضور المعلم: ' + t.Name + ' — ' + this.ciMonthName(m);
      this.printHtml(title, `${this.printHeader(title)}<p class="muted">حضور ${s.present} — تأخير ${s.late} (${s.lateMin} د) — غياب ${s.absent} — إجازات ${s.leave} — إذن ${s.permit} — انصراف مبكر ${s.early}</p>
        <table><tr><th>اليوم</th><th>التاريخ</th><th>الحضور</th><th>الانصراف</th><th>الحالة</th><th>ملاحظات</th></tr>${rows}</table>${this.signRow(['المعلم', 'شئون العاملين'])}`);
    },

    /* ================= إعدادات الحضور (المدير) ================= */
    ciSetLoad() {
      const R = this.ciR, raw = parseJson(this.setting('Check_Rules', ''), {}) || {};
      this.ciSet = { on: R.on, lat: R.lat === null ? '' : String(R.lat), lng: R.lng === null ? '' : String(R.lng), r: R.r, far: R.far, start: raw.start || '', grace: R.grace, end: R.end, rest: R.rest, link: '', msg: '', locing: false };
    },
    ciSetFromLink() {
      const p = ciParseLoc_(this.ciSet.link);
      if (p) { this.ciSet.lat = String(p.lat); this.ciSet.lng = String(p.lng); this.ciSet.msg = 'تم أخذ الموقع من الرابط'; this.ciSet.link = ''; return; }
      this.ciSet.msg = /goo\.gl|maps\.app/.test(this.ciSet.link) ? 'الرابط المختصر لا يحتوي الإحداثيات: افتحه في المتصفح وانسخ الرابط الكامل من شريط العنوان، أو اضغط مطولاً على المدرسة في خرائط جوجل وانسخ الرقمين.' : 'لم أجد إحداثيات في النص — الصق رابط خرائط جوجل الكامل أو «خط العرض، خط الطول»';
    },
    ciSetHere() {
      if (!navigator.geolocation) { this.ciSet.msg = 'هذا الجهاز لا يدعم تحديد الموقع — الصق رابط خرائط جوجل بدلاً منه'; return; }
      this.ciSet.locing = true; this.ciSet.msg = 'جاري تحديد موقعك…';
      navigator.geolocation.getCurrentPosition(p => {
        this.ciSet.locing = false;
        this.ciSet.lat = String(Math.round(p.coords.latitude * 1e6) / 1e6); this.ciSet.lng = String(Math.round(p.coords.longitude * 1e6) / 1e6);
        this.ciSet.msg = 'تم تحديد موقعك (دقة ±' + Math.round(p.coords.accuracy) + ' م)' + (p.coords.accuracy > 60 ? ' — الدقة ضعيفة: جرّب من الموبايل داخل فناء المدرسة' : '');
      }, e => {
        this.ciSet.locing = false;
        this.ciSet.msg = e && e.code === 1 ? 'لم تسمح باستخدام الموقع — اسمح به من إعدادات المتصفح، أو الصق رابط خرائط جوجل' : 'تعذّر تحديد الموقع — الصق رابط خرائط جوجل بدلاً منه';
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    },
    get ciSetMap() { const s = this.ciSet; return s.lat !== '' && s.lng !== '' ? 'https://www.google.com/maps?q=' + encodeURIComponent(s.lat + ',' + s.lng) : ''; },
    async ciSetSave() {
      const s = this.ciSet;
      const v = { on: s.on ? 1 : 0, lat: String(s.lat).trim(), lng: String(s.lng).trim(), r: s.r, far: s.far ? 1 : 0, start: s.start, grace: s.grace, end: s.end, rest: s.rest ? 1 : 0 };
      const res = await this.run('saveSettings', { values: { Check_Rules: v } }, 'تم حفظ إعدادات حضور المعلمين');
      if (res) this.ciSetLoad();
    }
  };
}
