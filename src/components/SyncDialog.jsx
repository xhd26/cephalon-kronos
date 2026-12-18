// "Sync now" dialog. Kronos needs the game's login pass (auth) to download
// the inventory. The game only has it in memory for a few seconds around each
// server request, so the user starts a search here, then does something in
// game that talks to the servers. The first sync on a PC searches all of the
// game's memory once; every later one reads only the memory the game is
// actively using, which is quick and does not slow the game down.

import { useEffect, useState } from 'react';
import { RefreshCw, X, CheckCircle2, AlertTriangle, Loader2, Gamepad2 } from 'lucide-react';
import { useMonitoring } from '../contexts/MonitoringContext';
import { getSetting } from '../lib/settings';
import { useTr } from './shell/shellUtils';

function formatSecs(s, tr) {
  if (!Number.isFinite(s) || s < 1) return tr('sync.dlg.under_second', 'under a second');
  if (s < 90) return tr('sync.dlg.about_secs', 'about {n} seconds', { n: Math.max(1, Math.round(s)) });
  return tr('sync.dlg.about_mins', 'about {n} minutes', { n: Math.max(2, Math.round(s / 60)) });
}

function formatMB(bytes) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function formatClock(ms) {
  const s = Math.floor((ms || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function SyncDialog() {
  const tr = useTr();
  const {
    syncDialogOpen, setSyncDialogOpen, authSearch, estimateAuthSearch, startAuthSearch, cancelAuthSearch,
  } = useMonitoring();
  const [estimate, setEstimate] = useState(null);
  const [loadingEstimate, setLoadingEstimate] = useState(false);

  const firstEver = !getSetting('inventory_first_sync_done', false);
  const mode = firstEver ? 'full' : 'active';
  const status = authSearch?.status || 'idle';

  // Fresh estimate whenever the dialog opens on the confirm step.
  useEffect(() => {
    if (!syncDialogOpen || status === 'searching' || status === 'found') return;
    let cancelled = false;
    setLoadingEstimate(true);
    estimateAuthSearch()
      .then(e => { if (!cancelled) setEstimate(e); })
      .catch(() => { if (!cancelled) setEstimate(null); })
      .finally(() => { if (!cancelled) setLoadingEstimate(false); });
    return () => { cancelled = true; };
  }, [syncDialogOpen, estimateAuthSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close by itself shortly after a successful connect.
  useEffect(() => {
    if (!syncDialogOpen || status !== 'found') return;
    const id = setTimeout(() => setSyncDialogOpen(false), 2200);
    return () => clearTimeout(id);
  }, [syncDialogOpen, status, setSyncDialogOpen]);

  if (!syncDialogOpen) return null;

  const close = () => {
    if (status === 'searching') cancelAuthSearch();
    setSyncDialogOpen(false);
  };

  const hint = (
    <div className="flex gap-3 rounded-xl bg-kronos-accent/10 ring-1 ring-inset ring-kronos-accent/25 p-3">
      <Gamepad2 size={18} className="text-kronos-accent flex-shrink-0 mt-0.5" />
      <p className="text-[13px] text-kronos-text/90 leading-relaxed">
        {tr('sync.dlg.hint', 'While it searches, open your Arsenal, Foundry or Market in Warframe. The game only holds its login pass for a few seconds when it talks to its servers, and that is the moment Kronos catches it.')}
      </p>
    </div>
  );

  let body;
  if (status === 'searching') {
    const fullPass = authSearch.mode === 'full' && (authSearch.pass || 0) === 0;
    body = (
      <>
        <div className="flex items-center gap-3">
          <Loader2 size={22} className="animate-spin text-kronos-accent" />
          <div>
            <div className="text-[15px] font-semibold text-kronos-text">
              {fullPass ? tr('sync.dlg.searching_full', 'Searching all of the game\'s memory…') : tr('sync.dlg.searching', 'Searching active memory…')}
            </div>
            <div className="text-[13px] text-kronos-dim tabular-nums">
              {tr('sync.dlg.progress', 'Pass {pass} · {time} elapsed', { pass: (authSearch.pass || 0) + 1, time: formatClock(authSearch.elapsedMs) })}
            </div>
          </div>
        </div>
        {hint}
        <div className="flex justify-end">
          <button onClick={() => { cancelAuthSearch(); setSyncDialogOpen(false); }}
            className="h-9 px-4 rounded-lg text-[13px] text-kronos-text bg-kronos-surface hover:bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border transition-colors">
            {tr('sync.dlg.stop', 'Stop')}
          </button>
        </div>
      </>
    );
  } else if (status === 'found') {
    body = (
      <div className="flex items-center gap-3 py-2">
        <CheckCircle2 size={24} className="text-green-400" />
        <div>
          <div className="text-[15px] font-semibold text-kronos-text">{tr('sync.dlg.found', 'Connected to Warframe')}</div>
          <div className="text-[13px] text-kronos-dim">{tr('sync.dlg.found_sub', 'Downloading your inventory. Kronos keeps syncing every few minutes until you close the game.')}</div>
        </div>
      </div>
    );
  } else {
    const failed = status === 'failed';
    const notRunning = estimate && !estimate.gameRunning;
    const secs = estimate ? (mode === 'full' ? estimate.fullSecs : estimate.activeSecs) : null;
    const bytes = estimate ? (mode === 'full' ? estimate.fullBytes : estimate.activeBytes) : 0;
    body = (
      <>
        {failed &&
          <div className="flex gap-3 rounded-xl bg-amber-500/10 ring-1 ring-inset ring-amber-500/30 p-3">
            <AlertTriangle size={18} className="text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="text-[13px] text-kronos-text/90 leading-relaxed">
              {authSearch.reason === 'game_closed'
                ? tr('sync.dlg.failed_closed', 'Warframe closed during the search.')
                : tr('sync.dlg.failed_timeout', 'Kronos didn\'t catch the login pass. Make sure you open your Arsenal, Foundry or Market in Warframe while it searches, then try again.')}
            </p>
          </div>
        }
        {loadingEstimate && !estimate ?
          <div className="flex items-center gap-2 text-[13px] text-kronos-dim">
            <Loader2 size={16} className="animate-spin" /> {tr('sync.dlg.measuring', 'Measuring how long this takes on your PC…')}
          </div>
          : notRunning ?
            <p className="text-[14px] text-kronos-text/90">{tr('sync.dlg.not_running', 'Warframe isn\'t running. Start the game and log in, then click Sync now again.')}</p>
            :
            <div className="space-y-2">
              <p className="text-[14px] text-kronos-text/90 leading-relaxed">
                {firstEver
                  ? tr('sync.dlg.first', 'This is the first sync on this PC, so Kronos searches all of the game\'s memory once. The game may stutter while it runs.')
                  : tr('sync.dlg.normal', 'Kronos searches only the memory the game is actively using, so the game keeps running smoothly.')}
              </p>
              {estimate &&
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border px-3 py-2">
                    <div className="text-[11px] uppercase tracking-wide text-kronos-dim">{tr('sync.dlg.per_pass', 'Each search pass')}</div>
                    <div className="text-[15px] font-semibold text-kronos-text">{formatSecs(secs, tr)}</div>
                  </div>
                  <div className="rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border px-3 py-2">
                    <div className="text-[11px] uppercase tracking-wide text-kronos-dim">{tr('sync.dlg.memory', 'Memory to search')}</div>
                    <div className="text-[15px] font-semibold text-kronos-text">{formatMB(bytes)}</div>
                  </div>
                </div>
              }
              <p className="text-[12px] text-kronos-dim">
                {tr('sync.dlg.keeps', 'It keeps searching for up to {n} minutes, until the game talks to its servers.', { n: mode === 'full' ? 5 : 2 })}
              </p>
            </div>
        }
        {!notRunning && hint}
        <div className="flex justify-end gap-2">
          <button onClick={close}
            className="h-9 px-4 rounded-lg text-[13px] text-kronos-text bg-kronos-surface hover:bg-kronos-surface-hover ring-1 ring-inset ring-kronos-border transition-colors">
            {tr('sync.dlg.cancel', 'Cancel')}
          </button>
          <button onClick={() => startAuthSearch(mode)} disabled={notRunning || (loadingEstimate && !estimate)}
            className="h-9 px-4 rounded-lg text-[13px] font-semibold text-white bg-kronos-accent hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition">
            {failed ? tr('sync.dlg.retry', 'Try again') : tr('sync.dlg.start', 'Start search')}
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm" onClick={close}>
      <div className="w-full max-w-md rounded-2xl bg-kronos-panel ring-1 ring-kronos-border shadow-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-kronos-accent/15 flex items-center justify-center">
              <RefreshCw size={16} className="text-kronos-accent" />
            </div>
            <h2 className="text-[16px] font-semibold text-kronos-text">{tr('sync.dlg.title', 'Sync with Warframe')}</h2>
          </div>
          <button onClick={close} aria-label={tr('sync.dlg.cancel', 'Cancel')}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover transition-colors">
            <X size={16} />
          </button>
        </div>
        {body}
      </div>
    </div>
  );
}
