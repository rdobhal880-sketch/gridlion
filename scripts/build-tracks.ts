/**
 * Builds the track list for the background picker: every circuit F1 has raced on (f1db), whether
 * it is on the current season's calendar (including rounds still to come), and — where the open
 * bacinger/f1-circuits dataset (MIT) has it — the real track outline as an SVG path.
 *
 *   npx tsx scripts/build-tracks.ts      (needs vendor/f1db: npm run fetch-f1db)
 *
 * Writes src/lib/scene/tracks.data.json (small, shipped to the browser) and
 * src/lib/scene/track-outlines.json (loaded only by the picker).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const F1DB = 'vendor/f1db/src/data';
const circuits = JSON.parse(readFileSync('data/generated/circuits.json', 'utf8')) as { id: string; name: string; full: string; place: string; country: string; type: string; years: number[] }[];
const countries = JSON.parse(readFileSync('data/generated/countries.json', 'utf8')) as Record<string, { name: string }>;

// Current season calendar, future rounds included.
const seasons = readdirSync(join(F1DB, 'seasons')).filter((s) => /^\d{4}$/.test(s)).map(Number).sort((a, b) => a - b);
const season = seasons[seasons.length - 1];
const calendar = new Map<string, { round: number; date: string }>();
const racesDir = join(F1DB, 'seasons', String(season), 'races');
for (const d of readdirSync(racesDir)) {
  if (!statSync(join(racesDir, d)).isDirectory()) continue;
  const r = parse(readFileSync(join(racesDir, d, 'race.yml'), 'utf8'), { schema: 'failsafe' }) as Record<string, string>;
  calendar.set(r.circuitId, { round: Number(r.round), date: String(r.date) });
}

// Outline dataset id → f1db circuit id.
const GEO: Record<string, string> = {
  'au-1953': 'melbourne', 'bh-2002': 'bahrain', 'cn-2004': 'shanghai', 'es-1991': 'catalunya', 'mc-1929': 'monaco', 'ca-1978': 'montreal',
  'fr-1969': 'paul-ricard', 'at-1969': 'spielberg', 'gb-1948': 'silverstone', 'de-1932': 'hockenheimring', 'hu-1986': 'hungaroring',
  'be-1925': 'spa-francorchamps', 'it-1922': 'monza', 'sg-2008': 'marina-bay', 'ru-2014': 'sirius', 'jp-1962': 'suzuka', 'us-2012': 'austin',
  'mx-1962': 'mexico-city', 'br-1940': 'interlagos', 'ae-2009': 'yas-marina', 'it-1953': 'imola', 'de-1927': 'nurburgring', 'pt-2008': 'portimao',
  'it-1914': 'mugello', 'my-1999': 'sepang', 'tr-2005': 'istanbul', 'nl-1948': 'zandvoort', 'fr-1960': 'magny-cours', 'pt-1972': 'estoril',
  'br-1977': 'jacarepagua', 'sa-2021': 'jeddah', 'us-2022': 'miami', 'qa-2004': 'lusail', 'es-2026': 'madring', 'az-2016': 'baku',
  'us-2023': 'las-vegas', 'us-1909': 'indianapolis', 'ar-1952': 'buenos-aires', 'za-1961': 'kyalami', 'us-1956': 'watkins-glen',
};

/** Lon/lat line → SVG path in a 100×100 box (equirectangular, north up), lightly simplified. */
function toPath(coords: [number, number][]): string {
  const lat0 = coords.reduce((s, c) => s + c[1], 0) / coords.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const pts = coords.map(([lon, lat]) => [lon * k, -lat]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = 92 / Math.max(maxX - minX, maxY - minY);
  const ox = (100 - (maxX - minX) * scale) / 2, oy = (100 - (maxY - minY) * scale) / 2;
  const out = pts.map(([x, y]) => [ox + (x - minX) * scale, oy + (y - minY) * scale]);
  return out.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + 'Z';
}

const outlines: Record<string, string> = {};
const dir = 'data/external/f1-circuits';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.geojson'))) {
  const id = GEO[f.replace('.geojson', '')];
  if (!id) continue;
  const g = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const feat = g.features?.[0] ?? g;
  const geom = feat.geometry;
  const line = geom.type === 'LineString' ? geom.coordinates : geom.type === 'MultiLineString' ? geom.coordinates[0] : geom.coordinates[0];
  outlines[id] = toPath(line);
}

const tracks = circuits
  .map((c) => {
    const cal = calendar.get(c.id);
    return {
      id: c.id, name: c.name, full: c.full, place: c.place, country: countries[c.country]?.name ?? c.country, type: c.type,
      first: c.years[0], last: Math.max(c.years[c.years.length - 1], cal ? season : 0), current: !!cal,
      ...(cal ? { round: cal.round, date: cal.date } : {}),
    };
  })
  .sort((a, b) => (a.current === b.current ? (a.current ? (a.round ?? 0) - (b.round ?? 0) : a.name.localeCompare(b.name)) : a.current ? -1 : 1));

writeFileSync('src/lib/scene/tracks.data.json', JSON.stringify({ season, tracks }));
writeFileSync('src/lib/scene/track-outlines.json', JSON.stringify(outlines));
const missing = Object.values(GEO).filter((id) => !circuits.some((c) => c.id === id));
console.log(`Tracks: ${tracks.length} (${tracks.filter((t) => t.current).length} on the ${season} calendar), outlines: ${Object.keys(outlines).length}${missing.length ? `, unmatched: ${missing}` : ''}`);
if (!existsSync(F1DB)) process.exit(1);
