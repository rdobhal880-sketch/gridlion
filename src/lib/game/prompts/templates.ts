/**
 * Prompt TEMPLATES × SLOTS. Every template computes its valid answers from the database —
 * answers are never hand-written. Used by the Daily pool builder and the Unlimited generator.
 */
import type { AnyEntity, Car, Constructor, Driver, EntityKind, GrandPrix } from '../../data/types';
import { F1DB, isStart } from '../../data/db';
import { basicNormalize } from '../../matcher/normalize';

export type Params = Record<string, string | number>;

export interface Template {
  id: string;
  kind: EntityKind;
  /** Daily mode never puts two prompts from one category on the same day. */
  category: string;
  /** Eligible for the daily "wildcard / fun" slot. */
  wildcard?: boolean;
  /** 1 = broad, 2 = constrained, 3 = stacked constraints (Unlimited difficulty ramp). */
  level: 1 | 2 | 3;
  text(p: Params, db: F1DB): string;
  pool(p: Params, db: F1DB): Set<string>;
  slots(db: F1DB): Params[];
  /** Why a real entity doesn't fit (shown with the DNF). */
  explain?(e: AnyEntity, p: Params, db: F1DB): string;
  /** Prompt-specific fact about a valid answer (used for the Purple Lap reveal). */
  fact?(e: AnyEntity, p: Params, db: F1DB): string | null;
}

// ------------------------------------------------------------------ helpers
const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
const decadeLabel = (d: number | string) => `${d}s`;
const inDecade = (y: number, d: number) => y >= d && y < d + 10;
const set = <T>(xs: Iterable<T>) => new Set(xs);
const ids = (xs: { id: string }[]) => set(xs.map((x) => x.id));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const yrs = (years: number[]) => {
  if (!years.length) return '';
  const s = [...new Set(years)].sort((a, b) => a - b);
  return s[0] === s[s.length - 1] ? `${s[0]}` : `${s[0]}–${s[s.length - 1]}`;
};
const list = (xs: string[], max = 4) => (xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} +${xs.length - max} more`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const asDriver = (e: AnyEntity) => e as Driver;
const driverTeamsText = (d: Driver, db: F1DB) => list([...new Set(d.teams.map((t) => db.ctorName(t[1])))]);
const careerText = (d: Driver) => `${yrs([d.firstYear, d.lastYear])}, ${plural(d.starts, 'start')}`;

/** Whether a constructor still races today (latest season in the data). */
const ctorActive = (db: F1DB, id: string) => db.ctor(id)?.active ?? false;
const continentOf = (db: F1DB, country: string | null) => (country ? db.countries[country]?.continent ?? '' : '');
const isEuropean = (db: F1DB, country: string) => continentOf(db, country) === 'Europe';

/** Per-driver derived sets, memoised. */
function driverAgg(db: F1DB) {
  return db.memo('driverAgg', () => {
    const m = new Map<string, {
      winYears: Set<number>; podiumYears: Set<number>; poleYears: Set<number>; flCount: number;
      winCtors: Set<string>; podiumCtors: Set<string>; winEngines: Set<string>; winCircuits: Set<string>;
      winGps: Set<string>; startCircuits: Set<string>; indy: boolean;
    }>();
    const get = (id: string) => {
      let v = m.get(id);
      if (!v) {
        v = { winYears: new Set(), podiumYears: new Set(), poleYears: new Set(), flCount: 0, winCtors: new Set(), podiumCtors: new Set(), winEngines: new Set(), winCircuits: new Set(), winGps: new Set(), startCircuits: new Set(), indy: false };
        m.set(id, v);
      }
      return v;
    };
    for (const [r, d, c, e, pos] of db.starts()) {
      const a = get(d.id);
      a.startCircuits.add(r.circuit);
      if (r.gp === 'indianapolis') a.indy = true;
      if (pos === 1) { a.winYears.add(r.year); if (c) a.winCtors.add(c.id); if (e) a.winEngines.add(e.id); a.winCircuits.add(r.circuit); a.winGps.add(r.gp); }
      if (pos >= 1 && pos <= 3) { a.podiumYears.add(r.year); if (c) a.podiumCtors.add(c.id); }
    }
    for (const r of db.races) {
      if (r.pole >= 0) get(db.drivers[r.pole].id).poleYears.add(r.year);
      if (r.fl >= 0) get(db.drivers[r.fl].id).flCount++;
    }
    return m;
  });
}
const agg = (db: F1DB, id: string) => driverAgg(db).get(id);

function ctorAgg(db: F1DB) {
  return db.memo('ctorAgg', () => {
    const m = new Map<string, { years: Set<number>; engines: Set<string>; podiums: number; drivers: Set<string> }>();
    for (const [r, d, c, e, pos] of db.starts()) {
      if (!c) continue;
      const a = m.get(c.id) ?? { years: new Set<number>(), engines: new Set<string>(), podiums: 0, drivers: new Set<string>() };
      a.years.add(r.year); a.drivers.add(d.id);
      if (e) a.engines.add(e.id);
      if (pos >= 1 && pos <= 3) a.podiums++;
      m.set(c.id, a);
    }
    return m;
  });
}

const driversWhere = (db: F1DB, fn: (d: Driver) => boolean) => ids(db.drivers.filter(fn));
const ctorDrivers = (db: F1DB, ctorId: string) => ctorAgg(db).get(ctorId)?.drivers ?? new Set<string>();
const MIN = 8;
const bigEnough = (n: number) => n >= MIN && n <= 2000;

/** Slot enumerator helper: keep params whose pool size is in range. */
function viable(db: F1DB, t: Pick<Template, 'pool'>, candidates: Params[]): Params[] {
  return candidates.filter((p) => bigEnough(t.pool(p, db).size));
}

const demonymOf = (db: F1DB, c: string) => db.demonym(String(c));
/** "a British" / "an Italian". */
export const aOrAn = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const driverCountries = (db: F1DB) => [...new Set(db.drivers.flatMap((d) => [d.nat]))];
const continents = (db: F1DB) => [...new Set(Object.values(db.countries).map((c) => c.continent))];
const famousDrivers = (db: F1DB, minFam: number) => db.drivers.filter((d) => d.familiarity >= minFam && !d.indyOnly);

const fromName = (p: Params, db: F1DB, k = 'driver') => db.driver(String(p[k]))?.name ?? String(p[k]);
const ctorFact = (d: Driver, ctorId: string, db: F1DB) => {
  const s = db.driverCtorStats().get(`${d.id}|${ctorId}`);
  if (!s) return null;
  const extra = s.wins ? `, winning ${plural(s.wins, 'race')}` : s.podiums ? `, with ${plural(s.podiums, 'podium')}` : '';
  return `${d.name} started ${plural(s.starts, 'race')} for ${db.ctorName(ctorId)} (${yrs([...s.years])})${extra}.`;
};

const T: Template[] = [];
const add = (t: Template) => T.push(t);

// ================================================================== DRIVERS
add({
  id: 'd-team', kind: 'driver', category: 'team', level: 1,
  text: (p, db) => `Name a driver who raced for ${db.ctorName(String(p.team))}`,
  pool: (p, db) => ctorDrivers(db, String(p.team)),
  slots: (db) => db.constructors.filter((c) => bigEnough(ctorDrivers(db, c.id).size)).map((c) => ({ team: c.id })),
  explain: (e, p, db) => `Real driver, but never raced for ${db.ctorName(String(p.team))}. Raced for: ${driverTeamsText(asDriver(e), db)}.`,
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});
add({
  id: 'd-nat', kind: 'driver', category: 'nationality', level: 1,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} F1 driver`,
  pool: (p, db) => driversWhere(db, (d) => d.nat === p.country || d.nat2 === p.country),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat')!, driverCountries(db).map((c) => ({ country: c }))),
  explain: (e, p, db) => `Real driver, but ${e.name} is ${demonymOf(db, asDriver(e).nat)}, not ${demonymOf(db, String(p.country))}.`,
});
add({
  id: 'd-win-decade', kind: 'driver', category: 'era', level: 1,
  text: (p) => `Name a driver who won a race in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => [...(agg(db, d.id)?.winYears ?? [])].some((y) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-win-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e, p, db) => {
    const w = [...(agg(db, e.id)?.winYears ?? [])];
    return w.length ? `Real winner, but not in the ${decadeLabel(p.decade)} (won in ${yrs(w)}).` : `Real driver, but ${e.name} never won a World Championship race.`;
  },
});
add({
  id: 'd-year', kind: 'driver', category: 'season', level: 1,
  text: (p) => `Name a driver who started a race in ${p.year}`,
  pool: (p, db) => driversWhere(db, (d) => d.teams.some((t) => t[0] === Number(p.year))),
  slots: (db) => range(1950, db.meta.currentSeason).map((y) => ({ year: y })),
  explain: (e, p) => `Real driver, but didn't start a race in ${p.year} (raced ${careerText(asDriver(e))}).`,
});
add({
  id: 'd-letter', kind: 'driver', category: 'letter', level: 1,
  text: (p) => `Name a driver whose surname starts with ${String(p.letter).toUpperCase()}`,
  pool: (p, db) => driversWhere(db, (d) => basicNormalize(d.last).replace(/^(de |da |di |von |van |der )+/, '')[0] === p.letter || basicNormalize(d.last)[0] === p.letter),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-letter')!, 'abcdefghijklmnopqrstuvwxyz'.split('').map((l) => ({ letter: l }))),
  explain: (e, p) => `Real driver, but "${asDriver(e).last}" doesn't start with ${String(p.letter).toUpperCase()}.`,
});
add({
  id: 'd-podium-nowin', kind: 'driver', category: 'stats', level: 1,
  text: () => 'Name a driver who scored a podium but never won a race',
  pool: (_, db) => driversWhere(db, (d) => d.podiums > 0 && d.wins === 0),
  slots: () => [{}],
  explain: (e) => { const d = asDriver(e); return d.wins ? `Real driver, but ${d.name} won ${plural(d.wins, 'race')}.` : `Real driver, but ${d.name} never finished on the podium.`; },
});
add({
  id: 'd-champion', kind: 'driver', category: 'champions', level: 1,
  text: () => 'Name a Formula 1 World Champion',
  pool: (_, db) => driversWhere(db, (d) => d.titles.length > 0),
  slots: () => [{}],
  explain: (e) => `Real driver, but ${e.name} never won the World Championship (best: ${asDriver(e).wins ? plural(asDriver(e).wins, 'win') : 'no wins'}).`,
  fact: (e) => { const d = asDriver(e); return `${d.name} won the title in ${d.titles.join(', ')}.`; },
});
add({
  id: 'd-starts-lt', kind: 'driver', category: 'stats', level: 1,
  text: (p) => (Number(p.n) === 2 ? 'Name a driver who started exactly one World Championship race' : `Name a driver who started fewer than ${p.n} races`),
  pool: (p, db) => driversWhere(db, (d) => d.starts < Number(p.n)),
  slots: () => [{ n: 2 }, { n: 5 }, { n: 10 }],
  explain: (e) => `Real driver, but ${e.name} started ${plural(asDriver(e).starts, 'race')}.`,
});
add({
  id: 'd-both', kind: 'driver', category: 'team', level: 2,
  text: (p, db) => `Name a driver who drove for both ${db.ctorName(String(p.a))} and ${db.ctorName(String(p.b))}`,
  pool: (p, db) => { const a = ctorDrivers(db, String(p.a)), b = ctorDrivers(db, String(p.b)); return set([...a].filter((x) => b.has(x))); },
  slots: (db) => {
    const big = db.constructors.filter((c) => ctorDrivers(db, c.id).size >= 12 && c.familiarity >= 35);
    const out: Params[] = [];
    for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) out.push({ a: big[i].id, b: big[j].id });
    return viable(db, T.find((t) => t.id === 'd-both')!, out);
  },
  explain: (e, p, db) => `Real driver, but didn't drive for both. Raced for: ${driverTeamsText(asDriver(e), db)}.`,
});
add({
  id: 'd-teammate', kind: 'driver', category: 'teammate', level: 2,
  text: (p, db) => `Name a team-mate of ${fromName(p, db)}`,
  pool: (p, db) => db.teammates(String(p.driver)),
  slots: (db) => famousDrivers(db, 25).filter((d) => bigEnough(db.teammates(d.id).size)).map((d) => ({ driver: d.id })),
  explain: (e, p, db) => `Real driver, but never shared a team with ${fromName(p, db)} in a race.`,
});
const circuitWinners = (db: F1DB) => db.groupDrivers('circuit', (r) => r.circuit, 'win');
const circuitPoles = (db: F1DB) => db.groupDrivers('circuit', (r) => r.circuit, 'pole');
const circuitStarters = (db: F1DB) => db.groupDrivers('circuit', (r) => r.circuit, 'start');
const cname = (db: F1DB, id: string | number) => db.circuit(String(id))?.name ?? String(id);
add({
  id: 'd-pole-at', kind: 'driver', category: 'circuit', level: 2,
  text: (p, db) => `Name a driver who took pole position at ${cname(db, p.circuit)}`,
  pool: (p, db) => circuitPoles(db).get(String(p.circuit)) ?? new Set(),
  slots: (db) => db.circuits.filter((c) => bigEnough(circuitPoles(db).get(c.id)?.size ?? 0)).map((c) => ({ circuit: c.id })),
  explain: (e, p, db) => `Real driver, but never took pole at ${cname(db, p.circuit)}.`,
});
add({
  id: 'd-win-at', kind: 'driver', category: 'circuit', level: 2,
  text: (p, db) => `Name a driver who won a race at ${cname(db, p.circuit)}`,
  pool: (p, db) => circuitWinners(db).get(String(p.circuit)) ?? new Set(),
  slots: (db) => db.circuits.filter((c) => bigEnough(circuitWinners(db).get(c.id)?.size ?? 0)).map((c) => ({ circuit: c.id })),
  explain: (e, p, db) => `Real driver, but never won at ${cname(db, p.circuit)}.`,
});
add({
  id: 'd-nat-winner', kind: 'driver', category: 'nationality', level: 2,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} race winner`,
  pool: (p, db) => driversWhere(db, (d) => (d.nat === p.country || d.nat2 === p.country) && d.wins > 0),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat-winner')!, driverCountries(db).map((c) => ({ country: c }))),
  explain: (e, p, db) => { const d = asDriver(e); return d.wins === 0 ? `Real driver, but ${d.name} never won a race.` : `Real winner, but ${demonymOf(db, d.nat)}.`; },
});
add({
  id: 'd-born-decade', kind: 'driver', category: 'birth', level: 1,
  text: (p) => `Name an F1 driver born in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => inDecade(Number(d.dob.slice(0, 4)), Number(p.decade))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-born-decade')!, range(190, 200).map((d) => ({ decade: d * 10 }))),
  explain: (e) => `Real driver, but born in ${asDriver(e).dob.slice(0, 4)}.`,
});
add({
  id: 'd-born-like', kind: 'driver', category: 'birth', level: 2,
  text: (p, db) => `Name a driver born in the same decade as ${fromName(p, db)}`,
  pool: (p, db) => { const dec = Math.floor(Number(db.driver(String(p.driver))!.dob.slice(0, 4)) / 10) * 10; return driversWhere(db, (d) => d.id !== p.driver && inDecade(Number(d.dob.slice(0, 4)), dec)); },
  slots: (db) => famousDrivers(db, 80).map((d) => ({ driver: d.id })),
  explain: (e, p, db) => `Real driver, but born in ${asDriver(e).dob.slice(0, 4)} (${fromName(p, db)}: ${db.driver(String(p.driver))!.dob.slice(0, 4)}).`,
});
add({
  id: 'd-win-for', kind: 'driver', category: 'team-success', level: 2,
  text: (p, db) => `Name a driver who won a race for ${db.ctorName(String(p.team))}`,
  pool: (p, db) => driversWhere(db, (d) => agg(db, d.id)?.winCtors.has(String(p.team)) ?? false),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-win-for')!, db.constructors.filter((c) => c.wins >= 8).map((c) => ({ team: c.id }))),
  explain: (e, p, db) => (ctorDrivers(db, String(p.team)).has(e.id) ? `Raced for ${db.ctorName(String(p.team))}, but never won for them.` : `Real driver, but never raced for ${db.ctorName(String(p.team))}.`),
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});
add({
  id: 'd-podium-for', kind: 'driver', category: 'team-success', level: 2,
  text: (p, db) => `Name a driver who scored a podium for ${db.ctorName(String(p.team))}`,
  pool: (p, db) => driversWhere(db, (d) => agg(db, d.id)?.podiumCtors.has(String(p.team)) ?? false),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-podium-for')!, db.constructors.filter((c) => (ctorAgg(db).get(c.id)?.podiums ?? 0) >= 10).map((c) => ({ team: c.id }))),
  explain: (e, p, db) => (ctorDrivers(db, String(p.team)).has(e.id) ? `Raced for ${db.ctorName(String(p.team))}, but never on the podium for them.` : `Real driver, but never raced for ${db.ctorName(String(p.team))}.`),
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});
add({
  id: 'd-team-decade', kind: 'driver', category: 'team-era', level: 3,
  text: (p, db) => `Name a driver who raced for ${db.ctorName(String(p.team))} in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => d.teams.some(([y, c]) => c === p.team && inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-team-decade')!, db.constructors.flatMap((c) => DECADES.map((d) => ({ team: c.id, decade: d })))),
  explain: (e, p, db) => { const ys = asDriver(e).teams.filter((t) => t[1] === p.team).map((t) => t[0]); return ys.length ? `Raced for ${db.ctorName(String(p.team))}, but in ${yrs(ys)}.` : `Real driver, but never raced for ${db.ctorName(String(p.team))}.`; },
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});
add({
  id: 'd-nat-decade', kind: 'driver', category: 'nation-era', level: 3,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} driver who raced in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => (d.nat === p.country || d.nat2 === p.country) && d.teams.some(([y]) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat-decade')!, driverCountries(db).flatMap((c) => DECADES.map((d) => ({ country: c, decade: d })))),
  explain: (e, p, db) => { const d = asDriver(e); return d.nat !== p.country && d.nat2 !== p.country ? `Real driver, but ${demonymOf(db, d.nat)}.` : `Right nationality, but raced ${yrs([d.firstYear, d.lastYear])}.`; },
});
add({
  id: 'd-one-win', kind: 'driver', category: 'stats', level: 1,
  text: () => 'Name a driver who won exactly one Grand Prix',
  pool: (_, db) => driversWhere(db, (d) => d.wins === 1),
  slots: () => [{}],
  explain: (e) => `Real driver, but ${e.name} won ${plural(asDriver(e).wins, 'race')}.`,
});
add({
  id: 'd-fl-nowin', kind: 'driver', category: 'stats', level: 2,
  text: () => 'Name a driver who set a fastest lap but never won a race',
  pool: (_, db) => driversWhere(db, (d) => d.fastestLaps > 0 && d.wins === 0),
  slots: () => [{}],
  explain: (e) => { const d = asDriver(e); return d.wins ? `${d.name} won ${plural(d.wins, 'race')}.` : `${d.name} never set a fastest lap.`; },
});
add({
  id: 'd-pole-nowin', kind: 'driver', category: 'stats', level: 2,
  text: () => 'Name a driver who took pole position but never won a race',
  pool: (_, db) => driversWhere(db, (d) => d.poles > 0 && d.wins === 0),
  slots: () => [{}],
  explain: (e) => { const d = asDriver(e); return d.wins ? `${d.name} won ${plural(d.wins, 'race')}.` : `${d.name} never took pole.`; },
});
add({
  id: 'd-starts-ge', kind: 'driver', category: 'stats', level: 2,
  text: (p) => `Name a driver who started at least ${p.n} races`,
  pool: (p, db) => driversWhere(db, (d) => d.starts >= Number(p.n)),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-starts-ge')!, [{ n: 150 }, { n: 200 }, { n: 250 }]),
  explain: (e) => `Real driver, but only ${plural(asDriver(e).starts, 'start')}.`,
});
add({
  id: 'd-continent', kind: 'driver', category: 'nationality', level: 1,
  text: (p) => `Name an F1 driver from ${p.continent}`,
  pool: (p, db) => driversWhere(db, (d) => continentOf(db, d.nat) === p.continent || continentOf(db, d.nat2) === p.continent),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-continent')!, continents(db).filter((c) => c !== 'Europe').map((c) => ({ continent: c }))),
  explain: (e, p, db) => `Real driver, but ${e.name} is from ${continentOf(db, asDriver(e).nat)}.`,
});
add({
  id: 'd-nat-podium', kind: 'driver', category: 'nationality', level: 2,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} driver who finished on the podium`,
  pool: (p, db) => driversWhere(db, (d) => (d.nat === p.country || d.nat2 === p.country) && d.podiums > 0),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat-podium')!, driverCountries(db).map((c) => ({ country: c }))),
  explain: (e, p, db) => { const d = asDriver(e); return d.podiums === 0 ? `Real driver, but ${d.name} never reached the podium.` : `Podium finisher, but ${demonymOf(db, d.nat)}.`; },
});
add({
  id: 'd-many-teams', kind: 'driver', category: 'stats', level: 2,
  text: (p) => `Name a driver who raced for at least ${p.n} different teams`,
  pool: (p, db) => driversWhere(db, (d) => new Set(d.teams.map((t) => t[1])).size >= Number(p.n)),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-many-teams')!, [{ n: 5 }, { n: 6 }, { n: 7 }]),
  explain: (e, p, db) => `Real driver, but only ${plural(new Set(asDriver(e).teams.map((t) => t[1])).size, 'team')}: ${driverTeamsText(asDriver(e), db)}.`,
  fact: (e, _p, db) => `${e.name} raced for ${driverTeamsText(asDriver(e), db).replace(/ \+\d+ more$/, '')}${new Set(asDriver(e).teams.map((t) => t[1])).size > 4 ? ' and more' : ''}.`,
});
add({
  id: 'd-year-winner', kind: 'driver', category: 'season', level: 2,
  text: (p) => `Name a driver who won a race in ${p.year}`,
  pool: (p, db) => driversWhere(db, (d) => agg(db, d.id)?.winYears.has(Number(p.year)) ?? false),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-year-winner')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p, db) => { const w = [...(agg(db, e.id)?.winYears ?? [])]; return w.length ? `Real winner, but not in ${p.year} (wins in ${yrs(w)}).` : `Real driver, but never won a race.`; },
});
add({
  id: 'd-firstname', kind: 'driver', category: 'names', level: 1, wildcard: true,
  text: (p) => `Name an F1 driver whose first name is ${p.name}`,
  pool: (p, db) => driversWhere(db, (d) => basicNormalize(d.first) === basicNormalize(String(p.name))),
  slots: (db) => {
    const counts = new Map<string, string>();
    for (const d of db.drivers) counts.set(basicNormalize(d.first), d.first);
    return viable(db, T.find((t) => t.id === 'd-firstname')!, [...counts.values()].map((n) => ({ name: n })));
  },
  explain: (e, p) => `Real driver, but ${e.name}'s first name isn't ${p.name}.`,
});
add({
  id: 'd-indy', kind: 'driver', category: 'oddities', level: 2, wildcard: true,
  text: () => 'Name a driver who started the Indianapolis 500 when it counted for the World Championship (1950–60)',
  pool: (_, db) => driversWhere(db, (d) => agg(db, d.id)?.indy ?? false),
  slots: () => [{}],
  explain: (e) => `Real driver, but never started the Indy 500 as a championship round.`,
});
add({
  id: 'd-raced-at', kind: 'driver', category: 'circuit', level: 1,
  text: (p, db) => `Name a driver who started a World Championship race at ${cname(db, p.circuit)}`,
  pool: (p, db) => circuitStarters(db).get(String(p.circuit)) ?? new Set(),
  slots: (db) => db.circuits.filter((c) => c.familiarity >= 50 && bigEnough(circuitStarters(db).get(c.id)?.size ?? 0)).map((c) => ({ circuit: c.id })),
  explain: (e, p, db) => `Real driver, but never started a race at ${cname(db, p.circuit)}.`,
});
const gpWinners = (db: F1DB) => db.groupDrivers('gp', (r) => r.gp, 'win');
const gpPoles = (db: F1DB) => db.groupDrivers('gp', (r) => r.gp, 'pole');
const gpName = (db: F1DB, id: string | number) => (db.gp(String(id)) as GrandPrix | undefined)?.full ?? String(id);
add({
  id: 'd-gp-winner', kind: 'driver', category: 'gp', level: 2,
  text: (p, db) => `Name a driver who won the ${gpName(db, p.gp)}`,
  pool: (p, db) => gpWinners(db).get(String(p.gp)) ?? new Set(),
  slots: (db) => db.grandsPrix.filter((g) => bigEnough(gpWinners(db).get(g.id)?.size ?? 0)).map((g) => ({ gp: g.id })),
  explain: (e, p, db) => `Real driver, but never won the ${gpName(db, p.gp)}.`,
});
add({
  id: 'd-gp-pole', kind: 'driver', category: 'gp', level: 2,
  text: (p, db) => `Name a driver who took pole for the ${gpName(db, p.gp)}`,
  pool: (p, db) => gpPoles(db).get(String(p.gp)) ?? new Set(),
  slots: (db) => db.grandsPrix.filter((g) => bigEnough(gpPoles(db).get(g.id)?.size ?? 0)).map((g) => ({ gp: g.id })),
  explain: (e, p, db) => `Real driver, but never on pole for the ${gpName(db, p.gp)}.`,
});
add({
  id: 'd-nat-few', kind: 'driver', category: 'nation-era', level: 3,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} driver who started fewer than 20 races`,
  pool: (p, db) => driversWhere(db, (d) => (d.nat === p.country || d.nat2 === p.country) && d.starts < 20),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat-few')!, driverCountries(db).map((c) => ({ country: c }))),
  explain: (e, p, db) => { const d = asDriver(e); return d.nat !== p.country && d.nat2 !== p.country ? `Real driver, but ${demonymOf(db, d.nat)}.` : `Right nationality, but ${plural(d.starts, 'start')}.`; },
});
add({
  id: 'd-noneu-podium-defunct', kind: 'driver', category: 'stats', level: 3,
  text: () => 'Name a non-European driver who scored a podium for a team that no longer exists',
  pool: (_, db) => driversWhere(db, (d) => !isEuropean(db, d.nat) && [...(agg(db, d.id)?.podiumCtors ?? [])].some((c) => !ctorActive(db, c))),
  slots: () => [{}],
  explain: (e, _p, db) => (isEuropean(db, asDriver(e).nat) ? `${e.name} is European (${demonymOf(db, asDriver(e).nat)}).` : `Real driver, but no podium for a team that's since folded.`),
});
add({
  id: 'd-defunct-win', kind: 'driver', category: 'team-success', level: 2,
  text: () => 'Name a driver who won a race for a team that no longer exists',
  pool: (_, db) => driversWhere(db, (d) => [...(agg(db, d.id)?.winCtors ?? [])].some((c) => !ctorActive(db, c))),
  slots: () => [{}],
  explain: (e) => (asDriver(e).wins ? `${e.name}'s wins all came with teams still racing today.` : `Real driver, but ${e.name} never won a race.`),
});
add({
  id: 'd-season-mate', kind: 'driver', category: 'season', level: 2,
  text: (p, db) => `Name a driver who raced in the same season as ${fromName(p, db)}`,
  pool: (p, db) => { const ys = new Set(db.driver(String(p.driver))!.teams.map((t) => t[0])); return driversWhere(db, (d) => d.id !== p.driver && d.teams.some(([y]) => ys.has(y))); },
  slots: (db) => viable(db, T.find((t) => t.id === 'd-season-mate')!, famousDrivers(db, 15).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real driver, but raced ${yrs([asDriver(e).firstYear, asDriver(e).lastYear])}; ${fromName(p, db)} raced ${yrs([db.driver(String(p.driver))!.firstYear, db.driver(String(p.driver))!.lastYear])}.`,
});
add({
  id: 'd-champ-mate', kind: 'driver', category: 'teammate', level: 1,
  text: () => 'Name a driver who was a team-mate of a World Champion',
  pool: (_, db) => { const s = new Set<string>(); for (const c of db.drivers.filter((d) => d.titles.length)) for (const m of db.teammates(c.id)) s.add(m); return s; },
  slots: () => [{}],
  explain: (e) => `Real driver, but never a race team-mate of a World Champion.`,
});
add({
  id: 'd-engine-win', kind: 'driver', category: 'engine', level: 2,
  text: (p, db) => `Name a driver who won a race with a ${db.engine(String(p.engine))?.name ?? p.engine} engine`,
  pool: (p, db) => driversWhere(db, (d) => agg(db, d.id)?.winEngines.has(String(p.engine)) ?? false),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-engine-win')!, db.engines.filter((e) => e.wins >= 8).map((e) => ({ engine: e.id }))),
  explain: (e, p, db) => `Real driver, but never won with ${db.engine(String(p.engine))?.name} power.`,
});
add({
  id: 'd-podium-decade', kind: 'driver', category: 'era', level: 1,
  text: (p) => `Name a driver who finished on the podium in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => [...(agg(db, d.id)?.podiumYears ?? [])].some((y) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-podium-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e, p) => `Real driver, but no podium in the ${decadeLabel(p.decade)}.`,
});
add({
  id: 'd-pole-decade', kind: 'driver', category: 'era', level: 2,
  text: (p) => `Name a driver who took pole position in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => [...(agg(db, d.id)?.poleYears ?? [])].some((y) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-pole-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e, p) => `Real driver, but no pole in the ${decadeLabel(p.decade)}.`,
});
add({
  id: 'd-nat-team', kind: 'driver', category: 'nation-team', level: 3,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} driver who raced for ${db.ctorName(String(p.team))}`,
  pool: (p, db) => { const s = ctorDrivers(db, String(p.team)); return driversWhere(db, (d) => s.has(d.id) && (d.nat === p.country || d.nat2 === p.country)); },
  slots: (db) => {
    const teams = db.constructors.filter((c) => c.familiarity >= 55);
    const nats = driverCountries(db).filter((c) => db.drivers.filter((d) => d.nat === c).length >= 20);
    return viable(db, T.find((t) => t.id === 'd-nat-team')!, teams.flatMap((t) => nats.map((n) => ({ country: n, team: t.id }))));
  },
  explain: (e, p, db) => { const d = asDriver(e); return ctorDrivers(db, String(p.team)).has(d.id) ? `Raced for ${db.ctorName(String(p.team))}, but ${demonymOf(db, d.nat)}.` : `Real driver, but never raced for ${db.ctorName(String(p.team))}.`; },
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});
add({
  id: 'd-debut-decade', kind: 'driver', category: 'debut', level: 1,
  text: (p) => `Name a driver who made their F1 debut in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => driversWhere(db, (d) => inDecade(d.firstYear, Number(p.decade))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-debut-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real driver, but debuted in ${asDriver(e).firstYear}.`,
});
add({
  id: 'd-long-career', kind: 'driver', category: 'stats', level: 2,
  text: (p) => `Name a driver whose F1 career spanned at least ${p.n} seasons`,
  pool: (p, db) => driversWhere(db, (d) => d.lastYear - d.firstYear + 1 >= Number(p.n)),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-long-career')!, [{ n: 12 }, { n: 15 }]),
  explain: (e) => `Real driver, but raced ${yrs([asDriver(e).firstYear, asDriver(e).lastYear])}.`,
});

// ================================================================== CONSTRUCTORS
const asCtor = (e: AnyEntity) => e as Constructor;
const ctorYears = (c: Constructor) => yrs([c.firstYear, c.lastYear]);
add({
  id: 'c-defunct', kind: 'constructor', category: 'constructors', level: 1,
  text: () => 'Name a Formula 1 constructor that no longer exists',
  pool: (_, db) => ids(db.constructors.filter((c) => !c.active)),
  slots: () => [{}],
  explain: (e) => `${e.name} is still on the grid.`,
  fact: (e) => `${e.name} raced ${ctorYears(asCtor(e))}, starting ${plural(asCtor(e).starts, 'race')}${asCtor(e).wins ? ` and winning ${asCtor(e).wins}` : ''}.`,
});
add({
  id: 'c-winner', kind: 'constructor', category: 'constructors', level: 1,
  text: () => 'Name a constructor that has won a World Championship race',
  pool: (_, db) => ids(db.constructors.filter((c) => c.wins > 0)),
  slots: () => [{}],
  explain: (e) => `Real team, but ${e.name} never won a race (${ctorYears(asCtor(e))}).`,
  fact: (e) => `${e.name}: ${plural(asCtor(e).wins, 'win')} from ${plural(asCtor(e).starts, 'race')} (${ctorYears(asCtor(e))}).`,
});
add({
  id: 'c-nat', kind: 'constructor', category: 'constructors', level: 2,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} constructor`,
  pool: (p, db) => ids(db.constructors.filter((c) => c.country === p.country)),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-nat')!, [...new Set(db.constructors.map((c) => c.country))].map((c) => ({ country: c }))),
  explain: (e, _p, db) => `Real team, but ${e.name} is ${demonymOf(db, asCtor(e).country)}.`,
});
add({
  id: 'c-decade', kind: 'constructor', category: 'constructors', level: 1,
  text: (p) => `Name a constructor that raced in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => ids(db.constructors.filter((c) => [...(ctorAgg(db).get(c.id)?.years ?? [])].some((y) => inDecade(y, Number(p.decade))))),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real team, but raced ${ctorYears(asCtor(e))}.`,
});
add({
  id: 'c-champion', kind: 'constructor', category: 'champions', level: 1,
  text: () => "Name a team that won the Constructors' Championship",
  pool: (_, db) => ids(db.constructors.filter((c) => c.titles.length > 0)),
  slots: () => [{}],
  explain: (e) => `Real team, but ${e.name} never won the Constructors' title.`,
  fact: (e) => `${e.name} won the Constructors' title in ${list(asCtor(e).titles.map(String), 6)}.`,
});
add({
  id: 'c-engine', kind: 'constructor', category: 'engine', level: 2,
  text: (p, db) => `Name a team that raced with ${db.engine(String(p.engine))?.name ?? p.engine} engines`,
  pool: (p, db) => ids(db.constructors.filter((c) => ctorAgg(db).get(c.id)?.engines.has(String(p.engine)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-engine')!, db.engines.map((e) => ({ engine: e.id }))),
  explain: (e, p, db) => `Real team, but ${e.name} never used ${db.engine(String(p.engine))?.name} engines.`,
});
add({
  id: 'c-driver', kind: 'constructor', category: 'team', level: 2,
  text: (p, db) => `Name a team that ${fromName(p, db)} raced for`,
  pool: (p, db) => set(db.driverTeams(String(p.driver))),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-driver')!, db.drivers.filter((d) => new Set(d.teams.map((t) => t[1])).size >= MIN).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real team, but ${fromName(p, db)} never raced for ${e.name}.`,
});
add({
  id: 'c-year', kind: 'constructor', category: 'constructors', level: 1,
  text: (p) => `Name a constructor that raced in ${p.year}`,
  pool: (p, db) => db.ctorsInYear(Number(p.year)),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-year')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p) => `Real team, but not on the grid in ${p.year} (raced ${ctorYears(asCtor(e))}).`,
});
add({
  id: 'c-podium-nowin', kind: 'constructor', category: 'constructors', level: 2, wildcard: true,
  text: () => 'Name a team that scored a podium but never won a race',
  pool: (_, db) => ids(db.constructors.filter((c) => c.wins === 0 && (ctorAgg(db).get(c.id)?.podiums ?? 0) > 0)),
  slots: () => [{}],
  explain: (e) => (asCtor(e).wins ? `${e.name} won ${plural(asCtor(e).wins, 'race')}.` : `${e.name} never reached the podium.`),
});

// ================================================================== CIRCUITS
add({
  id: 'ci-continent', kind: 'circuit', category: 'circuits', level: 1, wildcard: true,
  text: (p) => `Name a circuit in ${p.continent} that has hosted a World Championship race`,
  pool: (p, db) => ids(db.circuits.filter((c) => continentOf(db, c.country) === p.continent)),
  slots: (db) => viable(db, T.find((t) => t.id === 'ci-continent')!, continents(db).map((c) => ({ continent: c }))),
  explain: (e, _p, db) => `Real circuit, but it's in ${continentOf(db, (e as any).country)}.`,
});
add({
  id: 'ci-decade', kind: 'circuit', category: 'circuits', level: 1, wildcard: true,
  text: (p) => `Name a circuit that hosted a Grand Prix in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => ids(db.circuits.filter((c) => c.years.some((y) => inDecade(y, Number(p.decade))))),
  slots: (db) => viable(db, T.find((t) => t.id === 'ci-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real circuit, but used ${yrs((e as any).years)}.`,
});
add({
  id: 'ci-defunct', kind: 'circuit', category: 'circuits', level: 1, wildcard: true,
  text: (_, db) => `Name a circuit that's no longer on the F1 calendar`,
  pool: (_, db) => ids(db.circuits.filter((c) => !c.years.includes(db.meta.currentSeason))),
  slots: () => [{}],
  explain: (e, _p, db) => `${e.name} is on the ${db.meta.currentSeason} calendar.`,
  fact: (e) => `${e.name} hosted ${plural((e as any).races, 'World Championship race')} (${yrs((e as any).years)}).`,
});
add({
  id: 'ci-street', kind: 'circuit', category: 'circuits', level: 2, wildcard: true,
  text: () => 'Name a street circuit that has hosted a World Championship race',
  pool: (_, db) => ids(db.circuits.filter((c) => c.type === 'STREET')),
  slots: () => [{}],
  explain: (e) => `Real circuit, but ${e.name} is a ${String((e as any).type).toLowerCase()} circuit.`,
});
add({
  id: 'ci-driver-wins', kind: 'circuit', category: 'circuits', level: 2,
  text: (p, db) => `Name a circuit where ${fromName(p, db)} won`,
  pool: (p, db) => agg(db, String(p.driver))?.winCircuits ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'ci-driver-wins')!, famousDrivers(db, 60).filter((d) => d.wins >= 8).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real circuit, but ${fromName(p, db)} never won at ${e.name}.`,
});
add({
  id: 'ci-year', kind: 'circuit', category: 'circuits', level: 1,
  text: (p) => `Name a circuit on the ${p.year} F1 calendar`,
  pool: (p, db) => ids(db.circuits.filter((c) => c.years.includes(Number(p.year)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'ci-year')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p) => `Real circuit, but not used in ${p.year} (used ${yrs((e as any).years)}).`,
});

// ================================================================== ENGINES
add({
  id: 'e-any', kind: 'engine', category: 'engines', level: 1, wildcard: true,
  text: () => 'Name a company that has supplied F1 engines',
  pool: (_, db) => ids(db.engines),
  slots: () => [{}],
});
add({
  id: 'e-winner', kind: 'engine', category: 'engines', level: 1, wildcard: true,
  text: () => 'Name an engine manufacturer that has won a Grand Prix',
  pool: (_, db) => ids(db.engines.filter((e) => e.wins > 0)),
  slots: () => [{}],
  explain: (e) => `Real engine maker, but never won a race.`,
  fact: (e) => `${e.name} engines won ${plural((e as any).wins, 'race')}.`,
});
add({
  id: 'e-decade', kind: 'engine', category: 'engines', level: 1, wildcard: true,
  text: (p) => `Name an engine supplier that raced in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => ids(db.engines.filter((e) => e.years.some((y) => inDecade(y, Number(p.decade))))),
  slots: (db) => viable(db, T.find((t) => t.id === 'e-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real engine maker, but raced ${yrs((e as any).years)}.`,
});

// ================================================================== GRANDS PRIX
add({
  id: 'g-defunct', kind: 'grandprix', category: 'gp', level: 1, wildcard: true,
  text: () => "Name a Grand Prix that's no longer on the calendar",
  pool: (_, db) => ids(db.grandsPrix.filter((g) => !g.years.includes(db.meta.currentSeason))),
  slots: () => [{}],
  explain: (e, _p, db) => `The ${e.name} is on the ${db.meta.currentSeason} calendar.`,
  fact: (e) => `The ${e.name} was held ${plural((e as GrandPrix).years.length, 'time')} (${yrs((e as GrandPrix).years)}).`,
});
add({
  id: 'g-decade', kind: 'grandprix', category: 'gp', level: 1, wildcard: true,
  text: (p) => `Name a Grand Prix held in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => ids(db.grandsPrix.filter((g) => g.years.some((y) => inDecade(y, Number(p.decade))))),
  slots: (db) => viable(db, T.find((t) => t.id === 'g-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real race, but held ${yrs((e as GrandPrix).years)}.`,
});
add({
  id: 'g-driver-wins', kind: 'grandprix', category: 'gp', level: 2,
  text: (p, db) => `Name a Grand Prix that ${fromName(p, db)} won`,
  pool: (p, db) => agg(db, String(p.driver))?.winGps ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'g-driver-wins')!, famousDrivers(db, 60).filter((d) => d.wins >= 8).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real race, but ${fromName(p, db)} never won the ${e.name}.`,
});


// ------------------------------------------------------------------ stacked / race-specific (Unlimited depth)
const raceById = (db: F1DB, id: string | number) => db.memo('raceById', () => new Map(db.races.map((r) => [r.id, r]))).get(Number(id))!;
const raceName = (db: F1DB, id: string | number) => { const r = raceById(db, id); return `${r.year} ${gpName(db, r.gp)}`; };
const raceDrivers = (db: F1DB, id: string | number, fn: (pos: number, grid: number) => boolean) =>
  set(raceById(db, id).rows.filter(([, , , pos, grid]) => fn(pos, grid)).map(([d]) => db.drivers[d].id));
const raceTemplate = (id: string, text: (n: string) => string, fn: (pos: number, grid: number) => boolean, why: string) => add({
  id, kind: 'driver', category: 'race', level: 3,
  text: (p, db) => text(raceName(db, p.race)),
  pool: (p, db) => raceDrivers(db, p.race, fn),
  slots: (db) => db.races.filter((r) => bigEnough(r.rows.filter(([, , , pos, grid]) => fn(pos, grid)).length)).map((r) => ({ race: r.id })),
  explain: (e, p, db) => {
    const row = raceById(db, p.race).rows.find(([d]) => db.drivers[d].id === e.id);
    return row ? `${e.name} was in that race, but ${why}.` : `Real driver, but ${e.name} wasn't in the ${raceName(db, p.race)}.`;
  },
});
raceTemplate('d-race-start', (n) => `Name a driver who started the ${n}`, (pos) => isStart(pos), "didn't take the start");
raceTemplate('d-race-classified', (n) => `Name a driver who was classified as a finisher in the ${n}`, (pos) => pos > 0, 'wasn\'t classified');
raceTemplate('d-race-dnf', (n) => `Name a driver who retired from the ${n}`, (pos) => pos === -1, 'didn\'t retire from it');
raceTemplate('d-race-top10', (n) => `Name a driver who started the ${n} from the top ten on the grid`, (pos, grid) => isStart(pos) && grid >= 1 && grid <= 10, 'started outside the top ten');

add({
  id: 'd-two-years', kind: 'driver', category: 'season', level: 2,
  text: (p) => `Name a driver who started races in both ${p.a} and ${p.b}`,
  pool: (p, db) => driversWhere(db, (d) => d.teams.some(([y]) => y === Number(p.a)) && d.teams.some(([y]) => y === Number(p.b))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-two-years')!, range(1950, db.meta.currentSeason).flatMap((a) => range(2, 25).map((g) => ({ a, b: a + g }))).filter((x) => x.b <= db.meta.currentSeason)),
  explain: (e) => `Real driver, but raced ${yrs(asDriver(e).teams.map((t) => t[0]))}.`,
});
add({
  id: 'd-nat-year', kind: 'driver', category: 'nation-era', level: 3,
  text: (p, db) => `Name ${aOrAn(demonymOf(db, String(p.country)))} driver who started a race in ${p.year}`,
  pool: (p, db) => driversWhere(db, (d) => (d.nat === p.country || d.nat2 === p.country) && d.teams.some(([y]) => y === Number(p.year))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-nat-year')!, driverCountries(db).filter((c) => db.drivers.filter((d) => d.nat === c).length >= 20).flatMap((c) => range(1950, db.meta.currentSeason).map((y) => ({ country: c, year: y })))),
  explain: (e, p, db) => { const d = asDriver(e); return d.nat !== p.country && d.nat2 !== p.country ? `Real driver, but ${demonymOf(db, d.nat)}.` : `Right nationality, but didn't race in ${p.year} (${yrs([d.firstYear, d.lastYear])}).`; },
});
add({
  id: 'd-letter-decade', kind: 'driver', category: 'letter', level: 2,
  text: (p) => `Name a driver who raced in the ${decadeLabel(p.decade)} whose surname starts with ${String(p.letter).toUpperCase()}`,
  pool: (p, db) => driversWhere(db, (d) => basicNormalize(d.last)[0] === p.letter && d.teams.some(([y]) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-letter-decade')!, 'abcdefghijklmnopqrstuvwxyz'.split('').flatMap((l) => DECADES.map((d) => ({ letter: l, decade: d })))),
  explain: (e, p) => (basicNormalize(asDriver(e).last)[0] !== p.letter ? `Real driver, but "${asDriver(e).last}" doesn't start with ${String(p.letter).toUpperCase()}.` : `Right letter, but raced ${yrs([asDriver(e).firstYear, asDriver(e).lastYear])}.`),
});
const engineDrivers = (db: F1DB) => db.memo('engineDrivers', () => {
  const m = new Map<string, Map<string, Set<number>>>();
  for (const [r, d, , e] of db.starts()) { if (!e) continue; const em = m.get(e.id) ?? m.set(e.id, new Map()).get(e.id)!; (em.get(d.id) ?? em.set(d.id, new Set()).get(d.id)!).add(r.year); }
  return m;
});
const ename = (db: F1DB, id: string | number) => db.engine(String(id))?.name ?? String(id);
add({
  id: 'd-engine', kind: 'driver', category: 'engine', level: 2,
  text: (p, db) => `Name a driver who raced with ${ename(db, p.engine)} engines`,
  pool: (p, db) => set(engineDrivers(db).get(String(p.engine))?.keys() ?? []),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-engine')!, db.engines.map((e) => ({ engine: e.id }))),
  explain: (e, p, db) => `Real driver, but never raced with ${ename(db, p.engine)} power.`,
});
add({
  id: 'd-engine-decade', kind: 'driver', category: 'engine', level: 3,
  text: (p, db) => `Name a driver who raced with ${ename(db, p.engine)} engines in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => set([...(engineDrivers(db).get(String(p.engine)) ?? new Map<string, Set<number>>())].filter(([, ys]) => [...ys].some((y) => inDecade(y, Number(p.decade)))).map(([d]) => d)),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-engine-decade')!, db.engines.flatMap((e) => DECADES.map((d) => ({ engine: e.id, decade: d })))),
  explain: (e, p, db) => `Real driver, but no ${ename(db, p.engine)}-powered starts in the ${decadeLabel(p.decade)}.`,
});
add({
  id: 'd-podium-year', kind: 'driver', category: 'season', level: 2,
  text: (p) => `Name a driver who finished on the podium in ${p.year}`,
  pool: (p, db) => driversWhere(db, (d) => agg(db, d.id)?.podiumYears.has(Number(p.year)) ?? false),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-podium-year')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p) => `Real driver, but no podium in ${p.year}.`,
});
const circuitCtors = (db: F1DB) => db.memo('circuitCtors', () => {
  const m = new Map<string, Set<string>>();
  for (const [r, , c] of db.starts()) if (c) (m.get(r.circuit) ?? m.set(r.circuit, new Set()).get(r.circuit)!).add(c.id);
  return m;
});
add({
  id: 'c-circuit', kind: 'constructor', category: 'constructors', level: 2,
  text: (p, db) => `Name a constructor that raced at ${cname(db, p.circuit)}`,
  pool: (p, db) => circuitCtors(db).get(String(p.circuit)) ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-circuit')!, db.circuits.map((c) => ({ circuit: c.id }))),
  explain: (e, p, db) => `Real team, but never raced at ${cname(db, p.circuit)}.`,
});

raceTemplate('d-race-top10-finish', (n) => `Name a driver who finished in the top ten at the ${n}`, (pos) => pos >= 1 && pos <= 10, 'finished outside the top ten');
add({
  id: 'c-race', kind: 'constructor', category: 'race', level: 3,
  text: (p, db) => `Name a constructor that started the ${raceName(db, p.race)}`,
  pool: (p, db) => set(raceById(db, p.race).rows.filter(([, c, , pos]) => isStart(pos) && c >= 0).map(([, c]) => db.constructors[c].id)),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-race')!, db.races.map((r) => ({ race: r.id }))),
  explain: (e, p, db) => `Real team, but ${e.name} wasn't in the ${raceName(db, p.race)}.`,
});
const circuitDecadeDrivers = (db: F1DB) => db.groupDrivers('circuit-decade', (r) => `${r.circuit}|${Math.floor(r.year / 10) * 10}`, 'start');
add({
  id: 'd-circuit-decade', kind: 'driver', category: 'circuit-era', level: 3,
  text: (p, db) => `Name a driver who started a race at ${cname(db, p.circuit)} in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => circuitDecadeDrivers(db).get(`${p.circuit}|${p.decade}`) ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-circuit-decade')!, db.circuits.flatMap((c) => DECADES.map((d) => ({ circuit: c.id, decade: d })))),
  explain: (e, p, db) => `Real driver, but no start at ${cname(db, p.circuit)} in the ${decadeLabel(p.decade)}.`,
});
add({
  id: 'd-circuit-pair', kind: 'driver', category: 'circuit-era', level: 2,
  text: (p, db) => `Name a driver who raced at both ${cname(db, p.a)} and ${cname(db, p.b)}`,
  pool: (p, db) => { const a = circuitStarters(db).get(String(p.a)) ?? new Set<string>(); const b = circuitStarters(db).get(String(p.b)) ?? new Set<string>(); return set([...a].filter((x) => b.has(x))); },
  slots: (db) => {
    const cs = db.circuits.filter((c) => c.familiarity >= 45);
    const out: Params[] = [];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) out.push({ a: cs[i].id, b: cs[j].id });
    return viable(db, T.find((t) => t.id === 'd-circuit-pair')!, out);
  },
  explain: (e, p, db) => `Real driver, but didn't race at both ${cname(db, p.a)} and ${cname(db, p.b)}.`,
});
const teamCircuitDrivers = (db: F1DB) => db.memo('teamCircuit', () => {
  const m = new Map<string, Set<string>>();
  for (const [r, d, c] of db.starts()) if (c) { const k = `${c.id}|${r.circuit}`; (m.get(k) ?? m.set(k, new Set()).get(k)!).add(d.id); }
  return m;
});
add({
  id: 'd-team-circuit', kind: 'driver', category: 'team-venue', level: 3,
  text: (p, db) => `Name a driver who raced for ${db.ctorName(String(p.team))} at ${cname(db, p.circuit)}`,
  pool: (p, db) => teamCircuitDrivers(db).get(`${p.team}|${p.circuit}`) ?? new Set(),
  slots: (db) => [...teamCircuitDrivers(db)].filter(([, v]) => bigEnough(v.size)).map(([k]) => { const [team, circuit] = k.split('|'); return { team, circuit }; }),
  explain: (e, p, db) => (ctorDrivers(db, String(p.team)).has(e.id) ? `Raced for ${db.ctorName(String(p.team))}, but never at ${cname(db, p.circuit)} for them.` : `Real driver, but never raced for ${db.ctorName(String(p.team))}.`),
  fact: (e, p, db) => ctorFact(asDriver(e), String(p.team), db),
});

add({
  id: 'g-year', kind: 'grandprix', category: 'gp', level: 1, wildcard: true,
  text: (p) => `Name a Grand Prix on the ${p.year} calendar`,
  pool: (p, db) => ids(db.grandsPrix.filter((g) => g.years.includes(Number(p.year)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'g-year')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p) => `Real race, but not held in ${p.year} (${yrs((e as GrandPrix).years)}).`,
});
const driverPoleCircuits = (db: F1DB) => db.memo('poleCircuits', () => {
  const m = new Map<string, Set<string>>();
  for (const r of db.races) if (r.pole >= 0) { const id = db.drivers[r.pole].id; (m.get(id) ?? m.set(id, new Set()).get(id)!).add(r.circuit); }
  return m;
});
add({
  id: 'ci-driver-poles', kind: 'circuit', category: 'circuits', level: 2,
  text: (p, db) => `Name a circuit where ${fromName(p, db)} took pole position`,
  pool: (p, db) => driverPoleCircuits(db).get(String(p.driver)) ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'ci-driver-poles')!, famousDrivers(db, 50).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real circuit, but ${fromName(p, db)} never took pole at ${e.name}.`,
});
const gpStarters = (db: F1DB) => db.groupDrivers('gp', (r) => r.gp, 'start');
add({
  id: 'd-gp-start', kind: 'driver', category: 'gp', level: 1,
  text: (p, db) => `Name a driver who has started the ${gpName(db, p.gp)}`,
  pool: (p, db) => gpStarters(db).get(String(p.gp)) ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'd-gp-start')!, db.grandsPrix.map((g) => ({ gp: g.id }))),
  explain: (e, p, db) => `Real driver, but never started the ${gpName(db, p.gp)}.`,
});
const gpCtorWins = (db: F1DB) => db.memo('gpCtorWins', () => {
  const m = new Map<string, Set<string>>();
  for (const [r, , c, , pos] of db.starts()) if (pos === 1 && c) (m.get(r.gp) ?? m.set(r.gp, new Set()).get(r.gp)!).add(c.id);
  return m;
});
add({
  id: 'c-gp-win', kind: 'constructor', category: 'gp', level: 2,
  text: (p, db) => `Name a constructor that won the ${gpName(db, p.gp)}`,
  pool: (p, db) => gpCtorWins(db).get(String(p.gp)) ?? new Set(),
  slots: (db) => viable(db, T.find((t) => t.id === 'c-gp-win')!, db.grandsPrix.map((g) => ({ gp: g.id }))),
  explain: (e, p, db) => `Real team, but ${e.name} never won the ${gpName(db, p.gp)}.`,
});

// ================================================================== CARS
const asCar = (e: AnyEntity) => e as Car;
const carYears = (c: Car) => (c.years.length === 1 ? `${c.years[0]}` : `${c.years[0]}–${c.years[c.years.length - 1]}`);
const carsWhere = (db: F1DB, fn: (c: Car) => boolean) => ids(db.cars.filter(fn));
add({
  id: 'car-team', kind: 'car', category: 'cars', level: 1, wildcard: true,
  text: (p, db) => `Name an F1 car built by ${db.ctorName(String(p.team))}`,
  pool: (p, db) => carsWhere(db, (c) => c.constructorId === p.team),
  slots: (db) => viable(db, T.find((t) => t.id === 'car-team')!, db.constructors.map((c) => ({ team: c.id }))),
  explain: (e, _p, db) => `Real car, but the ${e.name} is a ${db.ctorName(asCar(e).constructorId)}.`,
});
add({
  id: 'car-decade', kind: 'car', category: 'cars', level: 1, wildcard: true,
  text: (p) => `Name an F1 car that raced in the ${decadeLabel(p.decade)}`,
  pool: (p, db) => carsWhere(db, (c) => c.years.some((y) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'car-decade')!, DECADES.map((d) => ({ decade: d }))),
  explain: (e) => `Real car, but it raced ${carYears(asCar(e))}.`,
});
add({
  id: 'car-driver', kind: 'car', category: 'cars', level: 2, wildcard: true,
  text: (p, db) => `Name an F1 car that ${fromName(p, db)} raced`,
  pool: (p, db) => carsWhere(db, (c) => c.drivers.includes(String(p.driver))),
  slots: (db) => viable(db, T.find((t) => t.id === 'car-driver')!, famousDrivers(db, 55).map((d) => ({ driver: d.id }))),
  explain: (e, p, db) => `Real car, but ${fromName(p, db)} never raced the ${e.name}.`,
});
add({
  id: 'car-title', kind: 'car', category: 'cars', level: 2, wildcard: true,
  text: () => "Name a car a team raced in a season it won the Constructors' title",
  pool: (_, db) => carsWhere(db, (c) => c.years.some((y) => db.ctor(c.constructorId)?.titles.includes(y))),
  slots: () => [{}],
  explain: (e, _p, db) => `Real car, but ${db.ctorName(asCar(e).constructorId)} didn't win the Constructors' title in ${carYears(asCar(e))}.`,
});
add({
  id: 'car-year', kind: 'car', category: 'cars', level: 2, wildcard: true,
  text: (p) => `Name an F1 car on the ${p.year} grid`,
  pool: (p, db) => carsWhere(db, (c) => c.years.includes(Number(p.year))),
  slots: (db) => viable(db, T.find((t) => t.id === 'car-year')!, range(1950, db.meta.currentSeason).map((y) => ({ year: y }))),
  explain: (e, p) => `Real car, but it wasn't raced in ${p.year} (${carYears(asCar(e))}).`,
});
add({
  id: 'car-team-decade', kind: 'car', category: 'cars', level: 2, wildcard: true,
  text: (p, db) => `Name a ${db.ctorName(String(p.team))} F1 car from the ${decadeLabel(p.decade)}`,
  pool: (p, db) => carsWhere(db, (c) => c.constructorId === p.team && c.years.some((y) => inDecade(y, Number(p.decade)))),
  slots: (db) => viable(db, T.find((t) => t.id === 'car-team-decade')!, db.constructors.filter((c) => c.familiarity >= 45).flatMap((c) => DECADES.map((d) => ({ team: c.id, decade: d })))),
  explain: (e, p, db) => (asCar(e).constructorId !== p.team ? `Real car, but it's a ${db.ctorName(asCar(e).constructorId)}.` : `Right team, but it raced ${carYears(asCar(e))}.`),
});

export const TEMPLATES: readonly Template[] = T;
export const templateById = new Map(T.map((t) => [t.id, t]));

/** Prompt identity: template + params, stable key (used for hashing / dedupe). */
export interface PromptSpec { t: string; p: Params }
export const promptKey = (s: PromptSpec) => `${s.t}:${Object.keys(s.p).sort().map((k) => `${k}=${s.p[k]}`).join(',')}`;

/** Everything needed to play one prompt. */
export interface ResolvedPrompt {
  spec: PromptSpec;
  key: string;
  template: Template;
  kind: EntityKind;
  text: string;
  pool: Set<string>;
}

export function resolvePrompt(spec: PromptSpec, db: F1DB): ResolvedPrompt {
  const template = templateById.get(spec.t);
  if (!template) throw new Error(`Unknown template ${spec.t}`);
  return { spec, key: promptKey(spec), template, kind: template.kind, text: template.text(spec.p, db), pool: template.pool(spec.p, db) };
}

export { isStart };
