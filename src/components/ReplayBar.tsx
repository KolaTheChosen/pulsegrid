import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, Radio, SkipBack } from 'lucide-react';
import { formatClock } from '../lib/format';
import { store, useApp } from '../store/networkStore';

export function ReplayBar() {
  const replayIndex = useApp((s) => s.replayIndex);
  const history = useApp((s) => s.history);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing || replayIndex === null) return;
    const t = setInterval(() => {
      const cur = store.state.replayIndex ?? 0;
      if (cur >= store.state.history.length - 1) {
        setPlaying(false);
      } else {
        store.set({ replayIndex: cur + 1 });
      }
    }, 420);
    return () => clearInterval(t);
  }, [playing, replayIndex]);

  const index = replayIndex ?? Math.max(0, history.length - 1);
  const snap = history[Math.min(index, history.length - 1)];

  return (
    <AnimatePresence>
      {replayIndex !== null && (
        <motion.div
          initial={{ y: 70, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 70, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="absolute bottom-[156px] left-1/2 -translate-x-1/2 z-30 glass rounded-full px-3.5 py-2 flex items-center gap-3 w-[520px]"
        >
          <button onClick={() => setPlaying((p) => !p)} className="w-8 h-8 rounded-full bg-signal/15 border border-signal/40 text-signal flex items-center justify-center hover:bg-signal/25">
            {playing ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
          </button>
          <button onClick={() => { setPlaying(false); store.set({ replayIndex: 0 }); }} className="text-muted hover:text-ink" title="Jump to beginning"><SkipBack size={13} /></button>
          <div className="flex-1 flex items-center gap-2">
            <span className="label !text-[8px] !text-signal">REPLAY</span>
            <input
              type="range" min={0} max={Math.max(0, history.length - 1)} value={Math.min(index, history.length - 1)}
              onChange={(e) => { setPlaying(false); store.set({ replayIndex: Number(e.target.value) }); }}
              className="flex-1 h-1 accent-[#3DE2FF] cursor-pointer"
            />
          </div>
          <span className="mono text-[10px] text-ink w-[68px] text-right tabular-nums">{snap ? formatClock(snap.timestamp) : '--:--:--'}</span>
          <button
            onClick={() => { setPlaying(false); store.set({ replayIndex: null }); }}
            className="flex items-center gap-1 px-2 py-1 rounded-full bg-nominal/10 border border-nominal/30 text-nominal label !text-[8px] hover:bg-nominal/20"
          >
            <Radio size={10} /> LIVE
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
