// Right-hand world panel, always visible beside every screen.
//
// Tab "Timers": Baro Ki'Teer and arbitration cards, daily reset, then a grid
// of open-world cycle cards with live countdowns.
// Tab "Fissures": active void fissures, filterable by normal / Steel Path / storm.
// Data comes from the shared MonitoringContext worldstate; nothing is fetched here.

import { useEffect, useMemo, useState } from 'react';
import { Globe2, RotateCcw, PanelRightClose } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useUi } from '../../contexts/UiContext';
import { useMonitoring } from '../../contexts/MonitoringContext';
import { resolveGameTerm } from '../../lib/gameTerm';
import { resolveNode } from '../../lib/warframeUtils';
import { getCurrentArby } from '../../lib/arbitration';
import { useTr } from './shellUtils';

// Badge colours for the user's arbitration tier list (S/A/B/C/D, SP = special,
// #n = Survival/Disruption ranked by tileset, – = unranked).
const GRADE_COLORS = {
  S: 'bg-amber-400 text-black',
  A: 'bg-orange-500 text-black',
  B: 'bg-sky-500 text-black',
  C: 'bg-emerald-500 text-black',
  D: 'bg-zinc-500 text-white',
  SP: 'bg-violet-500 text-white',
  F: 'bg-transparent text-kronos-dim ring-1 ring-inset ring-white/20',
};

function toMs(v) {
  if (!v) return null;
  if (typeof v === 'object' && v.$date) return parseInt(v.$date.$numberLong, 10);
  const ms = new Date(v).getTime();
  return Number.isNaN(ms) ? null : ms;
}

// "2d 4h" over a day, otherwise "1h 29m 31s" / "17m 33s" / "45s".
function countdown(expiry, now) {
  const end = toMs(expiry);
  if (end == null) return '';
  let s = Math.max(0, Math.floor((end - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function useNow(ms) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

// "SURVIVAL" / "joy" → "Survival" / "Joy".
function titleCase(s) {
  if (!s || typeof s !== 'string') return s;
  return s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

const CARD = 'rounded-lg bg-kronos-surface ring-1 ring-inset ring-kronos-border';

function Thumb({ src, round = false }) {
  if (!src) {
    return (
      <div className={`w-8 h-8 flex-shrink-0 bg-black/30 flex items-center justify-center text-kronos-accent ${round ? 'rounded-full' : 'rounded-md'}`}>
        <Globe2 size={18} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className={`w-8 h-8 flex-shrink-0 object-cover bg-black/30 ${round ? 'rounded-full' : 'rounded-md'}`}
      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
  );
}

// Big card for the top row (Baro, arbitration).
function FeatureCard({ icon, title, sub, line, right }) {
  return (
    <div className={`${CARD} p-2.5 flex items-center gap-2.5 min-w-0`}>
      <Thumb src={icon} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <p className="text-[13px] font-semibold text-kronos-text truncate">{title}</p>
          {right}
        </div>
        {sub && <p className="text-xs text-kronos-dim truncate">{sub}</p>}
        <p className="text-xs text-kronos-dim tabular-nums truncate">{line}</p>
      </div>
    </div>
  );
}

function CycleCard({ icon, name, state, time, wide = false }) {
  return (
    <div className={`${CARD} p-2.5 flex flex-col gap-2 min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <div className="flex items-center gap-2 min-w-0">
        <Thumb src={icon} round />
        <p className="text-[13px] font-semibold text-kronos-text truncate">{name}</p>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-kronos-accent truncate">{state}</span>
        <span className="text-[13px] font-medium text-kronos-text tabular-nums whitespace-nowrap">{time}</span>
      </div>
    </div>
  );
}

function TabPill({ active, onClick, icon, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 h-9 flex items-center justify-center gap-2 rounded-lg text-[13px] font-medium transition-colors
        ${active ?
          'bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40' :
          'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
      {icon}
      {children}
    </button>
  );
}

export default function WorldPanel({ iconsPath, onClose }) {
  const { t, locale } = useUi();
  const tr = useTr();
  const { worldState: ws, arbys, ERg, dict, arbyTiers } = useMonitoring();
  const [tab, setTab] = useState('timers');
  const [fissureKind, setFissureKind] = useState('normal');
  const now = useNow(1000);

  const icon = (name) => iconsPath ? convertFileSrc(`${iconsPath}/${name}.png`) : null;

  const stateLabel = (raw) => ({
    Day: t('ui.dashboard.timer_day'),
    Night: t('ui.dashboard.timer_night'),
    Warm: t('ui.dashboard.timer_warm'),
    Cold: t('ui.dashboard.timer_cold'),
    Fass: t('ui.dashboard.timer_fass'),
    Vome: t('ui.dashboard.timer_vome'),
    Sorrow: t('ui.dashboard.timer_sorrow'),
    Fear: t('ui.dashboard.timer_fear'),
    Joy: t('ui.dashboard.timer_joy'),
    Anger: t('ui.dashboard.timer_anger'),
    Envy: t('ui.dashboard.timer_envy'),
    Corpus: resolveGameTerm('/Lotus/Language/Game/Faction_CorpusUC', locale),
    Grineer: resolveGameTerm('/Lotus/Language/Game/Faction_GrineerUC', locale),
  }[raw] ?? titleCase(raw));

  const cycles = [
    { key: 'earth', icon: null, label: tr('shell.earth', 'Earth'), data: ws?.earthCycle, state: (d) => stateLabel(d.state) },
    { key: 'cetus', icon: 'IconPlainsOfEidolon', label: resolveGameTerm('/Lotus/Language/Locations/CetusHub', locale), data: ws?.cetusCycle, state: (d) => stateLabel(d.state) },
    { key: 'vallis', icon: 'VallisLandscape', label: resolveGameTerm('/Lotus/Language/Locations/VenusLandscape', locale), data: ws?.vallisCycle, state: (d) => stateLabel(d.state) },
    {
      key: 'cambion', icon: 'IconNecralisk', label: resolveGameTerm('/Lotus/Language/InfestedMicroplanet/SolarMapDeimosLandscapeName', locale), data: ws?.cambionCycle,
      state: (d) => typeof d.active === 'boolean' ? stateLabel(d.active ? 'Fass' : 'Vome') : stateLabel(d.active || d.state || '?'),
    },
    { key: 'zariman', icon: 'MiniMapZariman', label: resolveGameTerm('/Lotus/Language/Zariman/ZarimanRegionName', locale), data: ws?.zarimanCycle, state: (d) => stateLabel(d.state) },
    { key: 'duviri', icon: 'DuviriFragment', label: resolveGameTerm('/Lotus/Language/Duviri/Duviri', locale), data: ws?.duviriCycle, state: (d) => stateLabel(d.state) },
  ].filter((c) => c.data);

  const dailyReset = new Date(now).setUTCHours(24, 0, 0, 0);

  // Arbitration only changes hourly; recompute once a minute, not every tick.
  const minute = Math.floor(now / 60000);
  const arby = useMemo(() => {
    const a = getCurrentArby(arbys, ERg);
    return a ? { ...a, grade: arbyTiers?.[a.node] || '–' } : null;
  }, [arbys, ERg, arbyTiers, minute]);

  const fissures = useMemo(() => {
    const all = [...(ws?.fissures || []), ...(ws?.voidStorms || [])];
    return all.filter((f) => {
      const exp = toMs(f.expiry);
      if (exp == null || exp <= Date.now()) return false;
      if (fissureKind === 'normal') return !f.isStorm && !f.isHard;
      if (fissureKind === 'steel') return f.isHard && !f.isStorm;
      return f.isStorm;
    }).sort((a, b) => (a.tierNum ?? 0) - (b.tierNum ?? 0));
  }, [ws, fissureKind, minute]);

  const baro = ws?.voidTrader;

  return (
    <aside className="w-[22rem] flex-shrink-0 h-full flex flex-col glass-panel rounded-xl border-kronos-border overflow-hidden">
      <div className="flex gap-1 p-2 flex-shrink-0">
        <TabPill active={tab === 'timers'} onClick={() => setTab('timers')} icon={<Globe2 size={16} />}>
          {tr('shell.tab_timers', 'Timers & events')}
        </TabPill>
        <TabPill
          active={tab === 'fissures'}
          onClick={() => setTab('fissures')}
          icon={icon('VoidTearIcon') ? <img src={icon('VoidTearIcon')} alt="" className="w-4 h-4 object-contain" /> : null}>
          {tr('shell.tab_fissures', 'Fissures')}
        </TabPill>
        {onClose &&
          <button
            onClick={onClose}
            title={tr('shell.hide_world_panel', 'Hide timers')}
            aria-label={tr('shell.hide_world_panel', 'Hide timers')}
            className="w-9 flex-shrink-0 flex items-center justify-center rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover transition-colors">
            <PanelRightClose size={17} />
          </button>
        }
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar px-2 pb-2">
        {!ws &&
          <p className="px-2 py-6 text-sm text-kronos-dim">{t('ui.dashboard.loading_data')}</p>
        }

        {ws && tab === 'timers' &&
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              {baro &&
                <FeatureCard
                  icon={icon('BaroKiTeerFlat')}
                  title={resolveGameTerm('/Lotus/Language/G1Quests/VoidTraderName', locale)}
                  line={baro.active ?
                    tr('shell.baro_leaves', 'Leaves in {time}', { time: countdown(baro.expiry, now) }) :
                    tr('shell.baro_arrives', 'Arrives in {time}', { time: countdown(baro.activation, now) })} />
              }
              <FeatureCard
                icon={icon('EliteAlertIconSimple')}
                title={arby ? resolveNode(arby.node, dict, ERg, locale) : t('ui.dashboard.arbitration')}
                sub={arby ? titleCase(resolveNode(arby.type, dict, ERg, locale)) : null}
                line={arby ? tr('shell.ends_in', 'Ends in {time}', { time: countdown(arby.ts + 3600000, now) }) : t('ui.dashboard.loading_data')}
                right={arby && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${GRADE_COLORS[arby.grade] || GRADE_COLORS.F}`}>{arby.grade}</span>} />
            </div>

            <div className={`${CARD} px-3 h-10 flex items-center justify-between`}>
              <span className="flex items-center gap-2 text-[13px] font-medium text-kronos-text">
                <RotateCcw size={14} className="text-kronos-dim" />
                {t('ui.dashboard.timers_daily_reset')}
              </span>
              <span className="text-[13px] font-medium tabular-nums">{countdown(dailyReset, now)}</span>
            </div>

            <p className="px-1 pt-1 text-xs font-medium text-kronos-dim">{tr('shell.world_cycles', 'World cycles')}</p>
            <div className="grid grid-cols-2 gap-2">
              {cycles.map((c, i) =>
                <CycleCard
                  key={c.key}
                  icon={c.icon ? icon(c.icon) : null}
                  name={c.label}
                  state={c.state(c.data)}
                  time={countdown(c.data.expiry, now)}
                  wide={i === cycles.length - 1 && cycles.length % 2 === 1} />
              )}
            </div>
          </div>
        }

        {ws && tab === 'fissures' &&
          <div className="flex flex-col gap-2">
            <div className="flex gap-1 p-1 rounded-lg bg-black/20">
              {[
                ['normal', t('ui.dashboard.fissure_normal')],
                ['steel', t('ui.dashboard.fissure_steel_path')],
                ['storm', t('ui.dashboard.fissure_void_storm')],
              ].map(([id, label]) =>
                <button
                  key={id}
                  onClick={() => setFissureKind(id)}
                  className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors
                    ${fissureKind === id ? 'bg-kronos-surface-hover text-kronos-text' : 'text-kronos-dim hover:text-kronos-text'}`}>
                  {label}
                </button>
              )}
            </div>
            {fissures.length === 0 &&
              <p className="px-2 py-4 text-sm text-kronos-dim">{tr('shell.no_fissures', 'No active fissures')}</p>
            }
            {fissures.map((f, i) =>
              <div key={`${f.node}-${i}`} className={`${CARD} px-3 py-2 flex items-center justify-between gap-2`}>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-kronos-text truncate">{f.tier} · {f.missionType}</p>
                  <p className="text-xs text-kronos-dim truncate">{f.node}</p>
                </div>
                <span className="text-[13px] font-medium tabular-nums whitespace-nowrap">{countdown(f.expiry, now)}</span>
              </div>
            )}
          </div>
        }
      </div>
    </aside>
  );
}
