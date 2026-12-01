/**
 * TODAY'S PLAYERS: the score distribution on the results screen.
 *
 * - With a Redis store connected (Vercel → Storage → Upstash for Redis, which sets KV_REST_API_URL
 *   and KV_REST_API_TOKEN; or UPSTASH_REDIS_REST_URL / _TOKEN), every finished live race is
 *   recorded once per player and the real distribution is shown once enough people have finished.
 * - Without one (or before enough players), the distribution is an ESTIMATE: thousands of
 *   simulated players answering today's questions, choosing answers in proportion to how often
 *   people are expected to say them (flattened, because players aim for rarer answers).
 */
import 'server-only';
import type { Mode } from '@/lib/daily/types';
import { rngFromString } from '@/lib/rng/seed';
import { tierFor } from '@/lib/game/scoring';
import { ALL_STAGES, GRAND_SLAM } from '@/lib/game/tiers.config';
import { dateKeyFor } from '@/lib/daily/schedule';
import { contextFor, hasRealSecret, promptsFor, verifyVerdict } from './game';

export const BUCKET = 10; // points per histogram bucket
const MIN_REAL_PLAYERS = 25;

export interface Distribution {
  source: 'players' | 'estimate';
  /** Players behind the real distribution (0 for an estimate). */
  players: number;
  /** counts[i] = number of scores in [i*BUCKET, (i+1)*BUCKET) */
  counts: number[];
  bucket: number;
}

// ------------------------------------------------------------------ Redis (REST, no SDK)
function store(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}
async function redis<T = unknown>(cmd: (string | number)[]): Promise<T | null> {
  const s = store();
  if (!s) return null;
  try {
    const res = await fetch(s.url, { method: 'POST', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), cache: 'no-store' });
    if (!res.ok) return null;
    return ((await res.json()) as { result: T }).result;
  } catch { return null; }
}
const histKey = (mode: Mode, date: string) => `gl:hist:${mode}:${date}`;
const RECORD_ONCE = "if redis.call('SET', KEYS[1], '1', 'NX', 'EX', 172800) then redis.call('HINCRBY', KEYS[2], ARGV[1], 1) redis.call('EXPIRE', KEYS[2], 7776000) return 1 end return 0";

// ------------------------------------------------------------------ estimate
const DROP: Record<string, number> = { easy: 0.04, medium: 0.08, hard: 0.14, veryhard: 0.22, wildcard: 0.18 };
const estimates = new Map<string, number[]>();

export function estimate(mode: Mode, dayIndex: number): number[] {
  const k = `${mode}:${dayIndex}`;
  const hit = estimates.get(k);
  if (hit) return hit;
  const items = promptsFor(mode, dayIndex);
  const questions = items.map((item, i) => {
    const ctx = contextFor(mode, dayIndex, i);
    const ids = [...ctx.prompt.pool];
    const w = ids.map((id) => Math.pow(ctx.score.share.get(id) ?? 0, 0.45));
    const total = w.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const cum = w.map((x) => (acc += x / total));
    const pts = ids.map((id) => (id === ctx.gemId ? GRAND_SLAM.points : tierFor(ctx.score.pct.get(id) ?? 0).points));
    return { cum, pts, drop: (DROP[item.difficulty] ?? 0.1) + (mode === 'niche' ? 0.08 : 0) };
  });
  const rnd = rngFromString(`gridlion-estimate-${k}`);
  const n = 4000;
  const counts: number[] = [];
  for (let s = 0; s < n; s++) {
    let score = 0;
    for (const q of questions) {
      if (rnd() < q.drop) continue;
      const r = rnd();
      let lo = 0, hi = q.cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (q.cum[mid] < r) lo = mid + 1; else hi = mid; }
      score += q.pts[lo];
    }
    const b = Math.floor(score / BUCKET);
    counts[b] = (counts[b] ?? 0) + 1;
  }
  for (let i = 0; i < counts.length; i++) counts[i] ??= 0;
  estimates.set(k, counts);
  if (estimates.size > 60) estimates.delete(estimates.keys().next().value!);
  return counts;
}

export async function distribution(mode: Mode, dayIndex: number): Promise<Distribution> {
  const raw = await redis<string[]>(['HGETALL', histKey(mode, dateKeyFor(dayIndex))]);
  if (raw && raw.length) {
    const counts: number[] = [];
    let players = 0;
    for (let i = 0; i < raw.length; i += 2) {
      const b = Number(raw[i]);
      const c = Number(raw[i + 1]);
      if (!Number.isFinite(b) || !Number.isFinite(c) || b < 0 || b > 400) continue;
      counts[b] = (counts[b] ?? 0) + c;
      players += c;
    }
    for (let i = 0; i < counts.length; i++) counts[i] ??= 0;
    if (players >= MIN_REAL_PLAYERS) return { source: 'players', players, counts, bucket: BUCKET };
  }
  return { source: 'estimate', players: 0, counts: estimate(mode, dayIndex), bucket: BUCKET };
}

/** Share of the distribution below `points` (ties count half), 0–100. */
export function percentile(d: Distribution, points: number): number {
  const total = d.counts.reduce((a, b) => a + b, 0);
  if (!total) return 50;
  const b = Math.floor(points / d.bucket);
  let below = 0;
  for (let i = 0; i < Math.min(b, d.counts.length); i++) below += d.counts[i];
  const same = d.counts[b] ?? 0;
  return Math.round(((below + same / 2) / total) * 100);
}

export interface FinishAnswer { tier?: unknown; key?: unknown; sig?: unknown }

/** Verifies a finished race (every correct answer must carry a valid signature) and scores it. */
export function scoreRace(mode: Mode, dayIndex: number, answers: unknown): number {
  if (!Array.isArray(answers) || answers.length > 7) return 0;
  const date = dateKeyFor(dayIndex);
  let points = 0;
  answers.forEach((a: FinishAnswer | null, i) => {
    if (!a || typeof a.tier !== 'string' || typeof a.key !== 'string' || typeof a.sig !== 'string') return;
    if (a.key.length > 80 || a.sig.length > 40) return;
    if (!verifyVerdict(mode, date, i, a.tier, a.key, a.sig)) return;
    points += ALL_STAGES.find((s) => s.id === a.tier)?.points ?? 0;
  });
  return points;
}

/** Records a finished live race once per player id. Silently does nothing without a store. */
export async function record(mode: Mode, dayIndex: number, pid: string, points: number): Promise<void> {
  if (!store() || !hasRealSecret()) return;
  const date = dateKeyFor(dayIndex);
  await redis(['EVAL', RECORD_ONCE, 2, `gl:done:${mode}:${date}:${pid}`, histKey(mode, date), Math.floor(points / BUCKET)]);
}
