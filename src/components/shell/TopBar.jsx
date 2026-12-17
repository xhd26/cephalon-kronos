// Top bar of the main window: app name on the left, live status on the right
// (inventory sync, log scanner, update notice) and the world-panel toggle.

import { PanelRightClose, PanelRightOpen, Download } from 'lucide-react';
import { useUi } from '../../contexts/UiContext';
import { formatLastUpdate } from '../../lib/warframeUtils';
import { useTr } from './shellUtils';

const SYNC_DOT = {
  success: 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]',
  cached: 'bg-yellow-500 shadow-[0_0_8px_rgba(234,179,8,0.6)]',
  error: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
};

const SCANNER_DOT = {
  active: 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.6)]',
  waiting: 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.6)] animate-pulse',
  stale_offset: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
};

function StatusPill({ dotClass, label, detail, title }) {
  return (
    <div title={title} className="flex items-center gap-2 h-7 px-2.5 rounded-md bg-white/[0.03] border border-white/5">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotClass || 'bg-gray-600'}`} />
      <span className="text-[11px] font-bold uppercase tracking-wider text-kronos-text/90 whitespace-nowrap">{label}</span>
      {detail && <span className="text-[11px] text-kronos-dim font-mono whitespace-nowrap">{detail}</span>}
    </div>
  );
}

export default function TopBar({
  uiIcon, lastUpdate, monitorResult, scannerStatus, updateAvailable,
  onOpenSettings, worldPanelOpen, onToggleWorldPanel,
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
    <header className="h-12 flex-shrink-0 flex items-center justify-between gap-4 px-3 glass-panel border-0 border-b border-white/5 z-50">
      {/* Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 flex-shrink-0 rounded-md overflow-hidden flex items-center justify-center">
          {uiIcon('IconKronos.png') && <img src={uiIcon('IconKronos.png')} alt="" className="w-full h-full object-contain" />}
        </div>
        <span className="text-sm font-black uppercase tracking-[0.2em] text-kronos-text whitespace-nowrap">Cephalon Kronos</span>
      </div>

      {/* Status + controls */}
      <div className="flex items-center gap-2 min-w-0">
        <StatusPill
          dotClass={SYNC_DOT[monitorResult]}
          label={tr('shell.inventory', 'Inventory')}
          detail={lastUpdate ? formatLastUpdate(lastUpdate) : null}
          title={syncText} />
        <StatusPill
          dotClass={SCANNER_DOT[scannerStatus]}
          label={tr('shell.log_scanner', 'Log scanner')}
          title={scannerText} />

        {updateAvailable &&
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-kronos-accent/15 text-kronos-accent border border-kronos-accent/30 hover:bg-kronos-accent/25 transition-colors text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
            <Download size={13} />
            {tr('shell.update_available', 'Update available')}
          </button>
        }

        <button
          onClick={onToggleWorldPanel}
          title={worldPanelOpen ? tr('shell.hide_world_panel', 'Hide timers') : tr('shell.show_world_panel', 'Show timers')}
          className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors
            ${worldPanelOpen ? 'text-kronos-accent bg-kronos-accent/10' : 'text-kronos-dim hover:text-kronos-text hover:bg-white/5'}`}>
          {worldPanelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
        </button>
      </div>
    </header>
  );
}
