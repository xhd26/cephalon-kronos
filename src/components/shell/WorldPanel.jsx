// Right-hand world panel: always-visible timers next to every screen.
//
// Tab "Timers": Baro Ki'Teer, open-world cycles, daily reset, arbitration.
// Tab "Fissures": active void fissures, filterable by normal / Steel Path / storm.
// Data comes from the shared MonitoringContext worldstate; nothing is fetched here.

import { useEffect, useMemo, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useUi } from '../../contexts/UiContext';
import { useMonitoring } from '../../contexts/MonitoringContext';
import { resolveGameTerm } from '../../lib/gameTerm';
import { resolveNode, timeRemaining } from '../../lib/warframeUtils';
import { getCurrentArby } from '../../lib/arbitration';
import { useTr } from './shellUtils';

const GRADE_COLORS = {
  S: 'bg-yellow-400 text-black',
  A: 'bg-green-500 text-white',
  B: 'bg-blue-500 text-white',
  C: 'bg-zinc-500 text-white',
  D: 'bg-red-500 text-white',
  F: 'bg-red-900 text-white',
};

function toDate(v) {
  if (!v) return null;
  if (typeof v === 'object' && v.$date) return new Date(parseInt(v.$date.$numberLong, 10));
  return new Date(v);
}

// Re-render on an interval so countdowns move without new worldstate data.
function useNow(ms) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

function Section({ icon, title, right, children }) {
  return (
    <section className="px-3 py-3 border-b border-white/5">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          {icon && <img src={icon} alt="" className="w-4 h-4 object-contain flex-shrink-0" />}
          <h3 className="text-[11px] font-black uppercase tracking-[0.15em] text-kronos-dim truncate">{title}</h3>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, time, highlight = false }) {
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-kronos-panel/40 hover:bg-white/[0.04] transition-colors">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-kronos-text truncate">{label}</p>
        {value && <p className={`text-[11px] font-bold uppercase leading-tight truncate ${highlight ? 'text-kronos-accent' : 'text-kronos-dim'}`}>{value}</p>}
      </div>
      {time && <span className="text-xs font-mono text-kronos-text/80 flex-shrink-0">{time}</span>}
    </div>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 h-10 text-[11px] font-black uppercase tracking-[0.15em] border-b-2 transition-colors
        ${active ? 'border-kronos-accent text-kronos-text' : 'border-transparent text-kronos-dim hover:text-kronos-text'}`}>
      {children}
    </button>
  );
}

export default function WorldPanel({ iconsPath }) {
  const { t, locale } = useUi();
  const tr = useTr();
  const { worldState: ws, arbys, ERg, dict, arbyTiers } = useMonitoring();
  const [tab, setTab] = useState('timers');
  const [fissureKind, setFissureKind] = useState('normal');
  const now = useNow(30_000);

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
  }[raw] ?? raw);

  const cycles = [
    { key: 'cetus', label: resolveGameTerm('/Lotus/Language/Locations/CetusHub', locale), data: ws?.cetusCycle, state: (d) => stateLabel(d.state) },
    { key: 'vallis', label: resolveGameTerm('/Lotus/Language/Locations/VenusLandscape', locale), data: ws?.vallisCycle, state: (d) => stateLabel(d.state) },
    {
      key: 'cambion', label: resolveGameTerm('/Lotus/Language/InfestedMicroplanet/SolarMapDeimosLandscapeName', locale), data: ws?.cambionCycle,
      state: (d) => typeof d.active === 'boolean' ? stateLabel(d.active ? 'Fass' : 'Vome') : stateLabel(d.active || d.state || '?'),
    },
    { key: 'zariman', label: resolveGameTerm('/Lotus/Language/Zariman/ZarimanRegionName', locale), data: ws?.zarimanCycle, state: (d) => stateLabel(d.state) },
    { key: 'duviri', label: resolveGameTerm('/Lotus/Language/Duviri/Duviri', locale), data: ws?.duviriCycle, state: (d) => stateLabel(d.state) },
  ].filter((c) => c.data);

  const dailyReset = new Date(new Date(now).setUTCHours(24, 0, 0, 0));

  const arby = useMemo(() => {
    const a = getCurrentArby(arbys, ERg);
    return a ? { ...a, grade: arbyTiers?.[a.node] || 'F' } : null;
  }, [arbys, ERg, arbyTiers, now]);

  const fissures = useMemo(() => {
    const all = [...(ws?.fissures || []), ...(ws?.voidStorms || [])];
    return all.filter((f) => {
      const exp = toDate(f.expiry);
      if (!exp || exp <= now) return false;
      if (fissureKind === 'normal') return !f.isStorm && !f.isHard;
      if (fissureKind === 'steel') return f.isHard && !f.isStorm;
      return f.isStorm;
    }).sort((a, b) => (a.tierNum ?? 0) - (b.tierNum ?? 0));
  }, [ws, fissureKind, now]);

  const baro = ws?.voidTrader;

  return (
    <aside className="w-80 flex-shrink-0 h-full flex flex-col glass-panel border-0 border-l border-white/5 overflow-hidden">
      <div className="flex flex-shrink-0 border-b border-white/5">
        <TabButton active={tab === 'timers'} onClick={() => setTab('timers')}>{tr('shell.tab_timers', 'Timers')}</TabButton>
        <TabButton active={tab === 'fissures'} onClick={() => setTab('fissures')}>{tr('shell.tab_fissures', 'Fissures')}</TabButton>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {!ws &&
          <p className="px-4 py-6 text-xs text-kronos-dim italic">{t('ui.dashboard.loading_data')}</p>
        }

        {ws && tab === 'timers' &&
          <>
            {baro &&
              <Section icon={icon('BaroKiTeerFlat')} title={resolveGameTerm('/Lotus/Language/G1Quests/VoidTraderName', locale)}>
                <Row
                  label={baro.node}
                  value={baro.active ? tr('shell.baro_here', 'Here now') : tr('shell.baro_away', 'Arriving')}
                  highlight={baro.active}
                  time={timeRemaining(baro.active ? baro.expiry : baro.activation, t)} />
              </Section>
            }

            <Section icon={icon('DailyTimerIcon')} title={t('ui.dashboard.world_timers')}>
              <div className="space-y-1">
                {cycles.map((c) =>
                  <Row key={c.key} label={c.label} value={c.state(c.data)} highlight time={timeRemaining(c.data.expiry, t)} />
                )}
                <Row label={t('ui.dashboard.timers_daily_reset')} time={timeRemaining(dailyReset, t)} />
              </div>
            </Section>

            <Section
              icon={icon('EliteAlertIconSimple')}
              title={t('ui.dashboard.arbitration')}
              right={arby && <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${GRADE_COLORS[arby.grade] || GRADE_COLORS.F}`}>{arby.grade}</span>}>
              {arby ?
                <Row
                  label={resolveNode(arby.node, dict, ERg, locale)}
                  value={resolveNode(arby.type, dict, ERg, locale)}
                  highlight
                  time={timeRemaining(arby.ts + 3600000, t)} /> :
                <p className="text-xs text-kronos-dim italic">{t('ui.dashboard.loading_data')}</p>
              }
            </Section>
          </>
        }

        {ws && tab === 'fissures' &&
          <Section icon={icon('VoidTearIcon')} title={tr('shell.tab_fissures', 'Fissures')}>
            <div className="flex gap-1 mb-2">
              {[
                ['normal', t('ui.dashboard.fissure_normal')],
                ['steel', t('ui.dashboard.fissure_steel_path')],
                ['storm', t('ui.dashboard.fissure_void_storm')],
              ].map(([id, label]) =>
                <button
                  key={id}
                  onClick={() => setFissureKind(id)}
                  className={`flex-1 h-7 rounded text-[10px] font-bold uppercase tracking-wider transition-colors
                    ${fissureKind === id ? 'bg-kronos-accent/20 text-kronos-accent border border-kronos-accent/40' : 'bg-white/[0.03] text-kronos-dim border border-white/5 hover:text-kronos-text'}`}>
                  {label}
                </button>
              )}
            </div>
            <div className="space-y-1">
              {fissures.length === 0 &&
                <p className="text-xs text-kronos-dim italic px-1 py-2">{tr('shell.no_fissures', 'No active fissures')}</p>
              }
              {fissures.map((f, i) =>
                <Row
                  key={`${f.node}-${i}`}
                  label={`${f.tier} · ${f.missionType}`}
                  value={f.node}
                  time={timeRemaining(f.expiry, t)} />
              )}
            </div>
          </Section>
        }
      </div>
    </aside>
  );
}
