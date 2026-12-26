/* المنصة (أكثر من مدرسة على نفس البرنامج): كود المدرسة في الدخول، اشتراك المدرسة، ولوحة مالك المنصة */
const SCHOOL_CODE_KEY = 'school_code';
const SAAS_DAY_ = 86400000;
const SAAS_CODE_RE_ = /^[a-z0-9][a-z0-9-]{2,29}$/;
const SAAS_MONTHS_ = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** حالة اشتراك المدرسة في لوحة المالك: [الاسم، لون الشارة] */
const SCHOOL_STATES = {
  active: ['نشط', 'bg-emerald-50 text-emerald-700'],
  soon: ['ينتهي قريباً', 'bg-amber-50 text-amber-800'],
  expired: ['منتهي — للعرض فقط', 'bg-rose-50 text-rose-700'],
  suspended: ['موقوف', 'bg-slate-200 text-slate-700']
};

function saasTools() {
  return {
    /** كود المدرسة الحالية ('' = المدرسة الأساسية) */
    school: '',
    /** اشتراك المدرسة الحالية: { code, name, status: active/expired, expiresAt } */
    schoolSub: null,
    /** إظهار خانة كود المدرسة في شاشة الدخول */
    codeOpen: false,
    SCHOOL_STATES,
    plat: { loaded: false, owner: false, claimable: false, rulesOutdated: false, schools: [], q: '', filter: '', busy: false },
    platNew: { show: false, created: null },
    platEdit: { show: false, s: null },
    platPw: { show: false, s: null, users: [] },

    /* ================= الدخول بكود المدرسة ================= */
    /** رابط ?s=الكود يملأ الكود، وإلا آخر كود استُخدم على هذا الجهاز */
    initSaas() {
      let code = '', connect = false;
      try { const u = new URL(location.href); code = u.searchParams.get('s') || u.searchParams.get('school') || ''; connect = u.searchParams.has('connect'); } catch (e) { /* */ }
      // إعدادات الاتصال مخفية عن المستخدمين؛ تفتح للفني بالرابط ?connect (ثم يُحذف من الرابط)
      if (connect) {
        try { const u = new URL(location.href); u.searchParams.delete('connect'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* */ }
        setTimeout(() => this.openApiModal(), 0);
      }
      if (code) this.storageSet(SCHOOL_CODE_KEY, this.normCode(code));
      this.loginForm.school = this.normCode(code || this.storageGet(SCHOOL_CODE_KEY) || '');
      this.codeOpen = !!this.loginForm.school;
    },
    normCode(c) { return String(c === undefined || c === null ? '' : c).trim().toLowerCase(); },
    get schoolCodeOk() { const c = this.normCode(this.loginForm.school); return !c || SAAS_CODE_RE_.test(c); },
    openCode() {
      this.codeOpen = true;
      this.$nextTick(() => { const el = document.querySelector('[data-school-code] input'); if (el) el.focus(); });
    },
    /** بعد الدخول: نتذكر المدرسة على الجهاز */
    rememberSchool(res) {
      this.school = this.normCode(this.loginForm.school);
      this.schoolSub = (res && res.school) || null;
      if (this.school) this.storageSet(SCHOOL_CODE_KEY, this.school); else this.storageRemove(SCHOOL_CODE_KEY);
    },

    /* ================= اشتراك المدرسة ================= */
    get readOnly() { return !!(this.school && this.schoolSub && this.schoolSub.status === 'expired'); },
    get subDaysLeft() {
      const s = this.schoolSub;
      return s && s.expiresAt ? Math.ceil((s.expiresAt - (this.clock || Date.now())) / SAAS_DAY_) : null;
    },
    get subBanner() {
      const s = this.schoolSub;
      if (!this.school || !s) return null;
      if (s.status === 'expired') return { tone: 'rose', icon: 'fa-lock', text: 'انتهى اشتراك المدرسة في ' + this.fmtDay(s.expiresAt) + ' — البرنامج الآن للعرض فقط (العرض والطباعة والتصدير). للتجديد تواصل مع إدارة المنصة.' };
      const d = this.subDaysLeft;
      if (d !== null && d <= 7) return { tone: 'amber', icon: 'fa-hourglass-half', text: (d <= 1 ? 'اشتراك المدرسة ينتهي اليوم' : 'اشتراك المدرسة ينتهي خلال ' + d + ' أيام') + ' (' + this.fmtDay(s.expiresAt) + '). للتجديد تواصل مع إدارة المنصة.' };
      return null;
    },
    /** رد الخادم يخص الاشتراك (انتهى أو أُوقف): نحدّث الحالة المعروضة */
    applySub(res) {
      if (res && res.school && this.school) this.schoolSub = Object.assign({}, this.schoolSub || {}, res.school);
    },

    /* ================= أدوات ================= */
    fmtDay(ms) {
      if (!ms) return '—';
      const d = new Date(ms);
      return d.getDate() + ' ' + SAAS_MONTHS_[d.getMonth()] + ' ' + d.getFullYear();
    },
    agoText(ms) {
      if (!ms) return 'لا يوجد بعد';
      const m = Math.max(0, Math.round(((this.clock || Date.now()) - ms) / 60000));
      if (m < 2) return 'الآن';
      if (m < 60) return 'منذ ' + m + ' دقيقة';
      const h = Math.round(m / 60);
      if (h < 24) return 'منذ ' + h + ' ساعة';
      const d = Math.round(h / 24);
      return d === 1 ? 'أمس' : 'منذ ' + d + ' يوم';
    },
    addMonths(n, from) { const d = from ? new Date(from) : new Date(); d.setMonth(d.getMonth() + n); return this.dateKey(d); },
    genPassword() {
      const a = 'abcdefghjkmnpqrstuvwxyz23456789';
      const r = (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint32Array(8)) : Array.from({ length: 8 }, () => Math.floor(Math.random() * 1e9));
      return Array.from(r, x => a[x % a.length]).join('');
    },
    copyText(text, msg) {
      const done = () => this.notify(msg || 'تم النسخ');
      const fallback = () => {
        const t = document.createElement('textarea');
        t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); done(); } catch (e) { this.notify('تعذر النسخ', 'error'); }
        t.remove();
      };
      if (navigator.clipboard && window.isSecureContext !== false) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    },
    /** رابط الدخول للمدرسة (الموقع نفسه ومعه الكود) */
    schoolLink(code) {
      const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname.replace(/[^/]*$/, '') : (window.SCHOOL_PUBLIC_URL || '');
      return base ? base + '?s=' + encodeURIComponent(code) : '';
    },
    credsText(c) {
      return [
        'بيانات دخول برنامج إدارة المدرسة — ' + c.name,
        c.link ? 'الرابط: ' + c.link : '',
        'كود المدرسة: ' + c.code,
        'اسم المستخدم: ' + c.username,
        'كلمة المرور: ' + c.password,
        'بعد أول دخول غيّر كلمة المرور من: الإدارة ← الإعدادات ← كلمة المرور.'
      ].filter(Boolean).join('\n');
    },

    /* ================= لوحة المنصة (مالك المنصة فقط) ================= */
    get platTile() { return this.isAdmin && !this.school && (this.plat.owner || this.plat.claimable || this.plat.rulesOutdated); },
    /** إعدادات الاتصال بقاعدة البيانات: لمالك المنصة فقط (أو لو ضُبطت قاعدة بيانات أخرى يدوياً) — لا تظهر للمدارس */
    get showConnSettings() { return !this.school && (this.plat.owner || !this.hasDefaultFb || !this.usingDefaultFb); },
    togglePlatSec() {
      this.setSec = this.setSec === 'platform' ? '' : 'platform';
      if (this.setSec !== 'platform') return;
      if (this.plat.owner) this.loadSchools(); else this.loadPlatformInfo();
    },
    async loadPlatformInfo() {
      if (!this.isAdmin || this.school || !this.isLoggedIn) return;
      const r = await this.callApi('platformInfo', {});
      if (!r || !r.success) return;
      Object.assign(this.plat, { loaded: true, owner: !!r.owner, claimable: !!r.claimable, rulesOutdated: !!r.rulesOutdated });
      if (r.owner && this.currentTab === 'admin' && this.setSec === 'platform') this.loadSchools();
    },
    /** المدارس المشتركة داخل الإعدادات */
    openPlatform() {
      if (this.currentTab !== 'admin') this.goTab('admin');
      this.admView = 'settings';
      this.setSec = 'platform';
      if (this.plat.owner) this.loadSchools(); else this.loadPlatformInfo();
      this.$nextTick(() => { const el = document.querySelector('[data-sec="platform"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    },
    /** عمليات اللوحة تحتاج اتصالاً (لا تدخل طابور العمل بدون نت) */
    async platCall(action, data) {
      if (!this.online) { this.notify('لوحة المنصة تحتاج اتصالاً بالإنترنت', 'error'); return false; }
      this.plat.busy = true;
      const r = await this.callApi(action, data);
      this.plat.busy = false;
      if (r && r.success) { if (r.schools) this.plat.schools = r.schools; return r; }
      if (r && !r.authError) this.notify(r.network ? 'هذه العملية تحتاج اتصالاً بالإنترنت' : (r.error || 'حدث خطأ'), 'error');
      return false;
    },
    loadSchools() { return this.platCall('listSchools', {}); },
    claimPlatform() {
      this.confirmAction('تفعيل لوحة المنصة باسم «' + this.user.username + '»؟ ستصبح مالك المنصة: تضيف المدارس وتتحكم في اشتراكاتها. التفعيل مرة واحدة فقط.', async () => {
        const r = await this.platCall('claimOwner', {});
        if (!r) return;
        Object.assign(this.plat, { owner: true, claimable: false });
        this.notify('تم تفعيل لوحة المنصة');
        this.loadSchools();
      });
    },
    schoolState(s) {
      if (s.status === 'suspended') return 'suspended';
      const d = Math.ceil(((s.expiresAt || 0) - (this.clock || Date.now())) / SAAS_DAY_);
      return !s.expiresAt || d <= 0 ? 'expired' : d <= 7 ? 'soon' : 'active';
    },
    daysText(s) {
      if (s.status === 'suspended') return '';
      const d = Math.ceil(((s.expiresAt || 0) - (this.clock || Date.now())) / SAAS_DAY_);
      return d <= 0 ? '(انتهى)' : d === 1 ? '(باقي يوم)' : '(باقي ' + d + ' يوم)';
    },
    get platStats() {
      const out = { all: this.plat.schools.length, active: 0, soon: 0, expired: 0, suspended: 0 };
      this.plat.schools.forEach(s => { out[this.schoolState(s)]++; });
      return out;
    },
    get platList() {
      const q = this.normCode(this.plat.q);
      return this.plat.schools.filter(s => (!this.plat.filter || this.schoolState(s) === this.plat.filter)
        && (!q || s.code.includes(q) || String(s.name).toLowerCase().includes(q) || String(s.phone).includes(q)));
    },
    /* ---- مدرسة جديدة ---- */
    openNewSchool() {
      this.platNew = { show: true, name: '', code: '', adminUser: 'admin', adminPassword: this.genPassword(), expiresAt: this.addMonths(1), phone: '', notes: '', created: null };
    },
    get newCodeOk() { const c = this.normCode(this.platNew.code); return !c || SAAS_CODE_RE_.test(c); },
    async createSchool() {
      const f = this.platNew;
      if (!f.name.trim()) return this.notify('اكتب اسم المدرسة', 'error');
      if (!f.code.trim() || !this.newCodeOk) return this.notify('كود المدرسة: حروف إنجليزية صغيرة وأرقام وشرطة (-) فقط، من 3 إلى 30 حرفاً', 'error');
      const r = await this.platCall('createSchool', { name: f.name, code: f.code, adminUser: f.adminUser, adminPassword: f.adminPassword, expiresAt: f.expiresAt, phone: f.phone, notes: f.notes });
      if (!r) return;
      const c = r.created;
      f.created = { name: c.name, code: c.code, username: c.admin, password: f.adminPassword.trim(), link: this.schoolLink(c.code), phone: f.phone, expiresAt: c.expiresAt };
      this.notify('تم إنشاء المدرسة');
    },
    /* ---- تعديل المدرسة وتمديد الاشتراك ---- */
    openSchoolEdit(s) {
      this.platEdit = { show: true, s, name: s.name, phone: s.phone, notes: s.notes, expiresAt: this.dateKey(new Date(s.expiresAt || Date.now())) };
    },
    /** تمديد من تاريخ الانتهاء الحالي (أو من اليوم لو انتهى) */
    extendBy(months) {
      const s = this.platEdit.s;
      this.platEdit.expiresAt = this.addMonths(months, Math.max(s.expiresAt || 0, Date.now()));
    },
    async saveSchoolEdit() {
      const e = this.platEdit;
      const r = await this.platCall('updateSchool', { code: e.s.code, name: e.name, phone: e.phone, notes: e.notes, expiresAt: e.expiresAt });
      if (!r) return;
      e.show = false;
      this.notify('تم حفظ بيانات المدرسة والاشتراك');
    },
    toggleSchool(s) {
      const stop = s.status !== 'suspended';
      const msg = stop
        ? 'إيقاف «' + s.name + '»؟ لن يستطيع أي حساب فيها الدخول أو رؤية البيانات حتى تعيد تفعيلها. البيانات نفسها لا تُحذف.'
        : 'إعادة تفعيل «' + s.name + '»؟' + (this.schoolState(Object.assign({}, s, { status: 'active' })) === 'expired' ? ' (اشتراكها منتهٍ: مدّه أيضاً لتعود للعمل الكامل)' : '');
      this.confirmAction(msg, async () => {
        const r = await this.platCall('updateSchool', { code: s.code, status: stop ? 'suspended' : 'active' });
        if (r) this.notify(stop ? 'تم إيقاف المدرسة' : 'تم تفعيل المدرسة');
      });
    },
    /* ---- كلمة مرور جديدة لحساب في مدرسة ---- */
    async openSchoolPw(s) {
      this.platPw = { show: true, s, users: [], username: s.admin || '', password: this.genPassword(), done: null };
      const r = await this.platCall('schoolUsers', { code: s.code });
      if (!r) return;
      this.platPw.users = r.users;
      if (!r.users.some(u => u.username === this.platPw.username) && r.users[0]) this.platPw.username = r.users[0].username;
    },
    async saveSchoolPw() {
      const p = this.platPw;
      if (String(p.password).trim().length < 6) return this.notify('كلمة المرور قصيرة (6 أحرف على الأقل)', 'error');
      const r = await this.platCall('resetSchoolUser', { code: p.s.code, username: p.username, password: p.password });
      if (!r) return;
      p.done = { name: p.s.name, code: p.s.code, username: p.username, password: String(p.password).trim(), link: this.schoolLink(p.s.code), phone: p.s.phone };
      this.notify('تم تغيير كلمة المرور');
    }
  };
}
