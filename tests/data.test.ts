import { describe, expect, it } from 'vitest';
import { validateDatabase } from '../src/lib/data/validate';
import { db } from './helpers';

describe('database', () => {
  it('passes validation (no duplicates, impossible dates, broken references)', () => {
    const { errors } = validateDatabase(db);
    expect(errors).toEqual([]);
  });
  it('covers 1950 → the current season', () => {
    expect(db.races[0].year).toBe(1950);
    expect(db.meta.currentSeason).toBeGreaterThanOrEqual(2026);
    expect(db.drivers.length).toBeGreaterThan(770);
  });
  it('spot-checks well-known facts', () => {
    const d = (id: string) => db.driver(id)!;
    expect(d('michael-schumacher').titles).toHaveLength(7);
    expect(d('lewis-hamilton').titles).toHaveLength(7);
    expect(d('ayrton-senna').titles).toEqual([1988, 1990, 1991]);
    expect(d('giancarlo-baghetti').wonOnDebut).toBe(true);
    expect(d('kimi-raikkonen').titles).toEqual([2007]);
    expect(db.ctor('ferrari')!.titles.length).toBeGreaterThanOrEqual(16);
    expect(db.ctor('brawn')!.titles).toEqual([2009]);
    expect(d('charles-leclerc').nat).toBe('monaco');
  });
  it('every driver has at least one alias (surname)', () => {
    expect(db.drivers.filter((x) => x.aliases.length === 0)).toEqual([]);
  });
  it('familiarity ordering is sane', () => {
    const f = (id: string) => db.driver(id)!.familiarity;
    expect(f('lewis-hamilton')).toBeGreaterThan(f('nicola-larini'));
    expect(f('michael-schumacher')).toBeGreaterThan(f('ivan-capelli'));
    expect(f('ayrton-senna')).toBeGreaterThan(f('bruno-senna'));
  });
});
