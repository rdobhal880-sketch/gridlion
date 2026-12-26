import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLeague, joinLeague, leagueTable, leaveLeague, recordResult, weekOf } from '../src/server/leagues';
import { dayIndexForDate } from '../src/lib/daily/schedule';

const pid = (n: number) => `league-player-${n}-aaaa`;
const day = (d: string) => dayIndexForDate(d);
afterEach(() => { vi.useRealTimers(); });

describe('friends leagues', () => {
  it('weeks run Monday to Sunday', () => {
    expect(weekOf(day('2026-12-21'))).toBe('2026-12-21'); // a Monday
    expect(weekOf(day('2026-12-27'))).toBe('2026-12-21');
    expect(weekOf(day('2026-12-28'))).toBe('2026-12-28');
    expect(weekOf(day('2027-01-01'))).toBe('2026-12-28');
  });

  it('adds up each member’s week, starts again on Monday, and keeps player ids private', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
    // A race from before joining counts too.
    await recordResult('normal', day('2026-12-24'), pid(1), 200);
    const a = await createLeague({ pid: pid(1), name: 'Ram', league: '  The   <Paddock> ' });
    expect(a.table.name).toBe('The Paddock');
    const b = await joinLeague({ code: a.code.toLowerCase(), pid: pid(2), name: 'ram' });
    await recordResult('normal', day('2026-12-26'), pid(2), 150);
    await recordResult('niche', day('2026-12-26'), pid(2), 100);
    await recordResult('niche', day('2026-12-26'), pid(2), 900); // only the first result stands
    const t = await leagueTable({ code: a.code, pid: pid(1), token: a.token });
    expect(t.rows.map((r) => [r.name, r.points, r.races, r.best, r.you])).toEqual([['ram 2', 250, 2, 150, false], ['Ram', 200, 1, 200, true]]);
    expect(JSON.stringify(t)).not.toContain('league-player');

    vi.setSystemTime(new Date('2026-12-28T00:00:01Z'));
    const next = await leagueTable({ code: a.code, pid: pid(2), token: b.token });
    expect(next.rows.every((r) => r.points === 0)).toBe(true);
    expect(next.last).toEqual([{ name: 'ram 2', points: 250 }, { name: 'Ram', points: 200 }]);
  });

  it('only members see it, only the owner removes people, and it closes when empty', async () => {
    const a = await createLeague({ pid: pid(3), name: 'A', league: 'L' });
    const b = await joinLeague({ code: a.code, pid: pid(4), name: 'B' });
    await expect(leagueTable({ code: a.code, pid: pid(5), token: a.token })).rejects.toThrow(/not in this league/);
    const aId = b.table.rows.find((r) => r.name === 'A')!.id, bId = b.table.rows.find((r) => r.name === 'B')!.id;
    await expect(leaveLeague({ code: a.code, pid: pid(4), token: b.token, target: aId })).rejects.toThrow(/Only/);
    await leaveLeague({ code: a.code, pid: pid(3), token: a.token, target: bId });
    await expect(leagueTable({ code: a.code, pid: pid(4), token: b.token })).rejects.toThrow(/no longer/);
    await leaveLeague({ code: a.code, pid: pid(3), token: a.token });
    await expect(joinLeague({ code: a.code, pid: pid(4), name: 'B' })).rejects.toThrow(/No league/);
  });
});
