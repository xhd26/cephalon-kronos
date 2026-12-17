/**
 * Mastery.jsx
 *
 * Tracks the user's Mastery Rank (MR) progress, starchart completion, and
 * equipment leveling status.
 *
 * DATA FLOW
 * ─────────────────────────────────────────
 * 1. MonitoringContext provides the full inventory and account stats.
 * 2. This file calculates cumulative Mastery XP based on item ranks and
 *    compares it against the official Warframe MR thresholds.
 *
 * FEATURES
 * ─────────────────────────────────────────
 * - Real-time progress bar towards the next Mastery Rank.
 * - Breakdown of XP sources (Warframes vs Weapons vs Starchart).
 * - "Incomplete" list of items that still need to be mastered.
 * - Dynamic rank icons loaded via Tauri's `get_mastery_icons_path()`.
 */
import { useState, useEffect, useCallback } from 'react';
import { useUi } from '../contexts/UiContext'
import { resolveGameTerm } from '../lib/gameTerm'
import { PageLayout, MonitorState } from '../components/UI';
import { useTr } from '../components/shell/shellUtils';
import { X, Check, Circle, CheckCircle2, Zap, Gem, ShoppingBag, Swords, Globe2, Sparkles } from 'lucide-react';
import { useMonitoring } from '../contexts/MonitoringContext';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';

// Each MR1–30 rank costs a flat 75,000 XP. Cumulative at MR30 = 2,250,000.
// Legendary ranks (MR31+) each cost 147,500 XP.

// MR title lookup - wiki Module:MasteryRank
// Slug index = Math.ceil(rank / 3); maps to the mastery.title_* i18n keys.
const MR_TITLE_SLUGS = ['', 'initiate', 'novice', 'disciple', 'seeker', 'hunter', 'eagle', 'tiger', 'dragon', 'sage', 'master'];
function mrTitleKey(rank) {
  if (rank === 0) return 'mastery.title_unranked';
  if (rank === 30) return 'mastery.title_true_master';
  if (rank < 30) return `mastery.title_${MR_TITLE_SLUGS[Math.ceil(rank / 3)] ?? 'master'}`;
  return 'mastery.title_legendary';
}
const RANK_NAMES = [
"Unranked", "Initiate", "SilverInitiate", "GoldInitiate",
"Novice", "SilverNovice", "GoldNovice",
"Disciple", "SilverDisciple", "GoldDisciple",
"Seeker", "SilverSeeker", "GoldSeeker",
"Hunter", "SilverHunter", "GoldHunter",
"Eagle", "SilverEagle", "GoldEagle",
"Tiger", "SilverTiger", "GoldTiger",
"Dragon", "SilverDragon", "GoldDragon",
"Sage", "SilverSage", "GoldSage",
"Master", "MiddleMaster", "GrandMaster"];

function getMRIcon(rank, basePath) {
  if (!basePath) return '';
  let filename = '';
  if (rank <= 30) {
    const name = RANK_NAMES[rank] || '';
    filename = `Rank${rank.toString().padStart(2, '0')}${name}.png`;
  } else {
    filename = `Rank${rank}.png`;
  }
  return convertFileSrc(`${basePath}/${filename}`);
}

function getXPForRank(rank) {
  if (rank <= 0) return 0;
  // MR1-30: quadratic formula (wiki) - rank² × 2500
  // Cumulative at MR30 = 2,250,000
  if (rank <= 30) return rank * rank * 2500;
  // Legendary ranks: 2,250,000 + 147,500 per legendary level
  return 2250000 + (rank - 30) * 147500;
}
function getXPNeededFor(rank) {
  if (rank <= 0) return 0;
  // XP needed for next rank: (2r-1) × 2500
  if (rank <= 30) return (2 * rank - 1) * 2500;
  return 147500;
}

export default function Mastery() {
  const { t, locale } = useUi()
  const { inventoryData, isInventoryLoading, masteryProgress, ExportImages } = useMonitoring();
  const tr = useTr();
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [iconsPath, setIconsPath] = useState('');
  const [uiPath, setUiPath] = useState('');
  const [hideNonMastery, setHideNonMastery] = useState(false);
  const [wayTab, setWayTab] = useState('easy');
  const [wayCount, setWayCount] = useState(30);
  const [hoverXP, setHoverXP] = useState(0);

  const handleImgError = useCallback((e) => {
    if (e.target.dataset.wfFallback === 'true') return;
    e.target.dataset.wfFallback = 'true';
    const src = e.target.src;
    if (!src || !src.startsWith('https://browse.wf')) return;
    const iconPath = src.replace('https://browse.wf', '').replace(/\/\//g, '/');
    const entry = ExportImages?.[iconPath];
    if (entry?.contentHash) e.target.src = `https://content.warframe.com/PublicExport${iconPath}!${entry.contentHash}`;
  }, [ExportImages]);

  useEffect(() => {
    invoke('get_mastery_icons_path').then(setIconsPath).catch(console.error);
    invoke('get_ui_path').then(setUiPath).catch(() => {});
  }, []);

  if (inventoryData === undefined || (isInventoryLoading && !inventoryData)) {
    return (
      <PageLayout title={tr('nav.mastery_helper', 'Mastery helper')}>
        <MonitorState isLoading className="py-20" />
      </PageLayout>);

  }

  if (inventoryData === null) {
    return (
      <PageLayout title={tr('nav.mastery_helper', 'Mastery helper')}>
        <MonitorState className="py-20" />
      </PageLayout>);

  }


  const { account, intrinsics, starchart } = inventoryData;

  const getStats = (cat) => {
    let items = [];
    if (cat === 'archgun') {
      items = (inventoryData.archweapons ?? []).filter((i) => i.weapon_type === 'archgun');
    } else if (cat === 'archmelee') {
      items = (inventoryData.archweapons ?? []).filter((i) => i.weapon_type === 'archmelee');
    } else if (cat === 'kitguns') {
      items = inventoryData.kitgunChambers ?? [];
    } else if (cat === 'zaws') {
      items = inventoryData.zawStrikes ?? [];
    } else if (cat === 'moas') {
      items = inventoryData.moaHeads ?? [];
    } else if (cat === 'hounds') {
      items = inventoryData.houndHeads ?? [];
    } else if (cat === 'companion_weapons') {
      items = inventoryData.companion_weapons ?? [];
    } else if (cat === 'companions') {
      // Merged companion row matching the game's breakdown:
      // beasts (kubrows/kavats/predasites/vulpaphylas) + MOAs + Hounds + Plexus
      items = [
      ...(inventoryData.beasts ?? []),
      ...(inventoryData.moaHeads ?? []),
      ...(inventoryData.houndHeads ?? []),
      ...(inventoryData.plexus ?? [])];

    } else if (cat === 'robotics') {
      // Display-only aggregate - excluded from totalXP to avoid double-counting
      items = [
      ...(inventoryData.sentinels ?? []),
      ...(inventoryData.moaHeads ?? []),
      ...(inventoryData.houndHeads ?? [])];

    } else {
      items = inventoryData[cat] ?? [];
    }
    // Deduplicate - mastery is only counted once per item type
    const uniqueItems = Object.values(
      items.reduce((acc, item) => {
        // Use sanitized name to collapse duplicates (e.g. Grimoire)
        // Modular items already have the mastery part as their unique_name
        const isModular = ['kitguns', 'zaws', 'amps', 'moas', 'hounds', 'beasts', 'kdrives'].includes(cat);
        const key = isModular ? item.unique_name : (item.name || "").trim().toLowerCase();

        if (!acc[key] || (item.mastery_xp || 0) > (acc[key].mastery_xp || 0)) {
          acc[key] = item;
        }
        return acc;
      }, {})
    );
    const mastered = uniqueItems.filter((i) => i.mastered).length;
    const total = uniqueItems.length;
    const earnedXP = uniqueItems.reduce((s, i) => s + (i.mastery_xp || 0), 0);
    return { mastered, total, earnedXP, items: uniqueItems, catKey: cat };
  };

  const itemCompletion = [
  { label: t('mastery.cat_warframe'), ...getStats('warframes') },
  { label: t('mastery.cat_primary'), ...getStats('primary') },
  { label: t('mastery.cat_secondary'), ...getStats('secondary') },
  { label: resolveGameTerm('/Lotus/Language/Items/MeleeCategoryName', locale), ...getStats('melee') },
  { label: t('mastery.cat_kitgun'), ...getStats('kitguns') },
  { label: t('mastery.cat_zaw'), ...getStats('zaws') },
  { label: resolveGameTerm('/Lotus/Language/Items/OperatorVoidBeam', locale), ...getStats('amps') },
  { label: t('mastery.cat_sentinel'), ...getStats('sentinels') },
  { label: t('mastery.cat_sentinel_weapon'), ...getStats('companion_weapons') },
  { label: t('mastery.cat_companions'), ...getStats('companions') },
  // 'Robotic' summary row removed - Companions is now the canonical merged row.
  { label: t('mastery.cat_archwing'), ...getStats('archwings') },
  { label: resolveGameTerm('/Lotus/Language/Items/ArchwingGun', locale), ...getStats('archgun') },
  { label: resolveGameTerm('/Lotus/Language/Items/ArchwingMelee', locale), ...getStats('archmelee') },
  { label: t('mastery.cat_necramech'), ...getStats('necramechs') },
  { label: resolveGameTerm('/Lotus/Language/Game/CrpHoverboardName', locale), ...getStats('kdrives') }];


  const rjIntrinsics = (intrinsics ?? []).filter((i) => i.name.startsWith('Railjack'));
  const drifterIntrinsics = (intrinsics ?? []).filter((i) => i.name.startsWith('Drifter'));

  const intrinsicCompletion = [
  {
    label: t('mastery.cat_railjack_intrinsic'),
    mastered: rjIntrinsics.reduce((s, i) => s + i.rank, 0),
    total: 50,
    earnedXP: rjIntrinsics.reduce((s, i) => s + i.mastery_xp, 0),
    items: rjIntrinsics,
    type: 'intrinsic'
  },
  {
    label: t('mastery.cat_drifter_intrinsic'),
    mastered: drifterIntrinsics.reduce((s, i) => s + i.rank, 0),
    total: 40,
    earnedXP: drifterIntrinsics.reduce((s, i) => s + i.mastery_xp, 0),
    items: drifterIntrinsics,
    type: 'intrinsic'
  }];


  const starchartData = inventoryData.starchart ?? {};
  const starchartTotal = starchartData.total ?? 0;
  const starchartCompletion = [
  {
    label: t('mastery.cat_starchart'),
    mastered: starchartData.origin ?? 0,
    total: starchartTotal,
    earnedXP: starchartData.origin_xp ?? 0,
    type: 'starchart',
    nodes: starchartData.nodes ?? [],
    nodeType: 'origin'
  },
  {
    label: t('mastery.cat_steel_path'),
    mastered: starchartData.steel_path ?? 0,
    total: starchartTotal,
    earnedXP: starchartData.steel_path_xp ?? 0,
    type: 'starchart',
    nodes: starchartData.nodes ?? [],
    nodeType: 'sp'
  }];


  const totalXP = [
  ...itemCompletion.filter((i) => !i.isSummary), // exclude Robotic aggregate (double-count)
  ...intrinsicCompletion,
  ...starchartCompletion].
  reduce((s, b) => s + b.earnedXP, 0);

  const currentRank = account.mastery_rank;
  const isLegendary = currentRank > 30;
  const nextRank = currentRank + 1;
  const xpAtCurrent = getXPForRank(currentRank);
  const xpNeeded = getXPNeededFor(nextRank);
  const xpIntoRank = Math.max(0, totalXP - xpAtCurrent);
  const xpUntilNext = Math.max(0, xpNeeded - xpIntoRank);
  const progress = masteryProgress;
  const isRankUpReady = progress >= 100;
  const currentTitle = t(mrTitleKey(currentRank), currentRank > 30 ? { n: currentRank - 30 } : undefined);
  const nextTitle = t(mrTitleKey(nextRank), nextRank > 30 ? { n: nextRank - 30 } : undefined);

  // ── Box summaries ──────────────────────────────────────────────────────────
  const byKey = Object.fromEntries(itemCompletion.map((c) => [c.catKey, c]));
  const sumCats = (keys) => {
    const cats = keys.map((k) => byKey[k]).filter(Boolean);
    const done = cats.reduce((s, c) => s + c.mastered, 0);
    const total = cats.reduce((s, c) => s + c.total, 0);
    return { done, total, items: cats.flatMap((c) => c.items) };
  };
  const frames = sumCats(['warframes', 'archwings', 'necramechs', 'kdrives']);
  const weapons = sumCats(['primary', 'secondary', 'melee', 'kitguns', 'zaws', 'amps', 'archgun', 'archmelee']);
  const companions = sumCats(['sentinels', 'companion_weapons', 'companions']);

  const masteryNodes = starchartData.masteryNodes ?? (starchartData.nodes ?? []).filter((n) => n.mastery_xp > 0);
  const normalNodes = masteryNodes.filter((n) => !n.isJunction);
  const junctionNodes = masteryNodes.filter((n) => n.isJunction);
  const count = (arr, f) => arr.filter(f).length;
  const chart = {
    normal: { done: count(normalNodes, (n) => n.played), total: normalNodes.length },
    junctions: { done: count(junctionNodes, (n) => n.played), total: junctionNodes.length },
    sp: { done: count(normalNodes, (n) => n.sp_played), total: normalNodes.length },
    spJunctions: { done: count(junctionNodes, (n) => n.sp_played), total: junctionNodes.length }
  };

  const pctOf = (done, total) => total > 0 ? Math.floor(done / total * 100) : 0;
  const overall = (rows) => pctOf(rows.reduce((s, r) => s + r.done, 0), rows.reduce((s, r) => s + r.total, 0));

  const openList = (label, items) => setSelectedCategory({ label, items, mastered: items.filter((i) => i.mastered).length, total: items.length });

  const contentRows = [
    { label: tr('mastery.row_frames', 'Warframes / Archwings'), ...frames, onClick: () => openList(tr('mastery.row_frames', 'Warframes / Archwings'), frames.items) },
    { label: tr('mastery.row_weapons', 'Weapons'), ...weapons, onClick: () => openList(tr('mastery.row_weapons', 'Weapons'), weapons.items) },
    { label: tr('mastery.row_companions', 'Companions'), ...companions, onClick: () => openList(tr('mastery.row_companions', 'Companions'), companions.items) }
  ];
  const chartRows = [
    { label: tr('mastery.row_normal', 'Normal'), ...chart.normal, onClick: () => setSelectedCategory(starchartCompletion[0]) },
    { label: tr('mastery.row_junctions', 'Junctions'), ...chart.junctions, onClick: () => setSelectedCategory(starchartCompletion[0]) },
    { label: tr('mastery.row_steel_path', 'Steel path'), ...chart.sp, onClick: () => setSelectedCategory(starchartCompletion[1]) },
    { label: tr('mastery.row_sp_junctions', 'Steel path junctions'), ...chart.spJunctions, onClick: () => setSelectedCategory(starchartCompletion[1]) }
  ];
  const intrinsicRows = [
    { label: tr('mastery.row_railjack', 'Railjack'), done: intrinsicCompletion[0].mastered, total: intrinsicCompletion[0].total, onClick: () => setSelectedCategory(intrinsicCompletion[0]) },
    { label: tr('mastery.row_duviri', 'Duviri'), done: intrinsicCompletion[1].mastered, total: intrinsicCompletion[1].total, onClick: () => setSelectedCategory(intrinsicCompletion[1]) }
  ];

  // ── Best ways to gain mastery ──────────────────────────────────────────────
  const seen = new Set();
  const candidates = [];
  for (const cat of itemCompletion) {
    for (const item of cat.items) {
      const key = item.unique_name || item.name;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (item.mastered) continue;
      const xpLeft = Math.max(0, (item.max_mastery_xp ?? 0) - (item.mastery_xp ?? 0));
      if (xpLeft <= 0) continue;
      candidates.push({ item, xpLeft, catLabel: cat.label });
    }
  }
  const primeSets = inventoryData.primeSets ?? {};
  const relicSet = (item) => {
    const set = primeSets[item.name];
    return set && set.vaulted === false ? set : null;
  };
  const lists = {
    easy: candidates.filter((c) => c.item.owned),
    relics: candidates.filter((c) => !c.item.owned && c.item.is_prime && relicSet(c.item)),
    unowned: candidates.filter((c) => !c.item.owned && !(c.item.is_prime && relicSet(c.item)))
  };
  for (const k of Object.keys(lists)) {
    lists[k].sort((a, b) => b.xpLeft - a.xpLeft || a.item.name.localeCompare(b.item.name));
  }
  const ways = lists[wayTab] ?? [];

  const WAY_TABS = [
    { id: 'easy', icon: Zap, label: tr('mastery.way_easy', 'Easy'), hint: tr('mastery.way_easy_hint', 'Owned items you only need to level') },
    { id: 'relics', icon: Gem, label: tr('mastery.way_relics', 'From relics'), hint: tr('mastery.way_relics_hint', 'Unvaulted primes you can farm from relics') },
    { id: 'unowned', icon: ShoppingBag, label: tr('mastery.way_unowned', 'Not owned yet'), hint: tr('mastery.way_unowned_hint', 'Everything else you have not built or bought') }
  ];

  // ── Progress bar numbers ───────────────────────────────────────────────────
  const earnedPct = Math.max(0, Math.min(100, progress));
  const hoverPct = hoverXP > 0 && xpNeeded > 0 ? Math.min(100 - earnedPct, hoverXP / xpNeeded * 100) : 0;
  const rankLabel = currentRank;
  // The progress percentage comes from the shared mastery calculation (it
  // matches the game); derive the XP numbers from it so they agree with the bar.
  const shownInto = Math.round(earnedPct / 100 * xpNeeded);
  const shownLeft = Math.max(0, xpNeeded - shownInto);

  const StatBox = ({ icon: Icon, title, rows }) => {
    const pct = overall(rows);
    return (
      <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-kronos-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon size={18} className="text-kronos-dim flex-shrink-0" />
            <span className="text-[15px] font-semibold text-kronos-text truncate">{title}</span>
          </div>
          <span className={`text-xl font-semibold tabular-nums ${pct >= 100 ? 'text-green-300' : 'text-kronos-accent'}`}>{pct}%</span>
        </div>
        <div className="p-2">
          {rows.map((r) =>
            <button
              key={r.label}
              onClick={r.onClick}
              className="w-full flex items-center gap-3 px-2 py-1.5 rounded-lg text-[13px] hover:bg-kronos-surface-hover transition-colors text-left">
              <span className="flex-1 min-w-0 truncate text-kronos-dim">{r.label}</span>
              <span className="w-12 text-right tabular-nums text-kronos-text">{pctOf(r.done, r.total)}%</span>
              <span className="w-[4.5rem] text-right tabular-nums text-kronos-dim">{r.done}/{r.total}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <PageLayout title={tr('nav.mastery_helper', 'Mastery helper')}>
      <div className="space-y-5">
        {/* Rank-up banner, shown when the next rank test is unlocked */}
        {isRankUpReady &&
          <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-kronos-accent/20 via-kronos-accent/5 to-transparent ring-1 ring-inset ring-kronos-accent/40 flex flex-col md:flex-row min-h-[260px]">
            <div className="relative z-10 flex-1 p-7 flex flex-col justify-center">
              <div className="flex items-center gap-6 mb-5">
                <img src={getMRIcon(currentRank, iconsPath)} alt="" className="w-14 h-14 opacity-40 grayscale" />
                <span className="text-kronos-accent text-sm font-semibold">→</span>
                <img src={getMRIcon(nextRank, iconsPath)} alt="" className="w-20 h-20 drop-shadow-[0_0_24px_rgba(var(--color-accent-rgb),0.45)]" />
              </div>
              <h2 className="text-3xl font-semibold tracking-tight text-kronos-text">{t('mastery.rank_up_available')}</h2>
              <p className="text-lg text-kronos-accent mt-1">{t('mastery.advance_to', { title: nextTitle })}</p>
              <p className="text-sm text-kronos-dim max-w-md mt-4">{t('mastery.rank_up_test')}</p>
            </div>
            <div className="relative w-full md:w-[40%] h-64 md:h-auto">
              <img
                src={uiPath ? convertFileSrc(`${uiPath}/teshin.png`) : ''}
                alt=""
                className="absolute bottom-0 right-0 w-full h-full object-contain object-bottom pointer-events-none" />
            </div>
          </div>
        }

        {/* Rank progress */}
        <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-5 flex items-center gap-5">
          <div className="flex items-center gap-3 flex-shrink-0">
            <span className="text-[44px] leading-none font-semibold text-kronos-accent tabular-nums">{rankLabel}</span>
            {iconsPath && <img src={getMRIcon(currentRank, iconsPath)} alt="" className="w-14 h-14 object-contain" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-3 mb-2">
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-kronos-text">{tr('mastery.progress_next', 'Progress to next rank')}</p>
                <p className="text-xs text-kronos-dim">{currentTitle} → {nextTitle}</p>
              </div>
              <span className="text-2xl font-semibold text-kronos-accent tabular-nums">{Math.floor(earnedPct)}%</span>
            </div>
            <div className="relative h-2.5 rounded-full bg-black/30 overflow-hidden">
              <div className="absolute inset-y-0 left-0 rounded-full bg-kronos-accent transition-[width] duration-700" style={{ width: `${earnedPct}%` }} />
              {hoverPct > 0 &&
                <div
                  className="absolute inset-y-0 transition-[width] duration-200"
                  style={{
                    left: `${earnedPct}%`, width: `${hoverPct}%`,
                    background: 'repeating-linear-gradient(135deg, rgba(var(--color-accent-rgb),0.85) 0 4px, rgba(var(--color-accent-rgb),0.35) 4px 8px)'
                  }} />
              }
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mt-2 text-xs">
              <span className="text-kronos-dim tabular-nums">
                {shownInto.toLocaleString()} / {xpNeeded.toLocaleString()} XP
                <span className="opacity-70"> · {shownLeft.toLocaleString()} {tr('mastery.to_go', 'to go')}</span>
              </span>
              <span className="flex items-center gap-4 text-kronos-dim">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-kronos-accent" />{tr('mastery.earned_xp', 'Earned XP')}</span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(135deg, rgba(var(--color-accent-rgb),0.85) 0 2px, rgba(var(--color-accent-rgb),0.35) 2px 4px)' }} />
                  {tr('mastery.hover_xp', 'XP from hovered item')}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Completion boxes */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <StatBox icon={Swords} title={tr('mastery.game_content', 'Game content')} rows={contentRows} />
          <StatBox icon={Globe2} title={tr('mastery.star_chart', 'Star chart')} rows={chartRows} />
          <StatBox icon={Sparkles} title={tr('mastery.intrinsics', 'Intrinsics')} rows={intrinsicRows} />
        </div>

        {/* Best ways to gain mastery */}
        <div className="pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight text-kronos-text">{tr('mastery.best_ways', 'Best ways to gain mastery')}</h2>
              <p className="text-xs text-kronos-dim">{WAY_TABS.find((w) => w.id === wayTab)?.hint}</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border">
              {WAY_TABS.map((w) =>
                <button
                  key={w.id}
                  onClick={() => { setWayTab(w.id); setWayCount(30); }}
                  className={`h-8 px-3 rounded-md text-[13px] font-medium transition-all flex items-center gap-2 ${wayTab === w.id ?
                    'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50' :
                    'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
                  <w.icon size={14} />{w.label}
                  <span className="text-[11px] tabular-nums opacity-70">{lists[w.id].length}</span>
                </button>
              )}
            </div>
          </div>

          {ways.length === 0 ?
            <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border py-12 text-center text-sm text-kronos-dim">
              {tr('mastery.nothing_here', 'Nothing left here. Nice work.')}
            </div> :
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3" onMouseLeave={() => setHoverXP(0)}>
                {ways.slice(0, wayCount).map(({ item, xpLeft, catLabel }) => {
                  const set = wayTab === 'relics' ? relicSet(item) : null;
                  return (
                    <div
                      key={item.unique_name || item.name}
                      onMouseEnter={() => setHoverXP(xpLeft)}
                      className="flex items-center gap-3 p-3 rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border hover:bg-kronos-surface-hover hover:ring-kronos-accent/40 transition-colors">
                      <div className="relative w-16 h-16 rounded-lg bg-black/20 flex items-center justify-center flex-shrink-0 p-1">
                        {item.image ?
                          <img src={item.image} alt="" className="max-w-full max-h-full object-contain" onError={handleImgError} /> :
                          <div className="w-8 h-8 rounded bg-white/5" />
                        }
                        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-px rounded-md bg-kronos-bg ring-1 ring-kronos-accent/50 text-[10px] font-semibold text-kronos-accent tabular-nums whitespace-nowrap">
                          +{xpLeft.toLocaleString()} XP
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-kronos-text truncate">{item.name}</p>
                        <p className="text-xs text-kronos-dim truncate">
                          {item.owned ?
                            `${tr('mastery.level', 'Level')} ${item.rank ?? 0}/${item.max_rank ?? 30}` :
                            catLabel}
                        </p>
                      </div>
                      <div className="flex-shrink-0 text-right">
                        {item.owned ?
                          <span className="inline-flex items-center gap-1 text-xs text-kronos-dim"><CheckCircle2 size={14} />{tr('mastery.owned', 'Owned')}</span> :
                          set ?
                            <span className="text-xs text-kronos-dim tabular-nums" title={tr('mastery.parts_owned', 'Parts owned')}>{set.ownedCount}/{set.totalCount} {tr('mastery.parts', 'parts')}</span> :
                            null
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
              {wayCount < ways.length &&
                <button
                  onClick={() => setWayCount((n) => n + 30)}
                  className="mt-4 w-full py-2.5 rounded-lg text-[13px] font-medium bg-kronos-surface hover:bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border text-kronos-text transition-colors">
                  {tr('foundry.show_more', 'Show more')} · {ways.length - wayCount} {tr('foundry.left', 'left')}
                </button>
              }
            </>
          }
        </div>
      </div>

      {/* Detail list */}
      {selectedCategory &&
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setSelectedCategory(null)}>
          <div
            className="w-full max-w-2xl max-h-[80vh] flex flex-col rounded-xl bg-kronos-panel ring-1 ring-kronos-border shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-kronos-border flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-kronos-text truncate">{selectedCategory.label}</h3>
                <p className="text-sm text-kronos-dim">{selectedCategory.mastered} / {selectedCategory.total} {t('mastery.completed')}</p>
              </div>
              <div className="flex items-center gap-4">
                {selectedCategory.type === 'starchart' &&
                  <button
                    onClick={() => setHideNonMastery(!hideNonMastery)}
                    className="flex items-center gap-2 text-xs text-kronos-dim hover:text-kronos-text">
                    <span className={`w-4 h-4 rounded flex items-center justify-center ring-1 ring-inset ${hideNonMastery ? 'bg-kronos-accent ring-kronos-accent' : 'ring-kronos-border'}`}>
                      {hideNonMastery && <Check size={12} className="text-kronos-bg" />}
                    </span>
                    {t('mastery.hide_non_mastery')}
                  </button>
                }
                <button onClick={() => setSelectedCategory(null)} className="p-2 rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover">
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-1.5">
              {selectedCategory.type === 'starchart' ?
                (() => {
                  let nodes = selectedCategory.nodes ?? [];
                  if (hideNonMastery) nodes = nodes.filter((n) => n.mastery_xp > 0);
                  if (!nodes.length) return <div className="text-center py-8 text-kronos-dim">{t('mastery.no_mastery_nodes')}</div>;
                  const bySystem = {};
                  nodes.forEach((n) => { (bySystem[n.system] ??= []).push(n); });
                  return Object.entries(bySystem).sort(([a], [b]) => a.localeCompare(b)).map(([sys, sysNodes]) => {
                    const done = selectedCategory.nodeType === 'sp' ? sysNodes.filter((n) => n.sp_played).length : sysNodes.filter((n) => n.played).length;
                    return (
                      <div key={sys}>
                        <p className="text-xs font-semibold text-kronos-accent mt-4 mb-1.5">
                          {sys} <span className="text-kronos-dim font-normal">({done}/{sysNodes.length})</span>
                        </p>
                        {sysNodes.sort((a, b) => a.name.localeCompare(b.name)).map((node) => {
                          const completed = selectedCategory.nodeType === 'sp' ? node.sp_played : node.played;
                          return (
                            <div key={node.tag} className={`flex items-center justify-between px-3 py-2 rounded-lg bg-kronos-surface mb-1 ${completed ? 'opacity-50' : ''}`}>
                              <div className="flex items-center gap-2">
                                {completed ? <Check size={14} className="text-green-400 flex-shrink-0" /> : <Circle size={14} className="text-kronos-dim flex-shrink-0" />}
                                <span className={`text-[13px] ${completed ? 'text-kronos-dim line-through' : 'text-kronos-text'}`}>{node.name}</span>
                                {node.isJunction && <span className="text-[10px] bg-kronos-accent/20 text-kronos-accent px-1.5 rounded font-medium">{t('mastery.junction')}</span>}
                              </div>
                              <span className="text-xs tabular-nums">
                                {node.mastery_xp > 0 ?
                                  <span className="text-kronos-accent">+{t('mastery.mp_value', { xp: node.mastery_xp.toLocaleString() })}</span> :
                                  <span className="text-kronos-dim/50">{t('mastery.non_mastery')}</span>}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  });
                })() :
                selectedCategory.items && selectedCategory.items.length > 0 ?
                  selectedCategory.items.slice().
                    sort((a, b) => a.mastered === b.mastered ? (a.name ?? '').localeCompare(b.name ?? '') : a.mastered ? 1 : -1).
                    map((item, idx) =>
                      <div
                        key={item.unique_name || item.name || idx}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-lg bg-kronos-surface ${item.mastered ? 'opacity-60' : ''}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          {item.mastered ? <Check size={16} className="text-green-400 flex-shrink-0" /> : <Circle size={16} className="text-kronos-dim flex-shrink-0" />}
                          <span className={`text-[13px] truncate ${item.mastered ? 'text-kronos-dim line-through' : 'text-kronos-text'}`}>{item.name}</span>
                        </div>
                        <div className="text-xs tabular-nums text-kronos-dim text-right flex-shrink-0">
                          <div>{t('ui.comp.rank')} {item.rank || 0}</div>
                          <div className="opacity-75">{t('mastery.mp_value', { xp: (item.mastery_xp || 0).toLocaleString() })}</div>
                        </div>
                      </div>
                    ) :
                  <div className="text-center py-8 text-kronos-dim">{t('mastery.no_items_found')}</div>
              }
            </div>
          </div>
        </div>
      }
    </PageLayout>);
}
