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

/** Nearest ancestor that scrolls vertically (the page body), or null. */
function scrollParentOf(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === 'auto' || oy === 'scroll') return p;
  }
  return null;
}

// Grids with more items than this render only the rows near the viewport.
const VIRTUAL_MIN_ITEMS = 48;
// Extra rows kept rendered above and below the viewport.
const OVERSCAN_PX = 900;

/**
 * <FitGrid base={340} k={size.k} gap={12} items={list} renderItem={(item, i) => <Card/>} getKey={(item) => item.id} />
 * (children also work, for short lists.)
 * Each item is placed in a cell and zoomed so its `base`-px design fills it.
 *
 * Long lists are windowed: only the rows in or near the viewport are mounted,
 * the rest are stood in for by padding of the right height. Row heights are
 * measured as rows render; unmeasured rows use the average. Scroll updates
 * are batched to one per animation frame.
 */
export function FitGrid({ base, k = 1, gap = 12, children, items, renderItem, getKey, className = '' }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState({ start: 0, end: 4 }); // in rows
  const heightsRef = useRef(new Map()); // row index -> measured px height
  const [measureTick, setMeasureTick] = useState(0);
  const frameRef = useRef(null);

  const list = items ?? (Array.isArray(children) ? children : children != null ? [children] : []);
  const render = items ? renderItem : (child) => child;
  const count = list.length;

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
  const rows = Math.ceil(count / cols);
  const virtual = count > VIRTUAL_MIN_ITEMS;

  // Row grouping changes with the column count or the card scale.
  useEffect(() => { heightsRef.current = new Map(); setMeasureTick((t) => t + 1); }, [cols, scale]);

  const rowHeight = (r) => {
    const m = heightsRef.current.get(r);
    if (m != null) return m;
    const known = [...heightsRef.current.values()];
    return known.length ? known.reduce((a, b) => a + b, 0) / known.length : base * scale * 0.75;
  };

  // Work out which rows are near the viewport. Runs at most once per frame.
  const recompute = () => {
    frameRef.current = null;
    const el = ref.current;
    if (!el || !virtual) return;
    const sp = scrollParentOf(el);
    const view = sp ? sp.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const top = el.getBoundingClientRect().top;
    const from = view.top - top - OVERSCAN_PX; // px into the grid
    const to = view.bottom - top + OVERSCAN_PX;
    let y = 0, start = rows, end = rows;
    for (let r = 0; r < rows; r++) {
      const h = rowHeight(r) + gap;
      if (start === rows && y + h > from) start = r;
      if (y > to) { end = r; break; }
      y += h;
    }
    if (start === rows) start = Math.max(0, rows - 1);
    setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  };
  const schedule = () => {
    if (frameRef.current == null) frameRef.current = requestAnimationFrame(recompute);
  };

  useEffect(() => {
    if (!virtual) return;
    const sp = scrollParentOf(ref.current) || window;
    sp.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      sp.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }); // re-bind every render: cheap, and always sees fresh rows/heights

  // Measure the rows that are mounted.
  useLayoutEffect(() => {
    if (!virtual || !ref.current) return;
    let changed = false;
    const byRow = new Map();
    for (const node of ref.current.children) {
      const r = Number(node.dataset.row);
      if (Number.isNaN(r)) continue;
      const h = node.getBoundingClientRect().height;
      byRow.set(r, Math.max(byRow.get(r) || 0, h));
    }
    for (const [r, h] of byRow) {
      const old = heightsRef.current.get(r);
      if (old == null || Math.abs(old - h) > 1) { heightsRef.current.set(r, h); changed = true; }
    }
    if (changed) setMeasureTick((t) => t + 1);
  });

  const startRow = virtual ? Math.min(range.start, Math.max(0, rows - 1)) : 0;
  const endRow = virtual ? Math.min(Math.max(range.end, startRow + 1), rows) : rows;
  let padTop = 0, padBottom = 0;
  if (virtual) {
    for (let r = 0; r < startRow; r++) padTop += rowHeight(r) + gap;
    for (let r = endRow; r < rows; r++) padBottom += rowHeight(r) + gap;
  }
  void measureTick;

  const first = startRow * cols;
  const last = Math.min(count, endRow * cols);
  const cells = [];
  for (let i = first; i < last; i++) {
    const item = list[i];
    const el = render(item, i);
    const key = items ? (getKey ? getKey(item, i) : el?.key ?? i) : (item?.key ?? i);
    cells.push(
      <div key={key} data-row={Math.floor(i / cols)} className="min-w-0" style={{ zoom: scale }}>{el}</div>
    );
  }

  return (
    <div
      ref={ref}
      className={`grid items-start ${className}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap, paddingTop: padTop, paddingBottom: padBottom }}>
      {cells}
    </div>
  );
}
