import { motion } from 'framer-motion';
import { Activity, Bell, Command, History, Minus, Radio, Square, X } from 'lucide-react';
import { formatRate, formatClock } from '../lib/format';
import { store, useApp } from '../store/networkStore';

function Waveform() {
  return (
    <svg width="46" height="18" viewBox="0 0 46 18" className="overflow-visible">
      <path
        d="M0 9 L6 9 L9 4 L13 14 L17 6 L21 12 L24 9 L30 9 L33 3 L37 15 L40 9 L46 9"
        fill="none" stroke="#3DE2FF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray="120" strokeDashoffset="0"
        className="wave-path"
        style={{ filter: 'drop-shadow(0 0 5px rgba(61,226,255,0.7))' }}
      />
    </svg>
  );
}

export function TopBar() {
  const snap = useApp((s) => s.snapshot);
  const capture = useApp((s) => s.capture);
  const anomalies = useApp((s) => s.anomalies);
  const replayIndex = useApp((s) => s.replayIndex);
  const railOpen = useApp((s) => s.railOpen);
  const unread = anomalies.filter((a) => !a.acknowledged).length;

  return (
    <div className="drag-region absolute top-0 inset-x-0 h-[58px] z-40 flex items-center justify-between px-5"
      style={{ background: 'linear-gradient(180deg, rgba(6,8,14,0.96) 0%, rgba(6,8,14,0.72) 72%, transparent 100%)' }}>
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="relative flex items-center justify-center w-8 h-8 rounded-lg border border-signal/35 bg-signal/5">
          <Radio size={15} className="text-signal" />
          <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-nominal pulse-dot" />
        </div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[17px] font-bold tracking-[0.14em] text-ink">
            PULSE<span className="text-signal glow-text">GRID</span>
          </h1>
          <div className="hidden xl:block opacity-80"><Waveform /></div>
        </div>
        <div className="h-5 w-[1px] bg-hairline mx-1" />
        <div className="flex items-center gap-2 px-2.5 py-1 rounded-md glass-subtle">
          <span className="w-1.5 h-1.5 rounded-full bg-nominal pulse-dot" />
          <span className="label !text-[9px] !text-nominal">
            {replayIndex !== null ? 'REPLAY' : 'LIVE CAPTURE'}
          </span>
          <span className="label !text-[8px] opacity-60">· {capture?.mode === 'os-counters' ? 'OS COUNTERS' : 'ENHANCED'}</span>
        </div>
      </div>

      {/* Center telemetry */}
      <div className="hidden lg:flex items-center gap-6">
        <div className="flex items-center gap-2">
          <Activity size={12} className="text-nominal" />
          <span className="label !text-[9px]">DOWN</span>
          <span className="mono text-[12px] text-nominal font-semibold tabular-nums w-[74px] text-right">
            {formatRate(snap?.totals.rxRate || 0)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Activity size={12} className="text-signal rotate-180" />
          <span className="label !text-[9px]">UP</span>
          <span className="mono text-[12px] text-signal font-semibold tabular-nums w-[74px] text-right">
            {formatRate(snap?.totals.txRate || 0)}
          </span>
        </div>
        <div className="h-5 w-[1px] bg-hairline" />
        <div className="flex items-center gap-3">
          <span className="label !text-[9px]">NODES <b className="text-ink font-mono text-[11px] ml-1">{snap?.totals.deviceCount || 0}</b></span>
          <span className="label !text-[9px]">LINKS <b className="text-ink font-mono text-[11px] ml-1">{snap?.totals.edgeCount || 0}</b></span>
        </div>
        <span className="label !text-[9px] opacity-60 tabular-nums">{snap ? formatClock(snap.timestamp) : '--:--:--'}</span>
      </div>

      {/* Actions */}
      <div className="no-drag flex items-center gap-1.5">
        <motion.button
          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
          onClick={() => store.set({ replayIndex: replayIndex === null ? Math.max(0, store.state.history.length - 60) : null })}
          className={`glass-subtle h-8 px-2.5 rounded-md flex items-center gap-1.5 transition-colors ${replayIndex !== null ? '!border-signal/60 text-signal' : 'text-muted hover:text-ink'}`}
          title="Time-travel replay"
        >
          <History size={13} /><span className="label !text-[9px] hidden md:inline">REPLAY</span>
        </motion.button>
        <motion.button
          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
          onClick={() => store.set({ railOpen: !railOpen })}
          className={`glass-subtle h-8 px-2.5 rounded-md flex items-center gap-1.5 relative transition-colors ${railOpen ? '!border-signal/60 text-signal' : 'text-muted hover:text-ink'}`}
          title="Anomaly radar"
        >
          <Bell size={13} /><span className="label !text-[9px] hidden md:inline">RADAR</span>
          {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] rounded-full bg-critical text-[9px] font-mono text-void font-bold flex items-center justify-center px-0.5">{unread > 9 ? '9+' : unread}</span>}
        </motion.button>
        <motion.button
          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
          onClick={() => store.set({ paletteOpen: true })}
          className="glass-subtle h-8 px-2.5 rounded-md flex items-center gap-1.5 text-muted hover:text-ink"
          title="Command palette (Ctrl+K)"
        >
          <Command size={13} /><span className="label !text-[9px] hidden md:inline">CTRL K</span>
        </motion.button>
        <div className="h-5 w-[1px] bg-hairline mx-1" />
        <button onClick={() => window.pulsegrid?.minimize()} className="w-7 h-7 rounded text-muted hover:text-ink hover:bg-white/5 flex items-center justify-center" title="Minimize"><Minus size={13} /></button>
        <button onClick={() => window.pulsegrid?.maximize()} className="w-7 h-7 rounded text-muted hover:text-ink hover:bg-white/5 flex items-center justify-center" title="Maximize"><Square size={10} /></button>
        <button onClick={() => window.pulsegrid?.close()} className="w-7 h-7 rounded text-muted hover:text-critical hover:bg-critical/10 flex items-center justify-center" title="Close"><X size={13} /></button>
      </div>
    </div>
  );
}
