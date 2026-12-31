import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron';
import path from 'path';
import net from 'net';
import { execFile } from 'child_process';
import { DiscoveryEngine } from './engine/discovery';
import type { Anomaly, CaptureInfo, TopologySnapshot } from './engine/types';

let win: BrowserWindow | null = null;
let engine: DiscoveryEngine | null = null;

const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5178';
const VALID_IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function createWindow() {
  const work = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.max(1040, Math.min(1480, work.width - 32));
  const height = Math.max(680, Math.min(920, work.height - 32));
  win = new BrowserWindow({
    width,
    height,
    minWidth: 1040,
    minHeight: 680,
    x: Math.round((work.width - width) / 2),
    y: Math.round((work.height - height) / 2),
    frame: false,
    backgroundColor: '#06080E',
    show: false,
    title: 'PULSEGRID',
    icon: path.join(__dirname, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) console.error(`[renderer] ${message} (${sourceId}:${line})`);
  });

  if (process.env.PULSEGRID_DEV === '1') {
    void win.loadURL(DEV_URL);
    win.webContents.on('did-fail-load', () => {
      if (win && !win.isDestroyed()) void win.loadFile(path.join(__dirname, '../../dist/index.html'));
    });
  } else {
    void win.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

function registerIpc() {
  ipcMain.handle('net:getSnapshot', (): TopologySnapshot | null => engine?.getCurrentSnapshot() || null);
  ipcMain.handle('net:getHistory', (): TopologySnapshot[] => engine?.getHistory() || []);
  ipcMain.handle('net:getAnomalies', (): Anomaly[] => engine?.getAnomalies() || []);
  ipcMain.handle('net:getCaptureInfo', (): CaptureInfo | null => engine?.getCaptureInfo() || null);

  ipcMain.handle('net:acknowledgeAnomaly', (_e, id: unknown) => {
    if (typeof id === 'string') engine?.acknowledgeAnomaly(id);
  });
  ipcMain.handle('net:renameDevice', (_e, id: unknown, alias: unknown) => {
    if (typeof id === 'string' && typeof alias === 'string') engine?.renameDevice(id, alias);
  });
  ipcMain.handle('net:pinDevice', (_e, id: unknown, pinned: unknown) => {
    if (typeof id === 'string' && typeof pinned === 'boolean') engine?.pinDevice(id, pinned);
  });

  ipcMain.handle('net:ping', (_e, ip: unknown): Promise<{ ok: boolean; ms: number | null; output: string }> => {
    return new Promise((resolve) => {
      if (typeof ip !== 'string' || !VALID_IPV4.test(ip)) {
        return resolve({ ok: false, ms: null, output: 'Invalid IPv4 address' });
      }
      const args = process.platform === 'win32'
        ? ['-n', '1', '-w', '1000', ip]
        : ['-c', '1', '-W', '1', ip];
      execFile('ping', args, { windowsHide: true, timeout: 3000 }, (err, stdout) => {
        const m = stdout.match(/(?:time[=<]|Average = )(\d+(?:\.\d+)?)\s*ms/i);
        resolve({ ok: !err, ms: m ? parseFloat(m[1]) : null, output: stdout.trim().slice(0, 500) });
      });
    });
  });

  ipcMain.handle('net:scanPorts', (_e, ip: unknown, ports: unknown): Promise<number[]> => {
    return new Promise((resolve) => {
      if (typeof ip !== 'string' || !VALID_IPV4.test(ip) || !Array.isArray(ports)) return resolve([]);
      const list = ports.filter((p): p is number => typeof p === 'number' && p > 0 && p < 65536).slice(0, 40);
      const open: number[] = [];
      let idx = 0;
      const worker = () => {
        if (idx >= list.length) return resolve(open.sort((a, b) => a - b));
        const port = list[idx++];
        const sock = net.createConnection({ host: ip, port, timeout: 350 });
        const done = () => { sock.destroy(); worker(); };
        sock.setTimeout(350);
        sock.on('connect', () => { open.push(port); done(); });
        sock.on('timeout', done);
        sock.on('error', done);
      };
      for (let i = 0; i < 12; i++) worker();
    });
  });

  ipcMain.handle('net:exportTopology', async (_e, json: unknown) => {
    if (!win || typeof json !== 'string') return false;
    const result = await dialog.showSaveDialog(win, {
      title: 'Export Topology Snapshot',
      defaultPath: `pulsegrid-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    try {
      require('fs').writeFileSync(result.filePath, json, 'utf8');
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('sys:openExternal', (_e, url: unknown) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) void shell.openExternal(url);
  });

  ipcMain.handle('win:minimize', () => win?.minimize());
  ipcMain.handle('win:maximize', () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize(); else win.maximize();
  });
  ipcMain.handle('win:close', () => win?.close());
}

app.whenReady().then(() => {
  registerIpc();
  engine = new DiscoveryEngine(app.getPath('userData'));
  engine.on('snapshot', (snap: TopologySnapshot) => {
    win?.webContents.send('net:snapshot', snap);
  });
  engine.on('anomaly', (anomaly: Anomaly) => {
    win?.webContents.send('net:anomaly', anomaly);
  });
  engine.start();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  engine?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
