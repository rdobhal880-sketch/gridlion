import { describe, expect, it } from 'vitest';
import { TRACKS, SEASON, defaultTrackId, eraFor, lookFor, trackById } from '../src/lib/scene/looks';
import { DESIGNS } from '../src/lib/scene/designs';
import outlines from '../src/lib/scene/track-outlines.json';
import circuits from '../data/generated/circuits.json';

describe('background circuits', () => {
  it('every circuit F1 has raced on is in the picker', () => {
    expect(TRACKS.length).toBe(circuits.length);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length);
  });
  it('the current calendar includes rounds still to come', () => {
    const cal = TRACKS.filter((t) => t.current);
    expect(cal.length).toBeGreaterThanOrEqual(20);
    expect(cal.every((t) => t.round && t.date?.startsWith(String(SEASON)))).toBe(true);
    expect(trackById('yas-marina')?.current).toBe(true);
  });
  it('the next race is picked by default', () => {
    expect(defaultTrackId(Date.UTC(2026, 11, 1))).toBe('yas-marina');
    expect(defaultTrackId(Date.UTC(2026, 2, 1))).toBe(TRACKS.find((t) => t.round === 1)!.id);
  });
  it('every circuit has a look, and old ones bring their era', () => {
    for (const t of TRACKS) {
      const look = lookFor(t);
      expect(look.far.length).toBeGreaterThan(0);
      expect(DESIGNS[eraFor(t)]).toBeTruthy();
    }
    expect(eraFor(trackById('pedralbes')!)).toBe('50s');
    expect(eraFor(trackById('reims')!)).toBe('60s');
    expect(eraFor(trackById('watkins-glen')!)).toBe('70s');
    expect(eraFor(trackById('brands-hatch')!)).toBe('80s');
    expect(eraFor(trackById('kyalami')!)).toBe('90s');
    expect(eraFor(trackById('monza')!)).toBe('modern');
    expect(lookFor(trackById('spa-francorchamps')!).rain).toBe(true);
    expect(lookFor(trackById('marina-bay')!).time).toBe('night');
    expect(lookFor(trackById('pedralbes')!).barrier).toBe('hay');
  });
  it('real outlines for every current circuit', () => {
    const o = outlines as Record<string, string>;
    for (const t of TRACKS.filter((x) => x.current)) expect(o[t.id], t.id).toMatch(/^M[\d.]+ [\d.]+L/);
  });
});
