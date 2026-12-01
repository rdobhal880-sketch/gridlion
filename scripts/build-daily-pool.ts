/**
 * Builds the two curated DAILY pools (version 2, used from 1 Dec 2026 — GP #31):
 *   data/generated/daily-pool-normal-v2.json — for the average fan: famous subjects, 1980 onwards,
 *                                              plenty of obvious answers, no tricky stacked questions
 *   data/generated/daily-pool-niche-v2.json  — for the anoraks: no easy questions, older eras,
 *                                              stacked constraints, single races, rare gems
 * The v1 files (daily-pool-*-v1.json) are FROZEN: they serve every archive day before GP #31 and
 * must never be rebuilt.
 * Each prompt has a Purple Lap gem with a data-derived fun fact, sorted into difficulty buckets.
 * Niche never reuses a Normal prompt.
 *
 * Hand overrides: data/manual/daily-overrides.json can force a gem/fact, or exclude a prompt.
 *
 *   npm run build-daily
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { resolvePrompt } from '../src/lib/game/prompts/templates';
import { gemFact } from '../src/lib/game/facts';
import { rngFromString, seededShuffle } from '../src/lib/rng/seed';
import type { DailyPoolItem, Difficulty, Mode } from '../src/lib/daily/types';
import { MODES, candidatesFor, overrides } from './lib/pool-candidates';

const ROOT = resolve(__dirname, '..');
const db = loadDatabaseNode();

function buildPool(mode: Mode, avoid: Set<string>): DailyPoolItem[] {
  const cfg = MODES[mode];
  const rng = rngFromString(`gridlion-daily-pool-v3-${mode}`);
  const candidates = candidatesFor(db, mode, avoid, rng);

  const out: DailyPoolItem[] = [];
  const report: Record<string, string> = {};
  const gemUse = new Map<string, number>();
  const catUse = new Map<string, number>();
  // Fill the scarcest buckets (fewest candidates per slot) first, so caps don't starve them.
  const order = (Object.keys(cfg.target) as Difficulty[]).sort((a, b) =>
    candidates.filter((c) => c.difficulty === a).length / cfg.target[a] - candidates.filter((c) => c.difficulty === b).length / cfg.target[b]);
  for (const bucket of order) {
    const inBucket = seededShuffle(candidates.filter((c) => c.difficulty === bucket), rng).sort((a, b) => b._rank - a._rank);
    const perTemplate = new Map<string, number>();
    const chosen: DailyPoolItem[] = [];
    for (const c of inBucket) {
      if (chosen.length >= cfg.target[bucket]) break;
      const k = perTemplate.get(c.spec.t) ?? 0;
      if (k >= cfg.perTemplateCap) continue;
      if ((catUse.get(c.category) ?? 0) >= cfg.perCategoryCap) continue;
      const gemId = c._gems.find((g) => (gemUse.get(`${c.kind}:${g}`) ?? 0) < 2);
      if (!gemId) continue;
      gemUse.set(`${c.kind}:${gemId}`, (gemUse.get(`${c.kind}:${gemId}`) ?? 0) + 1);
      perTemplate.set(c.spec.t, k + 1);
      catUse.set(c.category, (catUse.get(c.category) ?? 0) + 1);
      const rp = resolvePrompt(c.spec, db);
      const gemEnt = db.get(c.kind, gemId)!;
      const fact = overrides.gems?.[c.key]?.fact ?? gemFact(gemEnt, rp, db);
      const { _rank, _gems, ...item } = c;
      chosen.push({ ...item, gem: { id: gemId, name: gemEnt.name, fact } });
    }
    report[bucket] = `${chosen.length}/${cfg.target[bucket]} (from ${inBucket.length} candidates, ${perTemplate.size} templates)`;
    out.push(...chosen);
  }
  writeFileSync(join(ROOT, `data/generated/daily-pool-${mode}-v2.json`), JSON.stringify(out));
  console.log(`Daily pool (${mode}): ${out.length} prompts`, report);
  return out;
}

const normal = buildPool('normal', new Set());
buildPool('niche', new Set(normal.map((p) => p.key)));
