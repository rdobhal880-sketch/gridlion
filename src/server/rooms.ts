/**
 * HEAD-TO-HEAD QUALIFYING ROOMS: up to 8 players answer the same questions at the same time.
 * The host picks the time per question, how many questions and Normal or Niche. Private rooms are
 * joined with the code. Public rooms are also listed for anyone to join: strangers meet there, so
 * everyone is shown under their driver's name (no typed names), a race starts by itself once two
 * drivers are in, and drivers whose phone has gone quiet are left out of it.
 *
 * Timeline (all from the server clock, so every phone stays in step):
 *   startAt − LIGHTS … startAt   start lights
 *   question i                   until its time runs out, or shortly after everyone has locked in
 *   reveal i                     everyone's answers, stages and the timing screen
 *   … then the final grid.
 * Each player's first correct answer to a question is locked in; wrong guesses just count as misses.
 */
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Mode } from '@/lib/daily/types';
import { MODES } from '@/lib/daily/types';
import type { EntityKind } from '@/lib/data/types';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { evaluateTyped } from '@/lib/game/evaluate';
import { stageOf, type TierId } from '@/lib/game/tiers.config';
import { currentGrid, GameError, isPlayerId, passSecret, toPublicOutcome, type PublicOutcome } from './game';
import { catalogueContext, gem, question, roomQuestions } from './catalogue';
import { store, storeReady } from './store';
import { isSkin, skinFor } from '@/lib/skin';

export const MAX_PLAYERS = 8;
export const SECONDS_OPTIONS = [10, 15, 20, 30, 45, 60] as const;
export const COUNT_OPTIONS = [3, 5, 7, 10, 15, 20] as const;
export const LIGHTS_MS = 4500;
export const REVEAL_MS = 9000;
const GRACE_MS = 1500;
const EARLY_PAD_MS = 700;
const TTL = 6 * 3600;
/** Points for an answer nobody else in the room gave. */
export const UNIQUE_BONUS = 10;

export interface RoomSettings { seconds: number; count: number; mode: Mode; visibility: 'private' | 'public' }
export interface RoomDriver { id: string; last: string; number: number | null; code: string | null; nat: string; kit: string; car: string; skin: number }
export interface RoomPlayer { pid: string; name: string; driver: RoomDriver; joinedAt: number }
interface Room {
  code: string; created: number; host: string; status: 'lobby' | 'racing'; round: number;
  settings: RoomSettings; players: RoomPlayer[];
  /** Set when a race starts. */
  startAt?: number;
  /** Public rooms: when the race starts by itself (set once two drivers are in). */
  autoAt?: number;
  qs?: number[]; mode?: Mode; seconds?: number;
}
interface Locked { e: string; key: string; tier: TierId; points: number; meters: number; ms: number }

const DEFAULTS: RoomSettings = { seconds: 20, count: 7, mode: 'normal', visibility: 'private' };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomKey = (code: string) => `gl:room:${code}`;
const ansKey = (code: string) => `gl:room:${code}:a`;
/** Public rooms: when each driver's phone last asked for the room. */
const seenKey = (code: string) => `gl:room:${code}:seen`;
/** Public rooms with somebody in the lobby: code → last seen. */
const PUBLIC_KEY = 'gl:public';
export const AUTO_START_MS = 30_000;
const SEEN_EVERY_MS = 5000;
const GONE_MS = 20_000;
/**
 * How a driver is known to the others in the room. Player ids stay between each phone and the
 * server: with one, somebody else could take over that player's place.
 */
export const publicId = (code: string, pid: string) => createHmac('sha256', passSecret()).update(`driver|${code}|${pid}`).digest('base64url').slice(0, 12);
const tokenFor = (code: string, pid: string) => createHmac('sha256', passSecret()).update(`room|${code}|${pid}`).digest('base64url').slice(0, 22);

function ready() {
  if (!storeReady()) throw new GameError('Head-to-head needs the game database, which isn’t connected yet.', 503);
}
function normCode(c: unknown): string {
  const code = typeof c === 'string' ? c.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (code.length !== 5) throw new GameError('Room codes have 5 letters and numbers.');
  return code;
}
function checkToken(code: string, pid: unknown, token: unknown): string {
  if (!isPlayerId(pid) || typeof token !== 'string') throw new GameError('Not in this room', 403);
  const want = Buffer.from(tokenFor(code, pid)), got = Buffer.from(token);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new GameError('Not in this room', 403);
  return pid;
}

export function cleanName(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) : '';
  return s || fallback;
}

function driverFor(driverId: unknown, carTeam: unknown, skin?: unknown): RoomDriver {
  const grid = currentGrid();
  const d = grid.drivers.find((x) => x.id === driverId) ?? grid.drivers[0];
  const car = typeof carTeam === 'string' && grid.teams.some((t) => t.id === carTeam) ? carTeam : d.teamId;
  return { id: d.id, last: d.last, number: d.number, code: d.code, nat: d.nat, kit: d.teamId, car, skin: skinFor(d.id, isSkin(skin) ? skin : null) };
}

function cleanSettings(s: unknown, prev: RoomSettings): RoomSettings {
  const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
  const seconds = SECONDS_OPTIONS.includes(Number(o.seconds) as never) ? Number(o.seconds) : prev.seconds;
  const count = COUNT_OPTIONS.includes(Number(o.count) as never) ? Number(o.count) : prev.count;
  const mode = typeof o.mode === 'string' && MODES.includes(o.mode as Mode) ? (o.mode as Mode) : prev.mode;
  const visibility = o.visibility === 'public' || o.visibility === 'private' ? o.visibility : prev.visibility;
  return { seconds, count, mode, visibility };
}

async function load(code: string): Promise<[Room, string]> {
  const raw = await store.get(roomKey(code));
  if (!raw) throw new GameError('No room with that code. Check it, or ask the host for a new one.', 404);
  return [JSON.parse(raw) as Room, raw];
}

/** Read-modify-write with compare-and-set, retried if someone else changed the room meanwhile. */
async function update(code: string, fn: (r: Room) => Room | null): Promise<Room | null> {
  for (let tries = 0; tries < 8; tries++) {
    const [room, raw] = await load(code);
    const next = fn(structuredClone(room));
    if (next === null) { await store.del(roomKey(code), ansKey(code)); return null; }
    if (await store.cas(roomKey(code), raw, JSON.stringify(next), TTL)) return next;
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
  }
  throw new GameError('The room is busy. Try again.', 409);
}

// ------------------------------------------------------------------ timeline
export interface Slot { index: number; start: number; end: number; revealEnd: number }
export function timeline(startAt: number, count: number, seconds: number, ends: Record<number, number>): { slots: Slot[]; finishAt: number } {
  const slots: Slot[] = [];
  let t = startAt;
  for (let i = 0; i < count; i++) {
    const start = t;
    const full = start + seconds * 1000;
    const early = ends[i] !== undefined ? Math.max(start, ends[i] + EARLY_PAD_MS) : Infinity;
    const end = Math.min(full, early);
    slots.push({ index: i, start, end, revealEnd: end + REVEAL_MS });
    t = end + REVEAL_MS;
  }
  return { slots, finishAt: t };
}

export type Phase =
  | { kind: 'lobby' }
  | { kind: 'lights'; startAt: number }
  | { kind: 'question'; index: number; start: number; end: number }
  | { kind: 'reveal'; index: number; end: number; revealEnd: number }
  | { kind: 'finished'; finishAt: number };

export function phaseAt(now: number, startAt: number, slots: Slot[], finishAt: number): Phase {
  if (now < startAt) return { kind: 'lights', startAt };
  for (const s of slots) {
    if (now < s.end) return { kind: 'question', index: s.index, start: s.start, end: s.end };
    if (now < s.revealEnd) return { kind: 'reveal', index: s.index, end: s.end, revealEnd: s.revealEnd };
  }
  return { kind: 'finished', finishAt };
}

// ------------------------------------------------------------------ public state
export interface PublicRoom {
  now: number; code: string; you: string; host: string; round: number;
  settings: RoomSettings;
  /** Public rooms: the server time the race starts by itself, once two drivers are in. */
  autoAt: number | null;
  players: (Omit<RoomPlayer, 'joinedAt'> & { host: boolean })[];
  phase: Phase;
  /** The live question (sent a moment before it starts, so every phone shows it on time). */
  question: { index: number; text: string; kind: EntityKind; difficulty: string; start: number; end: number } | null;
  total: number;
  /** Who has locked in on the live question, and wrong guesses so far. */
  locked: string[]; misses: Record<string, number>;
  /** Your locked-in answer on the live question. */
  mine: (Locked & { name: string }) | null;
  results: { index: number; text: string; gem: { name: string; fact: string }; answers: Record<string, (Locked & { unique: boolean; bonus: number }) | null> }[];
  standings: { pid: string; points: number; meters: number; ms: number; slams: number; answered: number }[];
}

function toPublic(room: Room, hash: Record<string, string>, pid: string, now: number): PublicRoom {
  const s = buildState(room, hash, pid, now);
  const id = (p: string) => publicId(room.code, p);
  const keys = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [id(k), v]));
  return {
    ...s, you: id(s.you), host: id(s.host),
    players: s.players.map((p) => ({ ...p, pid: id(p.pid) })),
    locked: s.locked.map(id), misses: keys(s.misses),
    results: s.results.map((x) => ({ ...x, answers: keys(x.answers) })),
    standings: s.standings.map((x) => ({ ...x, pid: id(x.pid) })),
  };
}

function buildState(room: Room, hash: Record<string, string>, pid: string, now: number): PublicRoom {
  const base = {
    now, code: room.code, you: pid, host: room.host, round: room.round, settings: room.settings, autoAt: room.status === 'lobby' ? room.autoAt ?? null : null,
    players: room.players.map(({ joinedAt: _j, ...p }) => ({ ...p, host: p.pid === room.host })),
  };
  const empty = { question: null, total: room.settings.count, locked: [], misses: {}, mine: null, results: [], standings: room.players.map((p) => ({ pid: p.pid, points: 0, meters: 0, ms: 0, slams: 0, answered: 0 })) };
  if (room.status !== 'racing' || !room.startAt || !room.qs || !room.mode || !room.seconds) return { ...base, ...empty, phase: { kind: 'lobby' } };

  const ends: Record<number, number> = {};
  for (const [k, v] of Object.entries(hash)) if (k.startsWith('end:')) ends[Number(k.slice(4))] = Number(v);
  const { slots, finishAt } = timeline(room.startAt, room.qs.length, room.seconds, ends);
  const phase = phaseAt(now, room.startAt, slots, finishAt);
  const mode = room.mode;
  const live = phase.kind === 'question' ? phase.index : -1;
  // Next question goes out 1.5 s early so it appears on time on every phone.
  const upcoming = phase.kind === 'lights' ? slots[0] : phase.kind === 'reveal' ? slots[phase.index + 1] : undefined;
  const qSlot = live >= 0 ? slots[live] : upcoming && upcoming.start - now <= 1500 ? upcoming : undefined;
  const question = qSlot ? { index: qSlot.index, ...questionText(mode, room.qs[qSlot.index]), start: qSlot.start, end: qSlot.end } : null;

  const lockedOf = (i: number, p: string): Locked | null => { const v = hash[`a:${i}:${p}`]; return v ? (JSON.parse(v) as Locked) : null; };
  const locked = live >= 0 ? room.players.filter((p) => hash[`a:${live}:${p.pid}`]).map((p) => p.pid) : [];
  const misses: Record<string, number> = {};
  if (live >= 0) for (const p of room.players) { const m = Number(hash[`m:${live}:${p.pid}`] ?? 0); if (m) misses[p.pid] = m; }
  const mineL = live >= 0 ? lockedOf(live, pid) : null;

  // Results for every question whose reveal has begun.
  const doneCount = phase.kind === 'finished' ? slots.length : phase.kind === 'reveal' ? phase.index + 1 : Math.max(0, live);
  const results: PublicRoom['results'] = [];
  const totals = new Map(room.players.map((p) => [p.pid, { pid: p.pid, points: 0, meters: 0, ms: 0, slams: 0, answered: 0 }]));
  for (let i = 0; i < doneCount; i++) {
    const answers: PublicRoom['results'][number]['answers'] = {};
    const keys = new Map<string, number>();
    for (const p of room.players) { const l = lockedOf(i, p.pid); if (l) keys.set(l.key, (keys.get(l.key) ?? 0) + 1); }
    for (const p of room.players) {
      const l = lockedOf(i, p.pid);
      const t = totals.get(p.pid)!;
      if (!l) { answers[p.pid] = null; t.ms += room.seconds * 1000; continue; }
      const unique = room.players.length > 1 && keys.get(l.key) === 1;
      const bonus = unique ? UNIQUE_BONUS : 0;
      answers[p.pid] = { ...l, unique, bonus };
      t.points += l.points + bonus; t.meters += l.meters; t.ms += l.ms; t.answered++;
      if (l.tier === 'grandslam') t.slams++;
    }
    results.push({ index: i, text: questionText(mode, room.qs[i]).text, gem: gem(mode, room.qs[i]), answers });
  }
  const standings = [...totals.values()].sort((a, b) => b.points - a.points || b.meters - a.meters || a.ms - b.ms);
  return {
    ...base, phase, question, total: room.qs.length, locked, misses, results, standings,
    mine: mineL ? { ...mineL, name: mineL.e } : null,
  };
}

const textCache = new Map<string, { text: string; kind: EntityKind; difficulty: string }>();
function questionText(mode: Mode, i: number) {
  const k = `${mode}:${i}`;
  let q = textCache.get(k);
  if (!q) { q = question(mode, i); textCache.set(k, q); if (textCache.size > 500) textCache.delete(textCache.keys().next().value!); }
  return q;
}

// ------------------------------------------------------------------ actions
interface Identity { pid?: unknown; name?: unknown; driverId?: unknown; teamId?: unknown; skin?: unknown }

/** Public rooms show everyone under their driver's name, so strangers never see typed text. */
const nameFor = (r: Room, typed: unknown, driver: RoomDriver, pid: string) =>
  uniqueName(r, r.settings.visibility === 'public' ? driver.last : cleanName(typed, driver.last), pid);

/** Starts, keeps or clears a public room's countdown after its drivers changed. */
function setCountdown(r: Room, now = Date.now()): Room {
  if (r.settings.visibility === 'public' && r.status === 'lobby' && r.players.length > 1) r.autoAt ??= now + AUTO_START_MS;
  else delete r.autoAt;
  return r;
}

function begin(r: Room): Room {
  const seed = `${r.code}:${r.round}:${Date.now()}`;
  r.status = 'racing';
  r.mode = r.settings.mode;
  r.seconds = r.settings.seconds;
  r.qs = roomQuestions(r.settings.mode, seed, r.settings.count);
  r.startAt = Date.now() + LIGHTS_MS;
  delete r.autoAt;
  return r;
}

const seenAt = new Map<string, number>();
/** Notes that this driver is here (at most every few seconds), and keeps the room on the public list. */
async function touch(room: Room, pid: string, now: number, force = false): Promise<void> {
  if (room.settings.visibility !== 'public') return;
  const k = `${room.code}:${pid}`;
  if (!force && now - (seenAt.get(k) ?? 0) < SEEN_EVERY_MS) return;
  seenAt.set(k, now);
  if (seenAt.size > 5000) for (const [x, t] of seenAt) if (now - t > 60_000) seenAt.delete(x);
  await store.hset(seenKey(room.code), pid, String(now), TTL);
  if (room.status === 'lobby') await store.hset(PUBLIC_KEY, room.code, String(now), TTL);
}

/** The countdown is over: race with everyone still here, or keep waiting if only one is left. */
async function autoStart(code: string, now: number): Promise<Room> {
  const [, [seen]] = await store.getMany([], [seenKey(code)]);
  return (await update(code, (r) => {
    if (r.status !== 'lobby' || !r.autoAt || now < r.autoAt) return r;
    const here = r.players.filter((p) => now - Math.max(Number(seen[p.pid] ?? 0), p.joinedAt) < GONE_MS);
    if (here.length) r.players = here;
    if (!r.players.some((p) => p.pid === r.host)) r.host = r.players[0].pid;
    if (r.players.length < 2) { delete r.autoAt; return r; }
    return begin(r);
  }))!;
}

export interface OpenRoom { code: string; host: string; players: number; max: number; settings: RoomSettings; startsIn: number | null }

/** Public rooms you can join right now, fullest first. */
export async function openRooms(): Promise<{ rooms: OpenRoom[] }> {
  ready();
  const now = Date.now();
  const [, [index]] = await store.getMany([], [PUBLIC_KEY]);
  const live = Object.entries(index).filter(([, t]) => now - Number(t) < GONE_MS).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 40).map(([c]) => c);
  await store.hdel(PUBLIC_KEY, ...Object.entries(index).filter(([, t]) => now - Number(t) > 60_000).map(([c]) => c));
  const [raws] = await store.getMany(live.map(roomKey));
  const rooms = raws.filter((x): x is string => !!x).map((x) => JSON.parse(x) as Room)
    .filter((r) => r.status === 'lobby' && r.settings.visibility === 'public' && r.players.length < MAX_PLAYERS)
    .sort((a, b) => b.players.length - a.players.length)
    .slice(0, 20)
    .map((r) => ({
      code: r.code, host: r.players.find((p) => p.pid === r.host)?.name ?? '', players: r.players.length, max: MAX_PLAYERS,
      settings: r.settings, startsIn: r.autoAt ? Math.max(0, r.autoAt - now) : null,
    }));
  return { rooms };
}

/** Straight into a public race: the fullest open room for this mode, or a new one. */
export async function quickRace(body: Identity & { mode?: unknown }): Promise<{ code: string; token: string; state: PublicRoom }> {
  const mode: Mode = body.mode === 'niche' ? 'niche' : 'normal';
  for (const r of (await openRooms()).rooms.filter((x) => x.settings.mode === mode)) {
    try { return await joinRoom({ ...body, code: r.code }); } catch (e) { if (!(e instanceof GameError)) throw e; /* it filled up or started: try the next */ }
  }
  return createRoom({ ...body, settings: { mode, visibility: 'public' } });
}

export async function createRoom(body: Identity & { settings?: unknown }): Promise<{ code: string; token: string; state: PublicRoom }> {
  ready();
  if (!isPlayerId(body.pid)) throw new GameError('Bad player id');
  const pid = body.pid;
  const driver = driverFor(body.driverId, body.teamId, body.skin);
  const now = Date.now();
  const settings = cleanSettings(body.settings, DEFAULTS);
  for (let tries = 0; tries < 10; tries++) {
    const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    const room: Room = { code, created: now, host: pid, status: 'lobby', round: 1, settings, players: [] };
    room.players.push({ pid, name: nameFor(room, body.name, driver, pid), driver, joinedAt: now });
    if (await store.setNx(roomKey(code), JSON.stringify(room), TTL)) {
      await touch(room, pid, now, true);
      return { code, token: tokenFor(code, pid), state: toPublic(room, {}, pid, now) };
    }
  }
  throw new GameError('Couldn’t make a room. Try again.', 503);
}

export async function joinRoom(body: Identity & { code?: unknown }): Promise<{ code: string; token: string; state: PublicRoom }> {
  ready();
  const code = normCode(body.code);
  if (!isPlayerId(body.pid)) throw new GameError('Bad player id');
  const pid = body.pid;
  const driver = driverFor(body.driverId, body.teamId, body.skin);
  const room = (await update(code, (r) => {
    const me = r.players.find((p) => p.pid === pid);
    if (me) { me.driver = driver; me.name = nameFor(r, body.name, driver, pid); return r; }
    if (r.status === 'racing') throw new GameError('This race has already started. Ask the host to start a new one, then join.', 409);
    if (r.players.length >= MAX_PLAYERS) throw new GameError(`This room is full (${MAX_PLAYERS} drivers).`, 409);
    r.players.push({ pid, name: nameFor(r, body.name, driver, pid), driver, joinedAt: Date.now() });
    return setCountdown(r);
  }))!;
  await touch(room, pid, Date.now(), true);
  return { code, token: tokenFor(code, pid), state: await stateFor(room, pid) };
}

function uniqueName(r: Room, name: string, pid: string): string {
  const taken = new Set(r.players.filter((p) => p.pid !== pid).map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; n < 20; n++) { const c = `${name.slice(0, 13)} ${n}`; if (!taken.has(c.toLowerCase())) return c; }
  return name;
}

async function stateFor(room: Room, pid: string): Promise<PublicRoom> {
  const [, hash] = await store.getWithHash(roomKey(room.code), ansKey(room.code));
  return toPublic(room, hash, pid, Date.now());
}

export async function roomState(q: { code?: unknown; pid?: unknown; token?: unknown }): Promise<PublicRoom> {
  ready();
  const code = normCode(q.code);
  const pid = checkToken(code, q.pid, q.token);
  const [raw, hash] = await store.getWithHash(roomKey(code), ansKey(code));
  if (!raw) throw new GameError('This room has closed.', 404);
  let room = JSON.parse(raw) as Room;
  const here = () => { if (!room.players.some((p) => p.pid === pid)) throw new GameError('You’re no longer in this room.', 410); };
  here();
  const now = Date.now();
  await touch(room, pid, now);
  if (room.status === 'lobby' && room.autoAt && now >= room.autoAt) { room = await autoStart(code, now); here(); }
  return toPublic(room, hash, pid, Date.now());
}

export async function setSettings(body: { code?: unknown; pid?: unknown; token?: unknown; settings?: unknown }): Promise<PublicRoom> {
  ready();
  const code = normCode(body.code);
  const pid = checkToken(code, body.pid, body.token);
  const room = (await update(code, (r) => {
    if (r.host !== pid) throw new GameError('Only the host can change the settings.', 403);
    if (r.status === 'racing') throw new GameError('The race has started.', 409);
    r.settings = cleanSettings(body.settings, r.settings);
    if (r.settings.visibility === 'public') for (const p of r.players) p.name = nameFor(r, '', p.driver, p.pid);
    return setCountdown(r);
  }))!;
  if (room.settings.visibility === 'public') await touch(room, pid, Date.now(), true);
  else await store.hdel(PUBLIC_KEY, code);
  return stateFor(room, pid);
}

export async function startRace(body: { code?: unknown; pid?: unknown; token?: unknown }): Promise<PublicRoom> {
  ready();
  const code = normCode(body.code);
  const pid = checkToken(code, body.pid, body.token);
  const room = (await update(code, (r) => {
    if (r.host !== pid) throw new GameError('Only the host can start the race.', 403);
    if (r.status === 'racing') return r;
    if (r.players.length < 2) throw new GameError('You need at least 2 drivers. Share the code!');
    return begin(r);
  }))!;
  return stateFor(room, pid);
}

/** Back to the lobby with the same drivers, for another race. */
export async function raceAgain(body: { code?: unknown; pid?: unknown; token?: unknown }): Promise<PublicRoom> {
  ready();
  const code = normCode(body.code);
  const pid = checkToken(code, body.pid, body.token);
  // In a public room anyone can: the host is a stranger who may have left.
  const room = (await update(code, (r) => {
    if (r.host !== pid && !(r.settings.visibility === 'public' && r.players.some((p) => p.pid === pid))) throw new GameError('Only the host can set up the next race.', 403);
    if (r.status !== 'racing') return r;
    const { startAt: _s, qs: _q, mode: _m, seconds: _x, ...rest } = r;
    return setCountdown({ ...rest, status: 'lobby', round: r.round + 1 });
  }))!;
  await store.del(ansKey(code));
  return stateFor(room, pid);
}

export async function leaveRoom(body: { code?: unknown; pid?: unknown; token?: unknown; target?: unknown }): Promise<{ ok: true }> {
  ready();
  const code = normCode(body.code);
  const pid = checkToken(code, body.pid, body.token);
  await update(code, (r) => {
    const target = typeof body.target === 'string' ? r.players.find((p) => publicId(code, p.pid) === body.target)?.pid : pid;
    if (!target) return r;
    if (target !== pid && r.host !== pid) throw new GameError('Only the host can remove drivers.', 403);
    r.players = r.players.filter((p) => p.pid !== target);
    if (!r.players.length) return null;
    if (r.host === target) r.host = r.players[0].pid;
    return setCountdown(r);
  });
  return { ok: true };
}

export async function answerRoom(body: { code?: unknown; pid?: unknown; token?: unknown; index?: unknown; input?: unknown }): Promise<PublicOutcome | { status: 'locked' } | { status: 'late' }> {
  ready();
  const code = normCode(body.code);
  const pid = checkToken(code, body.pid, body.token);
  const [room] = await load(code);
  if (room.status !== 'racing' || !room.startAt || !room.qs || !room.mode || !room.seconds) throw new GameError('The race hasn’t started.', 409);
  if (!room.players.some((p) => p.pid === pid)) throw new GameError('You’re no longer in this room.', 410);
  const index = Number(body.index);
  const hk = ansKey(code);
  const [, hash] = await store.getWithHash(roomKey(code), hk);
  const ends: Record<number, number> = {};
  for (const [k, v] of Object.entries(hash)) if (k.startsWith('end:')) ends[Number(k.slice(4))] = Number(v);
  const { slots } = timeline(room.startAt, room.qs.length, room.seconds, ends);
  const slot = slots[index];
  const now = Date.now();
  if (!slot || now < slot.start - 500 || now > slot.end + GRACE_MS) return { status: 'late' };
  if (hash[`a:${index}:${pid}`]) return { status: 'locked' };
  const input = typeof body.input === 'string' ? body.input.slice(0, MAX_INPUT_LENGTH) : '';
  const ctx = catalogueContext(room.mode, room.qs[index]);
  const o = toPublicOutcome(evaluateTyped(input, ctx), ctx.prompt.kind, () => '');
  if (o.status === 'ok') {
    const rec: Locked = { e: o.name, key: o.key, tier: o.tier, points: stageOf(o.tier)?.points ?? o.points, meters: o.meters, ms: Math.max(0, now - slot.start) };
    const fresh = await store.lockAnswer(hk, `a:${index}:${pid}`, JSON.stringify(rec), `n:${index}`, room.players.length, `end:${index}`, String(now), TTL);
    if (!fresh) return { status: 'locked' };
  } else if (o.status === 'incorrect' || o.status === 'unknown') {
    await store.hincr(hk, `m:${index}:${pid}`, TTL);
  }
  return o;
}
