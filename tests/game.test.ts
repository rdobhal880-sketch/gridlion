import { describe, expect, it } from 'vitest';
import normalPool from '../data/generated/daily-pool-normal.json';
import nichePool from '../data/generated/daily-pool-niche.json';
import type { DailyPoolItem } from '../src/lib/daily/types';
import {
  DAY_MS, LAUNCH_DATE_UTC, dailyPuzzle, dateKeyFor, dayIndexAt, dayIndexForDate, epochLength, epochSchedule, msUntilNextDay, todaysPuzzle,
} from '../src/lib/daily/schedule';
import { cyrb128, mulberry32, rngFromString, seededShuffle } from '../src/lib/rng/seed';
import { scorePool, speedFor, tierFor, purpleLapSpeed, chooseGem } from '../src/lib/game/scoring';
import { TIERS } from '../src/lib/game/tiers.config';
import { TEMPLATES, resolvePrompt } from '../src/lib/game/prompts/templates';
import { UnlimitedGenerator, totalPromptCount, MIN_POOL, MAX_POOL, levelsFor } from '../src/lib/unlimited/generator';
import { db, play, okId } from './helpers';

const POOL = normalPool as unknown as DailyPoolItem[];
const NICHE = nichePool as unknown as DailyPoolItem[];

describe('seeded RNG', () => {
  it('is deterministic', () => {
    const a = rngFromString('x'); const b = rngFromString('x');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(cyrb128('gridlion')).toEqual(cyrb128('gridlion'));
    expect(mulberry32(1)()).toBe(mulberry32(1)());
  });
  it('different seeds differ, shuffle keeps all items', () => {
    expect(rngFromString('a')()).not.toBe(rngFromString('b')());
    const s = seededShuffle([1, 2, 3, 4, 5, 6], rngFromString('s'));
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('daily pools (Normal + Niche)', () => {
  it('each has 400+ prompts, each with a valid gem and a fun fact', () => {
    expect(POOL.length).toBeGreaterThanOrEqual(400);
    expect(NICHE.length).toBeGreaterThanOrEqual(400);
    for (const p of [...POOL, ...NICHE]) {
      expect(p.gem.id).toBeTruthy();
      expect(p.gem.fact.length).toBeGreaterThan(20);
      const rp = resolvePrompt(p.spec, db);
      expect(rp.pool.has(p.gem.id)).toBe(true); // the gem is a valid answer
      expect(rp.text).toBe(p.text);
    }
  });
  it('Niche never repeats a Normal prompt, and Normal is about better-known subjects', () => {
    const normalKeys = new Set(POOL.map((p) => p.key));
    expect(NICHE.filter((p) => normalKeys.has(p.key))).toEqual([]);
    expect(POOL.every((p) => p.mode === 'normal') && NICHE.every((p) => p.mode === 'niche')).toBe(true);
    const avgGemFam = (pool: DailyPoolItem[]) => pool.reduce((s, p) => s + db.get(p.kind, p.gem.id)!.familiarity, 0) / pool.length;
    expect(avgGemFam(POOL)).toBeGreaterThan(avgGemFam(NICHE));
    expect(POOL.some((p) => p.category === 'race')).toBe(false);
  });
  it('the two modes deal different prompts on the same day', () => {
    const day = 40;
    const a = dailyPuzzle(POOL, day, 'normal').prompts.map((p) => p.key);
    const b = dailyPuzzle(NICHE, day, 'niche').prompts.map((p) => p.key);
    expect(a.filter((k) => b.includes(k))).toEqual([]);
    for (let d = 0; d < 60; d++) expect(new Set(dailyPuzzle(NICHE, d, 'niche').prompts.map((p) => p.category)).size).toBe(7);
  });
  it('the gem is never the most familiar answer and is gettable', () => {
    for (const p of POOL.slice(0, 120)) {
      const rp = resolvePrompt(p.spec, db);
      const ents = [...rp.pool].map((id) => db.get(rp.kind, id)!);
      const ps = scorePool(ents);
      expect(ps.order[0]).not.toBe(p.gem.id);
      expect(db.get(rp.kind, p.gem.id)!.familiarity).toBeGreaterThanOrEqual(22);
    }
  });
});

describe('daily schedule', () => {
  it('same date → same 7 prompts (any device, any time of day)', () => {
    const morning = Date.UTC(2026, 11, 3, 0, 0, 1);
    const night = Date.UTC(2026, 11, 3, 23, 59, 59);
    expect(todaysPuzzle(POOL, morning).prompts.map((p) => p.key)).toEqual(todaysPuzzle(POOL, night).prompts.map((p) => p.key));
    // Pool order must not matter (two browsers may load JSON differently).
    const shuffled = seededShuffle(POOL, rngFromString('other-order'));
    expect(todaysPuzzle(shuffled, morning).prompts.map((p) => p.key)).toEqual(todaysPuzzle(POOL, morning).prompts.map((p) => p.key));
  });
  it('changes at exactly 00:00 UTC', () => {
    const before = Date.UTC(2026, 11, 3, 23, 59, 59, 999);
    const after = before + 1;
    expect(dayIndexAt(after)).toBe(dayIndexAt(before) + 1);
    expect(todaysPuzzle(POOL, before).prompts[0].key).not.toBe(todaysPuzzle(POOL, after).prompts[0].key);
    expect(msUntilNextDay(before)).toBe(1);
  });
  it('launch day is GP #1 and dates round-trip', () => {
    expect(dayIndexAt(LAUNCH_DATE_UTC)).toBe(0);
    expect(dailyPuzzle(POOL, 0).gp).toBe(1);
    expect(dateKeyFor(0)).toBe('2026-11-01');
    expect(dayIndexForDate('2027-01-01')).toBe(61);
    expect(dateKeyFor(dayIndexForDate('2027-03-15'))).toBe('2027-03-15');
  });
  it('every day has 7 prompts: 1 easy, 2 medium, 2 hard, 1 very hard, 1 wildcard, all categories distinct', () => {
    for (let d = 0; d < 120; d++) {
      const p = dailyPuzzle(POOL, d).prompts;
      expect(p).toHaveLength(7);
      const count = (x: string) => p.filter((q) => q.difficulty === x).length;
      expect([count('easy'), count('medium'), count('hard'), count('veryhard'), count('wildcard')]).toEqual([1, 2, 2, 1, 1]);
      expect(p[0].difficulty).toBe('easy');
      expect(new Set(p.map((q) => q.category)).size).toBe(7);
    }
  });
  it('no prompt repeats within an epoch', () => {
    const len = epochLength(POOL);
    expect(len).toBeGreaterThanOrEqual(40);
    for (let e = 0; e < 8; e++) for (const day of epochSchedule(POOL, e)) expect(new Set(day.map((p) => p.category)).size).toBe(7);
    for (const epoch of [0, 1]) {
      const keys = epochSchedule(POOL, epoch).flat().map((p) => p.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(epochSchedule(POOL, 0)[0].map((p) => p.key)).not.toEqual(epochSchedule(POOL, 1)[0].map((p) => p.key));
  });
  it('archive days use the same function as live days', () => {
    const d = dayIndexForDate('2027-02-14');
    expect(dailyPuzzle(POOL, d).prompts.map((p) => p.key)).toEqual(todaysPuzzle(POOL, Date.UTC(2027, 1, 14, 12)).prompts.map((p) => p.key));
    expect(DAY_MS).toBe(86_400_000);
  });
});

describe('tiers & speed', () => {
  it('percentile → tier boundaries', () => {
    expect([0, 7.9, 8, 18, 30, 44, 58, 70, 82, 93, 100].map((p) => tierFor(p).id)).toEqual(
      ['grandstand', 'grandstand', 'fanzone', 'midfield', 'points', 'podium', 'frontrow', 'pole', 'parcferme', 'backmarker', 'backmarker']);
  });
  it('speed stays inside each tier\'s range and rises with rarity', () => {
    let last = -1;
    for (let p = 0; p <= 100; p += 0.5) {
      const s = speedFor(p);
      const t = tierFor(p);
      expect(s).toBeGreaterThanOrEqual(t.speed[0]);
      expect(s).toBeLessThanOrEqual(t.speed[1]);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(purpleLapSpeed()).toBe(300);
    expect(TIERS).toHaveLength(9);
  });
  it('rarity is relative to the prompt: same driver, different tier', () => {
    const spanish = play('d-nat', { country: 'spain' }, 'Fernando Alonso');
    const minardi = play('d-team', { team: 'minardi' }, 'Fernando Alonso');
    expect(spanish.status).toBe('ok');
    expect(minardi.status).toBe('ok');
    if (spanish.status === 'ok' && minardi.status === 'ok') {
      expect(spanish.tier.id).toBe('grandstand');
      expect(minardi.pct).toBeLessThan(10); // still the most famous Minardi driver…
      const gilles = play('d-team', { team: 'ferrari' }, 'Gilles Villeneuve');
      const larini = play('d-team', { team: 'ferrari' }, 'Larini');
      const ham = play('d-team', { team: 'ferrari' }, 'Hamilton');
      expect(ham.status === 'ok' && ham.tier.id).toBe('grandstand');
      expect(gilles.status === 'ok' && larini.status === 'ok' && larini.pct > gilles.pct).toBe(true);
    }
    // …but the same driver is a different tier on a narrower prompt.
    expect(TIERS.map((t) => t.speed[0])).toEqual([...TIERS.map((t) => t.speed[0])].sort((x, y) => x - y));
    const kubica = [play('d-nat', { country: 'poland' }, 'Kubica'), play('d-team', { team: 'williams' }, 'Kubica')];
    expect(kubica.every((o) => o.status === 'ok')).toBe(true);
    if (kubica[0].status === 'ok' && kubica[1].status === 'ok') expect(kubica[0].tier.id).not.toBe(kubica[1].tier.id);
  });
  it('Purple Lap: the gem scores purple with its bonus', () => {
    const o = play('d-team', { team: 'ferrari' }, 'scarfiotti', 'ludovico-scarfiotti');
    expect(o.status === 'ok' && o.isGem && o.tier.id === 'purple' && o.speed).toBe(300);
  });
  it('World Champion badge for the single most common answer', () => {
    const o = play('d-team', { team: 'ferrari' }, 'Lewis Hamilton');
    expect(o.status === 'ok' && o.badges).toContain('world-champion');
  });
  it('Undercut Failed badge for cult answers', () => {
    const o = play('d-team', { team: 'williams' }, 'Latifi');
    expect(o.status === 'ok' && o.badges).toContain('undercut');
  });
  it('Red Flag: an answer already used today', () => {
    const o = play('d-team', { team: 'ferrari' }, 'Hamilton', null, new Set(['driver:lewis-hamilton']));
    expect(o.status).toBe('redflag');
    expect(okId(play('d-team', { team: 'ferrari' }, 'Hamilton', null, new Set(['constructor:lewis-hamilton'])))).toBe('lewis-hamilton');
  });
  it('observed player counts replace estimates once there is enough data', () => {
    const rp = resolvePrompt({ t: 'd-team', p: { team: 'ferrari' } }, db);
    const ents = [...rp.pool].map((id) => db.driver(id)!);
    const counts = new Map(ents.map((e) => [e.id, 1]));
    counts.set('nicola-larini', 900); // everyone says Larini
    const ps = scorePool(ents, counts);
    expect(ps.observed).toBe(true);
    expect(ps.order[0]).toBe('nicola-larini');
    expect(chooseGem(ents, ps)?.id).not.toBe('nicola-larini');
  });
});

describe('cars as answers', () => {
  it.each([
    ['car-team', { team: 'ferrari' }, 'F2004', 'ferrari-f2004'],
    ['car-team', { team: 'ferrari' }, 'ferrari f2004', 'ferrari-f2004'],
    ['car-team', { team: 'mclaren' }, 'MP4/4', 'mclaren-mp4-4'],
    ['car-team', { team: 'mclaren' }, 'mp4-4', 'mclaren-mp4-4'],
    ['car-team', { team: 'lotus' }, 'Lotus 72D', 'lotus-72'],
    ['car-team', { team: 'lotus' }, 'lotus 72', 'lotus-72'],
    ['car-team', { team: 'williams' }, 'FW14B', 'williams-fw14'],
    ['car-team', { team: 'red-bull' }, 'RB19', 'red-bull-rb19'],
    ['car-team', { team: 'mercedes' }, 'W11', 'mercedes-f1-w11'],
    ['car-team', { team: 'tyrrell' }, 'P34', 'tyrrell-p34'],
  ] as [string, Record<string, string>, string, string][])('%s %j: "%s" → %s', (t, p, input, id) => {
    expect(okId(play(t, p, input))).toBe(id);
  });
  it('a real car from the wrong team is "incorrect"', () => {
    expect(play('car-team', { team: 'ferrari' }, 'MP4/4').status).toBe('incorrect');
  });
  it('car prompts have answers for every slot', () => {
    expect(db.cars.length).toBeGreaterThan(500);
    expect(resolvePrompt({ t: 'car-team', p: { team: 'ferrari' } }, db).pool.size).toBeGreaterThan(50);
  });
});

describe('prompt templates', () => {
  it('60+ templates producing 10,000+ unique prompts, every pool 8–2,000 answers', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    let n = 0;
    for (const t of TEMPLATES) {
      for (const p of t.slots(db)) {
        const size = t.pool(p, db).size;
        expect(size, `${t.id} ${JSON.stringify(p)}`).toBeGreaterThanOrEqual(MIN_POOL);
        expect(size).toBeLessThanOrEqual(MAX_POOL);
        n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(10_000);
    expect(totalPromptCount(db)).toBe(n);
  });
});

describe('unlimited', () => {
  it('500 prompts in a row with zero repeats', () => {
    const seen = new Set<string>();
    const g = new UnlimitedGenerator(db, seen, 'test-run');
    const keys = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const p = g.next();
      expect(keys.has(p.key)).toBe(false);
      keys.add(p.key);
      expect(p.pool.size).toBeGreaterThanOrEqual(MIN_POOL);
      expect(p.pool.size).toBeLessThanOrEqual(MAX_POOL);
    }
    expect(keys.size).toBe(500);
  });
  it('never repeats across sessions when the seen-set persists', () => {
    const seen = new Set<string>();
    const a = new UnlimitedGenerator(db, seen, 'one');
    const first = Array.from({ length: 100 }, () => a.next().key);
    const b = new UnlimitedGenerator(db, seen, 'one'); // same seed on purpose
    const second = Array.from({ length: 100 }, () => b.next().key);
    expect(second.filter((k) => first.includes(k))).toEqual([]);
  });
  it('ramps difficulty: first 5 broad, then stacked', () => {
    const g = new UnlimitedGenerator(db, new Set(), 'ramp');
    const levels = Array.from({ length: 30 }, () => g.next().template.level);
    expect(levels.slice(0, 5).every((l) => l === 1)).toBe(true);
    expect(levels.slice(15).every((l) => l >= 2)).toBe(true);
    expect(levelsFor(20)).toEqual([2, 3]);
  });
});
