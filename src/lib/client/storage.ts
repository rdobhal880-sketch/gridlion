/**
 * localStorage wrapped in try/catch everywhere: it can be missing (private mode, sandboxed
 * frames), full, or throw on access. The game must still work without it.
 */
const memory = new Map<string, string>();

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key) ?? memory.get(key) ?? null;
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    const raw = memory.get(key);
    try { return raw === undefined ? fallback : (JSON.parse(raw) as T); } catch { return fallback; }
  }
}

export function writeJSON(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try { window.localStorage.setItem(key, raw); } catch { /* storage unavailable: memory copy keeps this session working */ }
}

export function removeKey(key: string): void {
  memory.delete(key);
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

export function keysWithPrefix(prefix: string): string[] {
  const out = new Set<string>([...memory.keys()].filter((k) => k.startsWith(prefix)));
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(prefix)) out.add(k);
    }
  } catch { /* ignore */ }
  return [...out];
}
