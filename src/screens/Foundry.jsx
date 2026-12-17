/**
 * Foundry.jsx
 *
 * Full-page Foundry: what is building right now, and every blueprint you own
 * with its components, cost and owned/mastered status.
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import { Search, Check, X, Hammer, Timer, ScrollText, Coins, Clock, Star, SlidersHorizontal, LayoutGrid, PersonStanding, Crosshair, Target, Sword, Puzzle, Rocket, PawPrint } from 'lucide-react';
import { getSetting, setSetting } from '../lib/settings';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { useUi } from '../contexts/UiContext';
import { useMonitoring } from '../contexts/MonitoringContext';
import { PageLayout, Input, MonitorState, Tooltip } from '../components/UI';
import { useTr } from '../components/shell/shellUtils';

export default function Foundry() {
  const { inventoryData, isInventoryLoading, ExportImages, dropIndex, worldState } = useMonitoring();
  const { t } = useUi();
  const tr = useTr();
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(24);
  const [foundryFilters, setFoundryFilters] = useState({ crafting: true });
  const [category, setCategory] = useState('all');
  const [adv, setAdv] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [favorites, setFavorites] = useState(() => new Set(getSetting('foundry_favorites', []) || []));
  const toggleFavorite = (id) => setFavorites((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSetting('foundry_favorites', [...next]);
    return next;
  });
  const [uiPath, setUiPath] = useState('');
  useEffect(() => { invoke('get_ui_path').then((p) => setUiPath(p)).catch(() => { }); }, []);

  const handleImgError = useCallback((e) => {
    if (e.target.dataset.wfFallback === 'true') return;
    e.target.dataset.wfFallback = 'true';
    const src = e.target.src;
    if (!src || !src.startsWith('https://browse.wf')) return;
    const iconPath = src.replace('https://browse.wf', '').replace(/\/\//g, '/');
    const entry = ExportImages?.[iconPath];
    if (entry?.contentHash) {
      e.target.src = `https://content.warframe.com/PublicExport${iconPath}!${entry.contentHash}`;
    }
  }, [ExportImages]);

  const craftingItems = useMemo(() => {
    return inventoryData?.foundry ?? [];
  }, [inventoryData]);

  const craftableItems = useMemo(() => {
    return inventoryData?.craftable ?? [];
  }, [inventoryData]);

  useEffect(() => { setVisibleCount(24); }, [searchQuery, foundryFilters, category, adv]);

  // Re-render every second while the Building view is open so countdowns move.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!foundryFilters.crafting) return;
    const id = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, [foundryFilters.crafting]);

  const blueprintTotal = useMemo(
    () => craftableItems.filter((i) => i.bpCount > 0 || i.componentBased).length,
    [craftableItems]
  );

  const formatFoundryTime = (seconds) => {
    if (seconds <= 0) return t('ui.inventory.ready_status');
    const d = Math.floor(seconds / (24 * 3600));
    const h = Math.floor(seconds % (24 * 3600) / 3600);
    const m = Math.floor(seconds % 3600 / 60);
    const s = Math.floor(seconds % 60);

    if (d > 0) return `${d}d ${h}h`;
    return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  const filteredCrafting = useMemo(() => {
    let items = craftingItems;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      items = items.filter((i) => (i.name ?? '').toLowerCase().includes(q) || (i.parentName ?? '').toLowerCase().includes(q));
    }
    return items;
  }, [craftingItems, searchQuery]);

  // Prime Resurgence: an item counts if Varzia sells it directly, or sells a
  // relic that drops one of its parts.
  const resurgence = useMemo(() => {
    const items = worldState?.primeResurgence?.items ?? [];
    const norm = (n) => (n || '').toLowerCase().replace(/\b(relic|intact|exceptional|flawless|radiant)\b/g, '').replace(/\s+/g, ' ').trim();
    return {
      active: items.length > 0,
      norm,
      paths: new Set(items.map((i) => i.path)),
      names: items.map((i) => (i.name || '').toLowerCase()),
      relics: new Set(items.filter((i) => /Projections/.test(i.uniqueName || '')).map((i) => norm(i.name)))
    };
  }, [worldState]);

  const FILTER_DEFS = useMemo(() => {
    const yesNo = (fn) => (i, v) => v === 'yes' ? fn(i) : !fn(i);
    const inResurgence = (item) => {
      if (!resurgence.active) return false;
      if (resurgence.paths.has(item.resultType) || resurgence.paths.has(item.uniqueName)) return true;
      const base = (item.baseName || '').toLowerCase();
      if (resurgence.names.some((n) => n === base || n.startsWith(base + ' '))) return true;
      return item.ingredients.some((ing) => {
        const key = ing.itemType ? ing.itemType.replace('/StoreItems/', '/') : '';
        return (dropIndex?.[key] ?? []).some((src) => src.type === 'relic' && resurgence.relics.has(resurgence.norm(src.relicName || src.relicManifest)));
      });
    };
    const YN = [['yes', tr('foundry.yes', 'Yes')], ['no', tr('foundry.no', 'No')]];
    return [
      { key: 'type', label: tr('foundry.f_type', 'Type'), options: [['prime', tr('foundry.prime', 'Prime')], ['normal', tr('foundry.normal', 'Normal')]], test: (i, v) => v === 'prime' ? i.isPrime : !i.isPrime },
      { key: 'mastery', label: tr('foundry.f_mastery', 'Mastery'), options: [['mastered', tr('ui.comp.mastered', 'Mastered')], ['unmastered', tr('ui.inventory.unmastered', 'Unmastered')]], test: (i, v) => v === 'mastered' ? i.isMastered : i.hasMastery && !i.isMastered },
      { key: 'ready', label: tr('foundry.f_ready', 'Ready to build'), options: YN, test: yesNo((i) => i.allIngredientsMet) },
      { key: 'favorite', label: tr('foundry.f_favorite', 'Favorite'), options: YN, test: yesNo((i) => favorites.has(i.uniqueName)) },
      { key: 'helminth', label: tr('foundry.f_helminth', 'Fed to Helminth'), options: YN, test: yesNo((i) => i.subsumed) },
      { key: 'owned', label: tr('foundry.f_owned', 'Owned'), options: YN, test: yesNo((i) => i.fullItemOwned) },
      { key: 'resurgence', label: tr('foundry.f_resurgence', 'Prime Resurgence'), options: YN, test: yesNo(inResurgence) },
      { key: 'argon', label: tr('foundry.f_argon', 'Contains Argon Crystals'), options: YN, test: yesNo((i) => i.containsArgon) },
      { key: 'vaulted', label: tr('foundry.f_vaulted', 'Vaulted'), options: YN, test: yesNo((i) => i.vaulted === true) },
      { key: 'used', label: tr('foundry.f_used', 'Used for crafting'), options: YN, test: yesNo((i) => i.usedForCrafting) },
      { key: 'incarnon', label: tr('foundry.f_incarnon', 'Incarnon'), options: YN, test: yesNo((i) => i.incarnon) }
    ];
  }, [tr, favorites, resurgence, dropIndex]);
  const activeFilterCount = Object.values(adv).filter(Boolean).length;

  const CATEGORIES = [
    { id: 'all', icon: LayoutGrid, label: tr('foundry.cat_all', 'All') },
    { id: 'warframe', icon: PersonStanding, label: tr('foundry.cat_warframe', 'Warframe') },
    { id: 'primary', icon: Crosshair, label: tr('foundry.cat_primary', 'Primary') },
    { id: 'secondary', icon: Target, label: tr('foundry.cat_secondary', 'Secondary') },
    { id: 'melee', icon: Sword, label: tr('foundry.cat_melee', 'Melee') },
    { id: 'modular', icon: Puzzle, label: tr('foundry.cat_modular', 'Modular') },
    { id: 'arch', icon: Rocket, label: tr('foundry.cat_arch', 'Arch') },
    { id: 'companion', icon: PawPrint, label: tr('foundry.cat_companion', 'Companion') }
  ];

  const filteredCraftable = useMemo(() => {
    let items = craftableItems;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      // Search everything - owned BPs and component-based warframe BPs
      items = items.filter((i) =>
        i.bpName.toLowerCase().includes(q) ||
        i.baseName.toLowerCase().includes(q) ||
        i.ingredients.some((ing) => ing.name.toLowerCase().includes(q))
      );
    } else {
      // Without search, show BPs player owns OR component-based ones they have parts for
      items = items.filter((i) => i.bpCount > 0 || i.componentBased);
    }

    if (category !== 'all') items = items.filter((i) => i.category === category);
    for (const f of FILTER_DEFS) {
      const v = adv[f.key];
      if (v) items = items.filter((i) => f.test(i, v));
    }
    return items;
  }, [craftableItems, searchQuery, category, adv, FILTER_DEFS]);


  const showingCrafting = foundryFilters.crafting;
  const readyCount = craftingItems.filter((i) => i.ready).length;
  const ACTIVE = 'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50';
  const IDLE = 'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover';
  const GOOD = 'bg-green-500/15 text-green-300 ring-1 ring-inset ring-green-500/40';
  const BAD = 'bg-red-500/15 text-red-300 ring-1 ring-inset ring-red-500/40';
  const INFO = 'bg-sky-500/15 text-sky-300 ring-1 ring-inset ring-sky-500/40';
  const MASTERED = 'bg-violet-500/15 text-violet-300 ring-1 ring-inset ring-violet-500/40';
  const NEUTRAL = 'bg-black/20 text-kronos-dim ring-1 ring-inset ring-kronos-border';
  const pill = (tone) => `inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${tone}`;


  const emptyNote = (text) =>
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <div className="w-12 h-12 rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border flex items-center justify-center text-kronos-dim">
        <Hammer size={20} />
      </div>
      <p className="text-sm text-kronos-dim">{text}</p>
    </div>;


  const subtitle = inventoryData ?
    <span>
      {craftingItems.length} {tr('foundry.building', 'building')}
      {readyCount > 0 && <span className="text-green-300"> · {readyCount} {tr('foundry.ready_to_claim', 'ready to claim')}</span>}
    </span> : null;

  const headerPanel =
    <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-10">
              <button
                onClick={() => setFoundryFilters((prev) => ({ ...prev, crafting: true }))}
                className={`h-full px-3 rounded-md text-[13px] font-medium transition-all flex items-center gap-2 ${showingCrafting ? ACTIVE : IDLE}`}>
                <Timer size={14} />{tr('foundry.tab_building', 'Building')}
                <span className="text-[11px] tabular-nums opacity-70">{craftingItems.length}</span>
              </button>
              <button
                onClick={() => setFoundryFilters((prev) => ({ ...prev, crafting: false }))}
                className={`h-full px-3 rounded-md text-[13px] font-medium transition-all flex items-center gap-2 ${!showingCrafting ? ACTIVE : IDLE}`}>
                <ScrollText size={14} />{tr('foundry.tab_blueprints', 'Blueprints')}
                <span className="text-[11px] tabular-nums opacity-70">{blueprintTotal}</span>
              </button>
            </div>
            <div className="relative group flex-1 min-w-[200px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-kronos-dim group-focus-within:text-kronos-accent transition-colors" size={16} />
              <Input
                placeholder={t('ui.inventory.search_blueprints')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 bg-black/20 border-0 ring-1 ring-inset ring-kronos-border focus:ring-kronos-accent/50 text-sm" />
            </div>
            {!showingCrafting &&
              <div className="relative">
                <button
                  onClick={() => setShowFilters((v) => !v)}
                  className={`h-10 px-3.5 rounded-lg text-[13px] font-medium flex items-center gap-2 ring-1 ring-inset transition-colors ${activeFilterCount > 0 || showFilters ? ACTIVE : 'bg-black/20 ring-kronos-border text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
                  <SlidersHorizontal size={15} />{tr('foundry.filters', 'Filters')}
                  {activeFilterCount > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-kronos-accent text-kronos-bg text-[11px] font-semibold flex items-center justify-center">{activeFilterCount}</span>}
                </button>
                {showFilters &&
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowFilters(false)} />
                    <div className="absolute right-0 top-full mt-2 z-50 w-[380px] rounded-xl bg-kronos-surface ring-1 ring-kronos-border shadow-[0_12px_40px_rgba(0,0,0,0.6)] p-3">
                      <div className="flex items-center justify-between mb-2 px-1">
                        <span className="text-[14px] font-semibold text-kronos-text">{tr('foundry.filters', 'Filters')}</span>
                        <button onClick={() => setAdv({})} disabled={activeFilterCount === 0} className="text-xs text-kronos-dim hover:text-kronos-text disabled:opacity-40">{tr('foundry.reset', 'Reset')}</button>
                      </div>
                      <div className="space-y-1">
                        {FILTER_DEFS.map((f) =>
                          <div key={f.key} className="flex items-center gap-3 px-1 py-1">
                            <span className="flex-1 min-w-0 text-[13px] text-kronos-dim truncate">{f.label}</span>
                            <div className="flex items-center gap-0.5 p-0.5 bg-black/25 rounded-md ring-1 ring-inset ring-kronos-border">
                              {[[null, tr('foundry.any', 'Any')], ...f.options].map(([val, lbl]) =>
                                <button
                                  key={String(val)}
                                  onClick={() => setAdv((prev) => ({ ...prev, [f.key]: val }))}
                                  className={`h-6 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${(adv[f.key] ?? null) === val ? 'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50' : 'text-kronos-dim hover:text-kronos-text'}`}>
                                  {lbl}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                      {!resurgence.active &&
                        <p className="mt-2 px-1 text-[11px] text-kronos-dim/70">{tr('foundry.resurgence_unknown', "Prime Resurgence needs the world state; it shows nothing until that has loaded.")}</p>
                      }
                    </div>
                  </>
                }
              </div>
            }
          </div>
          {!showingCrafting &&
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORIES.map((c) =>
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-all flex items-center gap-2 ${category === c.id ? ACTIVE : IDLE}`}>
                  <c.icon size={15} />{c.label}
                </button>
              )}
            </div>
          }
    </div>;

  return (
    <PageLayout
      title={t('ui.inventory.foundry')}
      subtitle={subtitle}
      extra={uiPath ?
        <div className="w-11 h-11 rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border flex items-center justify-center">
          <img src={convertFileSrc(`${uiPath}/IconFoundry.png`)} alt="" className="w-7 h-7 object-contain" />
        </div> : null}
      headerPanel={headerPanel}>
      <div className="flex flex-col flex-1 min-h-0">
          {inventoryData === undefined || (isInventoryLoading && !inventoryData) ?
            <MonitorState isLoading className="py-20" /> :
            inventoryData === null ?
              <MonitorState className="py-20" /> :

              showingCrafting ?
                filteredCrafting.length === 0 ?
                  emptyNote(searchQuery ? t('ui.inventory.no_blueprints_match') : tr('foundry.nothing_building', 'Nothing is building in your Foundry.')) :

                  <div className={"grid gap-3 grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3"}>
                    {filteredCrafting.map((item, idx) => {
                      const duration = item.startTime ? item.finishTime - item.startTime : item.buildTime || 12 * 3600;
                      const now = Date.now() / 1000;
                      const elapsed = item.startTime ? now - item.startTime : now - (item.finishTime - (item.buildTime || 12 * 3600));
                      const progress = Math.min(100, Math.max(0, elapsed / duration * 100));
                      const timeLeft = Math.max(0, item.finishTime - now);
                      const done = item.ready || timeLeft <= 0;
                      return (
                        <div key={item.unique_name + idx} className={`flex gap-3.5 items-center p-3 rounded-xl bg-kronos-surface ring-1 ring-inset ${done ? 'ring-green-500/40' : 'ring-kronos-border'}`}>
                          <div className="w-16 h-16 rounded-lg bg-black/20 flex items-center justify-center flex-shrink-0 p-1.5">
                            {item.image && <img src={item.image} alt="" className="max-w-full max-h-full object-contain" onError={handleImgError} />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center gap-2 mb-2">
                              <span className="text-[14px] font-semibold text-kronos-text truncate">{item.name}</span>
                              {done ?
                                <span className={`shrink-0 ${pill(GOOD)}`}><Check size={12} />{t('ui.inventory.ready')}</span> :
                                <span className="shrink-0 text-[12px] font-medium tabular-nums text-kronos-dim">{formatFoundryTime(timeLeft)}</span>
                              }
                            </div>
                            <div className="w-full bg-black/30 h-1.5 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${done ? 'bg-green-400' : 'bg-kronos-accent'}`} style={{ width: `${done ? 100 : progress}%` }} />
                            </div>
                          </div>
                        </div>);
                    })}
                  </div> :

                filteredCraftable.length === 0 ?
                  emptyNote(t('ui.inventory.no_blueprints_match')) :

                  <>
                    <div className={"grid gap-3 grid-cols-1 xl:grid-cols-2 min-[1800px]:grid-cols-3 items-start"}>
                      {filteredCraftable.slice(0, visibleCount).map((item, idx) => {
                        const canBuild = item.allIngredientsMet && item.bpCount > 0;
                        const cols = Math.min(item.ingredients.length, 4);
                        return (
                          <div key={item.uniqueName + idx} className={`rounded-xl bg-kronos-surface ring-1 ring-inset ${canBuild ? 'ring-green-500/40' : 'ring-kronos-border'} flex flex-col`}>
                            {/* Header: image, name, cost, status */}
                            <div className="flex items-start gap-3.5 p-3.5">
                              <div className="w-20 h-20 rounded-lg bg-black/20 flex items-center justify-center flex-shrink-0 p-2">
                                {item.image ?
                                  <img src={item.image} alt="" className="max-w-full max-h-full object-contain" onError={handleImgError} /> :
                                  <div className="w-10 h-10 rounded bg-white/5" />
                                }
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-start gap-2">
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <button
                                      onClick={() => toggleFavorite(item.uniqueName)}
                                      title={tr('foundry.f_favorite', 'Favorite')}
                                      className={`mt-0.5 flex-shrink-0 transition-colors ${favorites.has(item.uniqueName) ? 'text-yellow-400' : 'text-kronos-dim/50 hover:text-kronos-text'}`}>
                                      <Star size={15} fill={favorites.has(item.uniqueName) ? 'currentColor' : 'none'} />
                                    </button>
                                    <p className="text-[15px] font-semibold text-kronos-text leading-snug">{item.baseName}</p>
                                  </div>
                                  {canBuild &&
                                    <span className={`shrink-0 ${pill(GOOD)}`}><Check size={12} />{t('ui.inventory.ready')}</span>
                                  }
                                </div>
                                {(item.buildTime > 0 || item.buildPrice > 0) &&
                                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[12px] text-kronos-dim">
                                    {item.buildPrice > 0 &&
                                      <span className="flex items-center gap-1" title={t('inventory.credit_cost')}><Coins size={12} className="text-yellow-500/80" />{item.buildPrice.toLocaleString()}</span>
                                    }
                                    {item.buildTime > 0 &&
                                      <span className="flex items-center gap-1" title={t('inventory.build_time')}><Clock size={12} />{formatFoundryTime(item.buildTime)}</span>
                                    }
                                  </div>
                                }
                                <div className="flex flex-wrap gap-1.5 mt-2.5">
                                  {item.masteryReq > 0 && <span className={pill(NEUTRAL)}>MR {item.masteryReq}</span>}
                                  {item.vaulted === true && <span className={pill('bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/40')}>{tr('foundry.f_vaulted', 'Vaulted')}</span>}
                                  {item.incarnon && <span className={pill(MASTERED)}>{tr('foundry.f_incarnon', 'Incarnon')}</span>}
                                  {item.subsumed && <span className={pill(GOOD)}>{tr('foundry.subsumed', 'Subsumed')}</span>}
                                  <span className={pill(item.bpCount > 0 ? GOOD : BAD)}>{t('inventory.blueprint')} {item.bpCount}</span>
                                  <span className={pill(item.fullItemOwned ? INFO : NEUTRAL)}>{t('inventory.crafted')} {item.ownedCount || 0}</span>
                                  {item.hasMastery &&
                                    <span className={pill(item.isMastered ? MASTERED : NEUTRAL)}>{item.isMastered ? t('ui.comp.mastered') : t('ui.inventory.badge_unmastered')}</span>
                                  }
                                </div>
                              </div>
                            </div>

                            {/* Ingredients */}
                            {item.ingredients.length > 0 &&
                              <div className="grid gap-2 px-3.5 pb-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                                {item.ingredients.map((ing, i) => {
                                  const met = ing.have >= ing.need;
                                  const hasSubIngredients = ing.isComponent && ing.bpOwned > 0 && ing.subIngredients && ing.subIngredients.length > 0;
                                  const ingNorm = ing.itemType ? ing.itemType.replace('/StoreItems/', '/') : '';
                                  const ingSourcesRaw = dropIndex?.[ingNorm] || dropIndex?.['display:' + (ing.name || '').toLowerCase().trim()] || [];
                                  const ingDedupKey = (s) => {
                                    if (s.type === 'mission') return 'm:' + s.nodeName + '|' + (s.rotation || '');
                                    if (s.type === 'relic') return 'r:' + (s.relicName || s.relicManifest);
                                    if (s.type === 'enemy') return 'e:' + s.enemyName;
                                    if (s.type === 'bounty') return 'b:' + s.bountyLevel + '|' + (s.rotation || '') + '|' + (s.stage || '');
                                    return 'o:' + (s.syndicateName || s.objectiveName || s.keyName || s.sourceName || s.type);
                                  };
                                  const ingSeen = {};
                                  const ingSources = ingSourcesRaw.filter((s) => { const k = ingDedupKey(s); if (ingSeen[k]) return false; ingSeen[k] = true; return true; });
                                  const hasDropSources = ingSources.length > 0;

                                  const ingredientContent =
                                    <div
                                      className={`flex flex-col items-center justify-center gap-1 p-2.5 h-full rounded-lg ring-1 ring-inset ${met ? 'bg-green-500/10 ring-green-500/30' : 'bg-black/20 ring-kronos-border'} relative group ${hasSubIngredients ? 'cursor-help' : ''}`}>

                                      <div className="w-12 h-12 flex items-center justify-center flex-shrink-0 relative">
                                        {ing.image ?
                                          <img src={ing.image} alt="" className="max-w-full max-h-full object-contain" onError={handleImgError} /> :
                                          <div className="w-7 h-7 rounded bg-white/5" />
                                        }
                                        {ing.isComponent && ing.bpOwned > 0 &&
                                          <div className={`absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center ${ing.bpReady ? 'bg-green-500' : 'bg-red-500'}`}>
                                            {ing.bpReady ? <Check size={10} className="text-black" /> : <X size={10} className="text-white" />}
                                          </div>
                                        }
                                      </div>
                                      <p className="text-[12px] text-kronos-dim text-center leading-tight w-full line-clamp-2">{ing.name}</p>
                                      <span className={`text-[12px] font-semibold tabular-nums ${met ? 'text-green-300' : 'text-red-300'}`}>
                                        {Number(ing.have ?? 0).toLocaleString()}/{Number(ing.need ?? 0).toLocaleString()}{ing.isComponent && ing.bpOwned > 0 && ` (${ing.bpOwned} BP${ing.bpOwned > 1 ? 's' : ''})`}
                                      </span>
                                      {hasDropSources &&
                                        <Tooltip
                                          position="bottom"
                                          content={
                                            <div className="max-w-[260px] max-h-[200px] overflow-y-auto space-y-1">
                                              <p className="text-[11px] font-semibold text-kronos-accent">{t('ui.inventory.drop_sources')}</p>
                                              {ingSources.filter((s) => s.type === 'mission').slice(0, 4).map((s, si) =>
                                                <p key={`m-${si}`} className="text-[11px] text-kronos-text leading-tight">
                                                  {s.nodeName}{s.rotation ? ` (Rot ${s.rotation})` : ''}
                                                  {s.chance ? <span className="text-kronos-dim ml-1">{(s.chance * 100).toFixed(1)}%</span> : ''}
                                                </p>
                                              )}
                                              {ingSources.filter((s) => s.type === 'relic').slice(0, 4).map((s, si) =>
                                                <p key={`r-${si}`} className="text-[11px] text-kronos-text leading-tight">{s.relicName || s.relicManifest} ({s.rarity ? s.rarity.charAt(0).toUpperCase() + s.rarity.slice(1).toLowerCase() : ''})</p>
                                              )}
                                              {ingSources.filter((s) => s.type === 'enemy').slice(0, 3).map((s, si) =>
                                                <p key={`e-${si}`} className="text-[11px] text-kronos-text leading-tight">
                                                  {s.enemyName}{s.chance ? <span className="text-kronos-dim ml-1">{typeof s.chance === 'number' ? (s.chance * 100).toFixed(1) : s.chance}%</span> : ''}
                                                </p>
                                              )}
                                              {ingSources.filter((s) => s.type === 'bounty').slice(0, 3).map((s, si) =>
                                                <p key={`b-${si}`} className="text-[11px] text-kronos-text leading-tight">
                                                  {s.bountyLevel}{s.rotation ? ` Rot ${s.rotation}` : ''}
                                                  {s.chance ? <span className="text-kronos-dim ml-1">{typeof s.chance === 'number' ? (s.chance * 100).toFixed(1) : s.chance}%</span> : ''}
                                                </p>
                                              )}
                                            </div>
                                          }>
                                          <span className="text-[10px] font-medium text-kronos-dim/60 cursor-help hover:text-kronos-accent transition-colors">{t('ui.inventory.sources')}</span>
                                        </Tooltip>
                                      }
                                    </div>;

                                  if (hasSubIngredients) {
                                    return (
                                      <Tooltip
                                        key={i}
                                        position="top"
                                        content={
                                          <div className="min-w-[200px]">
                                            <p className="text-[11px] font-semibold text-kronos-accent mb-2">{t('ui.inventory.requires')}</p>
                                            <div className="space-y-1">
                                              {ing.subIngredients.map((sub, si) => {
                                                const subMet = sub.have >= sub.need;
                                                return (
                                                  <div key={si} className="flex items-center gap-2 text-[11px]">
                                                    <div className="w-6 h-6 flex-shrink-0">
                                                      {sub.image ? <img src={sub.image} alt="" className="max-w-full max-h-full object-contain" /> : <div className="w-4 h-4 bg-white/10 rounded" />}
                                                    </div>
                                                    <span className={`flex-1 ${subMet ? 'text-green-300' : 'text-red-300'}`}>{sub.name}</span>
                                                    <span className="tabular-nums">{sub.have}/{sub.need}</span>
                                                  </div>);
                                              })}
                                            </div>
                                          </div>
                                        }>
                                        {ingredientContent}
                                      </Tooltip>);
                                  }

                                  return <div key={i} className="h-full">{ingredientContent}</div>;
                                })}
                              </div>
                            }
                          </div>);
                      })}
                    </div>
                    {visibleCount < filteredCraftable.length &&
                      <div className="flex justify-center pt-5 pb-8">
                        <button
                          onClick={() => setVisibleCount((prev) => prev + 24)}
                          className="w-full py-2.5 rounded-lg text-[13px] font-medium bg-kronos-surface hover:bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border text-kronos-text transition-colors">
                          {tr('foundry.show_more', 'Show more')} · {filteredCraftable.length - visibleCount} {tr('foundry.left', 'left')}
                        </button>
                      </div>
                    }
                  </>
          }
      </div>
    </PageLayout>);
}
