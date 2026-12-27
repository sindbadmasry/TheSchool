/**
 * النماذج والمراسلات: مكتبة نماذج إدارية جاهزة (شئون الطلاب، أولياء الأمور، شئون العاملين، المكاتبات والمحاضر، الشهادات)
 * ونماذج المدرسة (تعديل أي نموذج أو إنشاء نموذج جديد)، ومحرر على صفحة بمقاسها الحقيقي، وطباعة و PDF و Word،
 * وسجل الصادر والوارد بأرقام مسلسلة لكل عام دراسي.
 *
 * نص النموذج HTML فيه حقول {{...}}:
 *   {{school.name}} {{student.name}} {{teacher.job}} {{date.today}} {{doc.no}} ...  ← تُملأ تلقائياً من البيانات
 *   {{in.مفتاح}}                ← خانة يكتبها المستخدم (تعريفها في fields)، و{{in.date|day}} اسم يوم التاريخ
 *   {{g:المقيد|المقيدة}}         ← كلمة حسب نوع الطالب/المعلم
 *   {{list.teachers}}           ← كشف المعلمين للتوقيع
 * الحقل الفارغ يُطبع نقاطاً (................) ليُكتب باليد، فكل نموذج يصلح للطباعة فارغاً أيضاً.
 * البيانات: جدول Forms (نماذج المدرسة) وجدول Letters (الصادر والوارد) — انظر engine.js.
 */
const FORM_CATS = [
  { k: 'students', t: 'شئون الطلاب', icon: 'fa-user-graduate', tone: 'bg-indigo-50 text-indigo-700' },
  { k: 'parents', t: 'أولياء الأمور', icon: 'fa-people-roof', tone: 'bg-amber-50 text-amber-700' },
  { k: 'staff', t: 'شئون العاملين', icon: 'fa-id-badge', tone: 'bg-emerald-50 text-emerald-700' },
  { k: 'admin', t: 'المكاتبات والمحاضر', icon: 'fa-envelope-open-text', tone: 'bg-sky-50 text-sky-700' },
  { k: 'certs', t: 'الشهادات والتقدير', icon: 'fa-award', tone: 'bg-rose-50 text-rose-700' },
  { k: 'custom', t: 'نماذج المدرسة', icon: 'fa-star', tone: 'bg-violet-50 text-violet-700' }
];
const FORM_TARGETS = { none: 'عام', student: 'لطالب', teacher: 'لمعلم' };
/** الخطوط: [الاسم، خط الصفحة، خط Word] */
const FORM_FONTS = {
  amiri: ['أميري (رسمي)', "'Amiri','Traditional Arabic','Times New Roman',serif", 'Simplified Arabic'],
  cairo: ['القاهرة', "'Cairo','Segoe UI',Tahoma,sans-serif", 'Arial'],
  readex: ['ريدكس (حديث)', "'Readex Pro','Segoe UI',Tahoma,sans-serif", 'Arial']
};
const FORM_FONTS_URL = 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;700;900&display=swap';
/** مقاسات الصفحة بالمليمتر [عرض، ارتفاع] (رأسي) */
const FORM_SIZES = { A4: [210, 297], A5: [148, 210] };
const FORM_OPT_DEFAULTS = { orient: 'portrait', size: 'A4', font: 'amiri', target: 'none', frame: 'none', hs: 'auto', head: 1, num: 0, foot: 1, fs: 14 };
const FORM_HEAD_STYLES = [['official', 'رسمي: الجهة يميناً والرقم والتاريخ يساراً'], ['modern', 'حديث: اسم المدرسة في المنتصف'], ['plain', 'ورق مطبوع الترويسة: مساحة فارغة فقط']];
const FORM_HEAD_COLORS = [['#0f172a', 'أسود'], ['#1e3a8a', 'أزرق'], ['#312e81', 'نيلي'], ['#065f46', 'أخضر'], ['#7f1d1d', 'عنابي'], ['#713f12', 'بني']];
const FORM_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const FORM_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const FORM_RECENT_KEY = 'forms_recent';

/** الحقول التلقائية: [المفتاح، الاسم] في مجموعات (قائمة «إدراج حقل» وعرض أسماء الحقول) */
const FORM_TOKENS = [
  ['المدرسة', [['school.name', 'اسم المدرسة'], ['school.gov', 'المديرية'], ['school.admin', 'الإدارة التعليمية'], ['school.principal', 'اسم مدير المدرسة'],
    ['school.vice', 'اسم وكيل المدرسة'], ['school.phone', 'هاتف المدرسة'], ['school.address', 'عنوان المدرسة'], ['school.year', 'العام الدراسي'], ['school.term', 'الترم الحالي'], ['school.stage', 'المرحلة']]],
  ['المستند', [['date.today', 'تاريخ المستند'], ['date.day', 'اليوم'], ['date.long', 'التاريخ بالحروف'], ['date.hijri', 'التاريخ الهجري'], ['doc.no', 'رقم الصادر']]],
  ['الطالب', [['student.name', 'اسم الطالب'], ['student.code', 'كود الطالب'], ['student.nid', 'الرقم القومي'], ['student.birth', 'تاريخ الميلاد'], ['student.age', 'السن في أول أكتوبر'],
    ['student.gender', 'النوع'], ['student.grade', 'الصف'], ['student.class', 'الفصل'], ['student.guardian', 'اسم ولي الأمر'], ['student.phone', 'هاتف ولي الأمر'],
    ['student.address', 'العنوان'], ['student.status', 'حالة القيد'], ['student.absent', 'أيام الغياب']]],
  ['المعلم', [['teacher.name', 'اسم المعلم'], ['teacher.job', 'الوظيفة'], ['teacher.subject', 'التخصص'], ['teacher.phone', 'هاتف المعلم'], ['teacher.quota', 'النصاب']]],
  ['قوائم', [['list.teachers', 'كشف المعلمين للتوقيع']]]
];
const FORM_TOKEN_LABEL = {};
FORM_TOKENS.forEach(g => g[1].forEach(([k, l]) => { FORM_TOKEN_LABEL[k] = l; }));
const FORM_DATE_KEYS = { 'date.today': 1, 'doc.date': 1, 'student.birth': 1 };
const FORM_FIELD_TYPES = [['text', 'نص قصير'], ['textarea', 'نص طويل (فقرات)'], ['date', 'تاريخ'], ['time', 'وقت'], ['number', 'رقم'], ['select', 'اختيار من قائمة']];

/* ============ مكتبة النماذج الجاهزة ============ */
const fSign_ = (t, n) => `<div><b>${t}</b><span>${n || '....................'}</span></div>`;
const FS_ = {
  p: fSign_('مدير المدرسة', '{{school.principal}}'), v: fSign_('وكيل المدرسة', '{{school.vice}}'), aff: fSign_('شئون الطلاب'), hr: fSign_('شئون العاملين'),
  soc: fSign_('الأخصائي الاجتماعي'), stamp: '<div class="f-stamp">خاتم المدرسة</div>'
};
const fSigns_ = (...x) => `<div class="f-signs">${x.join('')}</div>`;
const FF_ = {
  text: (k, l, d, x) => Object.assign({ k, l, t: 'text', d }, x),
  area: (k, l, d) => ({ k, l, t: 'textarea', d }),
  date: (k, l, d) => ({ k, l, t: 'date', d: d === undefined ? '@today' : d }),
  time: (k, l, d) => ({ k, l, t: 'time', d }),
  num: (k, l, d) => ({ k, l, t: 'number', d }),
  sel: (k, l, o, d) => ({ k, l, t: 'select', o, d: d === undefined ? o[0] : d })
};
const fRows_ = (n, cols) => Array.from({ length: n }, (_, i) => `<tr><td>${i + 1}</td>${'<td></td>'.repeat(cols - 1)}</tr>`).join('');
const DOTS_LINE_ = '<p>..........................................................................................................</p>';
const CUT_ = t => `<div class="f-cut">✂ — ${t}</div>`;
const SEE_ = (who) => `<p>علمت بما جاء به — ${who ? who + ' — ' : ''}التوقيع/ .................... — التاريخ/ ....................</p>`;
const MEET_WHO_ = ['مدير المدرسة', 'وكيل المدرسة', 'الأخصائي الاجتماعي', 'رائد الفصل', 'الأخصائي النفسي'];
const daysBetween_ = (a, b) => {
  const x = Date.parse(a + 'T12:00:00Z'), y = Date.parse(b + 'T12:00:00Z');
  return isNaN(x) || isNaN(y) || y < x ? '' : String(Math.round((y - x) / 864e5) + 1);
};

const FORM_LIB = [
  /* ---------- شئون الطلاب ---------- */
  { k: 'enroll', cat: 'students', t: 'إفادة قيد', d: 'تفيد بأن الطالب مقيد بالمدرسة — للتأمينات أو النادي أو أي جهة', icon: 'fa-file-signature', target: 'student', o: { num: 1 },
    f: [FF_.text('to', 'تُقدَّم إلى', 'من يهمه الأمر')],
    b: `<h2 class="f-title">إفادة قيد</h2>
<p>تفيد إدارة {{school.name}} بأن {{g:الطالب|الطالبة}}/ {{student.name}}، {{g:المولود|المولودة}} بتاريخ {{student.birth}}، والرقم القومي ({{student.nid}})، {{g:مقيد|مقيدة}} بالمدرسة بالصف {{student.grade}} — فصل {{student.class}} للعام الدراسي {{school.year}}، وحالة القيد: {{student.status}}.</p>
<p>وقد أُعطيت {{g:له|لها}} هذه الإفادة بناءً على طلب{{g:ه|ها}} لتقديمها إلى {{in.to}}، دون أدنى مسئولية على المدرسة تجاه الغير.</p>
${fSigns_(FS_.aff, FS_.stamp, FS_.p)}` },
  { k: 'conduct', cat: 'students', t: 'شهادة حسن سير وسلوك', d: 'للطالب المنتظم أو المنقول — بدون جزاءات تأديبية', icon: 'fa-medal', target: 'student', o: { num: 1 },
    f: [FF_.text('to', 'تُقدَّم إلى', 'من يهمه الأمر')],
    b: `<h2 class="f-title">شهادة حسن سير وسلوك</h2>
<p>تشهد إدارة {{school.name}} بأن {{g:الطالب|الطالبة}}/ {{student.name}}، {{g:المقيد|المقيدة}} بالصف {{student.grade}} — فصل {{student.class}} للعام الدراسي {{school.year}}، {{g:حسن|حسنة}} السير والسلوك، ولم يصدر ضد{{g:ه|ها}} أي جزاء تأديبي طوال مدة قيد{{g:ه|ها}} بالمدرسة حتى تاريخه.</p>
<p>وقد أُعطيت {{g:له|لها}} هذه الشهادة بناءً على طلب{{g:ه|ها}} لتقديمها إلى {{in.to}}.</p>
${fSigns_(FS_.soc, FS_.stamp, FS_.p)}` },
  { k: 'studentData', cat: 'students', t: 'استمارة بيانات طالب', d: 'كل بيانات الطالب من البرنامج + خانات تُستكمل يدوياً وإقرار ولي الأمر', icon: 'fa-address-card', target: 'student', o: { fs: 13 },
    f: [],
    b: `<h2 class="f-title">استمارة بيانات طالب</h2>
<table class="f-grid"><tbody>
<tr><th>اسم الطالب</th><td colspan="3">{{student.name}}</td></tr>
<tr><th>كود الطالب</th><td>{{student.code}}</td><th>الرقم القومي</th><td>{{student.nid}}</td></tr>
<tr><th>تاريخ الميلاد</th><td>{{student.birth}}</td><th>السن في أول أكتوبر</th><td>{{student.age}}</td></tr>
<tr><th>النوع</th><td>{{student.gender}}</td><th>حالة القيد</th><td>{{student.status}}</td></tr>
<tr><th>الصف</th><td>{{student.grade}}</td><th>الفصل</th><td>{{student.class}}</td></tr>
<tr><th>اسم ولي الأمر</th><td>{{student.guardian}}</td><th>هاتف ولي الأمر</th><td>{{student.phone}}</td></tr>
<tr><th>العنوان</th><td colspan="3">{{student.address}}</td></tr>
</tbody></table>
<h3 class="f-sub">بيانات تُستكمل يدوياً</h3>
<table class="f-grid"><tbody>
<tr><th>وظيفة ولي الأمر</th><td></td><th>صلة القرابة</th><td></td></tr>
<tr><th>هاتف للطوارئ</th><td></td><th>فصيلة الدم</th><td></td></tr>
<tr><th>أمراض مزمنة أو حساسية</th><td colspan="3"></td></tr>
<tr><th>ملاحظات</th><td colspan="3"></td></tr>
</tbody></table>
<p>أقر أنا ولي الأمر بصحة البيانات الموضحة أعلاه، وأتعهد بإخطار المدرسة بأي تغيير يطرأ عليها.</p>
${fSigns_(fSign_('توقيع ولي الأمر'), FS_.aff)}` },
  { k: 'transferReq', cat: 'students', t: 'طلب تحويل طالب', d: 'طلب ولي الأمر بتحويل الطالب لمدرسة أخرى مع رأي إدارة المدرسة', icon: 'fa-right-left', target: 'student', o: {},
    f: [FF_.text('school', 'المدرسة المحوَّل إليها'), FF_.text('admin', 'الإدارة التعليمية التابعة لها'), FF_.text('reason', 'سبب التحويل', 'تغيير محل الإقامة')],
    b: `<h2 class="f-title">طلب تحويل طالب</h2>
<p class="f-to">السيد الأستاذ/ مدير {{school.name}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>أتقدم أنا/ {{student.guardian}} ولي أمر {{g:الطالب|الطالبة}}/ {{student.name}}، {{g:المقيد|المقيدة}} بالصف {{student.grade}} — فصل {{student.class}} للعام الدراسي {{school.year}}، بطلب تحويل {{g:نجلي|كريمتي}} إلى مدرسة {{in.school}} — {{in.admin}}، وذلك بسبب {{in.reason}}.</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
<table class="f-grid"><tbody>
<tr><th>مقدم الطلب</th><td>{{student.guardian}}</td><th>الهاتف</th><td>{{student.phone}}</td></tr>
<tr><th>الرقم القومي</th><td></td><th>التوقيع</th><td></td></tr>
</tbody></table>
<div class="f-box"><p><b>رأي إدارة المدرسة:</b> ..........................................................................</p>${fSigns_(FS_.aff, FS_.p)}</div>` },
  { k: 'exitPermit', cat: 'students', t: 'إذن خروج طالب', d: 'خروج أثناء اليوم الدراسي مع بيانات المستلم — نصف صفحة A5', icon: 'fa-door-open', target: 'student', o: { size: 'A5', fs: 12 },
    f: [FF_.time('time', 'ساعة الخروج'), FF_.text('reason', 'السبب', 'ظروف عائلية'), FF_.text('with', 'اسم المستلم', '', { dk: 'student.guardian' }), FF_.text('rel', 'صلة القرابة', 'ولي الأمر')],
    b: `<h2 class="f-title">إذن خروج طالب</h2>
<p>يُسمح {{g:للطالب|للطالبة}}/ {{student.name}} بالصف {{student.grade}} — فصل {{student.class}} بالخروج من المدرسة يوم {{date.day}} الموافق {{date.today}} في تمام الساعة {{in.time}}، وذلك بسبب {{in.reason}}، على أن {{g:يتسلمه|يتسلمها}}: {{in.with}}.</p>
<table class="f-grid"><tbody>
<tr><th>اسم المستلم</th><td>{{in.with}}</td><th>صلة القرابة</th><td>{{in.rel}}</td></tr>
<tr><th>رقم البطاقة</th><td></td><th>التوقيع</th><td></td></tr>
</tbody></table>
${fSigns_(fSign_('المختص'), FS_.v)}` },
  { k: 'pledge', cat: 'students', t: 'تعهد ولي أمر', d: 'تعهد بالالتزام بلوائح المدرسة وعدم تكرار مخالفة', icon: 'fa-handshake', target: 'student', o: {},
    f: [FF_.text('issue', 'المخالفة / السلوك', 'التأخر الصباحي والغياب بدون عذر')],
    b: `<h2 class="f-title">تعهد ولي أمر</h2>
<p>أتعهد أنا/ {{student.guardian}} ولي أمر {{g:الطالب|الطالبة}}/ {{student.name}}، {{g:المقيد|المقيدة}} بالصف {{student.grade}} — فصل {{student.class}}، بأن {{g:يلتزم نجلي|تلتزم كريمتي}} بلوائح المدرسة ونظامها، وبعدم تكرار {{in.issue}}.</p>
<p>وفي حالة التكرار يحق لإدارة المدرسة اتخاذ ما تراه مناسباً من إجراءات وفقاً لتعليمات الانضباط المدرسي، وهذا إقرار مني بذلك.</p>
<table class="f-grid"><tbody>
<tr><th>اسم ولي الأمر</th><td>{{student.guardian}}</td><th>الهاتف</th><td>{{student.phone}}</td></tr>
<tr><th>الرقم القومي</th><td></td><th>توقيع ولي الأمر</th><td></td></tr>
<tr><th>توقيع {{g:الطالب|الطالبة}}</th><td colspan="3"></td></tr>
</tbody></table>
${fSigns_(FS_.soc, FS_.v, FS_.p)}` },
  { k: 'incident', cat: 'students', t: 'محضر إثبات حالة', d: 'إثبات مخالفة أو واقعة: الوقت والمكان والأقوال والإجراء المتخذ', icon: 'fa-file-pen', target: 'student', o: { fs: 13 },
    f: [FF_.time('time', 'الساعة'), FF_.text('place', 'المكان', 'فناء المدرسة'), FF_.area('facts', 'الواقعة'), FF_.area('action', 'الإجراء المتخذ')],
    b: `<h2 class="f-title">محضر إثبات حالة</h2>
<p>إنه في يوم {{date.day}} الموافق {{date.today}} في تمام الساعة {{in.time}}، وبمقر المدرسة ({{in.place}})، حُرر هذا المحضر لإثبات ما يلي:</p>
<p class="f-sub">بيانات {{g:الطالب|الطالبة}}:</p>
<p>{{student.name}} — الصف {{student.grade}} فصل {{student.class}}.</p>
<p class="f-sub">الواقعة:</p>
<div>{{in.facts|para}}</div>
<p class="f-sub">أقوال {{g:الطالب|الطالبة}}:</p>
${DOTS_LINE_}${DOTS_LINE_}
<p class="f-sub">الإجراء المتخذ:</p>
<div>{{in.action|para}}</div>
<p>وأُغلق المحضر في حينه بعد تلاوته والتوقيع عليه.</p>
${fSigns_(fSign_('محرر المحضر'), FS_.soc, FS_.v, FS_.p)}` },

  /* ---------- أولياء الأمور ---------- */
  { k: 'summon', cat: 'parents', t: 'استدعاء ولي أمر', d: 'موعد حضور ولي الأمر وسببه مع جزء يُعاد بعد التوقيع', icon: 'fa-bell', target: 'student', o: {},
    f: [FF_.date('date', 'تاريخ الحضور'), FF_.time('time', 'الساعة', '09:00'), FF_.sel('meet', 'لمقابلة', MEET_WHO_), FF_.area('reason', 'بخصوص')],
    b: `<h2 class="f-title">استدعاء ولي أمر</h2>
<p class="f-to">السيد/ ولي أمر {{g:الطالب|الطالبة}}: {{student.name}} — الصف {{student.grade}} فصل {{student.class}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>نرجو من سيادتكم التكرم بالحضور إلى المدرسة يوم {{in.date|day}} الموافق {{in.date}} الساعة {{in.time}}، لمقابلة {{in.meet}}، وذلك بخصوص {{in.reason}}.</p>
<p>وذلك حرصاً على مصلحة {{g:نجلكم|كريمتكم}} وتعاوناً بين البيت والمدرسة، ونأمل الالتزام بالموعد المحدد.</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.soc, FS_.p)}
${CUT_('يُعاد إلى المدرسة بعد توقيع ولي الأمر')}
<p>علمت بموعد الحضور الخاص {{g:بالطالب|بالطالبة}}/ {{student.name}}.</p>
<p>ولي الأمر/ {{student.guardian}} — التوقيع/ .................... — التاريخ/ ....................</p>` },
  { k: 'absence', cat: 'parents', t: 'إخطار بالغياب', d: 'يكتب عدد أيام غياب الطالب تلقائياً من سجل الحضور', icon: 'fa-user-clock', target: 'student', o: {},
    f: [FF_.sel('meet', 'لمناقشة الأسباب مع', MEET_WHO_.slice(1).concat(MEET_WHO_[0]))],
    b: `<h2 class="f-title">إخطار بالغياب</h2>
<p class="f-to">السيد/ ولي أمر {{g:الطالب|الطالبة}}: {{student.name}} — الصف {{student.grade}} فصل {{student.class}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>نحيط سيادتكم علماً بأن {{g:نجلكم|كريمتكم}} قد {{g:تغيب|تغيبت}} عن المدرسة بدون عذر، وقد بلغ عدد أيام الغياب ({{student.absent}}) منذ بداية العام الدراسي {{school.year}} وحتى تاريخه.</p>
<p>ونظراً لما يترتب على الغياب من آثار على المستوى الدراسي، نرجو التكرم بمتابعة انتظام {{g:نجلكم|كريمتكم}} في الحضور، والحضور إلى المدرسة لمناقشة الأسباب مع {{in.meet}}.</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.soc, FS_.p)}
${CUT_('يُعاد إلى المدرسة بعد توقيع ولي الأمر')}
<p>علمت بغياب {{g:نجلي|كريمتي}}/ {{student.name}} — التوقيع/ .................... — التاريخ/ ....................</p>` },
  { k: 'parentsMeeting', cat: 'parents', t: 'دعوة اجتماع أولياء الأمور', d: 'الموعد والمكان وجدول الأعمال — تُطبع وتوزع على الطلاب', icon: 'fa-users-rectangle', target: 'none', o: {},
    f: [FF_.text('who', 'طلاب', 'المدرسة'), FF_.date('date', 'تاريخ الاجتماع'), FF_.time('time', 'الساعة', '10:00'), FF_.text('place', 'المكان', 'المدرسة'),
      FF_.area('agenda', 'جدول الأعمال (بند في كل سطر)', 'مناقشة المستوى الدراسي للطلاب\nمتابعة الحضور والانضباط\nالأنشطة المدرسية\nما يستجد من أعمال')],
    b: `<h2 class="f-title">دعوة لاجتماع أولياء الأمور</h2>
<p class="f-to">السادة أولياء أمور طلاب {{in.who}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>يسر إدارة {{school.name}} دعوتكم لحضور اجتماع أولياء الأمور، وذلك يوم {{in.date|day}} الموافق {{in.date}} في تمام الساعة {{in.time}} بمقر {{in.place}}.</p>
<p class="f-sub">جدول الأعمال:</p>
<div>{{in.agenda|list}}</div>
<p>وذلك حرصاً على التواصل المستمر بين البيت والمدرسة لما فيه مصلحة أبنائنا الطلاب.</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.p)}` },
  { k: 'parentLetter', cat: 'parents', t: 'خطاب لولي الأمر', d: 'خطاب حر لولي أمر طالب: الموضوع والنص', icon: 'fa-envelope', target: 'student', o: { num: 1 },
    f: [FF_.text('subject', 'الموضوع'), FF_.area('body', 'نص الخطاب')],
    b: `<p class="f-to">السيد/ ولي أمر {{g:الطالب|الطالبة}}: {{student.name}} — الصف {{student.grade}} فصل {{student.class}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p class="f-subj">الموضوع: {{in.subject}}</p>
<div>{{in.body|para}}</div>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.p)}` },

  /* ---------- شئون العاملين ---------- */
  { k: 'leave', cat: 'staff', t: 'طلب إجازة', d: 'عارضة / اعتيادية / مرضية — يحسب عدد الأيام من التاريخين', icon: 'fa-umbrella-beach', target: 'teacher', o: {},
    f: [FF_.sel('type', 'نوع الإجازة', ['عارضة', 'اعتيادية', 'مرضية', 'بدون أجر', 'لرعاية طفل', 'وضع']), FF_.date('from', 'من تاريخ'), FF_.date('to', 'حتى تاريخ'),
      FF_.num('days', 'عدد الأيام (يُحسب تلقائياً)'), FF_.text('reason', 'السبب', 'لظروف خاصة')],
    calc: v => ({ days: v.days || daysBetween_(v.from, v.to) }),
    b: `<h2 class="f-title">طلب إجازة</h2>
<p class="f-to">السيد الأستاذ/ مدير المدرسة</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>أرجو من سيادتكم التكرم بالموافقة على منحي إجازة {{in.type}} لمدة ({{in.days}}) يوم، اعتباراً من يوم {{in.from|day}} {{in.from}} حتى يوم {{in.to|day}} {{in.to}}، وذلك {{in.reason}}.</p>
<p class="f-close">ولسيادتكم جزيل الشكر،،،</p>
<table class="f-grid"><tbody>
<tr><th>{{g:مقدمه|مقدمته}}</th><td>{{teacher.name}}</td><th>الوظيفة</th><td>{{teacher.job}}</td></tr>
<tr><th>تاريخ الطلب</th><td>{{date.today}}</td><th>التوقيع</th><td></td></tr>
</tbody></table>
<div class="f-box"><p><b>رأي الرئيس المباشر:</b> ☐ موافق &nbsp;&nbsp; ☐ غير موافق، للأسباب: ........................................</p>
<p><b>شئون العاملين:</b> رصيد الإجازات .......... يوم — المستنفد منها .......... يوم.</p></div>
${fSigns_(FS_.hr, FS_.p)}` },
  { k: 'permission', cat: 'staff', t: 'طلب إذن (تأخير / انصراف)', d: 'إذن انصراف مبكر أو تأخير صباحي — نصف صفحة A5', icon: 'fa-person-walking-arrow-right', target: 'teacher', o: { size: 'A5', fs: 12 },
    f: [FF_.sel('kind', 'نوع الإذن', ['انصراف مبكر', 'تأخير صباحي', 'خروج أثناء العمل']), FF_.date('date', 'التاريخ'), FF_.time('from', 'من الساعة'), FF_.time('to', 'إلى الساعة'), FF_.text('reason', 'السبب', 'لظروف خاصة')],
    b: `<h2 class="f-title">طلب إذن {{in.kind}}</h2>
<p class="f-to">السيد الأستاذ/ مدير المدرسة</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>أرجو التكرم بالموافقة على منحي إذن {{in.kind}} يوم {{in.date|day}} الموافق {{in.date}}، من الساعة {{in.from}} إلى الساعة {{in.to}}، وذلك {{in.reason}}.</p>
<table class="f-grid"><tbody>
<tr><th>الاسم</th><td>{{teacher.name}}</td><th>الوظيفة</th><td>{{teacher.job}}</td></tr>
<tr><th>رصيد الأذونات</th><td></td><th>التوقيع</th><td></td></tr>
</tbody></table>
${fSigns_(FS_.hr, FS_.p)}` },
  { k: 'assign', cat: 'staff', t: 'قرار تكليف', d: 'تكليف معلم أو أكثر بعمل (لجنة، إشراف، نشاط...) مع إقرار بالاستلام', icon: 'fa-user-check', target: 'teacher', o: { num: 1 },
    f: [FF_.text('task', 'التكليف بأعمال'), FF_.date('from', 'اعتباراً من')],
    b: `<h2 class="f-title">قرار تكليف</h2>
<p>إن مدير {{school.name}}؛</p>
<p>بعد الاطلاع على مقتضيات مصلحة العمل؛</p>
<p class="f-subj">قــــرر</p>
<p><b>مادة (1):</b> يُكلَّف {{g:السيد الأستاذ|السيدة الأستاذة}}/ {{teacher.name}} — {{teacher.job}} بالمدرسة، بالقيام بأعمال {{in.task}}، وذلك اعتباراً من {{in.from}}.</p>
<p><b>مادة (2):</b> على {{g:المذكور|المذكورة}} تنفيذ هذا التكليف بكل دقة وأمانة.</p>
<p><b>مادة (3):</b> يُعمل بهذا القرار من تاريخه، ويُبلَّغ لمن يلزم لتنفيذه.</p>
${fSigns_(FS_.p)}
${CUT_('إقرار بالاستلام')}
<p>استلمت أصل هذا القرار وعلمت بما جاء به — التوقيع/ .................... — التاريخ/ ....................</p>` },
  { k: 'employCert', cat: 'staff', t: 'إفادة عمل', d: 'تفيد بأن المعلم يعمل بالمدرسة ولا يزال على رأس العمل', icon: 'fa-briefcase', target: 'teacher', o: { num: 1 },
    f: [FF_.text('to', 'تُقدَّم إلى', 'من يهمه الأمر')],
    b: `<h2 class="f-title">إفادة عمل</h2>
<p>تفيد إدارة {{school.name}} بأن {{g:السيد الأستاذ|السيدة الأستاذة}}/ {{teacher.name}} {{g:يعمل|تعمل}} بالمدرسة بوظيفة {{teacher.job}}، {{g:ولا يزال|ولا تزال}} على رأس العمل حتى تاريخه.</p>
<p>وقد أُعطيت {{g:له|لها}} هذه الإفادة بناءً على طلب{{g:ه|ها}} لتقديمها إلى {{in.to}}، دون أدنى مسئولية على المدرسة تجاه الغير.</p>
${fSigns_(FS_.hr, FS_.stamp, FS_.p)}` },
  { k: 'notice', cat: 'staff', t: 'لفت نظر', d: 'لفت نظر لمعلم مع جزء «علم الوصول» للتوقيع', icon: 'fa-triangle-exclamation', target: 'teacher', o: { num: 1 },
    f: [FF_.text('issue', 'لفت النظر إلى', 'التأخر عن موعد الحضور'), FF_.date('date', 'بتاريخ')],
    b: `<h2 class="f-title">لفت نظر</h2>
<p class="f-to">{{g:السيد الأستاذ|السيدة الأستاذة}}/ {{teacher.name}} — {{teacher.job}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>نلفت نظر سيادتكم إلى {{in.issue}}، وذلك بتاريخ {{in.date}}، بما يخالف التعليمات المنظمة لسير العمل بالمدرسة.</p>
<p>لذا نأمل من سيادتكم مراعاة الدقة والالتزام مستقبلاً، وعدم تكرار ذلك؛ حرصاً على حسن سير العمل وانتظامه.</p>
<p class="f-close">والله ولي التوفيق،،،</p>
${fSigns_(FS_.p)}
${CUT_('علم الوصول')}
${SEE_()}` },
  { k: 'thanksLetter', cat: 'staff', t: 'خطاب شكر', d: 'خطاب شكر وتقدير لمعلم على جهد متميز', icon: 'fa-thumbs-up', target: 'teacher', o: { num: 1 },
    f: [FF_.text('for', 'سبب الشكر', 'تقديراً للجهود المتميزة والعطاء المخلص في العمل')],
    b: `<h2 class="f-title">خطاب شكر</h2>
<p class="f-to">{{g:السيد الأستاذ|السيدة الأستاذة}}/ {{teacher.name}} — {{teacher.job}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>يسر إدارة {{school.name}} أن تتقدم إلى سيادتكم بخالص الشكر والتقدير؛ {{in.for}}.</p>
<p>متمنين لسيادتكم دوام التوفيق والنجاح، ومزيداً من العطاء في خدمة أبنائنا الطلاب.</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.p)}` },
  { k: 'handover', cat: 'staff', t: 'محضر تسليم وتسلم', d: 'تسليم عهدة أو أعمال بين شخصين بجدول للأصناف', icon: 'fa-boxes-stacked', target: 'none', o: { fs: 13 },
    f: [FF_.date('date', 'التاريخ'), FF_.text('what', 'موضوع التسليم', 'العهدة'), FF_.text('from', 'المُسلِّم'), FF_.text('to', 'المُتسلِّم')],
    b: `<h2 class="f-title">محضر تسليم وتسلم</h2>
<p>إنه في يوم {{in.date|day}} الموافق {{in.date}}، تم تسليم {{in.what}} من السيد/ {{in.from}} إلى السيد/ {{in.to}}، وذلك على النحو التالي:</p>
<table class="f-table"><thead><tr><th>م</th><th>البيان / الصنف</th><th>العدد</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>
${fRows_(10, 5)}
</tbody></table>
<p>وقد تم التسليم والتسلم على الحالة الموضحة بعاليه، وأُغلق المحضر على ذلك.</p>
${fSigns_(fSign_('المُسلِّم', '{{in.from}}'), fSign_('المُتسلِّم', '{{in.to}}'), FS_.p)}` },

  /* ---------- المكاتبات والمحاضر ---------- */
  { k: 'letter', cat: 'admin', t: 'خطاب رسمي (مكاتبة)', d: 'خطاب للإدارة التعليمية أو أي جهة: الموضوع والنص', icon: 'fa-envelope-open-text', target: 'none', o: { num: 1 },
    f: [FF_.text('to', 'إلى السيد', 'مدير عام {{school.admin}}'), FF_.text('subject', 'الموضوع'), FF_.area('body', 'نص الخطاب')],
    b: `<p class="f-to">السيد الأستاذ/ {{in.to}}</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p class="f-subj">الموضوع: {{in.subject}}</p>
<div>{{in.body|para}}</div>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.p)}` },
  { k: 'memo', cat: 'admin', t: 'تعميم داخلي', d: 'تعميم للمعلمين والعاملين مع كشف التوقيع بالعلم بأسمائهم', icon: 'fa-bullhorn', target: 'none', o: { num: 1 },
    f: [FF_.text('to', 'إلى', 'السادة المعلمين والعاملين بالمدرسة'), FF_.text('subject', 'الموضوع'), FF_.area('body', 'نص التعميم')],
    b: `<h2 class="f-title">تعميم داخلي</h2>
<p class="f-to">إلى: {{in.to}}</p>
<p class="f-subj">الموضوع: {{in.subject}}</p>
<div>{{in.body|para}}</div>
<p>يُرجى العلم والتوقيع بما يفيد ذلك، والالتزام بما جاء بهذا التعميم.</p>
${fSigns_(FS_.p)}
<h3 class="f-sub">كشف التوقيع بالعلم</h3>
<div>{{list.teachers}}</div>` },
  { k: 'minutes', cat: 'admin', t: 'محضر اجتماع', d: 'مجلس الإدارة أو الأمناء أو هيئة التدريس: الأعمال والقرارات وتوقيعات الحضور', icon: 'fa-people-group', target: 'none', o: { fs: 13 },
    f: [FF_.sel('council', 'الاجتماع', ['هيئة التدريس', 'مجلس إدارة المدرسة', 'مجلس الأمناء والآباء والمعلمين', 'المعلمين الأوائل', 'لجنة الانضباط المدرسي', 'فريق الجودة']),
      FF_.date('date', 'التاريخ'), FF_.time('time', 'الساعة', '12:00'), FF_.text('place', 'المكان', 'المدرسة'), FF_.text('chair', 'برئاسة', '{{school.principal}}'),
      FF_.area('agenda', 'جدول الأعمال (بند في كل سطر)'), FF_.area('decisions', 'القرارات والتوصيات (بند في كل سطر)'), FF_.time('end', 'انتهى الاجتماع الساعة')],
    b: `<h2 class="f-title">محضر اجتماع {{in.council}}</h2>
<p>إنه في يوم {{in.date|day}} الموافق {{in.date}}، في تمام الساعة {{in.time}}، انعقد اجتماع {{in.council}} بمقر {{in.place}}، برئاسة {{in.chair}}، وبحضور السادة الموقعين أدناه.</p>
<p class="f-sub">جدول الأعمال:</p>
<div>{{in.agenda|list}}</div>
<p class="f-sub">القرارات والتوصيات:</p>
<div>{{in.decisions|list}}</div>
<p>وانتهى الاجتماع في تمام الساعة {{in.end}}، وأُغلق المحضر على ذلك.</p>
${fSigns_(fSign_('أمين السر'), fSign_('رئيس الاجتماع', '{{in.chair}}'))}
<h3 class="f-sub">توقيعات الحاضرين</h3>
<div>{{list.teachers}}</div>` },
  { k: 'purchase', cat: 'admin', t: 'طلب شراء / صرف', d: 'بيان الأصناف والكميات والأسعار التقديرية مع الاعتماد', icon: 'fa-cart-shopping', target: 'none', o: { fs: 13 },
    f: [FF_.sel('kind', 'نوع الطلب', ['شراء', 'صرف', 'صيانة']), FF_.text('dept', 'لحاجة', 'المدرسة'), FF_.text('reason', 'الغرض')],
    b: `<h2 class="f-title">طلب {{in.kind}}</h2>
<p class="f-to">السيد الأستاذ/ مدير المدرسة</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p>أرجو التكرم بالموافقة على {{in.kind}} الأصناف الموضحة بالبيان التالي، وذلك لحاجة {{in.dept}} إليها، والغرض: {{in.reason}}.</p>
<table class="f-table"><thead><tr><th>م</th><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>السعر التقديري</th><th>الإجمالي</th></tr></thead><tbody>
${fRows_(8, 6)}
<tr><th colspan="5">الإجمالي</th><td></td></tr>
</tbody></table>
${fSigns_(fSign_('مقدم الطلب'), fSign_('المسئول المالي'), FS_.p)}` },
  { k: 'announce', cat: 'admin', t: 'إعلان', d: 'إعلان للوحة الإعلانات بخط كبير — صفحة أفقية', icon: 'fa-thumbtack', target: 'none', o: { orient: 'landscape', fs: 20, frame: 'double', font: 'cairo', hs: 'modern' },
    f: [FF_.text('title', 'العنوان'), FF_.area('body', 'نص الإعلان')],
    b: `<h1 class="f-big">إعلان</h1>
<p class="f-lead">{{in.title}}</p>
<div>{{in.body|para}}</div>
<p class="f-close">إدارة المدرسة</p>` },
  { k: 'teachersSheet', cat: 'admin', t: 'كشف توقيع المعلمين', d: 'كشف بأسماء كل المعلمين وتخصصاتهم وخانة التوقيع', icon: 'fa-list-check', target: 'none', o: { fs: 13 },
    f: [FF_.text('title', 'عنوان الكشف', 'كشف توقيع السادة المعلمين بالعلم'), FF_.text('note', 'موضوع التوقيع')],
    b: `<h2 class="f-title">{{in.title}}</h2>
<p>بخصوص: {{in.note}}</p>
<div>{{list.teachers}}</div>
${fSigns_(FS_.p)}` },
  { k: 'blank', cat: 'admin', t: 'ورقة مكاتبة فارغة', d: 'الترويسة والرقم والتاريخ فقط — اكتب ما تريد', icon: 'fa-file', target: 'none', o: { num: 1 },
    f: [],
    b: `<p class="f-to">السيد الأستاذ/ ........................................</p>
<p class="f-greet">تحية طيبة وبعد،،،</p>
<p class="f-subj">الموضوع: ........................................</p>
<p>&nbsp;</p><p>&nbsp;</p><p>&nbsp;</p><p>&nbsp;</p>
<p class="f-close">وتفضلوا بقبول فائق الاحترام،،،</p>
${fSigns_(FS_.p)}` },

  /* ---------- الشهادات والتقدير ---------- */
  { k: 'certStudent', cat: 'certs', t: 'شهادة تقدير لطالب', d: 'شهادة أفقية بإطار مزخرف — لطالب أو فصل كامل مرة واحدة', icon: 'fa-award', target: 'student', o: { orient: 'landscape', frame: 'cert', hs: 'modern', fs: 16 },
    f: [FF_.text('for', 'تقديراً لـ', 'تقديراً للتفوق الدراسي والتميّز')],
    b: `<h1 class="f-cert-title">شهادة تقدير</h1>
<p class="f-cert-lead">تتشرف إدارة {{school.name}} بمنح هذه الشهادة إلى</p>
<p class="f-cert-name">{{student.name}}</p>
<p class="f-cert-text">{{g:الطالب|الطالبة}} بالصف {{student.grade}} — فصل {{student.class}}، {{in.for}}، مع خالص الأمنيات بدوام التفوق والنجاح.</p>
<p class="f-cert-date">تحريراً في {{date.long}} — العام الدراسي {{school.year}}</p>
${fSigns_(fSign_('رائد الفصل'), FS_.p)}` },
  { k: 'certTeacher', cat: 'certs', t: 'شهادة شكر وتقدير لمعلم', d: 'شهادة أفقية بإطار مزخرف لمعلم أو أكثر', icon: 'fa-certificate', target: 'teacher', o: { orient: 'landscape', frame: 'cert', hs: 'modern', fs: 16 },
    f: [FF_.text('for', 'تقديراً لـ', 'تقديراً للجهود المتميزة والعطاء المخلص في خدمة العملية التعليمية')],
    b: `<h1 class="f-cert-title">شهادة شكر وتقدير</h1>
<p class="f-cert-lead">تتقدم إدارة {{school.name}} بخالص الشكر والتقدير إلى</p>
<p class="f-cert-name">{{g:الأستاذ|الأستاذة}}/ {{teacher.name}}</p>
<p class="f-cert-text">{{teacher.job}} بالمدرسة، {{in.for}}، مع خالص الأمنيات بدوام التوفيق والسداد.</p>
<p class="f-cert-date">تحريراً في {{date.long}} — العام الدراسي {{school.year}}</p>
${fSigns_(FS_.p)}` },
  { k: 'certGeneral', cat: 'certs', t: 'شهادة مشاركة / تكريم', d: 'شهادة باسم يُكتب يدوياً — للأنشطة والمسابقات والضيوف', icon: 'fa-ribbon', target: 'none', o: { orient: 'landscape', frame: 'cert', hs: 'modern', fs: 16 },
    f: [FF_.text('title', 'عنوان الشهادة', 'شهادة مشاركة'), FF_.text('name', 'الاسم'), FF_.text('for', 'تقديراً لـ', 'تقديراً للمشاركة المتميزة في الأنشطة المدرسية')],
    b: `<h1 class="f-cert-title">{{in.title}}</h1>
<p class="f-cert-lead">تمنح إدارة {{school.name}} هذه الشهادة إلى</p>
<p class="f-cert-name">{{in.name}}</p>
<p class="f-cert-text">{{in.for}}، مع خالص الأمنيات بدوام التوفيق والنجاح.</p>
<p class="f-cert-date">تحريراً في {{date.long}}</p>
${fSigns_(FS_.p)}` }
];
const FORM_LIB_BY = {};
FORM_LIB.forEach(t => { FORM_LIB_BY[t.k] = t; });

/* ============ أدوات التنسيق ============ */
const fEsc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fDateOk = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const fDateObj = v => new Date(String(v).slice(0, 10) + 'T12:00:00');
/** 2026-12-26 ← 26/12/2026 */
function fFmtDate(v) { const s = String(v || ''); return fDateOk(s.slice(0, 10)) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : s; }
function fWeekday(v) { return fDateOk(v) ? FORM_DAYS[fDateObj(v).getDay()] : ''; }
function fLongDate(v) { if (!fDateOk(v)) return ''; const d = fDateObj(v); return d.getDate() + ' ' + FORM_MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
function fHijri(v) {
  if (!fDateOk(v)) return '';
  try { return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(fDateObj(v)).replace(/\s*هـ$/, '') + ' هـ'; } catch (e) { return ''; }
}
/** 14:30 ← 2:30 م */
function fTime(v) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v || ''));
  if (!m) return String(v || '');
  const h = +m[1];
  return (h % 12 || 12) + ':' + m[2] + (h < 12 ? ' ص' : ' م');
}
const fYears = n => (n === 1 ? 'سنة' : n === 2 ? 'سنتان' : n <= 10 ? n + ' سنوات' : n + ' سنة');
const fMonths = n => (n === 1 ? 'شهر' : n === 2 ? 'شهران' : n <= 10 ? n + ' أشهر' : n + ' شهراً');
/** السن في أول أكتوبر من العام الدراسي (القاعدة المعتمدة في القبول) */
function fAge(birth, year) {
  if (!fDateOk(birth)) return '';
  const y = (/(20\d{2})/.exec(String(year || '')) || [])[1] || (new Date().getMonth() >= 7 ? new Date().getFullYear() : new Date().getFullYear() - 1);
  const b = fDateObj(birth), ref = new Date(+y, 9, 1, 12);
  let m = (ref.getFullYear() - b.getFullYear()) * 12 + ref.getMonth() - b.getMonth();
  if (ref.getDate() < b.getDate()) m--;
  if (m < 0) return '';
  const yy = Math.floor(m / 12), mm = m % 12;
  return yy ? fYears(yy) + (mm ? ' و' + fMonths(mm) : '') : fMonths(mm);
}
/** نقاط بطول مناسب لنوع الخانة (للكتابة باليد) */
const fDots = t => '.'.repeat(t === 'date' || t === 'time' || t === 'number' ? 14 : t === 'short' ? 10 : 28);

/* ============ تنظيف النص المنسق (قبل الحفظ وقبل أي عرض) ============ */
const FS_KEEP_ = { P: 1, DIV: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, SPAN: 1, H1: 1, H2: 1, H3: 1, H4: 1, UL: 1, OL: 1, LI: 1, TABLE: 1, THEAD: 1, TBODY: 1, TFOOT: 1, TR: 1, TD: 1, TH: 1, HR: 1, SUB: 1, SUP: 1, BLOCKQUOTE: 1, FONT: 1 };
const FS_DROP_ = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, TEMPLATE: 1, SVG: 1, MATH: 1, NOSCRIPT: 1, TITLE: 1, HEAD: 1, FORM: 1, INPUT: 1, BUTTON: 1, TEXTAREA: 1, SELECT: 1, IMG: 1, VIDEO: 1, AUDIO: 1, CANVAS: 1, PICTURE: 1, SOURCE: 1, BASE: 1, FRAME: 1, FRAMESET: 1, APPLET: 1, OPTION: 1 };
const FS_STYLES_ = { 'text-align': 1, 'font-weight': 1, 'font-style': 1, 'text-decoration': 1, 'text-decoration-line': 1, 'font-size': 1, color: 1, 'background-color': 1, width: 1, 'text-indent': 1 };
const FS_FONT_SIZES_ = { 1: '.7em', 2: '.85em', 3: '1em', 4: '1.15em', 5: '1.35em', 6: '1.7em', 7: '2.2em' };
function formSanitize(html) {
  if (typeof DOMParser === 'undefined') return String(html || '');
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + String(html || ''), 'text/html');
  const out = doc.createElement('div');
  const copy = (src, dst) => {
    src.childNodes.forEach(n => {
      if (n.nodeType === 3) { dst.appendChild(doc.createTextNode(n.nodeValue)); return; }
      if (n.nodeType !== 1) return;
      const tag = n.nodeName.toUpperCase();
      if (FS_DROP_[tag]) return;
      if (!FS_KEEP_[tag]) { copy(n, dst); return; }
      const el = doc.createElement(tag === 'FONT' ? 'span' : tag.toLowerCase());
      const cls = String(n.getAttribute('class') || '').split(/\s+/).filter(c => /^f-[a-z0-9-]{1,30}$/.test(c));
      if (cls.length) el.setAttribute('class', cls.join(' '));
      const st = [];
      String(n.getAttribute('style') || '').split(';').forEach(d => {
        const i = d.indexOf(':'); if (i < 0) return;
        const k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
        if (FS_STYLES_[k] && /^[#a-zA-Z0-9 .,%()-]{1,60}$/.test(v) && !/url|expression/i.test(v)) st.push(k + ':' + v);
      });
      if (tag === 'FONT' && FS_FONT_SIZES_[n.getAttribute('size')]) st.push('font-size:' + FS_FONT_SIZES_[n.getAttribute('size')]);
      if (tag === 'FONT' && /^#?[a-zA-Z0-9]{3,20}$/.test(n.getAttribute('color') || '')) st.push('color:' + n.getAttribute('color'));
      const al = String(n.getAttribute('align') || '').toLowerCase();
      if (/^(right|left|center|justify)$/.test(al)) st.push('text-align:' + al);
      if (st.length) el.setAttribute('style', st.join(';'));
      if (tag === 'TD' || tag === 'TH') ['colspan', 'rowspan'].forEach(a => { const v = Number(n.getAttribute(a)); if (v > 1 && v <= 20) el.setAttribute(a, String(v)); });
      copy(n, el);
      // span بلا تنسيق لا قيمة له
      if (el.nodeName === 'SPAN' && !el.attributes.length) { while (el.firstChild) dst.appendChild(el.firstChild); return; }
      dst.appendChild(el);
    });
  };
  copy(doc.body, out);
  return out.innerHTML;
}

/* ============ الحقول وقيمها ============ */
const FORM_TOKEN_RE = /\{\{\s*([^{}<>]{1,160}?)\s*\}\}/g;
/** النص كفقرات أو قائمة مرقمة (سطر لكل بند) */
const fParas = v => String(v || '').split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => `<p>${fEsc(x)}</p>`).join('');
const fList = v => { const a = String(v || '').split(/\n+/).map(x => x.trim()).filter(Boolean); return a.length ? `<ol>${a.map(x => `<li>${fEsc(x)}</li>`).join('')}</ol>` : ''; };
function fTeachersTable(list) {
  return `<table class="f-table"><thead><tr><th style="width:8%">م</th><th>الاسم</th><th style="width:28%">التخصص</th><th style="width:26%">التوقيع</th></tr></thead><tbody>${(list || []).map((t, i) =>
    `<tr><td style="text-align:center">${i + 1}</td><td>${fEsc(t.name)}</td><td>${fEsc(t.spec)}</td><td></td></tr>`).join('') || fRows_(10, 4)}</tbody></table>`;
}
/**
 * قيمة حقل في سياق مستند: { t نص، h HTML (للقوائم والفقرات)، e فارغ، g كلمة حسب النوع، b كتلة، l اسم الحقل }
 * ctx = { school, date, doc, student, teacher, in, fields, g, lists }
 */
function formTokenValue(key, ctx) {
  if (key.slice(0, 2) === 'g:') {
    const p = key.slice(2).split('|');
    return { t: ctx.g === 'f' ? (p[1] !== undefined ? p[1] : p[0]) : p[0], g: true, l: 'صيغة: ' + p.join(' / ') };
  }
  const bar = key.indexOf('|'), name = bar < 0 ? key : key.slice(0, bar), filter = bar < 0 ? '' : key.slice(bar + 1);
  if (name === 'list.teachers') return { h: fTeachersTable(ctx.lists && ctx.lists.teachers), b: true, l: FORM_TOKEN_LABEL[name] };
  const dot = name.indexOf('.');
  if (dot < 0) return null;
  const ns = name.slice(0, dot), k = name.slice(dot + 1);
  let raw, type = FORM_DATE_KEYS[name] ? 'date' : 'text', label = FORM_TOKEN_LABEL[name];
  if (ns === 'in') {
    const fd = (ctx.fields || {})[k];
    if (!fd) return null;
    raw = (ctx.in || {})[k]; type = fd.t; label = fd.l;
    if ((raw === undefined || raw === '') && fd.dk) { const dv = formTokenValue(fd.dk, ctx); raw = dv && !dv.e ? dv.t : ''; }
  } else {
    if (!(ns in ctx) || ['school', 'date', 'doc', 'student', 'teacher'].indexOf(ns) < 0) return null;
    if (!label && !FORM_DATE_KEYS[name]) return null;
    raw = ctx[ns] ? ctx[ns][k] : '';
  }
  raw = raw === undefined || raw === null ? '' : String(raw);
  if (filter === 'list' || filter === 'para') {
    const h = filter === 'list' ? fList(raw) : fParas(raw);
    return h ? { h, b: true, l: label } : { h: `<p class="f-dots">${'.'.repeat(90)}</p><p class="f-dots">${'.'.repeat(90)}</p>`, b: true, e: true, l: label };
  }
  if (filter) {
    if (type !== 'date' || !fDateOk(raw)) return { t: '', e: true, l: label + ' (' + filter + ')', dots: 'short' };
    const t = filter === 'day' ? fWeekday(raw) : filter === 'hijri' ? fHijri(raw) : filter === 'long' ? fLongDate(raw) : fFmtDate(raw);
    return { t, e: !t, l: label };
  }
  if (raw === '') return { t: '', e: true, l: label, dots: type };
  const t = type === 'date' ? fFmtDate(raw) : type === 'time' ? fTime(raw) : raw;
  return { t, l: label };
}
/**
 * نص النموذج ← HTML المستند. mode: print (القيم فقط)، chip (للمحرر: كل حقل عنصر غير قابل للكتابة data-k)،
 * label (للمحرر: أسماء الحقول بدل القيم).
 */
function formRender(body, ctx, mode) {
  return String(body || '').replace(FORM_TOKEN_RE, (m, key) => {
    key = key.trim();
    const v = formTokenValue(key, ctx);
    if (!v) return fEsc(m);
    if (mode === 'print') {
      if (v.b) return v.h;
      if (v.e) return `<span class="f-dots">${fDots(v.dots)}</span>`;
      return v.g ? fEsc(v.t) : `<span class="fv">${fEsc(v.t)}</span>`;
    }
    const k = fEsc(key);
    if (v.b) return `<div class="fx fx-b" contenteditable="false" data-k="${k}">${mode === 'label' ? '«' + fEsc(v.l) + '»' : v.h}</div>`;
    const text = mode === 'label' ? '«' + fEsc(v.l || key) + '»' : v.e ? fDots(v.dots) : fEsc(v.t);
    return `<span class="fx${v.e ? ' fx-e' : ''}${v.g ? ' fx-g' : ''}" contenteditable="false" data-k="${k}">${text}</span>`;
  });
}
/** نفس قيمة الحقل كنص (للخانات المبدئية مثل «مدير عام {{school.admin}}») */
const formText = (s, ctx) => String(s || '').replace(FORM_TOKEN_RE, (m, key) => { const v = formTokenValue(key.trim(), ctx); return v && !v.b && !v.e ? v.t : ''; }).trim();

/* ============ الترويسة والصفحة ============ */
/** سطور الجهة التلقائية: المديرية، الإدارة، المدرسة */
function formAutoLines(school) {
  return [school.gov, school.admin, school.name].filter(Boolean);
}
/** بيانات الترويسة (تستخدمها الصفحة وملف Word) */
function formHeadData(o, ctx, H) {
  const style = o.hs && o.hs !== 'auto' ? o.hs : (H.style || 'official');
  const lines = H.lines && H.lines.length ? H.lines : formAutoLines(ctx.school);
  const left = o.num ? [['الرقم', ctx.doc.no ? String(ctx.doc.no) : ''], ['التاريخ', fFmtDate(ctx.doc.date)], ['المرفقات', '']]
    : [['التاريخ', fFmtDate(ctx.doc.date)], ['العام الدراسي', ctx.school.year || '']];
  return { style, lines, left, logo: H.logo || '', meta: [ctx.school.phone ? 'ت: ' + ctx.school.phone : '', ctx.school.year ? 'العام الدراسي ' + ctx.school.year : ''].filter(Boolean).join(' — ') };
}
function formHeadHtml(o, ctx, H) {
  if (!o.head) return '';
  const d = formHeadData(o, ctx, H);
  if (d.style === 'plain') return '<div class="fh-plain"></div>';
  const logo = d.logo ? `<img class="fh-logo" src="${fEsc(d.logo)}" alt="">` : '';
  const kv = ([k, v]) => `<div><span class="fh-k">${fEsc(k)}:</span> ${v ? `<b>${fEsc(v)}</b>` : '<span class="f-dots">..........</span>'}</div>`;
  if (d.style === 'modern') {
    const last = d.lines[d.lines.length - 1] || '', rest = d.lines.slice(0, -1);
    return `<div class="fh fh-m">${logo}${rest.length ? `<div class="fh-m-gov">${rest.map(fEsc).join(' — ')}</div>` : ''}<div class="fh-m-name">${fEsc(last)}</div>${d.meta ? `<div class="fh-m-meta">${fEsc(d.meta)}</div>` : ''}</div>` +
      (o.num ? `<div class="fh-no">${d.left.slice(0, 2).map(kv).join('')}</div>` : '');
  }
  return `<div class="fh"><div class="fh-r">${d.lines.map((l, i) => `<div${i === d.lines.length - 1 ? ' class="fh-b"' : ''}>${fEsc(l)}</div>`).join('')}</div>` +
    `<div class="fh-c">${logo}</div><div class="fh-l"><div>${d.left.map(kv).join('')}</div></div></div>`;
}
const formFootHtml = (o, H) => (o.foot !== 0 && H.foot ? `<div class="ff">${fEsc(H.foot)}</div>` : '');
/** إطار الصفحة: زخارف الأركان للشهادات */
const formFrameOrn = o => (o.frame === 'cert' ? '<i class="fo fo-tr"></i><i class="fo fo-tl"></i><i class="fo fo-br"></i><i class="fo fo-bl"></i>' : '');
/** مقاس الصفحة [عرض، ارتفاع] بالمليمتر */
function formPageMm(o) {
  const s = FORM_SIZES[o.size] || FORM_SIZES.A4;
  return o.orient === 'landscape' ? [s[1], s[0]] : [s[0], s[1]];
}
/** صفحة كاملة (للطباعة و PDF): ترويسة + نص + تذييل */
function formPageHtml(o, ctx, H, bodyHtml) {
  return `<section class="fp-sheet"><div class="fp fr-${o.frame || 'none'}">${formFrameOrn(o)}${formHeadHtml(o, ctx, H)}<div class="fb">${bodyHtml}</div>${formFootHtml(o, H)}</div></section>`;
}
/**
 * تنسيق الصفحة. medium: screen (المحرر) / print (نافذة الطباعة) / pdf (صفحات بمقاس ثابت).
 * كل القواعد داخل ‎.fd-doc‎ حتى لا تؤثر على باقي البرنامج.
 */
function formCss(o, H, medium) {
  const [W, Hh] = formPageMm(o), M = o.size === 'A5' ? 7 : 10;
  const font = (FORM_FONTS[o.font] || FORM_FONTS.amiri)[1], acc = (H && H.color) || '#1e293b';
  const fs = Math.max(10, Math.min(24, Number(o.fs) || 14));
  const S = '.fd-doc';
  const page = medium === 'print'
    ? `@page{size:${o.size || 'A4'} ${o.orient === 'landscape' ? 'landscape' : 'portrait'};margin:${M}mm}html,body{margin:0;background:#fff}
       ${S} .fp-sheet{break-after:page;page-break-after:always}${S} .fp-sheet:last-child{break-after:auto;page-break-after:auto}${S} .fp{min-height:${Hh - 2 * M - 0.6}mm}`
    : medium === 'pdf'
      ? `${S} .fp-sheet{width:${W}mm;min-height:${Hh - 0.8}mm;padding:${M}mm;background:#fff}${S} .fp{min-height:${Hh - 2 * M - 0.8}mm}`
      : `${S} .fp-sheet{width:${W}mm;min-height:${Hh}mm;padding:${M}mm;background:#fff}${S} .fp{min-height:${Hh - 2 * M}mm}`;
  return `${page}
${S}{--acc:${acc};color:#0f172a;font-family:${font};font-size:${fs}pt;line-height:${o.font === 'amiri' ? 1.75 : 1.85};direction:rtl;text-align:right;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${S} *{box-sizing:border-box}
${S} .fp{position:relative;display:flex;flex-direction:column;padding:2mm 3mm}
${S} .fp.fr-line{border:1.3pt solid var(--acc);padding:6mm 8mm}
${S} .fp.fr-double{border:4pt double var(--acc);padding:7mm 9mm}
${S} .fp.fr-cert{border:2.4pt solid var(--acc);padding:10mm 16mm}
${S} .fp.fr-cert::before{content:'';position:absolute;inset:2.4mm;border:1pt solid #b45309;pointer-events:none}
${S} .fo{position:absolute;width:7mm;height:7mm;background:var(--acc);transform:rotate(45deg)}
${S} .fo::after{content:'';position:absolute;inset:1.7mm;background:#f59e0b}
${S} .fo-tr{top:-3.7mm;right:-3.7mm}${S} .fo-tl{top:-3.7mm;left:-3.7mm}${S} .fo-br{bottom:-3.7mm;right:-3.7mm}${S} .fo-bl{bottom:-3.7mm;left:-3.7mm}
${S} .fb{flex:1;outline:none;min-height:20mm}
${S} .fp.fr-cert .fb{display:flex;flex-direction:column;justify-content:center}
${S} .fb p{margin:0 0 2mm;text-align:justify}
${S} .fb h1,${S} .fb h2,${S} .fb h3,${S} .fb h4{margin:2mm 0;line-height:1.5}
${S} .fb .f-title{display:table;margin:1mm auto 5mm;padding:0 9mm 1mm;font-size:1.5em;font-weight:700;color:var(--acc);text-align:center;border-bottom:2.6pt double var(--acc)}
${S} .fb h3,${S} .fb .f-sub{font-size:1em;font-weight:700;color:var(--acc);margin:3mm 0 1.5mm;text-align:right}
${S} .fb .f-to{font-weight:700;margin:1mm 0 2mm;text-align:right}
${S} .fb .f-greet{text-align:center;font-weight:700;margin:1mm 0 3mm}
${S} .fb .f-subj{text-align:center;font-weight:700;margin:1mm 0 3mm;text-decoration:underline;text-underline-offset:.32em}
${S} .fb .f-close{text-align:center;font-weight:700;margin:4mm 0 1mm}
${S} .fb .f-note{font-size:.82em;color:#475569}
${S} .fb .f-signs{display:flex;justify-content:space-around;align-items:flex-start;gap:4mm;margin:8mm 0 2mm;break-inside:avoid;page-break-inside:avoid}
${S} .fb .f-signs>div{flex:1 1 0;max-width:62mm;display:flex;flex-direction:column;align-items:center;gap:6mm;text-align:center}
${S} .fb .f-signs b{font-weight:700}
${S} .fb .f-signs .f-stamp{flex:0 0 24mm;width:24mm;height:24mm;border:1.2pt dashed #94a3b8;border-radius:50%;justify-content:center;color:#94a3b8;font-size:.68em;gap:0;margin-top:-2mm}
${S} .fb table{width:100%;border-collapse:collapse;margin:2mm 0 3mm;font-size:.9em}
${S} .fb th,${S} .fb td{border:.8pt solid #334155;padding:1.3mm 2.2mm;text-align:right;vertical-align:middle;line-height:1.55}
${S} .fb th{background:#f1f5f9;font-weight:700}
${S} .fb .f-table th{text-align:center}${S} .fb .f-table td{height:8.6mm}
${S} .fb .f-grid th{width:22%}
${S} .fb tr{break-inside:avoid;page-break-inside:avoid}
${S} .fb .f-box{border:1pt solid #334155;border-radius:2mm;padding:2mm 4mm;margin:3mm 0}
${S} .fb .f-box .f-signs{margin-top:5mm}
${S} .fb .f-cut{border-top:1.1pt dashed #64748b;margin:7mm 0 2mm;padding-top:.5mm;text-align:center;font-size:.78em;color:#64748b}
${S} .fb ol,${S} .fb ul{margin:0 0 2mm;padding:0 7mm 0 0}
${S} .fb li{margin:0 0 1mm}
${S} .fb hr{border:0;border-top:1pt solid #94a3b8;margin:3mm 0}
${S} .fv{font-weight:700}
${S} .f-dots{color:#64748b;font-weight:400;letter-spacing:.4px}
${S} .fb .f-cert-title{text-align:center;font-size:2.9em;font-weight:700;color:var(--acc);margin:0 0 2mm;line-height:1.35}
${S} .fb .f-cert-lead{text-align:center;font-size:1.2em;margin:1mm 0}
${S} .fb .f-cert-name{display:table;margin:2mm auto 3mm;padding:0 12mm 1mm;text-align:center;font-size:2.05em;font-weight:700;border-bottom:1.6pt solid #b45309;line-height:1.5}
${S} .fb .f-cert-text{text-align:center;font-size:1.15em;margin:2mm 10mm}
${S} .fb .f-cert-date{text-align:center;font-size:.88em;color:#475569;margin-top:2mm}
${S} .fb .f-big{text-align:center;font-size:3em;font-weight:700;color:var(--acc);margin:0 0 2mm;line-height:1.3}
${S} .fb .f-lead{text-align:center;font-size:1.4em;font-weight:700;margin:0 0 4mm}
${S} .fh{display:flex;align-items:center;gap:4mm;padding-bottom:2.2mm;margin-bottom:5mm;border-bottom:1.8pt solid var(--acc);font-size:max(10pt,.76em);line-height:1.6}
${S} .fh-r{flex:1;text-align:center;font-weight:700}
${S} .fh-r .fh-b{font-size:1.14em;color:var(--acc)}
${S} .fh-c{flex:0 0 auto;min-width:22mm;text-align:center}
${S} .fh-logo{max-height:22mm;max-width:32mm;object-fit:contain;vertical-align:middle}
${S} .fh-l{flex:1;display:flex;justify-content:flex-end}
${S} .fh-l>div{min-width:40mm}
${S} .fh-k{color:#475569}
${S} .fh-m{display:block;text-align:center;padding-bottom:2mm;margin-bottom:4mm;border-bottom:2pt solid var(--acc);line-height:1.55}
${S} .fh-m .fh-logo{display:block;margin:0 auto 1.2mm;max-height:17mm}
${S} .fh-m-gov{font-size:.74em;font-weight:700;color:#475569}
${S} .fh-m-name{font-size:1.38em;font-weight:700;color:var(--acc)}
${S} .fh-m-meta{font-size:.7em;color:#64748b}
${S} .fh-no{display:flex;justify-content:space-between;font-size:.82em;margin:-2mm 0 4mm}
${S} .fh-plain{height:30mm}
${S} .ff{margin-top:3mm;padding-top:1.6mm;border-top:.8pt solid #cbd5e1;text-align:center;font-size:.7em;color:#475569;line-height:1.5}`;
}
/* ---------- PDF ---------- */
const FORM_DATA_URLS_ = {};
/** ملف (خط) ← data: مرة واحدة لكل جلسة */
function formDataUrl_(url) {
  if (!FORM_DATA_URLS_[url]) {
    FORM_DATA_URLS_[url] = fetch(url).then(r => (r.ok ? r.blob() : Promise.reject(new Error('font ' + r.status)))).then(b => new Promise((ok, no) => {
      const fr = new FileReader();
      fr.onload = () => ok(fr.result);
      fr.onerror = () => no(fr.error);
      fr.readAsDataURL(b);
    }));
    FORM_DATA_URLS_[url].catch(() => { delete FORM_DATA_URLS_[url]; });
  }
  return FORM_DATA_URLS_[url];
}
/** @font-face بخط الصفحة مضمّناً (صورة SVG لا تحمّل روابط خارجية) */
async function formFontCss_(key) {
  const fam = (/'([^']+)'/.exec((FORM_FONTS[key] || FORM_FONTS.amiri)[1]) || [])[1] || 'Amiri';
  if (fam === 'Readex Pro') {
    preloadPrintFonts();
    for (let i = 0; i < 30 && PRINT_FONTS.some(([f]) => !printFontData_[f]); i++) await new Promise(r => setTimeout(r, 100));
    return printFontCss();
  }
  const base = new URL(FORM_FONTS_URL, document.baseURI).href;
  if (!formFontCss_.sheet) {
    formFontCss_.sheet = fetch(base).then(r => (r.ok ? r.text() : Promise.reject(new Error('css ' + r.status))));
    formFontCss_.sheet.catch(() => { formFontCss_.sheet = null; });
  }
  const blocks = ((await formFontCss_.sheet).match(/@font-face\s*\{[^}]*\}/g) || [])
    .filter(b => new RegExp('font-family:\\s*[\'"]?' + fam + '[\'"]?\\s*;').test(b));
  const out = await Promise.all(blocks.map(async b => {
    const m = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(b);
    return m ? b.replace(m[0], 'url(' + await formDataUrl_(new URL(m[1], base).href) + ')') : '';
  }));
  return out.join('\n');
}
/** يرسم صفحة كصورة بمحرك المتصفح نفسه: نفس السطور والخطوط والاتجاه */
async function formRaster_(css, html, w, h, s) {
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  root.setAttribute('class', 'fd-doc');
  root.setAttribute('dir', 'rtl');
  root.setAttribute('style', 'width:' + w + 'px;height:' + h + 'px;background:#fff');
  root.innerHTML = '<style>' + css + '</style>' + html;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * s)}" height="${Math.round(h * s)}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('svg')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  g.getImageData(0, 0, 1, 1);   // Safari: يرمي خطأ لو اللوحة "ملوّثة" ← نرجع لـ html2canvas
  return c;
}
/** نقاط تقسيم صفحة أطول من الورقة: بين السطور وصفوف الجداول قدر الإمكان */
function formCuts_(sheet, total, pageH, pad) {
  if (total <= pageH + 2) return [0, total];
  const top = sheet.getBoundingClientRect().top, rg = document.createRange();
  rg.selectNodeContents(sheet);
  const zones = [...rg.getClientRects()].map(r => [r.top - top, r.bottom - top])
    .concat([...sheet.querySelectorAll('tr,img,li,.f-signs,.fh,.fh-m,.f-stamp')].map(e => { const r = e.getBoundingClientRect(); return [r.top - top, r.bottom - top]; }))
    .filter(([a, b]) => b - a > 1 && b - a < pageH * 0.5);
  const inside = y => zones.some(([a, b]) => y > a + 0.5 && y < b - 0.5);
  const cuts = [0];
  let start = 0, cap = pageH - pad;
  while (total - start > cap) {
    let y = Math.floor(start + cap);
    while (y > start + cap * 0.45 && inside(y)) y--;
    if (y <= start + cap * 0.45) y = Math.floor(start + cap);
    cuts.push(y);
    start = y;
    cap = pageH - 2 * pad;
  }
  cuts.push(total);
  return cuts;
}
/** html2canvas 1.0 يرسم كل كلمة من اليسار لليمين فتلتصق الكلمات العربية — نرسمها RTL (يُلغى بعد التصدير) */
function formRtlCanvas_() {
  const P = CanvasRenderingContext2D.prototype, fill = P.fillText;
  P.fillText = function (t, x, y, mw) {
    const dir = this.direction, al = this.textAlign;
    this.direction = 'rtl';
    this.textAlign = 'left';
    try { return mw === undefined ? fill.call(this, t, x, y) : fill.call(this, t, x, y, mw); } finally { this.direction = dir; this.textAlign = al; }
  };
  return () => { P.fillText = fill; };
}

/** تنسيق الحقول داخل المحرر فقط */
const FORM_EDITOR_CSS = `.fd-doc .fx{background:#eef2ff;color:#3730a3;border-radius:.3em;padding:0 .12em;box-shadow:inset 0 -1.5px 0 #a5b4fc;cursor:pointer}
.fd-doc .fx:hover{background:#e0e7ff}
.fd-doc .fx-e{background:#fffbeb;color:#b45309;box-shadow:inset 0 -1.5px 0 #fcd34d}
.fd-doc .fx-g{background:transparent;color:inherit;box-shadow:inset 0 -1.5px 0 #c4b5fd}
.fd-doc .fx-b{display:block;background:transparent;color:inherit;outline:1.5px dashed #a5b4fc;outline-offset:2px;border-radius:2px;box-shadow:none}
.fd-doc.fd-clean .fx{background:transparent;box-shadow:none;color:inherit}.fd-doc.fd-clean .fx-b{outline:0}
.fd-doc .fb:focus{outline:none}.fd-doc .fb:empty::before{content:'اكتب هنا…';color:#94a3b8}`;

/* ============ الواجهة: المكتبة والمحرر والسجلات ============ */
/** أنماط الفقرة في شريط التنسيق */
const FD_STYLE_OPTS = [['', 'فقرة عادية'], ['f-title', 'عنوان المستند'], ['f-sub', 'عنوان فرعي'], ['f-subj', 'الموضوع (في المنتصف)'], ['f-to', 'المرسل إليه'],
  ['f-greet', 'التحية'], ['f-close', 'الختام'], ['f-note', 'ملاحظة بخط صغير'], ['f-lead', 'سطر بارز في المنتصف']];
const FD_BLOCK_CLS = ['f-title', 'f-sub', 'f-subj', 'f-to', 'f-greet', 'f-close', 'f-note', 'f-lead', 'f-big', 'f-cert-title', 'f-cert-lead', 'f-cert-name', 'f-cert-text', 'f-cert-date'];
const FD_SIGN_ROLES = [['p', 'مدير المدرسة'], ['v', 'وكيل المدرسة'], ['aff', 'شئون الطلاب'], ['hr', 'شئون العاملين'], ['soc', 'الأخصائي الاجتماعي'], ['stamp', 'خاتم المدرسة']];
const FD_STATE = { keys: false, range: null, refreshT: 0, ro: null, zoomed: false };
const fdEmpty_ = () => ({
  show: false, key: '', base: '', rowId: '', name: '', cat: 'custom', icon: 'fa-file-lines', target: 'none', fields: [], inputs: {},
  opts: Object.assign({}, FORM_OPT_DEFAULTS), date: '', targets: [], ti: 0, cls: '', one: '', gOver: {}, over: {}, nos: [], letterIds: [],
  dirty: false, baseBody: '', custom: false, changed: false
});
/** نسخة نظيفة لملف: بدون رموز ممنوعة في أسماء الملفات */
const fdFileName = (s, ext) => String(s || 'مستند').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) + '.' + ext;
const FD_MM = 3.7795;   // بكسل لكل مليمتر

function formsTools() {
  return {
    FORM_CATS, FORM_FONTS, FORM_HEAD_STYLES, FORM_HEAD_COLORS, FORM_FIELD_TYPES, FORM_TOKENS, FORM_TARGETS, FD_STYLE_OPTS, FD_SIGN_ROLES,
    /** صفحة النماذج: view = lib (المكتبة) / out (الصادر) / in (الوارد) */
    fm: { view: 'lib', cat: '', q: '', rq: '', year: '' },
    fdoc: fdEmpty_(),
    fdUi: { pane: 'page', labels: false, clean: false, zoom: 1, overflow: false, menu: '', busy: '', blockCls: '', insPos: '' },
    fdChip: { show: false, k: '', label: '', v: '', orig: '', kind: '' },
    fdAsk: { show: false, kind: '' },
    fdSaveAs: { show: false, name: '', cat: 'custom' },
    fdField: { show: false, l: '', t: 'text', o: '', d: '' },
    fdSign: { show: false, roles: { p: true } },
    fdTable: { show: false, rows: 4, cols: 3, head: true },
    fmPick: { show: false, kind: '', id: '' },
    fmReg: { show: false, id: '', kind: 'in', No: '', Date: '', Subject: '', Party: '', Ext_Ref: '', Notes: '', err: '' },
    fmHead: { show: false, style: 'official', color: '#0f172a', lines: '', foot: '', logo: '', vice: '', address: '', busy: false },

    /* ================= المكتبة ================= */
    /** كل النماذج: الجاهزة (بتعديلات المدرسة إن وُجدت) + نماذج المدرسة */
    get fmTemplates() {
      const F = this.data.Forms || [];
      return memo_(F, 'fmTpl', () => {
        const over = {};
        F.forEach(r => { if (r.Base && FORM_LIB_BY[r.Base]) over[r.Base] = r; });
        const list = FORM_LIB.map(t => this.fmMake_(t, over[t.k] || null));
        F.filter(r => !r.Base || !FORM_LIB_BY[r.Base]).sort((a, b) => AR_COLLATOR_.compare(String(a.Name), String(b.Name))).forEach(r => list.push(this.fmMake_(null, r)));
        return list;
      });
    },
    fmMake_(t, r) {
      const ro = r ? parseJson(r.Options, {}) || {} : {};
      const o = Object.assign({}, FORM_OPT_DEFAULTS, t ? { target: t.target || 'none' } : {}, t ? t.o : {}, ro);
      let f = t ? t.f.map(x => Object.assign({}, x)) : [];
      if (r) {
        const rf = parseJson(r.Fields, []);
        f = (Array.isArray(rf) ? rf : []).map(x => Object.assign({}, (t && t.f.find(y => y.k === x.k)) || {}, x));
      }
      return {
        key: t ? t.k : r.ID, base: t ? t.k : '', row: r, t: r ? r.Name : t.t, d: t ? t.d : 'نموذج خاص بالمدرسة', icon: t ? t.icon : 'fa-file-lines',
        cat: r && !t ? (FORM_CATS.some(c => c.k === r.Category) ? r.Category : 'custom') : t.cat, o, f, b: r ? r.Body : t.b, calc: t && t.calc, custom: !t, changed: !!(t && r)
      };
    },
    fmTpl(key) { return this.fmTemplates.find(t => t.key === key) || null; },
    fmCat(k) { return FORM_CATS.find(c => c.k === k) || FORM_CATS[FORM_CATS.length - 1]; },
    /** نماذج المكتبة حسب القسم والبحث (البحث في الاسم والوصف بدون همزات) */
    get fmLibList() {
      const words = nameKey(this.fm.q).split(' ').filter(Boolean);
      return this.fmTemplates.filter(t => (!this.fm.cat || t.cat === this.fm.cat) && (!words.length || words.every(w => nameKey(t.t + ' ' + t.d + ' ' + this.fmCat(t.cat).t).includes(w))));
    },
    fmCatCount(k) { return k ? this.fmTemplates.filter(t => t.cat === k).length : this.fmTemplates.length; },
    get fmCats() { return FORM_CATS.filter(c => c.k !== 'custom' || this.fmCatCount('custom')); },
    fmRecentKey() { return 'forms_recent' + (this.school ? '_' + this.school : ''); },
    get fmRecent() {
      void this.fm.view;
      const keys = parseJson(this.storageGet(this.fmRecentKey()) || '', []) || [];
      return (Array.isArray(keys) ? keys : []).map(k => this.fmTpl(k)).filter(Boolean).slice(0, 6);
    },
    fmUseRecent(key) {
      const keys = (parseJson(this.storageGet(this.fmRecentKey()) || '', []) || []).filter(k => k !== key);
      this.storageSet(this.fmRecentKey(), JSON.stringify([key].concat(keys).slice(0, 8)));
    },
    /** اختيار نموذج لطالب أو معلم (من ملف الطالب أو قائمة المعلمين) */
    fmPickFor(kind, id) { this.fmPick = { show: true, kind, id }; },
    get fmPickList() { return this.fmPick.kind ? this.fmTemplates.filter(t => t.o.target === this.fmPick.kind) : []; },

    /* ================= بيانات المستند ================= */
    /** الترويسة من الإعدادات: {style, lines, foot, color, logo} */
    get fmHeadSet() {
      const h = parseJson(this.setting('Form_Head', ''), {}) || {};
      const addr = String(this.setting('School_Address', '') || '').trim(), phone = String(this.setting('School_Phone', '') || '').trim();
      return {
        style: h.style || 'official', lines: Array.isArray(h.lines) ? h.lines : [], color: h.color || '#0f172a', logo: this.setting('School_Logo', '') || '',
        foot: h.foot || (addr ? 'العنوان: ' + addr + (phone ? ' — ت: ' + phone : '') : '')
      };
    },
    fmSchoolCtx() {
      const s = k => String(this.setting(k, '') || '').trim();
      const gov = s('Governorate'), edu = s('Edu_Admin');
      return {
        name: s('School_Name'), gov: gov ? (/^مديرية/.test(gov) ? gov : 'مديرية التربية والتعليم ب' + gov.replace(/^محافظة\s*/, '')) : '',
        admin: edu ? (/^(إدارة|ادارة)/.test(edu) ? edu : 'إدارة ' + edu + (/التعليمية$/.test(edu) ? '' : ' التعليمية')) : '',
        principal: s('Principal_Name'), vice: s('Vice_Principal'), phone: s('School_Phone'), address: s('School_Address'), year: s('Academic_Year'), term: this.currentTerm, stage: s('Stage')
      };
    },
    fmStudentCtx(st) {
      if (!st) return {};
      const info = nidInfo(st.National_ID), c = this.classById(st.Class_ID);
      const birth = String(st.Birth_Date || '').slice(0, 10) || (info ? info.birth : '');
      return {
        name: st.Name, code: st.Code, nid: st.National_ID, birth, age: fAge(birth, this.academicYear), gender: this.studentGenderOf(st),
        grade: String(this.studentGrade(st) || '').replace(/^\s*(ال)?صف\s+/, ''), class: c ? c.Name : '',
        guardian: st.Guardian_Name, phone: st.Guardian_Phone, address: st.Address, status: !st.Status || st.Status === 'نشط' ? 'منتظم' : st.Status, absent: String(this.absCount(st.ID))
      };
    },
    fmTeacherCtx(t, g) {
      if (!t) return {};
      const spec = String(t.Specialty || '').trim();
      const job = /^(معلم|معلمة|أخصائي|اخصائي|أخصائية|وكيل|مدير|سكرتير|مشرف|موجه)/.test(spec) ? spec : (g === 'f' ? 'معلمة' : 'معلم') + (spec ? ' ' + spec : '');
      return { name: t.Name, job, subject: spec, phone: t.Phone, quota: t.Quota ? String(t.Quota) : '' };
    },
    fmTeacherGKey() { return 'forms_tg' + (this.school ? '_' + this.school : ''); },
    fmTeacherG() { const m = parseJson(this.storageGet(this.fmTeacherGKey()) || '', {}); return m && typeof m === 'object' ? m : {}; },
    /** نوع صاحب المستند: للطالب من بياناته، وللمعلم ما اختاره المستخدم آخر مرة، وأي اختيار في المستند يغلب */
    fdGender(tid) {
      const d = this.fdoc, k = String(tid || '');
      if (d.gOver[k]) return d.gOver[k];
      if (d.target === 'student' && tid) { const s = this.studentById(tid); return s && this.studentGenderOf(s) === 'أنثى' ? 'f' : 'm'; }
      if (d.target === 'teacher' && tid) return this.fmTeacherG()[tid] === 'f' ? 'f' : 'm';
      return 'm';
    },
    get fdTid() { return this.fdoc.targets[this.fdoc.ti] || ''; },
    fdSetGender(g) {
      const d = this.fdoc, tid = this.fdTid;
      d.gOver = Object.assign({}, d.gOver, { [String(tid)]: g });
      if (d.target === 'teacher' && tid) {
        const m = this.fmTeacherG();
        if (g === 'f') m[tid] = 'f'; else delete m[tid];
        this.storageSet(this.fmTeacherGKey(), JSON.stringify(m));
      }
      this.fdRefresh();
    },
    fdLib() { return FORM_LIB_BY[this.fdoc.base] || null; },
    /** سياق المستند لصاحب المستند رقم i */
    fdCtx(tid, i) {
      const d = this.fdoc, date = d.date || this.today(), g = this.fdGender(tid);
      const st = d.target === 'student' && tid ? this.studentById(tid) : null, te = d.target === 'teacher' && tid ? this.teacherById(tid) : null;
      const vals = Object.assign({}, d.inputs), lib = this.fdLib();
      if (lib && lib.calc) Object.assign(vals, lib.calc(vals));
      const fields = {};
      d.fields.forEach(f => { fields[f.k] = f; });
      const ctx = {
        school: this.fmSchoolCtx(), date: { today: date, day: fWeekday(date), long: fLongDate(date), hijri: fHijri(date) }, doc: { no: d.nos[i || 0] || '', date },
        student: this.fmStudentCtx(st), teacher: this.fmTeacherCtx(te, g), in: vals, fields, g,
        lists: { teachers: this.teachers.map(t => ({ name: t.Name, spec: t.Specialty })) }
      };
      Object.keys(d.over).forEach(key => {
        const bar = key.indexOf('|'), t = key.slice(0, bar), k = key.slice(bar + 1), dot = k.indexOf('.');
        if (t !== '*' && t !== String(tid || '')) return;
        const ns = k.slice(0, dot);
        if (['school', 'student', 'teacher'].indexOf(ns) >= 0) ctx[ns][k.slice(dot + 1)] = d.over[key];
      });
      return ctx;
    },
    /** الخانة المبدئية: «@today» تاريخ المستند، وحقول مثل {{school.admin}} تُملأ من البيانات */
    fdDefault(f, ctx) { return f.d === '@today' ? ctx.date.today : f.d ? formText(f.d, ctx) : ''; },

    /* ================= فتح المحرر ================= */
    fmOpen(key, pre) {
      const tpl = this.fmTpl(key);
      if (!tpl) return this.notify('النموذج غير موجود', 'error');
      pre = pre || {};
      this.fmPick.show = false;
      this.fmUseRecent(tpl.key);
      this.fmEnsureFonts();
      const d = fdEmpty_();
      Object.assign(d, {
        show: true, key: tpl.key, base: tpl.base, rowId: tpl.row ? tpl.row.ID : '', name: tpl.t, cat: tpl.cat, icon: tpl.icon, target: tpl.o.target || 'none',
        fields: tpl.f.map(f => Object.assign({}, f)), opts: Object.assign({}, tpl.o), date: pre.date || this.today(), custom: tpl.custom, changed: tpl.changed,
        targets: (pre.targets || []).filter(Boolean)
      });
      const snap = pre.snap || {};
      if (snap.o) Object.assign(d.opts, snap.o);
      if (snap.g) d.gOver = snap.g;
      if (snap.ov) d.over = snap.ov;
      if (pre.nos) d.nos = pre.nos.slice();
      if (pre.letterIds) d.letterIds = pre.letterIds.slice();
      const first = d.targets[0] || '';
      if (d.target === 'student') { const s = first && this.studentById(first); d.cls = s && this.classById(s.Class_ID) ? s.Class_ID : (pre.cls || (this.classes[0] ? this.classes[0].ID : '')); }
      d.one = d.targets.length > 1 ? '__all' : first;
      this.fdoc = d;
      const D = this.fdoc, ctx = this.fdCtx(first, 0), inputs = {};
      D.fields.forEach(f => { inputs[f.k] = snap.in && snap.in[f.k] !== undefined ? String(snap.in[f.k]) : this.fdDefault(f, ctx); });
      D.inputs = inputs;
      this.fdUi = Object.assign({}, this.fdUi, { pane: 'page', labels: false, clean: false, overflow: false, menu: '', busy: '' });
      // نسخة محفوظة بنص معدّل (إعادة طباعة): أي تسجيل جديد يحفظ النص معه
      this.$nextTick(() => { this.fdMount(snap.b || tpl.b); D.baseBody = snap.b ? '' : this.fdSerialize(); this.fdFit(); });
      this.fdKeys();
    },
    /** خطوط الطباعة الرسمية في الصفحة نفسها (للمحرر وملف PDF) */
    fmEnsureFonts() {
      if (document.getElementById('fmFonts')) return;
      const l = document.createElement('link');
      l.id = 'fmFonts'; l.rel = 'stylesheet'; l.href = FORM_FONTS_URL;
      document.head.appendChild(l);
    },
    fdBodyEl() { return document.getElementById('fdBody'); },
    /** وضع نص النموذج في الصفحة (الحقول كعناصر لا تُكتب داخلها) */
    fdMount(body) {
      const el = this.fdBodyEl();
      if (!el) return;
      el.innerHTML = formRender(formSanitize(body), this.fdCtx(this.fdTid, this.fdoc.ti), this.fdUi.labels ? 'label' : 'chip');
      if (!el._fd) {
        el._fd = true;
        el.addEventListener('input', () => { this.fdoc.dirty = true; this.fdCheckSoon(); });
        el.addEventListener('click', e => { const c = e.target.closest && e.target.closest('.fx'); if (c && el.contains(c)) { e.preventDefault(); this.fdChipOpen(c.getAttribute('data-k')); } });
        el.addEventListener('paste', e => this.fdPaste(e));
        el.addEventListener('keyup', () => this.fdSaveRange());
        el.addEventListener('mouseup', () => this.fdSaveRange());
        el.addEventListener('focusout', () => this.fdSaveRange());
        document.addEventListener('selectionchange', () => { if (this.fdoc.show) this.fdSaveRange(); });
      }
      FD_STATE.range = null;
      this.fdCheckSoon();
    },
    /** نص النموذج الحالي بالحقول {{...}} (بعد التنظيف) */
    fdSerialize() {
      const el = this.fdBodyEl();
      if (!el) return '';
      const c = el.cloneNode(true);
      c.querySelectorAll('[data-k]').forEach(n => n.replaceWith(document.createTextNode('{{' + n.getAttribute('data-k') + '}}')));
      return formSanitize(c.innerHTML);
    },
    /** تحديث قيم الحقول في مكانها (بدون لمس ما كتبه المستخدم) */
    fdRefresh() {
      const el = this.fdBodyEl();
      if (!el || !this.fdoc.show) return;
      const ctx = this.fdCtx(this.fdTid, this.fdoc.ti), mode = this.fdUi.labels ? 'label' : 'chip';
      el.querySelectorAll('.fx[data-k]').forEach(n => {
        const tmp = document.createElement('div');
        tmp.innerHTML = formRender('{{' + n.getAttribute('data-k') + '}}', ctx, mode);
        const nn = tmp.firstElementChild;
        if (!nn) return;
        if (n.className !== nn.className) n.className = nn.className;
        if (n.innerHTML !== nn.innerHTML) n.innerHTML = nn.innerHTML;
      });
      this.fdCheckSoon();
    },
    fdInput(k, v) { this.fdoc.inputs[k] = v; this.fdRefresh(); },
    fdToggleLabels() { this.fdUi.labels = !this.fdUi.labels; this.fdRefresh(); },
    fdSetOpt(k, v) { this.fdoc.opts[k] = v; this.fdoc.dirty = true; if (k === 'target') this.fdSetKind(v); this.$nextTick(() => this.fdFit()); },
    fdFs(step) { this.fdSetOpt('fs', Math.max(11, Math.min(22, (Number(this.fdoc.opts.fs) || 14) + step))); },
    /** نوع النموذج (لطالب / لمعلم / عام) للنماذج الخاصة بالمدرسة */
    fdSetKind(k) {
      const d = this.fdoc;
      d.target = k; d.targets = []; d.ti = 0; d.one = ''; d.nos = []; d.letterIds = [];
      if (k === 'student' && !d.cls) d.cls = this.classes[0] ? this.classes[0].ID : '';
      this.fdRefresh();
    },

    /* ---- صاحب المستند ---- */
    get fdClassStudents() { return this.fdoc.cls ? this.rosterList(this.fdoc.cls) : []; },
    fdPickClass() { if (this.fdoc.one) this.fdPickOne(this.fdoc.one === '__all' ? '__all' : ''); },
    fdPickOne(v) {
      const d = this.fdoc;
      d.one = v;
      d.targets = v === '__all' ? (d.target === 'student' ? this.fdClassStudents.map(s => s.ID) : this.teachers.map(t => t.ID)) : v ? [v] : [];
      d.ti = 0; d.nos = []; d.letterIds = [];
      this.fdRefresh();
    },
    fdNav(step) { const d = this.fdoc; if (!d.targets.length) return; d.ti = (d.ti + step + d.targets.length) % d.targets.length; this.fdRefresh(); },
    get fdTargetName() {
      const d = this.fdoc, id = this.fdTid;
      if (!id) return '';
      const x = d.target === 'student' ? this.studentById(id) : this.teacherById(id);
      return x ? x.Name : '';
    },
    get fdSubline() {
      const d = this.fdoc;
      if (!d.show) return '';
      const n = d.targets.length;
      return this.fmCat(d.cat).t + ' — ' + (n > 1 ? n + (d.target === 'student' ? ' طالب' : ' معلم') + ' (صفحة لكل واحد)' : n ? this.fdTargetName : d.target === 'none' ? 'مستند عام' : 'فارغ للكتابة باليد');
    },

    /* ---- شكل الصفحة في المحرر ---- */
    get fdCss() {
      const d = this.fdoc;
      if (!d.show) return '';
      const [, H] = formPageMm(d.opts);
      return formCss(d.opts, this.fmHeadSet, 'screen') + FORM_EDITOR_CSS + `.fd-doc .fp-sheet{position:relative;box-shadow:0 1px 3px rgba(15,23,42,.12),0 12px 32px -12px rgba(15,23,42,.25);border-radius:2px}
        .fd-doc .fd-end{position:absolute;inset-inline:0;top:${H}mm;border-top:1.5px dashed #f43f5e;pointer-events:none}.fd-doc .fd-end span{position:absolute;top:-1.15em;left:2mm;font:700 10px Tahoma,sans-serif;color:#f43f5e;background:#fff;padding:0 4px}`;
    },
    get fdHead() { const d = this.fdoc; return d.show ? formHeadHtml(d.opts, this.fdCtx(this.fdTid, d.ti), this.fmHeadSet) : ''; },
    get fdFoot() { return this.fdoc.show ? formFootHtml(this.fdoc.opts, this.fmHeadSet) : ''; },
    get fdOrn() { return this.fdoc.show ? formFrameOrn(this.fdoc.opts) : ''; },
    /** تكبير الصفحة لتملأ المساحة المتاحة (الموبايل: تصغير لعرض الصفحة كاملة) */
    fdFit() {
      const stage = document.querySelector('[data-fd-stage]');
      if (!stage || !this.fdoc.show) return;
      // Alpine يُظهر المحرر في الإطار التالي: نعيد الحساب كلما تغيّر مقاس منطقة الورقة (ظهور/دوران/لوحة)
      if (!FD_STATE.ro && window.ResizeObserver) {
        FD_STATE.ro = new ResizeObserver(() => { if (this.fdoc.show && stage.clientWidth && !FD_STATE.zoomed) this.fdFit(); });
        FD_STATE.ro.observe(stage);
      }
      if (!stage.clientWidth) return;
      FD_STATE.zoomed = false;
      const [W] = formPageMm(this.fdoc.opts);
      const w = stage.clientWidth - (stage.clientWidth < 640 ? 16 : 48);
      this.fdUi.zoom = Math.max(0.3, Math.min(1.15, w / (W * FD_MM)));
      this.fdCheckSoon();
    },
    /** تكبير/تصغير الورقة يدوياً (0 = ملاءمة العرض) */
    fdZoom(d) {
      if (!d) return this.fdFit();
      FD_STATE.zoomed = true;
      this.fdUi.zoom = Math.max(0.3, Math.min(2.5, Math.round((this.fdUi.zoom + d) * 20) / 20));
    },
    fdCheckSoon() { clearTimeout(FD_STATE.refreshT); FD_STATE.refreshT = setTimeout(() => this.fdCheck(), 120); },
    /** المحتوى أطول من صفحة؟ (النسبة لا تتأثر بالتكبير) */
    fdCheck() {
      const sh = document.querySelector('[data-fd-page]');
      if (!sh || !this.fdoc.show) return;
      const [W, H] = formPageMm(this.fdoc.opts), r = sh.getBoundingClientRect();
      this.fdUi.overflow = r.width > 0 && r.height / r.width > (H / W) * 1.004;
    },

    /* ---- شريط التنسيق ---- */
    fdSaveRange() {
      const el = this.fdBodyEl(), sel = window.getSelection && window.getSelection();
      if (!el || !sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) return;
      FD_STATE.range = r.cloneRange();
      const b = this.fdBlockOf(r.startContainer), cls = b ? FD_BLOCK_CLS.find(c => b.classList.contains(c)) || '' : '';
      if (this.fdUi.blockCls !== cls) this.fdUi.blockCls = cls;
    },
    /** يرجع المؤشر لمكانه في الصفحة قبل تنفيذ أمر من الشريط */
    fdFocus() {
      const el = this.fdBodyEl();
      if (!el) return null;
      el.focus({ preventScroll: true });
      const sel = window.getSelection();
      if (FD_STATE.range && el.contains(FD_STATE.range.commonAncestorContainer)) { sel.removeAllRanges(); sel.addRange(FD_STATE.range); }
      else if (!sel.rangeCount || !el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
      }
      return el;
    },
    fdCmd(cmd, val) {
      if (!this.fdFocus()) return;
      try { document.execCommand('styleWithCSS', false, cmd === 'fontSize' ? false : true); } catch (e) { /* */ }
      document.execCommand(cmd, false, val === undefined ? null : val);
      this.fdAfterEdit();
    },
    fdAfterEdit() { this.fdFixChips(); this.fdSaveRange(); this.fdoc.dirty = true; this.fdCheckSoon(); },
    /** الحقول تبقى غير قابلة للكتابة داخلها بعد أي لصق أو أمر تنسيق */
    fdFixChips() { const el = this.fdBodyEl(); if (el) el.querySelectorAll('.fx').forEach(n => { if (n.getAttribute('contenteditable') !== 'false') n.setAttribute('contenteditable', 'false'); }); },
    fdBlockOf(node) {
      const el = this.fdBodyEl();
      let n = node && node.nodeType === 3 ? node.parentNode : node;
      while (n && n !== el) { if (/^(P|DIV|H[1-4]|LI|BLOCKQUOTE|TD|TH)$/.test(n.nodeName) && !(n.classList && n.classList.contains('fx'))) return n; n = n.parentNode; }
      return null;
    },
    /** نمط الفقرة (عنوان، الموضوع، التحية...) */
    fdBlockStyle(cls) {
      if (!this.fdFocus()) return;
      const sel = window.getSelection(), r = sel.getRangeAt(0);
      let b = this.fdBlockOf(r.startContainer);
      if (!b || /^(TD|TH|LI)$/.test(b.nodeName)) {
        document.execCommand('formatBlock', false, 'p');
        b = this.fdBlockOf(window.getSelection().getRangeAt(0).startContainer);
      }
      if (!b) return;
      if (/^H[1-4]$/.test(b.nodeName)) {
        const p = document.createElement('p');
        while (b.firstChild) p.appendChild(b.firstChild);
        b.replaceWith(p); b = p;
      }
      FD_BLOCK_CLS.forEach(c => b.classList.remove(c));
      if (cls) b.classList.add(cls);
      if (!b.classList.length) b.removeAttribute('class');
      this.fdUi.blockCls = cls;
      this.fdAfterEdit();
    },
    fdInsertHtml(html) {
      if (!this.fdFocus()) return;
      document.execCommand('insertHTML', false, html);
      this.fdAfterEdit();
    },
    /** إدراج حقل تلقائي أو خانة إدخال في مكان المؤشر */
    fdInsertToken(key) {
      this.fdUi.menu = '';
      const html = formRender('{{' + key + '}}', this.fdCtx(this.fdTid, this.fdoc.ti), this.fdUi.labels ? 'label' : 'chip');
      this.fdInsertHtml(html + (html.indexOf('fx-b') >= 0 ? '<p><br></p>' : '&nbsp;'));
    },
    fdOpenSign() { this.fdUi.menu = ''; this.fdSign = { show: true, roles: { p: true, v: false, aff: false, hr: false, soc: false, stamp: false } }; },
    fdInsertSigns() {
      const r = this.fdSign.roles, keys = FD_SIGN_ROLES.map(x => x[0]).filter(k => r[k]);
      this.fdSign.show = false;
      if (!keys.length) return;
      this.fdInsertHtml(formRender(fSigns_(...keys.map(k => FS_[k])), this.fdCtx(this.fdTid, this.fdoc.ti), 'chip') + '<p><br></p>');
    },
    fdOpenTable() { this.fdUi.menu = ''; this.fdTable = { show: true, rows: 4, cols: 3, head: true }; },
    fdInsertTable() {
      const t = this.fdTable, R = Math.max(1, Math.min(40, Number(t.rows) || 1)), C = Math.max(1, Math.min(10, Number(t.cols) || 1));
      this.fdTable.show = false;
      const head = t.head ? `<thead><tr>${'<th>&nbsp;</th>'.repeat(C)}</tr></thead>` : '';
      this.fdInsertHtml(`<table class="f-table">${head}<tbody>${`<tr>${'<td>&nbsp;</td>'.repeat(C)}</tr>`.repeat(R)}</tbody></table><p><br></p>`);
    },
    /** لصق من Word أو المتصفح: تنسيق نظيف، والحقول المنسوخة من نفس المستند تبقى حقولاً */
    fdPaste(e) {
      const cd = e.clipboardData;
      if (!cd) return;
      e.preventDefault();
      let html = cd.getData('text/html');
      if (html) {
        const box = document.createElement('div');
        box.innerHTML = formSanitize(html.replace(/<!--[\s\S]*?-->/g, ''));
        html = box.innerHTML;
      } else {
        const t = cd.getData('text/plain') || '';
        html = t.split(/\r?\n/).map(x => fEsc(x)).join('<br>');
      }
      // الحقول المنسوخة من المحرر: النص المنسوخ يحمل data-k؟ لا — لكن نص {{...}} المكتوب يتحول لحقل
      html = formRender(html, this.fdCtx(this.fdTid, this.fdoc.ti), this.fdUi.labels ? 'label' : 'chip');
      this.fdInsertHtml(html);
    },
    /** نسخ من المحرر: الحقول تُنسخ برموزها {{...}} لتبقى حقولاً عند اللصق */
    fdCopy(e) {
      const sel = window.getSelection(), el = this.fdBodyEl();
      if (!sel || !sel.rangeCount || !el || !el.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
      const box = document.createElement('div');
      box.appendChild(sel.getRangeAt(0).cloneContents());
      box.querySelectorAll('[data-k]').forEach(n => n.replaceWith(document.createTextNode('{{' + n.getAttribute('data-k') + '}}')));
      e.clipboardData.setData('text/html', box.innerHTML);
      e.clipboardData.setData('text/plain', box.textContent);
      e.preventDefault();
    },

    /** قائمة «إدراج حقل» تحت زرها مباشرة (الشريط يتحرك أفقياً على الموبايل) */
    fdOpenIns(ev) {
      if (this.fdUi.menu === 'ins') { this.fdUi.menu = ''; return; }
      const r = ev.currentTarget.getBoundingClientRect(), vw = window.innerWidth, w = Math.min(304, vw * 0.86);
      const right = Math.max(8, Math.min(vw - r.right, vw - w - 8));
      this.fdUi.insPos = 'top:' + Math.round(r.bottom + 6) + 'px;right:' + Math.round(right) + 'px';
      this.fdUi.menu = 'ins';
    },
    /** مجموعات الحقول المناسبة لنوع النموذج */
    get fdTokenGroups() {
      const t = this.fdoc.target;
      return FORM_TOKENS.filter(g => (g[0] !== 'الطالب' || t === 'student') && (g[0] !== 'المعلم' || t === 'teacher'));
    },
    fdOpenGWord() { this.fdUi.menu = ''; this.fdField = { show: true, l: '', t: 'gword', o: '', d: '' }; },
    fdAddGWord() {
      const m = String(this.fdField.l || '').trim(), f = String(this.fdField.o || '').trim();
      if (!m || !f) return this.notify('اكتب الصيغتين: للمذكر وللمؤنث', 'error');
      if (/[{}|<>]/.test(m + f)) return this.notify('الكلمة لا تحتوي على رموز', 'error');
      this.fdField.show = false;
      this.fdInsertToken('g:' + m + '|' + f);
    },
    get fdNoText() {
      const d = this.fdoc;
      if (d.nos.length) return d.nos.length > 1 ? 'من ' + d.nos[0] + ' إلى ' + d.nos[d.nos.length - 1] : 'صادر رقم ' + d.nos[0];
      if (!d.opts.num) return 'بدون رقم صادر';
      return 'يُسجَّل عند الطباعة (' + this.fmNextNo('out', this.fmYear(d.date)) + ')';
    },

    /* ---- الضغط على حقل في الصفحة ---- */
    fdChipOpen(k) {
      if (!k) return;
      if (k.slice(0, 3) === 'in.') {
        const fk = k.slice(3).split('|')[0];
        this.fdUi.pane = 'data';
        this.$nextTick(() => { const el = document.querySelector('[data-fd-in="' + fk + '"]'); if (el) { el.focus(); if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } });
        return;
      }
      if (k.slice(0, 2) === 'g:') { this.fdChip = { show: true, k, kind: 'g', label: 'كلمة حسب النوع', v: '', orig: '' }; return; }
      if (k === 'date.today' || k.slice(0, 5) === 'date.' || k === 'doc.no') { this.fdUi.pane = 'data'; this.$nextTick(() => { const el = document.querySelector('[data-fd-date]'); if (el) el.focus(); }); return; }
      const ns = k.split('.')[0];
      if (['school', 'student', 'teacher'].indexOf(ns) < 0) return;
      const d = this.fdoc, ok = (ns === 'school' ? '*' : String(this.fdTid)) + '|' + k, keep = d.over, cur = keep[ok];
      const tmp = Object.assign({}, keep); delete tmp[ok];
      d.over = tmp;
      const orig = formText('{{' + k + '}}', this.fdCtx(this.fdTid, d.ti));
      d.over = keep;
      this.fdChip = { show: true, k, kind: ns, ok, label: FORM_TOKEN_LABEL[k] || k, v: cur !== undefined ? cur : orig, orig, has: cur !== undefined };
    },
    fdChipSave(reset) {
      const c = this.fdChip, d = this.fdoc;
      const o = Object.assign({}, d.over);
      if (reset || String(c.v).trim() === String(c.orig).trim()) delete o[c.ok]; else o[c.ok] = String(c.v).trim();
      d.over = o;
      this.fdChip.show = false;
      this.fdRefresh();
    },

    /* ---- خانات الإدخال ---- */
    fdOpenField() { this.fdUi.menu = ''; this.fdField = { show: true, l: '', t: 'text', o: '', d: '' }; },
    fdAddField() {
      const f = this.fdField, d = this.fdoc;
      const l = String(f.l || '').trim();
      if (!l) return this.notify('اكتب اسم الخانة', 'error');
      if (d.fields.length >= 40) return this.notify('الحد الأقصى 40 خانة في النموذج', 'error');
      let n = d.fields.length + 1;
      while (d.fields.some(x => x.k === 'f' + n)) n++;
      const nf = { k: 'f' + n, l: l.slice(0, 60), t: f.t };
      if (f.t === 'select') {
        nf.o = String(f.o || '').split(/[,،\n]/).map(x => x.trim()).filter(Boolean).slice(0, 20);
        if (!nf.o.length) return this.notify('اكتب الاختيارات مفصولة بفاصلة', 'error');
      }
      if (String(f.d || '').trim()) nf.d = String(f.d).trim().slice(0, 300);
      d.fields.push(nf);
      d.inputs[nf.k] = nf.t === 'select' ? (nf.d || nf.o[0]) : nf.t === 'date' && !nf.d ? '' : (nf.d || '');
      this.fdField.show = false;
      this.fdInsertToken('in.' + nf.k);
    },
    fdDelField(k) {
      const d = this.fdoc;
      d.fields = d.fields.filter(f => f.k !== k);
      delete d.inputs[k];
      const el = this.fdBodyEl();
      if (el) el.querySelectorAll('[data-k]').forEach(n => { const kk = n.getAttribute('data-k'); if (kk === 'in.' + k || kk.indexOf('in.' + k + '|') === 0) n.remove(); });
      d.dirty = true;
      this.fdCheckSoon();
    },
    fdCalcHint(k) { const lib = this.fdLib(); if (!lib || !lib.calc) return ''; const v = lib.calc(this.fdoc.inputs)[k]; return v && !this.fdoc.inputs[k] ? 'تلقائي: ' + v : ''; },

    /* ---- الإغلاق والاختصارات ---- */
    fdClose(force) {
      if (!force && this.fdoc.dirty && this.can('forms', 'e') && !this.readOnly) {
        this.confirmBox = { show: true, message: 'التعديلات على نص النموذج لم تُحفظ كنموذج للمدرسة (المستند نفسه طُبع أو صُدّر كما هو). خروج بدون حفظ؟', fn: () => this.fdClose(true) };
        return;
      }
      this.fdoc.show = false;
      this.fdUi.menu = '';
      const el = this.fdBodyEl();
      if (el) el.innerHTML = '';
    },
    fdKeys() {
      if (FD_STATE.keys) return;
      FD_STATE.keys = true;
      window.addEventListener('keydown', e => {
        if (!this.fdoc.show || this.qs.show) return;
        const k = String(e.key).toLowerCase(), mod = (e.ctrlKey || e.metaKey) && !e.altKey;
        if (mod && (e.code === 'KeyP' || k === 'p')) { e.preventDefault(); this.fdExport('print'); }
        else if (mod && (e.code === 'KeyS' || k === 's')) { e.preventDefault(); if (this.can('forms', 'e')) this.fdSaveTpl(); }
      }, true);
      window.addEventListener('resize', () => { if (this.fdoc.show) this.fdFit(); });
      document.addEventListener('copy', e => { if (this.fdoc.show) this.fdCopy(e); });
      document.addEventListener('cut', e => { if (this.fdoc.show) { this.fdCopy(e); if (e.defaultPrevented) { document.execCommand('delete'); this.fdAfterEdit(); } } });
    },

    /* ================= حفظ النموذج ================= */
    fdTplPayload() {
      const d = this.fdoc, o = {};
      Object.keys(FORM_OPT_DEFAULTS).forEach(k => { o[k] = d.opts[k]; });
      o.target = d.target;
      return { Body: this.fdSerialize(), Fields: d.fields.map(f => { const x = { k: f.k, l: f.l, t: f.t }; if (f.o) x.o = f.o; if (f.d) x.d = f.d; return x; }), Options: o };
    },
    /** حفظ التعديلات: النموذج الجاهز ← نسخة المدرسة منه، ونموذج المدرسة ← نفسه */
    async fdSaveTpl() {
      const d = this.fdoc;
      if (!d.base && !d.rowId) return this.fdOpenSaveAs();
      const p = Object.assign(this.fdTplPayload(), { Name: d.name, Category: d.cat });
      if (d.rowId) p.ID = d.rowId; else p.Base = d.base;
      const res = await this.run('saveForm', p, d.base ? 'تم حفظ النموذج للمدرسة — سيفتح بهذا الشكل دائماً' : 'تم حفظ النموذج');
      if (res) { d.rowId = res.id || d.rowId; d.changed = !!d.base; d.dirty = false; d.baseBody = this.fdSerialize(); }
    },
    fdOpenSaveAs() { this.fdUi.menu = ''; this.fdSaveAs = { show: true, name: this.fdoc.custom ? this.fdoc.name + ' (نسخة)' : this.fdoc.name + ' — نموذج المدرسة', cat: this.fdoc.cat === 'custom' ? 'custom' : this.fdoc.cat }; },
    async fdDoSaveAs() {
      const name = String(this.fdSaveAs.name || '').trim();
      if (!name) return this.notify('اكتب اسم النموذج', 'error');
      const p = Object.assign(this.fdTplPayload(), { Name: name, Category: this.fdSaveAs.cat });
      const res = await this.run('saveForm', p, 'تم حفظ «' + name + '» في نماذج المدرسة');
      if (!res) return;
      this.fdSaveAs.show = false;
      const d = this.fdoc;
      Object.assign(d, { key: res.id, rowId: res.id, base: '', name, cat: this.fdSaveAs.cat, custom: true, changed: false, dirty: false, icon: 'fa-file-lines' });
      d.baseBody = this.fdSerialize();
    },
    /** إلغاء تعديل المدرسة على نموذج جاهز */
    fdRestore() {
      const d = this.fdoc;
      this.fdUi.menu = '';
      this.confirmAction('استعادة النص الأصلي لـ«' + d.name + '» وحذف تعديلات المدرسة عليه؟', async () => {
        if (!(await this.run('deleteForm', { id: d.rowId }, 'تمت استعادة النموذج الأصلي'))) return;
        this.fdClose(true);
        this.fmOpen(d.base, { targets: d.targets, date: d.date });
      });
    },
    /** الرجوع للنص الأصلي داخل المحرر فقط (بدون حذف شيء) */
    fdReloadOriginal() {
      const lib = this.fdLib();
      this.fdUi.menu = '';
      if (!lib) return;
      const d = this.fdoc;
      d.fields = lib.f.map(f => Object.assign({}, f));
      const ctx = this.fdCtx(this.fdTid, d.ti);
      d.fields.forEach(f => { if (d.inputs[f.k] === undefined) d.inputs[f.k] = this.fdDefault(f, ctx); });
      d.opts = Object.assign({}, FORM_OPT_DEFAULTS, { target: lib.target || 'none' }, lib.o);
      this.fdMount(lib.b);
      d.dirty = true;
      this.$nextTick(() => this.fdFit());
    },
    fdDeleteTpl() {
      const d = this.fdoc;
      this.fdUi.menu = '';
      this.confirmAction('حذف النموذج «' + d.name + '» من نماذج المدرسة؟ (المستندات المسجلة في الصادر تبقى كما هي)', async () => {
        if (await this.run('deleteForm', { id: d.rowId }, 'تم حذف النموذج')) this.fdClose(true);
      });
    },
    /** نموذج جديد فارغ من الصفر */
    fmNew() {
      const blank = { key: '', base: '', row: null, t: 'نموذج جديد', d: '', icon: 'fa-file-circle-plus', cat: 'custom', o: Object.assign({}, FORM_OPT_DEFAULTS, { num: 1 }), f: [], custom: true, changed: false,
        b: `<h2 class="f-title">عنوان النموذج</h2><p>اكتب نص النموذج هنا، واستخدم «إدراج حقل» لإضافة اسم الطالب أو المعلم أو التاريخ تلقائياً.</p>${fSigns_(FS_.p)}` };
      this.fmEnsureFonts();
      const d = fdEmpty_();
      Object.assign(d, { show: true, name: blank.t, cat: 'custom', icon: blank.icon, target: 'none', opts: blank.o, date: this.today(), custom: true, dirty: true });
      this.fdoc = d;
      this.fdUi = Object.assign({}, this.fdUi, { pane: 'page', labels: false, clean: false, overflow: false, menu: '', busy: '' });
      this.$nextTick(() => { this.fdMount(blank.b); this.fdFit(); const el = this.fdBodyEl(); if (el) { const t = el.querySelector('.f-title'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); el.focus(); } } });
      this.fdKeys();
    },

    /* ================= التصدير ================= */
    get fdCount() { return Math.max(1, this.fdoc.targets.length); },
    /** صفحات المستند (صفحة لكل طالب/معلم) */
    fdPages() {
      const d = this.fdoc, body = this.fdSerialize(), H = this.fmHeadSet;
      const tids = d.targets.length ? d.targets : [''];
      return tids.map((tid, i) => { const ctx = this.fdCtx(tid, i); return { ctx, html: formRender(body, ctx, 'print'), page: formPageHtml(d.opts, ctx, H, formRender(body, ctx, 'print')) }; });
    },
    get fdTitle() { const d = this.fdoc; return d.name + (d.targets.length === 1 ? ' - ' + this.fdTargetName : d.targets.length > 1 ? ' - ' + d.targets.length : ''); },
    /** يحتاج رقم صادر؟ يُسأل المستخدم قبل الطباعة: تسجيل في الصادر أو بدون رقم */
    fdNeedsReg() { const d = this.fdoc; return !!(d.opts.num && !d.nos.length && this.can('forms', 'e') && !this.readOnly); },
    fdExport(kind) {
      this.fdUi.menu = '';
      if (this.fdUi.busy) return;
      if (kind !== 'whats' && this.fdNeedsReg()) { this.fdAsk = { show: true, kind }; return; }
      return this.fdDoExport(kind);
    },
    async fdAskAnswer(reg) {
      const kind = this.fdAsk.kind;
      this.fdAsk.show = false;
      if (reg && !(await this.fdRegister())) return;
      return this.fdDoExport(kind);
    },
    async fdDoExport(kind) {
      if (kind === 'print') return this.fdPrint();
      if (kind === 'pdf') return this.fdPdf(false);
      if (kind === 'share') return this.fdPdf(true);
      if (kind === 'word') return this.fdWord();
      if (kind === 'whats') return this.fdWhats();
    },
    fdPrint() {
      const d = this.fdoc, pages = this.fdPages();
      preloadPrintFonts();
      openPrint(this.fdTitle, `<link rel="stylesheet" href="${FORM_FONTS_URL}"><style>${printFontCss()}${formCss(d.opts, this.fmHeadSet, 'print')}</style>`,
        `<div class="fd-doc">${pages.map(p => p.page).join('')}</div>`);
    },
    async fdFontsReady() {
      try {
        const f = (FORM_FONTS[this.fdoc.opts.font] || FORM_FONTS.amiri)[1].split(',')[0];
        await Promise.race([Promise.all([document.fonts.load('16px ' + f), document.fonts.load('bold 16px ' + f)]), new Promise(r => setTimeout(r, 2500))]);
        await fontsReady();
      } catch (e) { /* */ }
    },
    /**
     * PDF بنفس شكل الطباعة: كل صفحة يرسمها محرك المتصفح نفسه (SVG ← foreignObject) بخط مضمّن،
     * فالكلمات العربية والمحاذاة والجداول مطابقة للشاشة. لو المتصفح منع ذلك (Safari) نرجع لـ html2canvas
     * مع تصحيح اتجاه النص. الصفحة الأطول من الورقة تُقسَّم بين السطور على أكثر من ورقة.
     */
    async fdPdf(share) {
      const d = this.fdoc, pages = this.fdPages(), n = pages.length, [W, H] = formPageMm(d.opts);
      const name = fdFileName(this.fdTitle, 'pdf'), css = formCss(d.opts, this.fmHeadSet, 'pdf');
      this.fdUi.busy = 'جاري تجهيز PDF…';
      const holder = document.createElement('div');
      holder.setAttribute('dir', 'rtl');
      holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = 'position:fixed;top:0;left:-30000px;width:' + W + 'mm;background:#fff;pointer-events:none';
      holder.innerHTML = `<style>${css}</style>` + pages.map(p => `<div class="fd-doc">${p.page}</div>`).join('');
      document.body.appendChild(holder);
      let unpatch = null;
      try {
        const h2p = await loadScriptOnce(HTML2PDF_URL, 'html2pdf');
        this.fmEnsureFonts();
        await this.fdFontsReady();
        let fontCss = '';
        try { fontCss = await formFontCss_(d.opts.font); } catch (e) { /* بدون إنترنت: خطوط الجهاز */ }
        const boxes = [...holder.querySelectorAll(':scope > .fd-doc')];
        const pxW = boxes[0].getBoundingClientRect().width, pxH = pxW * H / W, pad = pxW * ((d.opts.size === 'A5' ? 7 : 10) + 4) / W;
        const scale = n > 12 ? 2 : 2.5, fmt = [Math.min(W, H), Math.max(W, H)], orient = W > H ? 'landscape' : 'portrait';
        // ملف PDF من html2pdf (jsPDF غير متاح مباشرة) بصورة بذرة أقصر من الصفحة (عرض 100 ← صفحة واحدة
        // في الرأسي والأفقي)، ثم نرسم كل صفحة كصورة بمقاس الورقة فوقها
        const seed = document.createElement('canvas');
        seed.width = 100;
        seed.height = 1;
        const pdf = await h2p().set({ margin: 0, image: { type: 'jpeg', quality: 0.9 }, jsPDF: { unit: 'mm', format: fmt, orientation: orient, compress: true } }).from(seed).toPdf().get('pdf');
        let count = 0, native = true;
        for (let i = 0; i < n; i++) {
          if (n > 1) this.fdUi.busy = 'جاري تجهيز PDF (' + (i + 1) + ' من ' + n + ')…';
          const box = boxes[i], sheet = box.querySelector('.fp-sheet'), total = Math.max(pxH, sheet.getBoundingClientRect().height);
          const s = Math.min(scale, 16000 / total);
          let full = null;
          if (native) {
            try { full = await formRaster_(fontCss + css, box.innerHTML, pxW, total, s); } catch (e) { native = false; }
          }
          if (!full) {
            if (!unpatch) { unpatch = formRtlCanvas_(); holder.insertAdjacentHTML('afterbegin', '<style>.fd-doc .fb p{text-align:right!important}</style>'); }
            full = await h2p().set({ margin: 0, html2canvas: { scale: s, backgroundColor: '#ffffff', logging: false, useCORS: true }, jsPDF: { unit: 'mm', format: fmt, orientation: orient } }).from(box).toCanvas().get('canvas');
          }
          const cuts = formCuts_(sheet, total, pxH, pad), k = full.width / pxW;
          for (let c = 0; c + 1 < cuts.length; c++) {
            const pc = document.createElement('canvas');
            pc.width = Math.round(pxW * s);
            pc.height = Math.round(pc.width * H / W);
            const g = pc.getContext('2d'), y0 = cuts[c], hh = cuts[c + 1] - y0, top = c ? pad : 0;
            g.fillStyle = '#fff';
            g.fillRect(0, 0, pc.width, pc.height);
            g.drawImage(full, 0, Math.round(y0 * k), full.width, Math.round(hh * k), 0, Math.round(top * pc.width / pxW), pc.width, Math.round(hh * pc.width / pxW));
            if (count++) pdf.addPage(fmt, orient);
            pdf.addImage(pc.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, W, H);
          }
        }
        const blob = pdf.output('blob');
        if (share) {
          const file = new File([blob], name, { type: 'application/pdf' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: this.fdTitle }); } catch (e) { /* أُلغيت المشاركة */ }
            return;
          }
        }
        this.saveBlob(blob, name);
        this.notify(count > n ? 'تم تنزيل ملف PDF (' + count + ' صفحات)' : 'تم تنزيل ملف PDF');
      } catch (e) {
        this.notify((e && e.message) || 'تعذر إنشاء ملف PDF', 'error');
      } finally {
        if (unpatch) unpatch();
        holder.remove();
        this.fdUi.busy = '';
      }
    },
    /** Word قابل للتعديل: نفس الترويسة والنص والجداول والتوقيعات */
    async fdWord() {
      const d = this.fdoc, pages = this.fdPages();
      this.fdUi.busy = 'جاري تجهيز ملف Word…';
      try {
        const H = this.fmHeadSet;
        const blob = await FormDocx.build({
          pages: pages.map(p => ({ head: d.opts.head ? formHeadData(d.opts, p.ctx, H) : null, html: p.html })),
          opts: d.opts, color: H.color, foot: d.opts.foot !== 0 ? H.foot : '', font: (FORM_FONTS[d.opts.font] || FORM_FONTS.amiri)[2], title: this.fdTitle
        });
        this.saveBlob(blob, fdFileName(this.fdTitle, 'docx'));
        this.notify('تم تنزيل ملف Word — يفتح ويُعدَّل في Microsoft Word');
      } catch (e) {
        this.notify((e && e.message) || 'تعذر إنشاء ملف Word', 'error');
      } finally { this.fdUi.busy = ''; }
    },
    /** نص المستند كرسالة واتساب (بدون التوقيعات وجزء القص) */
    fdPlain(html, ctx) {
      const b = new DOMParser().parseFromString('<body>' + html, 'text/html').body;
      b.querySelectorAll('.f-cut').forEach(c => { while (c.nextSibling) c.nextSibling.remove(); c.remove(); });
      b.querySelectorAll('.f-signs,.f-stamp').forEach(n => n.remove());
      b.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
      b.querySelectorAll('.f-title,.f-cert-title,.f-big,.f-subj').forEach(n => { n.prepend('*'); n.append('*'); });
      b.querySelectorAll('td,th').forEach(n => n.append(' | '));
      b.querySelectorAll('li').forEach((n, i) => n.prepend((i + 1) + '. '));
      b.querySelectorAll('p,div,h1,h2,h3,h4,li,tr,table').forEach(n => n.append('\n'));
      const s = ctx.school;
      const text = b.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\| *\n/g, '\n').replace(/\.{6,}/g, '…').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      return (s.name ? '*' + s.name + '*\n' : '') + text;
    },
    fdWhats() {
      const d = this.fdoc, tid = this.fdTid, ctx = this.fdCtx(tid, d.ti);
      const html = formRender(this.fdSerialize(), ctx, 'print'), text = this.fdPlain(html, ctx);
      const phone = d.target === 'student' ? ctx.student.phone : d.target === 'teacher' ? ctx.teacher.phone : '';
      const url = this.waLink(phone, text) || 'https://wa.me/?text=' + encodeURIComponent(text);
      window.open(url, '_blank');
    },
    get fdCanShare() { return !!(navigator.share && navigator.canShare && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)); },

    /* ================= سجل الصادر والوارد ================= */
    /** العام الدراسي للترقيم (نفس منطق الخادم) */
    fmYear(date) {
      const y = String(this.setting('Academic_Year', '') || '').trim();
      if (y) return y.slice(0, 20);
      const dt = new Date(String(date || this.today()).slice(0, 10) + 'T12:00:00Z'), yr = dt.getUTCFullYear();
      return dt.getUTCMonth() >= 7 ? yr + '/' + (yr + 1) : (yr - 1) + '/' + yr;
    },
    fmNextNo(kind, year) { let m = 0; (this.data.Letters || []).forEach(r => { if (r.Kind === kind && String(r.Year) === String(year)) m = Math.max(m, Number(r.No) || 0); }); return m + 1; },
    fdSubject() {
      const d = this.fdoc, s = String(d.inputs.subject || d.inputs.title || '').trim();
      return (d.name + (s ? ': ' + s : '')).slice(0, 200);
    },
    fdParty(tid, ctx) {
      const d = this.fdoc;
      if (d.target === 'student' && tid) return ('ولي أمر/ ' + (ctx.student.name || '')).slice(0, 150);
      if (d.target === 'teacher' && tid) return String(ctx.teacher.name || '').slice(0, 150);
      return formText(String(d.inputs.to || ''), ctx).slice(0, 150);
    },
    /** بيانات المستند لإعادة طباعته من السجل */
    fdSnapshot(tid) {
      const d = this.fdoc, o = {}, body = this.fdSerialize(), lib = this.fdLib();
      const def = lib ? Object.assign({}, FORM_OPT_DEFAULTS, { target: lib.target || 'none' }, lib.o) : FORM_OPT_DEFAULTS;
      Object.keys(FORM_OPT_DEFAULTS).forEach(k => { if (d.opts[k] !== def[k]) o[k] = d.opts[k]; });
      const ov = {};
      Object.keys(d.over).forEach(k => { if (k.indexOf('*|') === 0 || k.indexOf(String(tid) + '|') === 0) ov[k] = d.over[k]; });
      const snap = { in: d.inputs };
      if (Object.keys(o).length) snap.o = o;
      if (d.gOver[String(tid)]) snap.g = { [String(tid)]: d.gOver[String(tid)] };
      if (Object.keys(ov).length) snap.ov = ov;
      if (body !== d.baseBody || (!d.base && !d.rowId)) snap.b = body;
      let s = JSON.stringify(snap).replace(/</g, '\\u003c');
      if (s.length > 38000) { delete snap.b; s = JSON.stringify(snap).replace(/</g, '\\u003c'); }
      return s.length > 38000 ? '' : s;
    },
    /** تسجيل المستند في الصادر: رقم لكل صفحة */
    async fdRegister() {
      const d = this.fdoc, tids = d.targets.length ? d.targets : [''];
      const year = this.fmYear(d.date), next = this.fmNextNo('out', year);
      const formId = d.base || d.rowId || '';
      const items = tids.map((tid, i) => {
        const ctx = this.fdCtx(tid, i);
        return { No: next + i, Subject: this.fdSubject(), Party: this.fdParty(tid, ctx), Ref: tid ? (d.target === 'student' ? 'S:' : 'T:') + tid : '', Form_ID: formId, Data: this.fdSnapshot(tid) };
      });
      const res = await this.run('saveLetter', { Kind: 'out', Date: d.date, items });
      if (!res) return false;
      d.nos = (res.nos || []).slice();
      d.letterIds = (res.ids || []).slice();
      if (res.renumbered) this.notify(res.renumbered, 'error');
      else this.notify(d.nos.length > 1 ? 'سُجّلت في الصادر بالأرقام من ' + d.nos[0] + ' إلى ' + d.nos[d.nos.length - 1] : 'سُجّل في الصادر برقم ' + d.nos[0]);
      this.fdRefresh();
      return true;
    },
    get fmYears() {
      const ys = new Set((this.data.Letters || []).map(r => String(r.Year)));
      ys.add(this.fmYear(this.today()));
      return [...ys].filter(Boolean).sort().reverse();
    },
    get fmYearSel() { return this.fm.year || this.fmYear(this.today()); },
    fmLetters(kind) {
      const L = this.data.Letters || [], y = this.fmYearSel, words = nameKey(this.fm.rq).split(' ').filter(Boolean);
      return L.filter(r => r.Kind === kind && String(r.Year) === y && (!words.length || words.every(w => nameKey([r.No, r.Subject, r.Party, r.Ext_Ref, r.Notes].join(' ')).includes(w))))
        .sort((a, b) => (Number(b.No) || 0) - (Number(a.No) || 0));
    },
    fmLetterCount(kind) { const y = this.fmYearSel; return (this.data.Letters || []).filter(r => r.Kind === kind && String(r.Year) === y).length; },
    fmFmtDate(v) { return fFmtDate(v); },
    fmLetterTpl(r) { return r.Form_ID ? this.fmTpl(r.Form_ID) : null; },
    /** إعادة طباعة مستند من السجل بنفس الرقم والبيانات */
    fmReprint(r) {
      const tpl = this.fmLetterTpl(r);
      const snap = parseJson(r.Data, null);
      if (!tpl) return this.notify('النموذج الذي طُبع منه هذا المستند لم يعد موجوداً', 'error');
      const ref = String(r.Ref || ''), tid = ref.slice(2);
      this.fmOpen(tpl.key, { targets: tid ? [tid] : [], date: String(r.Date).slice(0, 10), nos: [r.No], letterIds: [r.ID], snap: snap || {} });
    },
    fmOpenReg(kind, r) {
      const y = this.fmYear(this.today());
      this.fmReg = r ? { show: true, id: r.ID, kind: r.Kind, No: r.No, Date: String(r.Date).slice(0, 10), Subject: r.Subject || '', Party: r.Party || '', Ext_Ref: r.Ext_Ref || '', Notes: r.Notes || '', err: '', year: r.Year }
        : { show: true, id: '', kind, No: this.fmNextNo(kind, y), Date: this.today(), Subject: '', Party: '', Ext_Ref: '', Notes: '', err: '', year: y };
    },
    async fmSaveReg() {
      const f = this.fmReg;
      f.err = '';
      if (!String(f.Subject).trim()) { f.err = 'اكتب الموضوع'; return; }
      const no = Number(f.No);
      if (!(Number.isInteger(no) && no >= 1)) { f.err = 'الرقم يجب أن يكون رقماً صحيحاً موجباً'; return; }
      const year = f.id ? f.year : this.fmYear(f.Date);
      if ((this.data.Letters || []).some(r => r.ID !== f.id && r.Kind === f.kind && String(r.Year) === String(year) && Number(r.No) === no)) { f.err = 'الرقم ' + no + ' مستخدم في ' + (f.kind === 'in' ? 'الوارد' : 'الصادر') + ' لهذا العام'; return; }
      const it = { No: no, Subject: f.Subject, Party: f.Party, Ext_Ref: f.Ext_Ref, Notes: f.Notes };
      const res = f.id ? await this.run('saveLetter', Object.assign({ ID: f.id, Date: f.Date }, it), 'تم حفظ التعديل')
        : await this.run('saveLetter', { Kind: f.kind, Date: f.Date, items: [it] }, f.kind === 'in' ? 'تم تسجيل الوارد' : 'تم التسجيل في الصادر');
      if (!res) return;
      if (res.renumbered) this.notify(res.renumbered, 'error');
      this.fmReg.show = false;
    },
    fmDelLetter(r) {
      this.confirmAction('حذف القيد رقم ' + r.No + ' «' + r.Subject + '» من سجل ' + (r.Kind === 'in' ? 'الوارد' : 'الصادر') + '؟', () => this.run('deleteLetter', { id: r.ID }, 'تم الحذف'));
    },
    /** طباعة دفتر الصادر أو الوارد (أو Excel بنفس الشكل) */
    fmPrintReg(kind) {
      const list = this.fmLetters(kind).slice().reverse(), e = x => this.escape(x == null ? '' : x), isIn = kind === 'in';
      if (!list.length) return this.notify('لا توجد قيود للطباعة', 'error');
      const rows = list.map(r => `<tr><td>${e(r.No)}</td><td>${e(fFmtDate(r.Date))}</td>${isIn ? `<td>${e(r.Ext_Ref)}</td>` : ''}<td class="left">${e(r.Subject)}</td><td class="left">${e(r.Party)}</td><td class="left">${e(r.Notes)}</td></tr>`).join('');
      this.printHtml('سجل ' + (isIn ? 'الوارد' : 'الصادر') + ' ' + this.fmYearSel, this.printHeader('سجل ' + (isIn ? 'الوارد' : 'الصادر') + ' — العام الدراسي ' + this.fmYearSel) +
        `<table><tr><th style="width:8%">الرقم</th><th style="width:12%">التاريخ</th>${isIn ? '<th style="width:12%">رقم الجهة</th>' : ''}<th>الموضوع</th><th style="width:20%">${isIn ? 'الوارد من' : 'الجهة / صاحب الشأن'}</th><th style="width:16%">ملاحظات</th></tr>${rows}</table>
        <div class="sign"><span>المختص: ............</span><span>${this.principalSign()}</span></div>`, true);
    },

    /* ================= الترويسة والتوقيعات (المدير) ================= */
    fmOpenHead() {
      const h = parseJson(this.setting('Form_Head', ''), {}) || {};
      this.fmHead = {
        show: true, style: h.style || 'official', color: h.color || '#0f172a', lines: (Array.isArray(h.lines) ? h.lines : []).join('\n'), foot: h.foot || '',
        logo: this.setting('School_Logo', '') || '', vice: this.setting('Vice_Principal', '') || '', address: this.setting('School_Address', '') || '', busy: false,
        // المعاينة بعرض الورقة الحقيقي (190mm) مصغّرة لتناسب النافذة
        pz: Math.min(0.8, (Math.min(window.innerWidth, 576) - (window.innerWidth < 640 ? 52 : 74)) / (190 * FD_MM))
      };
    },
    get fmAutoLines() { return formAutoLines(this.fmSchoolCtx()); },
    /** معاينة الترويسة بالإعدادات قبل الحفظ */
    get fmHeadPreview() {
      const f = this.fmHead;
      if (!f.show) return '';
      const ctx = { school: Object.assign(this.fmSchoolCtx(), { vice: f.vice, address: f.address }), doc: { no: '15', date: this.today() } };
      const H = { style: f.style, color: f.color, logo: f.logo, lines: String(f.lines || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 5) };
      const o = Object.assign({}, FORM_OPT_DEFAULTS, { num: 1 });
      const foot = f.foot || (f.address ? 'العنوان: ' + f.address + (ctx.school.phone ? ' — ت: ' + ctx.school.phone : '') : '');
      return `<style>${formCss(o, H, 'screen').replace(/\.fd-doc \.fp-sheet\{[^}]*\}/, '')}</style><div class="fd-doc" style="--acc:${f.color};width:190mm;zoom:${f.pz || 0.6}">${formHeadHtml(o, ctx, H)}<div style="height:6mm"></div>${foot ? `<div class="ff">${fEsc(foot)}</div>` : ''}</div>`;
    },
    /** الشعار: يُصغّر على الجهاز (الحد ~120 كيلوبايت) */
    async fmLogoFile(ev) {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) return this.notify('اختر صورة (PNG أو JPG)', 'error');
      this.fmHead.busy = true;
      try {
        const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('تعذرت قراءة الصورة')); r.readAsDataURL(file); });
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('صيغة الصورة غير مدعومة')); i.src = url; });
        const max = (window.SchoolEngine && SchoolEngine.LOGO_MAX) || 160000;
        let out = '';
        for (const side of [420, 320, 240, 180, 130]) {
          const k = Math.min(1, side / Math.max(img.width, img.height)), cw = Math.max(1, Math.round(img.width * k)), ch = Math.max(1, Math.round(img.height * k));
          const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
          const g = cv.getContext('2d');
          g.drawImage(img, 0, 0, cw, ch);
          out = cv.toDataURL('image/png');
          if (out.length > max) { const wb = cv.toDataURL('image/webp', 0.92); if (/^data:image\/webp/.test(wb) && wb.length < out.length) out = wb; }
          if (out.length > max) {
            const c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
            const g2 = c2.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, cw, ch); g2.drawImage(img, 0, 0, cw, ch);
            out = c2.toDataURL('image/jpeg', 0.88);
          }
          if (out.length <= max) break;
        }
        if (out.length > max) throw new Error('الصورة كبيرة جداً — جرّب صورة أبسط');
        this.fmHead.logo = out;
      } catch (e) { this.notify((e && e.message) || 'تعذر تحميل الشعار', 'error'); } finally { this.fmHead.busy = false; }
    },
    async fmSaveHead() {
      const f = this.fmHead;
      const head = { style: f.style, color: f.color, lines: String(f.lines || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 5), foot: String(f.foot || '').trim() };
      if (await this.run('saveSettings', { values: { Form_Head: JSON.stringify(head), School_Logo: f.logo || '', Vice_Principal: String(f.vice || '').trim(), School_Address: String(f.address || '').trim() } }, 'تم حفظ الترويسة والتوقيعات')) {
        this.fmHead.show = false;
        if (this.fdoc.show) this.fdRefresh();
      }
    }
  };
}
