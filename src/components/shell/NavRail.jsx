// Left navigation menu.
//
// Open (default): a labelled menu with a profile card, currency summary and
// grouped screens. Collapsed: a 64px icon rail that slides open over the page
// on hover / keyboard focus. In the in-game sidebar mode (`compact`) it is a
// plain icon rail with no hover behaviour.

import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { formatLastUpdate } from '../../lib/warframeUtils';
import { NAV_GROUPS, NAV_FOOTER } from './navConfig';
import { useTr, formatAmount, maskStyle } from './shellUtils';

const ACCENT = 'var(--color-accent, #5590ab)';

function NavIcon({ item, active, uiIcon }) {
  if (item.lucide) {
    const Icon = item.lucide;
    return <Icon size={20} style={{ color: active ? ACCENT : 'currentColor' }} />;
  }
  const url = uiIcon(item.icon);
  if (!url) return <div className="w-5 h-5" />;
  return (
    <div
      className="w-5 h-5 transition-opacity"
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

const SYNC_DOT = {
  success: 'bg-green-500',
  cached: 'bg-yellow-500',
  error: 'bg-red-500',
};

export default function NavRail({
  activeTab, onSelect, uiIcon, iconsPath, account, lastUpdate, monitorResult,
  side = 'left', compact = false, pinned = true, onTogglePin, updateAvailable = false,
}) {
  const tr = useTr();
  const open = pinned && !compact;
  const hoverOpen = !open && !compact;

  // Width and label visibility for the three states: compact, open, hover-to-open.
  const panelW = compact ? 'w-16' : open ? 'w-60' : 'w-16 group-hover/nav:w-60 group-focus-within/nav:w-60';
  const reveal = compact ? 'hidden' : open ? 'opacity-100' : 'opacity-0 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100';
  const hideWhenOpen = compact ? '' : open ? 'opacity-0' : 'opacity-100 group-hover/nav:opacity-0 group-focus-within/nav:opacity-0';
  const expandable = compact ? 'max-h-0' : open ? 'max-h-32' : 'max-h-0 group-hover/nav:max-h-32 group-focus-within/nav:max-h-32';

  const syncLine = !account ? tr('shell.no_account', 'No inventory synced') :
    lastUpdate ? tr('shell.synced_at', 'Synced {time}', { time: formatLastUpdate(lastUpdate) }) : tr('shell.synced', 'Synced');

  const renderItem = (item) => {
    const active = activeTab === item.id;
    const label = tr(`nav.${item.id}`, item.id);
    return (
      <button
        key={item.id}
        id={item.id === 'settings' ? 'nav-settings' : undefined}
        data-nav={item.id}
        onClick={() => onSelect(item.id)}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={`relative mx-2 h-10 flex items-center flex-shrink-0 rounded-lg transition-colors w-[calc(100%-1rem)]
          ${active ?
            'bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40 shadow-[0_0_18px_rgba(var(--color-accent-rgb),0.15)]' :
            'text-kronos-dim hover:bg-kronos-surface-hover hover:text-kronos-text'}`}>
        <span className="relative w-12 flex-shrink-0 flex items-center justify-center">
          <NavIcon item={item} active={active} uiIcon={uiIcon} />
          {item.id === 'settings' && updateAvailable &&
            <span className="absolute -top-0.5 right-2.5 w-2 h-2 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]" />}
        </span>
        <span className={`text-[14px] font-medium whitespace-nowrap transition-opacity duration-150 ${reveal}`}>{label}</span>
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
          <div className={`flex items-center gap-3 p-1 rounded-lg ${compact ? '' : 'bg-kronos-surface ring-1 ring-inset ring-kronos-border'}`}>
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
              <p className="flex items-center gap-1.5 text-xs text-kronos-dim whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full ${SYNC_DOT[monitorResult] || 'bg-gray-600'}`} />
                {syncLine}
              </p>
            </div>
          </div>

          {account &&
            <div className={`overflow-hidden transition-[max-height,opacity] duration-200 ${expandable} ${reveal}`}>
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

        {/* Footer: settings, about, collapse */}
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
    </nav>
  );
}
