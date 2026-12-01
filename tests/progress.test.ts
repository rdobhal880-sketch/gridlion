import { describe, expect, it } from 'vitest';
import { computeStats, loadProgress, loadResult } from '../src/lib/client/progress';
import { writeJSON } from '../src/lib/client/storage';
import { dayIndexForDate } from '../src/lib/daily/schedule';

const answer = (tier: string, points: number, meters: number) => ({ text: 'Q', input: 'x', status: 'ok', name: 'X', tier, points, meters });

describe('saved progress', () => {
  it('seven answers means finished, even if the results were never opened', () => {
    const date = '2026-12-01';
    writeJSON(`gridlion:v3:daily-normal:${date}`, {
      v: 3, mode: 'normal', date, gp: 31, archive: false, finished: false, points: 0, meters: 0, shownAt: {}, pausedMs: {},
      answers: Array.from({ length: 7 }, () => answer('q3', 50, 800)),
    });
    const p = loadProgress('normal', date, 31, false);
    expect(p.finished).toBe(true);
    expect(p.points).toBe(350);
    expect(p.meters).toBe(5600);
    expect(loadResult('normal', date, false)?.finished).toBe(true);
    expect(computeStats(dayIndexForDate(date), 'normal').played).toBeGreaterThanOrEqual(1);
  });
  it('extra answers from the old bug are dropped', () => {
    const date = '2026-11-30';
    writeJSON(`gridlion:v3:daily-niche:${date}`, {
      v: 3, mode: 'niche', date, gp: 30, archive: false, finished: false, points: 0, meters: 0, shownAt: {}, pausedMs: {},
      answers: Array.from({ length: 8 }, () => answer('q2', 25, 400)),
    });
    const p = loadProgress('niche', date, 30, false);
    expect(p.answers).toHaveLength(7);
    expect(p.finished).toBe(true);
  });
  it('a race in progress stays in progress', () => {
    const date = '2026-12-02';
    writeJSON(`gridlion:v3:daily-normal:${date}`, { v: 3, mode: 'normal', date, gp: 32, archive: false, finished: false, points: 0, meters: 0, shownAt: { 0: 1 }, pausedMs: {}, answers: [answer('q2', 25, 400)] });
    expect(loadProgress('normal', date, 32, false).finished).toBe(false);
  });
});
