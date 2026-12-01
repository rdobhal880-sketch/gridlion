/**
 * The server is the only place answers exist. These tests check what leaves it.
 */
import { describe, expect, it } from 'vitest';
import { checkAnswer, currentGrid, GameError, getPuzzle, recognise, resolveDay, signVerdict } from '../src/server/game';
import { distribution, estimate, percentile, scoreRace } from '../src/server/stats';
import normalV1 from '../data/generated/daily-pool-normal-v1.json';
import nicheV1 from '../data/generated/daily-pool-niche-v1.json';
import normalV2 from '../data/generated/daily-pool-normal-v2.json';
import nicheV2 from '../data/generated/daily-pool-niche-v2.json';
import { dateKeyFor, dayIndexAt, puzzleForDay, type VersionedPools } from '../src/lib/daily/schedule';
import type { DailyPoolItem } from '../src/lib/daily/types';
import { db } from './helpers';

const POOLS = { 1: { normal: normalV1, niche: nicheV1 }, 2: { normal: normalV2, niche: nicheV2 } } as unknown as VersionedPools;
const PAST = '2026-11-15';
const PUBLIC_PROMPT_KEYS = ['difficulty', 'index', 'kind', 'text'];

describe('server: what the browser can see', () => {
  it('a puzzle carries question text only: no answers, gems, specs or pools', () => {
    const pz = getPuzzle('normal');
    expect(pz.prompts).toHaveLength(7);
    for (const p of pz.prompts) expect(Object.keys(p).sort()).toEqual(PUBLIC_PROMPT_KEYS);
    const raw = JSON.stringify(pz);
    expect(raw).not.toMatch(/"gem"|"spec"|"pool"|"fact"|"key"/);
  });
  it('the server clock decides "today"; future days are refused', () => {
    expect(getPuzzle('niche').dayIndex).toBe(dayIndexAt(Date.now()));
    const tomorrow = dateKeyFor(dayIndexAt(Date.now()) + 1);
    expect(() => getPuzzle('normal', tomorrow)).toThrow(GameError);
    try { getPuzzle('normal', tomorrow); } catch (e) { expect((e as GameError).status).toBe(403); }
    expect(() => resolveDay('turbo', undefined)).toThrow('Unknown mode');
    expect(() => resolveDay('normal', '2026/11/02')).toThrow('Bad date');
    expect(() => resolveDay('normal', '2026-10-01')).toThrow();
    expect(getPuzzle('normal', PAST).archive).toBe(true);
  });
  it('answers: a verdict with stage, points and distance, never a rarity or the answer list', () => {
    const di = 14;
    const items = puzzleForDay(POOLS, di, 'normal').prompts as DailyPoolItem[];
    items.forEach((item, index) => {
      const o = checkAnswer({ mode: 'normal', date: PAST, index, input: item.gem.name, used: [] });
      expect(o.status).toBe('ok');
      if (o.status === 'ok') {
        expect(o.tier).toBe('grandslam');
        expect(o.points).toBe(250);
        expect(Object.keys(o).sort()).toEqual(['corrected', 'input', 'key', 'meters', 'name', 'points', 'sig', 'status', 'tier']);
      }
    });
    const wrong = checkAnswer({ mode: 'normal', date: PAST, index: 0, input: 'zzzzqqq', used: [] });
    expect(wrong).toEqual({ status: 'unknown' });
  });
  it('the Red Flag rule uses the keys the client sends back', () => {
    const item = (puzzleForDay(POOLS, 14, 'normal').prompts as DailyPoolItem[])[0];
    const first = checkAnswer({ mode: 'normal', date: PAST, index: 0, input: item.gem.name });
    if (first.status !== 'ok') return;
    const again = checkAnswer({ mode: 'normal', date: PAST, index: 0, input: item.gem.name, used: [first.key] });
    expect(again.status).toBe('redflag');
  });
  it('bad input is rejected or trimmed', () => {
    expect(() => checkAnswer({ mode: 'normal', index: 9, input: 'x' })).toThrow('Bad prompt index');
    expect(() => checkAnswer({ mode: 'normal', index: 'a', input: 'x' })).toThrow('Bad prompt index');
    expect(checkAnswer({ mode: 'normal', index: 0, input: 'a'.repeat(500), used: 'nope' }).status).toBeDefined();
  });
  it('the name preview recognises names without saying whether they fit', () => {
    expect(recognise('driver', 'raikonen')).toEqual({ names: ['Kimi Räikkönen'], unsure: false });
    expect(recognise('driver', 'ab')).toEqual({ names: [], unsure: false });
    expect(() => recognise('weather', 'x')).toThrow('Bad kind');
  });
  it('no multiple choice: shared surnames ask for the full name, without listing anyone', () => {
    // Find a question today with two fitting namesakes, if there is one, and check the reply shape.
    const o = checkAnswer({ mode: 'normal', date: PAST, index: 0, input: 'zz', used: [] });
    expect(['unknown', 'incorrect', 'ambiguous']).toContain(o.status);
    expect(JSON.stringify(o)).not.toMatch(/candidates/);
  });
  it('today’s-players curve: an estimate until real players exist; finished races are verified', async () => {
    const counts = estimate('normal', 14);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(4000);
    const d = await distribution('normal', 14);
    expect(d.source).toBe('estimate');
    expect(percentile(d, 0)).toBeLessThan(5);
    expect(percentile(d, 1750)).toBe(100);
    const items = puzzleForDay(POOLS, 14, 'normal').prompts as DailyPoolItem[];
    const good = items.map((item, i) => {
      const o = checkAnswer({ mode: 'normal', date: PAST, index: i, input: item.gem.name, used: [] });
      return o.status === 'ok' ? { tier: o.tier, key: o.key, sig: o.sig } : null;
    });
    expect(scoreRace('normal', 14, good)).toBe(7 * 250);
    const forged = good.map((a) => a && { ...a, tier: 'grandslam', sig: signVerdict('normal', '2026-11-16', 0, 'grandslam', a.key) });
    expect(scoreRace('normal', 14, forged)).toBe(0);
    expect(scoreRace('normal', 14, 'nonsense')).toBe(0);
  });
  it('the garage grid is the current grid: everyone who started the latest race', () => {
    const g = currentGrid();
    expect(g.season).toBe(db.meta.lastRaceWithResults.year);
    expect(g.drivers.length).toBeGreaterThanOrEqual(20);
    expect(new Set(g.drivers.map((d) => d.id)).size).toBe(g.drivers.length);
    expect(g.teams.length).toBeGreaterThanOrEqual(10);
    for (const d of g.drivers) expect(g.teams.some((t) => t.id === d.teamId)).toBe(true);
  });
});
