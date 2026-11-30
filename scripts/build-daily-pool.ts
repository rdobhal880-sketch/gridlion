/**
 * Builds the curated DAILY pool (data/generated/daily-pool.json): 400+ prompts, each with a
 * Purple Lap gem and a data-derived fun fact, sorted into difficulty buckets.
 *
 * Hand overrides: data/manual/daily-overrides.json can force a gem/fact, or exclude a prompt.
 *
 *   npm run build-daily
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { TEMPLATES, promptKey, resolvePrompt, type PromptSpec } from '../src/lib/game/prompts/templates';
import { rankGems, scorePool } from '../src/lib/game/scoring';
import { gemFact } from '../src/lib/game/facts';
import { rngFromString, seededShuffle } from '../src/lib/rng/seed';
import type { DailyPoolItem, Difficulty } from '../src/lib/daily/types';

const ROOT = resolve(__dirname, '..');
const db = loadDatabaseNode();
const overridesPath = join(ROOT, 'data/manual/daily-overrides.json');
const overrides: { exclude?: string[]; gems?: Record<string, { gem: string; fact?: string }> } =
  existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, 'utf8')) : {};
const excluded = new Set(overrides.exclude ?? []);

/** Targets per bucket (ratio 1 easy : 2 medium : 2 hard : 1 very hard : 1 wildcard). */
const TARGET: Record<Difficulty, number> = { easy: 64, medium: 128, hard: 128, veryhard: 64, wildcard: 64 };
/** Max prompts from one template so the pool stays varied. */
const PER_TEMPLATE_CAP = 22;
/**
 * Max prompts per category across the whole pool. The schedule needs 7 different categories a day,
 * so no category may be needed more than about once a day.
 */
const PER_CATEGORY_CAP = 60;
const catUse = new Map<string, number>();
/** Max times one entity can be the gem across the whole pool. */
const GEM_REUSE_CAP = 2;
/** Familiarity at which an answer counts as an obvious "way in". */
const OBVIOUS_FAMILIARITY = 55;

/** How recognisable a prompt's subject is (Ferrari > Onyx): mean familiarity of entity params. */
function appeal(p: Record<string, string | number>): number {
  const fams: number[] = [];
  for (const v of Object.values(p)) {
    for (const kind of ['constructor', 'driver', 'circuit', 'grandprix', 'engine'] as const) {
      const e = db.get(kind, String(v));
      if (e) { fams.push(e.familiarity); break; }
    }
  }
  return fams.length ? fams.reduce((a, b) => a + b, 0) / fams.length / 100 : 0.7;
}

function difficultyOf(obvious: number): Exclude<Difficulty, 'wildcard'> {
  if (obvious >= 12) return 'easy';
  if (obvious >= 6) return 'medium';
  if (obvious >= 3) return 'hard';
  return 'veryhard';
}

const candidates: (DailyPoolItem & { _rank: number; _gems: string[] })[] = [];
const gemUse = new Map<string, number>();
const rng = rngFromString('gridlion-daily-pool-v1');

for (const t of TEMPLATES) {
  if (t.category === 'race') continue; // single-race trivia is Unlimited-only
  for (const p of t.slots(db)) {
    const spec: PromptSpec = { t: t.id, p };
    const key = promptKey(spec);
    if (excluded.has(key)) continue;
    const rp = resolvePrompt(spec, db);
    const n = rp.pool.size;
    if (n < 10 || n > 450) continue; // daily sweet spot: enough answers, not overwhelming
    const ents = [...rp.pool].map((id) => db.get(rp.kind, id)!);
    const ps = scorePool(ents);
    const ov = overrides.gems?.[key];
    const gems = ov ? [{ id: ov.gem, score: 1 }] : rankGems(ents, ps).slice(0, 6);
    if (!gems.length) continue;
    const obvious = ents.filter((e) => e.familiarity >= OBVIOUS_FAMILIARITY).length;
    if (obvious === 0 && !t.wildcard) continue; // no "way in" for casual players: unfair for a daily
    const difficulty: Difficulty = t.wildcard || t.kind !== 'driver' ? 'wildcard' : difficultyOf(obvious);
    candidates.push({
      key, spec, text: rp.text, kind: rp.kind, category: t.category, difficulty, poolSize: n, obvious,
      gem: { id: gems[0].id, name: '', fact: ov?.fact ?? '' },
      _gems: gems.map((g) => g.id),
      _rank: 0.6 * appeal(p) + 0.4 * Math.min(1, gems[0].score) + rng() * 0.15,
    });
  }
}

const out: DailyPoolItem[] = [];
const report: Record<string, string> = {};
for (const bucket of ['wildcard', 'veryhard', 'easy', 'hard', 'medium'] as Difficulty[]) {
  const inBucket = seededShuffle(candidates.filter((c) => c.difficulty === bucket), rng).sort((a, b) => b._rank - a._rank);
  const perTemplate = new Map<string, number>();
  const chosen: DailyPoolItem[] = [];
  for (const c of inBucket) {
    if (chosen.length >= TARGET[bucket]) break;
    const k = perTemplate.get(c.spec.t) ?? 0;
    if (k >= PER_TEMPLATE_CAP) continue;
    if ((catUse.get(c.category) ?? 0) >= PER_CATEGORY_CAP) continue;
    const gemId = c._gems.find((g) => (gemUse.get(`${c.kind}:${g}`) ?? 0) < GEM_REUSE_CAP);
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
  report[bucket] = `${chosen.length}/${TARGET[bucket]} (from ${inBucket.length} candidates, ${perTemplate.size} templates)`;
  out.push(...chosen);
}

writeFileSync(join(ROOT, 'data/generated/daily-pool.json'), JSON.stringify(out));
console.log(`Daily pool: ${out.length} prompts`, report);
