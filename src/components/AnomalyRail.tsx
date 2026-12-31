import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Bell, Check, Crosshair, Info, X } from 'lucide-react';
import { formatClock } from '../lib/format';
import { store, useApp } from '../store/networkStore';
import type { Anomaly } from '../types';

const SEVERITY: Record<Anomaly['severity'], string> = {
  info: '#3DE2FF', warn: '#FFB84D', critical: '#FF5C7A',
};

function ToastLayer() {
  const toast = useApp((s) => s.toast);
  const [visible, setVisible] = useState<Anomaly | null>(null);

  useEffect(() => {
    if (!toast) return;
    setVisible(toast);
    const t = setTimeout(() => {
      setVisible((cur) => (cur?.id === toast.id ? null : cur));
      store.set({ toast: null });
    }, 5200);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={visible.id}
          initial={{ opacity: 0, x: 60, scale: 0.94 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 40, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="absolute top-[70px] right-5 z-40 w-[290px] glass rounded-lg p-3"
          style={{ borderColor: `${SEVERITY[visible.severity]}55` }}
        >
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
              style={{ background: `${SEVERITY[visible.severity]}18`, color: SEVERITY[visible.severity] }}>
              {visible.severity === 'info' ? <Info size={14} /> : <AlertTriangle size={14} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display text-[12px] font-semibold text-ink">{visible.title}</div>
              <div className="mono text-[9.5px] text-muted mt-0.5 break-words">{visible.detail}</div>
              <div className="flex items-center gap-2 mt-2">
                {visible.deviceId && (
                  <button onClick={() => { store.select(visible.deviceId!, true); setVisible(null); }}
                    className="flex items-center gap-1 label !text-[8px] !text-signal hover:underline">
                    <Crosshair size={10} /> LOCATE
                  </button>
                )}
                <span className="label !text-[8px] opacity-50 ml-auto">{formatClock(visible.timestamp)}</span>
              </div>
            </div>
            <button onClick={() => setVisible(null)} className="text-muted hover:text-ink"><X size={12} /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AnomalyRail() {
  const open = useApp((s) => s.railOpen);
  const anomalies = useApp((s) => s.anomalies);

  return (
    <>
      <ToastLayer />
      <AnimatePresence>
        {open && (
          <motion.aside
            initial={{ x: -320, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -320, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 270, damping: 29 }}
            className="absolute top-[68px] left-3 bottom-[152px] z-30 w-[296px] glass rounded-xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-hairline flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell size={13} className="text-warm" />
                <span className="label !text-signal">ANOMALY RADAR</span>
              </div>
              <span className="mono text-[10px] text-muted">{anomalies.length} EVENTS</span>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              <AnimatePresence initial={false}>
                {anomalies.map((a) => (
                  <motion.div
                    key={a.id}
                    layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
                    className="glass-subtle rounded-md p-2.5 relative"
                    style={{ borderLeft: `2px solid ${SEVERITY[a.severity]}` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[11.5px] font-semibold text-ink/95 truncate">{a.title}</span>
                      <span className="mono text-[8.5px] text-muted shrink-0">{formatClock(a.timestamp)}</span>
                    </div>
                    <div className="mono text-[9.5px] text-muted mt-1 leading-relaxed break-words">{a.detail}</div>
                    <div className="flex items-center justify-between mt-2">
                      {a.deviceId ? (
                        <button onClick={() => store.select(a.deviceId!, true)} className="flex items-center gap-1 label !text-[8px] !text-signal hover:underline">
                          <Crosshair size={10} /> LOCATE
                        </button>
                      ) : <span />}
                      <button
                        onClick={async () => { await window.pulsegrid?.acknowledgeAnomaly(a.id); store.set({ anomalies: store.state.anomalies.map((x) => x.id === a.id ? { ...x, acknowledged: true } : x) }); }}
                        className={`flex items-center gap-1 label !text-[8px] ${a.acknowledged ? 'text-nominal' : 'text-muted hover:text-ink'}`}
                      >
                        <Check size={10} /> {a.acknowledged ? 'ACK' : 'ACKNOWLEDGE'}
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {!anomalies.length && (
                <div className="h-full flex flex-col items-center justify-center gap-2 opacity-50">
                  <Bell size={22} className="text-muted" />
                  <span className="label">NO ANOMALIES DETECTED</span>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
