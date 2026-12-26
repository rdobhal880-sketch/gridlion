/**
 * ENDLESS QUESTIONS for Unlimited and head-to-head rooms. The catalogues hold every prompt that
 * passes each mode's rules (built by scripts/build-unlimited.ts from the database, never written by
 * hand). Each player's run is its own shuffle of the whole catalogue, so questions don't repeat
 * until every one has been seen, then a fresh shuffle starts: the stream never ends.
 */
import 'server-only';
import type { Mode } from '@/lib/daily/types';
import type { EntityKind } from '@/lib/data/types';
import { resolvePrompt, type PromptSpec } from '@/lib/game/prompts/templates';
import { buildContext, type PromptContext } from '@/lib/game/evaluate';
import { gemFact } from '@/lib/game/facts';
import { rngFromString, seededShuffle } from '@/lib/rng/seed';
import { getDb } from './game';

import normal from '../../data/generated/unlimited-normal.json';
import niche from '../../data/generated/unlimited-niche.json';
import deny from '../../data/manual/denylist.json';

export interface CatalogueItem { s: PromptSpec; d: string; g: string }
const CATALOGUE: Record<Mode, CatalogueItem[]> = { normal: normal as CatalogueItem[], niche: niche as CatalogueItem[] };

export const catalogueSize = (mode: Mode) => CATALOGUE[mode].length;
export const catalogueItems = (mode: Mode): readonly CatalogueItem[] => CATALOGUE[mode];

export interface CatalogueQuestion { text: string; kind: EntityKind; difficulty: string }

export function question(mode: Mode, i: number): CatalogueQuestion {
  const item = CATALOGUE[mode][i];
  if (!item) throw new RangeError('Unknown question');
  const rp = resolvePrompt(item.s, getDb());
  return { text: rp.text, kind: rp.kind, difficulty: item.d };
}

const ctxCache = new Map<string, PromptContext>();
export function catalogueContext(mode: Mode, i: number): PromptContext {
  const key = `${mode}:${i}`;
  const hit = ctxCache.get(key);
  if (hit) { ctxCache.delete(key); ctxCache.set(key, hit); return hit; }
  const item = CATALOGUE[mode][i];
  if (!item) throw new RangeError('Unknown question');
  const d = getDb();
  const ctx = buildContext(d, resolvePrompt(item.s, d), item.g, deny.pairs);
  ctxCache.set(key, ctx);
  if (ctxCache.size > 300) ctxCache.delete(ctxCache.keys().next().value!);
  return ctx;
}

/** The question's hidden gem (its Grand Slam answer) and a fact about it, shown once it's over. */
export function gem(mode: Mode, i: number): { name: string; fact: string } {
  const ctx = catalogueContext(mode, i);
  const e = ctx.db.get(ctx.prompt.kind, ctx.gemId!);
  if (!e) return { name: '', fact: '' };
  return { name: e.name, fact: gemFact(e, ctx.prompt, ctx.db) };
}

const RAMP: Record<string, number> = { easy: 0, medium: 1, wildcard: 2, hard: 3, veryhard: 4 };

export const rampOf = (difficulty: string) => RAMP[difficulty] ?? 2;

/** Shuffle a catalogue, then sort each block of `block` into an easy → hard ramp. */
function ramped(mode: Mode, seed: string, block = 7): number[] {
  const cat = CATALOGUE[mode];
  const order = seededShuffle(cat.map((_, i) => i), rngFromString(seed));
  const out: number[] = [];
  for (let k = 0; k < order.length; k += block) {
    out.push(...order.slice(k, k + block).sort((a, b) => (RAMP[cat[a].d] ?? 2) - (RAMP[cat[b].d] ?? 2)));
  }
  return out;
}

const orders = new Map<string, number[]>();
/** The n-th question (0, 1, 2 … forever) of the run with this seed. */
export function streamIndex(mode: Mode, seed: string, n: number): number {
  const size = CATALOGUE[mode].length;
  const lap = Math.floor(n / size);
  const key = `${mode}:${seed}:${lap}`;
  let order = orders.get(key);
  if (!order) {
    order = ramped(mode, `gridlion-unlimited:${seed}:${lap}`);
    orders.set(key, order);
    if (orders.size > 64) orders.delete(orders.keys().next().value!);
  }
  return order[n % size];
}

/** `count` different questions for a room, in an easy → hard ramp. */
export function roomQuestions(mode: Mode, seed: string, count: number): number[] {
  const cat = CATALOGUE[mode];
  const picked = seededShuffle(cat.map((_, i) => i), rngFromString(`gridlion-room:${seed}`)).slice(0, count);
  return picked.sort((a, b) => (RAMP[cat[a].d] ?? 2) - (RAMP[cat[b].d] ?? 2));
}
