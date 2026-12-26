/**
 * تجهيز ملفات نسخة الكمبيوتر قبل التشغيل أو البناء:
 *  - app/content: ملفات التطبيق نفسها (نفس قائمة PRECACHE في sw.js التي يستخدمها الموقع).
 *  - app/vendor: المكتبات التي يحمّلها الموقع من الإنترنت (Alpine, Font Awesome, Firebase, ExcelJS...)
 *    بنفس مساراتها على الـ CDN، فيعمل البرنامج من أول تشغيل بدون إنترنت.
 *  - app/vendor/gfonts: خطوط Amiri و Cairo لنماذج الكنترول المطبوعة بدل Google Fonts.
 *  - app/build.json: نسخة المحتوى ووقت البناء وما تم تضمينه.
 * التشغيل: npm run prepare-app (يُستدعى تلقائياً من start و dist).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DESKTOP = path.join(__dirname, '..');
const ROOT = path.join(DESKTOP, '..');
const OUT = path.join(DESKTOP, 'app');
const NM = path.join(DESKTOP, 'node_modules');
const { CDN, isTextFile } = require('../lib/cdn');

const warnings = [];
const warn = m => { warnings.push(m); console.warn('⚠ ' + m); };

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copy(src, dst) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) { const s = path.join(src, f), d = path.join(dst, f); if (fs.statSync(s).isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
const pkgVersion = name => { try { return JSON.parse(fs.readFileSync(path.join(NM, name, 'package.json'), 'utf8')).version; } catch (e) { return ''; } };

/* ---------- 1) ملفات التطبيق ---------- */
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const cacheName = (/CACHE_NAME\s*=\s*'([^']+)'/.exec(sw) || [])[1] || '';
const precache = JSON.parse(((/PRECACHE\s*=\s*(\[[^\]]*\])/.exec(sw) || [])[1] || '[]').replace(/'/g, '"'));
const files = [...new Set(precache.map(f => f.replace(/^\.\//, '')).filter(f => f && !f.endsWith('/')).concat('sw.js'))];
if (!files.includes('index.html')) throw new Error('sw.js PRECACHE لا يحتوي index.html');

rmrf(OUT);
for (const f of files) {
  const src = path.join(ROOT, f);
  if (!fs.existsSync(src)) { warn('ملف غير موجود في المشروع: ' + f); continue; }
  copy(src, path.join(OUT, 'content', f));
}

/* ---------- 2) المكتبات من الـ CDN ---------- */
const text = files.filter(isTextFile).filter(f => fs.existsSync(path.join(ROOT, f))).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const vendored = [];
const vend = (src, rel) => { if (!fs.existsSync(src)) return warn('مكتبة غير موجودة: ' + src), false; copy(src, path.join(OUT, 'vendor', rel)); vendored.push(rel); return true; };

// jsDelivr: https://cdn.jsdelivr.net/npm/<pkg>@<ver>/<file>
for (const m of text.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[\w.-]+\/)?[\w.-]+)@([\w.-]+)\/([\w./-]+)/g)) {
  const [, pkg, ver, file] = m;
  if (pkgVersion(pkg) !== ver) { warn(`${pkg}@${ver} مطلوب والمثبت ${pkgVersion(pkg) || 'لا شيء'} — سيُحمَّل من الإنترنت عند الحاجة`); continue; }
  vend(path.join(NM, pkg, file), `npm/${pkg}@${ver}/${file}`);
}
// cdnjs: https://cdnjs.cloudflare.com/ajax/libs/<lib>/<ver>/<file>
const CDNJS = {
  'font-awesome': { pkg: '@fortawesome/fontawesome-free', file: f => f, extra: ['webfonts'] },
  xlsx: { pkg: 'xlsx', file: f => 'dist/' + f }
};
for (const m of text.matchAll(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/([\w.-]+)\/([\w.-]+)\/([\w./-]+)/g)) {
  const [, lib, ver, file] = m, map = CDNJS[lib];
  if (!map) { warn('مكتبة cdnjs غير معروفة: ' + lib); continue; }
  if (pkgVersion(map.pkg) !== ver) { warn(`${lib}@${ver} مطلوب والمثبت ${pkgVersion(map.pkg) || 'لا شيء'}`); continue; }
  if (vend(path.join(NM, map.pkg, map.file(file)), `cdnjs/${lib}/${ver}/${file}`))
    (map.extra || []).forEach(d => { copyDir(path.join(NM, map.pkg, d), path.join(OUT, 'vendor', 'cdnjs', lib, ver, d)); vendored.push(`cdnjs/${lib}/${ver}/${d}/`); });
}
// Firebase compat: الرابط يُبنى في app.js من FB_VERSION وأسماء الوحدات
const fbVer = (/FB_VERSION\s*=\s*'([\w.-]+)'/.exec(text) || [])[1];
const fbMods = ((/FB_SCRIPTS\s*=\s*\[([^\]]*)\]/.exec(text) || [])[1] || '').match(/[\w-]+/g) || [];
if (fbVer && pkgVersion('firebase') === fbVer) fbMods.forEach(m => vend(path.join(NM, 'firebase', `firebase-${m}-compat.js`), `firebasejs/${fbVer}/firebase-${m}-compat.js`));
else warn(`Firebase ${fbVer || '?'} مطلوب والمثبت ${pkgVersion('firebase') || 'لا شيء'}`);

// Google Fonts (css2) ← @fontsource بنفس أسماء الخطوط والأوزان
const gfonts = {};
for (const m of text.matchAll(/https:\/\/fonts\.googleapis\.com\/css2\?([^"'\s)]+)/g)) {
  const query = m[1].replace(/&amp;/g, '&');
  const fams = [...query.matchAll(/family=([^&:]+)(?::wght@([\d;]+))?/g)];
  let css = '';
  for (const [, famRaw, weights] of fams) {
    const fam = decodeURIComponent(famRaw.replace(/\+/g, ' '));
    const pkg = '@fontsource/' + fam.toLowerCase().replace(/\s+/g, '-');
    if (!pkgVersion(pkg)) { warn('خط غير مضمّن: ' + fam); continue; }
    for (const w of (weights || '400').split(';')) {
      const cssFile = path.join(NM, pkg, w + '.css');
      if (!fs.existsSync(cssFile)) { warn(`وزن غير موجود: ${fam} ${w}`); continue; }
      const block = fs.readFileSync(cssFile, 'utf8');
      // ملفات woff2 بجوار الـ CSS (vendor/gfonts/files)
      for (const f of block.matchAll(/url\(\.\/files\/([\w.-]+\.woff2)\)/g)) vend(path.join(NM, pkg, 'files', f[1]), 'gfonts/files/' + f[1]);
      css += block.replace(/url\(\.\/files\/([\w.-]+\.woff2)\) format\(woff2\)/g, "url(./files/$1) format('woff2')") + '\n';
    }
  }
  const name = 'css2-' + crypto.createHash('sha1').update(query).digest('hex').slice(0, 10) + '.css';
  fs.mkdirSync(path.join(OUT, 'vendor', 'gfonts'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'vendor', 'gfonts', name), css);
  gfonts[decodeURIComponent(query)] = name;
}

/* ---------- 3) بيانات البناء ---------- */
const build = {
  contentVersion: cacheName,
  builtAt: new Date().toISOString(),
  files,
  gfonts,
  vendored: vendored.length,
  cdn: CDN.map(([from, to]) => ({ from, to })),
  warnings
};
fs.writeFileSync(path.join(OUT, 'build.json'), JSON.stringify(build, null, 2));
// أيقونة البرنامج (ويندوز يحوّلها electron-builder لـ ico)
copy(path.join(ROOT, 'icon-512.png'), path.join(DESKTOP, 'build', 'icon.png'));
console.log(`✔ app/content: ${files.length} ملف (${cacheName}) — app/vendor: ${vendored.length} — خطوط: ${Object.keys(gfonts).length}${warnings.length ? ' — تنبيهات: ' + warnings.length : ''}`);
if (process.env.STRICT_VENDOR && warnings.length) process.exit(1);
