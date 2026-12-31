import type { DeviceKind, Protocol } from '../types';

export function formatBytes(bytes: number, decimals = 1): string {
  if (!isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : decimals)} ${units[i]}`;
}

export function formatRate(bytesPerSec: number): string {
  if (!isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const PROTOCOL_COLOR: Record<Protocol, string> = {
  tcp: '#3DE2FF',
  udp: '#FFB84D',
  dns: '#A6FF6B',
  mdns: '#B98BFF',
  other: '#7F93B0',
};

export const PROTOCOL_LABEL: Record<Protocol, string> = {
  tcp: 'TCP', udp: 'UDP', dns: 'DNS', mdns: 'mDNS', other: 'OTHER',
};

export const KIND_LABEL: Record<DeviceKind, string> = {
  gateway: 'Gateway',
  router: 'Router / AP',
  computer: 'Workstation',
  server: 'Server',
  phone: 'Phone',
  tablet: 'Tablet',
  camera: 'Camera',
  printer: 'Printer',
  iot: 'IoT Device',
  media: 'Media / Console',
  unknown: 'Unknown Device',
};

export const KIND_COLOR: Record<DeviceKind, string> = {
  gateway: '#3DE2FF',
  router: '#53C8FF',
  computer: '#9FD4FF',
  server: '#A6FF6B',
  phone: '#C6B1FF',
  tablet: '#B98BFF',
  camera: '#FFB84D',
  printer: '#8FA8C8',
  iot: '#FF8FA8',
  media: '#FFD36B',
  unknown: '#73849C',
};

export function deviceLabel(d: { alias?: string; hostname?: string | null; ip: string }): string {
  return d.alias || d.hostname || d.ip;
}
