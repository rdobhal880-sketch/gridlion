/**
 * Daily progress, saved after every answer. Refreshing can't reroll a prompt or reset its timer:
 * the moment each prompt is first shown is stored, and time keeps running across reloads.
 *
 * Storage keys: `gridlion:v3:{daily|archive}-{mode}:{date}`. Results saved by older versions
 * (`gridlion:{daily|archive}-{mode}:{date}`, speed-based) still count for streaks and stats.
 */
import { secondsFor, stageOf, type TierId } from '../game/tiers.config';
import { dayIndexForDate } from '../daily/schedule';
import type { Mode } from '../daily/types';
import { keysWithPrefix, readJSON, writeJSON } from './storage';

export interface AnswerRecord {
  /** Prompt text (kept so results can be shown without asking the server). */
  text: string;
  input: string;
  status: 'ok' | 'timeout';
  name?: string;
  corrected?: boolean;
  /** `${kind}:${entityId}` (the Red Flag rule: one use per Grand Prix). */
  used?: string;
  /** Server signature over this verdict (lets the finished race count in today's player stats). */
  sig?: string;
  /** Stage id, 'none' when the clock ran out. Older saves may hold legacy ids (see stageOf). */
  tier: TierId | 'none' | string;
  points: number;
  meters: number;
  /** Incorrect guesses before the answer (or before time ran out). */
  misses?: number;
}

export interface DayProgress {
  v: 3;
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
  misses: Record<number, number>;
  finished: boolean;
  points: number;
  meters: number;
}

const key = (mode: Mode, date: string, archive: boolean) => `gridlion:v3:${archive ? 'archive' : 'daily'}-${mode}:${date}`;
const legacyKey = (mode: Mode, date: string, archive: boolean) => `gridlion:${archive ? 'archive' : 'daily'}-${mode}:${date}`;

interface LegacyAnswer { tier: string; speed?: number; text?: string; input?: string; status?: string; name?: string; corrected?: boolean; misses?: number }
interface LegacyDay { mode: Mode; date: string; gp: number; archive: boolean; answers: LegacyAnswer[]; finished: boolean }

/** Converts a pre-v3 save into the current shape (stages mapped from old tiers). */
function fromLegacy(p: LegacyDay): DayProgress {
  const answers: AnswerRecord[] = p.answers.map((a) => {
    const st = a.status === 'ok' ? stageOf(a.tier) : null;
    return {
      text: a.text ?? '', input: a.input ?? '', status: st ? 'ok' : 'timeout', name: a.name, corrected: a.corrected,
      tier: st?.id ?? 'none', points: st?.points ?? 0, meters: st?.meters ?? 0, misses: a.misses,
    };
  });
  return repair({ v: 3, mode: p.mode, date: p.date, gp: p.gp, archive: p.archive, answers, shownAt: {}, pausedMs: {}, misses: {}, finished: p.finished, points: 0, meters: 0 });
}

export const QUESTIONS_PER_DAY = 7;

/**
 * A day with all seven answers is finished, even if the page was closed before the results were
 * opened (older versions only marked it finished on that last tap, and then reopened on a
 * question that doesn't exist). Extra answers from that bug are dropped.
 */
function repair(p: DayProgress): DayProgress {
  const answers = p.answers.slice(0, QUESTIONS_PER_DAY);
  return finalize({ ...p, answers, misses: p.misses ?? {}, finished: !!p.finished || answers.length >= QUESTIONS_PER_DAY });
}

function finalize(p: DayProgress): DayProgress {
  p.points = p.answers.reduce((s, a) => s + (a.points ?? 0), 0);
  p.meters = p.answers.reduce((s, a) => s + (a.meters ?? 0), 0);
  return p;
}

export function emptyProgress(mode: Mode, date: string, gp: number, archive: boolean): DayProgress {
  return { v: 3, mode, date, gp, archive, answers: [], shownAt: {}, pausedMs: {}, misses: {}, finished: false, points: 0, meters: 0 };
}

export function loadProgress(mode: Mode, date: string, gp: number, archive: boolean): DayProgress {
  const p = readJSON<DayProgress | null>(key(mode, date, archive), null);
  if (p && p.v === 3 && p.date === date && p.mode === mode && Array.isArray(p.answers)) return repair(p);
  return emptyProgress(mode, date, gp, archive);
}

/** A finished result for the day, from this version or an older one (for menus and the archive). */
export function loadResult(mode: Mode, date: string, archive: boolean): DayProgress | null {
  const p = readJSON<DayProgress | null>(key(mode, date, archive), null);
  if (p && p.v === 3 && Array.isArray(p.answers)) return repair(p);
  const old = readJSON<LegacyDay | null>(legacyKey(mode, date, archive), null);
  if (old && Array.isArray(old.answers) && (old.finished || old.answers.length >= QUESTIONS_PER_DAY)) return fromLegacy(old);
  return null;
}

export function saveProgress(p: DayProgress) {
  writeJSON(key(p.mode, p.date, p.archive), finalize(p));
}

export function resetArchive(mode: Mode, date: string) {
  writeJSON(key(mode, date, true), null);
  writeJSON(legacyKey(mode, date, true), null);
}

/** Seconds left on prompt `i`, accounting for reloads and picker pauses. */
export function secondsLeft(p: DayProgress, i: number, now = Date.now()): number {
  const total = secondsFor(p.mode);
  const shown = p.shownAt[i];
  if (!shown) return total;
  const elapsed = now - shown - (p.pausedMs[i] ?? 0);
  return Math.max(0, total - elapsed / 1000);
}

/** Answers already used today (Red Flag rule). */
export const usedKeys = (p: DayProgress) => p.answers.map((a) => a.used).filter((u): u is string => !!u);

// ------------------------------------------------------------------ stats & streaks
export interface Stats {
  played: number;
  avgPoints: number;
  bestPoints: number;
  totalMeters: number;
  grandSlams: number;
  currentStreak: number;
  bestStreak: number;
  stages: Record<string, number>;
}

export function finishedDays(mode: Mode): DayProgress[] {
  const byDate = new Map<string, DayProgress>();
  for (const k of keysWithPrefix(`gridlion:daily-${mode}:`)) {
    const old = readJSON<LegacyDay | null>(k, null);
    if (old && Array.isArray(old.answers)) { const r = fromLegacy(old); if (r.finished) byDate.set(r.date, r); }
  }
  for (const k of keysWithPrefix(`gridlion:v3:daily-${mode}:`)) {
    const p = readJSON<DayProgress | null>(k, null);
    if (p && Array.isArray(p.answers)) { const r = repair(p); if (r.finished) byDate.set(r.date, r); }
  }
  return [...byDate.values()];
}

export function computeStats(todayIndex: number, mode: Mode): Stats {
  const days = finishedDays(mode);
  const played = days.length;
  const stages: Record<string, number> = {};
  let grandSlams = 0, totalMeters = 0;
  for (const d of days) {
    totalMeters += d.meters;
    for (const a of d.answers) { stages[a.tier] = (stages[a.tier] ?? 0) + 1; if (a.tier === 'grandslam') grandSlams++; }
  }
  const idx = new Set(days.map((d) => dayIndexForDate(d.date)));
  // Current streak: consecutive finished days ending today (or yesterday if today isn't played yet).
  let current = 0;
  let d = idx.has(todayIndex) ? todayIndex : todayIndex - 1;
  while (idx.has(d)) { current++; d--; }
  let best = 0, run = 0;
  for (const i of [...idx].sort((a, b) => a - b)) { run = idx.has(i - 1) ? run + 1 : 1; best = Math.max(best, run); }
  const pts = days.map((x) => x.points);
  return {
    played, avgPoints: played ? Math.round(pts.reduce((a, b) => a + b, 0) / played) : 0,
    bestPoints: played ? Math.max(...pts) : 0, totalMeters, grandSlams, currentStreak: current, bestStreak: best, stages,
  };
}

/** A random id for this browser, so a finished race counts once in the player stats. */
export function playerId(): string {
  let id = readJSON<string | null>('gridlion:pid', null);
  if (!id || !/^[a-z0-9-]{8,40}$/i.test(id)) {
    try { id = crypto.randomUUID(); } catch { id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`; }
    writeJSON('gridlion:pid', id);
  }
  return id;
}

export const fmtKm = (m: number) => `${(m / 1000).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
export const fmtNum = (n: number) => n.toLocaleString('en-GB');
