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
 *
 * POOL VERSIONS: the archive must never change. Days before V2_START_DAY are always dealt from the
 * frozen v1 pools with the original seeds; from V2_START_DAY on, the v2 pools (easier Normal,
 * harder Niche) are used with their own seeds. tests/fixtures/archive-v1.json pins the old days.
 */
import { rngFromString, seededShuffle } from '../rng/seed';
import type { DailyPoolItem, Difficulty, Mode } from './types';

/**
 * GP #1 = 1 November 2026 (UTC). Changing this shifts every day's puzzle and GP number,
 * so pick it once before launch and leave it.
 */
export const LAUNCH_DATE_UTC = Date.UTC(2026, 10, 1);
export const DAY_MS = 86_400_000;

export type PoolVersion = 1 | 2;
/** First day dealt from the v2 pools: GP #31, 1 December 2026. Earlier days keep their v1 puzzle forever. */
export const V2_START_DAY = 30;
export const poolVersionFor = (dayIndex: number): PoolVersion => (dayIndex < V2_START_DAY ? 1 : 2);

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
/** v2 keeps a little more slack: its Normal pool is smaller and more category-concentrated. */
export const EPOCH_SLACK_V2 = 0.8;
export function epochLength(pool: DailyPoolItem[], version: PoolVersion = 1): number {
  const b = buckets(pool);
  const max = Math.min(...(Object.keys(NEED) as Difficulty[]).map((d) => Math.floor(b[d].length / NEED[d])));
  return Math.max(1, Math.floor(max * (version === 2 ? EPOCH_SLACK_V2 : EPOCH_SLACK)));
}

const epochCache = new Map<string, DailyPoolItem[][]>();

/** All days of one epoch, dealt greedily so each day has 7 distinct categories. */
export function epochSchedule(pool: DailyPoolItem[], epoch: number, mode: Mode = 'normal', version: PoolVersion = 1): DailyPoolItem[][] {
  const cacheKey = `v${version}:${mode}:${pool.length}:${pool[0]?.key}:${epoch}`;
  const hit = epochCache.get(cacheKey);
  if (hit) return hit;
  const b = buckets(pool);
  const len = epochLength(pool, version);
  const queues: Record<Difficulty, DailyPoolItem[]> = {} as Record<Difficulty, DailyPoolItem[]>;
  for (const d of Object.keys(b) as Difficulty[]) queues[d] = seededShuffle(b[d], rngFromString(version === 2 ? `gridlion-v2-${mode}-epoch-${epoch}-${d}` : mode === 'normal' ? `gridlion-epoch-${epoch}-${d}` : `gridlion-${mode}-epoch-${epoch}-${d}`));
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
  version: PoolVersion;
  dayIndex: number;
  date: string;
  gp: number;
  prompts: DailyPoolItem[];
}

export function dailyPuzzle(pool: DailyPoolItem[], dayIndex: number, mode: Mode = 'normal', version: PoolVersion = 1): DailyPuzzle {
  const len = epochLength(pool, version);
  const di = Math.max(0, dayIndex);
  // v2 counts its epochs from its own first day, so its first epoch starts fresh.
  const offset = version === 2 ? Math.max(0, di - V2_START_DAY) : di;
  const epoch = Math.floor(offset / len);
  const day = epochSchedule(pool, epoch, mode, version)[offset % len];
  const date = dateKeyFor(di);
  const [first, ...rest] = day;
  const seed = version === 2 ? `gridlion-v2-${mode}-daily-${date}` : mode === 'normal' ? `gridlion-daily-${date}` : `gridlion-${mode}-daily-${date}`;
  const ordered = [first, ...seededShuffle(rest, rngFromString(seed))];
  return { mode, version, dayIndex: di, date, gp: gpNumber(di), prompts: ordered };
}

export type VersionedPools = Record<PoolVersion, Record<Mode, DailyPoolItem[]>>;

/** The puzzle for any day, from the right pool version (archive days stay on v1 forever). */
export function puzzleForDay(pools: VersionedPools, dayIndex: number, mode: Mode): DailyPuzzle {
  const v = poolVersionFor(dayIndex);
  return dailyPuzzle(pools[v][mode], dayIndex, mode, v);
}

export const todaysPuzzle = (pool: DailyPoolItem[], nowMs = Date.now(), mode: Mode = 'normal') => dailyPuzzle(pool, dayIndexAt(nowMs), mode);
