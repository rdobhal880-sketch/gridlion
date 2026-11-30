/**
 * Prompt-relative rarity → tier → speed. Rarity is ALWAYS relative to the prompt's pool.
 */
import type { AnyEntity } from '../data/types';
import {
  PURPLE_LAP, PURPLE_LAP_BONUS, RARITY_RANK_BLEND, RARITY_SOFTMAX_T, TIERS, type TierDef,
} from './tiers.config';

export interface PoolScore {
  /** Pool ids, most familiar first. */
  order: string[];
  /** Rarity percentile 0–100 per id. */
  pct: Map<string, number>;
  /** Estimated (or observed) share of players giving each answer, 0–1. */
  share: Map<string, number>;
  /** True when `share` comes from real player counts. */
  observed: boolean;
}

/**
 * @param entities valid answers for the prompt
 * @param counts optional observed answer counts (backend); used when they add up to ≥ 200 answers
 */
export function scorePool(entities: AnyEntity[], counts?: Map<string, number>): PoolScore {
  const order = [...entities].sort((a, b) => b.familiarity - a.familiarity || a.id.localeCompare(b.id));
  const total = counts ? [...counts.values()].reduce((s, n) => s + n, 0) : 0;
  const observed = !!counts && total >= 200;
  const share = new Map<string, number>();
  if (observed) {
    // Add-one smoothing so never-picked answers still sit in a sensible order.
    const denom = total + order.length;
    for (const e of order) share.set(e.id, ((counts!.get(e.id) ?? 0) + 1) / denom);
    order.sort((a, b) => share.get(b.id)! - share.get(a.id)! || b.familiarity - a.familiarity);
  } else {
    const max = order.length ? order[0].familiarity : 0;
    const w = order.map((e) => Math.exp((e.familiarity - max) / RARITY_SOFTMAX_T));
    const sum = w.reduce((s, x) => s + x, 0) || 1;
    order.forEach((e, i) => share.set(e.id, w[i] / sum));
  }
  const pct = new Map<string, number>();
  let cum = 0;
  const n = order.length;
  order.forEach((e, i) => {
    // Share of players who'd give a MORE familiar answer (the top answer is always 0).
    const massPct = 100 * cum;
    cum += share.get(e.id)!;
    const rankPct = n > 1 ? (100 * i) / (n - 1) : 50;
    pct.set(e.id, Math.max(0, Math.min(100, RARITY_RANK_BLEND * rankPct + (1 - RARITY_RANK_BLEND) * massPct)));
  });
  return { order: order.map((e) => e.id), pct, share, observed };
}

export function tierFor(pct: number): TierDef {
  for (const t of TIERS) if (pct < t.maxPct) return t;
  return TIERS[TIERS.length - 1];
}

/** Speed gain for a percentile: interpolated inside its tier. */
export function speedFor(pct: number): number {
  const i = TIERS.findIndex((t) => pct < t.maxPct);
  const idx = i === -1 ? TIERS.length - 1 : i;
  const t = TIERS[idx];
  const lo = idx === 0 ? 0 : TIERS[idx - 1].maxPct;
  const f = Math.max(0, Math.min(1, (pct - lo) / (t.maxPct - lo)));
  return Math.round(t.speed[0] + f * (t.speed[1] - t.speed[0]));
}

export const purpleLapSpeed = () => PURPLE_LAP.speed[0] + PURPLE_LAP_BONUS;

// ------------------------------------------------------------------ the gem (Purple Lap)

export interface GemPick { id: string; score: number }

/**
 * Pick the daily gem: NOT simply the rarest answer. Rarity × fun, and it must be gettable:
 * familiar enough that real players could plausibly think of it.
 */
export function chooseGem(entities: AnyEntity[], ps: PoolScore, minFamiliarity = 22): GemPick | null {
  return rankGems(entities, ps, minFamiliarity)[0] ?? null;
}

/** All gem candidates, best first. */
export function rankGems(entities: AnyEntity[], ps: PoolScore, minFamiliarity = 22): GemPick[] {
  const out: GemPick[] = [];
  for (const e of entities) {
    const pct = ps.pct.get(e.id) ?? 0;
    if (pct < 60 || e.familiarity < minFamiliarity) continue;
    if ((e as { indyOnly?: boolean }).indyOnly) continue;
    // Bell curve peaking around the Pole/Parc Fermé boundary.
    const rarity = Math.exp(-Math.pow((pct - 86) / 12, 2));
    let fun = 1;
    if (e.cult) fun += 0.35;
    const d = e as Partial<{ wins: number; podiums: number; titles: number[]; wonOnDebut: boolean; starts: number }>;
    if (d.wonOnDebut) fun += 0.5;
    if (d.wins === 1) fun += 0.3;
    else if ((d.wins ?? 0) > 1) fun += 0.2;
    if ((d.podiums ?? 0) > 0) fun += 0.15;
    if ((d.titles?.length ?? 0) > 0) fun += 0.3;
    if (d.starts !== undefined && d.starts <= 3) fun += 0.15;
    out.push({ id: e.id, score: rarity * fun });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
