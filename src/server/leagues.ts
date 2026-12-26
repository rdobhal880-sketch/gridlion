/**
 * FRIENDS LEAGUES: a private table for a group, joined with a code. Everyone races the daily
 * Grands Prix as usual; each finished race (Normal and Niche) adds its points to the week, which
 * runs Monday to Sunday (UTC). Points come from the signed verdicts checked in /api/finish, so a
 * browser can't make them up. Members only ever see names and scores, never player ids.
 *
 * Results belong to the player, not the league, so races from before joining count too, and one
 * race counts in every league the player is in.
 */
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Mode } from '@/lib/daily/types';
import { dateKeyFor, dayIndexAt } from '@/lib/daily/schedule';
import { cleanName } from './rooms';
import { GameError, isPlayerId, passSecret } from './game';
import { store, storeReady } from './store';

export const MAX_MEMBERS = 30;
const LEAGUE_TTL = 400 * 24 * 3600;
const RESULT_TTL = 60 * 24 * 3600;
const REFRESH_MS = 7 * 24 * 3600 * 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface Member { pid: string; name: string }
interface League { code: string; name: string; owner: string; created: number; touched: number; members: Member[] }

const leagueKey = (code: string) => `gl:league:${code}`;
const resultKey = (week: string, pid: string) => `gl:res:${week}:${pid}`;
const mac = (what: string) => createHmac('sha256', passSecret()).update(what).digest('base64url');
const tokenFor = (code: string, pid: string) => mac(`league|${code}|${pid}`).slice(0, 22);
const memberId = (code: string, pid: string) => mac(`member|${code}|${pid}`).slice(0, 12);

function ready() {
  if (!storeReady()) throw new GameError('Leagues need the game database, which isn’t connected yet.', 503);
}
function normCode(c: unknown): string {
  const code = typeof c === 'string' ? c.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (code.length !== 6) throw new GameError('League codes have 6 letters and numbers.');
  return code;
}
function auth(body: Record<string, unknown>): { code: string; pid: string } {
  const code = normCode(body.code);
  if (!isPlayerId(body.pid) || typeof body.token !== 'string') throw new GameError('You’re not in this league.', 403);
  const want = Buffer.from(tokenFor(code, body.pid)), got = Buffer.from(body.token);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new GameError('You’re not in this league.', 403);
  return { code, pid: body.pid };
}

/** The Monday (YYYY-MM-DD) of the week a day index falls in. */
export function weekOf(dayIndex: number): string {
  const weekday = (new Date(`${dateKeyFor(dayIndex)}T00:00:00Z`).getUTCDay() + 6) % 7;
  return isoAdd(dateKeyFor(dayIndex), -weekday);
}
const isoAdd = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Saves a finished live race for the player's leagues. The first result of the day stands. */
export async function recordResult(mode: Mode, dayIndex: number, pid: string, points: number): Promise<void> {
  if (!storeReady()) return;
  await store.hsetNx(resultKey(weekOf(dayIndex), pid), `${mode}:${dateKeyFor(dayIndex)}`, String(points), RESULT_TTL);
}

async function update(code: string, fn: (l: League) => League | null): Promise<League | null> {
  for (let tries = 0; tries < 8; tries++) {
    const raw = await store.get(leagueKey(code));
    if (!raw) throw new GameError('No league with that code. Check it, or ask for a new one.', 404);
    const next = fn(JSON.parse(raw) as League);
    if (!next) { await store.del(leagueKey(code)); return null; }
    next.touched = Date.now();
    if (await store.cas(leagueKey(code), raw, JSON.stringify(next), LEAGUE_TTL)) return next;
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
  }
  throw new GameError('The league is busy. Try again.', 409);
}

function freeName(l: League, wanted: string, pid: string): string {
  const taken = new Set(l.members.filter((m) => m.pid !== pid).map((m) => m.name.toLowerCase()));
  if (!taken.has(wanted.toLowerCase())) return wanted;
  for (let n = 2; ; n++) { const c = `${wanted.slice(0, 13)} ${n}`; if (!taken.has(c.toLowerCase())) return c; }
}

// ------------------------------------------------------------------ the table
export interface LeagueRow { id: string; name: string; you: boolean; owner: boolean; points: number; races: number; best: number }
export interface LeagueTable {
  code: string; name: string; owner: boolean;
  /** Monday of the week shown. */
  week: string; endsInMs: number;
  rows: LeagueRow[];
  /** Last week's top three. */
  last: { name: string; points: number }[];
}

function rowsFor(l: League, pid: string, results: Record<string, string>[]): LeagueRow[] {
  return l.members.map((m, i) => {
    const pts = Object.values(results[i]).map(Number).filter(Number.isFinite);
    return {
      id: memberId(l.code, m.pid), name: m.name, you: m.pid === pid, owner: m.pid === l.owner,
      points: pts.reduce((a, b) => a + b, 0), races: pts.length, best: pts.length ? Math.max(...pts) : 0,
    };
  }).sort((a, b) => b.points - a.points || b.best - a.best || a.name.localeCompare(b.name));
}

async function tableFor(l: League, pid: string): Promise<LeagueTable> {
  const now = Date.now();
  const week = weekOf(dayIndexAt(now));
  const prev = isoAdd(week, -7);
  const [, res] = await store.getMany([], [...l.members.map((m) => resultKey(week, m.pid)), ...l.members.map((m) => resultKey(prev, m.pid))]);
  const n = l.members.length;
  return {
    code: l.code, name: l.name, owner: l.owner === pid, week,
    endsInMs: Date.parse(`${isoAdd(week, 7)}T00:00:00Z`) - now,
    rows: rowsFor(l, pid, res.slice(0, n)),
    last: rowsFor(l, pid, res.slice(n)).filter((r) => r.points > 0).slice(0, 3).map(({ name, points }) => ({ name, points })),
  };
}

// ------------------------------------------------------------------ actions
type Body = Record<string, unknown>;
export interface Joined { code: string; token: string; table: LeagueTable }

export async function createLeague(body: Body): Promise<Joined> {
  ready();
  if (!isPlayerId(body.pid)) throw new GameError('Bad player id');
  const pid = body.pid;
  const now = Date.now();
  const name = typeof body.league === 'string' ? body.league.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 28) : '';
  if (!name) throw new GameError('Give your league a name.');
  for (let tries = 0; tries < 10; tries++) {
    const code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    const l: League = { code, name, owner: pid, created: now, touched: now, members: [{ pid, name: cleanName(body.name, 'Driver') }] };
    if (await store.setNx(leagueKey(code), JSON.stringify(l), LEAGUE_TTL)) return { code, token: tokenFor(code, pid), table: await tableFor(l, pid) };
  }
  throw new GameError('Couldn’t make a league. Try again.', 503);
}

export async function joinLeague(body: Body): Promise<Joined> {
  ready();
  const code = normCode(body.code);
  if (!isPlayerId(body.pid)) throw new GameError('Bad player id');
  const pid = body.pid;
  const l = (await update(code, (x) => {
    const name = freeName(x, cleanName(body.name, 'Driver'), pid);
    const me = x.members.find((m) => m.pid === pid);
    if (me) me.name = name;
    else if (x.members.length >= MAX_MEMBERS) throw new GameError(`This league is full (${MAX_MEMBERS} drivers).`, 409);
    else x.members.push({ pid, name });
    return x;
  }))!;
  return { code, token: tokenFor(code, pid), table: await tableFor(l, pid) };
}

export async function leagueTable(body: Body): Promise<LeagueTable> {
  ready();
  const { code, pid } = auth(body);
  const raw = await store.get(leagueKey(code));
  if (!raw) throw new GameError('This league has closed.', 404);
  let l = JSON.parse(raw) as League;
  if (!l.members.some((m) => m.pid === pid)) throw new GameError('You’re no longer in this league.', 410);
  // Looking at the table keeps a league alive.
  if (Date.now() - l.touched > REFRESH_MS) l = (await update(code, (x) => x))!;
  return tableFor(l, pid);
}

/** Leave, or (for the owner) remove somebody. The league closes with its last member. */
export async function leaveLeague(body: Body): Promise<{ ok: true }> {
  ready();
  const { code, pid } = auth(body);
  await update(code, (l) => {
    const target = typeof body.target === 'string' ? l.members.find((m) => memberId(code, m.pid) === body.target)?.pid : pid;
    if (!target) return l;
    if (target !== pid && l.owner !== pid) throw new GameError('Only the person who made the league can remove drivers.', 403);
    l.members = l.members.filter((m) => m.pid !== target);
    if (!l.members.length) return null;
    if (l.owner === target) l.owner = l.members[0].pid;
    return l;
  });
  return { ok: true };
}

