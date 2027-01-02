// بعد إضافة أي كلاس Tailwind جديد في index.html أو app.js شغّل: npm run build:css
// الألوان تقرأ من متغيرات CSS (يولّدها scripts/theme.js) حتى يعمل الوضع الداكن على كل الصفحات بدون تعديل الكلاسات:
// النص والحدود من --fg-*، والخلفيات والتدرجات من --bg-*.
const FAMS = ['slate', 'indigo', 'emerald', 'amber', 'rose', 'sky', 'violet', 'fuchsia', 'teal', 'pink', 'orange'];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const pal = p => Object.fromEntries(FAMS.map(f => [f, Object.fromEntries(SHADES.map(s => [s, `rgb(var(--${p}-${f}-${s}) / <alpha-value>)`]))]));
const surface = 'rgb(var(--bg-white) / <alpha-value>)';

module.exports = {
  content: ['./index.html', './app.js', './tools.js', './control.js', './ux.js', './forms.js', './saas.js', './checkin.js', './printxlsx.js'],
  theme: {
    extend: {
      colors: pal('fg'),
      // الحد الافتراضي (border بدون لون) من رمز الحدود حتى يتبع الثيم
      borderColor: { DEFAULT: 'rgb(var(--line) / <alpha-value>)' },
      backgroundColor: Object.assign(pal('bg'), { white: surface }),
      gradientColorStops: Object.assign(pal('bg'), { white: surface }),
      // النص الصغير بارتفاع سطر مريح للعربي (كان 16px)
      fontSize: { xs: ['0.75rem', { lineHeight: '1.125rem' }] },
      fontFamily: { sans: ['"Readex Pro"', '"Segoe UI"', 'Tahoma', 'system-ui', 'sans-serif'] },
      // خط Readex Pro متغير الوزن (160–700): العريض 500 والأعرض 700 بدل الثقيل 900
      fontWeight: { medium: '500', semibold: '600', bold: '500', extrabold: '650', black: '700' },
      boxShadow: {
        sm: '0 1px 2px 0 rgb(var(--shadow) / 0.05)',
        DEFAULT: '0 1px 3px 0 rgb(var(--shadow) / 0.08), 0 1px 2px -1px rgb(var(--shadow) / 0.06)',
        md: '0 4px 10px -2px rgb(var(--shadow) / 0.08), 0 2px 4px -2px rgb(var(--shadow) / 0.05)',
        lg: '0 12px 20px -6px rgb(var(--shadow) / 0.1), 0 4px 8px -4px rgb(var(--shadow) / 0.05)',
        xl: '0 20px 28px -8px rgb(var(--shadow) / 0.12), 0 8px 12px -6px rgb(var(--shadow) / 0.06)',
        '2xl': '0 28px 56px -14px rgb(var(--shadow) / 0.25)'
      }
    }
  }
};
