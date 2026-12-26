/** قوائم البرنامج (تظهر بزر Alt) وقائمة الزر الأيمن بالعربي */
'use strict';
const { Menu, BrowserWindow, clipboard, shell } = require('electron');

const focused = () => BrowserWindow.getFocusedWindow();

function appMenu(a) {
  const zoom = d => { const w = focused(); if (!w) return; const wc = w.webContents; wc.setZoomLevel(d ? Math.max(-3, Math.min(4, wc.getZoomLevel() + d)) : 0); a.onZoom && a.onZoom(w); };
  return Menu.buildFromTemplate([
    {
      label: 'البرنامج',
      submenu: [
        { label: 'إعادة تحميل', accelerator: 'CmdOrCtrl+R', click: () => { const w = focused(); if (w) w.webContents.reload(); } },
        { label: 'طباعة هذه النافذة', accelerator: 'CmdOrCtrl+P', click: () => { const w = focused(); if (w) w.webContents.print({}, () => {}); } },
        { type: 'separator' },
        { label: 'البحث عن تحديث الآن', click: () => a.checkUpdates() },
        { label: 'الرجوع للنسخة المدمجة في البرنامج', click: () => a.resetContent() },
        { type: 'separator' },
        { label: 'خروج', role: 'quit' }
      ]
    },
    {
      label: 'تحرير',
      submenu: [
        { label: 'تراجع', role: 'undo' }, { label: 'إعادة', role: 'redo' }, { type: 'separator' },
        { label: 'قص', role: 'cut' }, { label: 'نسخ', role: 'copy' }, { label: 'لصق', role: 'paste' }, { label: 'تحديد الكل', role: 'selectAll' }
      ]
    },
    {
      label: 'عرض',
      submenu: [
        { label: 'تكبير', accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
        { label: 'تكبير', accelerator: 'CmdOrCtrl+Plus', visible: false, click: () => zoom(0.5) },
        { label: 'تصغير', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
        { label: 'الحجم الطبيعي', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
        { type: 'separator' },
        { label: 'ملء الشاشة', role: 'togglefullscreen' },
        { label: 'أدوات المطور', accelerator: 'CmdOrCtrl+Shift+I', click: () => { const w = focused(); if (w) w.webContents.toggleDevTools(); } }
      ]
    },
    {
      label: 'مساعدة',
      submenu: [
        { label: 'عن البرنامج', click: () => a.about() },
        { label: 'فتح مجلد بيانات البرنامج', click: () => a.openData() }
      ]
    }
  ]);
}

/** قائمة الزر الأيمن: نسخ/لصق في الحقول، نسخ النص المحدد، والروابط */
function attachContextMenu(wc) {
  wc.on('context-menu', (_e, p) => {
    const items = [];
    if (p.isEditable) {
      items.push(
        { label: 'قص', role: 'cut', enabled: p.editFlags.canCut },
        { label: 'نسخ', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'لصق', role: 'paste', enabled: p.editFlags.canPaste },
        { type: 'separator' },
        { label: 'تحديد الكل', role: 'selectAll' }
      );
    } else if (p.selectionText && p.selectionText.trim()) {
      items.push({ label: 'نسخ', role: 'copy' });
    }
    if (p.linkURL && /^https?:/i.test(p.linkURL)) {
      if (items.length) items.push({ type: 'separator' });
      items.push({ label: 'فتح الرابط في المتصفح', click: () => shell.openExternal(p.linkURL) }, { label: 'نسخ الرابط', click: () => clipboard.writeText(p.linkURL) });
    }
    if (p.mediaType === 'image' && p.srcURL) {
      if (items.length) items.push({ type: 'separator' });
      items.push({ label: 'نسخ الصورة', click: () => wc.copyImageAt(p.x, p.y) });
    }
    if (!items.length) items.push({ label: 'إعادة تحميل', click: () => wc.reload() }, { label: 'طباعة', click: () => wc.print({}, () => {}) });
    const win = BrowserWindow.fromWebContents(wc);
    Menu.buildFromTemplate(items).popup(win ? { window: win } : {});
  });
}

module.exports = { appMenu, attachContextMenu };
