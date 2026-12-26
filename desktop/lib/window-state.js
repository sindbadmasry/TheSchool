/** حفظ حجم ومكان النافذة والتكبير بين مرات التشغيل */
'use strict';
const fs = require('fs');
const path = require('path');
const { screen } = require('electron');

function load(file) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { /* أول تشغيل */ }
  const out = { width: 1280, height: 820, maximized: s.maximized !== false && !s.width, zoom: Number(s.zoom) || 0 };
  if (s.width >= 360 && s.height >= 400) Object.assign(out, { width: s.width, height: s.height, maximized: !!s.maximized });
  // المكان القديم داخل شاشة موجودة الآن (لو اتشالت شاشة ثانية مثلاً)
  if (Number.isFinite(s.x) && Number.isFinite(s.y)) {
    const visible = screen.getAllDisplays().some(d => {
      const a = d.workArea;
      return s.x + 80 > a.x && s.x < a.x + a.width - 80 && s.y + 40 > a.y && s.y < a.y + a.height - 40;
    });
    if (visible) Object.assign(out, { x: s.x, y: s.y });
  }
  return out;
}

function track(win, file) {
  let timer = null;
  const state = () => {
    // المكبّرة/ملء الشاشة: الحجم العادي المحفوظ؛ غير ذلك: الحجم الحالي
    const b = (win.isMaximized() || win.isFullScreen()) && win.getNormalBounds ? win.getNormalBounds() : win.getBounds();
    return { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized(), zoom: win.webContents.getZoomLevel() };
  };
  const save = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(state())); } catch (e) { /* */ }
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 600); };
  ['resize', 'move', 'maximize', 'unmaximize'].forEach(ev => win.on(ev, later));
  win.on('close', () => { clearTimeout(timer); save(); });
  return { save: later };
}

module.exports = { load, track };
