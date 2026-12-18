// Slim top bar: menu toggle and app name on the left; live status (inventory sync, log scanner),
// update notice and the world-panel toggle on the right. It sits on the shell
// background, above the floating panels.

import { PanelRightClose, PanelRightOpen, PanelLeftClose, PanelLeftOpen, Download, Monitor, RefreshCw } from 'lucide-react';
import { useUi } from '../../contexts/UiContext';
import { useTr } from './shellUtils';

const SYNC_DOT = {
  success: 'bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.7)]',
  cached: 'bg-yellow-500 shadow-[0_0_6px_rgba(234,179,8,0.7)]',
  error: 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.7)]',
};

const SCANNER_DOT = {
  active: 'bg-blue-400 shadow-[0_0_6px_rgba(96,165,250,0.7)]',
  waiting: 'bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.7)] animate-pulse',
  stale_offset: 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.7)]',
};

function Status({ dotClass, label, title }) {
  return (
    <div title={title} className="flex items-center gap-2 h-8 px-3 rounded-lg bg-kronos-surface ring-1 ring-inset ring-kronos-border">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotClass || 'bg-gray-600'}`} />
      <span className="text-[13px] text-kronos-text/85 whitespace-nowrap">{label}</span>
    </div>
  );
}

export default function TopBar({
  uiIcon, monitorResult, scannerStatus, updateAvailable,
  onOpenSettings, worldPanelOpen, onToggleWorldPanel, navOpen, onToggleNav, onFitScreen,
  onSyncNow, needsSync = false, syncing = false,
}) {
  const { t } = useUi();
  const tr = useTr();

  const syncText = monitorResult === 'success' ? t('sync.success') :
    monitorResult === 'cached' ? t('sync.cached') :
    monitorResult === 'error' ? t('sync.error') : t('sync.offline');

  const scannerText = scannerStatus === 'active' ? t('scanner.active') :
    scannerStatus === 'waiting' ? t('scanner.waiting') :
    scannerStatus === 'stale_offset' ? t('scanner.stale') : t('scanner.idle');

  return (
    <header className="h-12 flex-shrink-0 flex items-center justify-between gap-4 px-4 z-50">
      {/* Menu toggle + brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleNav}
          title={navOpen ? tr('shell.hide_menu', 'Hide menu') : tr('shell.show_menu', 'Show menu')}
          aria-label={navOpen ? tr('shell.hide_menu', 'Hide menu') : tr('shell.show_menu', 'Show menu')}
          className={`-ml-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg transition-colors
            ${navOpen ? 'text-kronos-text bg-kronos-surface-hover' : 'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
          {navOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
        {onFitScreen &&
          <button
            onClick={onFitScreen}
            title={tr('shell.fit_screen', 'Fit to this screen')}
            aria-label={tr('shell.fit_screen', 'Fit to this screen')}
            className="-ml-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover transition-colors">
            <Monitor size={17} />
          </button>
        }
        <div className="w-7 h-7 flex-shrink-0 flex items-center justify-center">
          {uiIcon('IconKronos.png') && <img src={uiIcon('IconKronos.png')} alt="" className="w-full h-full object-contain" />}
        </div>
        <span className="text-[17px] font-semibold tracking-tight text-kronos-text whitespace-nowrap">Cephalon Kronos</span>
        {onSyncNow &&
          <button
            onClick={onSyncNow}
            title={tr('shell.sync_now_tip', 'Connect to Warframe and download your inventory')}
            className={`ml-2 flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] whitespace-nowrap transition-colors ring-1 ring-inset
              ${needsSync
                ? 'bg-kronos-accent/20 text-kronos-text ring-kronos-accent/50 hover:bg-kronos-accent/30'
                : 'bg-kronos-surface text-kronos-text/85 ring-kronos-border hover:bg-kronos-surface-hover'}`}>
            <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
            {syncing ? tr('shell.syncing', 'Searching…') : tr('shell.sync_now', 'Sync now')}
            {needsSync && !syncing && <span className="w-1.5 h-1.5 rounded-full bg-kronos-accent animate-pulse" />}
          </button>
        }
      </div>

      {/* Status + controls */}
      <div className="flex items-center gap-2 min-w-0">
        <Status dotClass={SYNC_DOT[monitorResult]} label={tr('shell.inventory', 'Inventory')} title={syncText} />
        <Status dotClass={SCANNER_DOT[scannerStatus]} label={tr('shell.log_scanner', 'Log scanner')} title={scannerText} />

        {updateAvailable &&
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40 hover:bg-kronos-accent/30 transition-colors text-[13px] whitespace-nowrap">
            <Download size={14} />
            {tr('shell.update_available', 'Update available')}
          </button>
        }

        <button
          onClick={onToggleWorldPanel}
          title={worldPanelOpen ? tr('shell.hide_world_panel', 'Hide timers') : tr('shell.show_world_panel', 'Show timers')}
          className={`h-8 w-8 flex items-center justify-center rounded-lg transition-colors
            ${worldPanelOpen ? 'text-kronos-text bg-kronos-surface-hover' : 'text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover'}`}>
          {worldPanelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
        </button>
      </div>
    </header>
  );
}
