import { useEffect } from 'react';
import { AnomalyRail } from './components/AnomalyRail';
import { BackgroundField } from './components/BackgroundField';
import { BootSequence } from './components/BootSequence';
import { CommandPalette } from './components/CommandPalette';
import { DeviceInspector } from './components/DeviceInspector';
import { HudFrame } from './components/HudFrame';
import { ReplayBar } from './components/ReplayBar';
import { SpectrumDock } from './components/SpectrumDock';
import { TopBar } from './components/TopBar';
import { TopologyCanvas } from './components/TopologyCanvas';
import { store } from './store/networkStore';

export default function App() {
  useEffect(() => {
    const api = window.pulsegrid;
    if (api) {
      void api.getSnapshot().then((s) => { if (s) store.pushSnapshot(s); });
      void api.getHistory().then((h) => { if (h?.length) store.set({ history: h, snapshot: h[h.length - 1] }); });
      void api.getAnomalies().then((a) => { if (a) store.set({ anomalies: a }); });
      void api.getCaptureInfo().then((c) => store.set({ capture: c }));
      const offSnap = api.onSnapshot((snap) => store.pushSnapshot(snap));
      const offAnom = api.onAnomaly((a) => store.pushAnomaly(a));
      return () => { offSnap(); offAnom(); };
    }
    // Browser preview mode: gentle demo telemetry if Electron bridge is absent
    const id = setInterval(() => {
      const t = Date.now();
      const devices = [
        { id: 'gw', ip: '192.168.1.1', mac: 'AA:BB:CC:DD:EE:01', vendor: 'Ubiquiti', hostname: 'gateway', kind: 'gateway' as const, isLocal: false, isGateway: true, firstSeen: t, lastSeen: t, state: 'reachable' as const, txRate: 40000, rxRate: 120000, totalTx: 0, totalRx: 0, connections: [], ports: [], confidence: 1, subnet: '192.168.1.0/24' },
        { id: 'me', ip: '192.168.1.24', mac: 'AA:BB:CC:DD:EE:02', vendor: 'Intel', hostname: 'workstation', kind: 'computer' as const, isLocal: true, isGateway: false, firstSeen: t, lastSeen: t, state: 'online' as const, txRate: 30000 + Math.random() * 20000, rxRate: 90000 + Math.random() * 60000, totalTx: 0, totalRx: 0, connections: [], ports: [3000, 5173], confidence: 1, subnet: '192.168.1.0/24' },
        { id: 'nas', ip: '192.168.1.50', mac: 'AA:BB:CC:DD:EE:03', vendor: 'Intel', hostname: 'nas', kind: 'server' as const, isLocal: false, isGateway: false, firstSeen: t, lastSeen: t, state: 'reachable' as const, txRate: 80000, rxRate: 20000, totalTx: 0, totalRx: 0, connections: [], ports: [445, 5000], confidence: 1, subnet: '192.168.1.0/24' },
        { id: 'phone', ip: '192.168.1.63', mac: 'AA:BB:CC:DD:EE:04', vendor: 'Apple', hostname: 'iphone', kind: 'phone' as const, isLocal: false, isGateway: false, firstSeen: t, lastSeen: t, state: 'reachable' as const, txRate: 5000, rxRate: 15000, totalTx: 0, totalRx: 0, connections: [], ports: [], confidence: 0.9, subnet: '192.168.1.0/24' },
        { id: 'iot', ip: '192.168.1.88', mac: 'AA:BB:CC:DD:EE:05', vendor: 'Philips Hue', hostname: 'hue-bridge', kind: 'iot' as const, isLocal: false, isGateway: false, firstSeen: t, lastSeen: t, state: 'reachable' as const, txRate: 1200, rxRate: 800, totalTx: 0, totalRx: 0, connections: [], ports: [80], confidence: 0.9, subnet: '192.168.1.0/24' },
      ];
      const edges = [
        { id: 'e1', source: 'gw', target: 'me', protocol: 'tcp' as const, rate: 120000, active: true, lastActive: t },
        { id: 'e2', source: 'gw', target: 'nas', protocol: 'tcp' as const, rate: 90000, active: true, lastActive: t },
        { id: 'e3', source: 'gw', target: 'phone', protocol: 'dns' as const, rate: 18000, active: true, lastActive: t },
        { id: 'e4', source: 'gw', target: 'iot', protocol: 'mdns' as const, rate: 2000, active: true, lastActive: t },
      ];
      store.pushSnapshot({
        devices, edges, interfaces: [],
        totals: { rxRate: 230000, txRate: 155000, deviceCount: devices.length, edgeCount: edges.length },
        timestamp: t,
      });
    }, 1500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (media?.matches) store.set({ reducedMotion: true });
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        store.set({ paletteOpen: !store.state.paletteOpen });
      } else if (e.key === 'Escape') {
        if (store.state.paletteOpen) store.set({ paletteOpen: false });
        else if (store.state.inspectorOpen) store.select(null, false);
        else if (store.state.railOpen) store.set({ railOpen: false });
      } else if (!e.ctrlKey && !e.metaKey && e.target instanceof HTMLInputElement === false) {
        const k = e.key.toLowerCase();
        if (k === 'r') store.set({ replayIndex: store.state.replayIndex === null ? Math.max(0, store.state.history.length - 60) : null });
        if (k === 'f') store.set({ focusMode: !store.state.focusMode });
        if (k === 'd') store.set({ dockOpen: !store.state.dockOpen });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="relative w-full h-full bg-void text-ink overflow-hidden">
      <BackgroundField />
      <TopologyCanvas />
      <TopBar />
      <SpectrumDock />
      <DeviceInspector />
      <AnomalyRail />
      <ReplayBar />
      <CommandPalette />
      <HudFrame />
      <BootSequence />
    </div>
  );
}
