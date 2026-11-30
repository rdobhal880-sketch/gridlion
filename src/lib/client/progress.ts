/**
 * Daily progress, saved after every answer. Refreshing can't reroll a prompt or reset its timer:
 * the moment each prompt is first shown is stored, and time keeps running across reloads.
 */
import type { Badge } from '../game/evaluate';
import type { TierId } from '../game/tiers.config';
import { DAILY_SECONDS_PER_PROMPT } from '../game/tiers.config';
import { dayIndexForDate } from '../daily/schedule';
import type { Mode } from '../daily/types';
import { keysWithPrefix, readJSON, writeJSON } from './storage';

export interface AnswerRecord {
  key: string;
  text: string;
  input: string;
  status: 'ok' | 'timeout';
  entityId?: string;
  name?: string;
  corrected?: boolean;
  /** 'none' = the clock ran out without a correct answer. */
  tier: TierId | 'none';
  /** Incorrect guesses before the answer (or before time ran out). */
  misses?: number;
  speed: number;
  pct?: number;
  share?: number;
  isGem?: boolean;
  badges?: Badge[];
  reason?: string;
  gem: { id: string; name: string; fact: string };
}

export interface DayProgress {
  mode: Mode;
  date: string;
  gp: number;
  archive: boolean;
  answers: AnswerRecord[];
  /** prompt index → epoch ms when first shown */
  shownAt: Record<number, number>;
  /** prompt index → ms spent in the "Which one?" picker (not counted against the clock) */
  pausedMs: Record<number, number>;
  /** prompt index → incorrect guesses so far (survives reloads) */
  misses?: Record<number, number>;
  finished: boolean;
  total: number;
}

const key = (mode: Mode, date: string, archive: boolean) => `gridlion:${archive ? 'archive' : 'daily'}-${mode}:${date}`;

export function loadProgress(mode: Mode, date: string, gp: number, archive: boolean): DayProgress {
  const p = readJSON<DayProgress | null>(key(mode, date, archive), null);
  if (p && p.date === date && p.mode === mode && Array.isArray(p.answers)) return p;
  return { mode, date, gp, archive, answers: [], shownAt: {}, pausedMs: {}, finished: false, total: 0 };
}

export function saveProgress(p: DayProgress) {
  p.total = p.answers.reduce((s, a) => s + a.speed, 0);
  writeJSON(key(p.mode, p.date, p.archive), p);
}

export function resetArchive(mode: Mode, date: string) {
  writeJSON(key(mode, date, true), null);
}

/** Seconds left on prompt `i`, accounting for reloads and picker pauses. */
export function secondsLeft(p: DayProgress, i: number, now = Date.now()): number {
  const shown = p.shownAt[i];
  if (!shown) return DAILY_SECONDS_PER_PROMPT;
  const elapsed = now - shown - (p.pausedMs[i] ?? 0);
  return Math.max(0, DAILY_SECONDS_PER_PROMPT - elapsed / 1000);
}

/** Usage keys for the Red Flag rule. */
export const usedKeys = (p: DayProgress, kindOf: (promptKey: string) => string) =>
  new Set(p.answers.filter((a) => a.status === 'ok' && a.entityId).map((a) => `${kindOf(a.key)}:${a.entityId}`));

// ------------------------------------------------------------------ stats & streaks
export interface Stats {
  played: number;
  avg: number;
  best: number;
  purpleLaps: number;
  currentStreak: number;
  bestStreak: number;
  tiers: Record<string, number>;
}

export function computeStats(todayIndex: number, mode: Mode): Stats {
  const days = keysWithPrefix(`gridlion:daily-${mode}:`)
    .map((k) => readJSON<DayProgress | null>(k, null))
    .filter((p): p is DayProgress => !!p && p.finished);
  const played = days.length;
  const totals = days.map((d) => d.total);
  const tiers: Record<string, number> = {};
  let purpleLaps = 0;
  for (const d of days) for (const a of d.answers) { tiers[a.tier] = (tiers[a.tier] ?? 0) + 1; if (a.isGem) purpleLaps++; }
  const idx = new Set(days.map((d) => dayIndexForDate(d.date)));
  // Current streak: consecutive finished days ending today (or yesterday if today isn't played yet).
  let current = 0;
  let d = idx.has(todayIndex) ? todayIndex : todayIndex - 1;
  while (idx.has(d)) { current++; d--; }
  let best = 0, run = 0;
  for (const i of [...idx].sort((a, b) => a - b)) { run = idx.has(i - 1) ? run + 1 : 1; best = Math.max(best, run); }
  return {
    played, avg: played ? Math.round(totals.reduce((a, b) => a + b, 0) / played) : 0,
    best: played ? Math.max(...totals) : 0, purpleLaps, currentStreak: current, bestStreak: best, tiers,
  };
}
