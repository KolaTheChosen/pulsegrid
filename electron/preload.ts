import { contextBridge, ipcRenderer } from 'electron';
import type { Anomaly, CaptureInfo, TopologySnapshot } from './engine/types';

const api = {
  getSnapshot: () => ipcRenderer.invoke('net:getSnapshot') as Promise<TopologySnapshot | null>,
  getHistory: () => ipcRenderer.invoke('net:getHistory') as Promise<TopologySnapshot[]>,
  getAnomalies: () => ipcRenderer.invoke('net:getAnomalies') as Promise<Anomaly[]>,
  getCaptureInfo: () => ipcRenderer.invoke('net:getCaptureInfo') as Promise<CaptureInfo | null>,
  acknowledgeAnomaly: (id: string) => ipcRenderer.invoke('net:acknowledgeAnomaly', id),
  renameDevice: (id: string, alias: string) => ipcRenderer.invoke('net:renameDevice', id, alias),
  pinDevice: (id: string, pinned: boolean) => ipcRenderer.invoke('net:pinDevice', id, pinned),
  ping: (ip: string) => ipcRenderer.invoke('net:ping', ip) as Promise<{ ok: boolean; ms: number | null; output: string }>,
  scanPorts: (ip: string, ports: number[]) => ipcRenderer.invoke('net:scanPorts', ip, ports) as Promise<number[]>,
  exportTopology: (json: string) => ipcRenderer.invoke('net:exportTopology', json) as Promise<boolean>,
  onSnapshot: (cb: (snap: TopologySnapshot) => void) => {
    ipcRenderer.on('net:snapshot', (_e, snap) => cb(snap));
    return () => ipcRenderer.removeAllListeners('net:snapshot');
  },
  onAnomaly: (cb: (a: Anomaly) => void) => {
    ipcRenderer.on('net:anomaly', (_e, a) => cb(a));
    return () => ipcRenderer.removeAllListeners('net:anomaly');
  },
  minimize: () => ipcRenderer.invoke('win:minimize'),
  maximize: () => ipcRenderer.invoke('win:maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  openExternal: (url: string) => ipcRenderer.invoke('sys:openExternal', url),
};

contextBridge.exposeInMainWorld('pulsegrid', api);
export type PulseGridApi = typeof api;
