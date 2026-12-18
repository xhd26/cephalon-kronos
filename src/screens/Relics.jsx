/**
 * Relics.jsx — Relic planner
 *
 * One card per relic: picture with how many you own, vaulted/unvaulted badge,
 * a refinement table (owned count, average platinum and ducats per opening for
 * the chosen squad size), and the six rewards with how many of each part you
 * own and a check when the item it builds is already mastered.
 *
 * Views: All relics (owned + missing), Owned, Missing.
 */
import { useState, useMemo, useEffect } from 'react';
import { useUi } from '../contexts/UiContext';
import { resolveGameTerm } from '../lib/gameTerm';
import { Search, Users, Lock, Unlock, CheckCircle2, ArrowUpDown, ArrowDown, ArrowUp, Boxes, Package, PackageX } from 'lucide-react';
import { PageLayout, Input, MonitorState, Tooltip } from '../components/UI';
import { useMonitoring } from '../contexts/MonitoringContext';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getRelicEV } from '../lib/relicParser';
import { FitGrid, GridSizeControl, useGridSize } from '../components/FitGrid';
import { getSetting, setSetting } from '../lib/settings';
import { useDebounced } from '../lib/useDebounced';

const ERA_ORDER = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];
const REFINEMENTS = ['Intact', 'Exceptional', 'Flawless', 'Radiant'];
const RARITY_BAR = { COMMON: 'bg-[#b07a4a]', UNCOMMON: 'bg-zinc-300', RARE: 'bg-amber-300' };
const ACTIVE = 'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50';
const IDLE = 'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover';
const norm = (un) => (un || '').replace('/StoreItems/', '/');

export default function Relics() {
  const { t, locale } = useUi();
  const tl = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
  const { inventoryData, rawInventory, isInventoryLoading, allPrices, isPriceLoading, priceFetchProgress } = useMonitoring();
  const [view, setView] = useState(() => getSetting('relics_view', 'owned') || 'owned');
  const [searchQuery, setSearchQuery] = useState('');
  const searchTerm = useDebounced(searchQuery, 150);
  const [era, setEra] = useState('All');
  const [vault, setVault] = useState('All'); // All | Unvaulted | Vaulted
  const [squadSize, setSquadSize] = useState(() => Number(getSetting('relics_squad', 1)) || 1);
  const [sortMode, setSortMode] = useState('name'); // name | plat | ducats
  const [sortDesc, setSortDesc] = useState(false);
  const [iconsPath, setIconsPath] = useState('');
  const [uiPath, setUiPath] = useState('');
  const cardSize = useGridSize('grid_size_v2.relics');

  useEffect(() => { invoke('get_icons_path').then(setIconsPath).catch(() => {}); }, []);
  useEffect(() => { invoke('get_ui_path').then(setUiPath).catch(() => {}); }, []);
  const iconSrc = (name) => (iconsPath ? convertFileSrc(`${iconsPath}/${name}.png`) : null);
  const changeView = (v) => { setView(v); setSetting('relics_view', v).catch?.(() => {}); };
  const changeSquad = (n) => { setSquadSize(n); setSetting('relics_squad', n).catch?.(() => {}); };

  // How many of each item the player has (parts, blueprints, resources).
  const ownedCounts = useMemo(() => {
    const m = new Map();
    for (const arr of [rawInventory?.MiscItems, rawInventory?.Recipes]) {
      for (const it of arr ?? []) {
        if (!it?.ItemType) continue;
        m.set(norm(it.ItemType), (m.get(norm(it.ItemType)) ?? 0) + (it.ItemCount ?? 1));
      }
    }
    return m;
  }, [rawInventory]);

  // Part -> is the item it builds already mastered?
  const partMastered = useMemo(() => {
    const out = new Map();
    const byName = new Map((inventoryData?.all ?? []).map((i) => [i.name, i]));
    for (const set of Object.values(inventoryData?.primeSets ?? {})) {
      const parent = byName.get(set.name) ?? byName.get(`${set.name} Prime`);
      for (const p of set.parts ?? []) if (p.unique_name) out.set(norm(p.unique_name), !!parent?.mastered);
    }
    return out;
  }, [inventoryData]);

  const relics = useMemo(() => {
    const owned = inventoryData?.relics ?? [];
    const missing = inventoryData?.missingRelics ?? [];
    const list = view === 'owned' ? owned : view === 'missing' ? missing : [...owned, ...missing];
    const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = list.filter((r) => {
      if (era !== 'All' && r.era !== era) return false;
      if (vault === 'Vaulted' && !r.vaulted) return false;
      if (vault === 'Unvaulted' && r.vaulted) return false;
      if (!words.length) return true;
      const hay = (r.name + ' ' + (r.rewards ?? []).map((x) => x.name).join(' ')).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const enriched = filtered.map((r) => {
      const rewards = [...(r.rewards ?? [])].sort((a, b) => a.tier - b.tier).map((x) => ({ ...x, plat: allPrices?.[x.uniqueName] ?? 0 }));
      const ownedLevels = REFINEMENTS.filter((q) => (r.refinements?.[q] ?? 0) > 0);
      const rows = (ownedLevels.length ? ownedLevels : ['Intact', 'Radiant']).map((q) => ({
        q, count: r.refinements?.[q] ?? 0,
        plat: getRelicEV(rewards, q, squadSize, 'plat'),
        ducats: getRelicEV(rewards, q, squadSize, 'ducats')
      }));
      const total = REFINEMENTS.reduce((s, q) => s + (r.refinements?.[q] ?? 0), 0);
      const best = rows.reduce((a, b) => (b.plat > a.plat ? b : a), rows[0]);
      return { ...r, rewards, rows, total, bestPlat: best?.plat ?? 0, bestDucats: Math.max(...rows.map((x) => x.ducats)) };
    });
    enriched.sort((a, b) => {
      let d = 0;
      if (sortMode === 'plat') d = b.bestPlat - a.bestPlat;
      else if (sortMode === 'ducats') d = b.bestDucats - a.bestDucats;
      else d = (ERA_ORDER.indexOf(a.era) - ERA_ORDER.indexOf(b.era)) || a.name.localeCompare(b.name, undefined, { numeric: true });
      return sortDesc ? -d : d;
    });
    return enriched;
  }, [inventoryData, view, era, vault, searchTerm, allPrices, squadSize, sortMode, sortDesc]);

  const ownedTotal = (inventoryData?.relics ?? []).reduce((s, r) => s + REFINEMENTS.reduce((a, q) => a + (r.refinements?.[q] ?? 0), 0), 0);
  const eras = ['All', ...ERA_ORDER.filter((e) => [...(inventoryData?.relics ?? []), ...(inventoryData?.missingRelics ?? [])].some((r) => r.era === e))];

  const sortBtn = (id, label, icon) =>
    <button
      key={id}
      onClick={() => { if (sortMode === id) setSortDesc((d) => !d); else { setSortMode(id); setSortDesc(false); } }}
      className={`h-full px-2.5 rounded-md text-[13px] font-medium transition-all flex items-center gap-1 ${sortMode === id ? ACTIVE : IDLE}`}>
      {icon && <img loading="lazy" decoding="async" src={icon} className="w-3.5 h-3.5 object-contain" alt="" />}{label}
      {sortMode === id && (sortDesc ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </button>;

  const headerPanel =
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-10">
          {[['all', tl('relics.view_all', 'All relics'), Boxes], ['owned', tl('relics.view_owned', 'Owned'), Package], ['missing', tl('relics.view_missing', 'Missing'), PackageX]].map(([id, label, Icon]) =>
            <button key={id} onClick={() => changeView(id)} className={`h-full px-3 rounded-md text-[13px] font-medium transition-all flex items-center gap-2 ${view === id ? ACTIVE : IDLE}`}>
              <Icon size={14} />{label}
            </button>
          )}
        </div>
        <div className="relative flex-1 min-w-[200px] group">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-kronos-dim group-focus-within:text-kronos-accent transition-colors" size={16} />
          <Input
            placeholder={t('relics.search')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-10 bg-black/20 border-0 ring-1 ring-inset ring-kronos-border focus:ring-kronos-accent/50 text-sm" />
        </div>
        <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-10" title={tl('relics.players_opening', 'Players opening this relic')}>
          <Users size={14} className="text-kronos-dim mx-1.5" />
          {[1, 2, 3, 4].map((n) =>
            <button key={n} onClick={() => changeSquad(n)} className={`h-full min-w-[2rem] px-2 rounded-md text-[13px] font-medium transition-all ${squadSize === n ? ACTIVE : IDLE}`}>{n}</button>
          )}
        </div>
        <GridSizeControl size={cardSize} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {eras.map((e) =>
          <button key={e} onClick={() => setEra(e)} className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-all flex items-center gap-1.5 ${era === e ? ACTIVE : IDLE}`}>
            {e !== 'All' && iconSrc(e) && <img loading="lazy" decoding="async" src={iconSrc(e)} className="w-4 h-4 object-contain" alt="" />}
            {e === 'All' ? t('relics.all') : t('eras.' + e)}
          </button>
        )}
        <span className="w-px h-5 bg-kronos-border mx-1" />
        {[['All', tl('relics.filter_any', 'Any')], ['Unvaulted', tl('relics.badge_unvaulted', 'Unvaulted')], ['Vaulted', tl('relics.badge_vaulted_word', 'Vaulted')]].map(([id, label]) =>
          <button key={id} onClick={() => setVault(id)} className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-all ${vault === id ? ACTIVE : IDLE}`}>{label}</button>
        )}
        <div className="ml-auto flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-9">
          <ArrowUpDown size={13} className="text-kronos-dim mx-1.5" />
          {sortBtn('name', t('relics.sort_name'))}
          {sortBtn('plat', tl('relics.sort_plat_short', 'Platinum'), iconSrc('Platinum'))}
          {sortBtn('ducats', tl('relics.sort_ducats_short', 'Ducats'), iconSrc('Ducats'))}
        </div>
        {inventoryData?.account &&
          <div className="flex items-center gap-2 h-9 px-2.5 rounded-lg bg-black/20 ring-1 ring-inset ring-kronos-border" title={resolveGameTerm('/Lotus/Language/Items/VoidTearDrop', locale)}>
            {uiPath && <img loading="lazy" decoding="async" src={convertFileSrc(`${uiPath}/VoidTraces.png`)} alt="" className="w-5 h-5 object-contain" />}
            <span className="text-[13px] font-semibold text-kronos-text tabular-nums">{inventoryData.account.void_traces}<span className="text-kronos-dim font-normal"> / {inventoryData.account.void_traces_max}</span></span>
          </div>}
      </div>
      <p className="text-[11px] text-kronos-dim/80 -mt-1">
        {tl('relics.values_note', 'Average values for opening one relic')} · {squadSize} {squadSize === 1 ? tl('relics.player', 'player') : tl('relics.players', 'players')}
        {isPriceLoading && <span className="text-kronos-accent"> · {priceFetchProgress ? `fetching prices ${priceFetchProgress.current}/${priceFetchProgress.total}` : t('ui.inventory.fetching_prices')}</span>}
      </p>
    </div>;

  const renderCard = (r) =>
    <div key={r.unique_name + (r.owned ? '' : '-m')} className={`card-rim rounded-xl overflow-hidden flex flex-col bg-kronos-surface bg-gradient-to-b from-amber-200/[0.07] to-transparent ${r.owned ? '' : 'opacity-75 hover:opacity-100'}`}>
      {/* Header */}
      <div className="flex items-center gap-3 px-3 pt-3 pb-2.5">
        <div className="relative w-16 h-16 rounded-lg bg-black/25 flex items-center justify-center flex-shrink-0 p-1">
          {r.image ? <img src={r.image} alt="" loading="lazy" className="max-w-full max-h-full object-contain" /> : <Boxes size={22} className="text-kronos-dim" />}
          <span className="absolute -bottom-1.5 -right-1.5 h-5 px-1.5 rounded-md bg-kronos-bg ring-1 ring-inset ring-white/15 text-[12px] font-bold leading-5 text-kronos-text tabular-nums">×{r.total}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[20px] font-semibold text-kronos-text leading-tight truncate">{r.name.replace(/ Relic$/, '')}</p>
          <span className={`inline-flex items-center gap-1 mt-1 h-6 px-2 rounded-md text-xs font-medium ring-1 ring-inset ${r.vaulted ? 'bg-amber-500/10 text-amber-300 ring-amber-500/30' : 'bg-black/20 text-kronos-text/85 ring-kronos-border'}`}>
            {r.vaulted ? <Lock size={12} /> : <Unlock size={12} />}{r.vaulted ? tl('relics.badge_vaulted_word', 'Vaulted') : tl('relics.badge_unvaulted', 'Unvaulted')}
          </span>
        </div>
      </div>

      {/* Refinement table */}
      <div className="mx-3 rounded-lg bg-black/20 ring-1 ring-inset ring-white/[0.06] overflow-hidden">
        <div className="grid grid-cols-[1fr_3.5rem_3.5rem_3.5rem] items-center gap-2 px-3 h-7 text-[11px] text-kronos-dim border-b border-white/[0.06]">
          <span>{tl('relics.col_refinement', 'Refinement')}</span>
          <span className="text-right">{tl('relics.col_owned', 'Owned')}</span>
          <span className="flex items-center justify-end gap-1">{iconSrc('Platinum') && <img loading="lazy" decoding="async" src={iconSrc('Platinum')} className="w-3.5 h-3.5" alt="" />}Avg.</span>
          <span className="flex items-center justify-end gap-1">{iconSrc('Ducats') && <img loading="lazy" decoding="async" src={iconSrc('Ducats')} className="w-3.5 h-3.5" alt="" />}Avg.</span>
        </div>
        {r.rows.map((row) =>
          <div key={row.q} className="grid grid-cols-[1fr_3.5rem_3.5rem_3.5rem] items-center gap-2 px-3 h-8 text-[14px]">
            <span className="text-kronos-text">{t(`relics.refinement_${row.q.toLowerCase()}`) === `relics.refinement_${row.q.toLowerCase()}` ? row.q : t(`relics.refinement_${row.q.toLowerCase()}`)}</span>
            <span className={`text-right tabular-nums ${row.count > 0 ? 'text-kronos-dim' : 'text-kronos-dim/50'}`}>×{row.count}</span>
            <span className="text-right tabular-nums font-semibold text-kronos-text">{isPriceLoading ? '…' : row.plat.toFixed(1)}</span>
            <span className="text-right tabular-nums font-semibold text-amber-200">{row.ducats.toFixed(1)}</span>
          </div>
        )}
      </div>

      {/* Rewards */}
      <div className="grid grid-cols-2 gap-1.5 p-3">
        {r.rewards.map((x, i) => {
          const have = ownedCounts.get(norm(x.uniqueName)) ?? 0;
          const mastered = partMastered.get(norm(x.uniqueName));
          return (
            <Tooltip
              key={i}
              position="top"
              content={
                <div className="space-y-0.5">
                  <p className="text-[12px] font-semibold text-kronos-text">{x.name}</p>
                  <p className="text-[11px] text-kronos-dim">{x.rarity === 'RARE' ? 'Rare' : x.rarity === 'UNCOMMON' ? 'Uncommon' : 'Common'}{x.plat > 0 ? ` · ${x.plat} plat` : ''}{x.ducats > 0 ? ` · ${x.ducats} ducats` : ''}</p>
                  {mastered && <p className="text-[11px] text-emerald-300">Item already mastered</p>}
                </div>
              }>
              <div className={`relative flex items-center gap-2 pl-2.5 pr-2 py-1.5 rounded-lg ring-1 ring-inset min-w-0 ${have > 0 ? 'bg-amber-200/[0.08] ring-amber-200/25' : 'bg-black/25 ring-white/[0.06]'}`}>
                <span className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r ${RARITY_BAR[x.rarity] || RARITY_BAR.COMMON}`} />
                <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
                  {x.image ? <img src={x.image} alt="" loading="lazy" className="max-w-full max-h-full object-contain" /> : <Boxes size={16} className="text-kronos-dim/50" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-kronos-text truncate">{x.name}</p>
                  <p className="flex items-center gap-1.5 text-[12px] leading-tight">
                    {have > 0 && <span className="text-amber-200 tabular-nums">{tl('relics.col_owned', 'Owned')} ×{have}</span>}
                    {mastered && <CheckCircle2 size={13} className="text-emerald-300 flex-shrink-0" />}
                    {!have && !mastered && <span className="text-kronos-dim/60">—</span>}
                  </p>
                </div>
              </div>
            </Tooltip>
          );
        })}
      </div>
    </div>;

  return (
    <PageLayout
      title={tl('nav.relic_planner', 'Relic planner')}
      subtitle={`${relics.length} ${relics.length === 1 ? 'relic' : 'relics'} · ${ownedTotal} owned`}
      headerPanel={headerPanel}>
      {(isInventoryLoading && !inventoryData) || inventoryData === undefined ?
        <MonitorState isLoading className="py-20" /> :
        !inventoryData ?
          <MonitorState className="py-20" /> :
          relics.length === 0 ?
            <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border py-12 text-center text-sm text-kronos-dim">
              {(inventoryData.relics ?? []).length === 0 && view === 'owned' ? t('relics.no_relics_inventory') : t('relics.no_relics_search')}
            </div> :
            <FitGrid base={420} k={cardSize.k} gap={12} items={relics} renderItem={renderCard} />
      }
    </PageLayout>
  );
}
