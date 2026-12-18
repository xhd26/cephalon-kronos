// "New item found" notice (bottom-left).
//
// After each inventory sync, compare the owned items with the ones seen last
// time. Anything new is collected (and kept across restarts until reviewed);
// a small card offers to review them in a list.

import { useEffect, useState } from 'react';
import { Package, X, ArrowRight } from 'lucide-react';
import { useMonitoring } from '../contexts/MonitoringContext';

const SEEN_KEY = 'kronos.seen_owned_items';
const PENDING_KEY = 'kronos.new_items_pending';

const load = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full */ } };

const CATEGORY_LABELS = {
  warframes: 'Warframe', primary: 'Primary', secondary: 'Secondary', melee: 'Melee', sentinels: 'Sentinel',
  moas: 'MOA', hounds: 'Hound', beasts: 'Companion', archwings: 'Archwing', archweapons: 'Arch-weapon',
  necramechs: 'Necramech', amps: 'Amp', kdrives: 'K-Drive', kitguns: 'Kitgun', zaws: 'Zaw',
  arcanes: 'Arcane', Arcanes: 'Arcane', resources: 'Resource', prime_parts: 'Prime part', rivens: 'Riven', consumables: 'Gear'
};

export default function NewItemsNotice() {
  const { inventoryData, isTestInventory } = useMonitoring();
  const [pending, setPending] = useState(() => load(PENDING_KEY, []));
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!inventoryData || isTestInventory) return;
    const owned = (inventoryData.all ?? []).filter((i) => i.owned && i.unique_name);
    const keys = owned.map((i) => i.unique_name);
    const seen = load(SEEN_KEY, null);
    save(SEEN_KEY, keys);
    if (!seen) return; // first sync on this PC: nothing to compare against
    const before = new Set(seen);
    const added = owned.filter((i) => !before.has(i.unique_name));
    if (!added.length) return;
    setPending((prev) => {
      const have = new Set(prev.map((p) => p.unique_name));
      const next = [
        ...added.filter((i) => !have.has(i.unique_name)).map((i) => ({
          unique_name: i.unique_name, name: i.name, image: i.image || null, category: i.category, at: Date.now()
        })),
        ...prev
      ].slice(0, 200);
      save(PENDING_KEY, next);
      return next;
    });
    setDismissed(false);
  }, [inventoryData, isTestInventory]);

  const clear = () => { setPending([]); save(PENDING_KEY, []); setOpen(false); };

  if (!pending.length) return null;
  const n = pending.length;

  return (
    <>
      {!dismissed && !open &&
        <div className="fixed bottom-4 left-4 z-[150] flex items-center gap-3 pl-3 pr-2 py-2.5 rounded-xl bg-kronos-surface ring-1 ring-kronos-border shadow-[0_10px_30px_rgba(0,0,0,0.5)] card-rim">
          <div className="w-9 h-9 rounded-lg bg-kronos-accent/15 ring-1 ring-inset ring-kronos-accent/40 flex items-center justify-center text-kronos-accent">
            <Package size={18} />
          </div>
          <button onClick={() => setOpen(true)} className="text-left">
            <p className="text-[14px] font-semibold text-kronos-text">{n} new item{n === 1 ? '' : 's'} found</p>
            <p className="text-xs text-kronos-accent flex items-center gap-1">Review items <ArrowRight size={12} /></p>
          </button>
          <button onClick={() => setDismissed(true)} title="Hide for now" className="ml-1 p-1.5 rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover">
            <X size={15} />
          </button>
        </div>
      }

      {open &&
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setOpen(false)}>
          <div className="w-full max-w-xl max-h-[80vh] flex flex-col rounded-xl bg-kronos-panel ring-1 ring-kronos-border shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-kronos-border flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-kronos-text">New items</h3>
                <p className="text-xs text-kronos-dim">Found in your inventory since the last sync.</p>
              </div>
              <button onClick={() => setOpen(false)} className="p-2 rounded-lg text-kronos-dim hover:text-kronos-text hover:bg-kronos-surface-hover"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-1.5">
              {pending.map((i) =>
                <div key={i.unique_name} className="flex items-center gap-3 px-2.5 py-2 rounded-lg bg-kronos-surface">
                  <div className="w-11 h-11 rounded-lg bg-black/20 flex items-center justify-center flex-shrink-0 p-1">
                    {i.image ? <img loading="lazy" decoding="async" src={i.image} alt="" className="max-w-full max-h-full object-contain" /> : <Package size={18} className="text-kronos-dim" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-medium text-kronos-text truncate">{i.name}</p>
                    <p className="text-xs text-kronos-dim">{CATEGORY_LABELS[i.category] || i.category || 'Item'}</p>
                  </div>
                  <span className="text-[11px] text-kronos-dim tabular-nums">{new Date(i.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-kronos-border flex justify-end">
              <button onClick={clear} className="h-9 px-4 rounded-lg text-[13px] font-medium bg-kronos-accent/20 text-kronos-text ring-1 ring-inset ring-kronos-accent/40 hover:bg-kronos-accent/30">
                Mark all as seen
              </button>
            </div>
          </div>
        </div>
      }
    </>
  );
}
