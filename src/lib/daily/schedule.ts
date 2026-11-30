/**
 * DAILY GRAND PRIX schedule. Pure and deterministic: the same date gives the same 7 prompts on
 * every device and on the server. Changes automatically at 00:00 UTC.
 *
 *  - dayIndex = floor((now − LAUNCH_DATE_UTC) / 86 400 000)
 *  - The pool is split into difficulty buckets. Each EPOCH, every bucket is shuffled with a fixed
 *    epoch seed and dealt out day by day, so nothing repeats within an epoch (~57 days); then a
 *    new epoch reshuffles with a new seed.
 *  - Each day: 1 easy, 2 medium, 2 hard, 1 very hard, 1 wildcard; no two from the same category.
 *  - Order within the day: easy first, the rest shuffled with seed hash("gridlion-daily-" + date).
 */
import { rngFromString, seededShuffle } from '../rng/seed';
import type { DailyPoolItem, Difficulty, Mode } from './types';

/**
 * GP #1 = 1 November 2026 (UTC). Changing this shifts every day's puzzle and GP number,
 * so pick it once before launch and leave it.
 */
export const LAUNCH_DATE_UTC = Date.UTC(2026, 10, 1);
export const DAY_MS = 86_400_000;

export const DAY_SHAPE: Difficulty[] = ['easy', 'medium', 'medium', 'hard', 'hard', 'veryhard', 'wildcard'];
const NEED: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 2, veryhard: 1, wildcard: 1 };

export const dayIndexAt = (nowMs: number) => Math.floor((nowMs - LAUNCH_DATE_UTC) / DAY_MS);
export const dateKeyFor = (dayIndex: number) => new Date(LAUNCH_DATE_UTC + dayIndex * DAY_MS).toISOString().slice(0, 10);
export const dayIndexForDate = (yyyyMmDd: string) => Math.round((Date.parse(`${yyyyMmDd}T00:00:00Z`) - LAUNCH_DATE_UTC) / DAY_MS);
/** GP number shown to players (#1 on launch day). */
export const gpNumber = (dayIndex: number) => dayIndex + 1;
/** Milliseconds until the next 00:00 UTC. */
export const msUntilNextDay = (nowMs: number) => LAUNCH_DATE_UTC + (dayIndexAt(nowMs) + 1) * DAY_MS - nowMs;

function buckets(pool: DailyPoolItem[]): Record<Difficulty, DailyPoolItem[]> {
  const b: Record<Difficulty, DailyPoolItem[]> = { easy: [], medium: [], hard: [], veryhard: [], wildcard: [] };
  // Sort first so the schedule doesn't depend on file order.
  for (const item of [...pool].sort((x, y) => x.key.localeCompare(y.key))) b[item.difficulty].push(item);
  return b;
}

/**
 * Days per epoch. We stop ~10% before the scarcest bucket runs dry so the last days of an
 * epoch still have enough choice to keep 7 distinct categories; the leftovers simply come back
 * (reshuffled) next epoch.
 */
export const EPOCH_SLACK = 0.9;
export function epochLength(pool: DailyPoolItem[]): number {
  const b = buckets(pool);
  const max = Math.min(...(Object.keys(NEED) as Difficulty[]).map((d) => Math.floor(b[d].length / NEED[d])));
  return Math.max(1, Math.floor(max * EPOCH_SLACK));
}

const epochCache = new Map<string, DailyPoolItem[][]>();

/** All days of one epoch, dealt greedily so each day has 7 distinct categories. */
export function epochSchedule(pool: DailyPoolItem[], epoch: number, mode: Mode = 'normal'): DailyPoolItem[][] {
  const cacheKey = `${mode}:${pool.length}:${pool[0]?.key}:${epoch}`;
  const hit = epochCache.get(cacheKey);
  if (hit) return hit;
  const b = buckets(pool);
  const len = epochLength(pool);
  const queues: Record<Difficulty, DailyPoolItem[]> = {} as Record<Difficulty, DailyPoolItem[]>;
  for (const d of Object.keys(b) as Difficulty[]) queues[d] = seededShuffle(b[d], rngFromString(mode === 'normal' ? `gridlion-epoch-${epoch}-${d}` : `gridlion-${mode}-epoch-${epoch}-${d}`));
  const days: DailyPoolItem[][] = [];
  // Deal the scarcest buckets first so they get first choice of categories.
  const dealOrder = [...DAY_SHAPE].sort((a, b) => queues[a].length / NEED[a] - queues[b].length / NEED[b]);
  for (let day = 0; day < len; day++) {
    const chosen = dealDay(queues, dealOrder);
    for (const item of chosen) queues[item.difficulty].splice(queues[item.difficulty].indexOf(item), 1);
    // Present in the canonical shape order: easy, medium ×2, hard ×2, very hard, wildcard.
    chosen.sort((a, b) => DAY_SHAPE.indexOf(a.difficulty) - DAY_SHAPE.indexOf(b.difficulty));
    days.push(chosen);
  }
  epochCache.set(cacheKey, days);
  return days;
}

/**
 * Pick one day's 7 prompts: earliest items in each shuffled queue, subject to 7 distinct
 * categories. Depth-first search over (first item per category) candidates — tiny branching,
 * so this is instant. Falls back to plain queue order if no distinct assignment exists.
 */
function dealDay(queues: Record<Difficulty, DailyPoolItem[]>, order: Difficulty[]): DailyPoolItem[] {
  const firstPerCategory = (q: DailyPoolItem[]) => {
    const seen = new Set<string>();
    return q.filter((x) => (seen.has(x.category) ? false : (seen.add(x.category), true)));
  };
  const cands = Object.fromEntries(order.map((d) => [d, firstPerCategory(queues[d])])) as Record<Difficulty, DailyPoolItem[]>;
  const picks: DailyPoolItem[] = [];
  const used = new Set<string>();
  let budget = 20_000;
  const dfs = (slot: number): boolean => {
    if (slot === order.length) return true;
    if (--budget < 0) return false;
    for (const item of cands[order[slot]]) {
      if (used.has(item.category) || picks.includes(item)) continue;
      used.add(item.category); picks.push(item);
      if (dfs(slot + 1)) return true;
      used.delete(item.category); picks.pop();
    }
    return false;
  };
  if (dfs(0)) return picks;
  // Fallback: plain order (a category clash beats an empty slot).
  const out: DailyPoolItem[] = [];
  for (const d of order) { const item = queues[d].find((x) => !out.includes(x)); if (item) out.push(item); }
  return out;
}

export interface DailyPuzzle {
  mode: Mode;
  dayIndex: number;
  date: string;
  gp: number;
  prompts: DailyPoolItem[];
}

export function dailyPuzzle(pool: DailyPoolItem[], dayIndex: number, mode: Mode = 'normal'): DailyPuzzle {
  const len = epochLength(pool);
  const di = Math.max(0, dayIndex);
  const epoch = Math.floor(di / len);
  const day = epochSchedule(pool, epoch, mode)[di % len];
  const date = dateKeyFor(di);
  const [first, ...rest] = day;
  const ordered = [first, ...seededShuffle(rest, rngFromString(mode === 'normal' ? `gridlion-daily-${date}` : `gridlion-${mode}-daily-${date}`))];
  return { mode, dayIndex: di, date, gp: gpNumber(di), prompts: ordered };
}

export const todaysPuzzle = (pool: DailyPoolItem[], nowMs = Date.now(), mode: Mode = 'normal') => dailyPuzzle(pool, dayIndexAt(nowMs), mode);
