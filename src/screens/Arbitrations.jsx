/**
 * Arbitrations.jsx
 *
 * Arbitration section: Schedule, Favorites and Alerts. The schedule works like
 * the user's own Arbitration Guide site: a top card with the shown arbitration
 * (live by default), its map photo, arrows and a still "Up next" list of 5 plus
 * "Next S"; a settings bar (range, time zone, clock, tiers); and a day-by-day
 * list where clicking a row loads it into the top card.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Star, Camera, X, Bell, BellRing, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useMonitoring } from '../contexts/MonitoringContext';
import { PageLayout, Toggle } from '../components/UI';
import { useTr } from '../components/shell/shellUtils';
import { getSetting, setSetting } from '../lib/settings';
import {
  HOUR, TIER_ORDER, TILESET_RANKS, TIER_INFO, DEFAULT_ARBI_SETTINGS, DEFAULT_ARBI_ALERTS,
  parseSchedule, nodeInfo, tierLabel, tierTitle, fmtTime, fmtDay, fmtShortDay, dayKey,
  fmtDuration, nowSec, indexAtOrBefore, currentIndex
} from '../lib/arbiSchedule';
import { ARBI_NODES } from '../lib/arbiData';

const PAGE_SIZE = 5;
const RANGES = [[1, '24 hours'], [7, 'Week'], [30, '30 days'], [90, '90 days'], [365, '12 months']];
const ROW_LIMIT_STEP = 300;

const TIER_STYLE = {
  S: 'bg-amber-400/15 text-amber-300 ring-amber-400/50',
  A: 'bg-orange-500/15 text-orange-300 ring-orange-500/50',
  B: 'bg-sky-500/15 text-sky-300 ring-sky-500/50',
  C: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/50',
  D: 'bg-zinc-500/20 text-zinc-300 ring-zinc-500/50',
  SP: 'bg-violet-500/15 text-violet-300 ring-violet-500/50',
  T: 'text-kronos-dim ring-kronos-border border border-dashed border-white/20 ring-0',
  U: 'text-kronos-dim ring-kronos-border border border-dashed border-white/20 ring-0'
};

function TierBadge({ n, large = false }) {
  return (
    <span
      title={tierTitle(n)}
      className={`inline-flex items-center justify-center flex-shrink-0 rounded-md font-semibold tabular-nums ring-1 ring-inset
        ${large ? 'min-w-[2.5rem] h-10 px-2 text-lg' : 'min-w-[2rem] h-7 px-1.5 text-[13px]'} ${TIER_STYLE[n.tier] || TIER_STYLE.U}`}>
      {tierLabel(n)}
    </span>
  );
}

function Tags({ n }) {
  const base = 'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium';
  return (
    <>
      <span className={`${base} bg-black/20 text-kronos-dim`}>{n.mission}</span>
      <span className={`${base} bg-black/20 text-kronos-dim`}>{n.faction}</span>
      {n.tilesetRank ?
        <span className={`${base} bg-kronos-accent/15 text-kronos-text`} title="Survival / Disruption tilesets ranked by VE/min">{n.tileset} #{n.tilesetRank}/{TILESET_RANKS.length}</span> :
        <span className={`${base} bg-black/20 text-kronos-dim`}>{n.tileset}</span>}
      {n.bonus ? <span className={`${base} bg-sky-500/15 text-sky-300`} title="Dark Sector resource bonus">+{n.bonus}% resources</span> : null}
      {n.saryn ? <span className={`${base} bg-emerald-500/15 text-emerald-300`} title="Saryn can be viable on this tile">Saryn viable</span> : null}
    </>
  );
}

function PhotoSlot({ n, large, onOpen }) {
  if (n.photo) {
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpen(n); }}
        title="View map"
        className={`block overflow-hidden rounded-lg ring-1 ring-kronos-border hover:ring-kronos-accent/60 transition ${large ? 'w-full aspect-video' : 'w-28 h-16 flex-shrink-0'}`}>
        <img src={n.photo} alt={`Map of ${n.name}`} loading="lazy" className="w-full h-full object-cover" />
      </button>
    );
  }
  return (
    <div
      className={`flex flex-col items-center justify-center gap-1 rounded-lg text-kronos-dim/70 text-center
        border border-dashed border-white/15 bg-[repeating-linear-gradient(135deg,transparent_0_8px,rgba(255,255,255,0.025)_8px_16px)]
        ${large ? 'w-full aspect-video p-4' : 'w-28 h-16 flex-shrink-0 p-1'}`}>
      <Camera size={large ? 22 : 15} />
      <span className={large ? 'text-xs' : 'text-[10px] leading-tight'}>{large ? 'No map photo yet' : n.tileset}</span>
    </div>
  );
}

function Lightbox({ node, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!node) return null;
  return (
    <div className="fixed inset-0 z-[200] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6" onClick={onClose}>
      <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10"><X size={22} /></button>
      <img loading="lazy" decoding="async" src={node.photo} alt={`Map of ${node.name}`} className="max-w-full max-h-[85vh] rounded-lg shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <p className="mt-3 text-sm text-white/80">{node.name}, {node.planet}</p>
    </div>
  );
}

function Segmented({ value, options, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-black/20 ring-1 ring-inset ring-kronos-border" role="radiogroup">
      {options.map(([v, label]) =>
        <button
          key={String(v)}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${value === v ? 'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50' : 'text-kronos-dim hover:text-kronos-text'}`}>
          {label}
        </button>
      )}
    </div>
  );
}

function useSetting(key, fallback) {
  const [v, setV] = useState(() => {
    const s = getSetting(key, fallback);
    return s ?? fallback;
  });
  const update = useCallback((next) => {
    setV((prev) => {
      const val = typeof next === 'function' ? next(prev) : next;
      setSetting(key, val).catch?.(() => {});
      return val;
    });
  }, [key]);
  return [v, update];
}

export function useArbiFavorites() {
  return useSetting('arbi_favorites', []);
}

function useNow(ms = 1000) {
  const [n, setN] = useState(nowSec());
  useEffect(() => {
    const id = setInterval(() => setN(nowSec()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

function useSchedule() {
  const { arbys } = useMonitoring();
  return useMemo(() => parseSchedule(arbys), [arbys]);
}

// ── Schedule ─────────────────────────────────────────────────────────────────
function ScheduleView() {
  const tr = useTr();
  const schedule = useSchedule();
  const now = useNow(1000);
  const [range, setRange] = useSetting('arbi_range', DEFAULT_ARBI_SETTINGS.range);
  const [tz, setTz] = useSetting('arbi_tz', DEFAULT_ARBI_SETTINGS.tz);
  const [clock, setClock] = useSetting('arbi_clock', DEFAULT_ARBI_SETTINGS.clock);
  const [tiers, setTiers] = useSetting('arbi_tiers', DEFAULT_ARBI_SETTINGS.tiers);
  const [favorites, setFavorites] = useArbiFavorites();
  const [selectedT, setSelectedT] = useState(null);
  const [upPage, setUpPage] = useState(null);
  const [rowLimit, setRowLimit] = useState(ROW_LIMIT_STEP);
  const [lightbox, setLightbox] = useState(null);
  const fmt = useMemo(() => ({ tz, clock }), [tz, clock]);
  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const tierSet = useMemo(() => new Set(tiers), [tiers]);

  const hourNow = Math.floor(now / HOUR);
  const ci = useMemo(() => currentIndex(schedule, now), [schedule, hourNow]); // eslint-disable-line react-hooks/exhaustive-deps

  // When the hour rolls over, the live card moves on.
  useEffect(() => {
    if (selectedT !== null && ci >= 0 && schedule[ci].t === selectedT) setSelectedT(null);
    if (selectedT === null) setUpPage(null);
  }, [ci]); // eslint-disable-line react-hooks/exhaustive-deps

  const passes = useCallback((e) => tierSet.has(nodeInfo(e.id).tier), [tierSet]);
  const stepIndex = useCallback((i, dir) => {
    for (let j = i + dir; j >= 0 && j < schedule.length; j += dir) if (passes(schedule[j])) return j;
    return -1;
  }, [schedule, passes]);
  const collect = useCallback((from, dir, count) => {
    const out = [];
    for (let j = stepIndex(from, dir); j >= 0 && out.length < count; j = stepIndex(j, dir)) out.push(j);
    return dir < 0 ? out.reverse() : out;
  }, [stepIndex]);

  const shownIndex = (() => {
    if (selectedT === null) return ci;
    const i = indexAtOrBefore(schedule, selectedT);
    return i >= 0 && schedule[i].t === selectedT ? i : ci;
  })();
  const livePage = useMemo(() => (ci < 0 ? [] : collect(ci, 1, PAGE_SIZE)), [ci, collect]);
  const page = upPage || livePage;

  const stepTarget = (dir) => {
    const i = shownIndex;
    const p = page.indexOf(i);
    if (dir > 0) {
      if (p >= 0 && p < page.length - 1) return { idx: page[p + 1], page: upPage };
      if (p < 0 && page.length && i < page[0]) return { idx: page[0], page: upPage };
      const next = collect(i, 1, PAGE_SIZE);
      return next.length ? { idx: next[0], page: next } : null;
    }
    if (p > 0) return { idx: page[p - 1], page: upPage };
    if (p === 0 && upPage === null && ci >= 0) return { idx: ci, page: null };
    const prev = collect(i, -1, PAGE_SIZE);
    if (!prev.length) return null;
    if (ci >= 0 && i > ci && prev[0] <= ci) {
      const before = livePage.filter((j) => j < i);
      return { idx: before.length ? before[before.length - 1] : ci, page: null };
    }
    return { idx: prev[prev.length - 1], page: prev };
  };

  const select = (t) => setSelectedT(t === null || (ci >= 0 && schedule[ci].t === t) ? null : t);
  const step = (dir) => {
    const target = stepTarget(dir);
    if (!target) return;
    setUpPage(target.idx === ci ? null : target.page);
    select(schedule[target.idx].t);
  };
  const pick = (t, scroll) => {
    const idx = indexAtOrBefore(schedule, t);
    if (idx === ci) setUpPage(null);
    else if (!page.includes(idx)) setUpPage([idx, ...collect(idx, 1, PAGE_SIZE - 1)]);
    select(t);
    if (scroll) document.getElementById('arbi-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const toggleFav = (id) => setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  if (!schedule.length) {
    return <div className="py-16 text-center text-sm text-kronos-dim">{tr('arbi.loading', 'Loading the arbitration schedule…')}</div>;
  }

  // ── Top card ──
  const card = (() => {
    if (shownIndex < 0) return <div className="p-6 text-sm text-kronos-dim">No arbitration data for the current hour.</div>;
    const cur = schedule[shownIndex];
    const n = nodeInfo(cur.id);
    const live = now >= cur.t && now < cur.t + HOUR;
    const upcoming = now < cur.t;
    const label = live ? 'Current arbitration' : upcoming ? 'Upcoming arbitration' : 'Past arbitration';
    const cdLabel = live ? 'Ends in' : upcoming ? 'Starts in' : 'Ended';
    const cdTarget = live ? cur.t + HOUR : upcoming ? cur.t : null;
    const when = `${live ? '' : fmtDay(cur.t, fmt) + ' · '}${fmtTime(cur.t, fmt)} – ${fmtTime(cur.t + HOUR, fmt)}`;
    const rangeEnd = hourNow * HOUR + range * 86400;
    const notices = [];
    if (cur.t >= rangeEnd) notices.push(`Beyond your “${(RANGES.find(([v]) => v === range) || [0, `${range} days`])[1]}” range — not in the list below`);
    if (!passes(cur)) notices.push('This tier is hidden by your tier filter');
    let nextS = null;
    if (tierSet.has('S')) {
      for (let j = (page.length ? page[page.length - 1] : shownIndex) + 1; j < schedule.length; j++) {
        if (nodeInfo(schedule[j].id).tier === 'S') { nextS = schedule[j]; break; }
      }
    }
    const canPrev = !!stepTarget(-1), canNext = !!stepTarget(1);
    const upRow = (e, timeLabel, sub, active) => {
      const m = nodeInfo(e.id);
      return (
        <button
          key={`${timeLabel}-${e.t}`}
          onClick={() => pick(e.t, false)}
          className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left transition-colors ${active ? 'bg-kronos-accent/20 ring-1 ring-inset ring-kronos-accent/50' : 'hover:bg-kronos-surface-hover'}`}>
          <span className="w-[4.5rem] flex-shrink-0 text-xs tabular-nums text-kronos-dim">{timeLabel}</span>
          <TierBadge n={m} />
          <span className="text-[13px] font-medium text-kronos-text truncate">{m.name}</span>
          <span className="text-xs text-kronos-dim truncate">{sub}</span>
          {favSet.has(e.id) && <Star size={12} className="ml-auto flex-shrink-0 text-yellow-400" fill="currentColor" />}
        </button>
      );
    };
    return (
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-kronos-accent">{label}</span>
            <div className="flex items-center gap-1">
              {!live &&
                <button onClick={() => { setUpPage(null); select(null); }} className="h-8 px-2.5 rounded-lg text-xs font-medium text-kronos-text bg-black/20 ring-1 ring-inset ring-kronos-border hover:bg-kronos-surface-hover">
                  ← Current arbitration
                </button>}
              <button disabled={!canPrev} onClick={() => step(-1)} title="Previous arbitration (selected tiers)" className="w-8 h-8 flex items-center justify-center rounded-lg bg-black/20 ring-1 ring-inset ring-kronos-border text-kronos-text hover:bg-kronos-surface-hover disabled:opacity-30"><ChevronLeft size={16} /></button>
              <button disabled={!canNext} onClick={() => step(1)} title="Next arbitration (selected tiers)" className="w-8 h-8 flex items-center justify-center rounded-lg bg-black/20 ring-1 ring-inset ring-kronos-border text-kronos-text hover:bg-kronos-surface-hover disabled:opacity-30"><ChevronRight size={16} /></button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <TierBadge n={n} large />
            <h2 className="text-[26px] font-semibold tracking-tight text-kronos-text leading-tight min-w-0">
              {n.name}<span className="text-kronos-dim font-normal">, {n.planet}</span>
            </h2>
            <button onClick={() => toggleFav(cur.id)} title={favSet.has(cur.id) ? 'Remove from favorites' : 'Add to favorites'} className={`ml-auto flex-shrink-0 p-1.5 rounded-lg hover:bg-kronos-surface-hover ${favSet.has(cur.id) ? 'text-yellow-400' : 'text-kronos-dim'}`}>
              <Star size={18} fill={favSet.has(cur.id) ? 'currentColor' : 'none'} />
            </button>
          </div>
          <p className="text-sm text-kronos-dim -mt-1">{when}</p>
          {notices.map((t) => <p key={t} className="text-xs px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-500/30">{t}</p>)}
          <div className="flex flex-wrap gap-1.5"><Tags n={n} /></div>
          <div className="flex items-baseline gap-2">
            <span className="text-xs text-kronos-dim">{cdLabel}</span>
            {cdTarget && <span className="text-2xl font-semibold tabular-nums text-kronos-text">{fmtDuration(cdTarget - now)}</span>}
          </div>
          <div className="pt-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-kronos-dim/80 mb-1">Up next</p>
            <div key={page.join(',')} className="arbi-fade space-y-0.5">
              {page.map((j) => upRow(schedule[j], fmtTime(schedule[j].t, fmt), `${nodeInfo(schedule[j].id).mission} · ${nodeInfo(schedule[j].id).planet}`, j === shownIndex))}
              {nextS && upRow(nextS, 'Next S', `${fmtShortDay(nextS.t, fmt)} ${fmtTime(nextS.t, fmt)} · in ${fmtDuration(nextS.t - now)}`, nextS === cur)}
            </div>
          </div>
        </div>
        <div className="min-w-0"><PhotoSlot n={n} large onOpen={setLightbox} /></div>
      </div>
    );
  })();

  // ── Day list ──
  const start = hourNow * HOUR;
  const end = start + range * 86400;
  const todayKey = dayKey(now, fmt), tomorrowKey = dayKey(now + 86400, fmt);
  const days = [];
  let total = 0, shownRows = 0, last = null;
  for (let i = Math.max(0, indexAtOrBefore(schedule, start)); i < schedule.length; i++) {
    const e = schedule[i];
    if (e.t < start) continue;
    if (e.t >= end) break;
    const n = nodeInfo(e.id);
    if (!tierSet.has(n.tier)) continue;
    total++;
    if (shownRows >= rowLimit) continue;
    shownRows++;
    const key = dayKey(e.t, fmt);
    if (!last || last.key !== key) { last = { key, t: e.t, rows: [] }; days.push(last); }
    last.rows.push({ e, n });
  }

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offMin = -new Date().getTimezoneOffset();
  const offset = `UTC${offMin >= 0 ? '+' : '-'}${Math.floor(Math.abs(offMin) / 60)}${Math.abs(offMin) % 60 ? ':' + String(Math.abs(offMin) % 60).padStart(2, '0') : ''}`;

  return (
    <div className="space-y-4">
      <div id="arbi-top" className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-5">{card}</div>

      <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-xs text-kronos-dim">Show <Segmented value={range} options={RANGES} onChange={(v) => { setRange(v); setRowLimit(ROW_LIMIT_STEP); }} /></label>
          <label className="flex items-center gap-2 text-xs text-kronos-dim">Time zone <Segmented value={tz} options={[['local', 'Local'], ['utc', 'UTC']]} onChange={setTz} /></label>
          <label className="flex items-center gap-2 text-xs text-kronos-dim">Clock <Segmented value={clock} options={[['12', '12h'], ['24', '24h'], ['mil', 'Military']]} onChange={setClock} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-kronos-dim mr-1">Tiers</span>
          {TIER_ORDER.map((t) => {
            const on = tierSet.has(t);
            const n = { tier: t, tilesetRank: '' };
            return (
              <button
                key={t}
                aria-pressed={on}
                title={t === 'T' ? 'Other Survival / Disruption nodes, ranked by tileset' : TIER_INFO[t]}
                onClick={() => { setTiers((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t])); setUpPage(null); }}
                className={`flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-lg text-xs font-medium transition ${on ? 'bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border text-kronos-text' : 'opacity-40 hover:opacity-70 text-kronos-dim'}`}>
                <span className={`inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1 rounded-md ring-1 ring-inset ${TIER_STYLE[t]}`}>{t === 'T' ? '#' : t === 'U' ? '–' : t}</span>
                {t === 'T' ? 'Tileset' : t === 'U' ? 'Unranked' : ''}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-kronos-dim/80">
          {tz === 'utc' ? 'Times shown in UTC (universal time).' : `Times shown in your local time (${zone}, ${offset}).`}
          {' '}Click any row to show it in the card above. Star a node to add it to your favorites.
        </p>
      </div>

      {days.length === 0 ?
        <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border py-10 text-center text-sm text-kronos-dim">No arbitrations match these tiers in the selected time range.</div> :
        <div className="space-y-4">
          {days.map((d) => {
            const rel = d.key === todayKey ? 'Today' : d.key === tomorrowKey ? 'Tomorrow' : '';
            return (
              <div key={d.key}>
                <div className="sticky top-0 z-10 flex items-baseline justify-between gap-3 px-1 py-2 bg-kronos-bg">
                  <span className="text-[15px] font-semibold text-kronos-text">{fmtDay(d.t, fmt)}</span>
                  <span className="text-xs text-kronos-dim">{rel ? `${rel} · ` : ''}{d.rows.length} shown</span>
                </div>
                <div className="space-y-1.5">
                  {d.rows.map(({ e, n }) => {
                    const isNow = e.t <= now && now < e.t + HOUR;
                    const isSel = e.t === selectedT;
                    return (
                      <div
                        key={e.t}
                        role="button"
                        tabIndex={0}
                        onClick={() => pick(e.t, true)}
                        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(e.t, true); } }}
                        className={`flex items-center gap-3 p-2.5 rounded-xl ring-1 ring-inset cursor-pointer transition-colors
                          ${isSel ? 'bg-kronos-accent/15 ring-kronos-accent/50' : isNow ? 'bg-kronos-surface ring-kronos-accent/30' : 'bg-kronos-surface ring-kronos-border hover:bg-kronos-surface-hover'}`}>
                        <div className="w-[4.5rem] flex-shrink-0 text-sm tabular-nums text-kronos-text">
                          {fmtTime(e.t, fmt)}
                          {isNow && <span className="block text-[10px] font-semibold uppercase tracking-wider text-kronos-accent">Now</span>}
                        </div>
                        <TierBadge n={n} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[14px] font-semibold text-kronos-text truncate">{n.name} <span className="font-normal text-kronos-dim">· {n.planet}</span></p>
                          <div className="flex flex-wrap gap-1 mt-1"><Tags n={n} /></div>
                        </div>
                        <button
                          onClick={(ev) => { ev.stopPropagation(); toggleFav(e.id); }}
                          title={favSet.has(e.id) ? 'Remove from favorites' : 'Add to favorites'}
                          className={`flex-shrink-0 p-1.5 rounded-lg hover:bg-kronos-surface-hover ${favSet.has(e.id) ? 'text-yellow-400' : 'text-kronos-dim/50 hover:text-kronos-text'}`}>
                          <Star size={15} fill={favSet.has(e.id) ? 'currentColor' : 'none'} />
                        </button>
                        <PhotoSlot n={n} onOpen={setLightbox} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {shownRows < total &&
            <button onClick={() => setRowLimit((l) => l + ROW_LIMIT_STEP)} className="w-full py-2.5 rounded-lg text-[13px] font-medium bg-kronos-surface hover:bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border text-kronos-text">
              Show more · {total - shownRows} left
            </button>}
        </div>
      }
      <p className="text-[11px] text-kronos-dim/60 text-center pt-2">Schedule data from browse.wf. Tier list ranked by Vitus Essence per minute.</p>
      <Lightbox node={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

// ── Favorites ────────────────────────────────────────────────────────────────
function FavoritesView() {
  const schedule = useSchedule();
  const now = useNow(1000);
  const [favorites, setFavorites] = useArbiFavorites();
  const [tz] = useSetting('arbi_tz', DEFAULT_ARBI_SETTINGS.tz);
  const [clock] = useSetting('arbi_clock', DEFAULT_ARBI_SETTINGS.clock);
  const fmt = { tz, clock };
  const [lightbox, setLightbox] = useState(null);
  const favSet = new Set(favorites);
  const toggleFav = (id) => setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const nextFor = (id) => {
    const from = Math.max(0, indexAtOrBefore(schedule, now));
    for (let i = from; i < schedule.length; i++) {
      const e = schedule[i];
      if (e.id === id && e.t + HOUR > now) return e;
    }
    return null;
  };
  const favs = favorites.map((id) => ({ n: nodeInfo(id), next: nextFor(id) }))
    .sort((a, b) => (a.next?.t ?? Infinity) - (b.next?.t ?? Infinity));

  const byTier = TIER_ORDER.map((t) => ({ t, nodes: Object.keys(ARBI_NODES).map(nodeInfo).filter((n) => n.tier === t).sort((a, b) => (a.tilesetRank || 0) - (b.tilesetRank || 0) || a.name.localeCompare(b.name)) }))
    .filter((g) => g.nodes.length);

  return (
    <div className="space-y-6">
      {favs.length === 0 ?
        <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border py-10 px-6 text-center">
          <Star size={22} className="mx-auto mb-2 text-kronos-dim" />
          <p className="text-sm text-kronos-text">No favorite nodes yet</p>
          <p className="text-xs text-kronos-dim mt-1">Star nodes below or in the schedule. They'll show here with when they come up next.</p>
        </div> :
        <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
          {favs.map(({ n, next }) => {
            const live = next && now >= next.t;
            return (
              <div key={n.id} className={`flex items-center gap-3 p-3 rounded-xl ring-1 ring-inset ${live ? 'bg-kronos-accent/10 ring-kronos-accent/40' : 'bg-kronos-surface ring-kronos-border'}`}>
                <PhotoSlot n={n} onOpen={setLightbox} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <TierBadge n={n} />
                    <p className="text-[15px] font-semibold text-kronos-text truncate">{n.name} <span className="font-normal text-kronos-dim">· {n.planet}</span></p>
                  </div>
                  <p className="text-xs text-kronos-dim mt-1">{n.mission} · {n.faction}</p>
                  <p className="text-xs mt-1">
                    {next ?
                      live ? <span className="text-kronos-accent font-medium">Live now · ends in {fmtDuration(next.t + HOUR - now)}</span> :
                        <span className="text-kronos-text">{fmtShortDay(next.t, fmt)} {fmtTime(next.t, fmt)} <span className="text-kronos-dim">· in {fmtDuration(next.t - now)}</span></span> :
                      <span className="text-kronos-dim">Not in the schedule data</span>}
                  </p>
                </div>
                <button onClick={() => toggleFav(n.id)} title="Remove from favorites" className="p-1.5 rounded-lg text-yellow-400 hover:bg-kronos-surface-hover"><Star size={16} fill="currentColor" /></button>
              </div>
            );
          })}
        </div>
      }

      <div>
        <h3 className="text-[17px] font-semibold text-kronos-text mb-1">All arbitration nodes</h3>
        <p className="text-xs text-kronos-dim mb-3">Your tier list, best first. Star any node to follow it.</p>
        <div className="space-y-4">
          {byTier.map((g) =>
            <div key={g.t}>
              <p className="text-xs font-semibold text-kronos-dim mb-1.5">
                {g.t === 'T' ? 'Survival / Disruption, ranked by tileset' : g.t === 'U' ? 'Unranked' : `${g.t} tier`}
                {TIER_INFO[g.t] && g.t !== 'U' ? <span className="font-normal"> — {TIER_INFO[g.t]}</span> : null}
              </p>
              <div className="grid gap-1.5 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                {g.nodes.map((n) =>
                  <button
                    key={n.id}
                    onClick={() => toggleFav(n.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-left ring-1 ring-inset transition-colors ${favSet.has(n.id) ? 'bg-yellow-400/10 ring-yellow-400/40' : 'bg-kronos-surface ring-kronos-border hover:bg-kronos-surface-hover'}`}>
                    <TierBadge n={n} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium text-kronos-text truncate">{n.name} <span className="font-normal text-kronos-dim">· {n.planet}</span></span>
                      <span className="block text-[11px] text-kronos-dim truncate">{n.mission} · {n.faction}</span>
                    </span>
                    <Star size={14} className={favSet.has(n.id) ? 'text-yellow-400' : 'text-kronos-dim/40'} fill={favSet.has(n.id) ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <Lightbox node={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

// ── Alerts ───────────────────────────────────────────────────────────────────
export function arbiAlertMatches(entry, rules, favorites) {
  const n = nodeInfo(entry.id);
  return (rules.favorites && favorites.includes(entry.id)) || rules.tiers.includes(n.tier);
}

function AlertsView() {
  const schedule = useSchedule();
  const now = useNow(1000);
  const [rules, setRules] = useSetting('arbi_alerts', DEFAULT_ARBI_ALERTS);
  const [favorites] = useArbiFavorites();
  const [tz] = useSetting('arbi_tz', DEFAULT_ARBI_SETTINGS.tz);
  const [clock] = useSetting('arbi_clock', DEFAULT_ARBI_SETTINGS.clock);
  const fmt = { tz, clock };
  const r = { ...DEFAULT_ARBI_ALERTS, ...rules };
  const update = (patch) => setRules((prev) => ({ ...DEFAULT_ARBI_ALERTS, ...prev, ...patch }));

  const upcoming = [];
  for (let i = Math.max(0, indexAtOrBefore(schedule, now) + 1); i < schedule.length && upcoming.length < 8; i++) {
    if (arbiAlertMatches(schedule[i], r, favorites)) upcoming.push(schedule[i]);
  }

  const test = () => {
    invoke('show_notification', {
      title: 'Arbitration alert (test)',
      message: 'Tyana Pass (S) starts in 10 minutes',
      image: '', position: getSetting('notif_position', 'top-right'), no_focus: true, silent: true
    }).catch(() => {});
    invoke('play_notification_sound', { sound: getSetting('notif_sound', 'notification1.wav') }).catch(() => {});
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-[15px] font-semibold text-kronos-text flex items-center gap-2"><BellRing size={16} className="text-kronos-accent" />Arbitration alerts</p>
          <p className="text-xs text-kronos-dim mt-0.5">Get a desktop notification before an arbitration you care about starts.</p>
        </div>
        <Toggle checked={!!r.enabled} onChange={(v) => update({ enabled: v })} />
      </div>

      <div className={`rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-4 space-y-4 ${r.enabled ? '' : 'opacity-60'}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-kronos-text w-32">Alert me</span>
          <Segmented value={r.minutes} options={[[0, 'When it starts'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour']]} onChange={(v) => update({ minutes: v })} />
          <span className="text-xs text-kronos-dim">before</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-kronos-text w-32">My favorites</span>
          <Toggle checked={!!r.favorites} onChange={(v) => update({ favorites: v })} />
          <span className="text-xs text-kronos-dim">{favorites.length} starred node{favorites.length === 1 ? '' : 's'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-kronos-text w-32">These tiers</span>
          <div className="flex flex-wrap gap-1.5">
            {TIER_ORDER.map((t) => {
              const on = r.tiers.includes(t);
              return (
                <button
                  key={t}
                  onClick={() => update({ tiers: on ? r.tiers.filter((x) => x !== t) : [...r.tiers, t] })}
                  className={`inline-flex items-center justify-center min-w-[2.25rem] h-8 px-2 rounded-lg text-xs font-semibold ring-1 ring-inset transition ${on ? TIER_STYLE[t] : 'text-kronos-dim ring-kronos-border opacity-50 hover:opacity-80'}`}>
                  {t === 'T' ? 'Tileset' : t === 'U' ? 'Unranked' : t}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <button onClick={test} className="h-8 px-3 rounded-lg text-xs font-medium bg-black/20 ring-1 ring-inset ring-kronos-border text-kronos-text hover:bg-kronos-surface-hover flex items-center gap-1.5"><Bell size={13} />Send a test alert</button>
          <span className="text-[11px] text-kronos-dim">Uses the notification position and sound from Settings → Notifications.</span>
        </div>
      </div>

      <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-4">
        <p className="text-[15px] font-semibold text-kronos-text flex items-center gap-2 mb-2"><CalendarDays size={16} className="text-kronos-dim" />Next matches</p>
        {upcoming.length === 0 ?
          <p className="text-sm text-kronos-dim">Nothing matches yet. Star some nodes or pick tiers above.</p> :
          <div className="space-y-1">
            {upcoming.map((e) => {
              const n = nodeInfo(e.id);
              return (
                <div key={e.t} className="flex items-center gap-3 px-2 py-1.5 rounded-lg">
                  <span className="w-28 flex-shrink-0 text-xs tabular-nums text-kronos-dim">{fmtShortDay(e.t, fmt)} {fmtTime(e.t, fmt)}</span>
                  <TierBadge n={n} />
                  <span className="text-[13px] font-medium text-kronos-text truncate">{n.name} <span className="font-normal text-kronos-dim">· {n.planet} · {n.mission}</span></span>
                  <span className="ml-auto text-xs tabular-nums text-kronos-dim">in {fmtDuration(e.t - now)}</span>
                </div>
              );
            })}
          </div>
        }
      </div>
    </div>
  );
}

// Background alert checker, mounted once in the main window.
export function useArbiAlerts() {
  const { arbys } = useMonitoring();
  const schedule = useMemo(() => parseSchedule(arbys), [arbys]);
  useEffect(() => {
    if (!schedule.length) return;
    const sent = new Set();
    const check = () => {
      const rules = { ...DEFAULT_ARBI_ALERTS, ...(getSetting('arbi_alerts', DEFAULT_ARBI_ALERTS) || {}) };
      if (!rules.enabled) return;
      const favorites = getSetting('arbi_favorites', []) || [];
      const now = nowSec();
      const lead = (rules.minutes || 0) * 60;
      const i0 = Math.max(0, indexAtOrBefore(schedule, now));
      for (let i = i0; i < schedule.length && schedule[i].t <= now + lead + 60; i++) {
        const e = schedule[i];
        if (e.t < now - 60 || sent.has(e.t)) continue;
        if (now < e.t - lead) continue;
        if (!arbiAlertMatches(e, rules, favorites)) continue;
        sent.add(e.t);
        const n = nodeInfo(e.id);
        const mins = Math.max(0, Math.round((e.t - now) / 60));
        invoke('show_notification', {
          title: `Arbitration: ${n.name} (${tierLabel(n)})`,
          message: `${n.mission} · ${n.planet} — ${mins > 0 ? `starts in ${mins} min` : 'starting now'}`,
          image: '', position: getSetting('notif_position', 'top-right'), no_focus: true, silent: true
        }).catch(() => {});
        invoke('play_notification_sound', { sound: getSetting('notif_sound', 'notification1.wav') }).catch(() => {});
      }
    };
    check();
    const id = setInterval(check, 20_000);
    return () => clearInterval(id);
  }, [schedule]);
}

export default function Arbitrations({ view = 'schedule' }) {
  const tr = useTr();
  const titles = {
    schedule: tr('nav.arbitrations', 'Arbitrations'),
    favorites: tr('nav.arb_favorites_title', 'Favorite arbitrations'),
    alerts: tr('nav.arb_alerts_title', 'Arbitration alerts')
  };
  return (
    <PageLayout title={titles[view]}>
      {view === 'favorites' ? <FavoritesView /> : view === 'alerts' ? <AlertsView /> : <ScheduleView />}
    </PageLayout>
  );
}
