/**
 * In-memory F1 database with lazily built indices. Pure: no I/O here (see load.ts / load-node.ts).
 */
import type {
  AnyEntity, Car, Circuit, Constructor, Database, Driver, Engine, EntityKind, GrandPrix, Race,
} from './types';
import { POS } from './types';

export const isStart = (pos: number) => pos > 0 || pos === POS.DNF || pos === POS.NC || pos === POS.DSQ || pos === POS.EX;

export class F1DB {
  readonly raw: Database;
  readonly drivers: Driver[];
  readonly constructors: Constructor[];
  readonly circuits: Circuit[];
  readonly engines: Engine[];
  readonly grandsPrix: GrandPrix[];
  readonly cars: Car[];
  readonly races: Race[];
  private byKind: Record<EntityKind, Map<string, AnyEntity>>;
  private cache = new Map<string, unknown>();

  constructor(raw: Database) {
    this.raw = raw;
    this.drivers = raw.drivers;
    this.constructors = raw.constructors;
    this.circuits = raw.circuits;
    this.engines = raw.engines;
    this.grandsPrix = raw.grandsPrix;
    this.cars = raw.cars ?? [];
    this.races = raw.races;
    this.byKind = {
      driver: new Map(raw.drivers.map((e) => [e.id, e])),
      constructor: new Map(raw.constructors.map((e) => [e.id, e])),
      circuit: new Map(raw.circuits.map((e) => [e.id, e])),
      engine: new Map(raw.engines.map((e) => [e.id, e])),
      grandprix: new Map(raw.grandsPrix.map((e) => [e.id, e])),
      car: new Map((raw.cars ?? []).map((e) => [e.id, e])),
    };
  }

  get meta() { return this.raw.meta; }
  get countries() { return this.raw.countries; }

  entities(kind: EntityKind): AnyEntity[] {
    switch (kind) {
      case 'driver': return this.drivers;
      case 'constructor': return this.constructors;
      case 'circuit': return this.circuits;
      case 'engine': return this.engines;
      case 'grandprix': return this.grandsPrix;
      case 'car': return this.cars;
    }
  }

  get<K extends EntityKind>(kind: K, id: string): Extract<AnyEntity, { kind: K }> | undefined {
    return this.byKind[kind].get(id) as Extract<AnyEntity, { kind: K }> | undefined;
  }
  driver(id: string) { return this.byKind.driver.get(id) as Driver | undefined; }
  ctor(id: string) { return this.byKind.constructor.get(id) as Constructor | undefined; }
  circuit(id: string) { return this.byKind.circuit.get(id) as Circuit | undefined; }
  engine(id: string) { return this.byKind.engine.get(id) as Engine | undefined; }
  gp(id: string) { return this.byKind.grandprix.get(id) as GrandPrix | undefined; }
  car(id: string) { return this.byKind.car.get(id) as Car | undefined; }

  /** Memoise an expensive derived value. */
  memo<T>(key: string, fn: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, fn());
    return this.cache.get(key) as T;
  }

  ctorName(id: string) { return this.ctor(id)?.name ?? id; }
  countryName(id: string | null) { return id ? this.countries[id]?.name ?? id : ''; }
  demonym(id: string) { return this.countries[id]?.demonym ?? this.countryName(id); }

  /** Iterate every starting result: (race, driver, constructor, engine, pos, grid). */
  *starts(): Generator<[Race, Driver, Constructor | undefined, Engine | undefined, number, number]> {
    for (const r of this.races) {
      for (const [d, c, e, pos, grid] of r.rows) {
        if (!isStart(pos)) continue;
        yield [r, this.drivers[d], this.constructors[c], e >= 0 ? this.engines[e] : undefined, pos, grid];
      }
    }
  }

  /** driverId → set of teammate ids (shared a constructor in the same race, both started). */
  teammates(driverId: string): Set<string> {
    const all = this.memo('teammates', () => {
      const m = new Map<string, Set<string>>();
      for (const r of this.races) {
        const byCtor = new Map<number, number[]>();
        for (const [d, c, , pos] of r.rows) if (isStart(pos)) (byCtor.get(c) ?? byCtor.set(c, []).get(c)!).push(d);
        for (const ds of byCtor.values()) for (const a of ds) for (const b of ds) {
          if (a === b) continue;
          const ia = this.drivers[a].id;
          (m.get(ia) ?? m.set(ia, new Set()).get(ia)!).add(this.drivers[b].id);
        }
      }
      return m;
    });
    return all.get(driverId) ?? new Set();
  }

  /** Best finishing position per (driver, constructor) and wins etc. — generic aggregate. */
  driverCtorStats(): Map<string, { starts: number; wins: number; podiums: number; years: Set<number> }> {
    return this.memo('dcs', () => {
      const m = new Map<string, { starts: number; wins: number; podiums: number; years: Set<number> }>();
      for (const [r, d, c, , pos] of this.starts()) {
        if (!c) continue;
        const k = `${d.id}|${c.id}`;
        const s = m.get(k) ?? { starts: 0, wins: 0, podiums: 0, years: new Set<number>() };
        s.starts++; s.years.add(r.year);
        if (pos === 1) s.wins++;
        if (pos >= 1 && pos <= 3) s.podiums++;
        m.set(k, s);
      }
      return m;
    });
  }

  driverTeams(driverId: string): string[] {
    const d = this.driver(driverId);
    return d ? [...new Set(d.teams.map((t) => t[1]))] : [];
  }

  /** Winners / pole sitters, grouped by a key function over races. */
  groupDrivers(key: string, raceKey: (r: Race) => string | null, which: 'win' | 'pole' | 'start' | 'podium'): Map<string, Set<string>> {
    return this.memo(`group:${key}:${which}`, () => {
      const m = new Map<string, Set<string>>();
      const add = (k: string, d: number) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(this.drivers[d].id);
      for (const r of this.races) {
        const k = raceKey(r);
        if (k === null) continue;
        if (which === 'pole') { if (r.pole >= 0) add(k, r.pole); continue; }
        for (const [d, , , pos] of r.rows) {
          if (which === 'win' && pos === 1) add(k, d);
          else if (which === 'podium' && pos >= 1 && pos <= 3) add(k, d);
          else if (which === 'start' && isStart(pos)) add(k, d);
        }
      }
      return m;
    });
  }

  /** constructor ids that started a race in a given year. */
  ctorsInYear(year: number): Set<string> {
    return this.memo(`ctorsInYear:${year}`, () => {
      const s = new Set<string>();
      for (const r of this.races) if (r.year === year) for (const [, c, , pos] of r.rows) if (isStart(pos) && c >= 0) s.add(this.constructors[c].id);
      return s;
    });
  }
}
