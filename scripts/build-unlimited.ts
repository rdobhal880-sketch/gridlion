/**
 * Builds the UNLIMITED catalogues used by Unlimited mode and head-to-head rooms:
 *   data/generated/unlimited-normal.json, data/generated/unlimited-niche.json
 * Every prompt that passes the mode's rules (not just the few hundred picked for the daily
 * pools), each with its Grand Slam gem. The server serves them as an endless shuffled stream.
 *
 *   npm run build-unlimited
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { rngFromString } from '../src/lib/rng/seed';
import type { Mode } from '../src/lib/daily/types';
import { candidatesFor } from './lib/pool-candidates';

const ROOT = resolve(__dirname, '..');
const db = loadDatabaseNode();

export interface CatalogueItem { s: { t: string; p: Record<string, string | number> }; d: string; g: string }

for (const mode of ['normal', 'niche'] as Mode[]) {
  // Unlimited Normal is a little broader than the daily pool (older seasons, less famous subjects),
  // but keeps the same "always a way in" rule and leaves out the fiddly stacked questions.
  const tweak = mode === 'normal' ? { minEra: 1960, minAppeal: 0.38, minObvious: 3, maxPool: 900 } : {};
  const cands = candidatesFor(db, mode, new Set(), rngFromString(`gridlion-unlimited-${mode}`), tweak);
  const items: CatalogueItem[] = cands
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((c) => ({ s: c.spec, d: c.difficulty, g: c._gems[0] }));
  writeFileSync(join(ROOT, `data/generated/unlimited-${mode}.json`), JSON.stringify(items));
  const by: Record<string, number> = {};
  for (const i of items) by[i.d] = (by[i.d] ?? 0) + 1;
  console.log(`Unlimited (${mode}): ${items.length} questions`, by);
}
