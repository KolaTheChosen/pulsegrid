import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Command, Download, History, Search, Sliders, Sparkles, Target, Zap, type LucideIcon } from 'lucide-react';
import { deviceLabel, KIND_LABEL } from '../lib/format';
import { store, useApp } from '../store/networkStore';
import type { Device } from '../types';

interface Item {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: LucideIcon;
  run: () => void;
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const snap = useApp((s) => s.snapshot);
  const reducedMotion = useApp((s) => s.reducedMotion);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setQ(''); setActive(0); setTimeout(() => inputRef.current?.focus(), 40); }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const base: Item[] = [
      { id: 'a-dock', group: 'ACTIONS', label: 'Toggle spectrum dock', icon: Sliders, run: () => store.set({ dockOpen: !store.state.dockOpen }) },
      { id: 'a-replay', group: 'ACTIONS', label: 'Toggle time-travel replay', icon: History, run: () => store.set({ replayIndex: store.state.replayIndex === null ? Math.max(0, store.state.history.length - 60) : null }) },
      { id: 'a-focus', group: 'ACTIONS', label: 'Toggle focus mode', icon: Target, run: () => store.set({ focusMode: !store.state.focusMode }) },
      { id: 'a-radar', group: 'ACTIONS', label: 'Toggle anomaly radar', icon: Zap, run: () => store.set({ railOpen: !store.state.railOpen }) },
      { id: 'a-motion', group: 'ACTIONS', label: reducedMotion ? 'Enable full motion graphics' : 'Enable reduced motion', icon: Sparkles, run: () => store.set({ reducedMotion: !store.state.reducedMotion }) },
      {
        id: 'a-export', group: 'ACTIONS', label: 'Export topology snapshot (JSON)', icon: Download,
        run: () => { void window.pulsegrid?.exportTopology(JSON.stringify(store.state.snapshot, null, 2)); },
      },
    ];
    const devices: Item[] = (snap?.devices || []).map((d: Device) => ({
      id: `d-${d.id}`, group: 'DEVICES', label: deviceLabel(d), sub: `${d.ip} · ${KIND_LABEL[d.kind]} · ${d.vendor}`, icon: Command,
      run: () => store.select(d.id, true),
    }));
    return [...devices, ...base];
  }, [snap, reducedMotion]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((i) => `${i.label} ${i.sub || ''} ${i.group}`.toLowerCase().includes(s));
  }, [items, q]);

  const execute = (item?: Item) => {
    if (!item) return;
    item.run();
    store.set({ paletteOpen: false });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => store.set({ paletteOpen: false })}
          className="absolute inset-0 z-50 bg-void/70 backdrop-blur-sm flex items-start justify-center pt-[14vh]"
        >
          <motion.div
            initial={{ scale: 0.94, y: -12, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.95, y: -8, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-[560px] glass rounded-xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 h-12 border-b border-hairline">
              <Search size={15} className="text-signal" />
              <input
                ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') store.set({ paletteOpen: false });
                  if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(filtered.length - 1, a + 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
                  if (e.key === 'Enter') execute(filtered[active]);
                }}
                placeholder="Search devices or run a command..."
                className="flex-1 bg-transparent outline-none text-[13px] text-ink placeholder:text-muted/60"
              />
              <span className="label !text-[8px] px-1.5 py-0.5 rounded border border-hairline">ESC</span>
            </div>
            <div className="max-h-[360px] overflow-y-auto p-1.5">
              {filtered.map((item, i) => (
                <button
                  key={item.id}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => execute(item)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-left transition-colors ${i === active ? 'bg-signal/10 border border-signal/25' : 'border border-transparent'}`}
                >
                  <item.icon size={14} className={i === active ? 'text-signal' : 'text-muted'} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] text-ink truncate">{item.label}</div>
                    {item.sub && <div className="mono text-[9px] text-muted truncate">{item.sub}</div>}
                  </div>
                  <span className="label !text-[8px] opacity-50">{item.group}</span>
                </button>
              ))}
              {!filtered.length && <div className="py-8 text-center label">NO MATCHING COMMANDS</div>}
            </div>
            <div className="px-4 py-2 border-t border-hairline flex items-center justify-between">
              <span className="label !text-[8px]">↑↓ NAVIGATE · ↵ EXECUTE</span>
              <span className="label !text-[8px] text-signal">PULSEGRID COMMAND</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
