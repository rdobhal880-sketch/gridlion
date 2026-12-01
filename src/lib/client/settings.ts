'use client';
import { create } from 'zustand';
import { readJSON, writeJSON } from './storage';

export interface Settings {
  sound: boolean;
  volume: number;
  haptics: boolean;
  /** 'system' follows prefers-reduced-motion. */
  motion: 'system' | 'reduced' | 'full';
  /** Live "recognised: ✓ Kimi Räikkönen" preview under the input. */
  preview: boolean;
  theme: 'dark' | 'light';
  seenHowTo: boolean;
  /** Background circuit id, or 'auto' to follow the calendar (the next race). */
  track: string;
}

const DEFAULTS: Settings = { sound: true, volume: 0.6, haptics: true, motion: 'system', preview: true, theme: 'dark', seenHowTo: false, track: 'auto' };
const KEY = 'gridlion:settings';

interface SettingsStore extends Settings {
  hydrated: boolean;
  hydrate(): void;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,
  hydrate() {
    if (get().hydrated) return;
    const s = { ...DEFAULTS, ...readJSON<Partial<Settings>>(KEY, {}), theme: 'dark' as const };
    set({ ...s, hydrated: true });
    applyTheme(s.theme);
  },
  set(k, v) {
    set({ [k]: v } as Partial<SettingsStore>);
    const { hydrated: _h, hydrate: _hy, set: _s, ...rest } = get();
    writeJSON(KEY, rest);
    if (k === 'theme') applyTheme('dark');
  },
}));

/** One interface theme: the dark broadcast graphics over the circuit (time of day comes from the track). */
function applyTheme(_t: Settings['theme']) {
  try {
    document.documentElement.classList.add('dark');
    document.documentElement.classList.remove('light');
  } catch { /* SSR */ }
}

/** True when animations should be simple fades. */
export function useReducedMotion(): boolean {
  const motion = useSettings((s) => s.motion);
  if (motion === 'reduced') return true;
  if (motion === 'full') return false;
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
