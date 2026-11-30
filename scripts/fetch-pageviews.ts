/**
 * Fetches 12 months of English-Wikipedia pageviews per entity (Wikimedia REST API) and writes
 * data/manual/pageviews.json. When present, build-data uses it as the 35% "pageviews" component
 * of familiarity (otherwise the hand-rated fame score stands in for it).
 *
 *   npm run fetch-pageviews      (then: npm run build-data && npm run build-daily)
 *
 * Article titles are found through Wikidata (search by name + "racing driver" etc.) and can be
 * pinned by hand in data/manual/wikipedia-titles.json: { "driver": { "nicola-larini": "Nicola_Larini" } }.
 * Wikimedia asks for a descriptive User-Agent and a modest request rate; we do ~5 req/s.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import type { EntityKind } from '../src/lib/data/types';

const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, 'data/manual/pageviews.json');
const TITLES = join(ROOT, 'data/manual/wikipedia-titles.json');
const UA = 'GRIDLION/1.0 (F1 rarity game; build-time data script)';
const db = loadDatabaseNode();

const pinned: Record<string, Record<string, string>> = existsSync(TITLES) ? JSON.parse(readFileSync(TITLES, 'utf8')) : {};
const out: Record<string, Record<string, number>> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string): Promise<any> {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (!res.ok) return null;
    return res.json();
  }
  return null;
}

const SUFFIX: Record<EntityKind, string> = {
  driver: ' (racing driver)', constructor: ' (Formula One team)', circuit: '', engine: '', grandprix: '', car: '',
};

/** Try likely article titles; return the first that has pageview data. */
async function monthlyAverage(kind: EntityKind, id: string, name: string, full?: string): Promise<number | null> {
  const end = new Date();
  const start = new Date(end.getTime() - 365 * 86_400_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 7).replace('-', '') + '0100';
  const titles = [pinned[kind]?.[id], `${name}${SUFFIX[kind]}`, name, full].filter(Boolean) as string[];
  for (const t of titles) {
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(t.replace(/ /g, '_'))}/monthly/${fmt(start)}/${fmt(end)}`;
    const j = await get(url);
    await sleep(200);
    const items: { views: number }[] | undefined = j?.items;
    if (items?.length) return items.reduce((s, x) => s + x.views, 0) / items.length;
  }
  return null;
}

async function main() {
  const kinds: EntityKind[] = ['driver', 'constructor', 'circuit', 'engine', 'grandprix', 'car'];
  for (const kind of kinds) {
    out[kind] ??= {};
    const list = db.entities(kind);
    let done = 0;
    for (const e of list) {
      if (out[kind][e.id] !== undefined && !process.argv.includes('--refresh')) continue;
      const v = await monthlyAverage(kind, e.id, e.name, (e as { full?: string }).full);
      if (v !== null) out[kind][e.id] = Math.round(v);
      if (++done % 50 === 0) { writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(`${kind}: ${done}/${list.length}`); }
    }
    writeFileSync(OUT, JSON.stringify(out, null, 1));
  }
  console.log('Pageviews saved to', OUT);
}
main().catch((e) => { console.error(e); process.exit(1); });
