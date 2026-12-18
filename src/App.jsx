import { useState, lazy, Suspense, useEffect, useRef, useCallback } from 'react';
import { useMonitoring } from './contexts/MonitoringContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { MonitoringProvider } from './contexts/MonitoringContext';
import { UpdateProvider, useUpdate } from './contexts/UpdateContext';
import { UiProvider, useUi } from './contexts/UiContext';
import { AlertTriangle, FolderOpen } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { loadSettings, getSetting, setSetting } from './lib/settings';
import LanguagePicker from './components/LanguagePicker';
import NavRail from './components/shell/NavRail';
import TopBar from './components/shell/TopBar';
import WorldPanel from './components/shell/WorldPanel';
import { NAV_ICON_FILES, DEFAULT_SCREEN, NAV_FOOTER } from './components/shell/navConfig';

// Older Kronos pages under "More" get a lighter background and brighter text
// (see .legacy-page in index.css) so their small, dim text stays readable.
const LEGACY_PAGES = new Set((NAV_FOOTER.find((i) => i.id === 'more_menu')?.children ?? []).map((c) => c.id));
import ComingSoon from './screens/ComingSoon';
import Arbitrations, { useArbiAlerts } from './screens/Arbitrations';
import NewItemsNotice from './components/NewItemsNotice';
import SyncDialog from './components/SyncDialog';
import { watchMonitorChanges, fitToCurrentScreen } from './lib/windowFit';

const ICON_NAMES = NAV_ICON_FILES;

function useUIIcons(iconNames) {
  const [iconCache, setIconCache] = useState({});
  useEffect(() => {
    if (!iconNames || iconNames.length === 0) return;
    let cancelled = false;
    Promise.all(iconNames.map(async (name) => {
      try {
        const bytes = await invoke('read_file_bytes', { relative: `data/assets/ui/${name}` });
        const blob = new Blob([new Uint8Array(bytes)]);
        return [name, await new Promise((r) => {
          const f = new FileReader();
          f.onload = () => r(f.result);
          f.onerror = () => r(null);
          f.readAsDataURL(blob);
        })];
      } catch {return [name, null];}
    })).then((entries) => {
      if (cancelled) return;
      const map = {};
      for (const [name, url] of entries) if (url) map[name] = url;
      setIconCache(map);
    });
    return () => {cancelled = true;};
  }, [iconNames]);
  const uiIcon = useCallback((name) => iconCache[name] || '', [iconCache]);
  return { iconCache, uiIcon };
}

// Screens (lazy-loaded, main window only)
const Dashboard = lazy(() => import('./screens/Dashboard'));
const Inventory = lazy(() => import('./screens/Inventory'));
const Foundry = lazy(() => import('./screens/Foundry'));
const History = lazy(() => import('./screens/History'));
const Mastery = lazy(() => import('./screens/Mastery'));
const Notes = lazy(() => import('./screens/Notes'));
const Maps = lazy(() => import('./screens/Maps'));
const Checklist = lazy(() => import('./screens/Checklist'));
const SettingsScreen = lazy(() => import('./screens/Settings'));
const About = lazy(() => import('./screens/About'));
const Rivens = lazy(() => import('./screens/Rivens'));
const Relics = lazy(() => import('./screens/Relics'));
const Mods = lazy(() => import('./screens/Mods'));
const Collectibles = lazy(() => import('./screens/Collectibles'));
const Wiki = lazy(() => import('./screens/Wiki'));
const Adversaries = lazy(() => import('./screens/Adversaries'));
// Overlay (separate window, no monitoring context needed)
const OverlayRouter = lazy(() => import('./components/overlays/OverlayRouter'));

// ─── Overlay window ───────────────────────────────────────────────────────────
// Rendered when the window hash is #overlay.
// IMPORTANT: does NOT include MonitoringProvider - the overlay window must not
// fire Tauri startup commands (check_exports, load_all_exports, etc.).
// It only needs ThemeProvider for CSS variable access.

function OverlayApp() {
  // Transparency is set synchronously in index.html before React renders,
  // so no useEffect is needed here - eliminating the Linux first-frame black flash.
  return (
    <ThemeProvider>
      <UpdateProvider>
        <UiProvider>
          <main
            className="h-screen w-screen overflow-hidden"
            style={{ background: 'transparent' }}>
            
            <Suspense fallback={null}>
              <OverlayRouter />
            </Suspense>
          </main>
        </UiProvider>
      </UpdateProvider>
    </ThemeProvider>);

}

// ─── First-run Setup Screen ─────────────────────────────────────────────────
// Single onboarding with optional path selectors + mandatory disclaimer.

function SetupScreen() {
  const [show, setShow] = useState(false);
  const [checked, setChecked] = useState(false);
  const [locale, setLocale] = useState('en');
  const hasStartedRef = useRef(false);
  const [cachePath, setCachePath] = useState('');
  const [ready, setReady] = useState(false);

  const { t } = useUi();

  useEffect(() => {
    if (hasStartedRef.current) return;
    loadSettings().then(async () => {
      if (hasStartedRef.current) return;
      hasStartedRef.current = true;

      if (!getSetting('disclaimer-accepted')) {
        setShow(true);
        setCachePath(getSetting('warframe_cache_path', ''));
        setLocale(getSetting('gameLocale', 'en'));
      }


      const savedHotkeys = getSetting('hotkeys', []);
      const valid = savedHotkeys.filter((hk) => hk.shortcut && hk.action);
      if (valid.length > 0) {
        invoke('set_hotkeys', { hotkeys: valid }).
        catch((err) => console.error('Failed to register startup hotkeys:', err));
      }

      if (getSetting('fissure_overlay_enabled')) {
        invoke('start_log_scanner').catch(console.error);
      }
      setReady(true);
      emit('frontend-ready', {}).catch(() => {});
    });
  }, []);

  const handleBrowseCache = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false });
      if (selected) {
        setCachePath(selected);
        await setSetting('warframe_cache_path', selected);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLocaleChange = async (l) => {
    setLocale(l);
    try {
      await setSetting('gameLocale', l);
      await invoke('check_exports', { locale: l, force: false });
    } catch (err) {
      console.error('Failed to switch game language:', err);
    }
    window.location.reload();
  };

  const finish = async () => {
    if (!checked) return;
    await setSetting('disclaimer-accepted', 'true');
    setShow(false);
  };

  if (!ready || !show) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-kronos-bg border border-kronos-accent/20 rounded-2xl p-8 max-w-xl w-full mx-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <h2 className="text-lg font-black uppercase tracking-tight text-kronos-accent mb-2">{t('ui.setup.welcome')}</h2>
        <p className="text-xs text-kronos-dim mb-6">{t('setup.setup_hint')}</p>

        {/* Language */}
        <div className="mb-6">
          <p className="text-sm font-black uppercase tracking-widest text-kronos-text/80 mb-2">{t('game_language')}</p>
          <LanguagePicker value={locale} onChange={handleLocaleChange} />
          <p className="mt-2 text-[10px] text-kronos-dim leading-relaxed">{t('setup.reload_info')}</p>
        </div>

        {/* Cache path */}
        <div className="mb-4">
          <p className="text-sm font-black uppercase tracking-widest text-kronos-text/80 mb-2">{t('ui.setup.game_assets')}<span className="text-kronos-dim font-normal normal-case tracking-normal">(optional)</span></p>
          <div className="p-3 bg-kronos-panel/20 rounded-lg border border-white/5">
            <div className="flex gap-2">
              <input type="text" value={cachePath} readOnly placeholder={t('ui.setup.cache_folder_placeholder')}
              className="flex-1 glass-panel rounded-lg px-4 py-2 text-xs font-mono focus:outline-none focus:glow-border" />
              <button onClick={handleBrowseCache}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all bg-kronos-accent/10 text-kronos-accent hover:bg-kronos-accent/20 border border-kronos-accent/20 shrink-0">
                <FolderOpen size={14} />{t('ui.setup.browse')}
              </button>
            </div>
            <p className="mt-2 text-[10px] text-kronos-dim leading-relaxed">{t('setup.cache_folder_hint')}</p>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="border-t border-white/5 pt-4">
          <div className="flex items-start gap-3 mb-3">
            <AlertTriangle className="text-red-500 flex-shrink-0 mt-0.5" size={20} />
            <div>
              <p className="text-sm font-black uppercase tracking-tight text-red-400">{t('ui.setup.disclaimer_title')}</p>
              <p className="text-xs text-kronos-text/70 mt-1">{t('ui.setup.disclaimer_text')}</p>
            </div>
          </div>
          <label className="flex items-start gap-3 cursor-pointer mb-4">
            <div onClick={() => setChecked((v) => !v)}
            className={`w-5 h-5 flex-shrink-0 rounded border-2 flex items-center justify-center transition-all mt-0.5 ${checked ? 'bg-kronos-accent border-kronos-accent' : 'border-white/20 hover:border-white/40'}`}>
              {checked && <span className="text-kronos-bg text-xs font-black">✓</span>}
            </div>
            <span className="text-xs text-kronos-text/90">{t('ui.setup.accept_text')}</span>
          </label>
        </div>

        <button onClick={finish} disabled={!checked}
        className={`w-full py-3 rounded-xl font-black uppercase tracking-wider text-sm transition-all ${checked ? 'bg-kronos-accent text-kronos-bg hover:brightness-110' : 'bg-white/5 text-kronos-dim cursor-not-allowed'}`}>{t('ui.setup.continue')}

        </button>
      </div>
    </div>);

}

// ─── Main app window ──────────────────────────────────────────────────────────

function AppContent() {
  const [activeTab, setActiveTab] = useState(DEFAULT_SCREEN);
  const [sidebarActive, setSidebarActive] = useState(false);
  const [sidebarSide, setSidebarSide] = useState('left');
  const { lastUpdate, monitorResult, inventoryData, isTestInventory, needsSync, authSearch, setSyncDialogOpen } = useMonitoring();
  const { updateState } = useUpdate();
  const [scannerStatus, setScannerStatus] = useState('idle'); // 'idle' | 'waiting' | 'active'
  const [navPinned, setNavPinned] = useState(true);
  const [worldPanelOpen, setWorldPanelOpen] = useState(true);
  const [navOpen, setNavOpen] = useState(true);
  const [iconsPath, setIconsPath] = useState('');

  const { uiIcon } = useUIIcons(ICON_NAMES);
  useArbiAlerts();

  // Shell preferences (menu pinned, world panel shown) persist in settings.
  useEffect(() => {
    loadSettings().then(() => {
      setNavPinned(getSetting('shell_nav_pinned', true) !== false);
      setWorldPanelOpen(getSetting('shell_world_panel_open', true) !== false);
      setNavOpen(getSetting('shell_nav_open', true) !== false);
    }).catch(() => {});
    invoke('get_icons_path').then(setIconsPath).catch(() => {});
  }, []);

  const toggleNavPinned = () => {
    setNavPinned((v) => {
      setSetting('shell_nav_pinned', !v).catch(() => {});
      return !v;
    });
  };

  // Re-fit the window when it is dragged onto another monitor (not in the
  // in-game sidebar mode, which positions itself).
  useEffect(() => {
    if (sidebarActive) return;
    return watchMonitorChanges();
  }, [sidebarActive]);

  const toggleNav = () => {
    setNavOpen((v) => {
      setSetting('shell_nav_open', !v).catch(() => {});
      return !v;
    });
  };

  const toggleWorldPanel = () => {
    setWorldPanelOpen((v) => {
      setSetting('shell_world_panel_open', !v).catch(() => {});
      return !v;
    });
  };

  useEffect(() => {
    // Read the scanner status once, then let the backend push changes
    // (event `scanner-status`) instead of polling it.
    invoke('get_scanner_status').then(setScannerStatus).catch(() => setScannerStatus('idle'));
    const un = listen('scanner-status', (e) => setScannerStatus(e.payload || 'idle'));
    return () => { un.then((f) => f()); };
  }, []);

  // Show toast when scanner latches onto Warframe (single notification, main window only)
  useEffect(() => {
    const unsub = listen('scanner-hooked', () => {
      invoke('show_notification', {
        title: 'Scanner',
        message: 'Log scanner hooked into Warframe',
        image: '',
        position: 'top-right',
        no_focus: true,
        silent: true
      }).catch(() => {});
    });
    return () => {unsub.then((f) => f());};
  }, []);

  // Toggle .sidebar-mode on <body> when entering/exiting sidebar mode
  useEffect(() => {
    const unsub = listen('sidebar-mode-changed', (e) => {
      document.body.classList.toggle('sidebar-mode', e.payload.active);
      setSidebarActive(e.payload.active);
      if (e.payload.side) setSidebarSide(e.payload.side);
    });
    return () => {unsub.then((f) => f());};
  }, []);

  // Apply navbar position BEFORE the window reshapes - no animation, direct DOM
  const containerRef = useRef(null);
  const resizeRef = useRef(null);
  useEffect(() => {
    const unsub = listen('sidebar-prepare', (e) => {
      const side = e.payload.side;
      if (!containerRef.current) return;
      containerRef.current.classList.toggle('flex-row-reverse', side === 'right');
      setSidebarSide(side);
    });
    return () => {unsub.then((f) => f());};
  }, []);

  const screens = {
    dashboard: <Dashboard />,
    history: <History />,
    inventory: <Inventory />,
    foundry: <Foundry />,
    resources: <Inventory key="resources" initialTab="resources" />,
    crafting_helper: <ComingSoon titleKey="nav.crafting_helper" title="Crafting helper" points={['Everything you can build right now from what you own', 'What each blueprint is still missing', 'Where to farm the missing resources']} />,
    archon_shards: <ComingSoon titleKey="nav.archon_shards" title="Archon shards" points={['Every Archon shard you own, by colour', 'Tauforged shards counted separately', 'Which Warframes have shards installed']} />,
    rivens_unveiled: <Rivens key="unveiled" initialState="unveiled" />,
    rivens_veiled: <Rivens key="veiled" initialState="veiled" />,
    trading_analytics: <ComingSoon titleKey="nav.trading_analytics" title="Trading analytics" points={['Platinum received, spent and net', 'Sales, purchases and trading partners', 'Market prices and daily trading volume']} />,
    arbitrations: <Arbitrations key="arb-schedule" view="schedule" />,
    arbitrations_alerts: <Arbitrations key="arb-alerts" view="alerts" />,
    arbitrations_favorites: <Arbitrations key="arb-favorites" view="favorites" />,
    stats: <ComingSoon titleKey="nav.stats" title="Your stats" points={['Days recorded, relics opened and total trades', 'Balance history for platinum, ducats, endo, credits, aya and vitus essence', 'Trade history with sales and purchases']} />,
    rivens: <Rivens />,
    relics: <Relics />,
    mods: <Mods />,
    mastery: <Mastery />,
    notes: <Notes />,
    maps: <Maps />,
    collectibles: <Collectibles />,
    checklist: <Checklist />,
    settings: <SettingsScreen />,
    about: <About />,
    wiki: <Wiki />,
    adversaries: <Adversaries />
  };

  const goTo = (id) => setActiveTab(id);

  return (
    <div
      className="flex flex-col h-screen overflow-hidden"
      style={{ background: sidebarActive ? 'var(--color-bg)' : 'var(--color-shell)' }}>
      {!sidebarActive &&
      <TopBar
        uiIcon={uiIcon}
        monitorResult={monitorResult}
        scannerStatus={scannerStatus}
        updateAvailable={updateState.status === 'available'}
        onOpenSettings={() => goTo('settings')}
        worldPanelOpen={worldPanelOpen}
        onToggleWorldPanel={toggleWorldPanel}
        navOpen={navOpen}
        onToggleNav={toggleNav}
        onFitScreen={() => fitToCurrentScreen().catch(() => {})}
        onSyncNow={() => setSyncDialogOpen(true)}
        needsSync={needsSync && !isTestInventory}
        syncing={authSearch?.status === 'searching'} />
      }

      <div ref={containerRef} className={`flex flex-1 min-h-0 overflow-hidden ${sidebarActive ? '' : 'gap-2 px-2 pb-2'} ${sidebarActive && sidebarSide === 'right' ? 'flex-row-reverse' : ''}`}>
        {(sidebarActive || navOpen) &&
        <NavRail
          activeTab={activeTab}
          onSelect={goTo}
          uiIcon={uiIcon}
          iconsPath={iconsPath}
          account={inventoryData?.account}
          inventoryData={inventoryData}
          isTestInventory={isTestInventory}
          lastUpdate={lastUpdate}
          monitorResult={monitorResult}
          needsSync={needsSync}
          side={sidebarActive ? sidebarSide : 'left'}
          compact={sidebarActive}
          pinned={navPinned}
          onTogglePin={toggleNavPinned}
          updateAvailable={updateState.status === 'available'} />
        }

        {/* Current screen */}
        <main className={`flex-1 min-w-0 overflow-hidden bg-kronos-bg ${LEGACY_PAGES.has(activeTab) ? 'legacy-page' : ''} ${sidebarActive ? '' : 'rounded-xl border border-kronos-border'}`}>
          <Suspense fallback={
          <div className="h-full flex items-center justify-center">
              <div className="w-8 h-8 border-2 border-kronos-accent/20 border-t-kronos-accent rounded-full animate-spin" />
            </div>
          }>
            {screens[activeTab]}
          </Suspense>
        </main>

        {!sidebarActive && worldPanelOpen && <WorldPanel iconsPath={iconsPath} onClose={toggleWorldPanel} />}
        {!sidebarActive && <NewItemsNotice />}
        {!sidebarActive && <SyncDialog />}

      {/* ── Resize handle for sidebar mode ── */}
      {sidebarActive &&
      <div
        ref={resizeRef}
        className="fixed top-0 bottom-0 w-3 cursor-col-resize z-[9999] flex items-center justify-center hover:bg-kronos-accent/10 transition-colors group"
        style={{ [sidebarSide === 'left' ? 'right' : 'left']: '14px', touchAction: 'none' }}
        onPointerDown={(e) => {
          e.preventDefault();
          const startScreenX = e.screenX;
          const startW = document.documentElement.clientWidth;
          let lastW = startW;
          const el = resizeRef.current;
          if (!el) return;

          el.setPointerCapture(e.pointerId);

          const onMove = (ev) => {
            const delta = sidebarSide === 'left' ? ev.screenX - startScreenX : startScreenX - ev.screenX;
            const newW = Math.max(200, Math.min(startW + delta, window.screen.width * 0.9));
            lastW = Math.round(newW);
            invoke('set_sidebar_width', { width: lastW, side: sidebarSide, persist: false }).catch(() => {});
          };

          const onUp = () => {
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerup', onUp);
            try {el.releasePointerCapture(e.pointerId);} catch {}
            invoke('set_sidebar_width', { width: lastW, side: sidebarSide, persist: true }).catch(() => {});
            setSetting('sidebar_width', lastW).catch(() => {});
          };

          el.addEventListener('pointermove', onMove);
          el.addEventListener('pointerup', onUp);
        }}>
        
          <div className={`w-[2px] h-12 rounded-full bg-white/20 group-hover:bg-kronos-accent/50 transition-colors ${sidebarSide === 'left' ? 'mr-[10px]' : 'ml-[10px]'}`} />
        </div>
      }
      </div>
    </div>);

}

// ─── Root ─────────────────────────────────────────────────────────────────────

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const isOverlay = params.get('overlay') === 'true';

  if (isOverlay) {
    return (
      <ThemeProvider>
        <OverlayApp />
      </ThemeProvider>);

  }

  return (
    <ThemeProvider>
      <UiProvider>
        <MonitoringProvider>
          <UpdateProvider>
            <SetupScreen />
            <AppContent />
          </UpdateProvider>
        </MonitoringProvider>
      </UiProvider>
    </ThemeProvider>);

}