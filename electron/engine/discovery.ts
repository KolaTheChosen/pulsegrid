import os from 'os';
import fs from 'fs';
import path from 'path';
import dns from 'dns';
import { EventEmitter } from 'events';
import { execFile } from 'child_process';
import si from 'systeminformation';
import { asArray, psJson } from './powershell';
import { discoverMdns } from './mdns';
import { lookupVendor, normalizeMac } from './oui';
import type {
  Anomaly, CaptureInfo, Connection, Device, DeviceKind, Edge,
  InterfaceInfo, Protocol, TopologySnapshot,
} from './types';

const PS_NEIGHBORS = `Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -and $_.LinkLayerAddress -and $_.LinkLayerAddress -ne 'FF-FF-FF-FF-FF-FF' -and $_.LinkLayerAddress -notlike '*00-00-00-00*' } | Select-Object @{n='ip';e={$_.IPAddress}}, @{n='mac';e={$_.LinkLayerAddress}}, @{n='state';e={$_.State.ToString()}}, @{n='iface';e={$_.InterfaceIndex}} | ConvertTo-Json -Compress -Depth 3`;

const PS_ADAPTERS = `Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { $s = Get-NetAdapterStatistics -Name $_.Name -ErrorAction SilentlyContinue; if ($s) { [pscustomobject]@{ name=$_.Name; description=$_.InterfaceDescription; mac=$_.MacAddress; linkSpeed=$_.LinkSpeed; status=$_.Status.ToString(); rxBytes=[double]$s.ReceivedBytes; txBytes=[double]$s.SentBytes; ifaceIndex=$_.ifIndex } } } | ConvertTo-Json -Compress -Depth 3`;

const PS_TCP = `Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $_.RemoteAddress -and $_.RemoteAddress -notin @('0.0.0.0','::','127.0.0.1','::1') } | Select-Object @{n='localIp';e={$_.LocalAddress}}, @{n='localPort';e={$_.LocalPort}}, @{n='remoteIp';e={$_.RemoteAddress}}, @{n='remotePort';e={$_.RemotePort}}, @{n='state';e={$_.State.ToString()}}, @{n='pid';e={$_.OwningProcess}} | ConvertTo-Json -Compress -Depth 3`;

const PS_UDP = `Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -notin @('0.0.0.0','::') } | Select-Object @{n='localIp';e={$_.LocalAddress}}, @{n='localPort';e={$_.LocalPort}}, @{n='pid';e={$_.OwningProcess}} | ConvertTo-Json -Compress -Depth 3`;

const PS_PROCESSES = `Get-Process -ErrorAction SilentlyContinue | Select-Object @{n='pid';e={$_.Id}}, @{n='name';e={$_.ProcessName}} | ConvertTo-Json -Compress -Depth 2`;

const PS_LOCALIPS = `Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object @{n='ip';e={$_.IPAddress}}, @{n='prefix';e={$_.PrefixLength}}, @{n='iface';e={$_.InterfaceIndex}} | ConvertTo-Json -Compress -Depth 3`;

const PS_GATEWAY = `Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Select-Object @{n='nextHop';e={$_.NextHop}}, @{n='iface';e={$_.InterfaceIndex}} | ConvertTo-Json -Compress -Depth 3`;

interface RawNeighbor { ip: string; mac: string; state: string; iface: number }
interface RawAdapter {
  name: string; description: string; mac: string; linkSpeed: string;
  status: string; rxBytes: number; txBytes: number; ifaceIndex: number;
}
interface RawTcp {
  localIp: string; localPort: number; remoteIp: string;
  remotePort: number; state: string; pid: number;
}
interface RawUdp { localIp: string; localPort: number; pid: number }
interface RawProcess { pid: number; name: string }
interface RawLocalIp { ip: string; prefix: number; iface: number }
interface RawRoute { nextHop: string; iface: number }

function parseLinkSpeed(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw || '');
  const n = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (!isFinite(n)) return 0;
  if (/gbs|gbps|g\b/i.test(s)) return Math.round(n * 1000);
  return Math.round(n);
}

function isRfc1918(ip: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

function isPrivateIp(ip: string): boolean {
  // Exclude loopback (127/8) and APIPA/link-local (169.254/16) noise.
  return isRfc1918(ip) || /^100\.64\./.test(ip);
}

function inferKind(d: Device): DeviceKind {
  if (d.isGateway) return 'gateway';
  const sig = `${d.vendor} ${d.hostname || ''}`.toLowerCase();
  if (/raspberry|arduino|esp32|espressif|zigbee|hue|iot|sensor|nest|echo|alexa|roku|chromecast|homepod|homekit/.test(sig)) return 'iot';
  if (/camera|axis|hikvision|dahua|reolink|unifi.*cam|ring/.test(sig)) return 'camera';
  if (/printer|epson|canon|brother|hp.*print|xerox/.test(sig)) return 'printer';
  if (/iphone|android|pixel|oneplus|galaxy|phone/.test(sig)) return 'phone';
  if (/ipad|tablet/.test(sig)) return 'tablet';
  if (/roku|sonos|smart.?tv|vizio|lg|tv|xbox|playstation|nintendo/.test(sig)) return 'media';
  if (/cisco|ubiquiti|netgear|tp-link|asus|linksys|meraki|router|switch|ap-/.test(sig)) return 'router';
  if (d.ports.some((p) => [22, 80, 443, 3000, 3306, 5000, 5173, 5432, 6379, 8080, 8443, 9000].includes(p))) return 'server';
  if (/apple|macbook|imac|dell|lenovo|\bhp\b|microsoft|intel|vmware|virtualbox|asus|msi|amd|intel/.test(sig)) return 'computer';
  return 'unknown';
}

function classifyPort(port: number): Protocol {
  if (port === 5353) return 'mdns';
  if (port === 53 || port === 67 || port === 68) return 'dns';
  return 'tcp';
}

export class DiscoveryEngine extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private mdnsTimer: NodeJS.Timeout | null = null;
  private running = false;
  private bootedAt = Date.now();
  private pollMs = 1500;

  private devices = new Map<string, Device>();
  private edges: Edge[] = [];
  private interfaces: InterfaceInfo[] = [];
  private prevAdapterBytes = new Map<string, { rx: number; tx: number; at: number }>();
  private hostnames = new Map<string, string>();
  private reverseDnsCache = new Map<string, string | null>();
  private anomalies: Anomaly[] = [];
  private seenPorts = new Set<string>();
  private seenPublicIps = new Set<string>();
  private rateHistory: number[] = [];
  private history: TopologySnapshot[] = [];
  private snapshotPath: string;
  private snapshotCount = 0;
  private knownMacs = new Set<string>();
  private gatewayIp = '';
  private subnet = '';
  private localMacs = new Set<string>();
  private localIps = new Set<string>();
  private captureInfo: CaptureInfo;

  constructor(userDataDir: string) {
    super();
    this.snapshotPath = path.join(userDataDir, 'snapshots.jsonl');
    const npcapInstalled = fs.existsSync('C:\\Windows\\System32\\Npcap\\wpcap.dll') ||
      fs.existsSync('C:\\Windows\\System32\\wpcap.dll');
    this.captureInfo = {
      mode: 'os-counters',
      npcapInstalled,
      platform: os.platform(),
      admin: this.isAdmin(),
      note: npcapInstalled
        ? 'OS interface counters + active flow correlation (Npcap detected)'
        : 'OS interface counters + active flow correlation (no driver required)',
    };
    this.loadPersistedSnapshots();
  }

  private isAdmin(): boolean {
    if (process.platform !== 'win32') return process.getuid?.() === 0;
    try {
      execFile('net', ['session'], { windowsHide: true }, (err) => {
        void err;
      });
      // Avoid spawning a shell for admin checks; Windows net session check is best-effort.
      return false;
    } catch {
      return false;
    }
  }

  getCaptureInfo(): CaptureInfo {
    return this.captureInfo;
  }

  getAnomalies(): Anomaly[] {
    return this.anomalies;
  }

  getHistory(): TopologySnapshot[] {
    return this.history;
  }

  getCurrentSnapshot(): TopologySnapshot | null {
    return this.history.length ? this.history[this.history.length - 1] : null;
  }

  acknowledgeAnomaly(id: string) {
    const a = this.anomalies.find((x) => x.id === id);
    if (a) a.acknowledged = true;
  }

  renameDevice(id: string, alias: string) {
    const d = this.devices.get(id);
    if (d) {
      d.alias = alias.trim().slice(0, 40) || undefined;
      this.emitSnapshot();
    }
  }

  pinDevice(id: string, pinned: boolean) {
    const d = this.devices.get(id);
    if (d) {
      d.pinned = pinned;
      this.emitSnapshot();
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.mdnsTimer = setInterval(() => void this.runMdns(), 30_000);
    void this.runMdns();
  }

  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    if (this.mdnsTimer) clearInterval(this.mdnsTimer);
    this.timer = null;
    this.mdnsTimer = null;
  }

  private loadPersistedSnapshots() {
    try {
      if (!fs.existsSync(this.snapshotPath)) return;
      const lines = fs.readFileSync(this.snapshotPath, 'utf8').trim().split('\n');
      const cutoff = Date.now() - 15 * 60_000;
      for (const line of lines.slice(-400)) {
        try {
          const snap = JSON.parse(line) as TopologySnapshot;
          if (!snap || !Array.isArray(snap.devices) || !snap.timestamp || snap.timestamp < cutoff) continue;
          const devices = snap.devices.filter((d) => isPrivateIp(d.ip));
          const ids = new Set(devices.map((d) => d.id));
          const edges = (snap.edges || []).filter((e) => ids.has(e.source) && ids.has(e.target));
          this.history.push({ ...snap, devices, edges });
        } catch { /* ignore corrupt line */ }
      }
      if (this.history.length) {
        const last = this.history[this.history.length - 1];
        for (const d of last.devices) {
          this.devices.set(d.id, d);
          if (d.mac) this.knownMacs.add(d.mac);
        }
      }
    } catch { /* ignore */ }
  }

  private appendSnapshot(snap: TopologySnapshot) {
    try {
      fs.appendFileSync(this.snapshotPath, JSON.stringify(snap) + '\n');
      const stat = fs.statSync(this.snapshotPath);
      if (stat.size > 6_000_000) {
        const lines = fs.readFileSync(this.snapshotPath, 'utf8').trim().split('\n');
        fs.writeFileSync(this.snapshotPath, lines.slice(-500).join('\n') + '\n');
      }
    } catch { /* ignore */ }
  }

  private async runMdns() {
    try {
      const records = await discoverMdns(650);
      for (const r of records) {
        if (r.hostname && isPrivateIp(r.ip)) this.hostnames.set(r.ip, r.hostname);
      }
    } catch { /* ignore */ }
  }

  private async resolveReverseDns(ip: string) {
    if (this.reverseDnsCache.has(ip)) return;
    this.reverseDnsCache.set(ip, null);
    try {
      const names = await Promise.race([
        new Promise<string[]>((resolve, reject) => dns.reverse(ip, (e, n) => e ? reject(e) : resolve(n))),
        new Promise<string[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 900)),
      ]);
      if (names?.[0]) this.hostnames.set(ip, names[0].split('.')[0]);
    } catch { /* ignore */ }
  }

  private async collectWindows() {
    const [neighbors, adapters, tcp, udp, processes, localIps, routes] = await Promise.all([
      psJson<RawNeighbor | RawNeighbor[]>(PS_NEIGHBORS),
      psJson<RawAdapter | RawAdapter[]>(PS_ADAPTERS),
      psJson<RawTcp | RawTcp[]>(PS_TCP, 12000),
      psJson<RawUdp | RawUdp[]>(PS_UDP),
      psJson<RawProcess | RawProcess[]>(PS_PROCESSES),
      psJson<RawLocalIp | RawLocalIp[]>(PS_LOCALIPS),
      psJson<RawRoute | RawRoute[]>(PS_GATEWAY),
    ]);
    return {
      neighbors: asArray(neighbors),
      adapters: asArray(adapters),
      tcp: asArray(tcp),
      udp: asArray(udp),
      processes: asArray(processes),
      localIps: asArray(localIps),
      routes: asArray(routes),
    };
  }

  private async collectFallback() {
    const [ifaces, stats] = await Promise.all([
      si.networkInterfaces(),
      si.networkStats(),
    ]);
    const active = (Array.isArray(ifaces) ? ifaces : [ifaces])
      .filter((i) => i && i.iface !== 'lo' && i.ip4)
      .map((i) => ({
        name: i.iface,
        description: i.ifaceName || i.iface,
        mac: i.mac || '',
        linkSpeed: `${i.speed || 0} Mbps`,
        status: 'Up',
        rxBytes: 0,
        txBytes: 0,
        ifaceIndex: 0,
      })) as RawAdapter[];

    const netStats = Array.isArray(stats) ? stats : [stats];
    ifaces.forEach((i, idx) => {
      const s = netStats.find((x) => x.iface === i.iface);
      if (s && active[idx]) {
        active[idx].rxBytes = s.rx_bytes;
        active[idx].txBytes = s.tx_bytes;
      }
    });

    let neighbors: RawNeighbor[] = [];
    await new Promise<void>((resolve) => {
      execFile('arp', ['-a'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
        if (!err) {
          for (const line of stdout.split(/\r?\n/)) {
            const m = line.match(/\((\d+\.\d+\.\d+\.\d+)\)\s+at\s+([0-9a-f:-]{11,17})/i);
            if (m) neighbors.push({ ip: m[1], mac: normalizeMac(m[2]), state: 'Reachable', iface: 0 });
          }
        }
        resolve();
      });
    });

    return {
      neighbors,
      adapters: active,
      tcp: [] as RawTcp[],
      udp: [] as RawUdp[],
      processes: [] as RawProcess[],
      localIps: active.map((a, i) => ({ ip: (ifaces as any[])[i]?.ip4 || '', prefix: 24, iface: i })),
      routes: [] as RawRoute[],
    };
  }

  private addAnomaly(a: Omit<Anomaly, 'id' | 'timestamp'>) {
    const id = `${a.kind}-${a.deviceId || 'global'}-${Date.now()}`;
    this.anomalies.unshift({ ...a, id, timestamp: Date.now() });
    if (this.anomalies.length > 200) this.anomalies.length = 200;
    this.emit('anomaly', this.anomalies[0]);
  }

  private async tick() {
    if (!this.running) return;
    try {
      const raw = process.platform === 'win32'
        ? await this.collectWindows()
        : await this.collectFallback();

      const now = Date.now();
      const isFirstPass = this.devices.size === 0;

      // Interfaces & exact byte-rate deltas
      const ifaceInfos: InterfaceInfo[] = [];
      let totalRxRate = 0;
      let totalTxRate = 0;
      for (const a of raw.adapters) {
        const prev = this.prevAdapterBytes.get(a.name);
        let rxRate = 0;
        let txRate = 0;
        if (prev) {
          const dt = Math.max(0.25, (now - prev.at) / 1000);
          rxRate = Math.max(0, (a.rxBytes - prev.rx) / dt);
          txRate = Math.max(0, (a.txBytes - prev.tx) / dt);
        }
        this.prevAdapterBytes.set(a.name, { rx: a.rxBytes, tx: a.txBytes, at: now });
        totalRxRate += rxRate;
        totalTxRate += txRate;
        ifaceInfos.push({
          name: a.name,
          description: a.description,
          mac: normalizeMac(a.mac),
          linkSpeedMbps: parseLinkSpeed(a.linkSpeed),
          status: a.status,
          rxBytes: a.rxBytes,
          txBytes: a.txBytes,
          rxRate,
          txRate,
        });
      }
      this.interfaces = ifaceInfos;
      this.localMacs = new Set(ifaceInfos.map((i) => i.mac).filter(Boolean));
      this.localIps = new Set(raw.localIps.map((i) => i.ip).filter(Boolean));

      const primaryLocal = raw.localIps.find((i) => isRfc1918(i.ip)) || raw.localIps.find((i) => isPrivateIp(i.ip)) || raw.localIps[0];
      this.subnet = primaryLocal
        ? `${primaryLocal.ip.split('.').slice(0, 3).join('.')}.0/${primaryLocal.prefix || 24}`
        : '0.0.0.0/0';
      const route = raw.routes.find((r) => isPrivateIp(r.nextHop));
      this.gatewayIp = route?.nextHop || '';

      const procMap = new Map(raw.processes.map((p) => [p.pid, p.name]));
      const connections: Connection[] = raw.tcp.map((c) => ({
        localIp: c.localIp,
        localPort: Number(c.localPort),
        remoteIp: c.remoteIp,
        remotePort: Number(c.remotePort),
        protocol: 'tcp',
        state: c.state,
        pid: c.pid,
        process: procMap.get(c.pid),
      }));
      for (const u of raw.udp) {
        connections.push({
          localIp: u.localIp,
          localPort: Number(u.localPort),
          remoteIp: '',
          remotePort: 0,
          protocol: 'udp',
          state: 'Listen',
          pid: u.pid,
          process: procMap.get(u.pid),
        });
      }

      // Build/update device records
      const activeIds = new Set<string>();
      const neighborByIp = new Map<string, RawNeighbor>();
      for (const n of raw.neighbors) {
        if (!isPrivateIp(n.ip)) continue;
        const cur = neighborByIp.get(n.ip);
        const reachable = /reachable|fresh/i.test(n.state);
        if (!cur || (reachable && !/reachable|fresh/i.test(cur.state))) neighborByIp.set(n.ip, n);
      }

      const putDevice = (ip: string, macRaw: string, state: Device['state']) => {
        if (!isPrivateIp(ip)) return null;
        const mac = normalizeMac(macRaw);
        const id = mac || `ip:${ip}`;
        activeIds.add(id);
        let d = this.devices.get(id);
        if (!d) {
          const isNew = !isFirstPass && mac && !this.knownMacs.has(mac);
          d = {
            id,
            ip,
            mac: mac || '—',
            vendor: mac ? lookupVendor(mac) : 'Unresolved OUI',
            hostname: this.hostnames.get(ip) || null,
            kind: 'unknown',
            isLocal: this.localMacs.has(mac) || this.localIps.has(ip),
            isGateway: ip === this.gatewayIp,
            firstSeen: now,
            lastSeen: now,
            state,
            txRate: 0, rxRate: 0, totalTx: 0, totalRx: 0,
            connections: [], ports: [],
            confidence: mac ? 0.9 : 0.5,
            subnet: this.subnet,
          };
          this.devices.set(id, d);
          if (mac) this.knownMacs.add(mac);
          if (isNew && !d.isLocal) {
            this.addAnomaly({
              kind: 'new-device',
              severity: 'warn',
              title: 'New device on network',
              detail: `${d.vendor} · ${d.ip}${d.hostname ? ` · ${d.hostname}` : ''}`,
              deviceId: id,
            });
          }
          if (!this.hostnames.has(ip) && !d.isLocal) void this.resolveReverseDns(ip);
        } else {
          d.ip = ip;
          d.lastSeen = now;
          d.state = state;
          d.isGateway = ip === this.gatewayIp;
          d.isLocal = this.localMacs.has(mac) || this.localIps.has(ip);
        }
        return d;
      };

      for (const n of neighborByIp.values()) {
        putDevice(n.ip, n.mac, /reachable|fresh/i.test(n.state) ? 'reachable' : 'stale');
      }
      for (const ip of this.localIps) {
        const lip = raw.localIps.find((l) => l.ip === ip);
        const adapter = raw.adapters.find((a) => a.ifaceIndex === lip?.iface);
        const localMac = normalizeMac(adapter?.mac || neighborByIp.get(ip)?.mac || '');
        if (neighborByIp.has(ip) && localMac) {
          neighborByIp.get(ip)!.mac = localMac;
        }
        putDevice(ip, localMac, 'online');
      }
      if (this.gatewayIp) putDevice(this.gatewayIp, neighborByIp.get(this.gatewayIp)?.mac || '', 'reachable');

      // Attach connections & ports
      const edgeMap = new Map<string, Edge>();
      const localDevice = Array.from(this.devices.values()).find((d) => d.isLocal);
      for (const c of connections) {
        const target = neighborByIp.get(c.remoteIp);
        if (target) {
          const d = putDevice(c.remoteIp, target.mac, 'reachable');
          if (d && localDevice) {
            d.connections.push(c);
            const eid = `${localDevice.id}->${d.id}:${c.protocol}`;
            edgeMap.set(eid, {
              id: eid, source: localDevice.id, target: d.id,
              protocol: c.remotePort === 53 ? 'dns' : 'tcp',
              rate: 0, active: true, lastActive: now,
            });
          }
        }
        const isLocalListen = this.localIps.has(c.localIp) && c.state === 'Listen';
        if (isLocalListen && localDevice) {
          if (!localDevice.ports.includes(c.localPort)) localDevice.ports.push(c.localPort);
          const pkey = `${c.localPort}:${c.protocol}`;
          if (!isFirstPass && !this.seenPorts.has(pkey)) {
            this.seenPorts.add(pkey);
            this.addAnomaly({
              kind: 'new-port',
              severity: 'info',
              title: 'New listening port',
              detail: `Port ${c.localPort}/${c.protocol} opened by ${c.process || 'unknown process'}`,
              deviceId: localDevice.id,
            });
          } else {
            this.seenPorts.add(pkey);
          }
        }
        if (!isPrivateIp(c.remoteIp) && c.remoteIp && localDevice) {
          if (!isFirstPass && !this.seenPublicIps.has(c.remoteIp)) {
            this.seenPublicIps.add(c.remoteIp);
            this.addAnomaly({
              kind: 'external-link',
              severity: 'info',
              title: 'External connection',
              detail: `${c.process || 'process'} → ${c.remoteIp}:${c.remotePort}`,
              deviceId: localDevice.id,
            });
          }
          this.seenPublicIps.add(c.remoteIp);
        }
      }

      // Bandwidth spike detection
      const totalRate = totalRxRate + totalTxRate;
      if (this.rateHistory.length >= 12) {
        const avg = this.rateHistory.slice(-12).reduce((a, b) => a + b, 0) / 12;
        if (avg > 200_000 && totalRate > avg * 4 && totalRate > 2_000_000) {
          this.addAnomaly({
            kind: 'bandwidth-spike',
            severity: 'warn',
            title: 'Bandwidth surge',
            detail: `${formatBytes(totalRate)}/s across active interfaces (${(totalRate / Math.max(avg, 1)).toFixed(1)}× baseline)`,
          });
        }
      }
      this.rateHistory.push(totalRate);
      if (this.rateHistory.length > 60) this.rateHistory.shift();

      // Distribute exact interface totals across estimated active flows
      const devices = Array.from(this.devices.values());
      let weightSum = 0;
      const weights = new Map<string, number>();
      for (const d of devices) {
        const w = 0.6 + d.connections.length * 2.4 + (d.isLocal ? 3 : 0) +
          (d.isGateway ? 2 : 0) + (d.state === 'reachable' ? 0.8 : 0);
        weights.set(d.id, w);
        weightSum += w;
      }
      for (const d of devices) {
        const share = weightSum ? (weights.get(d.id) || 0) / weightSum : 0;
        d.rxRate = totalRxRate * share;
        d.txRate = totalTxRate * share;
        d.totalRx += d.rxRate * (this.pollMs / 1000);
        d.totalTx += d.txRate * (this.pollMs / 1000);
        d.kind = inferKind(d);
        d.hostname = this.hostnames.get(d.ip) || d.hostname;
      }

      // Star links through gateway for LAN visibility
      const gateway = this.gatewayIp
        ? devices.find((d) => d.ip === this.gatewayIp)
        : undefined;
      if (gateway) {
        for (const d of devices) {
          if (d.id === gateway.id) continue;
          const eid = `${gateway.id}->${d.id}:lan`;
          const proto = d.connections.some((c) => c.remotePort === 53) ? 'dns' : 'tcp';
          edgeMap.set(eid, {
            id: eid, source: gateway.id, target: d.id,
            protocol: proto, rate: d.rxRate + d.txRate, active: true, lastActive: now,
          });
        }
      }
      // Direct peer links when two known LAN devices converse
      const byIp = new Map(devices.map((d) => [d.ip, d]));
      for (const c of connections) {
        const a = this.localIps.has(c.localIp) ? localDevice : byIp.get(c.localIp);
        const b = byIp.get(c.remoteIp);
        if (a && b && a.id !== b.id) {
          const eid = `${a.id}->${b.id}:${c.protocol}`;
          edgeMap.set(eid, {
            id: eid, source: a.id, target: b.id,
            protocol: classifyPort(c.remotePort),
            rate: (a.rxRate + b.rxRate) * 0.35, active: true, lastActive: now,
          });
        }
      }

      this.edges = Array.from(edgeMap.values());
      const snapshot: TopologySnapshot = {
        devices: structuredClone(devices),
        edges: structuredClone(this.edges),
        interfaces: structuredClone(this.interfaces),
        totals: {
          rxRate: totalRxRate,
          txRate: totalTxRate,
          deviceCount: devices.length,
          edgeCount: this.edges.length,
        },
        timestamp: now,
      };
      this.history.push(snapshot);
      if (this.history.length > 900) this.history.shift();
      this.snapshotCount++;
      if (this.snapshotCount % 10 === 0) this.appendSnapshot(snapshot);
      this.emitSnapshot();
    } catch {
      // A failed poll never kills the engine; try again next tick.
    }
  }

  private emitSnapshot() {
    const snap = this.getCurrentSnapshot();
    if (snap) this.emit('snapshot', snap);
  }
}

export function formatBytes(bytes: number): string {
  if (!isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
