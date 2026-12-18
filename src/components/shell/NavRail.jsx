// Left navigation menu.
//
// Open (default): a labelled menu with a profile card (MR, data age, prime
// collection bar, currencies) and grouped screens. Items with children open a
// flyout submenu on hover; clicking them goes to the first child. Collapsed:
// a 64px icon rail that slides open over the page on hover / keyboard focus.
// In the in-game sidebar mode (`compact`) it is a plain icon rail.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsLeft, ChevronsRight, ChevronRight, AlertTriangle } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { formatLastUpdate } from '../../lib/warframeUtils';
import { NAV_GROUPS, NAV_FOOTER } from './navConfig';
import { useTr, formatAmount, maskStyle } from './shellUtils';

const ACCENT = 'var(--color-accent, #5590ab)';
// Inventory older than this counts as old data (sync normally runs every 3 min).
const STALE_MS = 15 * 60 * 1000;
const NON_COLLECTION = new Set(['prime_parts', 'resources', 'arcanes', 'Arcanes', 'consumables', 'rivens', 'mods', 'relics']);

function NavIcon({ item, active, uiIcon, size = 20 }) {
  if (item.lucide) {
    const Icon = item.lucide;
    return <Icon size={size} style={{ color: active ? ACCENT : 'currentColor' }} />;
  }
  const url = uiIcon(item.icon);
  const px = size === 20 ? 'w-5 h-5' : 'w-4 h-4';
  if (!url) return <div className={px} />;
  return (
    <div
      className={`${px} transition-opacity`}
      style={{ ...maskStyle(url, active ? ACCENT : 'currentColor'), opacity: active ? 1 : 0.75 }} />
  );
}

function Currency({ icon, value, label, iconsPath }) {
  return (
    <div className="flex items-center gap-2 min-w-0 px-2 py-1 rounded-md bg-black/20" title={label}>
      {iconsPath && <img src={convertFileSrc(`${iconsPath}/${icon}`)} alt="" className="w-4 h-4 object-contain flex-shrink-0" />}
      <span className="text-xs font-semibold text-kronos-text tabular-nums truncate">{formatAmount(value)}</span>
    </div>
  );
}

// Re-render every `ms` so "updated 3m ago" stays current.
function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

// Hover flyout for items with children, rendered in a portal so the menu's
// overflow and backdrop blur don't clip it.
function Flyout({ anchor, side, item, activeTab, onSelect, uiIcon, labelOf, onEnter, onLeave }) {
  if (!anchor) return null;
  const top = Math.min(anchor.top - 6, window.innerHeight - (item.children.length * 38 + 56));
  const style = side === 'right' ?
    { top, right: window.innerWidth - anchor.left + 6 } :
    { top, left: anchor.right + 6 };
  return createPortal(
    <div
      className="fixed z-[200] min-w-[200px] p-1.5 rounded-xl bg-kronos-surface ring-1 ring-kronos-border shadow-[0_12px_40px_rgba(0,0,0,0.6)]"
      style={style}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}>
      <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-kronos-dim/70">{labelOf(item)}</p>
      {item.children.map((child) => {
        const active = activeTab === child.id;
        return (
          <button
            key={child.id}
            data-nav={child.id}
            onClick={() => onSelect(child.id)}
            className={`w-full h-9 px-2.5 flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors
              ${active ? 'bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40' : 'text-kronos-dim hover:bg-kronos-surface-hover hover:text-kronos-text'}`}>
            <NavIcon item={child} active={active} uiIcon={uiIcon} size={16} />
            <span className="whitespace-nowrap">{labelOf(child)}</span>
          </button>
        );
      })}
    </div>,
    document.body
  );
}

export default function NavRail({
  activeTab, onSelect, uiIcon, iconsPath, account, inventoryData, lastUpdate, monitorResult, isTestInventory = false, needsSync = false,
  side = 'left', compact = false, pinned = true, onTogglePin, updateAvailable = false,
}) {
  const tr = useTr();
  useTick(30_000);
  const open = pinned && !compact;
  const hoverOpen = !open && !compact;

  // Width and label visibility for the three states: compact, open, hover-to-open.
  const panelW = compact ? 'w-16' : open ? 'w-60' : 'w-16 group-hover/nav:w-60 group-focus-within/nav:w-60';
  const reveal = compact ? 'hidden' : open ? 'opacity-100' : 'opacity-0 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100';
  const hideWhenOpen = compact ? '' : open ? 'opacity-0' : 'opacity-100 group-hover/nav:opacity-0 group-focus-within/nav:opacity-0';
  const expandable = compact ? 'max-h-0' : open ? 'max-h-40' : 'max-h-0 group-hover/nav:max-h-40 group-focus-within/nav:max-h-40';

  const labelOf = (item) => tr(item.labelKey || `nav.${item.id}`, item.fallback || item.id);

  // --- Data age --------------------------------------------------------------
  const lastMs = lastUpdate ? parseInt(lastUpdate, 10) : 0;
  const stale = !!account && !isTestInventory && (!lastMs || Date.now() - lastMs > STALE_MS || monitorResult === 'error' || monitorResult === 'cached');
  const statusLine = !account ? tr('shell.no_account', 'No inventory synced') :
    isTestInventory ? tr('shell.test_inventory', 'Test inventory') :
    stale && needsSync ? tr('shell.old_data_sync', 'Old data · click Sync now') :
    stale ? tr('shell.old_data', 'Using old data') : tr('shell.up_to_date', 'Up to date');
  const updatedLine = isTestInventory ? null : lastMs ? tr('shell.updated_at', 'Updated {time}', { time: formatLastUpdate(lastUpdate) }) : null;

  // --- Prime collection ------------------------------------------------------
  const prime = useMemo(() => {
    const items = (inventoryData?.all ?? []).filter((i) => i.is_prime && !NON_COLLECTION.has(i.category));
    if (!items.length) return null;
    const have = items.filter((i) => i.owned || i.mastered).length;
    return { have, total: items.length, pct: Math.round(have / items.length * 100) };
  }, [inventoryData]);

  // --- Flyout state ----------------------------------------------------------
  const [flyout, setFlyout] = useState(null); // { item, rect }
  const closeTimer = useRef(null);
  const keepFlyout = () => clearTimeout(closeTimer.current);
  const dropFlyout = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setFlyout(null), 160);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const select = (id) => {
    setFlyout(null);
    onSelect(id);
  };

  const renderItem = (item) => {
    const childActive = item.children?.find((c) => c.id === activeTab);
    const active = activeTab === item.id || !!childActive;
    const label = labelOf(item);
    const hasKids = !!item.children;
    return (
      <button
        key={item.id}
        id={item.id === 'settings' ? 'nav-settings' : undefined}
        data-nav={item.id}
        onClick={() => select(hasKids ? (childActive?.id ?? item.children[0].id) : item.id)}
        onMouseEnter={hasKids ? (e) => { keepFlyout(); setFlyout({ item, rect: e.currentTarget.getBoundingClientRect() }); } : () => flyout && dropFlyout()}
        onMouseLeave={hasKids ? dropFlyout : undefined}
        title={compact ? label : undefined}
        aria-current={active ? 'page' : undefined}
        aria-haspopup={hasKids ? 'menu' : undefined}
        className={`relative mx-2 h-10 flex items-center flex-shrink-0 rounded-lg transition-colors w-[calc(100%-1rem)]
          ${active ?
            'bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40 shadow-[0_0_18px_rgba(var(--color-accent-rgb),0.15)]' :
            'text-kronos-dim hover:bg-kronos-surface-hover hover:text-kronos-text'}`}>
        <span className="relative w-12 flex-shrink-0 flex items-center justify-center">
          <NavIcon item={item} active={active} uiIcon={uiIcon} />
          {item.id === 'settings' && updateAvailable &&
            <span className="absolute -top-0.5 right-2.5 w-2 h-2 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]" />}
        </span>
        <span className={`flex-1 min-w-0 text-left transition-opacity duration-150 ${reveal}`}>
          <span className="block text-[14px] font-medium whitespace-nowrap leading-tight">{label}</span>
          {childActive && labelOf(childActive) !== label ?
            <span className="block text-[11px] text-kronos-dim whitespace-nowrap leading-tight">{labelOf(childActive)}</span> : null}
        </span>
        {hasKids && <ChevronRight size={14} className={`mr-2.5 flex-shrink-0 text-kronos-dim transition-opacity duration-150 ${reveal}`} />}
      </button>
    );
  };

  return (
    <nav className={`group/nav relative z-40 flex-shrink-0 h-full ${open ? 'w-60' : 'w-16'}`}>
      <div className={`absolute inset-y-0 ${side === 'right' ? 'right-0' : 'left-0'} ${panelW}
        flex flex-col overflow-hidden glass-panel transition-[width] duration-200 ease-out
        ${compact ? `border-0 ${side === 'right' ? 'border-l' : 'border-r'} border-white/5` : 'rounded-xl border-kronos-border'}
        ${hoverOpen ? 'group-hover/nav:shadow-[0_8px_40px_rgba(0,0,0,0.7)]' : ''}`}>

        {/* Profile card */}
        <div className="flex-shrink-0 p-2">
          <div className={`p-1 rounded-lg ${compact ? '' : `ring-1 ring-inset ${stale ? 'bg-amber-500/[0.07] ring-amber-500/30' : 'bg-kronos-surface ring-kronos-border'}`}`}>
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 flex-shrink-0">
                <div className="w-10 h-10 rounded-lg bg-kronos-accent/15 ring-1 ring-kronos-accent/40 flex items-center justify-center">
                  {uiIcon('IconMastery.png') ?
                    <div className="w-6 h-6" style={maskStyle(uiIcon('IconMastery.png'), ACCENT)} /> :
                    null}
                </div>
                <span className="absolute -bottom-1 -right-1 min-w-[20px] h-[18px] px-1 rounded-md bg-kronos-bg ring-1 ring-kronos-accent/60 text-[10px] font-bold text-kronos-text flex items-center justify-center tabular-nums">
                  {account ? account.mastery_rank : '?'}
                </span>
              </div>
              <div className={`min-w-0 transition-opacity duration-150 ${reveal}`}>
                <p className="text-sm font-semibold text-kronos-text whitespace-nowrap truncate">
                  {tr('shell.mastery_rank', 'Mastery Rank')} {account ? account.mastery_rank : ''}
                </p>
                <p className={`flex items-center gap-1.5 text-xs whitespace-nowrap ${stale ? 'text-amber-300' : 'text-kronos-dim'}`}>
                  {stale ?
                    <AlertTriangle size={12} className="flex-shrink-0" /> :
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${account ? 'bg-green-500' : 'bg-gray-600'}`} />}
                  {statusLine}
                </p>
                {updatedLine && <p className="text-[11px] text-kronos-dim/80 whitespace-nowrap">{updatedLine}</p>}
              </div>
            </div>
          </div>

          {account &&
            <div className={`overflow-hidden transition-[max-height,opacity] duration-200 ${expandable} ${reveal}`}>
              {prime &&
                <div className="pt-2.5 px-1" title={`${prime.have} / ${prime.total}`}>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-kronos-dim">{tr('shell.prime_collection', 'Prime collection')}</span>
                    <span className="font-semibold text-kronos-text tabular-nums">{prime.pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
                    <div className="h-full rounded-full bg-kronos-accent" style={{ width: `${prime.pct}%` }} />
                  </div>
                </div>
              }
              <div className="grid grid-cols-2 gap-1.5 pt-2">
                <Currency icon="Platinum.png" value={account.platinum} label={tr('shell.platinum', 'Platinum')} iconsPath={iconsPath} />
                <Currency icon="Credits.png" value={account.credits} label={tr('shell.credits', 'Credits')} iconsPath={iconsPath} />
                <Currency icon="Ducats.png" value={account.ducats} label={tr('shell.ducats', 'Ducats')} iconsPath={iconsPath} />
                <Currency icon="EndoIconRenderLarge.png" value={account.endo} label={tr('shell.endo', 'Endo')} iconsPath={iconsPath} />
              </div>
            </div>
          }
        </div>

        {/* Grouped screens */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden nav-scrollbar custom-scrollbar pb-2">
          {NAV_GROUPS.map((group) =>
            <div key={group.id} className="flex flex-col gap-0.5">
              <div className="relative h-8 flex items-end pb-1.5">
                <span className={`absolute left-4 right-4 bottom-3 h-px bg-white/10 transition-opacity ${hideWhenOpen}`} />
                <span className={`px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-kronos-dim/70 whitespace-nowrap transition-opacity duration-150 ${reveal}`}>
                  {tr(group.labelKey, group.fallback)}
                </span>
              </div>
              {group.items.map(renderItem)}
            </div>
          )}
        </div>

        {/* Footer: more, settings, collapse */}
        <div className="flex-shrink-0 border-t border-kronos-border py-2 flex flex-col gap-0.5">
          {NAV_FOOTER.map(renderItem)}
          {!compact &&
            <button
              onClick={onTogglePin}
              title={pinned ? tr('shell.unpin_menu', 'Collapse menu') : tr('shell.pin_menu', 'Keep menu open')}
              className="mx-2 w-[calc(100%-1rem)] h-9 flex items-center rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover transition-colors">
              <span className="w-12 flex-shrink-0 flex items-center justify-center">
                {pinned ? <ChevronsLeft size={18} /> : <ChevronsRight size={18} />}
              </span>
              <span className={`text-[13px] whitespace-nowrap transition-opacity duration-150 ${reveal}`}>
                {pinned ? tr('shell.unpin_menu', 'Collapse menu') : tr('shell.pin_menu', 'Keep menu open')}
              </span>
            </button>
          }
        </div>
      </div>

      <Flyout
        anchor={flyout?.rect}
        side={side}
        item={flyout?.item}
        activeTab={activeTab}
        onSelect={select}
        uiIcon={uiIcon}
        labelOf={labelOf}
        onEnter={keepFlyout}
        onLeave={dropFlyout} />
    </nav>
  );
}
