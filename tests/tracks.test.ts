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
    // Read the dates from the calendar: the weekly data refresh moves SEASON on to the next year.
    const cal = TRACKS.filter((t) => t.current).sort((a, b) => a.round! - b.round!);
    const day = 86_400_000;
    const at = (t: (typeof cal)[number]) => Date.parse(`${t.date}T12:00:00Z`);
    const last = cal[cal.length - 1];
    expect(defaultTrackId(Date.UTC(SEASON, 0, 1))).toBe(cal[0].id);
    expect(defaultTrackId(at(cal[0]))).toBe(cal[0].id);
    expect(defaultTrackId(at(cal[0]) + day)).toBe(cal[1].id);
    expect(defaultTrackId(at(last))).toBe(last.id);
    expect(defaultTrackId(at(last) + day)).toBe(last.id);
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
