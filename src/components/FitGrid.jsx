// Card grid that sizes its cards to the space it has.
//
// Cards are designed at a base width. The grid picks as many columns as fit
// that width (times the user's size factor), then scales each card up to fill
// its column, so when a side panel closes the cards get bigger instead of
// stretching. The size factor can be nudged with − / + and reset to Auto; it is
// remembered per page.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { getSetting, setSetting } from '../lib/settings';

const STEPS = [0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
const MAX_SCALE = 1.4;

export function useGridSize(settingKey) {
  const [k, setK] = useState(() => {
    const v = Number(getSetting(settingKey, 1));
    return STEPS.includes(v) ? v : 1;
  });
  const set = (v) => { setK(v); setSetting(settingKey, v).catch?.(() => {}); };
  const step = (dir) => {
    const i = STEPS.indexOf(k);
    set(STEPS[Math.max(0, Math.min(STEPS.length - 1, (i < 0 ? 3 : i) + dir))]);
  };
  return { k, step, reset: () => set(1), isAuto: k === 1, canShrink: k > STEPS[0], canGrow: k < STEPS[STEPS.length - 1] };
}

export function GridSizeControl({ size, label = 'Card size' }) {
  const btn = 'w-7 h-7 flex items-center justify-center rounded-md text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors';
  return (
    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/20 ring-1 ring-inset ring-kronos-border" title={label}>
      <button className={btn} onClick={() => size.step(-1)} disabled={!size.canShrink} title="Smaller cards"><Minus size={14} /></button>
      <button
        onClick={size.reset}
        title={size.isAuto ? 'Cards size themselves to the space' : 'Back to automatic size'}
        className={`h-7 min-w-[52px] px-2 rounded-md text-xs font-medium tabular-nums transition-colors ${size.isAuto ? 'text-kronos-dim' : 'text-kronos-accent hover:bg-kronos-surface-hover'}`}>
        {size.isAuto ? 'Auto' : `${Math.round(size.k * 100)}%`}
      </button>
      <button className={btn} onClick={() => size.step(1)} disabled={!size.canGrow} title="Bigger cards"><Plus size={14} /></button>
    </div>
  );
}

/**
 * <FitGrid base={340} k={size.k} gap={12}>{items.map(...)}</FitGrid>
 * Each child is placed in a cell and zoomed so its `base`-px design fills it.
 */
export function FitGrid({ base, k = 1, gap = 12, children, className = '' }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.clientWidth);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const target = base * k;
  const cols = width ? Math.max(1, Math.floor((width + gap) / (target + gap))) : 1;
  const cell = width ? (width - gap * (cols - 1)) / cols : base;
  const scale = Math.min(MAX_SCALE * Math.max(1, k), Math.max(0.6, cell / base));

  return (
    <div
      ref={ref}
      className={`grid items-start ${className}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
      {(Array.isArray(children) ? children : [children]).map((child, i) =>
        <div key={child?.key ?? i} className="min-w-0" style={{ zoom: scale }}>{child}</div>
      )}
    </div>
  );
}
