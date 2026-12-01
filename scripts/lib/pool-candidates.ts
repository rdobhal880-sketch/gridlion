/**
 * Candidate prompts for each mode: every template slot that passes the mode's rules, with its gem
 * candidates and difficulty. Shared by the Daily pool builder and the Unlimited catalogue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { F1DB } from '../../src/lib/data/db';
import { TEMPLATES, promptKey, resolvePrompt, type PromptSpec } from '../../src/lib/game/prompts/templates';
import { rankGems, scorePool } from '../../src/lib/game/scoring';
import type { DailyPoolItem, Difficulty, Mode } from '../../src/lib/daily/types';

const ROOT = resolve(__dirname, '../..');
const overridesPath = join(ROOT, 'data/manual/daily-overrides.json');
export const overrides: { exclude?: string[]; gems?: Record<string, { gem: string; fact?: string }> } =
  existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, 'utf8')) : {};
const excluded = new Set(overrides.exclude ?? []);

/** Familiarity at which an answer counts as an obvious "way in". */
const OBVIOUS_FAMILIARITY = 55;
/** Targets per bucket (ratio 1 easy : 2 medium : 2 hard : 1 very hard : 1 wildcard). */
const TARGET: Record<Difficulty, number> = { easy: 64, medium: 128, hard: 128, veryhard: 64, wildcard: 64 };

export interface ModeConfig {
  /** Templates never used in this mode. */
  skipTemplates: string[];
  /** Skip prompts with more obvious answers than this (keeps Niche from being easy). */
  maxObvious: number;
  /** Template levels allowed. */
  levels: number[];
  /** Skip these categories entirely. */
  skipCategories: string[];
  minPool: number;
  maxPool: number;
  /** Minimum number of obvious answers (familiarity ≥ 55) for driver prompts. */
  minObvious: number;
  /** Minimum mean familiarity of the prompt's subject (team, driver, circuit…), 0–1. */
  minAppeal: number;
  /** Gem must be at least this familiar (gettable). */
  gemMinFamiliarity: number;
  /** Obvious-answer thresholds for easy / medium / hard (else very hard). */
  thresholds: [number, number, number];
  perTemplateCap: number;
  perCategoryCap: number;
  /** Earliest season a year/decade-specific prompt may be about. */
  minEra: number;
  /**
   * Bucket by RELATIVE ease inside this mode (easiest 27% = easy … hardest 15% = very hard) instead of
   * fixed thresholds. Normal uses this: all its questions are approachable, so "very hard" just means
   * the hardest of an easy set.
   */
  relativeDifficulty?: boolean;
  /** Among good gem candidates, put ones at least this familiar first (Normal: gettable gems). */
  preferFamiliarGem?: number;
  /** Prompts per bucket (keep the 1 : 2 : 2 : 1 : 1 day shape). */
  target: Record<Difficulty, number>;
}

/** Stacked or specialist templates that are too fiddly for the Normal mode. */
const NORMAL_SKIP = [
  'd-circuit-pair', 'd-team-circuit', 'd-two-years', 'd-letter-decade', 'd-engine-decade', 'd-engine', 'd-engine-win',
  'd-born-like', 'd-nat-few', 'd-noneu-podium-defunct', 'd-fl-nowin', 'd-pole-nowin', 'd-circuit-decade', 'd-nat-year',
  'c-race', 'c-engine', 'c-circuit', 'car-title', 'car-year', 'e-decade', 'g-decade', 'ci-year',
];

export const MODES: Record<Mode, ModeConfig> = {
  normal: {
    levels: [1, 2, 3], skipCategories: ['race', 'oddities', 'names'], skipTemplates: NORMAL_SKIP, minPool: 10, maxPool: 500,
    minObvious: 4, maxObvious: Infinity, minAppeal: 0.5, gemMinFamiliarity: 38, preferFamiliarGem: 48, thresholds: [16, 10, 6],
    perTemplateCap: 28, perCategoryCap: 62, minEra: 1978, relativeDifficulty: true,
    target: { easy: 56, medium: 112, hard: 112, veryhard: 56, wildcard: 56 },
  },
  niche: {
    // Obscure ANSWERS to questions a fan can still read: the subject must be recognisable.
    levels: [1, 2, 3], skipCategories: [], skipTemplates: [], minPool: 8, maxPool: 600,
    minObvious: 0, maxObvious: 12, minAppeal: 0.35, gemMinFamiliarity: 12, thresholds: [7, 4, 2],
    perTemplateCap: 22, perCategoryCap: 60, minEra: 1950,
    target: TARGET,
  },
};

/** How recognisable a prompt's subject is (Ferrari > Onyx): mean familiarity of entity params. */
function appeal(db: F1DB, p: Record<string, string | number>): number {
  const fams: number[] = [];
  for (const v of Object.values(p)) {
    for (const kind of ['constructor', 'driver', 'circuit', 'grandprix', 'engine'] as const) {
      const e = db.get(kind, String(v));
      if (e) { fams.push(e.familiarity); break; }
    }
  }
  return fams.length ? fams.reduce((a, b) => a + b, 0) / fams.length / 100 : 0.7;
}

/** Year/decade a prompt is about (or null). Race params are race ids → their year. */
function eraOf(db: F1DB, p: Record<string, string | number>): number | null {
  if (p.year !== undefined) return Number(p.year);
  if (p.decade !== undefined) return Number(p.decade);
  if (p.race !== undefined) return db.races.find((r) => r.id === Number(p.race))?.year ?? null;
  return null;
}


export type Candidate = DailyPoolItem & { _rank: number; _gems: string[] };

/** Every viable prompt for `mode` (minus `avoid`), ranked; `rng` adds the same jitter the daily build always used. */
export function candidatesFor(db: F1DB, mode: Mode, avoid: Set<string>, rng: () => number, tweak: Partial<ModeConfig> = {}): Candidate[] {
  const cfg = { ...MODES[mode], ...tweak };
  const difficultyOf = (obvious: number): Exclude<Difficulty, 'wildcard'> =>
    obvious >= cfg.thresholds[0] ? 'easy' : obvious >= cfg.thresholds[1] ? 'medium' : obvious >= cfg.thresholds[2] ? 'hard' : 'veryhard';
  const candidates: Candidate[] = [];
  for (const t of TEMPLATES) {
    if (!cfg.levels.includes(t.level) || cfg.skipCategories.includes(t.category) || cfg.skipTemplates.includes(t.id)) continue;
    for (const p of t.slots(db)) {
      const spec: PromptSpec = { t: t.id, p };
      const key = promptKey(spec);
      if (excluded.has(key) || avoid.has(key)) continue;
      const era = eraOf(db, p);
      if (era !== null && era < cfg.minEra) continue;
      const ap = appeal(db, p);
      if (ap < cfg.minAppeal) continue;
      const rp = resolvePrompt(spec, db);
      const n = rp.pool.size;
      if (n < cfg.minPool || n > cfg.maxPool) continue;
      const ents = [...rp.pool].map((id) => db.get(rp.kind, id)!);
      const ps = scorePool(ents);
      const ov = overrides.gems?.[key];
      let gems = ov ? [{ id: ov.gem, score: 1 }] : rankGems(ents, ps, cfg.gemMinFamiliarity).slice(0, 6);
      if (!ov && cfg.preferFamiliarGem && gems.length) {
        const famOf = (id: string) => db.get(rp.kind, id)!.familiarity;
        const best = gems[0].score;
        gems = [...gems].sort((a, b) => {
          const fa = famOf(a.id) >= cfg.preferFamiliarGem! && a.score >= best * 0.4 ? 1 : 0;
          const fb = famOf(b.id) >= cfg.preferFamiliarGem! && b.score >= best * 0.4 ? 1 : 0;
          return fb - fa || b.score - a.score;
        });
      }
      if (!gems.length) continue;
      const obvious = ents.filter((e) => e.familiarity >= OBVIOUS_FAMILIARITY).length;
      const wildcard = !!t.wildcard || t.kind !== 'driver';
      if (!wildcard && obvious < Math.max(1, cfg.minObvious)) continue; // always leave a way in
      if (obvious > cfg.maxObvious) continue;
      const difficulty: Difficulty = wildcard ? 'wildcard' : difficultyOf(obvious);
      // Normal favours famous subjects and modern eras; Niche favours older eras and rarer gems.
      const eraBonus = era === null ? 0.5 : mode === 'normal' ? Math.min(1, (era - 1970) / 50) : Math.min(1, (2026 - era) / 60);
      const subject = mode === 'normal' ? 0.7 * ap + 0.3 * eraBonus : 0.4 * ap + 0.6 * eraBonus;
      candidates.push({
        mode, key, spec, text: rp.text, kind: rp.kind, category: t.category, difficulty, poolSize: n, obvious,
        gem: { id: gems[0].id, name: '', fact: '' }, _gems: gems.map((g) => g.id),
        _rank: 0.6 * subject + 0.4 * Math.min(1, gems[0].score) + rng() * 0.15,
      });
    }
  }

  if (cfg.relativeDifficulty) {
    const driverCands = candidates.filter((c) => c.difficulty !== 'wildcard').sort((a, b) => b.obvious - a.obvious || a.key.localeCompare(b.key));
    const n = driverCands.length;
    driverCands.forEach((c, i) => {
      const q = i / n;
      c.difficulty = q < 0.27 ? 'easy' : q < 0.56 ? 'medium' : q < 0.85 ? 'hard' : 'veryhard';
    });
  }

  return candidates;
}
