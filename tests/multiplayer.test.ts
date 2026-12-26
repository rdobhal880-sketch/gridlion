/**
 * Unlimited (endless questions behind a pass) and head-to-head rooms, run against the in-memory store.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogueContext, catalogueSize, gem, roomQuestions, streamIndex } from '../src/server/catalogue';
import { redeem, verifyPass } from '../src/server/pass';
import { answerUnlimited, nextQuestion, revealUnlimited } from '../src/server/unlimited';
import { answerRoom, AUTO_START_MS, createRoom, joinRoom, leaveRoom, openRooms, phaseAt, publicId, quickRace, raceAgain, REVEAL_MS, roomState, setSettings, startRace, timeline, LIGHTS_MS, UNIQUE_BONUS } from '../src/server/rooms';
import { currentGrid } from '../src/server/game';

const pid = (n: number) => `test-player-${n}-aaaaaaaa`;
beforeAll(() => { process.env.GRIDLION_EXTRA_CODES = 'TEST-CODE-1'; });
afterEach(() => { vi.useRealTimers(); });

/** A correct answer for a question (the most common one, so it scores but isn't the gem). */
function answerFor(mode: 'normal' | 'niche', i: number, skip = 0): string {
  const ctx = catalogueContext(mode, i);
  const id = ctx.score.order.filter((x) => x !== ctx.gemId)[skip];
  return ctx.db.get(ctx.prompt.kind, id)!.name;
}

describe('unlimited: endless questions', () => {
  it('has thousands of questions and never repeats one until the whole catalogue is used', () => {
    expect(catalogueSize('normal')).toBeGreaterThan(800);
    expect(catalogueSize('niche')).toBeGreaterThan(5000);
    const size = catalogueSize('normal');
    const seen = new Set<number>();
    for (let n = 0; n < size; n++) seen.add(streamIndex('normal', 'seed1', n));
    expect(seen.size).toBe(size);
    // …and it keeps going after that, with a fresh order.
    expect(Number.isInteger(streamIndex('normal', 'seed1', size * 3 + 5))).toBe(true);
    const first = (seed: string) => Array.from({ length: 10 }, (_, n) => streamIndex('normal', seed, n)).join();
    expect(first('seed1')).not.toBe(first('seed2'));
  });

  it('needs a pass, and an access code gives one for a week (not extended by using it again)', async () => {
    expect(() => nextQuestion({ mode: 'normal', pid: pid(1), pass: 'nope', n: 0 })).toThrow(/pass/);
    await expect(redeem('WRONG-CODE', pid(1))).rejects.toThrow(/doesn't work/);
    const pass = await redeem(' test code 1 ', pid(1));
    expect(pass.expires - Date.now()).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
    expect(verifyPass(pass.token, pid(1))).toBe(pass.expires);
    expect(verifyPass(pass.token, pid(2))).toBeNull();
    expect(verifyPass(pass.token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')), pid(1))).toBeNull();
    const again = await redeem('TEST-CODE-1', pid(1));
    expect(again.expires).toBe(pass.expires);
  });

  it('serves Normal and Niche questions without answers, and checks answers on the server', async () => {
    const { token } = await redeem('TEST-CODE-1', pid(3));
    for (const mode of ['normal', 'niche'] as const) {
      const q = nextQuestion({ mode, pid: pid(3), pass: token, seed: 'abcd', n: 0 });
      expect(Object.keys(q).sort()).toEqual(['difficulty', 'kind', 'n', 'qid', 'size', 'text']);
      const i = Number(q.qid.split('.')[1]);
      const o = answerUnlimited({ qid: q.qid, pid: pid(3), pass: token, input: answerFor(mode, i) });
      expect(o.status).toBe('ok');
      expect('gem' in o && o.gem?.name).toBe(gem(mode, i).name);
      expect(revealUnlimited({ qid: q.qid, pid: pid(3), pass: token }).gem.name).toBe(gem(mode, i).name);
      // A question id is tied to the player.
      expect(() => answerUnlimited({ qid: q.qid, pid: pid(1), pass: token, input: 'x' })).toThrow();
    }
  });
});

describe('rooms: timeline', () => {
  it('runs lights → question → reveal → … → finished, and ends a question early once everyone is in', () => {
    const t0 = 1_000_000;
    const { slots, finishAt } = timeline(t0, 3, 20, { 1: t0 + 20_000 + REVEAL_MS + 4000 });
    expect(slots[0]).toMatchObject({ start: t0, end: t0 + 20_000 });
    expect(slots[1].end).toBe(slots[1].start + 4000 + 700);
    expect(finishAt).toBe(slots[2].revealEnd);
    expect(phaseAt(t0 - 1, t0, slots, finishAt).kind).toBe('lights');
    expect(phaseAt(t0 + 5, t0, slots, finishAt)).toMatchObject({ kind: 'question', index: 0 });
    expect(phaseAt(t0 + 20_001, t0, slots, finishAt)).toMatchObject({ kind: 'reveal', index: 0 });
    expect(phaseAt(finishAt, t0, slots, finishAt).kind).toBe('finished');
  });

  it('picks different questions in an easy → hard order', () => {
    const qs = roomQuestions('normal', 'x', 15);
    expect(new Set(qs).size).toBe(15);
  });
});

describe('rooms: a race between friends', () => {
  it('host sets up, friends join, everyone answers, the timing screen ranks them', async () => {
    const grid = currentGrid();
    const host = await createRoom({ pid: pid(10), name: 'Ram', driverId: grid.drivers[0].id, teamId: grid.teams[0].id, settings: { seconds: 15, count: 3, mode: 'normal' } });
    expect(host.code).toMatch(/^[A-Z2-9]{5}$/);
    expect(host.state.settings).toMatchObject({ seconds: 15, count: 3, mode: 'normal', visibility: 'private' });
    const base = { code: host.code };

    // Others in the room see a room-only id, never the player id behind it.
    const seen = (n: number) => publicId(host.code, pid(n));
    expect(host.state.you).toBe(seen(10));
    expect(JSON.stringify(host.state)).not.toContain(pid(10));

    // Only the host changes settings.
    const b = await joinRoom({ ...base, pid: pid(11), name: 'Ram', driverId: grid.drivers[3].id });
    expect(b.state.players.map((p) => p.name)).toEqual(['Ram', 'Ram 2']);
    await expect(setSettings({ ...base, pid: pid(11), token: b.token, settings: { seconds: 60 } })).rejects.toThrow(/host/);
    await expect(startRace({ ...base, pid: pid(11), token: b.token })).rejects.toThrow(/host/);
    // The driver wears their own team's kit, whatever car they picked.
    expect(b.state.players[1].driver.kit).toBe(grid.drivers[3].teamId);

    // Max 8 drivers.
    for (let k = 12; k < 18; k++) await joinRoom({ ...base, pid: pid(k), name: `P${k}` });
    await expect(joinRoom({ ...base, pid: pid(18), name: 'late' })).rejects.toThrow(/full/);
    for (let k = 12; k < 18; k++) { const t = await joinRoom({ ...base, pid: pid(k) }); await leaveRoom({ ...base, pid: pid(k), token: t.token }); }

    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    let s = await startRace({ ...base, pid: pid(10), token: host.token });
    expect(s.phase.kind).toBe('lights');
    expect(s.question).toBeNull();
    await expect(joinRoom({ ...base, pid: pid(19), name: 'late' })).rejects.toThrow(/started/);

    vi.setSystemTime(t0 + LIGHTS_MS + 100);
    s = await roomState({ ...base, pid: pid(10), token: host.token });
    expect(s.phase).toMatchObject({ kind: 'question', index: 0 });
    expect(s.question!.text.length).toBeGreaterThan(10);
    expect(JSON.stringify(s)).not.toMatch(/"gem"|"pool"/);

    // Both answer question 1 with the same (common) driver; a wrong guess counts as a miss.
    const room = s;
    const ctxText = room.question!.text;
    const findI = () => { for (let i = 0; i < catalogueSize('normal'); i++) { const c = catalogueContext('normal', i); if (c.prompt.text === ctxText) return i; } return -1; };
    const qi = findI();
    expect(qi).toBeGreaterThanOrEqual(0);
    const wrong = await answerRoom({ ...base, pid: pid(11), token: b.token, index: 0, input: 'Not A Real Driver Name' });
    expect(['incorrect', 'unknown']).toContain(wrong.status);
    const a1 = await answerRoom({ ...base, pid: pid(10), token: host.token, index: 0, input: answerFor('normal', qi, 0) });
    expect(a1.status).toBe('ok');
    s = await roomState({ ...base, pid: pid(11), token: b.token });
    expect(s.locked).toEqual([seen(10)]);
    expect(s.misses[seen(11)]).toBe(1);
    // Nobody sees another player's answer before the reveal.
    expect(JSON.stringify(s)).not.toContain(answerFor('normal', qi, 0));
    expect((await answerRoom({ ...base, pid: pid(10), token: host.token, index: 0, input: answerFor('normal', qi, 1) })).status).toBe('locked');
    const a2 = await answerRoom({ ...base, pid: pid(11), token: b.token, index: 0, input: answerFor('normal', qi, 1) });
    expect(a2.status).toBe('ok');

    // Everyone's in: the question ends early and the reveal shows both answers.
    vi.setSystemTime(Date.now() + 800);
    s = await roomState({ ...base, pid: pid(10), token: host.token });
    expect(s.phase).toMatchObject({ kind: 'reveal', index: 0 });
    expect(s.results).toHaveLength(1);
    const r = s.results[0];
    expect(r.gem.name.length).toBeGreaterThan(2);
    expect(r.answers[seen(10)]!.unique).toBe(true);
    expect(r.answers[seen(10)]!.bonus).toBe(UNIQUE_BONUS);
    expect(s.standings).toHaveLength(2);
    expect(s.standings[0].points).toBeGreaterThanOrEqual(s.standings[1].points);

    // Too late for question 1 now.
    expect((await answerRoom({ ...base, pid: pid(10), token: host.token, index: 0, input: 'x' })).status).toBe('locked');

    // Skip to the end: nobody answers the rest.
    vi.setSystemTime(Date.now() + 3 * (15_000 + REVEAL_MS));
    s = await roomState({ ...base, pid: pid(11), token: b.token });
    expect(s.phase.kind).toBe('finished');
    expect(s.results).toHaveLength(3);
    expect(s.results[2].answers[seen(10)]).toBeNull();

    // Race again: back to the lobby, scores cleared.
    s = await raceAgain({ ...base, pid: pid(10), token: host.token });
    expect(s.phase.kind).toBe('lobby');
    expect(s.round).toBe(2);
    expect(s.standings.every((x) => x.points === 0)).toBe(true);

    // The host leaving hands the room over.
    await leaveRoom({ ...base, pid: pid(10), token: host.token });
    s = await roomState({ ...base, pid: pid(11), token: b.token });
    expect(s.host).toBe(seen(11));
    await expect(roomState({ ...base, pid: pid(10), token: host.token })).rejects.toThrow(/no longer/);
  });

  it('rejects a forged player token and unknown rooms', async () => {
    const h = await createRoom({ pid: pid(30), name: 'A' });
    await expect(roomState({ code: h.code, pid: pid(30), token: 'x'.repeat(22) })).rejects.toThrow(/Not in this room/);
    await expect(joinRoom({ code: 'ZZZZZ', pid: pid(31) })).rejects.toThrow(/No room/);
  });
});

describe('rooms: public', () => {
  it('lists open rooms, hides typed names, and starts by itself without the drivers who left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    const grid = currentGrid();
    const priv = await createRoom({ pid: pid(40), name: 'Hidden' });
    const a = await quickRace({ pid: pid(41), name: 'rude words', driverId: grid.drivers[0].id });
    expect(a.state.settings.visibility).toBe('public');
    expect(a.state.players[0].name).toBe(grid.drivers[0].last);
    expect(a.state.autoAt).toBeNull();
    const list = (await openRooms()).rooms;
    expect(list.map((r) => r.code)).toContain(a.code);
    expect(list.map((r) => r.code)).not.toContain(priv.code);

    // Quick race fills the open room rather than making another; Niche players don't land in it.
    const b = await quickRace({ pid: pid(42), driverId: grid.drivers[1].id });
    expect(b.code).toBe(a.code);
    expect(b.state.autoAt).toBe(t0 + AUTO_START_MS);
    expect((await quickRace({ pid: pid(43), mode: 'niche' })).code).not.toBe(a.code);
    const c = await joinRoom({ code: a.code, pid: pid(44), driverId: grid.drivers[2].id });

    // Two phones keep asking for the room; the third has gone quiet.
    const poll = (n: number, token: string) => roomState({ code: a.code, pid: pid(n), token });
    for (let t = 6000; t < AUTO_START_MS; t += 6000) { vi.setSystemTime(t0 + t); await poll(41, a.token); await poll(42, b.token); }
    vi.setSystemTime(t0 + AUTO_START_MS + 10);
    const s = await poll(41, a.token);
    expect(s.phase.kind).toBe('lights');
    expect(s.players).toHaveLength(2);
    await expect(poll(44, c.token)).rejects.toThrow(/no longer/);
    expect((await openRooms()).rooms.map((r) => r.code)).not.toContain(a.code);
  });

  it('takes an abandoned room off the list, and drops the countdown when only one driver is left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now() + 3600_000;
    vi.setSystemTime(t0);
    const a = await createRoom({ pid: pid(50), settings: { visibility: 'public' } });
    const b = await joinRoom({ code: a.code, pid: pid(51) });
    expect(b.state.autoAt).not.toBeNull();
    await leaveRoom({ code: a.code, pid: pid(51), token: b.token });
    expect((await roomState({ code: a.code, pid: pid(50), token: a.token })).autoAt).toBeNull();
    expect((await openRooms()).rooms).toHaveLength(1);
    vi.setSystemTime(t0 + 40_000);
    expect((await openRooms()).rooms).toHaveLength(0);
  });

  it('renames everyone when a private room goes public', async () => {
    const a = await createRoom({ pid: pid(60), name: 'Typed Name' });
    const s = await setSettings({ code: a.code, pid: pid(60), token: a.token, settings: { visibility: 'public' } });
    expect(s.players[0].name).toBe(s.players[0].driver.last);
    expect((await setSettings({ code: a.code, pid: pid(60), token: a.token, settings: { visibility: 'private' } })).settings.visibility).toBe('private');
    expect((await openRooms()).rooms.map((r) => r.code)).not.toContain(a.code);
  });
});
