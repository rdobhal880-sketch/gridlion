/**
 * Builds GRIDLION's static database from the open-source f1db dataset.
 *
 *   npm run build-data          (expects vendor/f1db — run `npm run fetch-f1db` first)
 *
 * Output: data/generated/*.json  (committed, so the game works offline with no API calls).
 *
 * f1db (https://github.com/f1db/f1db, CC BY 4.0) covers every World Championship race since 1950
 * and is updated after each race weekend. We read its YAML source files directly.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { parse } from 'yaml';
import type {
  Car, Circuit, Constructor, Country, Driver, Engine, GrandPrix, Meta, Race, ResultRow,
} from '../src/lib/data/types';
import { POS } from '../src/lib/data/types';
import { famComponents, finalizeFamiliarity, type FamInputs } from './lib/familiarity';
import { buildAutoAliases } from './lib/aliases';

const ROOT = resolve(__dirname, '..');
const F1DB = resolve(process.env.F1DB_DIR ?? join(ROOT, 'vendor/f1db/src/data'));
const OUT = join(ROOT, 'data/generated');
const MANUAL = join(ROOT, 'data/manual');

if (!existsSync(F1DB)) {
  console.error(`f1db not found at ${F1DB}. Run: npm run fetch-f1db`);
  process.exit(1);
}

const y = (p: string): any => parse(readFileSync(p, 'utf8'));
const yIf = (p: string): any => (existsSync(p) ? y(p) : null);
const ls = (p: string) => readdirSync(p).sort();
const ymlDir = (dir: string) => ls(join(F1DB, dir)).filter((f) => f.endsWith('.yml')).map((f) => y(join(F1DB, dir, f)));

// ---------------------------------------------------------------- reference tables
const continents = Object.fromEntries(ymlDir('continents').map((c: any) => [c.id, c.name]));
const allCountries: Record<string, Country> = Object.fromEntries(
  ymlDir('countries').map((c: any) => [
    c.id,
    { id: c.id, name: c.name, demonym: c.demonym ?? null, continent: continents[c.continentId] ?? c.continentId },
  ]),
);

// ---------------------------------------------------------------- base entities
const driverSrc: any[] = ymlDir('drivers');
const ctorSrc: any[] = ymlDir('constructors');
const circuitSrc: any[] = ymlDir('circuits');
const engineSrc: any[] = ymlDir('engine-manufacturers');
const gpSrc: any[] = ymlDir('grands-prix');

const dIdx = new Map<string, number>(driverSrc.map((d, i) => [d.id, i]));
const cIdx = new Map<string, number>(ctorSrc.map((c, i) => [c.id, i]));
const eIdx = new Map<string, number>(engineSrc.map((e, i) => [e.id, i]));

// ---------------------------------------------------------------- races & results
const races: Race[] = [];
const STATUS: Record<string, number> = { DNF: POS.DNF, NC: POS.NC, DSQ: POS.DSQ, EX: POS.EX, DNS: POS.DNS, DNQ: POS.DNQ, DNPQ: POS.DNPQ, DNP: POS.DNP };
const seasons = ls(join(F1DB, 'seasons')).filter((s) => /^\d{4}$/.test(s)).map(Number);
const completedSeasons = new Set<number>();
let lastRaceWithResults = { year: 0, round: 0, gp: '', date: '' };

for (const year of seasons) {
  const racesDir = join(F1DB, 'seasons', String(year), 'races');
  if (!existsSync(racesDir)) continue;
  const raceDirs = ls(racesDir).filter((d) => statSync(join(racesDir, d)).isDirectory());
  let allHaveResults = raceDirs.length > 0;
  for (const rd of raceDirs) {
    const base = join(racesDir, rd);
    const race = y(join(base, 'race.yml'));
    const results: any[] | null = yIf(join(base, 'race-results.yml'));
    if (!results) { allHaveResults = false; continue; }
    const quali: any[] | null = yIf(join(base, 'qualifying-results.yml'));
    const grid: any[] | null = yIf(join(base, 'starting-grid-positions.yml'));
    const fl: any[] | null = yIf(join(base, 'fastest-laps.yml'));

    const poleId = quali?.find((q) => q.position === 1)?.driverId ?? grid?.find((g) => g.position === 1)?.driverId;
    const flId = fl?.find((f) => f.position === 1)?.driverId;

    const rows: ResultRow[] = results.map((r) => {
      const pos = typeof r.position === 'number' ? r.position : STATUS[String(r.position)] ?? POS.DNF;
      const di = dIdx.get(r.driverId);
      const ci = cIdx.get(r.constructorId);
      const ei = eIdx.get(r.engineManufacturerId) ?? -1;
      if (di === undefined || ci === undefined) throw new Error(`Unknown id in ${year} ${rd}: ${r.driverId}/${r.constructorId}`);
      // EX (excluded) rows only count as starts when laps were completed.
      const p = pos === POS.EX && !(r.laps > 0) ? POS.DNS : pos;
      return [di, ci, ei, p, typeof r.gridPosition === 'number' ? r.gridPosition : 0];
    });

    races.push({
      id: race.id, year, round: race.round, date: String(race.date), gp: race.grandPrixId, circuit: race.circuitId,
      pole: poleId ? dIdx.get(poleId) ?? -1 : -1,
      fl: flId ? dIdx.get(flId) ?? -1 : -1,
      rows,
    });
    lastRaceWithResults = { year, round: race.round, gp: race.grandPrixId, date: String(race.date) };
  }
  if (allHaveResults) completedSeasons.add(year);
}
races.sort((a, b) => a.year - b.year || a.round - b.round);

const started = (pos: number) => pos > 0 || pos === POS.DNF || pos === POS.NC || pos === POS.DSQ || pos === POS.EX;

const currentSeason = Math.max(...races.map((r) => r.year));
const latestCompletedSeason = Math.max(...[...completedSeasons]);

// ---------------------------------------------------------------- driver stats
interface DStat { starts: Set<number>; wins: number; podiums: Set<number>; poles: number; fls: number; teams: Set<string>; nonIndyStarts: number; first?: { race: number; pos: number } }
const ds: DStat[] = driverSrc.map(() => ({ starts: new Set(), wins: 0, podiums: new Set(), poles: 0, fls: 0, teams: new Set(), nonIndyStarts: 0 }));

for (const race of races) {
  const seenWin = new Set<number>();
  for (const [di, ci, , pos] of race.rows) {
    if (!started(pos)) continue;
    const s = ds[di];
    if (!s.starts.has(race.id)) {
      s.starts.add(race.id);
      if (race.gp !== 'indianapolis') s.nonIndyStarts++;
      if (!s.first) s.first = { race: race.id, pos };
    }
    s.teams.add(`${race.year}|${ctorSrc[ci].id}`);
    if (pos === 1 && !seenWin.has(di)) { s.wins++; seenWin.add(di); }
    if (pos >= 1 && pos <= 3) s.podiums.add(race.id);
  }
  if (race.pole >= 0) ds[race.pole].poles++;
  if (race.fl >= 0) ds[race.fl].fls++;
}

// Titles & points from final standings of completed seasons.
const driverTitles = new Map<string, number[]>();
const driverPoints = new Map<string, number>();
const ctorTitles = new Map<string, number[]>();
for (const year of seasons) {
  const ds = yIf(join(F1DB, 'seasons', String(year), 'driver-standings.yml')) as any[] | null;
  if (ds) {
    for (const s of ds) driverPoints.set(s.driverId, (driverPoints.get(s.driverId) ?? 0) + (Number(s.points) || 0));
    if (completedSeasons.has(year)) {
      const champ = ds.find((s) => s.position === 1);
      if (champ) driverTitles.set(champ.driverId, [...(driverTitles.get(champ.driverId) ?? []), year]);
    }
  }
  const cs = yIf(join(F1DB, 'seasons', String(year), 'constructor-standings.yml')) as any[] | null;
  if (cs && completedSeasons.has(year)) {
    const champ = cs.find((s) => s.position === 1);
    if (champ) ctorTitles.set(champ.constructorId, [...(ctorTitles.get(champ.constructorId) ?? []), year]);
  }
}

// ---------------------------------------------------------------- manual inputs
const manualAliases = JSON.parse(readFileSync(join(MANUAL, 'aliases.json'), 'utf8'));
const fame = JSON.parse(readFileSync(join(MANUAL, 'fame.json'), 'utf8'));
const displayNames = JSON.parse(readFileSync(join(MANUAL, 'display-names.json'), 'utf8'));
const pageviewsPath = join(MANUAL, 'pageviews.json');
const pageviews: Record<string, Record<string, number>> | null = existsSync(pageviewsPath)
  ? JSON.parse(readFileSync(pageviewsPath, 'utf8'))
  : null;

const cultSet = (kind: string) => new Set<string>(fame.cult?.[kind] ?? []);
const famInputs = (kind: string, id: string): Pick<FamInputs, 'fame' | 'pageviews' | 'cult'> => ({
  fame: fame[kind]?.[id],
  pageviews: pageviews?.[kind]?.[id],
  cult: cultSet(kind).has(id),
});

// ---------------------------------------------------------------- assemble drivers
let drivers: Driver[] = driverSrc.map((d, i) => {
  const s = ds[i];
  const teams = [...s.teams].map((t) => { const [yr, c] = t.split('|'); return [Number(yr), c] as [number, string]; })
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  const years = teams.map((t) => t[0]);
  return {
    id: d.id, kind: 'driver' as const, name: d.name, aliases: [], familiarity: 0,
    first: d.firstName, last: d.lastName, full: d.fullName,
    code: d.abbreviation ?? null, permanentNumber: d.permanentNumber ? Number(d.permanentNumber) : null,
    nat: d.nationalityCountryId, nat2: d.secondNationalityCountryId ?? null,
    dob: String(d.dateOfBirth), dod: d.dateOfDeath ? String(d.dateOfDeath) : null,
    starts: s.starts.size, wins: s.wins, podiums: s.podiums.size, poles: s.poles, fastestLaps: s.fls,
    points: Math.round((driverPoints.get(d.id) ?? 0) * 10) / 10,
    titles: driverTitles.get(d.id) ?? [],
    firstYear: years.length ? Math.min(...years) : 0,
    lastYear: years.length ? Math.max(...years) : 0,
    teams,
    indyOnly: s.starts.size > 0 && s.nonIndyStarts === 0,
    wonOnDebut: s.first?.pos === 1,
  };
});
// Only drivers who STARTED at least one World Championship race are valid answers.
drivers = drivers.filter((d) => d.starts > 0);

// ---------------------------------------------------------------- constructors
const ctorStats = new Map<string, { starts: Set<number>; wins: Set<number>; years: Set<number> }>();
for (const race of races) {
  for (const [, ci, , pos] of race.rows) {
    if (!started(pos)) continue;
    const id = ctorSrc[ci].id;
    const st = ctorStats.get(id) ?? { starts: new Set(), wins: new Set(), years: new Set() };
    st.starts.add(race.id); st.years.add(race.year);
    if (pos === 1) st.wins.add(race.id);
    ctorStats.set(id, st);
  }
}
let constructors: Constructor[] = ctorSrc.map((c) => {
  const st = ctorStats.get(c.id);
  const years = st ? [...st.years] : [];
  return {
    id: c.id, kind: 'constructor' as const, name: c.name, full: c.fullName ?? c.name, aliases: [], familiarity: 0,
    country: c.countryId,
    chronology: (c.chronology ?? []).map((x: any) => ({ id: x.constructorId, from: Number(x.yearFrom), to: x.yearTo ? Number(x.yearTo) : null })),
    firstYear: years.length ? Math.min(...years) : 0,
    lastYear: years.length ? Math.max(...years) : 0,
    starts: st?.starts.size ?? 0, wins: st?.wins.size ?? 0,
    titles: ctorTitles.get(c.id) ?? [],
    active: years.includes(currentSeason),
  };
}).filter((c) => c.starts > 0);


// ---------------------------------------------------------------- cars (chassis → models)
// Each season's entry list says which chassis an entrant used. Lettered variants (Lotus 72B/C/D/E,
// Williams FW07B/C…) are merged into one model so "Lotus 72" is a single answer.
// Read as plain strings: YAML would otherwise turn a model name like "011" into the number 11.
const chassisSrc = new Map<string, any>(ls(join(F1DB, 'chassis')).filter((f) => f.endsWith('.yml'))
  .map((f) => parse(readFileSync(join(F1DB, 'chassis', f), 'utf8'), { schema: 'failsafe' }) as any).map((c: any) => [c.id, c]));
const startedFor = new Set(drivers.flatMap((d) => d.teams.map(([yr, c]) => `${d.id}|${yr}|${c}`)));
const chYears = new Map<string, Set<number>>();
const chDrivers = new Map<string, Set<string>>();
for (const year of seasons) {
  const ents = yIf(join(F1DB, 'seasons', String(year), 'entrants.yml')) as any[] | null;
  if (!ents) continue;
  for (const e of ents) {
    const chIds: string[] = e.chassisId ? [e.chassisId] : (e.chassis ?? []).map((c: any) => c.chassisId);
    const ds: string[] = (e.drivers ?? []).filter((d: any) => !d.testDriver && d.driverId)
      .map((d: any) => d.driverId).filter((id: string) => startedFor.has(`${id}|${year}|${e.constructorId}`));
    if (!ds.length) continue;
    for (const cid of chIds) {
      if (!chassisSrc.has(cid)) continue;
      (chYears.get(cid) ?? chYears.set(cid, new Set()).get(cid)!).add(year);
      const dset = chDrivers.get(cid) ?? chDrivers.set(cid, new Set()).get(cid)!;
      ds.forEach((d) => dset.add(d));
    }
  }
}
const baseName = (n: string) => n.replace(/^(.*\d)[A-Z]$/, '$1');
const slug = (s: string) => basicNormalizeForId(s);
function basicNormalizeForId(s: string) { return s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
const ctorNameOf = (id: string) => ctorSrc.find((c) => c.id === id)?.name ?? id;
const families = new Map<string, string[]>();
for (const cid of chYears.keys()) {
  const c = chassisSrc.get(cid);
  const key = `${c.constructorId}|${baseName(String(c.name))}`;
  (families.get(key) ?? families.set(key, []).get(key)!).push(cid);
}
let cars: Car[] = [];
for (const [key, members] of families) {
  const [ctorId, base] = key.split('|');
  const merged = members.length > 1 || members.some((m) => String(chassisSrc.get(m).name) !== base);
  const first = chassisSrc.get(members[0]);
  const ctorName = ctorNameOf(ctorId);
  const id = merged ? `${ctorId}-${slug(base)}` : first.id;
  const name = merged ? `${ctorName} ${base}` : (first.fullName ?? `${ctorName} ${first.name}`);
  const years = [...new Set(members.flatMap((m) => [...chYears.get(m)!]))].sort((a, b) => a - b);
  const ds = [...new Set(members.flatMap((m) => [...chDrivers.get(m)!]))];
  const aliases: string[] = [];
  for (const m of members) {
    const c = chassisSrc.get(m);
    const n = String(c.name);
    if (c.fullName) aliases.push(c.fullName);
    aliases.push(`${ctorName} ${n}`);
    if (!/^\d+$/.test(n) && n.length >= 2) aliases.push(n);
    const noF1 = n.replace(/^(F1|MGP)\s+/i, '');
    if (noF1 !== n) { aliases.push(noF1, `${ctorName} ${noF1}`); }
  }
  if (!/^\d+$/.test(base) && base.length >= 2) aliases.push(base);
  cars.push({ id, kind: 'car', name, aliases, familiarity: 0, constructorId: ctorId, years, drivers: ds, variants: members });
}
cars = cars.sort((a, b) => a.id.localeCompare(b.id));

// ---------------------------------------------------------------- circuits, engines, GPs
const circuitYears = new Map<string, Set<number>>();
const circuitRaces = new Map<string, number>();
const gpYears = new Map<string, Set<number>>();
for (const r of races) {
  (circuitYears.get(r.circuit) ?? circuitYears.set(r.circuit, new Set()).get(r.circuit)!).add(r.year);
  circuitRaces.set(r.circuit, (circuitRaces.get(r.circuit) ?? 0) + 1);
  (gpYears.get(r.gp) ?? gpYears.set(r.gp, new Set()).get(r.gp)!).add(r.year);
}
const circuits: Circuit[] = circuitSrc.filter((c) => circuitRaces.has(c.id)).map((c) => ({
  id: c.id, kind: 'circuit' as const, name: displayNames.circuit?.[c.id] ?? c.name, full: c.fullName ?? c.name,
  // The f1db name stays matchable when we display a clearer one.
  aliases: [...(displayNames.circuit?.[c.id] ? [c.name] : []), ...(c.previousNames ?? [])], familiarity: 0,
  place: c.placeName ?? '', country: c.countryId, type: c.type ?? '',
  years: [...circuitYears.get(c.id)!].sort((a, b) => a - b), races: circuitRaces.get(c.id)!,
}));

const engStats = new Map<string, { starts: Set<number>; wins: Set<number>; years: Set<number> }>();
for (const race of races) for (const [, , ei, pos] of race.rows) {
  if (ei < 0 || !started(pos)) continue;
  const id = engineSrc[ei].id;
  const st = engStats.get(id) ?? { starts: new Set(), wins: new Set(), years: new Set() };
  st.starts.add(race.id); st.years.add(race.year); if (pos === 1) st.wins.add(race.id);
  engStats.set(id, st);
}
const engines: Engine[] = engineSrc.filter((e) => engStats.has(e.id)).map((e) => {
  const st = engStats.get(e.id)!;
  return { id: e.id, kind: 'engine' as const, name: e.name, aliases: [], familiarity: 0, country: e.countryId,
    years: [...st.years].sort((a, b) => a - b), wins: st.wins.size, starts: st.starts.size };
});

const grandsPrix: GrandPrix[] = gpSrc.filter((g) => gpYears.has(g.id)).map((g) => ({
  id: g.id, kind: 'grandprix' as const, name: g.fullName ?? g.name, full: g.fullName ?? g.name, short: g.shortName ?? g.name,
  aliases: [g.name, g.shortName].filter(Boolean), familiarity: 0, country: g.countryId ?? null,
  years: [...gpYears.get(g.id)!].sort((a, b) => a - b),
}));

// ---------------------------------------------------------------- familiarity
const fc = (o: object, inputs: Omit<FamInputs, 'currentSeason'>) => Object.assign(o, { _fc: famComponents({ ...inputs, currentSeason }) });
for (const d of drivers) fc(d, { kind: 'driver', lastYear: d.lastYear, starts: d.starts, wins: d.wins, podiums: d.podiums, poles: d.poles, titles: d.titles.length, indyOnly: d.indyOnly, ...famInputs('driver', d.id) });
for (const c of constructors) fc(c, { kind: 'constructor', lastYear: c.lastYear, starts: c.starts, wins: c.wins, titles: c.titles.length, ...famInputs('constructor', c.id) });
for (const c of circuits) fc(c, { kind: 'circuit', lastYear: Math.max(...c.years), starts: c.races, ...famInputs('circuit', c.id) });
for (const e of engines) fc(e, { kind: 'engine', lastYear: Math.max(...e.years), starts: e.starts, wins: e.wins, ...famInputs('engine', e.id) });
for (const g of grandsPrix) fc(g, { kind: 'grandprix', lastYear: Math.max(...g.years), starts: g.years.length, ...famInputs('grandprix', g.id) });
finalizeFamiliarity(drivers as any, { hasFameList: true });
finalizeFamiliarity(constructors as any, { hasFameList: true });
finalizeFamiliarity(circuits as any, { hasFameList: true });
finalizeFamiliarity(engines as any, { hasFameList: true });
finalizeFamiliarity(grandsPrix as any, { hasFameList: false });
// Cars after constructors, so a famous team lifts its unrated cars.
const ctorFamFinal = new Map(constructors.map((c) => [c.id, c.familiarity]));
for (const c of cars) {
  const rated = fame.car?.[c.id];
  // Unrated cars: a modest default, lifted by how famous the team is.
  const fameVal = rated ?? Math.min(60, 8 + 0.3 * (ctorFamFinal.get(c.constructorId) ?? 30) + 1.5 * c.years.length);
  Object.assign(c, { _fc: famComponents({ kind: 'car', currentSeason, lastYear: c.years[c.years.length - 1], starts: c.years.length * 8 + c.drivers.length, fame: fameVal, cult: cultSet('car').has(c.id) }) });
}
finalizeFamiliarity(cars as any, { hasFameList: true });

// ---------------------------------------------------------------- aliases
buildAutoAliases({ drivers, constructors, circuits, engines, grandsPrix, cars }, manualAliases);

// ---------------------------------------------------------------- re-index race rows to filtered arrays
const dRemap = new Map(drivers.map((d, i) => [dIdx.get(d.id)!, i]));
const cRemap = new Map(constructors.map((c, i) => [cIdx.get(c.id)!, i]));
const eRemap = new Map(engines.map((e, i) => [eIdx.get(e.id)!, i]));
for (const r of races) {
  // Drop rows for drivers that never started anything (DNQ-only careers) — they're not valid answers.
  r.rows = r.rows.filter((row) => dRemap.has(row[0])).map(([d, c, e, p, g]) => [dRemap.get(d)!, cRemap.get(c) ?? -1, e >= 0 ? eRemap.get(e) ?? -1 : -1, p, g]);
  r.pole = r.pole >= 0 ? dRemap.get(r.pole) ?? -1 : -1;
  r.fl = r.fl >= 0 ? dRemap.get(r.fl) ?? -1 : -1;
}

// ---------------------------------------------------------------- countries actually referenced
const usedCountries = new Set<string>([
  ...drivers.flatMap((d) => [d.nat, d.nat2].filter(Boolean) as string[]),
  ...constructors.map((c) => c.country), ...circuits.map((c) => c.country), ...engines.map((e) => e.country),
  ...grandsPrix.map((g) => g.country).filter(Boolean) as string[],
]);
const countries = Object.fromEntries([...usedCountries].sort().map((id) => [id, allCountries[id]]));

// ---------------------------------------------------------------- write
let sourceCommit = 'unknown';
try { sourceCommit = execSync('git rev-parse --short HEAD', { cwd: F1DB }).toString().trim(); } catch { /* not a git checkout */ }

const meta: Meta = {
  builtAt: new Date().toISOString(),
  source: 'f1db (https://github.com/f1db/f1db), CC BY 4.0',
  sourceCommit,
  latestCompletedSeason,
  currentSeason,
  lastRaceWithResults,
  counts: { drivers: drivers.length, constructors: constructors.length, circuits: circuits.length, engines: engines.length, grandsPrix: grandsPrix.length, cars: cars.length, races: races.length },
  pageviews: !!pageviews,
};

mkdirSync(OUT, { recursive: true });
const write = (name: string, data: unknown) => writeFileSync(join(OUT, name), JSON.stringify(data));
write('meta.json', meta);
write('countries.json', countries);
write('drivers.json', drivers);
write('constructors.json', constructors);
write('circuits.json', circuits);
write('engines.json', engines);
write('grands-prix.json', grandsPrix);
write('cars.json', cars);
write('races.json', races);
console.log('Built GRIDLION data:', meta.counts, `| last race: ${lastRaceWithResults.year} R${lastRaceWithResults.round} ${lastRaceWithResults.gp} | f1db@${sourceCommit}`);
