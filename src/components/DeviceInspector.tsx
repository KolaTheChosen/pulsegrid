import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Crosshair, Edit3, Pin, Radar, RefreshCw, X } from 'lucide-react';
import { deviceLabel, formatBytes, formatDuration, formatRate, KIND_COLOR, KIND_LABEL } from '../lib/format';
import { store, useApp } from '../store/networkStore';
import type { Device } from '../types';

const COMMON_PORTS = [21, 22, 53, 80, 135, 139, 443, 445, 515, 631, 1433, 1883, 3000, 3306, 5000, 5173, 5432, 5900, 6379, 8080, 8443, 9000];

function TelemetrySpark({ deviceId, color }: { deviceId: string; color: string }) {
  const history = useApp((s) => s.history);
  const values = useMemo(() => history.slice(-60).map((snap) => {
    const d = snap.devices.find((x) => x.id === deviceId);
    return d ? d.rxRate + d.txRate : 0;
  }), [history, deviceId]);
  const max = Math.max(10_000, ...values) * 1.15;
  const W = 280, H = 48;
  const path = values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i / Math.max(1, values.length - 1)) * W} ${H - (v / max) * (H - 6)}`).join(' ');
  const area = values.length > 1 ? `${path} L ${W} ${H} L 0 ${H} Z` : '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[48px]">
      <defs>
        <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area && <path d={area} fill="url(#sparkGrad)" />}
      {path && <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />}
    </svg>
  );
}

function Field({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="glass-subtle rounded-md px-2.5 py-2 min-w-0">
      <div className="label !text-[8px]">{label}</div>
      <div className={`mono text-[10.5px] truncate mt-0.5 ${accent || 'text-ink/90'}`} title={value}>{value}</div>
    </div>
  );
}

export function DeviceInspector() {
  const selectedId = useApp((s) => s.selectedId);
  const open = useApp((s) => s.inspectorOpen);
  const snapshot = useApp((s) => s.snapshot);
  const device: Device | undefined = useMemo(
    () => snapshot?.devices.find((d) => d.id === selectedId),
    [snapshot, selectedId],
  );
  const [editing, setEditing] = useState(false);
  const [alias, setAlias] = useState('');
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [scanResults, setScanResults] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setEditing(false); setPingResult(null); setScanResults(null);
  }, [selectedId]);

  const color = device ? KIND_COLOR[device.kind] : '#3DE2FF';

  const doPing = async () => {
    if (!device || !window.pulsegrid) return;
    setBusy(true);
    const r = await window.pulsegrid.ping(device.ip);
    setPingResult(r.ok ? (r.ms !== null ? `${r.ms} ms · reply` : 'reply received') : 'no reply / timeout');
    setBusy(false);
  };
  const doScan = async () => {
    if (!device || !window.pulsegrid) return;
    setBusy(true);
    const ports = await window.pulsegrid.scanPorts(device.ip, COMMON_PORTS);
    setScanResults(ports);
    setBusy(false);
  };
  const saveAlias = async () => {
    if (device && window.pulsegrid) {
      await window.pulsegrid.renameDevice(device.id, alias);
      store.set({});
    }
    setEditing(false);
  };

  return (
    <AnimatePresence>
      {open && device && (
        <motion.aside
          key="inspector"
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 270, damping: 29, mass: 0.9 }}
          className="absolute top-[58px] right-3 bottom-[152px] z-30 w-[332px] glass rounded-xl flex flex-col overflow-hidden"
        >
          <div className="hud-corner hud-tl" /><div className="hud-corner hud-br" />
          {/* Header */}
          <div className="px-4 pt-4 pb-3 border-b border-hairline">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                  style={{ border: `1px solid ${color}55`, background: `${color}12`, boxShadow: `0 0 18px ${color}22` }}>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
                </div>
                <div className="min-w-0">
                  {editing ? (
                    <div className="flex items-center gap-1">
                      <input
                        autoFocus value={alias} onChange={(e) => setAlias(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') void saveAlias(); if (e.key === 'Escape') setEditing(false); }}
                        className="bg-void/80 border border-signal/40 rounded px-1.5 py-0.5 text-[13px] font-display text-ink outline-none w-[170px]"
                      />
                      <button onClick={() => void saveAlias()} className="text-nominal hover:scale-110"><Check size={14} /></button>
                    </div>
                  ) : (
                    <button onClick={() => { setAlias(deviceLabel(device)); setEditing(true); }} className="group flex items-center gap-1.5 text-left" title="Rename device">
                      <span className="font-display text-[16px] font-semibold text-ink truncate">{deviceLabel(device)}</span>
                      <Edit3 size={11} className="text-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  )}
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="label !text-[9px]" style={{ color }}>{KIND_LABEL[device.kind]}</span>
                    <span className="w-1 h-1 rounded-full bg-muted/40" />
                    <span className="mono text-[10px] text-muted">{device.ip}</span>
                  </div>
                </div>
              </div>
              <button onClick={() => store.select(null, false)} className="text-muted hover:text-ink p-1 rounded hover:bg-white/5"><X size={14} /></button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {/* Live telemetry */}
            <div>
              <div className="flex items-center justify-between">
                <span className="label">LIVE THROUGHPUT (EST.)</span>
                <span className="mono text-[9px] text-muted">{device.state.toUpperCase()}</span>
              </div>
              <TelemetrySpark deviceId={device.id} color={color} />
              <div className="flex items-center justify-between -mt-1">
                <span className="mono text-[11px] text-nominal">↓ {formatRate(device.rxRate)}</span>
                <span className="mono text-[11px] text-signal">↑ {formatRate(device.txRate)}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { icon: Radar, label: 'PING', fn: doPing },
                { icon: Crosshair, label: 'SCAN', fn: doScan },
                { icon: Pin, label: device.pinned ? 'UNPIN' : 'PIN', fn: async () => { await window.pulsegrid?.pinDevice(device.id, !device.pinned); store.set({}); } },
                { icon: RefreshCw, label: 'TRACE', fn: () => store.set({ focusId: device.id, focusMode: true }) },
              ].map((a) => (
                <motion.button key={a.label} whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} disabled={busy}
                  onClick={() => void a.fn()}
                  className="glass-subtle rounded-md py-2 flex flex-col items-center gap-1 text-muted hover:text-signal hover:!border-signal/40 disabled:opacity-40">
                  <a.icon size={13} /><span className="label !text-[8px] !tracking-[0.08em]">{a.label}</span>
                </motion.button>
              ))}
            </div>
            {pingResult && <div className="mono text-[10px] text-signal glass-subtle rounded px-2.5 py-1.5">PING · {pingResult}</div>}
            {scanResults && (
              <div className="glass-subtle rounded-md px-2.5 py-2">
                <span className="label !text-[8px]">OPEN PORTS</span>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {scanResults.length ? scanResults.map((p) => (
                    <span key={p} className="mono text-[9px] px-1.5 py-0.5 rounded bg-nominal/10 text-nominal border border-nominal/25">{p}</span>
                  )) : <span className="mono text-[9px] text-muted">No common ports responding</span>}
                </div>
              </div>
            )}

            {/* Identity */}
            <div>
              <span className="label">IDENTITY</span>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                <Field label="MAC ADDRESS" value={device.mac} />
                <Field label="VENDOR / OUI" value={device.vendor} />
                <Field label="HOSTNAME" value={device.hostname || 'Unresolved'} />
                <Field label="SUBNET" value={device.subnet} />
                <Field label="FIRST SEEN" value={formatDuration(Date.now() - device.firstSeen) + ' ago'} />
                <Field label="TOTAL XFER" value={`${formatBytes(device.totalRx + device.totalTx)}`} />
              </div>
            </div>

            {/* Connections */}
            <div>
              <div className="flex items-center justify-between">
                <span className="label">ACTIVE FLOWS ({device.connections.length})</span>
                <span className="label !text-[8px] opacity-60">LISTEN {device.ports.slice(0, 6).join(', ') || '—'}</span>
              </div>
              <div className="mt-1.5 space-y-1">
                {device.connections.slice(0, 8).map((c, i) => (
                  <div key={i} className="glass-subtle rounded px-2 py-1.5 flex items-center justify-between gap-2">
                    <span className="mono text-[9.5px] text-ink/85 truncate">
                      {c.process ? `${c.process} · ` : ''}{c.remoteIp ? `${c.remoteIp}:${c.remotePort}` : `LISTEN :${c.localPort}`}
                    </span>
                    <span className="mono text-[8px] uppercase px-1 py-0.5 rounded bg-signal/10 text-signal shrink-0">{c.protocol}</span>
                  </div>
                ))}
                {!device.connections.length && <div className="label !text-[9px] py-2 opacity-50">No observed flows for this node</div>}
              </div>
            </div>
          </div>

          <div className="px-4 py-2 border-t border-hairline flex items-center justify-between">
            <span className="label !text-[8px]">ID CONFIDENCE {Math.round(device.confidence * 100)}%</span>
            <span className="label !text-[8px] text-signal">PULSEGRID · {device.id.slice(0, 12)}</span>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
