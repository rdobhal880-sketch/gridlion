/**
 * Browser loader. The database is plain JSON in /data, fetched lazily after the menu renders,
 * so it never counts against first-load JS (and is cached by the browser / CDN).
 */
import type { Database } from './types';
import type { DailyPoolItem } from '../daily/types';
import { F1DB } from './db';

const BASE = process.env.NEXT_PUBLIC_DATA_BASE ?? '/data';

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`Couldn't load ${name} (${res.status})`);
  return res.json() as Promise<T>;
}

let dbPromise: Promise<F1DB> | null = null;
let poolPromise: Promise<DailyPoolItem[]> | null = null;

export function loadDatabase(): Promise<F1DB> {
  if (!dbPromise) {
    dbPromise = Promise.all([
      getJson<Database['meta']>('meta.json'), getJson<Database['countries']>('countries.json'),
      getJson<Database['drivers']>('drivers.json'), getJson<Database['constructors']>('constructors.json'),
      getJson<Database['circuits']>('circuits.json'), getJson<Database['engines']>('engines.json'),
      getJson<Database['grandsPrix']>('grands-prix.json'), getJson<Database['races']>('races.json'),
    ]).then(([meta, countries, drivers, constructors, circuits, engines, grandsPrix, races]) =>
      new F1DB({ meta, countries, drivers, constructors, circuits, engines, grandsPrix, races }));
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

export function loadDailyPool(): Promise<DailyPoolItem[]> {
  if (!poolPromise) {
    poolPromise = getJson<DailyPoolItem[]>('daily-pool.json');
    poolPromise.catch(() => { poolPromise = null; });
  }
  return poolPromise;
}

export async function loadDenylist(): Promise<{ input: string; entity: string }[]> {
  // Small enough to bundle.
  const m = await import('../../../data/manual/denylist.json');
  return m.default.pairs;
}
