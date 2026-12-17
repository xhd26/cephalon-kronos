// Navigation layout for the main window shell.
//
// Screens are grouped into labelled sections in the left rail. Each item keeps
// the screen id used by App.jsx. `icon` is a file in data/assets/ui (rendered
// as a tinted mask); `lucide` is a lucide-react component used when no game
// icon exists. An item with `children` opens a flyout submenu on hover;
// clicking the item itself goes to its first child.

import {
  BarChart3, Gem, Hammer, LineChart, Shield, CalendarDays, BellRing, Star,
  Lock, LayoutDashboard, History, MoreHorizontal,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    id: 'collection',
    labelKey: 'nav.group.collection',
    fallback: 'Collection',
    items: [
      { id: 'foundry', icon: 'IconFoundry.png', fallback: 'Foundry' },
      { id: 'mastery', icon: 'IconMastery.png', labelKey: 'nav.mastery_helper', fallback: 'Mastery helper' },
    ],
  },
  {
    id: 'inventory',
    labelKey: 'nav.group.inventory',
    fallback: 'Inventory',
    items: [
      { id: 'inventory', icon: 'IconInventory.png' },
      { id: 'relics', icon: 'IconRelic.png', labelKey: 'nav.relic_planner', fallback: 'Relic planner' },
      {
        id: 'resources_menu', lucide: Gem, labelKey: 'nav.resources', fallback: 'Resources',
        children: [
          { id: 'resources', lucide: Gem, labelKey: 'nav.resource_inventory', fallback: 'Resources' },
          { id: 'crafting_helper', lucide: Hammer, labelKey: 'nav.crafting_helper', fallback: 'Crafting helper' },
          { id: 'archon_shards', icon: 'ArchonAmarIcon.png', labelKey: 'nav.archon_shards', fallback: 'Archon shards' },
        ],
      },
    ],
  },
  {
    id: 'trading',
    labelKey: 'nav.group.trading',
    fallback: 'Trading',
    items: [
      {
        id: 'rivens_menu', icon: 'IconRiven.png', labelKey: 'nav.rivens', fallback: 'Rivens',
        children: [
          { id: 'rivens_unveiled', icon: 'IconRiven.png', labelKey: 'nav.unveiled_stash', fallback: 'Unveiled stash' },
          { id: 'rivens_veiled', lucide: Lock, labelKey: 'nav.veiled_stash', fallback: 'Veiled stash' },
        ],
      },
      { id: 'trading_analytics', lucide: LineChart, labelKey: 'nav.trading_analytics', fallback: 'Trading analytics' },
    ],
  },
  {
    id: 'overview',
    labelKey: 'nav.group.overview',
    fallback: 'Overview',
    items: [
      {
        id: 'arbitrations_menu', lucide: Shield, labelKey: 'nav.arbitrations', fallback: 'Arbitrations',
        children: [
          { id: 'arbitrations', lucide: CalendarDays, labelKey: 'nav.arb_schedule', fallback: 'Schedule' },
          { id: 'arbitrations_alerts', lucide: BellRing, labelKey: 'nav.arb_alerts', fallback: 'Alerts' },
          { id: 'arbitrations_favorites', lucide: Star, labelKey: 'nav.arb_favorites', fallback: 'Favorites' },
        ],
      },
      { id: 'stats', lucide: BarChart3, labelKey: 'nav.stats', fallback: 'Stats' },
    ],
  },
];

// Pinned to the bottom of the rail.
export const NAV_FOOTER = [
  {
    id: 'more_menu', lucide: MoreHorizontal, labelKey: 'nav.more', fallback: 'More',
    children: [
      { id: 'dashboard', lucide: LayoutDashboard },
      { id: 'history', lucide: History },
      { id: 'collectibles', icon: 'GrimoireMarker.png' },
      { id: 'checklist', icon: 'IconChecklist.png' },
      { id: 'mods', icon: 'Mods.png' },
      { id: 'notes', icon: 'IconNotes.png' },
      { id: 'maps', icon: 'IconMap.png' },
      { id: 'adversaries', icon: 'Adversaries.png' },
      { id: 'wiki', icon: 'Wiki.png' },
      { id: 'about', icon: 'IconInfo.png' },
    ],
  },
  { id: 'settings', icon: 'IconSettings.png' },
];

// Screen the app opens on.
export const DEFAULT_SCREEN = 'foundry';

const flat = (items) => items.flatMap((i) => (i.children ? [i, ...i.children] : [i]));

export const ALL_NAV_ITEMS = flat([...NAV_GROUPS.flatMap((g) => g.items), ...NAV_FOOTER]);

export const NAV_ICON_FILES = [
  ...new Set([...ALL_NAV_ITEMS.filter((i) => i.icon).map((i) => i.icon), 'IconKronos.png', 'IconMastery.png']),
];
