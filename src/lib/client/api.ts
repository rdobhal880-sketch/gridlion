/**
 * Browser → server calls. The browser never holds answer lists: it sends a guess and gets a verdict.
 * Types are imported from the server module as types only (no server code reaches the bundle).
 */
import type { GridInfo, PublicOutcome, PublicPuzzle } from '@/server/game';
import type { EntityKind } from '../data/types';
import type { Mode } from '../daily/types';

export type { GridInfo, GridDriver, PublicOutcome, PublicPuzzle, PublicPrompt } from '@/server/game';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(url: string, init?: RequestInit, retries = 1): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, cache: 'no-store' });
  } catch {
    if (retries > 0) { await new Promise((r) => setTimeout(r, 600)); return call<T>(url, init, retries - 1); }
    throw new ApiError("Can't reach the pit wall. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export const fetchPuzzle = (mode: Mode, date?: string) =>
  call<PublicPuzzle>(`/api/puzzle?mode=${mode}${date ? `&date=${date}` : ''}`);

export const postAnswer = (body: { mode: Mode; date?: string; index: number; input: string; used: string[] }) =>
  call<PublicOutcome>('/api/answer', { method: 'POST', body: JSON.stringify(body) });

export interface FinishResult {
  source: 'players' | 'estimate';
  players: number;
  counts: number[];
  bucket: number;
  points: number;
  percentile: number;
}
export const postFinish = (body: { mode: Mode; date?: string; pid: string; answers: ({ tier: string; key: string; sig: string } | null)[] }) =>
  call<FinishResult>('/api/finish', { method: 'POST', body: JSON.stringify(body) });

export const recognise = (kind: EntityKind, q: string, signal?: AbortSignal) =>
  call<{ names: string[]; unsure: boolean }>(`/api/recognise?kind=${kind}&q=${encodeURIComponent(q)}`, { signal }, 0);

let gridPromise: Promise<GridInfo> | null = null;
export function fetchGrid(): Promise<GridInfo> {
  if (!gridPromise) {
    gridPromise = call<GridInfo>('/api/grid');
    gridPromise.catch(() => { gridPromise = null; });
  }
  return gridPromise;
}

// ------------------------------------------------------------------ Unlimited
import type { UnlimitedQuestion } from '@/server/unlimited';
import type { PublicRoom, RoomSettings } from '@/server/rooms';
export type { UnlimitedQuestion, PublicRoom, RoomSettings };
export type UnlimitedOutcome = PublicOutcome & { gem?: { name: string; fact: string } };

export const redeemCode = (code: string, pid: string) =>
  call<{ token: string; expires: number }>('/api/pass/redeem', { method: 'POST', body: JSON.stringify({ code, pid }) }, 0);
export const unlimitedNext = (b: { mode: Mode; pid: string; pass: string; seed: string; n: number }) =>
  call<UnlimitedQuestion>('/api/unlimited/next', { method: 'POST', body: JSON.stringify(b) });
export const unlimitedAnswer = (b: { qid: string; pid: string; pass: string; input: string }) =>
  call<UnlimitedOutcome>('/api/unlimited/answer', { method: 'POST', body: JSON.stringify(b) });
export const unlimitedReveal = (b: { qid: string; pid: string; pass: string }) =>
  call<{ gem: { name: string; fact: string } }>('/api/unlimited/reveal', { method: 'POST', body: JSON.stringify(b) });

// ------------------------------------------------------------------ head-to-head rooms
export type RoomAnswer = PublicOutcome | { status: 'locked' } | { status: 'late' };
export const roomPost = <T>(action: string, body: Record<string, unknown>) =>
  call<T>('/api/room', { method: 'POST', body: JSON.stringify({ action, ...body }) }, 0);
export const roomGet = (code: string, pid: string, token: string, signal?: AbortSignal) =>
  call<PublicRoom>(`/api/room?code=${code}&pid=${encodeURIComponent(pid)}&token=${encodeURIComponent(token)}`, { signal }, 0);

// ------------------------------------------------------------------ themed packs
export const packNext = (b: { pack: string; n: number }) =>
  call<UnlimitedQuestion>('/api/packs/next', { method: 'POST', body: JSON.stringify(b) });
export const packAnswer = (b: { qid: string; input: string }) =>
  call<UnlimitedOutcome>('/api/packs/answer', { method: 'POST', body: JSON.stringify(b) });
export const packReveal = (b: { qid: string }) =>
  call<{ gem: { name: string; fact: string } }>('/api/packs/reveal', { method: 'POST', body: JSON.stringify(b) });

// ------------------------------------------------------------------ online modes (rooms, leagues)
import type { LeagueTable } from '@/server/leagues';
import type { OpenRoom } from '@/server/rooms';
export type { LeagueTable, OpenRoom };

/** Whether the shared database behind rooms and leagues is connected. */
export const fetchOnline = () => call<{ ready: boolean }>('/api/online');
export const leaguePost = <T,>(action: string, body: Record<string, unknown>) =>
  call<T>('/api/league', { method: 'POST', body: JSON.stringify({ action, ...body }) }, 0);
