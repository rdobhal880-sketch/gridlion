/**
 * Shared data types for GRIDLION's static F1 database.
 * Produced by `scripts/build-data.ts` from the open-source f1db dataset (CC BY 4.0).
 */

export type EntityKind = 'driver' | 'constructor' | 'circuit' | 'engine' | 'grandprix' | 'car';

export interface Country {
  id: string;
  name: string;
  demonym: string | null;
  continent: string;
}

export interface BaseEntity {
  id: string;
  kind: EntityKind;
  /** Canonical display name, e.g. "Kimi Räikkönen". */
  name: string;
  /** Extra names that should resolve to this entity (nicknames, old names, codes...). */
  aliases: string[];
  /** 0–100, higher = more widely known. See familiarity.config.ts. */
  familiarity: number;
  /** Breakdown of the familiarity blend, kept for debugging/tuning. */
  famParts?: Record<string, number>;
  /** Hand-flagged "everyone thinks this is obscure" answer (powers UNDERCUT FAILED). */
  cult?: boolean;
}

export interface Driver extends BaseEntity {
  kind: 'driver';
  first: string;
  last: string;
  full: string;
  code: string | null;
  permanentNumber: number | null;
  nat: string;
  nat2: string | null;
  dob: string;
  dod: string | null;
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  points: number;
  titles: number[];
  firstYear: number;
  lastYear: number;
  /** [year, constructorId] for every season/team the driver STARTED a race for. */
  teams: [number, string][];
  /** Driver whose only World Championship starts were Indianapolis 500s (1950–60). */
  indyOnly: boolean;
  /** Won the first World Championship race they started. */
  wonOnDebut: boolean;
}

export interface Constructor extends BaseEntity {
  kind: 'constructor';
  full: string;
  country: string;
  /** Lineage chain, oldest first. Same chain is stored on every member. */
  chronology: { id: string; from: number; to: number | null }[];
  firstYear: number;
  lastYear: number;
  starts: number;
  wins: number;
  titles: number[];
  /** Still racing in the latest season. */
  active: boolean;
}

export interface Circuit extends BaseEntity {
  kind: 'circuit';
  full: string;
  place: string;
  country: string;
  type: string;
  years: number[];
  races: number;
}

export interface Engine extends BaseEntity {
  kind: 'engine';
  country: string;
  years: number[];
  wins: number;
  starts: number;
}

export interface GrandPrix extends BaseEntity {
  kind: 'grandprix';
  full: string;
  short: string;
  country: string | null;
  years: number[];
}

/**
 * An F1 car MODEL. Lettered variants (Lotus 72B/C/D/E, Williams FW07B…) are merged into one model,
 * so "Lotus 72" is a single answer. Built from each season's entry list.
 */
export interface Car extends BaseEntity {
  kind: 'car';
  constructorId: string;
  years: number[];
  /** Drivers who started a race for this constructor in a season this car was entered. */
  drivers: string[];
  /** f1db chassis ids merged into this model. */
  variants: string[];
}

/** Result status codes stored in compact race rows. */
export const POS = {
  DNF: -1,
  NC: -2,
  DSQ: -3,
  EX: -4,
  DNS: -5,
  DNQ: -6,
  DNPQ: -7,
  DNP: -8,
} as const;

/**
 * Compact race result row: [driverIdx, constructorIdx, engineIdx, pos, grid].
 * pos > 0 = classified finishing position; pos < 0 = one of POS.
 * grid = 0 when unknown / pit lane.
 */
export type ResultRow = [number, number, number, number, number];

export interface Race {
  id: number;
  year: number;
  round: number;
  date: string;
  gp: string;
  circuit: string;
  /** driverIdx of pole sitter (qualifying P1), or -1. */
  pole: number;
  /** driverIdx of fastest lap holder, or -1. */
  fl: number;
  rows: ResultRow[];
}

export interface Meta {
  builtAt: string;
  source: string;
  sourceCommit: string;
  latestCompletedSeason: number;
  currentSeason: number;
  lastRaceWithResults: { year: number; round: number; gp: string; date: string };
  counts: Record<string, number>;
  pageviews: boolean;
}

export interface Database {
  meta: Meta;
  countries: Record<string, Country>;
  drivers: Driver[];
  constructors: Constructor[];
  circuits: Circuit[];
  engines: Engine[];
  grandsPrix: GrandPrix[];
  cars: Car[];
  races: Race[];
}

export type AnyEntity = Driver | Constructor | Circuit | Engine | GrandPrix | Car;
