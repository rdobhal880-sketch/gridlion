/**
 * UNLIMITED MODE: an endless stream of questions (Normal or Niche) for pass holders.
 * The browser gets one question at a time with a signed id; answers are checked here.
 */
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Mode } from '@/lib/daily/types';
import { MODES } from '@/lib/daily/types';
import type { EntityKind } from '@/lib/data/types';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { evaluateTyped } from '@/lib/game/evaluate';
import { GameError, passSecret, toPublicOutcome, type PublicOutcome } from './game';
import { catalogueContext, catalogueSize, gem, question, streamIndex } from './catalogue';
import { isPid, requirePass } from './pass';

export interface UnlimitedQuestion { qid: string; n: number; text: string; kind: EntityKind; difficulty: string; size: number }

const qsign = (mode: Mode, i: number, pid: string) => createHmac('sha256', passSecret()).update(`uq|${mode}|${i}|${pid}`).digest('base64url').slice(0, 20);

function parseQid(qid: unknown, pid: string): { mode: Mode; i: number } {
  const m = typeof qid === 'string' ? /^(normal|niche)\.(\d{1,6})\.([A-Za-z0-9_-]{20})$/.exec(qid) : null;
  if (!m) throw new GameError('Bad question');
  const mode = m[1] as Mode, i = Number(m[2]);
  const want = Buffer.from(qsign(mode, i, pid)), got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new GameError('Bad question');
  return { mode, i };
}

export function nextQuestion(body: { mode?: unknown; pid?: unknown; pass?: unknown; seed?: unknown; n?: unknown }): UnlimitedQuestion {
  requirePass(body.pass, body.pid);
  const pid = body.pid as string;
  if (typeof body.mode !== 'string' || !MODES.includes(body.mode as Mode)) throw new GameError('Unknown mode');
  const mode = body.mode as Mode;
  const seed = typeof body.seed === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(body.seed) ? body.seed : pid;
  const n = Number(body.n);
  if (!Number.isInteger(n) || n < 0 || n > 10_000_000) throw new GameError('Bad question number');
  const i = streamIndex(mode, seed, n);
  const q = question(mode, i);
  return { qid: `${mode}.${i}.${qsign(mode, i, pid)}`, n, ...q, size: catalogueSize(mode) };
}

export function answerUnlimited(body: { qid?: unknown; pid?: unknown; pass?: unknown; input?: unknown }): PublicOutcome & { gem?: { name: string; fact: string } } {
  requirePass(body.pass, body.pid);
  const { mode, i } = parseQid(body.qid, body.pid as string);
  const input = typeof body.input === 'string' ? body.input.slice(0, MAX_INPUT_LENGTH) : '';
  const ctx = catalogueContext(mode, i);
  const o = toPublicOutcome(evaluateTyped(input, ctx), ctx.prompt.kind, () => '');
  return o.status === 'ok' ? { ...o, gem: gem(mode, i) } : o;
}

/** The answer you were looking for, after the clock ran out. */
export function revealUnlimited(body: { qid?: unknown; pid?: unknown; pass?: unknown }) {
  requirePass(body.pass, body.pid);
  if (!isPid(body.pid)) throw new GameError('Bad player id');
  const { mode, i } = parseQid(body.qid, body.pid);
  return { gem: gem(mode, i) };
}
