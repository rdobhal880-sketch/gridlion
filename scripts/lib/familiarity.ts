/**
 * Familiarity scoring (build time). Weights live in src/lib/game/familiarity.config.ts.
 */
import {
  DRIVER_PROMINENCE, FAMILIARITY_WEIGHTS, PAGEVIEWS_LOG_RANGE, RECENCY_HALF_LIFE_YEARS,
} from '../../src/lib/game/familiarity.config';
import type { EntityKind } from '../../src/lib/data/types';

export interface FamInputs {
  kind: EntityKind;
  currentSeason: number;
  lastYear: number;
  starts: number;
  wins?: number;
  podiums?: number;
  poles?: number;
  titles?: number;
  indyOnly?: boolean;
  /** Hand-rated 0–100 (data/manual/fame.json). */
  fame?: number;
  /** Average monthly Wikipedia pageviews (data/manual/pageviews.json). */
  pageviews?: number;
  cult?: boolean;
}

export interface FamComponents {
  promRaw: number;
  recency: number;
  fame?: number;
  pageviews?: number;
  cult: boolean;
  indyOnly: boolean;
}

export function famComponents(i: FamInputs): FamComponents {
  const P = DRIVER_PROMINENCE;
  const achievements = Math.min(
    P.cap,
    (i.wins ?? 0) * P.win + (i.titles ?? 0) * P.title + (i.podiums ?? 0) * P.podium + (i.poles ?? 0) * P.pole,
  );
  const promRaw = P.logStarts * Math.log1p(i.starts) + achievements;
  const yearsSince = Math.max(0, i.currentSeason - i.lastYear);
  const recency = 100 * Math.pow(0.5, yearsSince / RECENCY_HALF_LIFE_YEARS);
  let pv: number | undefined;
  if (i.pageviews !== undefined && i.pageviews > 0) {
    const { min, max } = PAGEVIEWS_LOG_RANGE;
    pv = Math.max(0, Math.min(100, ((Math.log10(i.pageviews) - min) / (max - min)) * 100));
  }
  return { promRaw, recency, fame: i.fame, pageviews: pv, cult: !!i.cult, indyOnly: !!i.indyOnly };
}

type WithFam = { familiarity: number; famParts?: Record<string, number>; cult?: boolean; _fc?: FamComponents };

/**
 * Turns raw components into the final 0–100 familiarity for one entity kind.
 * Prominence is converted to a percentile within the kind; missing components are dropped and
 * the remaining weights re-normalised.
 */
export function finalizeFamiliarity(list: WithFam[], opts: { hasFameList: boolean }): void {
  const sorted = [...list].sort((a, b) => a._fc!.promRaw - b._fc!.promRaw);
  const promPct = new Map<WithFam, number>();
  sorted.forEach((e, i) => promPct.set(e, sorted.length > 1 ? (i / (sorted.length - 1)) * 100 : 50));

  const W = FAMILIARITY_WEIGHTS;
  for (const e of list) {
    const c = e._fc!;
    const prom = promPct.get(e)!;
    const parts: Record<string, number> = { prominence: prom, recency: c.recency };
    // Everyone well known is hand-rated in fame.json, so an UNRATED entity is by construction not
    // famous: give it a low default instead of letting its stats alone decide.
    const fame = c.fame ?? (opts.hasFameList ? 15 + 0.2 * prom + 0.15 * c.recency : undefined);
    if (fame !== undefined) parts.fame = fame;
    // Until real Wikipedia pageviews are fetched, the fame rating stands in for them too.
    const pv = c.pageviews ?? fame;
    if (pv !== undefined) parts.pageviews = pv;
    let num = 0;
    let den = 0;
    for (const [k, v] of Object.entries(parts)) {
      const w = (W as Record<string, number>)[k] ?? 0;
      num += w * v;
      den += w;
    }
    let fam = den ? num / den : 0;
    // Indy-500-only drivers (1950–60) are World Championship starters but almost unknown to F1 fans.
    if (c.indyOnly) fam *= 0.55;
    // Cult answers are thought of far more often than their stats suggest.
    if (c.cult) fam = Math.min(100, fam + 15);
    e.familiarity = Math.round(fam * 10) / 10;
    e.famParts = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)]));
    if (c.cult) e.cult = true;
    delete e._fc;
  }
}
