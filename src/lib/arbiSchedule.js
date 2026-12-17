// Arbitration schedule helpers: parse arbys.txt, look up node info and tiers,
// format times the way the user picks (local/UTC, 12h/24h/military), and find
// map photos. Ported from the user's Arbitration Guide site (js/app.js).

import { ARBI_NODES, TILESET_RANKS, TIER_INFO, TIER_ORDER } from './arbiData';

export { TIER_ORDER, TILESET_RANKS, TIER_INFO };
export const HOUR = 3600;

// Map photos bundled with the app: src/assets/arbi-maps/<slug>.jpg
const photoModules = import.meta.glob('../assets/arbi-maps/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' });
export const ARBI_PHOTOS = Object.fromEntries(
  Object.entries(photoModules).map(([path, url]) => [path.split('/').pop().replace(/\.[^.]+$/, ''), url])
);

// arbys.txt → [{ t: unixSeconds, id: nodeId }] sorted by time.
export function parseSchedule(text) {
  if (!text) return [];
  const out = [];
  for (const line of text.split('\n')) {
    const [t, id] = line.trim().split(',');
    if (t && id) out.push({ t: Number(t), id: id.trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}

const FALLBACK = { name: '?', planet: '?', mission: 'Unknown', missionType: '', faction: '?', tileset: 'Unknown', tier: 'U', slug: '' };
export function nodeInfo(id) {
  const n = ARBI_NODES[id];
  if (!n) return { ...FALLBACK, id, name: id };
  return { ...n, id, photo: ARBI_PHOTOS[n.slug] || null };
}

// Short label shown in a tier badge.
export function tierLabel(n) {
  if (n.tier === 'T') return `#${n.tilesetRank}`;
  if (n.tier === 'U') return '–';
  return n.tier;
}

export function tierTitle(n) {
  if (n.tier === 'T') return `Ranked by tileset: ${n.tileset} is #${n.tilesetRank} of ${TILESET_RANKS.length} for Survival / Disruption`;
  return TIER_INFO[n.tier] || '';
}

// Grade map for places that only want a short label per node id.
export const ARBI_GRADE_BY_NODE = Object.fromEntries(
  Object.keys(ARBI_NODES).map((id) => [id, tierLabel(ARBI_NODES[id])])
);

// ── Time formatting ─────────────────────────────────────────────────────────
const tzOpt = (tz) => (tz === 'utc' ? { timeZone: 'UTC' } : {});

export function fmtTime(sec, { tz, clock }) {
  if (clock === 'mil') {
    const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...tzOpt(tz) }).formatToParts(sec * 1000);
    return parts.find((p) => p.type === 'hour').value + parts.find((p) => p.type === 'minute').value;
  }
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', hour12: clock === '12', ...tzOpt(tz) }).format(sec * 1000);
}
export const fmtDay = (sec, { tz }) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...tzOpt(tz) }).format(sec * 1000);
export const fmtShortDay = (sec, { tz }) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', ...tzOpt(tz) }).format(sec * 1000);
export const dayKey = (sec, { tz }) =>
  new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', ...tzOpt(tz) }).format(sec * 1000);

export function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const nowSec = () => Date.now() / 1000;

// Last entry that started at or before `sec` (binary search).
export function indexAtOrBefore(schedule, sec) {
  let lo = 0, hi = schedule.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (schedule[mid].t <= sec) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function currentIndex(schedule, now = nowSec()) {
  const i = indexAtOrBefore(schedule, now);
  return i >= 0 && now < schedule[i].t + HOUR ? i : -1;
}

const systemPrefers12h = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false;
export const DEFAULT_ARBI_SETTINGS = {
  range: 7,
  tz: 'local',
  clock: systemPrefers12h ? '12' : '24',
  tiers: TIER_ORDER
};

export const DEFAULT_ARBI_ALERTS = {
  enabled: false,
  minutes: 10,
  favorites: true,
  tiers: ['S']
};
