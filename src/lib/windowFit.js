// Keep the main window sized for the monitor it is on.
//
// Windows keeps a window's pixel size when it is dragged to another monitor,
// so a window sized for a 1440p screen can spill off a 1080p one (or look tiny
// on a 4K one). After the window settles on a different monitor, resize it to
// take the same share of the new screen, keep it fully on that screen, and
// tell the backend which monitor it is on now (pop-ups follow it).

import { getCurrentWindow, currentMonitor, PhysicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';

const MIN_W = 900;
const MIN_H = 500;

const monitorKey = (m) => (m ? `${m.name}|${m.position.x},${m.position.y}|${m.size.width}x${m.size.height}|${m.scaleFactor}` : '');
const area = (m) => m.workArea ?? { position: m.position, size: m.size };

async function place(win, mon, width, height, centerFrac) {
  const a = area(mon);
  const minW = Math.round(MIN_W * mon.scaleFactor);
  const minH = Math.round(MIN_H * mon.scaleFactor);
  const w = Math.max(Math.min(minW, a.size.width), Math.min(Math.round(width), a.size.width));
  const h = Math.max(Math.min(minH, a.size.height), Math.min(Math.round(height), a.size.height));
  const cx = a.position.x + a.size.width * centerFrac.x;
  const cy = a.position.y + a.size.height * centerFrac.y;
  const x = Math.min(Math.max(Math.round(cx - w / 2), a.position.x), a.position.x + a.size.width - w);
  const y = Math.min(Math.max(Math.round(cy - h / 2), a.position.y), a.position.y + a.size.height - h);
  await win.setSize(new PhysicalSize(w, h));
  await win.setPosition(new PhysicalPosition(x, y));
}

// "Fit to this screen" button: 80% x 85% of the current screen, centered.
export async function fitToCurrentScreen() {
  const win = getCurrentWindow();
  const mon = await currentMonitor();
  if (!mon) return;
  if (await win.isMaximized()) await win.unmaximize();
  const a = area(mon);
  await place(win, mon, a.size.width * 0.8, a.size.height * 0.85, { x: 0.5, y: 0.5 });
  invoke('refresh_main_monitor').catch(() => {});
}

// Watch for the window landing on another monitor. Returns a cleanup function.
export function watchMonitorChanges() {
  const win = getCurrentWindow();
  let last = null;
  let lastSize = null;
  let lastPos = null;
  let timer = null;
  let busy = false;
  let disposed = false;
  const unsubs = [];

  const remember = async () => {
    last = await currentMonitor();
    lastSize = await win.outerSize();
    lastPos = await win.outerPosition();
  };

  const check = async () => {
    if (busy || disposed) return;
    busy = true;
    try {
      const mon = await currentMonitor();
      if (!mon) return;
      if (last && monitorKey(mon) !== monitorKey(last) && !(await win.isMaximized()) && !(await win.isFullscreen())) {
        // Same share of the screen and same relative spot as on the old monitor.
        const oa = area(last), na = area(mon);
        const fw = lastSize.width / oa.size.width;
        const fh = lastSize.height / oa.size.height;
        const center = {
          x: (lastPos.x + lastSize.width / 2 - oa.position.x) / oa.size.width,
          y: (lastPos.y + lastSize.height / 2 - oa.position.y) / oa.size.height
        };
        // Use where the window is now for the centre (it was dropped there).
        const pos = await win.outerPosition();
        const size = await win.outerSize();
        const now = {
          x: (pos.x + size.width / 2 - na.position.x) / na.size.width,
          y: (pos.y + size.height / 2 - na.position.y) / na.size.height
        };
        const clamp = (v) => Math.min(0.95, Math.max(0.05, v));
        await place(win, mon, fw * na.size.width, fh * na.size.height, { x: clamp(now.x ?? center.x), y: clamp(now.y ?? center.y) });
        invoke('refresh_main_monitor').catch(() => {});
      }
      await remember();
    } catch {
      /* window API not available (e.g. browser preview) */
    } finally {
      busy = false;
    }
  };

  // Moves fire continuously while dragging: act once the window has settled.
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(check, 700);
  };

  remember().catch(() => {});
  win.onMoved(schedule).then((u) => (disposed ? u() : unsubs.push(u))).catch(() => {});
  win.onScaleChanged(schedule).then((u) => (disposed ? u() : unsubs.push(u))).catch(() => {});
  // Keep the remembered size current when the user resizes on the same screen.
  win.onResized(() => { if (!busy) schedule(); }).then((u) => (disposed ? u() : unsubs.push(u))).catch(() => {});

  return () => {
    disposed = true;
    clearTimeout(timer);
    unsubs.forEach((u) => u());
  };
}
