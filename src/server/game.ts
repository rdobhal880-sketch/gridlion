/**
 * SERVER-SIDE GAME. The F1 database, every prompt's valid answers and every hidden gem live
 * only here: browsers receive today's question text and the verdict on each answer, nothing more.
 * The server's clock decides what "today" is, so changing a device clock can't reveal tomorrow.
 */
import 'server-only';
import type { Database, EntityKind } from '@/lib/data/types';
import type { DailyPoolItem, Mode } from '@/lib/daily/types';
import { MODES } from '@/lib/daily/types';
import { F1DB, isStart } from '@/lib/data/db';
import { dateKeyFor, dayIndexAt, dayIndexForDate, gpNumber, msUntilNextDay, puzzleForDay, type VersionedPools } from '@/lib/daily/schedule';
import { resolvePrompt } from '@/lib/game/prompts/templates';
import { buildContext, evaluateTyped, matcherFor, type Outcome, type PromptContext } from '@/lib/game/evaluate';
import { resolve } from '@/lib/matcher';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { ALL_STAGES, type TierId } from '@/lib/game/tiers.config';
import { createHmac, timingSafeEqual } from 'node:crypto';

import meta from '../../data/generated/meta.json';
import countries from '../../data/generated/countries.json';
import drivers from '../../data/generated/drivers.json';
import constructors from '../../data/generated/constructors.json';
import circuits from '../../data/generated/circuits.json';
import engines from '../../data/generated/engines.json';
import grandsPrix from '../../data/generated/grands-prix.json';
import cars from '../../data/generated/cars.json';
import races from '../../data/generated/races.json';
import normalV1 from '../../data/generated/daily-pool-normal-v1.json';
import nicheV1 from '../../data/generated/daily-pool-niche-v1.json';
import normalV2 from '../../data/generated/daily-pool-normal-v2.json';
import nicheV2 from '../../data/generated/daily-pool-niche-v2.json';
import deny from '../../data/manual/denylist.json';

let db: F1DB | null = null;
export function getDb(): F1DB {
  if (!db) {
    db = new F1DB({ meta, countries, drivers, constructors, circuits, engines, grandsPrix, cars, races } as unknown as Database);
  }
  return db;
}

const POOLS = {
  1: { normal: normalV1, niche: nicheV1 },
  2: { normal: normalV2, niche: nicheV2 },
} as unknown as VersionedPools;

// ------------------------------------------------------------------ public shapes (no answers!)
export interface PublicPrompt { index: number; text: string; difficulty: string; kind: EntityKind }
export interface PublicPuzzle {
  mode: Mode; date: string; gp: number; dayIndex: number; archive: boolean;
  /** Milliseconds until the next Grand Prix, by the server's clock. */
  nextInMs: number;
  prompts: PublicPrompt[];
}
export type PublicOutcome =
  | { status: 'empty' }
  | { status: 'unknown' }
  | { status: 'incorrect'; name: string }
  | { status: 'redflag'; name: string }
  | { status: 'ambiguous'; reason: string }
  | { status: 'ok'; name: string; input: string; corrected: boolean; tier: TierId; points: number; meters: number; key: string; sig: string };

export class GameError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const isPlayerId = (pid: unknown): pid is string => typeof pid === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(pid);

const today = () => dayIndexAt(Date.now());

/** Validates mode + date and returns the day index. Future days are never served. */
export function resolveDay(mode: unknown, date: unknown): { mode: Mode; dayIndex: number } {
  if (typeof mode !== 'string' || !MODES.includes(mode as Mode)) throw new GameError('Unknown mode');
  const t = today();
  if (date === undefined || date === null || date === '') return { mode: mode as Mode, dayIndex: t };
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new GameError('Bad date');
  const di = dayIndexForDate(date);
  if (di < 0) throw new GameError('No Grand Prix on that date', 404);
  if (di > t) throw new GameError("That Grand Prix hasn't happened yet", 403);
  return { mode: mode as Mode, dayIndex: di };
}

export function promptsFor(mode: Mode, dayIndex: number): DailyPoolItem[] {
  return puzzleForDay(POOLS, dayIndex, mode).prompts;
}

export function getPuzzle(modeIn: unknown, dateIn?: unknown): PublicPuzzle {
  const { mode, dayIndex } = resolveDay(modeIn, dateIn);
  const t = today();
  return {
    mode, dayIndex, date: dateKeyFor(dayIndex), gp: gpNumber(dayIndex), archive: dayIndex < t,
    nextInMs: msUntilNextDay(Date.now()),
    prompts: promptsFor(mode, dayIndex).map((p, index) => ({ index, text: p.text, difficulty: p.difficulty, kind: p.kind })),
  };
}

// Small LRU of prompt contexts (each holds the pool + its rarity scoring).
const ctxCache = new Map<string, PromptContext>();
export function contextFor(mode: Mode, dayIndex: number, index: number): PromptContext {
  const key = `${mode}:${dayIndex}:${index}`;
  const hit = ctxCache.get(key);
  if (hit) { ctxCache.delete(key); ctxCache.set(key, hit); return hit; }
  const item = promptsFor(mode, dayIndex)[index];
  if (!item) throw new GameError('Unknown prompt');
  const d = getDb();
  const ctx = buildContext(d, resolvePrompt(item.spec, d), item.gem.id, deny.pairs);
  ctxCache.set(key, ctx);
  if (ctxCache.size > 200) ctxCache.delete(ctxCache.keys().next().value!);
  return ctx;
}

export function toPublicOutcome(o: Outcome, kind: EntityKind, sign: (tier: TierId, key: string) => string): PublicOutcome {
  switch (o.status) {
    case 'empty': return { status: 'empty' };
    case 'unknown': return { status: 'unknown' };
    case 'incorrect': return { status: 'incorrect', name: o.name };
    case 'redflag': return { status: 'redflag', name: o.name };
    case 'pick':
    case 'ambiguous': return { status: 'ambiguous', reason: o.status === 'ambiguous' ? o.reason : 'Type the full name.' };
    case 'ok': {
      const key = `${kind}:${o.entityId}`;
      return { status: 'ok', name: o.name, input: o.input, corrected: o.corrected, tier: o.tier.id, points: o.points, meters: o.meters, key, sig: sign(o.tier.id, key) };
    }
  }
}

export interface AnswerRequest { mode: unknown; date?: unknown; index: unknown; input?: unknown; used?: unknown }

export function checkAnswer(body: AnswerRequest): PublicOutcome {
  const { mode, dayIndex } = resolveDay(body.mode, body.date);
  const index = Number(body.index);
  if (!Number.isInteger(index) || index < 0 || index > 6) throw new GameError('Bad prompt index');
  const input = typeof body.input === 'string' ? body.input.slice(0, MAX_INPUT_LENGTH) : '';
  const used = new Set(Array.isArray(body.used) ? body.used.filter((u): u is string => typeof u === 'string' && u.length <= 80).slice(0, 20) : []);
  const ctx = contextFor(mode, dayIndex, index);
  const date = dateKeyFor(dayIndex);
  return toPublicOutcome(evaluateTyped(input, ctx, used), ctx.prompt.kind, (tier, key) => signVerdict(mode, date, index, tier, key));
}

// ------------------------------------------------------------------ signed verdicts
/**
 * Each correct answer comes back with an HMAC of (mode, date, question, stage, answer), so the
 * finished race can be submitted for the player statistics without trusting the browser's maths.
 */
function secret(): string {
  return process.env.GRIDLION_SECRET || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || 'gridlion-dev-secret';
}
/** Secret for Unlimited passes (falls back to the same secret as verdicts). */
export const passSecret = () => `pass:${secret()}`;
export const hasRealSecret = () => !!(process.env.GRIDLION_SECRET || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN);
export function signVerdict(mode: Mode, date: string, index: number, tier: TierId, key: string): string {
  return createHmac('sha256', secret()).update(`${mode}|${date}|${index}|${tier}|${key}`).digest('base64url').slice(0, 22);
}
export function verifyVerdict(mode: Mode, date: string, index: number, tier: string, key: string, sig: string): boolean {
  if (!ALL_STAGES.some((s) => s.id === tier)) return false;
  const want = Buffer.from(signVerdict(mode, date, index, tier as TierId, key));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Live "recognised" preview: name recognition only, never whether it fits a prompt. */
export function recognise(kindIn: unknown, qIn: unknown): { names: string[]; unsure: boolean } {
  const kinds: EntityKind[] = ['driver', 'constructor', 'circuit', 'engine', 'grandprix', 'car'];
  if (typeof kindIn !== 'string' || !kinds.includes(kindIn as EntityKind)) throw new GameError('Bad kind');
  const q = typeof qIn === 'string' ? qIn.slice(0, MAX_INPUT_LENGTH) : '';
  if (q.trim().length < 3) return { names: [], unsure: false };
  const d = getDb();
  const r = resolve(q, matcherFor(d, kindIn as EntityKind, deny.pairs));
  if (r.type === 'none') return { names: [], unsure: false };
  return { names: r.ids.slice(0, 3).map((id) => d.get(kindIn as EntityKind, id)?.name ?? id), unsure: r.type === 'unsure' };
}

// ------------------------------------------------------------------ current grid (for the garage)
export interface GridDriver { id: string; name: string; first: string; last: string; number: number | null; code: string | null; teamId: string; nat: string }
export interface GridInfo { season: number; asOf: string; drivers: GridDriver[]; teams: { id: string; name: string }[] }

let gridCache: GridInfo | null = null;
/**
 * The CURRENT grid: everyone who started the most recent race in the data, with the team they
 * drove for there. It updates by itself with each data refresh — mid-season driver changes and
 * new seasons included.
 */
export function currentGrid(): GridInfo {
  if (gridCache) return gridCache;
  const d = getDb();
  const latest = [...d.races].reverse().find((r) => r.rows.some(([, , , pos]) => isStart(pos)))!;
  const seen = new Map<string, GridDriver>();
  for (const [di, ci, , pos] of latest.rows) {
    if (!isStart(pos) || ci < 0) continue;
    const drv = d.drivers[di];
    const team = d.constructors[ci];
    if (seen.has(drv.id)) continue;
    seen.set(drv.id, { id: drv.id, name: drv.name, first: drv.first, last: drv.last, number: drv.permanentNumber, code: drv.code, teamId: team.id, nat: drv.nat });
  }
  const teamIds = [...new Set([...seen.values()].map((g) => g.teamId))];
  gridCache = {
    season: latest.year,
    asOf: `${latest.year} ${d.gp(latest.gp)?.full ?? latest.gp}`,
    drivers: [...seen.values()].sort((a, b) => teamIds.indexOf(a.teamId) - teamIds.indexOf(b.teamId) || a.last.localeCompare(b.last)),
    teams: teamIds.map((id) => ({ id, name: d.ctorName(id) })).sort((a, b) => a.name.localeCompare(b.name)),
  };
  return gridCache;
}

