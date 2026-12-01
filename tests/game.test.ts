import { describe, expect, it } from 'vitest';
import normalPool from '../data/generated/daily-pool-normal-v1.json';
import nichePool from '../data/generated/daily-pool-niche-v1.json';
import normalV2 from '../data/generated/daily-pool-normal-v2.json';
import nicheV2 from '../data/generated/daily-pool-niche-v2.json';
import archiveFixture from './fixtures/archive-v1.json';
import type { DailyPoolItem, Mode } from '../src/lib/daily/types';
import {
  DAY_MS, LAUNCH_DATE_UTC, V2_START_DAY, dailyPuzzle, dateKeyFor, dayIndexAt, dayIndexForDate, epochLength, epochSchedule, msUntilNextDay, poolVersionFor,
  puzzleForDay, todaysPuzzle, type VersionedPools,
} from '../src/lib/daily/schedule';
import { cyrb128, mulberry32, rngFromString, seededShuffle } from '../src/lib/rng/seed';
import { scorePool, tierFor, chooseGem } from '../src/lib/game/scoring';
import { ALL_STAGES, GRAND_SLAM, TIERS, stageOf } from '../src/lib/game/tiers.config';
import { TEMPLATES, resolvePrompt } from '../src/lib/game/prompts/templates';
import { buildContext, evaluateTyped } from '../src/lib/game/evaluate';
import deny from '../data/manual/denylist.json';
import { UnlimitedGenerator, totalPromptCount, MIN_POOL, MAX_POOL, levelsFor } from '../src/lib/unlimited/generator';
import { db, play, okId } from './helpers';

const POOL = normalPool as unknown as DailyPoolItem[];
const NICHE = nichePool as unknown as DailyPoolItem[];
const POOL2 = normalV2 as unknown as DailyPoolItem[];
const NICHE2 = nicheV2 as unknown as DailyPoolItem[];
const POOLS = { 1: { normal: POOL, niche: NICHE }, 2: { normal: POOL2, niche: NICHE2 } } as VersionedPools;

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
  it('every pool is big, and every prompt has a valid gem and a fun fact', () => {
    expect(POOL.length).toBeGreaterThanOrEqual(400);
    expect(NICHE.length).toBeGreaterThanOrEqual(400);
    expect(POOL2.length).toBeGreaterThanOrEqual(340);
    expect(NICHE2.length).toBeGreaterThanOrEqual(400);
    for (const p of [...POOL, ...NICHE, ...POOL2, ...NICHE2]) {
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

describe('stages', () => {
  it('percentile → stage boundaries', () => {
    expect([0, 19.9, 20, 49.9, 50, 79.9, 80, 100].map((p) => tierFor(p).id)).toEqual(
      ['blowout', 'blowout', 'q2', 'q2', 'q3', 'q3', 'winner', 'winner']);
  });
  it('five stages; points and distance rise with every step; each has lines and radio', () => {
    expect(ALL_STAGES.map((s) => s.id)).toEqual(['blowout', 'q2', 'q3', 'winner', 'grandslam']);
    expect(ALL_STAGES.map((s) => s.step)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < ALL_STAGES.length; i++) {
      expect(ALL_STAGES[i].points).toBeGreaterThan(ALL_STAGES[i - 1].points);
      expect(ALL_STAGES[i].meters).toBeGreaterThan(ALL_STAGES[i - 1].meters);
    }
    for (const s of ALL_STAGES) { expect(s.lines.length).toBeGreaterThanOrEqual(3); expect(s.radio.every((r) => r.includes('{name}'))).toBe(true); }
    expect(TIERS).toHaveLength(4);
  });
  it('results saved with the old tiers map onto the new stages', () => {
    expect(['grandstand', 'fanzone', 'midfield', 'points', 'podium', 'frontrow', 'pole', 'parcferme', 'backmarker', 'purple'].map((t) => stageOf(t)?.id)).toEqual(
      ['blowout', 'blowout', 'q2', 'q2', 'q3', 'q3', 'q3', 'winner', 'winner', 'grandslam']);
    expect(stageOf('none')).toBeNull();
  });
  it('rarity is relative to the prompt: same driver, different tier', () => {
    const spanish = play('d-nat', { country: 'spain' }, 'Fernando Alonso');
    const minardi = play('d-team', { team: 'minardi' }, 'Fernando Alonso');
    expect(spanish.status).toBe('ok');
    expect(minardi.status).toBe('ok');
    if (spanish.status === 'ok' && minardi.status === 'ok') {
      expect(spanish.tier.id).toBe('blowout');
      expect(minardi.pct).toBeLessThan(10); // still the most famous Minardi driver…
      const gilles = play('d-team', { team: 'ferrari' }, 'Gilles Villeneuve');
      const larini = play('d-team', { team: 'ferrari' }, 'Larini');
      const ham = play('d-team', { team: 'ferrari' }, 'Hamilton');
      expect(ham.status === 'ok' && ham.tier.id).toBe('blowout');
      expect(gilles.status === 'ok' && larini.status === 'ok' && larini.pct > gilles.pct).toBe(true);
    }
    // …but the same driver is a different tier on a narrower prompt.
    const webber = [play('d-nat', { country: 'australia' }, 'Webber'), play('d-team', { team: 'jaguar' }, 'Webber')];
    expect(webber.every((o) => o.status === 'ok')).toBe(true);
    if (webber[0].status === 'ok' && webber[1].status === 'ok') expect(webber[0].tier.id).not.toBe(webber[1].tier.id);
  });
  it('Grand Slam: the gem scores the top stage', () => {
    const o = play('d-team', { team: 'ferrari' }, 'scarfiotti', 'ludovico-scarfiotti');
    expect(o.status === 'ok' && o.isGem && o.tier.id === 'grandslam' && o.points).toBe(GRAND_SLAM.points);
    expect(o.status === 'ok' && o.meters).toBe(3000);
  });
  it('typed play: a shared surname asks for the full name; the full name scores', () => {
    const ctx = buildContext(db, resolvePrompt({ t: 'd-team', p: { team: 'jordan' } }, db), null, deny.pairs);
    const o = evaluateTyped('Schumacher', ctx);
    expect(o.status).toBe('ambiguous');
    if (o.status === 'ambiguous') expect(o.reason).not.toMatch(/Ralf|Michael|Mick/);
    expect(okId(evaluateTyped('Ralf Schumacher', ctx))).toBe('ralf-schumacher');
    expect(okId(evaluateTyped('Mick Schumacher', ctx))).toMatch(/^incorrect/);
  });
  it('the picker never gives away which namesake fits', () => {
    const o = play('d-team', { team: 'jordan' }, 'Schumacher');
    expect(o.status).toBe('pick');
    if (o.status === 'pick') expect(o.candidates.map((c) => c.id)).toEqual(expect.arrayContaining(['michael-schumacher', 'ralf-schumacher', 'mick-schumacher']));
  });
  it('World Champion badge for the single most common answer', () => {
    const o = play('d-team', { team: 'ferrari' }, 'Lewis Hamilton');
    expect(o.status === 'ok' && o.badges).toContain('world-champion');
  });
  it('Undercut Failed badge for cult answers', () => {
    const o = play('d-team', { team: 'williams' }, 'Latifi');
    expect(o.status === 'ok' && o.badges).toContain('undercut');
  });
  it('the same answer can score again on another question the same day', () => {
    expect(okId(play('d-team', { team: 'ferrari' }, 'Hamilton', null, new Set(['driver:lewis-hamilton'])))).toBe('lewis-hamilton');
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

describe('pool versions and the frozen archive', () => {
  it('days before 1 Dec 2026 use v1, from then on v2', () => {
    expect(V2_START_DAY).toBe(dayIndexForDate('2026-12-01'));
    expect(poolVersionFor(29)).toBe(1);
    expect(poolVersionFor(30)).toBe(2);
  });
  it('the archive (1–30 Nov 2026) is exactly as it was', () => {
    const fx = archiveFixture as unknown as Record<Mode, Record<string, { key: string; text: string; gem: string }[]>>;
    for (const mode of ['normal', 'niche'] as Mode[]) {
      for (let d = 0; d < V2_START_DAY; d++) {
        const got = puzzleForDay(POOLS, d, mode).prompts.map((p) => ({ key: p.key, text: p.text, gem: p.gem.id }));
        expect(got, `${mode} day ${d}`).toEqual(fx[mode][String(d)]);
      }
    }
  });
  it('v2 days: 7 prompts, distinct categories, no repeats within an epoch, modes never share a prompt', () => {
    for (let d = V2_START_DAY; d < V2_START_DAY + 120; d++) {
      const a = puzzleForDay(POOLS, d, 'normal');
      const b = puzzleForDay(POOLS, d, 'niche');
      expect(a.version).toBe(2);
      for (const pz of [a, b]) {
        expect(pz.prompts).toHaveLength(7);
        expect(new Set(pz.prompts.map((p) => p.category)).size).toBe(7);
      }
      expect(a.prompts.filter((p) => b.prompts.some((q) => q.key === p.key))).toEqual([]);
    }
    for (const [pool, mode] of [[POOL2, 'normal'], [NICHE2, 'niche']] as [DailyPoolItem[], Mode][]) {
      const keys = epochSchedule(pool, 0, mode, 2).flat().map((p) => p.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it('Normal v2 is easier than Normal v1 (more common answers, better-known gems)', () => {
    const famGem = (pool: DailyPoolItem[]) => pool.reduce((s, p) => s + db.get(p.kind, p.gem.id)!.familiarity, 0) / pool.length;
    expect(famGem(POOL2)).toBeGreaterThan(famGem(NICHE2));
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
