// Navigation layout for the main window shell.
//
// Screens are grouped into labelled sections in the left rail. Each item keeps
// the screen id used by App.jsx, so existing screens plug in unchanged.
// `icon` is a file in data/assets/ui (rendered as a tinted mask); `lucide` is
// a lucide-react component used when no game icon exists.

import { BarChart3 } from 'lucide-react';

export const NAV_GROUPS = [
  {
    id: 'overview',
    labelKey: 'nav.group.overview',
    fallback: 'Overview',
    items: [
      { id: 'dashboard', icon: 'IconDashboard.png' },
      { id: 'history', lucide: BarChart3 },
    ],
  },
  {
    id: 'collection',
    labelKey: 'nav.group.collection',
    fallback: 'Collection',
    items: [
      { id: 'mastery', icon: 'IconMastery.png' },
      { id: 'collectibles', icon: 'GrimoireMarker.png' },
      { id: 'checklist', icon: 'IconChecklist.png' },
    ],
  },
  {
    id: 'inventory',
    labelKey: 'nav.group.inventory',
    fallback: 'Inventory',
    items: [
      { id: 'inventory', icon: 'IconInventory.png' },
      { id: 'relics', icon: 'IconRelic.png' },
      { id: 'mods', icon: 'Mods.png' },
    ],
  },
  {
    id: 'trading',
    labelKey: 'nav.group.trading',
    fallback: 'Trading',
    items: [
      { id: 'rivens', icon: 'IconRiven.png' },
    ],
  },
  {
    id: 'tools',
    labelKey: 'nav.group.tools',
    fallback: 'Tools',
    items: [
      { id: 'notes', icon: 'IconNotes.png' },
      { id: 'maps', icon: 'IconMap.png' },
      { id: 'adversaries', icon: 'Adversaries.png' },
      { id: 'wiki', icon: 'Wiki.png' },
    ],
  },
];

// Pinned to the bottom of the rail.
export const NAV_FOOTER = [
  { id: 'settings', icon: 'IconSettings.png' },
  { id: 'about', icon: 'IconInfo.png' },
];

export const ALL_NAV_ITEMS = [...NAV_GROUPS.flatMap((g) => g.items), ...NAV_FOOTER];

export const NAV_ICON_FILES = [
  ...ALL_NAV_ITEMS.filter((i) => i.icon).map((i) => i.icon),
  'IconKronos.png',
];
