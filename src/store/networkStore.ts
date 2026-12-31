import { useSyncExternalStore } from 'react';
import type { Anomaly, CaptureInfo, TopologySnapshot } from '../types';

export interface AppState {
  snapshot: TopologySnapshot | null;
  history: TopologySnapshot[];
  anomalies: Anomaly[];
  capture: CaptureInfo | null;
  selectedId: string | null;
  hoveredId: string | null;
  focusId: string | null;
  replayIndex: number | null;
  dockOpen: boolean;
  paletteOpen: boolean;
  inspectorOpen: boolean;
  railOpen: boolean;
  reducedMotion: boolean;
  bootDone: boolean;
  focusMode: boolean;
  toast: Anomaly | null;
}

const initial: AppState = {
  snapshot: null,
  history: [],
  anomalies: [],
  capture: null,
  selectedId: null,
  hoveredId: null,
  focusId: null,
  replayIndex: null,
  dockOpen: true,
  paletteOpen: false,
  inspectorOpen: false,
  railOpen: false,
  reducedMotion: false,
  bootDone: false,
  focusMode: false,
  toast: null,
};

type Listener = () => void;

class NetworkStore {
  state: AppState = { ...initial };
  private listeners = new Set<Listener>();

  subscribe = (cb: Listener) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  getState = () => this.state;

  set = (patch: Partial<AppState>) => {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  };

  pushSnapshot = (snap: TopologySnapshot) => {
    const history = [...this.state.history, snap];
    if (history.length > 900) history.shift();
    this.state = { ...this.state, snapshot: snap, history };
    this.listeners.forEach((l) => l());
  };

  pushAnomaly = (a: Anomaly) => {
    this.state = {
      ...this.state,
      anomalies: [a, ...this.state.anomalies].slice(0, 200),
      toast: a,
    };
    this.listeners.forEach((l) => l());
  };

  select = (id: string | null, focus = false) => {
    this.set({
      selectedId: id,
      inspectorOpen: !!id,
      focusId: focus ? id : this.state.focusId,
    });
  };

  focus = (id: string | null) => this.set({ focusId: id });
  resetCamera = () => this.set({ focusId: null });
}

export const store = new NetworkStore();

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.state), () => selector(store.state));
}
