/**
 * Inventory.jsx
 *
 * Displays the user's full collection of items, including equipment, mods,
 * arcanes and resources.  Provides categorised tabs and multi-column
 * filtering (e.g., "Owned + Unmastered").
 */
import { useState, useCallback, useMemo, useEffect, Fragment } from 'react';
import { useUi } from '../contexts/UiContext'
import { resolveGameTerm } from '../lib/gameTerm'
import { Search, Filter, ArrowUpDown, ArrowUp, ArrowDown, Check, Box, Zap, Gem, X, Layers, Eye, LayoutGrid, Boxes, PersonStanding, Crosshair, PawPrint, Sword, Rocket, Car, Sparkles, Shapes, SlidersHorizontal, CheckCircle2, Archive, Dna, Hammer } from 'lucide-react';
import { maskStyle } from '../components/shell/shellUtils';
import { FitGrid, GridSizeControl, useGridSize } from '../components/FitGrid';
import { PageLayout, Card, Input, Button, Tabs, MonitorState, Tooltip } from '../components/UI';
import { useMonitoring } from '../contexts/MonitoringContext';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import ItemDetailPanel from '../components/ItemDetailPanel';



const ITEMS_PER_PAGE = 48;
const NOT_GEAR = new Set(['rivens', 'Arcanes', 'arcanes', 'resources', 'resources_enemy', 'prime_parts', 'consumables', 'mods', 'gear', 'keys', 'misc', 'ayatan', 'relics', 'intrinsics']);

const modBgMap = {
  'Normal Common': 'BronzeBackground.png',
  'Normal Uncommon': 'SilverBackground.png',
  'Normal Rare': 'GoldBackground.png',
  'Normal Legendary': 'LegendaryBackground.png',
  'Galvanized': 'GalvanizedBackground.png',
  'Riven': 'SilverBackground.png',
  'Amalgam': 'AmalgamBackground.png',
  'Peculiar': 'LegendaryBackground.png',
  'Plexus Common': 'BronzeBackground.png',
  'Plexus Uncommon': 'SilverBackground.png',
  'Plexus Rare': 'GoldBackground.png',
  'Archon': 'Background.png',
  'Requiem': 'Background.png',
  'Antivirus': 'Background.png',
  'Potency': 'Background.png',
  'Tome': 'Background.png'
};
const modFrameTopMap = {
  'Normal Common': 'BronzeFrameTop.png',
  'Normal Uncommon': 'SilverFrameTop.png',
  'Normal Rare': 'GoldFrameTop.png',
  'Normal Legendary': 'LegendaryFrameTop.png',
  'Galvanized': 'GalvanizedFrameTop.png',
  'Riven': 'RivenFrameTop.png',
  'Amalgam': 'AmalgamFrameTop.png',
  'Peculiar': 'PeculiarFrameTop.png',
  'Plexus Common': 'AvionicModsFrameTopBronze.png',
  'Plexus Uncommon': 'AvionicModsFrameTopSilver.png',
  'Plexus Rare': 'AvionicModsFrameTopGold.png',
  'Archon': null,
  'Requiem': null,
  'Antivirus': null,
  'Potency': null,
  'Tektolyst': null,
  'Tome': null
};
const modFrameBotMap = {
  'Normal Common': 'BronzeFrameBottom.png',
  'Normal Uncommon': 'SilverFrameBottom.png',
  'Normal Rare': 'GoldFrameBottom.png',
  'Normal Legendary': 'LegendaryFrameBottom.png',
  'Galvanized': 'GalvanizedFrameBottom.png',
  'Riven': 'RivenFrameBottom.png',
  'Amalgam': 'AmalgamFrameBottom.png',
  'Peculiar': 'PeculiarFrameBottom.png',
  'Plexus Common': 'AvionicModsFrameBottomBronze.png',
  'Plexus Uncommon': 'AvionicModsFrameBottomSilver.png',
  'Plexus Rare': 'AvionicModsFrameBottomGold.png',
  'Archon': null,
  'Requiem': null,
  'Antivirus': null,
  'Potency': null,
  'Tektolyst': null,
  'Tome': null
};

export default function Inventory({ initialTab = 'all' } = {}) {
  const { t, locale } = useUi()
  const tl = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
  const INVENTORY_TABS = [
    { id: 'all', label: t('ui.inventory.tab_all') },
    { id: 'prime_parts', label: tl('ui.inventory.tab_sets', 'Sets') },
    { id: 'warframes', label: t('ui.inventory.tab_warframes') },
    { id: 'weapons', label: t('ui.inventory.tab_weapons') },
    { id: 'companions', label: t('ui.inventory.tab_companions') },
    { id: 'companion_weapons', label: t('ui.inventory.tab_companion_weapons') },
    { id: 'archweapons', label: t('ui.inventory.tab_archweapons') },
    { id: 'vehicles', label: t('ui.inventory.tab_vehicles') },
    { id: 'amps', label: t('ui.inventory.tab_amps') },
    { id: 'arcanes', label: tl('ui.inventory.tab_arcanes', 'Arcanes') },
    { id: 'resources', label: tl('ui.inventory.tab_misc', 'Misc') },
    { id: 'ayatan', label: t('ui.inventory.tab_ayatan') }];


  const FILTER_CONFIG = {
    all: ['owned', 'mastered'],
    warframes: ['owned', 'mastered', 'subsumed', 'prime'],
    weapons: ['owned', 'mastered', 'prime', 'primary', 'secondary', 'melee', 'incarnon'],
    companions: ['owned', 'mastered'],
    companion_weapons: ['owned', 'mastered'],
    archweapons: ['owned', 'mastered'],
    vehicles: ['owned', 'mastered', 'archwing', 'kdrive', 'necramech'],
    amps: ['owned', 'mastered'],
    mods: ['owned'],
    prime_parts: ['owned', 'mastered', 'vaulted'],
    resources: ['owned'],
    arcanes: ['owned'],
    ayatan: ['socketed']
  };

  const TRIPLE_FILTERS = new Set(['owned', 'mastered', 'subsumed', 'socketed', 'prime', 'vaulted']);
  const NEG_LABELS = {
    owned: t('ui.inventory.filter_owned'),
    mastered: t('ui.inventory.filter_mastered'),
    subsumed: t('ui.inventory.filter_subsumed'),
    socketed: t('ui.inventory.filter_socketed'),
    prime: t('ui.inventory.filter_prime'),
    vaulted: t('ui.inventory.filter_vaulted_neg'),
    primary: t('ui.inventory.filter_primary'),
    secondary: t('ui.inventory.filter_secondary'),
    melee: resolveGameTerm('/Lotus/Language/Items/MeleeCategoryName', locale),
    incarnon: t('ui.inventory.filter_incarnon'),
    archwing: t('ui.inventory.filter_archwing'),
    kdrive: resolveGameTerm('/Lotus/Language/Game/CrpHoverboardName', locale),
    necramech: t('ui.inventory.filter_necramech'),
  };

  const SORT_CONFIG = {
    all: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    warframes: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    weapons: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    companions: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    companion_weapons: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    archweapons: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    vehicles: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    amps: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'xp', label: t('ui.inventory.sort_xp') }],
    mods: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'quantity', label: t('ui.inventory.sort_count') }, { id: 'rank', label: t('ui.inventory.sort_rank') }],
    prime_parts: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'completion', label: t('ui.inventory.sort_completion') }, { id: 'value', label: t('ui.inventory.sort_value') }],
    resources: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'quantity', label: t('ui.inventory.sort_count') }],
    arcanes: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'quantity', label: t('ui.inventory.sort_count') }, { id: 'rank', label: t('ui.inventory.sort_rank') }],
    ayatan: [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'quantity', label: t('ui.inventory.sort_count') }]
  };
  const { inventoryData, isInventoryLoading, allPrices, isPriceLoading, priceFetchProgress, dropIndex, ExportImages, exportData, cardImagesPath, ExportTextIcons } = useMonitoring();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilterSortPanel, setShowFilterSortPanel] = useState(false);
  const [currentFilters, setCurrentFilters] = useState({});
  const [sortCriteria, setSortCriteria] = useState('name');
  const [sortDirection, setSortDirection] = useState('asc');
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const [primeViewMode, setPrimeViewMode] = useState('sets');
  const [valueMetric, setValueMetric] = useState('plat');
  const [selectedItem, setSelectedItem] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const cardSize = useGridSize('grid_size_v2.inventory');
  const [framesPath, setFramesPath] = useState('');
  const [uiPath, setUiPath] = useState('');
  const [iconsPath, setIconsPath] = useState('');
  useEffect(() => { invoke('get_mod_frames_path').then((p) => setFramesPath(p)).catch(() => { }); }, []);
  useEffect(() => { invoke('get_ui_path').then((p) => setUiPath(p)).catch(() => { }); }, []);
  useEffect(() => { invoke('get_icons_path').then((p) => setIconsPath(p)).catch(() => { }); }, []);

  useEffect(() => { setVisibleCount(ITEMS_PER_PAGE); }, [activeTab, searchQuery, currentFilters, primeViewMode]);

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

  const primePrices = activeTab === 'prime_parts' ? allPrices : null;

  const ducatPrices = useMemo(() => {
    const map = new Map();
    const add = (tbl) => {
      for (const [k, v] of Object.entries(tbl ?? {})) {
        const d = v?.primeSellingPrice;
        if (d && !map.has(k)) map.set(k, d);
      }
    };
    add(exportData?.ExportRecipes);
    add(exportData?.ExportResources);
    add(exportData?.ExportWeapons);
    add(exportData?.ExportWarframes);
    add(exportData?.ExportSentinels);
    add(exportData?.ExportArchwing);
    return map;
  }, [exportData]);
  const ducatsFor = useCallback((un) => {
    if (!un) return 0;
    return ducatPrices.get(un) ?? ducatPrices.get(un.replace('/StoreItems/', '/')) ?? 0;
  }, [ducatPrices]);
  const iconSrc = useCallback((name) => iconsPath ? convertFileSrc(`${iconsPath}/${name}.png`) : null, [iconsPath]);

  const tabItems = useMemo(() => {
    if (!inventoryData) return [];
    if (activeTab === 'prime_parts') {
      const searchArrays = [
        inventoryData.warframes, inventoryData.primary, inventoryData.secondary,
        inventoryData.melee, inventoryData.sentinels, inventoryData.beasts,
        inventoryData.moas, inventoryData.hounds, inventoryData.archwings,
        inventoryData.necramechs, inventoryData.amps];

      const nameToEquipment = new Map();
      for (const arr of searchArrays) {
        for (const item of arr) {
          nameToEquipment.set(item.name, item);
        }
      }
      const sets = Object.values(inventoryData.primeSets ?? {}).filter((set) =>
        set.parts.some((p) => p.quantity > 0)
      ).map((set) => {
        const parent = nameToEquipment.get(set.name) ?? nameToEquipment.get(set.name + ' Prime') ?? {};
        const _value = primePrices?.[set.setPath] ?? (set.parts ?? []).reduce((s, p) => s + (primePrices?.[p.unique_name] ?? 0), 0);
        const _ducats = (set.parts ?? []).reduce((s, p) => s + ducatsFor(p.unique_name), 0);
        return { ...set, owned: parent.owned ?? false, mastered: parent.mastered ?? false, _value, _ducats };
      });
      if (primeViewMode === 'parts') {
        const parts = [];
        for (const set of Object.values(inventoryData.primeSets ?? {})) {
          const parent = nameToEquipment.get(set.name) ?? nameToEquipment.get(set.name + ' Prime') ?? {};
          const setMastered = parent.mastered ?? false;
          for (const p of set.parts) {
            if ((p.quantity ?? 0) <= 0 && (p.crafted ?? 0) <= 0) continue;
            parts.push({
              ...p,
              setName: set.name,
              category: 'prime_parts',
              owned: (p.crafted ?? 0) > 0 || (parent.owned ?? false),
              mastered: setMastered,
              vaulted: set.vaulted ?? false,
              quantity: (p.crafted ?? 0) + (p.quantity ?? 0),
              _value: primePrices?.[p.unique_name] ?? 0,
              _ducats: ducatsFor(p.unique_name)
            });
          }
        }
        return parts;
      }
      return sets;
    }
    if (activeTab === 'vehicles') {
      const vehicles = inventoryData.vehicles ?? [];
      const necramechs = (inventoryData.necramechs ?? []).map((n) => ({ ...n, is_necramech: true }));
      return [...vehicles, ...necramechs];
    }
    if (activeTab === 'ayatan') {
      const ALL_SCULPTURES = [
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexA', name: 'Ayatan Sah Sculpture', amber: 1, cyan: 2, filledEndo: 1500, baseEndo: 300 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexB', name: 'Ayatan Ayr Sculpture', amber: 0, cyan: 3, filledEndo: 1425, baseEndo: 325 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexC', name: 'Ayatan Orta Sculpture', amber: 1, cyan: 3, filledEndo: 2700, baseEndo: 650 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexD', name: 'Ayatan Vaya Sculpture', amber: 1, cyan: 2, filledEndo: 1800, baseEndo: 400 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexE', name: 'Ayatan Piv Sculpture', amber: 1, cyan: 2, filledEndo: 1725, baseEndo: 375 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexF', name: 'Ayatan Anasa Sculpture', amber: 2, cyan: 2, filledEndo: 3450, baseEndo: 2000 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexG', name: 'Ayatan Valana Sculpture', amber: 1, cyan: 2, filledEndo: 1575, baseEndo: 325 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexH', name: 'Ayatan Zambuka Sculpture', amber: 1, cyan: 2, filledEndo: 2600, baseEndo: 450 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexI', name: 'Ayatan Chattraka Sculpture', amber: 1, cyan: 2, filledEndo: 2600, baseEndo: 450 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexJ', name: 'Ayatan Hemakara Sculpture', amber: 1, cyan: 2, filledEndo: 2600, baseEndo: 450 },
        { key: '/Lotus/Types/Items/FusionTreasures/OroFusexEntrati', name: 'Ayatan Kitha Sculpture', amber: 1, cyan: 4, filledEndo: 3000, baseEndo: 450 }];

      const optimalEndo = Math.max(...ALL_SCULPTURES.map((s) => s.filledEndo));
      const leaf = (path) => path.split('/').pop();
      const grouped = {};
      for (const ft of inventoryData.fusionTreasures ?? []) {
        const key = ft.ItemType;
        if (!grouped[key]) grouped[key] = { ItemCount: 0, Sockets: 0 };
        grouped[key].ItemCount += ft.ItemCount ?? 1;
        grouped[key].Sockets += ft.Sockets ?? 0;
      }
      const amberTotal = inventoryData.amberStarCount ?? 0;
      const cyanTotal = inventoryData.cyanStarCount ?? 0;
      const sculpturesWithCount = ALL_SCULPTURES.map((s) => ({ ...s, quantity: grouped[s.key]?.ItemCount ?? 0 }));
      const sortedByGain = [...sculpturesWithCount].sort((a, b) => {
        const gainA = a.filledEndo - a.baseEndo;
        const gainB = b.filledEndo - b.baseEndo;
        const effA = a.amber > 0 ? gainA / a.amber : gainA / 0.5;
        const effB = b.amber > 0 ? gainB / b.amber : gainB / 0.5;
        return effB - effA;
      });
      let remAmber = amberTotal, remCyan = cyanTotal;
      let maxEndoFromFill = 0;
      const fillBreakdown = [];
      for (const s of sortedByGain) {
        const maxByAmber = s.amber > 0 ? Math.floor(remAmber / s.amber) : Infinity;
        const maxByCyan = s.cyan > 0 ? Math.floor(remCyan / s.cyan) : Infinity;
        const canFill = Math.min(s.quantity, maxByAmber, maxByCyan);
        if (canFill > 0) {
          maxEndoFromFill += canFill * s.filledEndo;
          remAmber -= canFill * s.amber;
          remCyan -= canFill * s.cyan;
          fillBreakdown.push({ name: s.name.replace('Ayatan ', '').replace(' Sculpture', ''), count: canFill });
        }
      }
      const maxEndoTotal = maxEndoFromFill + remAmber * 100 + remCyan * 50;
      const fillSummary = fillBreakdown.map((f) => `${f.count}× ${f.name}`).join(', ');
      const items = [
        {
          unique_name: 'stars', name: 'Ayatan Stars',
          image: '',
          category: 'ayatan', isStars: true, owned: true,
          amberCount: amberTotal,
          cyanCount: cyanTotal,
          maxEndoTotal,
          fillSummary
        },
        ...ALL_SCULPTURES.map((s) => {
          const g = grouped[s.key];
          const imgFile = `${leaf(s.key)}.png`;
          return {
            unique_name: s.key,
            name: s.name,
            image: uiPath ? convertFileSrc(`${uiPath}/${imgFile}`) : '',
            category: 'ayatan',
            quantity: g?.ItemCount ?? 0,
            sockets: g?.Sockets ?? 0,
            owned: (g?.ItemCount ?? 0) > 0,
            amberSlots: s.amber,
            cyanSlots: s.cyan,
            filledEndo: s.filledEndo,
            isOptimal: s.filledEndo === optimalEndo
          };
        })];

      return items;
    }
    // All = actual gear only: no resources, prime parts, arcanes, mods, rivens or consumables.
    if (activeTab === 'all') return (inventoryData.all ?? []).filter((i) => !NOT_GEAR.has(i.category));
    return inventoryData[activeTab] ?? [];
  }, [inventoryData, activeTab, uiPath, primePrices, primeViewMode, ducatsFor]);

  const filteredItems = useMemo(() => {
    let items = tabItems;
    if (searchQuery) {
      const q = searchQuery.toLowerCase().split(/\s+/).filter((w) => w.length > 0);
      items = items.filter((item) => {
        const itemName = (item.name ?? '').toLowerCase();
        const components = (item.components ?? []).map((c) => c.toLowerCase());

        // Match if ALL search words exist somewhere in either the name OR components
        return q.every((word) =>
          itemName.includes(word) || components.some((c) => c.includes(word))
        );
      });
    }
    const filterKeys = FILTER_CONFIG[activeTab] ?? [];
    const hasActiveFilter = filterKeys.some((f) => currentFilters[f] !== undefined);
    if (hasActiveFilter) {
      items = items.filter((item) => {
        for (const f of filterKeys) {
          const state = currentFilters[f];
          if (state === undefined) continue;
          if (state === 'yes') {
            if (f === 'owned' && !item.owned) return false;
            if (f === 'mastered' && !item.mastered) return false;
            if (f === 'subsumed' && !item.subsumed) return false;
            if (f === 'incarnon' && !item.is_incarnon) return false;
            if (f === 'primary' && item.weapon_type !== 'primary') return false;
            if (f === 'secondary' && item.weapon_type !== 'secondary') return false;
            if (f === 'melee' && item.weapon_type !== 'melee') return false;
            if (f === 'archwing' && item.vehicle_type !== 'archwing') return false;
            if (f === 'kdrive' && item.vehicle_type !== 'kdrive') return false;
            if (f === 'necramech' && !item.is_necramech) return false;
            if (f === 'prime' && !item.is_prime) return false;
            if (f === 'socketed' && item.sockets <= 0) return false;
            if (f === 'vaulted' && !item.vaulted) return false;
          } else if (state === 'no') {
            if (f === 'owned' && item.owned) return false;
            if (f === 'mastered' && item.mastered) return false;
            if (f === 'subsumed' && item.subsumed) return false;
            if (f === 'prime' && item.is_prime) return false;
            if (f === 'socketed' && item.sockets > 0) return false;
            if (f === 'vaulted' && item.vaulted) return false;
          }
        }
        return true;
      });
    }
    items = [...items].sort((a, b) => {
      // Ayatan stars card always first
      if (a.isStars) return -1;
      if (b.isStars) return 1;
      // Special handling for prime_parts completion sort
      if (activeTab === 'prime_parts' && primeViewMode === 'sets' && sortCriteria === 'completion') {
        const aComplete = (a.ownedCount ?? 0) / (a.totalCount ?? 1);
        const bComplete = (b.ownedCount ?? 0) / (b.totalCount ?? 1);
        return sortDirection === 'asc' ? aComplete - bComplete : bComplete - aComplete;
      }
      if (activeTab === 'prime_parts' && sortCriteria === 'value') {
        let aVal, bVal;
        if (valueMetric === 'ducat') {
          aVal = a._ducats ?? 0; bVal = b._ducats ?? 0;
        } else if (valueMetric === 'ducat_plat') {
          aVal = (a._value ?? 0) > 0 ? (a._ducats ?? 0) / a._value : 0;
          bVal = (b._value ?? 0) > 0 ? (b._ducats ?? 0) / b._value : 0;
        } else {
          aVal = a._value ?? 0; bVal = b._value ?? 0;
        }
        return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
      }
      let av = a[sortCriteria] ?? ''; let bv = b[sortCriteria] ?? '';
      if (typeof av === 'boolean') av = av ? 1 : 0;
      if (typeof bv === 'boolean') bv = bv ? 1 : 0;
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      return sortDirection === 'asc' ? av < bv ? -1 : av > bv ? 1 : 0 : av < bv ? 1 : av > bv ? -1 : 0;
    });
    return items;
  }, [tabItems, searchQuery, currentFilters, activeTab, sortCriteria, sortDirection, primeViewMode, valueMetric]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);

  const sortOptions = activeTab === 'prime_parts' && primeViewMode === 'parts'
    ? [{ id: 'name', label: t('ui.inventory.sort_name') }, { id: 'quantity', label: t('ui.inventory.sort_count') }, { id: 'value', label: t('ui.inventory.sort_value') }]
    : (SORT_CONFIG[activeTab] ?? []);

  const switchPrimeView = (mode) => {
    const keepCriteria = mode === 'parts' ? ['name', 'quantity', 'value'] : ['name', 'completion', 'value'];
    setPrimeViewMode(mode);
    if (!keepCriteria.includes(sortCriteria)) {
      setSortCriteria('name');
      setSortDirection('asc');
    }
  };

  const modBg = useCallback((mf, item) => {
    if (!framesPath) return '';
    if (mf === 'Tektolyst') {
      // Antique mod frame files are named by the mod's ENGLISH name (e.g.
      // "Ulashta-Shol.png")  -  the localized name would 404. englishName is
      // stamped at parse time from the EN dict; fall back to the name.
      const modName = item?.englishName || item?.name;
      if (modName) {
        const src = convertFileSrc(`${framesPath}/${mf}/${modName.replace(/\s+/g, '')}.png`);
        return src;
      }
      return '';
    }
    return framesPath && modBgMap[mf] ? convertFileSrc(`${framesPath}/${mf}/${modBgMap[mf]}`) : '';
  }, [framesPath]);
  const modFrameTop = useCallback((mf) => framesPath && modFrameTopMap[mf] ? convertFileSrc(`${framesPath}/${mf}/${modFrameTopMap[mf]}`) : '', [framesPath]);
  const modFrameBot = useCallback((mf) => framesPath && modFrameBotMap[mf] ? convertFileSrc(`${framesPath}/${mf}/${modFrameBotMap[mf]}`) : '', [framesPath]);
  const isModFrame = useCallback((item) => item.category === 'mods' && framesPath && (modBgMap[item.modFrame] || item.modFrame === 'Tektolyst'), [framesPath]);

  const tabLabel = INVENTORY_TABS.find((t) => t.id === activeTab)?.label ?? activeTab;

  const ACTIVE = 'bg-kronos-accent/25 text-kronos-text ring-1 ring-inset ring-kronos-accent/50';
  const IDLE = 'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover';
  const filterKeys = FILTER_CONFIG[activeTab] ?? [];
  const activeFilterCount = filterKeys.filter((f) => currentFilters[f] !== undefined).length;
  const TAB_ICONS = {
    all: LayoutGrid, prime_parts: Boxes, warframes: PersonStanding, weapons: Crosshair, companions: PawPrint,
    companion_weapons: Sword, archweapons: Rocket, vehicles: Car, amps: Zap, arcanes: Sparkles, resources: Gem, ayatan: Shapes
  };
  const changeTab = (id) => { setActiveTab(id); setCurrentFilters({}); setSortCriteria('name'); setSortDirection('asc'); setShowFilters(false); };
  const sources = (un, name) => {
    const norm = un ? un.replace('/StoreItems/', '/') : '';
    const raw = dropIndex?.[norm] || dropIndex?.['display:' + (name || '').toLowerCase().trim()] || [];
    const seen = new Set();
    return raw.filter((s) => {
      const k = s.type + ':' + (s.relicName || s.relicManifest || s.nodeName || s.enemyName || s.bountyLevel || s.syndicateName || s.sourceName || '') + (s.rotation || '');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 8);
  };
  const sourceLine = (s) =>
    s.type === 'relic' ? `${s.relicName || s.relicManifest}${s.rarity ? ` (${s.rarity.charAt(0) + s.rarity.slice(1).toLowerCase()})` : ''}` :
      s.type === 'mission' ? `${s.nodeName}${s.rotation ? ` · Rot ${s.rotation}` : ''}` :
        s.type === 'enemy' ? s.enemyName :
          s.type === 'bounty' ? `${s.bountyLevel}${s.rotation ? ` · Rot ${s.rotation}` : ''}` :
            (s.syndicateName || s.objectiveName || s.keyName || s.sourceName || s.type);
  const SourcesTip = ({ list, children }) => list.length === 0 ? children :
    <Tooltip
      position="top"
      content={
        <div className="max-w-[260px] space-y-0.5">
          <p className="text-[10px] font-semibold text-kronos-accent">{t('ui.inventory.drop_sources')}</p>
          {list.map((s, i) =>
            <p key={i} className="text-[11px] text-kronos-text leading-tight">
              {sourceLine(s)}{typeof s.chance === 'number' ? <span className="text-kronos-dim ml-1">{(s.chance * 100).toFixed(1)}%</span> : null}
            </p>
          )}
        </div>
      }>
      {children}
    </Tooltip>;
  const priceChip = (plat, ducats) => (plat > 0 || ducats > 0) &&
    <span className="flex items-center gap-2 text-[13px] font-semibold tabular-nums">
      {plat > 0 && <span className="flex items-center gap-1 text-kronos-text">{plat}<img src={iconSrc('Platinum') ?? ''} className="w-4 h-4 object-contain" alt="" /></span>}
      {ducats > 0 && <span className="flex items-center gap-1 text-amber-300">{ducats}<img src={iconSrc('Ducats') ?? ''} className="w-4 h-4 object-contain" alt="" /></span>}
    </span>;
  const masteryBadge = (mastered) =>
    <span
      title={mastered ? t('ui.comp.mastered') : t('ui.inventory.badge_unmastered')}
      className={`w-6 h-6 rounded-full flex items-center justify-center ring-1 ring-inset flex-shrink-0
        ${mastered ? 'bg-amber-400/20 ring-amber-300/60 shadow-[0_0_10px_rgba(251,191,36,0.25)]' : 'bg-black/20 ring-white/10'}`}>
      {uiPath ?
        <span className="w-4 h-4" style={maskStyle(convertFileSrc(`${uiPath}/IconMastery.png`), mastered ? '#fcd34d' : 'rgba(255,255,255,0.28)')} /> :
        <span className={`w-2 h-2 rounded-full ${mastered ? 'bg-amber-300' : 'bg-white/25'}`} />}
    </span>;

  const renderHeaderPanel = () =>
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] group">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-kronos-dim group-focus-within:text-kronos-accent transition-colors" size={16} />
          <Input
            placeholder={t('inventory.search_placeholder', { tab: tabLabel })}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-10 bg-black/20 border-0 ring-1 ring-inset ring-kronos-border focus:ring-kronos-accent/50 text-sm" />
        </div>

        {activeTab === 'prime_parts' &&
          <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-10">
            <button onClick={() => switchPrimeView('sets')} className={`h-full px-3 rounded-md text-[13px] font-medium transition-all ${primeViewMode === 'sets' ? ACTIVE : IDLE}`}>{t('ui.inventory.view_sets')}</button>
            <button onClick={() => switchPrimeView('parts')} className={`h-full px-3 rounded-md text-[13px] font-medium transition-all ${primeViewMode === 'parts' ? ACTIVE : IDLE}`}>{t('ui.inventory.view_parts')}</button>
          </div>
        }

        {/* Sort */}
        <div className="flex items-center gap-1 p-1 bg-black/20 rounded-lg ring-1 ring-inset ring-kronos-border h-10">
          <ArrowUpDown size={13} className="text-kronos-dim mx-1.5" />
          {(sortOptions ?? []).map((c) => {
            const isActive = sortCriteria === c.id;
            const onClick = () => {
              if (c.id === 'value' && isActive) {
                if (valueMetric === 'plat' && sortDirection === 'asc') setSortDirection('desc');
                else if (valueMetric === 'plat') { setValueMetric('ducat'); setSortDirection('asc'); }
                else if (valueMetric === 'ducat' && sortDirection === 'asc') setSortDirection('desc');
                else { setValueMetric('plat'); setSortDirection('asc'); }
                return;
              }
              if (isActive) setSortDirection((p) => (p === 'desc' ? 'asc' : 'desc'));
              else { setSortCriteria(c.id); setSortDirection(c.id === 'name' ? 'asc' : 'desc'); if (c.id === 'value') setValueMetric('plat'); }
            };
            return (
              <button key={c.id} onClick={onClick} className={`h-full px-2.5 rounded-md text-[13px] font-medium transition-all flex items-center gap-1 ${isActive ? ACTIVE : IDLE}`}>
                {c.id === 'value' && isActive ? (valueMetric === 'ducat' ? t('ui.inventory.sort_ducat') : t('ui.inventory.sort_plat')) : c.label}
                {isActive && (sortDirection === 'desc' ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
              </button>
            );
          })}
        </div>

        <GridSizeControl size={cardSize} />

        {filterKeys.length > 0 &&
          <div className="relative">
            <button
              onClick={() => setShowFilters((v) => !v)}
              className={`h-10 px-3.5 rounded-lg text-[13px] font-medium flex items-center gap-2 ring-1 ring-inset transition-colors ${activeFilterCount > 0 || showFilters ? ACTIVE : 'bg-black/20 ring-kronos-border text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
              <SlidersHorizontal size={15} />{t('foundry.filters', 'Filters')}
              {activeFilterCount > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-kronos-accent text-kronos-bg text-[11px] font-semibold flex items-center justify-center">{activeFilterCount}</span>}
            </button>
            {showFilters &&
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowFilters(false)} />
                <div className="absolute right-0 top-full mt-2 z-50 w-[340px] rounded-xl bg-kronos-surface ring-1 ring-kronos-border shadow-[0_12px_40px_rgba(0,0,0,0.6)] p-3">
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-[14px] font-semibold text-kronos-text">{t('foundry.filters', 'Filters')}</span>
                    <button onClick={() => setCurrentFilters({})} disabled={activeFilterCount === 0} className="text-xs text-kronos-dim hover:text-kronos-text disabled:opacity-40">{t('foundry.reset', 'Reset')}</button>
                  </div>
                  <div className="space-y-1">
                    {filterKeys.map((f) =>
                      <div key={f} className="flex items-center gap-3 px-1 py-1">
                        <span className="flex-1 min-w-0 text-[13px] text-kronos-dim truncate">{t(`ui.inventory.filter_${f}`) === `ui.inventory.filter_${f}` ? NEG_LABELS[f] : t(`ui.inventory.filter_${f}`)}</span>
                        <div className="flex items-center gap-0.5 p-0.5 bg-black/25 rounded-md ring-1 ring-inset ring-kronos-border">
                          {[[undefined, t('foundry.any', 'Any')], ['yes', t('foundry.yes', 'Yes')], ...(TRIPLE_FILTERS.has(f) ? [['no', t('foundry.no', 'No')]] : [])].map(([val, lbl]) =>
                            <button
                              key={String(val)}
                              onClick={() => setCurrentFilters((prev) => {
                                if (val === undefined) { const { [f]: _, ...rest } = prev; return rest; }
                                return { ...prev, [f]: val };
                              })}
                              className={`h-6 px-2.5 rounded text-xs font-medium transition-colors ${currentFilters[f] === val ? ACTIVE : 'text-kronos-dim hover:text-kronos-text'}`}>
                              {lbl}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            }
          </div>
        }
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap items-center gap-1">
        {INVENTORY_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id] || LayoutGrid;
          return (
            <button key={tab.id} onClick={() => changeTab(tab.id)} className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-all flex items-center gap-2 ${activeTab === tab.id ? ACTIVE : IDLE}`}>
              <Icon size={15} />{tab.label}
            </button>
          );
        })}
      </div>
    </div>;

  // ── Cards ─────────────────────────────────────────────────────────────────
  const renderSetCard = (set, idx) => {
    const totalOwned = set.parts.reduce((s, p) => s + Math.min((p.crafted ?? 0) + (p.quantity ?? 0), p.need ?? 1), 0);
    const totalNeed = set.parts.reduce((s, p) => s + (p.need ?? 1), 0);
    const isComplete = totalOwned >= totalNeed;
    const bpPart = set.parts.find((p) => p.isBlueprint);
    const bpCount = bpPart?.quantity ?? 0;
    const setsPossible = bpCount > 0 ? Math.min(bpCount, ...set.parts.map((p) => Math.floor(((p.crafted ?? 0) + (p.quantity ?? 0)) / (p.need ?? 1)))) : 0;
    const setValue = primePrices?.[set.setPath] ?? set.parts.reduce((sum, p) => sum + (primePrices?.[p.unique_name] ?? 0) * (p.need ?? 1), 0);
    return (
      <div key={set.name + idx} className={`card-rim rounded-xl overflow-hidden flex flex-col bg-kronos-surface ${isComplete ? 'card-rim-ready bg-gradient-to-b from-emerald-400/[0.12] to-transparent' : 'bg-gradient-to-b from-amber-200/[0.07] to-transparent'}`}>
        <div className="flex items-center gap-3 px-3 pt-3 pb-2.5">
          <div className="relative w-16 h-16 rounded-lg bg-black/25 flex items-center justify-center flex-shrink-0 p-1">
            {set.image ? <img src={set.image} alt="" loading="lazy" className="max-w-full max-h-full object-contain" onError={handleImgError} /> : <div className="w-8 h-8 rounded bg-white/5" />}
            {set.owned && <CheckCircle2 size={16} className="absolute -bottom-1 -left-1 text-emerald-300 bg-kronos-bg rounded-full" />}
            <span className="absolute -bottom-1.5 -right-1.5 h-5 px-1.5 rounded-md bg-kronos-bg ring-1 ring-inset ring-white/15 text-[12px] font-bold leading-5 text-kronos-text tabular-nums" title="Complete sets you could build">×{setsPossible}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[16px] font-semibold text-kronos-text truncate">{set.name} {t('inventory.set')}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-xs font-medium tabular-nums ${isComplete ? 'text-emerald-300' : 'text-kronos-dim'}`}>{totalOwned}/{totalNeed} parts</span>
              {set.vaulted && <Archive size={13} className="text-amber-300/80" />}
              {set.mastered && masteryBadge(true)}
            </div>
          </div>
          {isPriceLoading ? <span className="w-10 h-3 bg-white/10 rounded animate-pulse" /> : priceChip(setValue, set._ducats ?? 0)}
        </div>
        <div className="grid gap-1.5 px-3 pb-3" style={{ gridTemplateColumns: `repeat(${Math.min(set.parts.length, 4)}, minmax(0, 1fr))` }}>
          {set.parts.map((part, pi) => {
            const need = part.need ?? 1;
            const have = (part.crafted ?? 0) + (part.quantity ?? 0);
            const met = have >= need;
            const bpOnly = part.crafted !== undefined && (part.quantity ?? 0) > 0 && (part.crafted ?? 0) === 0;
            const shortName = part.isBlueprint ? 'Blueprint' : part.name.replace(set.name, '').replace(/ Blueprint$/, '').trim() || part.name;
            return (
              <SourcesTip key={pi} list={sources(part.unique_name, part.name)}>
                <div className={`h-full flex flex-col items-center justify-center gap-0.5 px-1.5 py-2 rounded-lg ring-1 ring-inset cursor-help
                  ${met ? 'bg-amber-200/[0.08] ring-amber-200/30' : 'bg-black/25 ring-white/[0.06]'}`}>
                  <div className="flex items-center gap-1.5">
                    <div className="relative w-8 h-8 flex items-center justify-center">
                      {part.image ? <img src={part.image} alt="" loading="lazy" className={`max-w-full max-h-full object-contain ${met ? '' : 'opacity-55'}`} onError={handleImgError} /> : <div className="w-5 h-5 rounded bg-white/5" />}
                      {bpOnly && <span className="absolute -top-1 -left-1.5 h-3.5 px-0.5 rounded bg-sky-400 text-[8px] font-bold leading-[14px] text-black">BP</span>}
                    </div>
                    <span className={`text-[14px] font-semibold tabular-nums ${met ? 'text-kronos-text' : 'text-kronos-dim'}`}>{have}/{need}</span>
                  </div>
                  <span className={`text-[12px] truncate max-w-full ${met ? 'text-amber-100/90' : 'text-kronos-dim'}`}>{shortName}</span>
                </div>
              </SourcesTip>
            );
          })}
        </div>
      </div>
    );
  };

  const renderItemCard = (item, idx) => {
    const isUnowned = !item.owned;
    const isPrimePart = item.category === 'prime_parts';
    const isStack = ['mods', 'resources', 'arcanes', 'Arcanes', 'consumables'].includes(item.category) || isPrimePart;
    const hasLoadout = item.loadouts || item.archonShards || item.focusLens;
    const categoryLabel = item.category === 'mods' ? (item.rarity ? t(`ui.inventory.mod_rarity_${item.rarity.toLowerCase()}`) : t('ui.inventory.badge_mod')) :
      item.weapon_type || item.vehicle_type ? t(`ui.inventory.filter_${(item.weapon_type || item.vehicle_type).toLowerCase()}`) :
        isPrimePart ? t('ui.inventory.badge_prime_part') : t(`ui.inventory.cat_${item.category?.toLowerCase()}`);
    const rankPct = item.max_rank > 0 ? Math.min(100, (item.rank ?? 0) / item.max_rank * 100) : 0;
    const src = sources(item.unique_name, item.name);
    return (
      <div
        key={item.unique_name + idx}
        onClick={hasLoadout ? () => setSelectedItem(item) : undefined}
        className={`card-rim rounded-xl overflow-hidden flex flex-col bg-kronos-surface bg-gradient-to-b from-amber-200/[0.07] to-transparent ${isUnowned ? 'opacity-60 hover:opacity-100' : ''} ${hasLoadout ? 'cursor-pointer' : ''}`}>
        <div className="flex items-center gap-1.5 px-3 pt-2.5">
          <p className="flex-1 min-w-0 text-[16px] font-semibold text-kronos-text truncate" title={item.name}>{item.name}</p>
          {item.is_incarnon &&
            <span title={item.incarnon_evolution_level >= 0 ? t('ui.inventory.incarnon_rank', { level: item.incarnon_evolution_level }) : t('ui.inventory.filter_incarnon')}><Sparkles size={14} className="text-violet-300" /></span>}
          {item.subsumed && <span title={t('ui.comp.subsumed')}><Dna size={14} className="text-emerald-300" /></span>}
          {item.needed_for_crafting && !isStack &&
            <span title={`${t('ui.inventory.needed_to_craft')}: ${(item.crafting_details ?? []).map((d) => d.name).join(', ')}`}><Hammer size={14} className="text-yellow-400" /></span>}
          {isPrimePart && !isPriceLoading && priceChip(item._value ?? 0, item._ducats ?? 0)}
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5 flex-1">
          <div className="relative w-20 h-20 rounded-lg bg-black/25 flex items-center justify-center flex-shrink-0 p-1.5">
            {item.image ?
              <img src={item.image} alt="" loading="lazy" className={`max-w-full max-h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)] ${isUnowned ? 'grayscale opacity-50' : ''}`} onError={handleImgError} /> :
              <Box size={26} className="text-kronos-dim/40" />}
            {!isUnowned && item.formas > 0 &&
              <span className="absolute -top-1.5 -left-1.5 flex items-center gap-0.5 h-5 pl-1 pr-0.5 rounded-md bg-kronos-bg ring-1 ring-inset ring-amber-300/40 text-[11px] font-bold text-amber-300" title="Forma">
                {item.formas}<img src={iconsPath ? convertFileSrc(`${iconsPath}/Forma.png`) : ''} className="w-3.5 h-3.5 object-contain" alt="" />
              </span>}
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-kronos-accent truncate">{categoryLabel}</p>
            {isStack ?
              <p className={`text-[20px] font-semibold tabular-nums leading-none ${item.quantity > 0 ? 'text-kronos-text' : 'text-kronos-dim'}`}>
                {item.quantity > 0 ? `×${Number(item.quantity).toLocaleString()}` : t('ui.inventory.badge_unowned')}
              </p> :
              !isUnowned && item.max_rank > 0 &&
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-kronos-dim">{t('ui.comp.rank')}</span>
                  <span className={`tabular-nums font-medium ${item.rank === item.max_rank ? 'text-amber-300' : 'text-kronos-text'}`}>{item.rank ?? 0}/{item.max_rank}</span>
                </div>
                <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
                  <div className={`h-full rounded-full ${item.rank === item.max_rank ? 'bg-amber-300' : 'bg-kronos-accent'}`} style={{ width: `${rankPct}%` }} />
                </div>
              </div>}
            {isStack && item.max_rank > 0 &&
              <p className="text-xs text-kronos-dim">{t('ui.comp.rank')} <span className="text-kronos-text font-medium tabular-nums">{item.rank ?? 0}/{item.max_rank}</span></p>}
          </div>
        </div>
        <div className="flex items-center gap-2.5 px-3 py-2 border-t border-white/[0.06] bg-black/10 text-xs">
          {!isStack && masteryBadge(!!item.mastered)}
          {item.owned ?
            <span className="inline-flex items-center gap-1 text-kronos-text/85"><CheckCircle2 size={14} />{t('mastery.owned', 'Owned')}</span> :
            <span className="text-kronos-dim">{t('ui.inventory.badge_unowned')}</span>}
          {item.vaulted && <Archive size={14} className="text-amber-300/80" />}
          {src.length > 0 &&
            <SourcesTip list={src}>
              <span className="ml-auto inline-flex items-center gap-1 text-kronos-dim hover:text-kronos-accent cursor-help"><Layers size={12} />{t('ui.inventory.sources')}</span>
            </SourcesTip>}
        </div>
      </div>
    );
  };

  return (
    <>
    <PageLayout
      titleKey="screen.inventory"
      subtitle={t('ui.inventory.subtitle_items', { visible: filteredItems.length, total: tabItems.length })}
      extra={renderHeaderStats(inventoryData, iconsPath)}
      headerPanel={renderHeaderPanel()}>

      <div className="flex flex-col gap-6 flex-1 min-h-0">
        {inventoryData === undefined ?
          <MonitorState isLoading className="py-20" /> :
          inventoryData === null ?
            <MonitorState className="py-20" /> :
            filteredItems.length === 0 ?
              <div className="text-center py-20 text-kronos-dim">{t('inventory.no_items_found')} {tabLabel.toLowerCase()}.</div> :
              activeTab === 'prime_parts' && primeViewMode === 'sets' ?
                <>
                  {(priceFetchProgress || isPriceLoading) &&
                    <p className="text-xs text-kronos-accent px-1">{priceFetchProgress ? `Fetching plat values ${priceFetchProgress.current}/${priceFetchProgress.total}…` : t('ui.inventory.fetching_prices')}</p>}
                  <FitGrid base={400} k={cardSize.k} gap={12}>
                    {filteredItems.map(renderSetCard)}
                  </FitGrid>
                </> :
                activeTab === 'ayatan' ?
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pb-4">
                    {filteredItems.map((item, idx) => {
                      if (item.isStars) {
                        const starImg = (name) => uiPath ? convertFileSrc(`${uiPath}/${name}.png`) : '';
                        return (
                          <div key="stars" className="group relative rounded-xl border border-white/5 overflow-hidden bg-gradient-to-br from-yellow-500/5 to-cyan-500/5 h-32 cursor-default">
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 transition-opacity duration-200 group-hover:opacity-0">
                              <div className="flex gap-6 items-center">
                                <div className="flex flex-col items-center gap-1">
                                  <img src={starImg('OroFusexOrnamentB')} className="w-8 h-8 object-contain" alt="" />
                                  <span className="text-sm font-black text-yellow-400">{item.amberCount.toLocaleString()}</span>
                                </div>
                                <div className="flex flex-col items-center gap-1">
                                  <img src={starImg('OroFusexOrnamentA')} className="w-8 h-8 object-contain" alt="" />
                                  <span className="text-sm font-black text-cyan-400">{item.cyanCount.toLocaleString()}</span>
                                </div>
                              </div>
                              <p className="text-[10px] font-black text-kronos-dim uppercase tracking-widest">{t('ui.inventory.ayatan_stars')}</p>
                              <p className="text-xs font-black text-kronos-text text-center">~{item.maxEndoTotal.toLocaleString()} endo max</p>
                            </div>
                            {item.fillSummary &&
                              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 transition-opacity duration-200 opacity-0 group-hover:opacity-100">
                                <p className="text-[10px] font-black text-kronos-accent uppercase tracking-widest mb-2">{t('ui.inventory.optimal_fill_order')}</p>
                                <p className="text-xs font-medium text-kronos-text text-center leading-relaxed">{item.fillSummary}</p>
                              </div>
                            }
                          </div>);

                      }
                      return (
                        <div key={item.unique_name + idx} className={`relative rounded-xl overflow-hidden flex items-stretch h-32 ring-1 ring-inset ${item.quantity > 0 ? 'bg-kronos-surface ring-kronos-border' : 'bg-kronos-surface/50 ring-white/10 opacity-60'}`}>
                          {item.isOptimal &&
                            <div className="absolute top-2 right-2 z-10 px-2 py-0.5 bg-yellow-500 text-black text-[9px] font-black uppercase tracking-wider rounded shadow-lg">{t('ui.inventory.optimal')}

                            </div>
                          }
                          <div className="w-24 flex-shrink-0 flex items-center justify-center p-3">
                            {item.image ?
                              <img src={item.image} alt="" className="max-w-full max-h-full object-contain" onError={handleImgError} /> :

                              <div className="w-12 h-12 flex items-center justify-center bg-kronos-panel/30 rounded-lg">
                                <img src={uiPath ? convertFileSrc(`${uiPath}/Ayatan.png`) : ''} alt="" className="max-w-[60%] max-h-[60%] object-contain opacity-30" />
                              </div>
                            }
                          </div>
                          <div className="flex flex-col justify-center gap-1 py-3 pr-4 min-w-0 flex-1">
                            <p className="text-sm font-semibold text-kronos-text leading-tight whitespace-normal">{item.name.replace('Ayatan ', '').replace(' Sculpture', '')}</p>
                            <p className="text-base font-bold text-kronos-text leading-tight">{item.quantity > 0 ? `×${item.quantity}` : t('inventory.none_owned')}</p>
                            <p className={`text-[11px] font-black ${item.sockets > 0 ? 'text-green-400' : 'text-kronos-dim'}`}>
                              {item.sockets} {t('inventory.filled')} · {(item.quantity * item.filledEndo).toLocaleString()}{t('inventory.endo')}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {Array.from({ length: item.amberSlots }).map((_, i) =>
                                <img key={`a-${i}`} src={uiPath ? convertFileSrc(`${uiPath}/OroFusexOrnamentB.png`) : ''} className="w-4 h-4 object-contain" alt="" />
                              )}
                              {Array.from({ length: item.cyanSlots }).map((_, i) =>
                                <img key={`c-${i}`} src={uiPath ? convertFileSrc(`${uiPath}/OroFusexOrnamentA.png`) : ''} className="w-4 h-4 object-contain" alt="" />
                              )}
                            </div>
                          </div>
                        </div>);

                    })}
                  </div> :
                  <FitGrid base={306} k={cardSize.k} gap={12}>
                    {filteredItems.map(renderItemCard)}
                  </FitGrid>
        }
      </div>
    </PageLayout>
    <ItemDetailPanel
      item={selectedItem}
      isOpen={!!selectedItem}
      onClose={() => setSelectedItem(null)}
      framesPath={framesPath}
      iconsPath={iconsPath}
      uiPath={uiPath}
      cardImagesPath={cardImagesPath}
      exportTextIcons={ExportTextIcons}
    />
    </>);
}


function renderHeaderStats(inventoryData, iconsPath) {
  if (!inventoryData?.account) return null;
  const { credits, platinum, forma, aura_forma, stance_forma, umbra_forma, orokin_reactor, orokin_catalyst, endo } = inventoryData.account;
  const { t, locale } = useUi();
  const iconSrc = (name) => iconsPath ? convertFileSrc(`${iconsPath}/${name}.png`) : null;
  const StatWidget = ({ icon, label, value, accent = 'text-kronos-dim', tooltip = null }) =>
    <div className="flex items-stretch gap-1.5 min-w-[50px] relative group">
      {icon && <img src={icon} className="w-[30px] object-contain flex-shrink-0 self-stretch" alt="" />}
      <div className="flex flex-col justify-between py-[1px] min-w-0">
        <span className={`text-[11px] ${accent} font-medium leading-tight`}>{label}</span>
        <span className="text-sm font-bold text-kronos-text leading-tight">{value}</span>
      </div>
      {tooltip}
    </div>;

  return (
    <div className="flex items-center gap-5 ml-auto pr-3">
      <StatWidget icon={iconSrc('Credits')} label={t('ui.inventory.credits')} value={credits.toLocaleString()} />
      <StatWidget icon={iconSrc('Platinum')} label={t('ui.inventory.platinum')} value={platinum.toLocaleString()} accent="text-kronos-accent" />
      <StatWidget icon={iconSrc('EndoIconRenderLarge')} label={t('ui.inventory.endo')} value={endo.toLocaleString()} accent="text-orange-400" />
      <div className="h-8 w-px bg-white/10" />
      <StatWidget icon={iconSrc('Forma')} label={resolveGameTerm('/Lotus/Language/Items/Forma', locale)} value={forma + aura_forma + stance_forma + umbra_forma} accent="text-kronos-accent"
        tooltip={
          <div className="absolute top-full right-0 mt-2 p-3 bg-kronos-bg border border-white/10 rounded-lg shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[110] min-w-[180px] glass-panel">
            <div className="space-y-3">
              <div className="flex justify-between items-center gap-3">
                <span className="flex items-center gap-2 text-[15px] text-kronos-dim uppercase font-bold whitespace-nowrap">{iconSrc('Forma') && <img src={iconSrc('Forma')} className="w-8 h-8 object-contain flex-shrink-0" alt="" />}{t('ui.inventory.forma_standard')}</span>
                <span className="text-[15px] font-bold text-kronos-text tabular-nums">{forma}</span>
              </div>
              {aura_forma > 0 && <div className="flex justify-between items-center gap-3"><span className="flex items-center gap-2 text-[15px] text-blue-300 uppercase font-bold whitespace-nowrap">{iconSrc('FormaUmbra') && <img src={iconSrc('FormaUmbra')} className="w-8 h-8 object-contain flex-shrink-0" alt="" />}{t('ui.inventory.forma_aura')}</span><span className="text-[15px] font-bold text-kronos-text tabular-nums">{aura_forma}</span></div>}
              {stance_forma > 0 && <div className="flex justify-between items-center gap-3"><span className="flex items-center gap-2 text-[15px] text-green-300 uppercase font-bold whitespace-nowrap">{iconSrc('FormaStance') && <img src={iconSrc('FormaStance')} className="w-8 h-8 object-contain flex-shrink-0" alt="" />}{t('ui.inventory.forma_stance')}</span><span className="text-[15px] font-bold text-kronos-text tabular-nums">{stance_forma}</span></div>}
              {umbra_forma > 0 && <div className="flex justify-between items-center gap-3"><span className="flex items-center gap-2 text-[15px] text-purple-400 uppercase font-bold whitespace-nowrap">{iconSrc('OmegaForma') && <img src={iconSrc('OmegaForma')} className="w-8 h-8 object-contain flex-shrink-0" alt="" />}{resolveGameTerm('/Lotus/Language/Sacrifice/UmbraAvatarName', locale)}</span><span className="text-[15px] font-bold text-kronos-text tabular-nums">{umbra_forma}</span></div>}
            </div>
          </div>
        } />

      <StatWidget icon={iconSrc('Reactor')} label={t('ui.inventory.reactors')} value={orokin_reactor} accent="text-yellow-500" />
      <StatWidget icon={iconSrc('Catalyst')} label={t('ui.inventory.catalysts')} value={orokin_catalyst} accent="text-blue-400" />
    </div>);

}