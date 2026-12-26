/**
 * يولّد متغيرات ألوان الثيم (الفاتح والداكن) داخل tailwind.src.css بين العلامتين @theme:start / @theme:end.
 * كل لون Tailwind مستخدم (bg-slate-50، text-indigo-600 …) يقرأ من متغير CSS، فيتغير التطبيق كله مع الثيم
 * بدون تعديل أي كلاس في الصفحات:
 *   --fg-*  للنص والحدود والحلقات (في الداكن تنعكس الدرجات: الأغمق يصبح الأفتح)
 *   --bg-*  للخلفيات والتدرجات (في الداكن: الدرجات الفاتحة تصبح ظلالاً ملونة هادئة، والمشبعة تبقى كما هي)
 * التشغيل: node scripts/theme.js (ضمن npm run build:css)
 */
const fs = require('fs');
const path = require('path');
const tw = require('tailwindcss/colors');

const FAMS = ['slate', 'indigo', 'emerald', 'amber', 'rose', 'sky', 'violet', 'fuchsia', 'teal', 'pink', 'orange'];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const hex = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));   // من a نحو b بنسبة t
const trip = c => c.join(' ');

// ===== الفاتح: ألوان Tailwind كما هي، مع نص ثانوي أوضح: slate-400 كان تباينه 2.6 فقط على الأبيض (الآن 4.5)
const LIGHT_FG = { slate: { 400: '#647083', 500: '#536074' } };
// ===== الداكن
const SURFACE = hex('#121a2b');          // البطاقات (bg-white)
const DARK_SLATE_BG = {                  // خلفيات محايدة: من الأفتح للأغمق
  50: '#172135', 100: '#1c273b', 200: '#263247', 300: '#344158', 400: '#4a5870', 500: '#64748b',
  600: '#53627a', 700: '#3b4960', 800: '#243047', 900: '#0d1322', 950: '#070b14'
};
const DARK_SLATE_FG = {                  // نصوص وحدود محايدة (معكوسة)
  50: '#141d2f', 100: '#1e283b', 200: '#2a354b', 300: '#3c4860', 400: '#7f8ca3', 500: '#94a1b5',
  600: '#aab5c6', 700: '#c3ccd9', 800: '#dbe2eb', 900: '#edf1f7', 950: '#f8fafc'
};
const TINT = { 50: .12, 100: .18, 200: .28, 300: .42 };   // خلفيات ملونة فاتحة ← ظل ملون فوق السطح الداكن

function light() {
  const out = [];
  for (const f of FAMS) for (const s of SHADES) {
    const base = hex(tw[f][s]);
    const fg = (LIGHT_FG[f] && LIGHT_FG[f][s]) ? hex(LIGHT_FG[f][s]) : base;
    out.push(`--fg-${f}-${s}:${trip(fg)}`, `--bg-${f}-${s}:${trip(base)}`);
  }
  return out;
}
function dark() {
  const out = [];
  for (const f of FAMS) for (const s of SHADES) {
    let fg, bg;
    if (f === 'slate') { fg = hex(DARK_SLATE_FG[s]); bg = hex(DARK_SLATE_BG[s]); }
    else {
      const c = k => hex(tw[f][k]);
      // نص: 600 ← 400 ، 700 ← 300 ... (أفتح كلما كان أغمق في الفاتح)، والحدود الفاتحة تصبح حدوداً ملونة هادئة
      fg = { 50: mix(SURFACE, c(500), .10), 100: mix(SURFACE, c(500), .22), 200: mix(SURFACE, c(500), .34), 300: mix(SURFACE, c(400), .5),
        400: c(400), 500: c(400), 600: c(400), 700: c(300), 800: c(200), 900: c(100), 950: c(50) }[s];
      bg = s <= 300 ? mix(SURFACE, c(500), TINT[s]) : s === 400 ? mix(c(400), c(500), .5) : c(s);
    }
    out.push(`--fg-${f}-${s}:${trip(fg)}`, `--bg-${f}-${s}:${trip(bg)}`);
  }
  return out;
}
// العناصر ذات الخلفية المشبعة (أزرار ملونة، بطاقات متدرجة، شريط التراجع…) تبقى ألوانها الداخلية كما في الفاتح
function keepSelectors() {
  const sel = [];
  for (const f of FAMS) {
    const from = f === 'slate' ? 600 : 500;
    for (const s of SHADES) if (s >= from) sel.push(`[class*="bg-${f}-${s}"]:not([class*="hover:bg-${f}-${s}"]):not([class*="bg-${f}-${s}/"])`);
    for (const s of SHADES) if (s >= 400) sel.push(`[class*="from-${f}-${s}"]`);
  }
  return sel;
}

const L = light(), D = dark();
const css = [
  '/* @theme:start — مولَّد تلقائياً من scripts/theme.js، لا تعدّله يدوياً */',
  `:root{--bg-white:255 255 255;${L.join(';')}}`,
  `html.dark{--bg-white:${trip(SURFACE)};${D.join(';')}}`,
  `html.dark :is(${keepSelectors().join(',')}){--bg-white:255 255 255;${L.join(';')}}`,
  '/* @theme:end */'
].join('\n');

const file = path.join(__dirname, '..', 'tailwind.src.css');
const src = fs.readFileSync(file, 'utf8');
const re = /\/\* @theme:start[\s\S]*?@theme:end \*\//;
if (!re.test(src)) throw new Error('markers @theme:start/@theme:end not found in tailwind.src.css');
fs.writeFileSync(file, src.replace(re, css));
console.log('theme vars:', L.length, 'light,', D.length, 'dark');
