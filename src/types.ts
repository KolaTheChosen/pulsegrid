export type DeviceKind =
  | 'gateway' | 'router' | 'computer' | 'server' | 'phone'
  | 'tablet' | 'camera' | 'printer' | 'iot' | 'media' | 'unknown';

export type Protocol = 'tcp' | 'udp' | 'dns' | 'mdns' | 'other';

export interface Connection {
  localIp: string;
  localPort: number;
  remoteIp: string;
  remotePort: number;
  protocol: 'tcp' | 'udp';
  state: string;
  process?: string;
  pid?: number;
}

export interface Device {
  id: string;
  ip: string;
  mac: string;
  vendor: string;
  hostname: string | null;
  kind: DeviceKind;
  isLocal: boolean;
  isGateway: boolean;
  firstSeen: number;
  lastSeen: number;
  state: 'reachable' | 'stale' | 'online' | 'unknown';
  txRate: number;
  rxRate: number;
  totalTx: number;
  totalRx: number;
  connections: Connection[];
  ports: number[];
  alias?: string;
  pinned?: boolean;
  confidence: number;
  subnet: string;
  interfaceName?: string;
  virtual?: boolean;
}

export interface Edge {
  id: string;
  source: string;
  target: string;
  protocol: Protocol;
  rate: number;
  active: boolean;
  lastActive: number;
}

export interface InterfaceInfo {
  name: string;
  description: string;
  mac: string;
  linkSpeedMbps: number;
  status: string;
  rxBytes: number;
  txBytes: number;
  rxRate: number;
  txRate: number;
}

export interface Anomaly {
  id: string;
  kind: 'new-device' | 'bandwidth-spike' | 'new-port' | 'external-link' | 'device-left';
  severity: 'info' | 'warn' | 'critical';
  title: string;
  detail: string;
  deviceId?: string;
  timestamp: number;
  acknowledged?: boolean;
}

export interface TopologySnapshot {
  devices: Device[];
  edges: Edge[];
  interfaces: InterfaceInfo[];
  totals: { rxRate: number; txRate: number; deviceCount: number; edgeCount: number };
  timestamp: number;
}

export interface CaptureInfo {
  mode: 'os-counters' | 'enhanced';
  npcapInstalled: boolean;
  platform: string;
  admin: boolean;
  note: string;
}

export interface PulseGridApi {
  getSnapshot: () => Promise<TopologySnapshot | null>;
  getHistory: () => Promise<TopologySnapshot[]>;
  getAnomalies: () => Promise<Anomaly[]>;
  getCaptureInfo: () => Promise<CaptureInfo | null>;
  acknowledgeAnomaly: (id: string) => Promise<void>;
  renameDevice: (id: string, alias: string) => Promise<void>;
  pinDevice: (id: string, pinned: boolean) => Promise<void>;
  ping: (ip: string) => Promise<{ ok: boolean; ms: number | null; output: string }>;
  scanPorts: (ip: string, ports: number[]) => Promise<number[]>;
  exportTopology: (json: string) => Promise<boolean>;
  onSnapshot: (cb: (snap: TopologySnapshot) => void) => () => void;
  onAnomaly: (cb: (a: Anomaly) => void) => () => void;
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  close: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
}

declare global {
  interface Window {
    pulsegrid?: PulseGridApi;
  }
}
