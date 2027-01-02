/**
 * تحويل أي ورقة طباعة إلى شيت Excel بنفس التصميم والبيانات (وليس الشيت العام).
 * يرسم HTML الطباعة في مكان مخفي، ثم يحوّل تخطيطه إلى خلايا:
 * العناوين والنصوص = صفوف مدمجة بنفس الخط والحجم واللون والخلفية والمحاذاة،
 * الجداول = خلايا بحدود وألوان وعرض أعمدة الطباعة (مع الدمج colspan/rowspan)،
 * العناصر المتجاورة (flex / grid) = متجاورة في الشيت، وفواصل الصفحات = فواصل صفحات Excel.
 */
'use strict';

const PX_ = { STYLE: 1, SCRIPT: 1, LINK: 1, META: 1, IMG: 1, SVG: 1, CANVAS: 1, BR: 1, HR: 1, svg: 1 };

/** رمز اللون ARGB من rgb()/rgba(); null للشفاف */
function pxArgb_(c) {
  const m = /rgba?\(([^)]+)\)/.exec(c || '');
  if (!m) return null;
  const p = m[1].split(',').map(x => parseFloat(x));
  if (p.length > 3 && p[3] === 0) return null;
  const a = p.length > 3 ? p[3] : 1;
  // مزج الشفافية مع الأبيض (Excel لا يدعم الشفافية)
  const mix = v => Math.round(v * a + 255 * (1 - a));
  return 'FF' + [mix(p[0]), mix(p[1]), mix(p[2])].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function printToXlsx(title, head, body) {
  const ExcelJS = await loadScriptOnce(EXCELJS_URL, 'ExcelJS');
  const pageCss = (head.match(/@page\s*\{[^}]*\}/g) || []).join('');
  const landscape = /landscape/.test(pageCss);
  const css = head.replace(/<link[^>]*>/g, '').replace(/@page\s*\{[^}]*\}/g, '').replace(/(^|[{};,\s>])(?:html\s*,\s*)?body(?=\s*[{,])/g, '$1.pr-body');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:0;left:-30000px;width:' + (landscape ? 1080 : 760) + 'px;visibility:hidden;pointer-events:none;z-index:-1';
  const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  root.innerHTML = css + '<div class="pr-body" dir="rtl" lang="ar">' + body + '</div>';
  document.body.appendChild(host);
  try {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const sheetName = String(title).replace(/[\[\]:*?\/\\]/g, '-').slice(0, 31) || 'ورقة';
    const ws = wb.addWorksheet(sheetName, {
      views: [{ rightToLeft: true, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } }
    });
    layoutToSheet_(root.querySelector('.pr-body'), ws);
    const buf = await wb.xlsx.writeBuffer();
    return { blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name: String(title).replace(/[\\/:*?"<>|]/g, '-') + '.xlsx' };
  } finally { host.remove(); }
}

function layoutToSheet_(rootEl, ws) {
  const cs = el => getComputedStyle(el);
  const shown = el => cs(el).display !== 'none';
  const kids = el => [...el.children].filter(k => !PX_[k.tagName.toUpperCase()] && shown(k));
  const isTable = el => el.tagName === 'TABLE';
  const blockTags = 'table,div,p,h1,h2,h3,h4,h5,tr,ul,ol,li,section';
  const isInline = el => /^inline/.test(cs(el).display) && !el.querySelector(blockTags);
  const isLeaf = el => !isTable(el) && kids(el).every(isInline);
  const gridCols = el => { const s = cs(el); if (s.display !== 'grid') return 0; const n = s.gridTemplateColumns.split(' ').filter(x => x && x !== 'none').length; return n > 1 ? n : 0; };
  const isRow = el => { const s = cs(el); return /flex/.test(s.display) && !/column/.test(s.flexDirection) && kids(el).length > 1; };
  const tableCols = t => { let m = 0; [...t.rows].forEach(r => { let c = 0; [...r.cells].forEach(td => { c += td.colSpan || 1; }); m = Math.max(m, c); }); return m || 1; };
  // innerText يتجاهل المحتوى المخفي (المضيف visibility:hidden)، فنبني النص يدوياً مع سطر جديد لكل عنصر كتلي و<br>
  const textOf = el => {
    let out = '';
    const walk = n => {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { out += '\n'; return; }
      if (PX_[n.tagName]) return;
      const d = getComputedStyle(n).display;
      if (d === 'none') return;
      const blk = n !== el && !/^inline/.test(d);
      if (blk) out += '\n';
      for (const c of n.childNodes) walk(c);
      if (blk) out += '\n';
    };
    walk(el);
    return out.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  };

  // عرض العنصر بالأعمدة
  const measure = el => {
    if (isTable(el)) return tableCols(el);
    if (isLeaf(el)) return 1;
    const k = kids(el);
    if (!k.length) return 1;
    const g = gridCols(el);
    if (g) return g * Math.max(...k.map(measure)) + (g - 1);
    if (isRow(el)) return k.reduce((a, x) => a + measure(x), 0) + k.length - 1;
    return Math.max(1, ...k.map(measure));
  };

  const colW = {};      // عرض كل عمود (بوحدات Excel)
  const gapCols = {};   // أعمدة الفواصل بين العناصر المتجاورة
  const setW = (c, w) => { colW[c] = Math.max(colW[c] || 0, w); };
  const pt = px => Math.round(parseFloat(px || 12) * 0.75 * 10) / 10;

  const styleCell = (cell, el, opt) => {
    const s = cs(el);
    const fill = pxArgb_(s.backgroundColor) || (opt && opt.fill);
    const bold = (parseInt(s.fontWeight, 10) || 400) >= 600;
    const color = pxArgb_(s.color);
    cell.font = { name: 'Arial', size: Math.max(8, Math.min(28, pt(s.fontSize))), bold, color: color && color !== 'FF000000' ? { argb: color } : undefined };
    if (fill && fill !== 'FFFFFFFF') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    const ta = s.textAlign;
    cell.alignment = { horizontal: ta === 'center' ? 'center' : ta === 'left' ? 'left' : ta === 'right' || ta === 'start' ? 'right' : 'right', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    return s;
  };
  const value = t => (/^-?\d{1,7}(\.\d+)?$/.test(t) ? Number(t) : t);
  const merge = (r1, c1, r2, c2) => { if (r2 > r1 || c2 > c1) { try { ws.mergeCells(r1, c1, r2, c2); } catch (e) { /* تداخل نادر: تُترك بدون دمج */ } } };

  /** نص في صف مدمج على عرض w — يرجع عدد الصفوف */
  const placeText = (el, r, c, w) => {
    const t = textOf(el);
    if (!t) return 0;
    const cell = ws.getCell(r, c);
    cell.value = value(t);
    const s = styleCell(cell, el);
    merge(r, c, r, c + w - 1);
    const lines = t.split('\n').length, size = pt(s.fontSize);
    ws.getRow(r).height = Math.max(ws.getRow(r).height || 0, Math.max(16, size * 1.5) * Math.min(lines, 6));
    return 1;
  };

  const placeTable = (t, r, c) => {
    const occ = {};
    let ri = 0;
    [...t.rows].forEach(tr => {
      if (cs(tr).display === 'none') return;
      let ci = 0;
      let maxH = 0;
      [...tr.cells].forEach(td => {
        while (occ[ri + ':' + ci]) ci++;
        const cspan = td.colSpan || 1, rspan = td.rowSpan || 1;
        for (let a = 0; a < rspan; a++) for (let b = 0; b < cspan; b++) occ[(ri + a) + ':' + (ci + b)] = 1;
        const R = r + ri, C = c + ci;
        const cell = ws.getCell(R, C);
        const t2 = textOf(td);
        cell.value = t2 === '' ? null : value(t2);
        const s = styleCell(cell, td, { fill: pxArgb_(cs(tr).backgroundColor) });
        const side = k => { const w = parseFloat(s['border' + k + 'Width']) || 0; if (!w || s['border' + k + 'Style'] === 'none') return undefined; return { style: w >= 2 ? 'medium' : 'thin', color: { argb: pxArgb_(s['border' + k + 'Color']) || 'FF000000' } }; };
        cell.border = { top: side('Top'), bottom: side('Bottom'), right: side('Right'), left: side('Left') };
        if (cspan === 1) setW(C, Math.max(4, td.getBoundingClientRect().width / 6.6));
        merge(R, C, R + rspan - 1, C + cspan - 1);
        // نفس الحدود لكل خلايا الدمج
        for (let a = 0; a < rspan; a++) for (let b = 0; b < cspan; b++) if (a || b) ws.getCell(R + a, C + b).border = cell.border;
        maxH = Math.max(maxH, td.getBoundingClientRect().height);
        ci += cspan;
      });
      ws.getRow(r + ri).height = Math.max(ws.getRow(r + ri).height || 0, Math.min(120, Math.max(15, maxH * 0.75)));
      ri++;
    });
    return Math.max(ri, occ ? Math.max(ri, ...Object.keys(occ).map(k => +k.split(':')[0] + 1)) : ri);
  };

  /** يضع العنصر من الصف r والعمود c بعرض w — يرجع عدد الصفوف المستخدمة */
  const place = (el, r, c, w) => {
    let h;
    if (isTable(el)) h = placeTable(el, r, c);
    else if (isLeaf(el)) h = placeText(el, r, c, w);
    else {
      const k = kids(el);
      const g = gridCols(el);
      if (g || isRow(el)) {
        // عناصر متجاورة: كل عنصر بعرضه، والفائض يوزَّع على النصوص
        const rows = g ? Array.from({ length: Math.ceil(k.length / g) }, (_, i) => k.slice(i * g, i * g + g)) : [k];
        h = 0;
        rows.forEach(line => {
          const ms = line.map(measure);
          const slots = g ? g : line.length;
          let extra = w - (ms.reduce((a, b) => a + b, 0) + slots - 1);
          const widths = ms.slice();
          if (extra > 0) {
            const leaves = line.map((x, i) => (isTable(x) ? -1 : i)).filter(i => i >= 0);
            const tgt = leaves.length ? leaves : line.map((_, i) => i);
            tgt.forEach((i, j) => { const add = Math.floor(extra / tgt.length) + (j < extra % tgt.length ? 1 : 0); widths[i] += add; });
          }
          let x = c, lh = 0;
          line.forEach((child, i) => {
            lh = Math.max(lh, place(child, r + h, x, widths[i]));
            x += widths[i];
            if (i < line.length - 1) { gapCols[x] = 1; x++; }
          });
          h += lh + (g && lh ? 1 : 0);
        });
      } else {
        h = 0;
        // نصوص مباشرة داخل عنصر به عناصر كتلية
        [...el.childNodes].forEach(n => {
          if (n.nodeType === 3) {
            const t = n.textContent.replace(/\s+/g, ' ').trim();
            if (t) { const cell = ws.getCell(r + h, c); cell.value = t; styleCell(cell, el); merge(r + h, c, r + h, c + w - 1); h++; }
          } else if (n.nodeType === 1 && !PX_[n.tagName.toUpperCase()] && shown(n)) {
            const used = place(n, r + h, c, w);
            const s = cs(n);
            // مسافة بسيطة بعد الجداول والكتل ذات الهامش
            h += used + (used && (isTable(n) || parseFloat(s.marginBottom) >= 8) ? 1 : 0);
          }
        });
      }
    }
    const s = cs(el);
    if (h && /always|page/.test(s.breakAfter + ' ' + s.pageBreakAfter) && el !== rootEl) { ws.getRow(r + h - 1).addPageBreak(); }
    return h;
  };

  const W = Math.max(4, measure(rootEl));
  place(rootEl, 1, 1, W);
  for (let c = 1; c <= W; c++) ws.getColumn(c).width = gapCols[c] && !colW[c] ? 2.5 : Math.min(60, Math.round((colW[c] || 12) * 10) / 10);
}

/* ---- معاينة أي ملف Excel قبل تنزيله (حتى لو لا توجد بيانات) ---- */
/** رسم شيت ExcelJS كجدول HTML بألوانه الأصلية: الخلفية، الخط (حجم/لون/عريض)، الحدود، المحاذاة، الدمج، عرض الأعمدة وارتفاع الصفوف */
const XP_THEME_ = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
function xpColor_(c) {
  if (!c) return '';
  if (c.argb) { const v = String(c.argb); return '#' + (v.length === 8 ? v.slice(2) : v); }
  if (c.theme !== undefined && XP_THEME_[c.theme]) return '#' + XP_THEME_[c.theme];
  return '';
}
function xpSheetHtml_(ws) {
  const esc = t => String(t).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  const rows = ws.rowCount, cols = ws.columnCount;
  if (!rows || !cols) return '<p class="xp-e">الورقة فارغة</p>';
  // الدمج: الخلية الأولى تأخذ rowspan/colspan والباقي يُخفى
  const span = {}, hide = {};
  Object.values((ws._merges) || {}).forEach(m => {
    const r = m.model || m; if (!r || !r.top) return;
    span[r.top + ':' + r.left] = [r.bottom - r.top + 1, r.right - r.left + 1];
    for (let y = r.top; y <= r.bottom; y++) for (let x = r.left; x <= r.right; x++) if (y !== r.top || x !== r.left) hide[y + ':' + x] = 1;
  });
  const bd = b => { if (!b || !b.style) return ''; const w = /medium|double/.test(b.style) ? 2 : /thick/.test(b.style) ? 3 : 1; return w + 'px ' + (/dash|dot/.test(b.style) ? 'dashed' : 'solid') + ' ' + (xpColor_(b.color) || '#000'); };
  let h = '<table class="xp-x"><colgroup>';
  for (let x = 1; x <= cols; x++) { const w = ws.getColumn(x).width || 9; h += '<col style="width:' + Math.round(w * 7 + 5) + 'px">'; }
  h += '</colgroup>';
  for (let y = 1; y <= rows; y++) {
    const row = ws.getRow(y);
    h += '<tr' + (row.height ? ' style="height:' + Math.round(row.height * 1.33) + 'px"' : '') + '>';
    for (let x = 1; x <= cols; x++) {
      if (hide[y + ':' + x]) continue;
      const c = row.getCell(x), st = [], f = c.font || {}, fill = c.fill, al = c.alignment || {}, b = c.border || {};
      if (fill && fill.type === 'pattern' && fill.pattern !== 'none') { const bg = xpColor_(fill.fgColor) || xpColor_(fill.bgColor); if (bg) st.push('background:' + bg); }
      if (f.bold) st.push('font-weight:800'); if (f.italic) st.push('font-style:italic');
      if (f.size) st.push('font-size:' + Math.round(f.size * 1.33) + 'px');
      const fc = xpColor_(f.color); if (fc) st.push('color:' + fc);
      if (al.horizontal) st.push('text-align:' + ({ left: 'left', right: 'right', center: 'center', centerContinuous: 'center' }[al.horizontal] || 'center'));
      if (al.vertical) st.push('vertical-align:' + ({ top: 'top', middle: 'middle', bottom: 'bottom' }[al.vertical] || 'middle'));
      if (al.wrapText) st.push('white-space:pre-wrap');
      ['top', 'bottom', 'left', 'right'].forEach(k => { const v = bd(b[k]); if (v) st.push('border-' + k + ':' + v); });
      let v = c.value;
      if (v && typeof v === 'object') v = v.richText ? v.richText.map(t => t.text).join('') : v.result !== undefined ? v.result : v.text !== undefined ? v.text : v instanceof Date ? v.toISOString().slice(0, 10) : '';
      const sp = span[y + ':' + x];
      h += '<td' + (sp ? (sp[0] > 1 ? ' rowspan="' + sp[0] + '"' : '') + (sp[1] > 1 ? ' colspan="' + sp[1] + '"' : '') : '') + (st.length ? ' style="' + st.join(';') + '"' : '') + '>' + (v === null || v === undefined ? '' : esc(v)) + '</td>';
    }
    h += '</tr>';
  }
  return h + '</table>';
}

/** الملف نفسه خارج بيانات Alpine (حتى لا يُغلَّف في Proxy) */
let XP_BLOB_ = null;
function xlsxPreviewTools() {
  return {
    xp: { show: false, name: '', sheets: [], tab: 0, empty: false, msg: '', busy: false },
    /** blob = الملف الجاهز (أو null لو لا توجد بيانات)؛ html = شكل الكشف الفارغ إن وجد */
    async xpOpen(blob, name, html, msg) {
      XP_BLOB_ = blob;
      this.xp = { show: true, name: String(name || 'ملف Excel.xlsx'), sheets: [], tab: 0, empty: !blob, msg: '', busy: !!blob };
      if (!blob) {
        this.xp.msg = (msg && !/تم تنزيل/.test(msg) ? msg + ' — ' : '') + 'لا توجد بيانات في هذا الملف بعد؛ هذه معاينة لشكله، وسيمتلئ عند إدخال البيانات.';
        this.xp.sheets = [{ name: 'معاينة', html: html || '<table><tr><th>لا توجد بيانات</th></tr><tr><td>&nbsp;</td></tr></table>' }];
        return;
      }
      try {
        const ExcelJS = await loadScriptOnce(EXCELJS_URL, 'ExcelJS');
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await blob.arrayBuffer());
        this.xp.sheets = wb.worksheets.map(ws => ({ name: ws.name, html: xpSheetHtml_(ws) }));
        if (!this.xp.sheets.length) this.xp.sheets = [{ name: 'ورقة', html: '<p class="xp-e">الملف فارغ</p>' }];
      } catch (e) {
        this.xp.sheets = [{ name: 'ورقة', html: '<p class="xp-e">تعذّرت المعاينة، يمكنك تنزيل الملف مباشرة</p>' }];
      } finally { this.xp.busy = false; }
    },
    xpDownload() {
      if (!XP_BLOB_) return;
      this.saveBlob(XP_BLOB_, this.xp.name, true);
      this.notify('تم تنزيل ' + this.xp.name);
      this.xpClose();
    },
    xpClose() { this.xp.show = false; XP_BLOB_ = null; }
  };
}
