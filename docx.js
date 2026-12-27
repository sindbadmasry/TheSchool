/**
 * ملف Word (.docx) قابل للتعديل من صفحات النماذج — بدون مكتبات: ZIP غير مضغوط + OOXML.
 * FormDocx.build({ pages: [{ head, html }], opts, color, foot, font, title }) ← Promise<Blob>
 *   head: بيانات الترويسة (formHeadData) أو null، html: نص الصفحة بعد ملء الحقول.
 * فقرات من اليمين لليسار، جداول بترتيب عربي، توقيعات بجدول بدون حدود، الشعار صورة، تذييل، إطار الصفحة،
 * وكل صفحة (طالب/معلم) في قسم مستقل بنفس المقاس.
 */
const FormDocx = (() => {
  const CRC_T = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const utf8 = s => new TextEncoder().encode(s);
  /** ZIP بطريقة التخزين (بدون ضغط) — يكفي لملفات Word */
  function zip(files) {
    const parts = [], central = [];
    let off = 0;
    const now = new Date(), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), tm = (now.getHours() << 11) | (now.getMinutes() << 5);
    files.forEach(f => {
      const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, tm, true); lh.setUint16(12, dt, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, tm, true); ch.setUint16(14, dt, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + data.length;
    });
    const size = central.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  const X = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TW = mm => Math.round(mm * 56.6929);       // مليمتر ← twip
  const EMU = mm => Math.round(mm * 36000);
  const SIZES = { A4: [210, 297], A5: [148, 210] };
  const KW = { 'xx-small': 0.6, 'x-small': 0.75, small: 0.89, medium: 1, large: 1.2, 'x-large': 1.5, 'xx-large': 2, 'xxx-large': 3, smaller: 0.85, larger: 1.2 };
  /** لون CSS ← RRGGBB */
  function hex(v) {
    v = String(v || '').trim();
    let m = /^#([0-9a-f]{6})$/i.exec(v);
    if (m) return m[1].toUpperCase();
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
    if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
    m = /^rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i.exec(v);
    if (m) return [m[1], m[2], m[3]].map(x => Math.min(255, +x).toString(16).padStart(2, '0')).join('').toUpperCase();
    const named = { black: '000000', red: 'DC2626', blue: '1D4ED8', green: '15803D', gray: '64748B', grey: '64748B', white: 'FFFFFF', navy: '1E3A8A', maroon: '7F1D1D', orange: 'EA580C' };
    return named[v.toLowerCase()] || '';
  }
  /** حجم الخط من style ← {k: نسبة} أو {pt: مطلق} */
  function fsize(v) {
    v = String(v || '').trim().toLowerCase();
    let m;
    if (KW[v]) return { k: KW[v] };
    if ((m = /^([\d.]+)em$/.exec(v))) return { k: +m[1] };
    if ((m = /^([\d.]+)%$/.exec(v))) return { k: +m[1] / 100 };
    if ((m = /^([\d.]+)pt$/.exec(v))) return { pt: +m[1] };
    if ((m = /^([\d.]+)px$/.exec(v))) return { pt: +m[1] * 0.75 };
    return null;
  }
  const styleOf = el => {
    const out = {};
    String((el.getAttribute && el.getAttribute('style')) || '').split(';').forEach(d => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim(); });
    return out;
  };
  const hasCls = (el, c) => !!(el.classList && el.classList.contains(c));

  /** شكل الفقرات حسب نمط القالب */
  const PCLS = {
    'f-title': { jc: 'center', b: 1, k: 1.5, acc: 1, u: 'double', after: 220, before: 40 },
    'f-sub': { b: 1, acc: 1, before: 140, after: 60 },
    'f-to': { b: 1, after: 100 }, 'f-greet': { jc: 'center', b: 1, after: 140 }, 'f-subj': { jc: 'center', b: 1, u: 'single', after: 140 },
    'f-close': { jc: 'center', b: 1, before: 200 }, 'f-note': { k: 0.82, color: '475569' }, 'f-lead': { jc: 'center', b: 1, k: 1.4, after: 200 },
    'f-big': { jc: 'center', b: 1, k: 3, acc: 1, after: 120 }, 'f-cert-title': { jc: 'center', b: 1, k: 2.6, acc: 1, after: 40 },
    'f-cert-lead': { jc: 'center', k: 1.2 }, 'f-cert-name': { jc: 'center', b: 1, k: 1.85, u: 'single', before: 60, after: 120 },
    'f-cert-text': { jc: 'center', k: 1.15 }, 'f-cert-date': { jc: 'center', k: 0.88, color: '475569', before: 80 }
  };
  const HK = { H1: 1.6, H2: 1.35, H3: 1.15, H4: 1.05 };
  const BLOCK = /^(P|DIV|H[1-6]|TABLE|UL|OL|LI|BLOCKQUOTE|HR|SECTION|THEAD|TBODY|TFOOT|TR)$/;

  function Builder(o) {
    const F = X(o.font || 'Arial'), base = Math.max(10, Math.min(24, Number(o.fs) || 14)), ACC = hex(o.color) || '0F172A';
    let docPr = 1;
    const rPr = st => {
      let x = `<w:rFonts w:ascii="${F}" w:hAnsi="${F}" w:cs="${F}" w:eastAsia="${F}"/>`;
      if (st.b) x += '<w:b/><w:bCs/>';
      if (st.i) x += '<w:i/><w:iCs/>';
      if (st.strike) x += '<w:strike/>';
      if (st.color) x += `<w:color w:val="${st.color}"/>`;
      const sz = Math.max(12, Math.round((st.pt || base * (st.k || 1)) * 2));
      x += `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
      if (st.u) x += `<w:u w:val="${st.u}"/>`;
      if (st.va) x += `<w:vertAlign w:val="${st.va}"/>`;
      return '<w:rPr>' + x + '<w:rtl/></w:rPr>';
    };
    const run = (text, st) => `<w:r>${rPr(st)}<w:t xml:space="preserve">${X(text)}</w:t></w:r>`;
    /** خصائص الفقرة: jc = center/both (اليمين هو البداية في الفقرة العربية) */
    const pPr = p => {
      let x = p.keep ? '<w:keepNext/>' : '';
      if (p.bdr) x += `<w:pBdr>${p.bdr}</w:pBdr>`;
      x += '<w:bidi/>';
      x += `<w:spacing w:before="${p.before || 0}" w:after="${p.after === undefined ? 80 : p.after}" w:line="${p.line || 300}" w:lineRule="auto"/>`;
      if (p.jc) x += `<w:jc w:val="${p.jc}"/>`;
      return '<w:pPr>' + x + '</w:pPr>';
    };
    const para = (runs, p) => `<w:p>${pPr(p || {})}${runs}</w:p>`;
    const empty = (p) => para('', Object.assign({ after: 0 }, p || {}));

    /** النصوص داخل عنصر ← سلسلة w:r (التنسيق يتراكم من العناصر الأب) */
    function runs(node, st, out) {
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) { const t = n.nodeValue.replace(/[\t\n\r ]+/g, ' '); if (t) out.push({ t, st }); return; }
        if (n.nodeType !== 1) return;
        const tag = n.nodeName;
        if (tag === 'BR') { out.push({ br: 1 }); return; }
        const s = Object.assign({}, st), css = styleOf(n);
        if (tag === 'B' || tag === 'STRONG' || hasCls(n, 'fv')) s.b = 1;
        if (tag === 'I' || tag === 'EM') s.i = 1;
        if (tag === 'U') s.u = 'single';
        if (tag === 'S' || tag === 'STRIKE') s.strike = 1;
        if (tag === 'SUB') s.va = 'subscript';
        if (tag === 'SUP') s.va = 'superscript';
        if (hasCls(n, 'f-dots')) { s.color = '64748B'; s.b = 0; }
        if (/bold|[6-9]00/.test(css['font-weight'] || '')) s.b = 1;
        if (/^(normal|[1-4]00)$/.test(css['font-weight'] || '')) s.b = 0;
        if (/italic/.test(css['font-style'] || '')) s.i = 1;
        const dec = (css['text-decoration'] || '') + ' ' + (css['text-decoration-line'] || '');
        if (/underline/.test(dec)) s.u = 'single';
        if (/line-through/.test(dec)) s.strike = 1;
        if (css.color && hex(css.color)) s.color = hex(css.color);
        const fz = fsize(css['font-size']);
        if (fz) { if (fz.pt) { s.pt = fz.pt; } else if (s.pt) s.pt *= fz.k; else s.k = (s.k || 1) * fz.k; }
        runs(n, s, out);
      });
      return out;
    }
    /** سلسلة النصوص ← XML (مع حذف المسافات الزائدة في أول وآخر الفقرة) */
    function runsXml(list) {
      while (list.length && list[0].t !== undefined && !list[0].t.trim()) list.shift();
      while (list.length && list[list.length - 1].t !== undefined && !list[list.length - 1].t.trim()) list.pop();
      if (list.length && list[0].t !== undefined) list[0] = Object.assign({}, list[0], { t: list[0].t.replace(/^ +/, '') });
      const L = list.length - 1;
      if (L >= 0 && list[L].t !== undefined) list[L] = Object.assign({}, list[L], { t: list[L].t.replace(/ +$/, '') });
      return list.map(r => (r.br ? '<w:r><w:br/></w:r>' : run(r.t, r.st))).join('');
    }
    /** فقرة من عنصر (p / h / div نصي) */
    function paraOf(el, ctx) {
      const css = styleOf(el), p = { jc: ctx.jc, after: ctx.cell ? 0 : 80, line: ctx.cell ? 264 : 300 };
      const st = { b: ctx.b, k: ctx.k, color: ctx.color };
      if (HK[el.nodeName]) { st.b = 1; st.k = (st.k || 1) * HK[el.nodeName]; p.before = 80; p.after = 80; p.keep = 1; }
      Object.keys(PCLS).forEach(c => {
        if (!hasCls(el, c)) return;
        const d = PCLS[c];
        if (d.jc) p.jc = d.jc;
        if (d.b) st.b = 1;
        if (d.k) st.k = (st.k || 1) * d.k;
        if (d.acc) st.color = ACC;
        if (d.color) st.color = d.color;
        if (d.u) st.u = d.u;
        if (d.before !== undefined) p.before = d.before;
        if (d.after !== undefined) p.after = d.after;
        if (c === 'f-sub' || c === 'f-title') p.keep = 1;
      });
      if (!p.jc && !ctx.cell && el.nodeName === 'P' && !HK[el.nodeName]) p.jc = 'both';
      const ta = String(css['text-align'] || '').toLowerCase();
      if (ta === 'center') p.jc = 'center'; else if (ta === 'justify') p.jc = 'both'; else if (ta === 'right' || ta === 'start') p.jc = '';
      const fz = fsize(css['font-size']);
      if (fz) { if (fz.pt) st.pt = fz.pt; else st.k = (st.k || 1) * fz.k; }
      if (css.color && hex(css.color)) st.color = hex(css.color);
      if (/bold|[6-9]00/.test(css['font-weight'] || '')) st.b = 1;
      return para(runsXml(runs(el, st, [])), p);
    }
    /** محتوى عنصر كتلي ← فقرات وجداول */
    function blocks(node, ctx) {
      let out = '', inline = [];
      const flush = () => {
        if (!inline.length) return;
        const box = node.ownerDocument.createElement('p');
        inline.forEach(n => box.appendChild(n.cloneNode(true)));
        inline = [];
        if (box.textContent.trim() || box.querySelector('br')) out += paraOf(box, ctx);
      };
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) { if (n.nodeValue.trim()) inline.push(n); return; }
        if (n.nodeType !== 1) return;
        const tag = n.nodeName;
        if (!BLOCK.test(tag)) { inline.push(n); return; }
        flush();
        if (tag === 'TABLE') out += table(n, ctx) + (ctx.cell ? '' : '');
        else if (tag === 'UL' || tag === 'OL') out += list(n, ctx);
        else if (tag === 'HR') out += para('', { bdr: '<w:bottom w:val="single" w:sz="6" w:space="1" w:color="94A3B8"/>', after: 120 });
        else if (hasCls(n, 'f-signs')) out += signs(n, ctx);
        else if (hasCls(n, 'f-box')) out += box(n, ctx);
        else if (hasCls(n, 'f-cut')) out += para(run(n.textContent.trim(), { k: 0.78, color: '64748B' }), { jc: 'center', before: 320, after: 80, bdr: '<w:top w:val="dashed" w:sz="8" w:space="4" w:color="64748B"/>' });
        else if (hasCls(n, 'f-stamp')) out += para(run(n.textContent.trim(), { k: 0.7, color: '94A3B8' }), { jc: 'center' });
        else if ((tag === 'DIV' || tag === 'SECTION' || tag === 'BLOCKQUOTE') && [...n.children].some(c => BLOCK.test(c.nodeName))) out += blocks(n, ctx);
        else out += paraOf(n, ctx);
      });
      flush();
      return out;
    }
    function list(el, ctx) {
      let i = 0, out = '';
      el.childNodes.forEach(li => {
        if (li.nodeName !== 'LI') return;
        i++;
        const mark = el.nodeName === 'OL' ? i + '- ' : '• ';
        const tmp = li.ownerDocument.createElement('p');
        tmp.appendChild(li.ownerDocument.createTextNode(mark));
        [...li.childNodes].forEach(c => { if (c.nodeType === 1 && c.nodeName === 'P') c.childNodes.forEach(x => tmp.appendChild(x.cloneNode(true))); else tmp.appendChild(c.cloneNode(true)); });
        out += paraOf(tmp, Object.assign({}, ctx, { jc: '' }));
      });
      return out;
    }
    const BORDER = (v, sz, color) => ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="${v}" w:sz="${sz}" w:space="0" w:color="${color}"/>`).join('');
    const NOBORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="nil"/>`).join('');
    /** جدول بترتيب عربي (العمود الأول على اليمين) */
    function tbl(rows, widths, o2) {
      const total = widths.reduce((a, b) => a + b, 0);
      let x = `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${total}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${o2.borders}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
        `<w:tblCellMar><w:top w:w="${o2.padV || 30}" w:type="dxa"/><w:left w:w="${o2.padH || 100}" w:type="dxa"/><w:bottom w:w="${o2.padV || 30}" w:type="dxa"/><w:right w:w="${o2.padH || 100}" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
      x += '<w:tblGrid>' + widths.map(w => `<w:gridCol w:w="${w}"/>`).join('') + '</w:tblGrid>';
      rows.forEach(r => {
        x += '<w:tr><w:trPr><w:cantSplit/>' + (r.h ? `<w:trHeight w:val="${r.h}" w:hRule="atLeast"/>` : '') + (r.head ? '<w:tblHeader/>' : '') + '</w:trPr>';
        let col = 0;
        r.cells.forEach(c => {
          const span = Math.max(1, Math.min(c.span || 1, widths.length - col)), w = widths.slice(col, col + span).reduce((a, b) => a + b, 0);
          col += span;
          let body = c.xml || '';
          if (!/<w:p[ >]/.test(body.slice(-400)) || /<\/w:tbl>$/.test(body)) body += '<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>';
          x += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${c.borders ? `<w:tcBorders>${c.borders}</w:tcBorders>` : ''}${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : ''}<w:vAlign w:val="${c.va || 'center'}"/></w:tcPr>${body}</w:tc>`;
        });
        x += '</w:tr>';
      });
      return x + '</w:tbl>';
    }
    function table(el, ctx) {
      const trs = [...el.querySelectorAll('tr')].filter(tr => tr.closest('table') === el);
      if (!trs.length) return '';
      const n = Math.max(1, ...trs.map(tr => [...tr.children].reduce((a, c) => a + (Number(c.getAttribute('colspan')) || 1), 0)));
      const W = ctx.width, first = [...trs[0].children];
      // عرض الأعمدة: من style="width:%" في أول صف، والباقي بالتساوي
      const pct = [];
      let ci = 0;
      first.forEach(c => { const m = /([\d.]+)%/.exec(styleOf(c).width || ''); const sp = Number(c.getAttribute('colspan')) || 1; for (let k = 0; k < sp; k++) pct[ci++] = m && sp === 1 ? +m[1] : 0; });
      const fixed = pct.reduce((a, b) => a + (b || 0), 0), free = pct.filter(x => !x).length + Math.max(0, n - pct.length);
      const widths = Array.from({ length: n }, (_, i) => Math.round(W * ((pct[i] || (free ? Math.max(0, 100 - fixed) / free : 0)) / 100)) || Math.round(W / n));
      const isGrid = hasCls(el, 'f-table'), sub = Object.assign({}, ctx, { cell: true, k: (ctx.k || 1) * 0.9, width: 0 });
      const rows = trs.map(tr => {
        const head = tr.parentNode.nodeName === 'THEAD';
        let col = 0;
        const cells = [...tr.children].filter(c => /^(TD|TH)$/.test(c.nodeName)).map(c => {
          const span = Number(c.getAttribute('colspan')) || 1, th = c.nodeName === 'TH';
          const w = widths.slice(col, col + span).reduce((a, b) => a + b, 0);
          col += span;
          const css = styleOf(c);
          const jc = /center/.test(css['text-align'] || '') || (th && isGrid) ? 'center' : '';
          return { span, fill: th ? 'F1F5F9' : '', xml: blocks(c, Object.assign({}, sub, { b: th || sub.b, jc, width: w - 200 })) };
        });
        return { head, cells, h: isGrid && !head ? 480 : 0 };
      });
      return tbl(rows, widths, { borders: BORDER('single', 6, '334155') }) + (ctx.cell ? '' : empty({ after: 60 }));
    }
    /** التوقيعات: جدول بدون حدود — المسمى بخط عريض ثم مساحة للتوقيع ثم الاسم */
    function signs(el, ctx) {
      const items = [...el.children];
      if (!items.length) return '';
      const W = ctx.width, w = Math.floor(W / items.length);
      const cells = items.map(d => {
        if (hasCls(d, 'f-stamp')) return { xml: para(run(d.textContent.trim(), { k: 0.7, color: '94A3B8' }), { jc: 'center', before: 240, after: 0 }) };
        const b = d.querySelector('b'), s = d.querySelector('span');
        const name = s ? runsXml(runs(s, { k: ctx.k }, [])) : '';
        return { va: 'top', xml: para(run(b ? b.textContent.trim() : d.textContent.trim(), { b: 1, k: ctx.k }), { jc: 'center', after: 0 }) + para(name, { jc: 'center', before: 360, after: 0 }) };
      });
      return empty({ after: 160 }) + tbl([{ cells }], items.map(() => w), { borders: NOBORDER }) + empty({ after: 60 });
    }
    function box(el, ctx) {
      const W = ctx.width;
      return tbl([{ cells: [{ va: 'top', xml: blocks(el, Object.assign({}, ctx, { width: W - 300 })) }] }], [W], { borders: BORDER('single', 8, '334155'), padV: 80, padH: 160 }) + empty({ after: 60 });
    }

    /* ---- الترويسة ---- */
    function logoRun(img, hmm) {
      if (!img) return '';
      let h = hmm, w = h * img.w / img.h;
      if (w > 34) { w = 34; h = w * img.h / img.w; }
      const id = docPr++;
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU(w)}" cy="${EMU(h)}"/><wp:docPr id="${id}" name="Logo ${id}"/>` +
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU(w)}" cy="${EMU(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    function head(hd, img, W) {
      if (!hd) return '';
      const k = Math.max(10, base * 0.76) / base;
      if (hd.style === 'plain') return para('', { before: TW(26), after: 0 });
      if (hd.style === 'modern') {
        const last = hd.lines[hd.lines.length - 1] || '', rest = hd.lines.slice(0, -1);
        let x = img ? para(logoRun(img, 16), { jc: 'center', after: 40 }) : '';
        if (rest.length) x += para(run(rest.join(' — '), { b: 1, k: k * 0.97, color: '475569' }), { jc: 'center', after: 0 });
        x += para(run(last, { b: 1, k: 1.38, color: ACC }), { jc: 'center', after: 0, line: 276 });
        x += para(hd.meta ? run(hd.meta, { k: 0.7, color: '64748B' }) : '', { jc: 'center', after: 200, bdr: `<w:bottom w:val="single" w:sz="16" w:space="4" w:color="${ACC}"/>` });
        if (hd.num) {
          const kv = ([a, v]) => run(a + ': ', { k: 0.82, color: '475569' }) + (v ? run(v, { k: 0.82, b: 1 }) : run('..........', { k: 0.82, color: '64748B' }));
          x += tbl([{ cells: hd.left.slice(0, 2).map((p, i) => ({ xml: para(kv(p), { jc: i ? 'center' : '', after: 0 }) })) }], [Math.floor(W / 2), Math.floor(W / 2)], { borders: NOBORDER }) + empty({ after: 120 });
        }
        return x;
      }
      const right = hd.lines.map((l, i) => para(run(l, { b: 1, k: i === hd.lines.length - 1 ? k * 1.14 : k, color: i === hd.lines.length - 1 ? ACC : '' }), { jc: 'center', after: 0, line: 264 })).join('') || empty();
      const mid = img ? para(logoRun(img, 21), { jc: 'center', after: 0 }) : empty();
      const left = hd.left.map(([a, v]) => para(run(a + ': ', { k, color: '475569' }) + (v ? run(v, { k, b: 1 }) : run('..........', { k, color: '64748B' })), { after: 0, line: 264 })).join('');
      const bottom = `<w:bottom w:val="single" w:sz="14" w:space="0" w:color="${ACC}"/>`;
      const c3 = [Math.round(W * 0.4), Math.round(W * 0.2), W - Math.round(W * 0.4) - Math.round(W * 0.2)];
      return tbl([{ cells: [{ xml: right, borders: bottom }, { xml: mid, borders: bottom }, { xml: left, borders: bottom }] }], c3, { borders: NOBORDER, padV: 40 }) + empty({ after: 200 });
    }
    return { para, run, empty, blocks, head, rPr, base, ACC, F };
  }

  /** الشعار ← PNG (Word لا يقرأ webp) */
  function logoPng(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const im = new Image();
      im.onload = () => {
        try {
          const cv = document.createElement('canvas');
          cv.width = im.naturalWidth || im.width; cv.height = im.naturalHeight || im.height;
          cv.getContext('2d').drawImage(im, 0, 0);
          const b64 = cv.toDataURL('image/png').split(',')[1], bin = atob(b64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          resolve({ data: u, w: cv.width || 1, h: cv.height || 1 });
        } catch (e) { resolve(null); }
      };
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  async function build(spec) {
    const o = spec.opts || {}, size = SIZES[o.size] || SIZES.A4, land = o.orient === 'landscape';
    const pw = land ? size[1] : size[0], ph = land ? size[0] : size[1], A5 = o.size === 'A5';
    const framed = o.frame && o.frame !== 'none';
    const m = framed ? (A5 ? 13 : 18) : (A5 ? 9 : 13);
    const B = Builder({ font: spec.font, fs: o.fs, color: spec.color });
    const W = TW(pw - 2 * m);
    const logo = spec.pages.some(p => p.head && p.head.logo && p.head.style !== 'plain') ? await logoPng(spec.pages.find(p => p.head && p.head.logo).head.logo) : null;
    const foot = String(spec.foot || '').trim();
    const borders = !framed ? '' : (() => {
      const v = o.frame === 'double' ? ['double', 6] : o.frame === 'cert' ? ['thinThickThinMediumGap', 18] : ['single', 12];
      return '<w:pgBorders w:offsetFrom="page">' + ['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="${v[0]}" w:sz="${v[1]}" w:space="${A5 ? 18 : 24}" w:color="${B.ACC}"/>`).join('') + '</w:pgBorders>';
    })();
    const sect = (last) => `<w:sectPr>${foot ? '<w:footerReference w:type="default" r:id="rIdFoot"/>' : ''}${last ? '' : '<w:type w:val="nextPage"/>'}` +
      `<w:pgSz w:w="${TW(pw)}" w:h="${TW(ph)}"${land ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${TW(m)}" w:right="${TW(m)}" w:bottom="${TW(m + (foot ? 4 : 0))}" w:left="${TW(m)}" w:header="${TW(6)}" w:footer="${TW(framed ? m - 6 : 6)}" w:gutter="0"/>` +
      `${borders}${o.frame === 'cert' ? '<w:vAlign w:val="center"/>' : ''}<w:bidi/></w:sectPr>`;
    const docNs = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    let body = '';
    spec.pages.forEach((pg, i) => {
      const doc = new DOMParser().parseFromString('<!doctype html><body>' + (pg.html || ''), 'text/html');
      const ctx = { width: W, k: 1 };
      body += B.head(pg.head ? Object.assign({ num: o.num }, pg.head) : null, logo, W);
      body += B.blocks(doc.body, ctx);
      const last = i === spec.pages.length - 1;
      body += last ? '' : `<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0"/>${sect(false)}</w:pPr></w:p>`;
    });
    if (!/<\/w:p>$/.test(body)) body += B.empty();
    const document_ = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${docNs}><w:body>${body}${sect(true)}</w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>` +
      `<w:rFonts w:ascii="${B.F}" w:hAnsi="${B.F}" w:cs="${B.F}" w:eastAsia="${B.F}"/><w:sz w:val="${B.base * 2}"/><w:szCs w:val="${B.base * 2}"/><w:lang w:val="ar-EG" w:eastAsia="en-US" w:bidi="ar-EG"/></w:rPr></w:rPrDefault>` +
      '<w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:bidi/></w:pPr><w:rPr><w:rtl/></w:rPr></w:style>' +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>' +
      '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
    const settings = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/>' +
      '<w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${docNs}>` +
      B.para(B.run(foot, { k: 0.7, color: '475569' }), { jc: 'center', after: 0, bdr: '<w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/>' }) + '</w:ftr>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
      (foot ? '<Relationship Id="rIdFoot" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : '') +
      (logo ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : '') + '</Relationships>';
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
      `xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(spec.title || '')}</dc:title><dc:language>ar-EG</dc:language>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
      (foot ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
    const pkgRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
    const files = [
      { name: '[Content_Types].xml', data: types }, { name: '_rels/.rels', data: pkgRels }, { name: 'docProps/core.xml', data: core },
      { name: 'word/document.xml', data: document_ }, { name: 'word/styles.xml', data: styles }, { name: 'word/settings.xml', data: settings },
      { name: 'word/_rels/document.xml.rels', data: rels }
    ];
    if (foot) files.push({ name: 'word/footer1.xml', data: footer });
    if (logo) files.push({ name: 'word/media/logo.png', data: logo.data });
    return zip(files);
  }
  return { build, zip, crc32 };
})();
if (typeof module !== 'undefined') module.exports = { FormDocx };
