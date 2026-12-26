/**
 * SAVE FILE: moves everything this game keeps in the browser (results, streaks, garage, settings,
 * leagues, Unlimited pass) to another device without an account.
 */
import { keysWithPrefix } from './storage';

const PREFIX = 'gridlion:';
const MAX_BYTES = 5_000_000;
interface SaveFile { app: 'gridlion'; v: 1; saved: string; data: Record<string, string> }

export function makeSave(): string {
  const data: Record<string, string> = {};
  for (const k of keysWithPrefix(PREFIX)) { const v = localStorage.getItem(k); if (v !== null) data[k] = v; }
  return JSON.stringify({ app: 'gridlion', v: 1, saved: new Date().toISOString(), data } satisfies SaveFile);
}

/** Checks a save file fully before anything is replaced. Throws a message fit to show. */
export function readSave(text: string): Record<string, string> {
  const bad = new Error('That isn’t a GRIDLION save file.');
  if (text.length > MAX_BYTES) throw bad;
  let f: Partial<SaveFile> | null;
  try { f = JSON.parse(text) as Partial<SaveFile> | null; } catch { throw bad; }
  if (!f || f.app !== 'gridlion' || f.v !== 1 || !f.data || typeof f.data !== 'object') throw bad;
  const entries = Object.entries(f.data);
  if (!entries.length) throw new Error('That save file is empty.');
  for (const [k, v] of entries) {
    if (!k.startsWith(PREFIX) || typeof v !== 'string') throw bad;
    try { JSON.parse(v); } catch { throw bad; }
  }
  return f.data;
}

/** Replaces this device's game data with the save (all of it, or none if it doesn't fit). */
export function applySave(data: Record<string, string>): void {
  const before = new Map(keysWithPrefix(PREFIX).map((k) => [k, localStorage.getItem(k)]));
  const wipe = () => { for (const k of keysWithPrefix(PREFIX)) localStorage.removeItem(k); };
  try {
    wipe();
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  } catch {
    wipe();
    for (const [k, v] of before) if (v !== null) localStorage.setItem(k, v);
    throw new Error('There isn’t enough space on this device for that save.');
  }
}
