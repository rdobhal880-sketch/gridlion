/**
 * Turns a typed answer into a game outcome for one prompt:
 * matcher → constraint check → (picker | "that's incorrect" (keep trying) | red flag | stage + points + distance).
 */
import type { AnyEntity, Driver, EntityKind } from '../data/types';
import type { F1DB } from '../data/db';
import { buildMatcherIndex, resolve, type DenyPair, type MatcherIndex } from '../matcher';
import { basicNormalize, sanitizeInput } from '../matcher/normalize';
import type { ResolvedPrompt } from './prompts/templates';
import { scorePool, tierFor, type PoolScore } from './scoring';
import { GRAND_SLAM, RED_FLAG_RULE, WORLD_CHAMPION_BADGE, type TierDef } from './tiers.config';

export type Badge = 'undercut' | 'world-champion';

export interface PickCandidate { id: string; name: string; hint: string }

export type Outcome =
  | { status: 'empty' }
  | { status: 'unknown'; input: string; reason: string }
  | { status: 'pick'; input: string; candidates: PickCandidate[]; reason: string; why: 'unsure' | 'namesakes' | 'typo' }
  /** Typed play has no picker: the player is asked to type the name more fully. */
  | { status: 'ambiguous'; input: string; reason: string; why: 'unsure' | 'namesakes' | 'typo' }
  /** A real name that doesn't fit the prompt. The player keeps trying; `reason` is for logs/tests. */
  | { status: 'incorrect'; input: string; entityId: string; name: string; reason: string }
  | { status: 'redflag'; input: string; entityId: string; name: string; reason: string }
  | {
    status: 'ok'; input: string; entityId: string; name: string;
    /** The input was misspelled and we corrected it (show strike-through → name). */
    corrected: boolean;
    pct: number; share: number; tier: TierDef; points: number; meters: number; isGem: boolean; badges: Badge[];
  };

/** Per-prompt context, built once when the prompt is shown. */
export interface PromptContext {
  prompt: ResolvedPrompt;
  db: F1DB;
  index: MatcherIndex;
  entities: AnyEntity[];
  score: PoolScore;
  gemId: string | null;
}

const indexCache = new WeakMap<F1DB, Map<EntityKind, MatcherIndex>>();

/** Matcher index per kind, cached per database instance. */
export function matcherFor(db: F1DB, kind: EntityKind, deny: DenyPair[] = []): MatcherIndex {
  let m = indexCache.get(db);
  if (!m) indexCache.set(db, (m = new Map()));
  let idx = m.get(kind);
  if (!idx) m.set(kind, (idx = buildMatcherIndex(db.entities(kind), kind, deny)));
  return idx;
}

export function buildContext(db: F1DB, prompt: ResolvedPrompt, gemId: string | null, deny: DenyPair[] = [], counts?: Map<string, number>): PromptContext {
  const entities = [...prompt.pool].map((id) => db.get(prompt.kind, id)!).filter(Boolean);
  return { prompt, db, index: matcherFor(db, prompt.kind, deny), entities, score: scorePool(entities, counts), gemId };
}

/** Short disambiguation hint for the "Which one?" picker. */
export function hintFor(e: AnyEntity, db: F1DB): string {
  switch (e.kind) {
    case 'driver': {
      const d = e as Driver;
      return `${db.demonym(d.nat)} · ${d.firstYear === d.lastYear ? d.firstYear : `${d.firstYear}–${d.lastYear}`}`;
    }
    case 'constructor': return `${e.firstYear}–${e.lastYear}`;
    case 'circuit': return `${db.countryName(e.country)}`;
    case 'engine': return `${db.countryName(e.country)}`;
    case 'grandprix': return `${e.years[0]}–${e.years[e.years.length - 1]}`;
    case 'car': return `${db.ctorName(e.constructorId)} · ${e.years[0]}${e.years.length > 1 ? `–${e.years[e.years.length - 1]}` : ''}`;
  }
}

/**
 * Picker options. `must` (the ones that fit) are always included, then the rest by familiarity,
 * and the final list is sorted by familiarity alone: the picker never reveals which option fits.
 */
const candidates = (ids: string[], ctx: PromptContext, must: string[] = []): PickCandidate[] => {
  const ents = [...new Set(ids)].map((id) => ctx.db.get(ctx.prompt.kind, id)!).filter(Boolean).sort((a, b) => b.familiarity - a.familiarity);
  const keep = ents.filter((e) => must.includes(e.id)).slice(0, 8);
  for (const e of ents) if (keep.length < 8 && !keep.includes(e)) keep.push(e);
  return keep.sort((a, b) => b.familiarity - a.familiarity).map((e) => ({ id: e.id, name: e.name, hint: hintFor(e, ctx.db) }));
};

/**
 * Evaluate free text.
 * @param usedToday entity keys (`kind:id`) already used today on other prompts (Red Flag rule)
 */
export function evaluateInput(raw: string, ctx: PromptContext, usedToday: Set<string> = new Set()): Outcome {
  const input = sanitizeInput(raw);
  if (!basicNormalize(input)) return { status: 'empty' };
  const r = resolve(input, ctx.index);
  const kindWord = ctx.prompt.kind === 'grandprix' ? 'Grand Prix' : ctx.prompt.kind === 'car' ? 'car' : ctx.prompt.kind;

  if (r.type === 'none') {
    return { status: 'unknown', input, reason: `We couldn't find a ${kindWord} called "${input}".` };
  }
  if (r.type === 'unsure') {
    return { status: 'pick', input, candidates: candidates(r.ids, ctx), reason: 'Close to more than one name: which did you mean?', why: 'unsure' };
  }

  const valid = r.ids.filter((id) => ctx.prompt.pool.has(id));
  const altValid = (r.alts ?? []).filter((id) => ctx.prompt.pool.has(id));

  if (valid.length === 1 && !(r.corrected && altValid.length)) {
    return evaluateEntity(valid[0], input, ctx, usedToday, r.corrected);
  }
  if (valid.length > 1) {
    // Offer every name match (fitting or not), so the picker doesn't give the answer away.
    return { status: 'pick', input, candidates: candidates(r.ids, ctx, valid), reason: 'More than one has that name: which one?', why: 'namesakes' };
  }
  // A typo was resolved to a name that doesn't fit, but a close alternative DOES fit:
  // never mark it wrong silently and never "correct" into a valid answer; ask instead.
  if (altValid.length) {
    return { status: 'pick', input, candidates: candidates([...r.ids, ...(r.alts ?? [])], ctx, altValid), reason: 'Which one did you mean?', why: 'typo' };
  }
  // Real entity (or entities), but none fits the prompt → "that's incorrect", keep trying.
  const ents = r.ids.map((id) => ctx.db.get(ctx.prompt.kind, id)!).sort((a, b) => b.familiarity - a.familiarity);
  const e = ents[0];
  const explain = ctx.prompt.template.explain?.(e, ctx.prompt.spec.p, ctx.db) ?? `Real ${kindWord}, but doesn't fit this prompt.`;
  const reason = ents.length > 1
    ? `None of the ${ents.length} ${kindWord}s called "${input}" fit. ${explain}`
    : explain;
  return { status: 'incorrect', input, entityId: e.id, name: e.name, reason };
}

/** Evaluate a specific entity (after a picker choice, or from evaluateInput). */
export function evaluateEntity(id: string, input: string, ctx: PromptContext, usedToday: Set<string> = new Set(), corrected = false): Outcome {
  const e = ctx.db.get(ctx.prompt.kind, id);
  if (!e) return { status: 'unknown', input, reason: 'Unknown answer.' };
  if (!ctx.prompt.pool.has(id)) {
    const reason = ctx.prompt.template.explain?.(e, ctx.prompt.spec.p, ctx.db) ?? 'Doesn\'t fit this prompt.';
    return { status: 'incorrect', input, entityId: id, name: e.name, reason };
  }
  if (RED_FLAG_RULE && usedToday.has(`${ctx.prompt.kind}:${id}`)) {
    return { status: 'redflag', input, entityId: id, name: e.name, reason: `${e.name} already scored for you today: every answer can only be used once per Grand Prix. Try someone else!` };
  }
  const pct = ctx.score.pct.get(id) ?? 0;
  const isGem = ctx.gemId === id;
  const tier = isGem ? GRAND_SLAM : tierFor(pct);
  const badges: Badge[] = [];
  if (e.cult && !isGem && pct < 97) badges.push('undercut');
  if (WORLD_CHAMPION_BADGE && ctx.score.order[0] === id) badges.push('world-champion');
  const looksDifferent = basicNormalize(input) !== basicNormalize(e.name);
  return {
    status: 'ok', input, entityId: id, name: e.name, corrected: corrected && looksDifferent,
    pct, share: ctx.score.share.get(id) ?? 0, tier, points: tier.points, meters: tier.meters, isGem, badges,
  };
}

const kindWords: Record<string, string> = { driver: 'driver', constructor: 'team', circuit: 'circuit', engine: 'engine maker', grandprix: 'Grand Prix', car: 'car' };

/**
 * Free-text play without a picker. Where evaluateInput would ask "Which one?":
 * - the text is exactly someone's full name → that one (the best-known that fits, if several share it);
 * - otherwise the player is asked to type the name more fully (never told which ones fit).
 */
export function evaluateTyped(raw: string, ctx: PromptContext, usedToday: Set<string> = new Set()): Outcome {
  const o = evaluateInput(raw, ctx, usedToday);
  if (o.status !== 'pick') return o;
  const norm = basicNormalize(o.input);
  const ents = o.candidates.map((c) => ctx.db.get(ctx.prompt.kind, c.id)!).filter(Boolean);
  const fits = (e: (typeof ents)[number]) => ctx.prompt.pool.has(e.id);
  // A full name typed exactly: that person (if several share it, the best-known who fits).
  const exactFull = ents.filter((e) => basicNormalize(e.name) === norm || ('full' in e && basicNormalize((e as { full: string }).full) === norm));
  const fitFull = exactFull.filter(fits);
  if (fitFull.length) return evaluateEntity(fitFull[0].id, o.input, ctx, usedToday, false);
  // Any exact name or alias ("Nelson Piquet" is also Piquet Jr): fine if exactly one of them fits.
  const fitAny = ents.filter((e) => fits(e) && (exactFull.includes(e) || e.aliases.some((a) => basicNormalize(a) === norm)));
  if (fitAny.length === 1) return evaluateEntity(fitAny[0].id, o.input, ctx, usedToday, false);
  if (exactFull.length && !fitAny.length) return evaluateEntity(exactFull[0].id, o.input, ctx, usedToday, false);
  const word = kindWords[ctx.prompt.kind] ?? 'answer';
  const reason = o.why === 'namesakes'
    ? `More than one ${word} goes by “${o.input}”. Type the full name.`
    : `Not sure who you mean by “${o.input}”. Check the spelling and try again.`;
  return { status: 'ambiguous', input: o.input, reason, why: o.why };
}
