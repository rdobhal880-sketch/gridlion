/** Node-only loader (tests, scripts, server). */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Database } from './types';
import { F1DB } from './db';

let cached: F1DB | null = null;

export function loadDatabaseNode(dir = resolve(__dirname, '../../../data/generated')): F1DB {
  if (cached) return cached;
  const j = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const raw: Database = {
    meta: j('meta.json'), countries: j('countries.json'), drivers: j('drivers.json'),
    constructors: j('constructors.json'), circuits: j('circuits.json'), engines: j('engines.json'),
    grandsPrix: j('grands-prix.json'), cars: j('cars.json'), races: j('races.json'),
  };
  cached = new F1DB(raw);
  return cached;
}
