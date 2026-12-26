/**
 * THEMED PACKS on the server: picks each pack's ten questions from the catalogues and checks the
 * answers. Free to play, so no pass is needed; question ids are signed so only a pack's own
 * questions can be asked about here (the rest of the catalogue stays behind Unlimited).
 */
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EntityKind } from '@/lib/data/types';
import { PACKS, PACK_SIZE, type PackDef } from '@/lib/packs';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { evaluateTyped } from '@/lib/game/evaluate';
import { rngFromString } from '@/lib/rng/seed';
import { GameError, passSecret, toPublicOutcome, type PublicOutcome } from './game';
import { catalogueContext, catalogueItems, gem, question, rampOf } from './catalogue';

const cache = new Map<string, number[]>();

/**
 * A pack's questions. Each candidate gets a fixed rank from its own text, so a data refresh
 * only changes the pack where questions were added or removed. At most three share a template,
 * so ten questions don't all ask the same thing.
 */
export function packQuestions(pack: PackDef): number[] {
  const hit = cache.get(pack.id);
  if (hit) return hit;
  const items = catalogueItems(pack.from);
  const ranked = items.map((it, i) => ({ it, i }))
    .filter(({ it }) => pack.match(it.s.t, it.s.p as Record<string, string | number>))
    .map((c) => ({ ...c, rank: rngFromString(`gridlion-pack:${pack.id}:${c.it.s.t}:${JSON.stringify(c.it.s.p)}`)() }))
    .sort((a, b) => a.rank - b.rank);
  const used = new Map<string, number>();
  const picked: typeof ranked = [], spare: typeof ranked = [];
  for (const c of ranked) {
    const n = used.get(c.it.s.t) ?? 0;
    if (n < 3 && picked.length < PACK_SIZE) { used.set(c.it.s.t, n + 1); picked.push(c); } else spare.push(c);
  }
  picked.push(...spare.slice(0, PACK_SIZE - picked.length));
  const out = picked.sort((a, b) => rampOf(a.it.d) - rampOf(b.it.d) || a.rank - b.rank).map((c) => c.i);
  cache.set(pack.id, out);
  return out;
}

function packFor(id: unknown): PackDef {
  const p = PACKS.find((x) => x.id === id);
  if (!p) throw new GameError('No pack with that name', 404);
  return p;
}

const sign = (id: string, i: number) => createHmac('sha256', passSecret()).update(`pack|${id}|${i}`).digest('base64url').slice(0, 20);
function parse(qid: unknown): { pack: PackDef; i: number } {
  const m = typeof qid === 'string' ? /^([a-z]{2,20})\.(\d{1,6})\.([A-Za-z0-9_-]{20})$/.exec(qid) : null;
  if (!m) throw new GameError('Bad question');
  const pack = packFor(m[1]);
  const want = Buffer.from(sign(pack.id, Number(m[2]))), got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new GameError('Bad question');
  return { pack, i: Number(m[2]) };
}

export interface PackQuestion { qid: string; n: number; text: string; kind: EntityKind; difficulty: string; size: number }

export function nextPackQuestion(body: { pack?: unknown; n?: unknown }): PackQuestion {
  const pack = packFor(body.pack);
  const qs = packQuestions(pack);
  const n = Number(body.n);
  if (!Number.isInteger(n) || n < 0 || n >= qs.length) throw new GameError('Bad question number');
  return { qid: `${pack.id}.${qs[n]}.${sign(pack.id, qs[n])}`, n, ...question(pack.from, qs[n]), size: qs.length };
}

export function answerPack(body: { qid?: unknown; input?: unknown }): PublicOutcome & { gem?: { name: string; fact: string } } {
  const { pack, i } = parse(body.qid);
  const input = typeof body.input === 'string' ? body.input.slice(0, MAX_INPUT_LENGTH) : '';
  const ctx = catalogueContext(pack.from, i);
  const o = toPublicOutcome(evaluateTyped(input, ctx), ctx.prompt.kind, () => '');
  return o.status === 'ok' ? { ...o, gem: gem(pack.from, i) } : o;
}

export function revealPack(body: { qid?: unknown }) {
  const { pack, i } = parse(body.qid);
  return { gem: gem(pack.from, i) };
}
