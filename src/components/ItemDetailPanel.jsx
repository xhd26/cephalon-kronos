// Slide-over detail panel for an inventory item.
//
// Inventory.jsx imports this component, but upstream (glowseeker/cephalon-kronos
// at v0.8.0) never committed it, so production builds failed. This is a small
// stand-in: it shows the item's basic facts and closes on Escape / backdrop.
// It only opens for items with loadout data, which the parser doesn't produce
// yet, so in practice it stays closed until the inventory screen is reworked.

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useUi } from '../contexts/UiContext';

function Fact({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-white/5 text-sm">
      <span className="text-kronos-dim">{label}</span>
      <span className="font-semibold text-right">{value}</span>
    </div>
  );
}

export default function ItemDetailPanel({ item, isOpen, onClose }) {
  const { t } = useUi();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !item) return null;

  return (
    <div className="fixed inset-0 z-[200] flex justify-end bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-sm h-full glass-panel border-0 border-l border-white/10 flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/5">
          <h2 className="text-lg font-bold uppercase tracking-tight truncate">{item.name}</h2>
          <button onClick={onClose} className="text-kronos-dim hover:text-kronos-text" aria-label={t('ui.comp.close')}>
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4">
          {item.image &&
            <div className="flex justify-center mb-4">
              <img src={item.image} alt="" className="max-h-40 object-contain" />
            </div>
          }
          <Fact label="Type" value={item.type} />
          <Fact label="Category" value={item.category} />
          <Fact label="Owned" value={item.quantity ?? (item.owned ? 1 : 0)} />
          <Fact label="Rank" value={item.max_rank ? `${item.rank ?? 0} / ${item.max_rank}` : null} />
          <Fact label="Mastered" value={item.mastered == null ? null : (item.mastered ? 'Yes' : 'No')} />
        </div>
      </div>
    </div>
  );
}
