// Left navigation rail.
//
// Collapsed it is a 64px icon rail; hovering (or keyboard focus) slides it open
// over the page to show labels, group headings and the account summary.
// "Pin" keeps it open and pushes the page over instead. In the in-game sidebar
// mode (`compact`) it stays a plain icon rail.

import { Pin, PinOff } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { NAV_GROUPS, NAV_FOOTER } from './navConfig';
import { useTr, formatAmount, maskStyle } from './shellUtils';

const ACCENT = 'var(--color-accent, #5590ab)';

function NavIcon({ item, active, uiIcon }) {
  if (item.lucide) {
    const Icon = item.lucide;
    return <Icon size={22} style={{ color: active ? ACCENT : 'currentColor' }} />;
  }
  const url = uiIcon(item.icon);
  if (!url) return <div className="w-6 h-6" />;
  return (
    <div
      className="w-6 h-6 transition-opacity"
      style={{ ...maskStyle(url, active ? ACCENT : 'currentColor'), opacity: active ? 1 : 0.7 }} />
  );
}

function Currency({ icon, value, label, iconsPath }) {
  return (
    <div className="flex items-center gap-1.5 min-w-0" title={label}>
      {iconsPath && <img src={convertFileSrc(`${iconsPath}/${icon}`)} alt="" className="w-4 h-4 object-contain flex-shrink-0" />}
      <span className="text-xs font-bold text-kronos-text truncate">{formatAmount(value)}</span>
    </div>
  );
}

export default function NavRail({
  activeTab, onSelect, uiIcon, iconsPath, account,
  side = 'left', compact = false, pinned = false, onTogglePin, updateAvailable = false,
}) {
  const tr = useTr();
  const open = pinned && !compact;

  // Width / label visibility for the three states: compact, pinned, hover-to-open.
  const panelW = compact ? 'w-16' : open ? 'w-56' : 'w-16 group-hover/nav:w-56 group-focus-within/nav:w-56';
  const reveal = compact ? 'hidden' : open ? 'opacity-100' : 'opacity-0 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100';
  const hideWhenOpen = compact ? '' : open ? 'opacity-0' : 'opacity-100 group-hover/nav:opacity-0 group-focus-within/nav:opacity-0';
  const expandable = compact ? 'max-h-0' : open ? 'max-h-24' : 'max-h-0 group-hover/nav:max-h-24 group-focus-within/nav:max-h-24';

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
        className={`relative w-full h-10 flex items-center flex-shrink-0 transition-colors
          ${active ? 'bg-kronos-accent/10 text-kronos-accent' : 'text-kronos-dim hover:bg-white/5 hover:text-kronos-text'}`}>
        {active && <span className={`absolute inset-y-1 ${side === 'right' ? 'right-0' : 'left-0'} w-[3px] rounded-full bg-kronos-accent`} />}
        <span className="relative w-16 flex-shrink-0 flex items-center justify-center">
          <NavIcon item={item} active={active} uiIcon={uiIcon} />
          {item.id === 'settings' && updateAvailable &&
            <span className="absolute top-0 right-4 w-2 h-2 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]" />}
        </span>
        <span className={`text-sm font-semibold whitespace-nowrap transition-opacity duration-150 ${reveal}`}>{label}</span>
      </button>
    );
  };

  return (
    <nav className={`group/nav relative z-40 flex-shrink-0 h-full ${open ? 'w-56' : 'w-16'}`}>
      <div className={`absolute inset-y-0 ${side === 'right' ? 'right-0 border-0 border-l' : 'left-0 border-0 border-r'} border-white/5 ${panelW}
        flex flex-col overflow-hidden glass-panel transition-[width] duration-200 ease-out
        ${!open && !compact ? 'group-hover/nav:shadow-[0_0_30px_rgba(0,0,0,0.6)]' : ''}`}>

        {/* Account summary */}
        <div className="flex-shrink-0 border-b border-white/5 py-3">
          <div className="flex items-center">
            <span className="w-16 flex-shrink-0 flex items-center justify-center">
              <span
                className="w-9 h-9 rounded-full border-2 border-kronos-accent/60 flex items-center justify-center text-sm font-black text-kronos-accent bg-kronos-accent/10"
                title={account ? tr('shell.mastery_rank', 'Mastery Rank') + ` ${account.mastery_rank}` : tr('shell.no_account', 'No inventory synced')}>
                {account ? account.mastery_rank : '?'}
              </span>
            </span>
            <span className={`flex flex-col min-w-0 transition-opacity duration-150 ${reveal}`}>
              <span className="text-[10px] uppercase tracking-widest text-kronos-dim whitespace-nowrap">{tr('shell.mastery_rank', 'Mastery Rank')}</span>
              <span className="text-sm font-bold whitespace-nowrap">{account ? account.mastery_rank : '-'}</span>
            </span>
          </div>
          {account &&
            <div className={`overflow-hidden transition-[max-height,opacity] duration-200 ${expandable} ${reveal}`}>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-4 pt-3">
                <Currency icon="Platinum.png" value={account.platinum} label={tr('shell.platinum', 'Platinum')} iconsPath={iconsPath} />
                <Currency icon="Credits.png" value={account.credits} label={tr('shell.credits', 'Credits')} iconsPath={iconsPath} />
                <Currency icon="Ducats.png" value={account.ducats} label={tr('shell.ducats', 'Ducats')} iconsPath={iconsPath} />
                <Currency icon="EndoIconRenderLarge.png" value={account.endo} label={tr('shell.endo', 'Endo')} iconsPath={iconsPath} />
              </div>
            </div>
          }
        </div>

        {/* Grouped screens */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden nav-scrollbar custom-scrollbar py-1">
          {NAV_GROUPS.map((group, gi) =>
            <div key={group.id} className="pb-1">
              <div className="relative h-6 flex items-center">
                {gi > 0 && <span className={`absolute left-4 right-4 h-px bg-white/10 transition-opacity ${hideWhenOpen}`} />}
                <span className={`px-4 text-[10px] font-black uppercase tracking-[0.18em] text-kronos-dim/80 whitespace-nowrap transition-opacity duration-150 ${reveal}`}>
                  {tr(group.labelKey, group.fallback)}
                </span>
              </div>
              {group.items.map(renderItem)}
            </div>
          )}
        </div>

        {/* Footer: settings, about, pin */}
        <div className="flex-shrink-0 border-t border-white/5 py-1">
          {NAV_FOOTER.map(renderItem)}
          {!compact &&
            <button
              onClick={onTogglePin}
              title={pinned ? tr('shell.unpin_menu', 'Collapse menu') : tr('shell.pin_menu', 'Keep menu open')}
              className="w-full h-9 flex items-center text-kronos-dim hover:text-kronos-text hover:bg-white/5 transition-colors">
              <span className="w-16 flex-shrink-0 flex items-center justify-center">
                {pinned ? <PinOff size={16} /> : <Pin size={16} />}
              </span>
              <span className={`text-xs whitespace-nowrap transition-opacity duration-150 ${reveal}`}>
                {pinned ? tr('shell.unpin_menu', 'Collapse menu') : tr('shell.pin_menu', 'Keep menu open')}
              </span>
            </button>
          }
        </div>
      </div>
    </nav>
  );
}
