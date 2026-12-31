import { spawn } from 'child_process';

export function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Executes a constant PowerShell script and parses its JSON output.
 * Scripts are developer-defined literals only — no user input is ever interpolated.
 */
export function psJson<T>(script: string, timeoutMs = 9000): Promise<T | null> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch {
      return resolve(null);
    }

    let out = '';
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      finish(null);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      if (out.length < 4_000_000) out += chunk.toString();
    });
    child.stderr?.on('data', () => { /* stderr ignored by design */ });
    child.on('error', () => finish(null));
    child.on('close', () => {
      try {
        const trimmed = out.trim();
        if (!trimmed) return finish(null);
        const idx = trimmed.indexOf('[');
        const objIdx = trimmed.indexOf('{');
        const start = Math.min(idx === -1 ? Infinity : idx, objIdx === -1 ? Infinity : objIdx);
        if (!isFinite(start)) return finish(null);
        return finish(JSON.parse(trimmed.slice(start)) as T);
      } catch {
        return finish(null);
      }
    });
  });
}
