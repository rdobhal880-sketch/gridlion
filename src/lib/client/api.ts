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
