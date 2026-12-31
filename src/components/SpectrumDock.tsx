import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Layers } from 'lucide-react';
import { deviceLabel, formatRate, PROTOCOL_COLOR, PROTOCOL_LABEL } from '../lib/format';
import { store, useApp } from '../store/networkStore';
import type { Protocol } from '../types';

function BandwidthChart() {
  const history = useApp((s) => s.history);
  const points = useMemo(() => history.slice(-90), [history]);
  const W = 460, H = 94;
  const max = Math.max(100_000, ...points.map((p) => p.totals.rxRate + p.totals.txRate)) * 1.15;
  const stepX = W / Math.max(1, points.length - 1);

  const line = (pick: (p: typeof points[number]) => number, offset = 0) =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(i * stepX).toFixed(1)} ${(H - (pick(p) / max) * (H - 10) - offset).toFixed(1)}`).join(' ');

  const rxLine = line((p) => p.totals.rxRate);
  const txLine = line((p) => p.totals.txRate);
  const rxArea = points.length ? `${rxLine} L ${W} ${H} L 0 ${H} Z` : '';
  const txArea = points.length ? `${txLine} L ${W} ${H} L 0 ${H} Z` : '';
  const latest = points[points.length - 1];

  return (
    <div className="relative flex-1 min-w-0">
      <div className="flex items-center justify-between mb-1">
        <span className="label">TRAFFIC SPECTRUM · 90s</span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5"><i className="w-1.5 h-1.5 rounded-full bg-nominal" /><span className="label !text-[9px] !text-nominal">RX {formatRate(latest?.totals.rxRate || 0)}</span></span>
          <span className="flex items-center gap-1.5"><i className="w-1.5 h-1.5 rounded-full bg-signal" /><span className="label !text-[9px] !text-signal">TX {formatRate(latest?.totals.txRate || 0)}</span></span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[88px] overflow-visible">
        <defs>
          <linearGradient id="rxGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A6FF6B" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#A6FF6B" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="txGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3DE2FF" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#3DE2FF" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" y1={H * f} x2={W} y2={H * f} stroke="rgba(140,180,220,0.08)" strokeDasharray="2 6" />
        ))}
        {rxArea && <path d={rxArea} fill="url(#rxGrad)" />}
        {txArea && <path d={txArea} fill="url(#txGrad)" />}
        {rxLine && <path d={rxLine} fill="none" stroke="#A6FF6B" strokeWidth="1.6" strokeLinejoin="round" />}
        {txLine && <path d={txLine} fill="none" stroke="#3DE2FF" strokeWidth="1.6" strokeLinejoin="round" />}
        {latest && <circle cx={W - 1} cy={H - (latest.totals.rxRate / max) * (H - 10)} r="3" fill="#A6FF6B" style={{ filter: 'drop-shadow(0 0 6px #A6FF6B)' }} />}
      </svg>
    </div>
  );
}

function ProtocolRing() {
  const snap = useApp((s) => s.snapshot);
  const totals = useMemo(() => {
    const map: Record<string, number> = { tcp: 0, udp: 0, dns: 0, mdns: 0, other: 0 };
    for (const e of snap?.edges || []) map[e.protocol] = (map[e.protocol] || 0) + Math.max(1, e.rate);
    return map;
  }, [snap]);
  const sum = Object.values(totals).reduce((a, b) => a + b, 0) || 1;
  const R = 34, C = 2 * Math.PI * R;
  let acc = 0;

  return (
    <div className="flex items-center gap-3 px-3 border-l border-hairline">
      <div className="relative w-[84px] h-[84px] shrink-0">
        <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90">
          <circle cx="42" cy="42" r={R} fill="none" stroke="rgba(140,180,220,0.1)" strokeWidth="6" />
          {(Object.keys(totals) as Protocol[]).map((p) => {
            const frac = totals[p] / sum;
            const dash = frac * C;
            const offset = -acc * C;
            acc += frac;
            return <motion.circle
              key={p} cx="42" cy="42" r={R} fill="none"
              stroke={PROTOCOL_COLOR[p]} strokeWidth="6" strokeLinecap="butt"
              strokeDasharray={`${Math.max(0, dash - 2)} ${C}`}
              animate={{ strokeDashoffset: offset }}
              transition={{ type: 'spring', stiffness: 90, damping: 22 }}
              style={{ filter: `drop-shadow(0 0 4px ${PROTOCOL_COLOR[p]}55)` }}
            />;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="mono text-[13px] font-bold text-ink">{snap?.edges.length || 0}</span>
          <span className="label !text-[7px]">FLOWS</span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {(Object.keys(totals) as Protocol[]).map((p) => (
          <div key={p} className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: PROTOCOL_COLOR[p] }} />
            <span className="label !text-[8px] !tracking-[0.08em]">{PROTOCOL_LABEL[p]}</span>
            <span className="mono text-[9px] text-muted ml-auto w-7 text-right">{Math.round((totals[p] / sum) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TopTalkers() {
  const snap = useApp((s) => s.snapshot);
  const top = useMemo(() => [...(snap?.devices || [])]
    .sort((a, b) => (b.rxRate + b.txRate) - (a.rxRate + a.txRate))
    .slice(0, 5), [snap]);
  const max = Math.max(1, ...top.map((d) => d.rxRate + d.txRate));

  return (
    <div className="w-[235px] px-3 border-l border-hairline">
      <span className="label">TOP TALKERS</span>
      <div className="mt-1.5 flex flex-col gap-[5px]">
        <AnimatePresence initial={false}>
          {top.map((d) => (
            <motion.button
              key={d.id}
              layout
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              onClick={() => store.select(d.id, true)}
              className="group flex items-center gap-2 text-left"
            >
              <span className="mono text-[9px] text-muted w-[72px] truncate group-hover:text-ink">{deviceLabel(d)}</span>
              <div className="flex-1 h-[5px] rounded-full bg-white/5 overflow-hidden">
                <motion.div
                  className="h-full rounded-full"
                  animate={{ width: `${Math.max(3, ((d.rxRate + d.txRate) / max) * 100)}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                  style={{ background: 'linear-gradient(90deg, #3DE2FF, #A6FF6B)', boxShadow: '0 0 8px rgba(61,226,255,0.4)' }}
                />
              </div>
              <span className="mono text-[9px] text-ink/80 w-[52px] text-right">{formatRate(d.rxRate + d.txRate)}</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function SpectrumDock() {
  const open = useApp((s) => s.dockOpen);
  return (
    <motion.div
      animate={{ height: open ? 146 : 34 }}
      transition={{ type: 'spring', stiffness: 280, damping: 30 }}
      className="absolute bottom-0 inset-x-0 z-30 glass !rounded-none !border-x-0 !border-b-0 overflow-hidden"
    >
      <div className="h-[34px] px-5 flex items-center justify-between border-b border-hairline/60">
        <button onClick={() => store.set({ dockOpen: !open })} className="flex items-center gap-2 text-muted hover:text-ink">
          <Layers size={12} className="text-signal" />
          <span className="label !text-signal">SPECTRUM</span>
          <motion.span animate={{ rotate: open ? 0 : 180 }}><ChevronDown size={12} /></motion.span>
        </button>
        <span className="label !text-[8px] opacity-55">ADC 1.5s · SNAPSHOT BUFFER 900 · LOCAL ONLY</span>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="h-[112px] px-5 py-3 flex items-center gap-4"
          >
            <BandwidthChart />
            <ProtocolRing />
            <TopTalkers />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
