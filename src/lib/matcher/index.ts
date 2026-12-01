/**
 * GRIDLION answer matcher — a pure function over a prebuilt index.
 *
 * Pipeline (stops at the first confident result):
 *   1. normalise            (normalize.ts)
 *   2. exact match          canonical name OR any alias (nicknames, surnames, codes, numbers…)
 *      + token reorder      "hamilton lewis"
 *   3. fuzzy                Damerau–Levenshtein within a length-scaled budget, Jaro–Winkler tiebreak
 *   4. phonetic             Double Metaphone ("vettle" → Vettel)
 *   5. token fuzzy          multi-word names with a typo in any word, any order
 *   6. ambiguity            the SAME key maps to several entities (e.g. "schumacher") → `match`
 *                           with several ids; the caller filters by the prompt's constraints.
 *   7. false-match guard    two DIFFERENT keys almost equally close → `unsure` (ask the player);
 *                           denylisted (input, entity) pairs are never fuzzy-matched.
 *
 * The matcher resolves against the WHOLE universe of entities of a kind, never just the prompt's
 * valid answers, so a real-but-wrong answer is never "corrected" into a right one.
 */
import type { AnyEntity, EntityKind } from '../data/types';
import { allowedEdits, damerauLevenshtein, jaroWinkler } from './distance';
import { basicNormalize, compact, normalize } from './normalize';
import { phonetic, type PhoneticCode } from './phonetic';

export type MatchMethod = 'exact' | 'alias' | 'token' | 'fuzzy' | 'phonetic';

export type MatchResult =
  /** One key resolved. `ids.length > 1` means a shared surname/alias: filter by prompt. */
  | { type: 'match'; ids: string[]; method: MatchMethod; corrected: boolean; key: string; alts?: string[] }
  /** Different entities are about equally close: ask the player, never guess. */
  | { type: 'unsure'; ids: string[]; method: MatchMethod }
  | { type: 'none' };

interface Entry {
  key: string;
  compact: string;
  tokens: string[];
  ids: string[];
  /** Entities whose CANONICAL name is this key (an exact canonical name beats shared aliases). */
  canonicalIds: string[];
  canonical: boolean;
  numeric: boolean;
  phon: PhoneticCode | null;
}

export interface MatcherIndex {
  kind: EntityKind;
  entries: Entry[];
  exact: Map<string, Entry>;
  byCompact: Map<string, Entry>;
  bySortedTokens: Map<string, Entry>;
  familiarity: Map<string, number>;
  denylist: Set<string>;
  /** First-name initial per id (drivers), for "L. Hamilton" / "M Schumacher". */
  initials: Map<string, string>;
}

export interface DenyPair { input: string; entity: string }

const sortedTokens = (s: string) => s.split(' ').sort().join(' ');

export function buildMatcherIndex(entities: AnyEntity[], kind: EntityKind, deny: DenyPair[] = []): MatcherIndex {
  const map = new Map<string, Entry>();
  const canonicalKeys = new Set<string>();
  for (const e of entities) {
    const keys = [e.name, ...e.aliases];
    keys.forEach((raw, i) => {
      const numeric = /^\d+$/.test(raw.trim());
      if (numeric && kind !== 'driver') return; // car numbers only make sense for drivers
      const key = normalize(raw, kind);
      if (!key) return;
      if (i === 0) canonicalKeys.add(`${key}|${e.id}`);
      const entry = map.get(key);
      if (entry) {
        if (!entry.ids.includes(e.id)) entry.ids.push(e.id);
        if (i === 0) { entry.canonical = true; if (!entry.canonicalIds.includes(e.id)) entry.canonicalIds.push(e.id); }
      } else {
        map.set(key, {
          key, compact: compact(key), tokens: key.split(' '), ids: [e.id], canonicalIds: i === 0 ? [e.id] : [], canonical: i === 0, numeric,
          phon: numeric || key.length < 4 ? null : phonetic(key),
        });
      }
    });
  }
  const entries = [...map.values()];
  const byCompact = new Map<string, Entry>();
  const bySortedTokens = new Map<string, Entry>();
  for (const en of entries) {
    if (!byCompact.has(en.compact)) byCompact.set(en.compact, en);
    if (en.tokens.length > 1) {
      const st = sortedTokens(en.key);
      if (!bySortedTokens.has(st)) bySortedTokens.set(st, en);
    }
  }
  return {
    kind, entries, exact: map, byCompact, bySortedTokens,
    familiarity: new Map(entities.map((e) => [e.id, e.familiarity])),
    denylist: new Set(deny.map((d) => `${basicNormalize(d.input)}|${d.entity}`)),
    initials: new Map(kind === 'driver' ? entities.map((e) => [e.id, basicNormalize(e.name)[0] ?? '']) : []),
  };
}

interface Cand { entry: Entry; id: string; dist: number; jw: number; fam: number }

/** Token-level distance allowing any word order (≤4 tokens). Infinity if any token is over budget. */
function tokenDistance(q: string[], k: string[]): number {
  if (q.length !== k.length || q.length < 2 || q.length > 4) return Infinity;
  let best = Infinity;
  const perm = (rest: string[], i: number, acc: number) => {
    if (acc >= best) return;
    if (i === q.length) { best = acc; return; }
    for (let j = 0; j < rest.length; j++) {
      const budget = allowedEdits(q[i].length);
      const d = damerauLevenshtein(q[i], rest[j], budget);
      if (d > budget) continue;
      perm([...rest.slice(0, j), ...rest.slice(j + 1)], i + 1, acc + d);
    }
  };
  perm(k, 0, 0);
  return best;
}

/** Group candidates per entity keeping the best, drop denylisted pairs, sort best first. */
function rank(cands: Cand[], index: MatcherIndex, q: string): Cand[] {
  const best = new Map<string, Cand>();
  for (const c of cands) {
    if (index.denylist.has(`${q}|${c.id}`)) continue;
    const prev = best.get(c.id);
    if (!prev || c.dist < prev.dist || (c.dist === prev.dist && c.jw > prev.jw)) best.set(c.id, c);
  }
  return [...best.values()].sort((a, b) => a.dist - b.dist || b.jw - a.jw || b.fam - a.fam || a.id.localeCompare(b.id));
}

/** Familiarity gap at which a sound-alike/typo resolves to the far better-known name. */
export const DOMINANCE_GAP = 30;

/**
 * Decide between a confident match and "unsure".
 *  - Candidates sharing one key (a surname shared by several drivers) are a single option whose
 *    ids are all returned, for the prompt to filter.
 *  - If one option is far better known than every other (≥ DOMINANCE_GAP), it wins: a player
 *    typing "lekler" means Leclerc, not Michel Leclère. The others are returned as `alts` so the
 *    caller can still ask if only an alternative fits the prompt.
 *  - Otherwise, the closest option wins only if no different option is about as close.
 */
function decide(ranked: Cand[], method: MatchMethod, jwMargin: number): MatchResult {
  if (!ranked.length) return { type: 'none' };
  const options = new Map<Entry, { entry: Entry; fam: number; best: Cand }>();
  for (const c of ranked) {
    const o = options.get(c.entry);
    if (!o) options.set(c.entry, { entry: c.entry, fam: c.fam, best: c });
    else o.fam = Math.max(o.fam, c.fam);
  }
  // An entity can appear under several keys; keep it only under its best key.
  const seen = new Set<string>();
  const opts = [...options.values()].filter((o) => {
    const fresh = o.entry.ids.some((id) => !seen.has(id));
    o.entry.ids.forEach((id) => seen.add(id));
    return fresh;
  });
  const allIds = (except?: Entry) => [...new Set(opts.filter((o) => o.entry !== except).flatMap((o) => o.entry.ids))];
  if (opts.length === 1) return { type: 'match', ids: opts[0].entry.ids.slice(), method, corrected: true, key: opts[0].entry.key };

  const byFam = [...opts].sort((a, b) => b.fam - a.fam);
  if (byFam[0].fam - byFam[1].fam >= DOMINANCE_GAP) {
    const w = byFam[0].entry;
    return { type: 'match', ids: w.ids.slice(), method, corrected: true, key: w.key, alts: allIds(w).filter((id) => !w.ids.includes(id)) };
  }
  const top = ranked[0];
  const rivals = opts.filter((o) => o.entry !== top.entry && o.best.dist === top.dist && top.jw - o.best.jw <= jwMargin);
  if (rivals.length) return { type: 'unsure', ids: [...new Set([...top.entry.ids, ...rivals.flatMap((r) => r.entry.ids)])], method };
  return { type: 'match', ids: top.entry.ids.slice(), method, corrected: true, key: top.entry.key, alts: allIds(top.entry).filter((id) => !top.entry.ids.includes(id)) };
}

export function resolve(input: string, index: MatcherIndex): MatchResult {
  const q = normalize(input, index.kind);
  if (!q) return { type: 'none' };
  const qc = compact(q);
  const qTokens = q.split(' ');
  const numericQ = /^\d+$/.test(qc);

  // 2. exact (canonical, alias, spacing-insensitive, any word order)
  // Car numbers only count when the player typed nothing but digits ("44", "#44").
  const rawDigits = /^\s*#?\s*\d{1,3}\s*$/.test(input);
  const exactRaw = index.exact.get(q) ?? index.byCompact.get(qc);
  const exact = exactRaw && (!exactRaw.numeric || rawDigits) ? exactRaw : undefined;
  if (exact) {
    // An exact canonical name wins ("Nelson Piquet" = Senior), but others who also go by that name
    // (Piquet Jr., the 2024 "RB" team for "Racing Bulls") come back as alternatives, so the prompt
    // can still accept them via the picker when only they fit.
    const ids = exact.canonicalIds.length ? exact.canonicalIds : exact.ids;
    const alts = exact.ids.filter((id) => !ids.includes(id));
    return { type: 'match', ids: ids.slice(), method: exact.canonical ? 'exact' : 'alias', corrected: false, key: exact.key, ...(alts.length ? { alts } : {}) };
  }
  if (qTokens.length > 1) {
    const st = index.bySortedTokens.get(sortedTokens(q));
    if (st) return { type: 'match', ids: st.ids.slice(), method: 'token', corrected: false, key: st.key };
  }
  // Initial + surname: "l hamilton", "m schumacher" (initial must match the first name).
  if (index.kind === 'driver' && qTokens.length >= 2 && qTokens[0].length === 1) {
    const rest = qTokens.slice(1).join(' ');
    const en = index.exact.get(rest);
    const ids = en?.ids.filter((id) => index.initials.get(id) === qTokens[0]) ?? [];
    if (ids.length) return { type: 'match', ids, method: 'alias', corrected: false, key: en!.key };
  }
  if (numericQ) return { type: 'none' }; // never fuzzy-match numbers

  // 3 + 5. fuzzy (whole string) and token fuzzy (per word, any order)
  const budget = allowedEdits(qc.length);
  const fuzzy: Cand[] = [];
  if (budget > 0) {
    for (const en of index.entries) {
      if (en.numeric) continue;
      let d = Math.abs(en.compact.length - qc.length) <= budget ? damerauLevenshtein(qc, en.compact, budget) : budget + 1;
      if (d > budget && qTokens.length > 1) {
        const td = tokenDistance(qTokens, en.tokens);
        if (td <= budget) d = td;
      }
      if (d > budget) continue;
      const jw = jaroWinkler(qc, en.compact);
      for (const id of en.ids) fuzzy.push({ entry: en, id, dist: d, jw, fam: index.familiarity.get(id) ?? 0 });
    }
  }
  // 4. phonetic (needs ≥5 chars; first letter must agree; length roughly similar)
  if (qc.length >= 5) {
    const qp = phonetic(q);
    const phon: Cand[] = [];
    for (const en of index.entries) {
      if (!en.phon || en.compact[0] !== qc[0] || Math.abs(en.compact.length - qc.length) > 3) continue;
      if (en.tokens.length !== qTokens.length) continue;
      let d = Infinity;
      const codesQ = [qp.primary, qp.alternate];
      const codesE = [en.phon.primary, en.phon.alternate];
      for (const a of codesQ) for (const b of codesE) {
        if (!a || !b) continue;
        if (a === b) d = 0;
        else if (Math.min(a.length, b.length) >= 4) d = Math.min(d, damerauLevenshtein(a, b, 1));
      }
      if (d > 1) continue;
      const jw = jaroWinkler(qc, en.compact);
      if (jw < 0.75) continue;
      for (const id of en.ids) phon.push({ entry: en, id, dist: d, jw, fam: index.familiarity.get(id) ?? 0 });
    }
    // Sound-alikes compete with typos: they're ranked after any fuzzy hit at the same distance.
    for (const p of phon) fuzzy.push({ ...p, dist: p.dist + 0.5 });
  }
  const ranked = rank(fuzzy, index, q);
  if (!ranked.length) return { type: 'none' };
  const method: MatchMethod = Number.isInteger(ranked[0].dist) ? 'fuzzy' : 'phonetic';
  return decide(ranked, method, 0.02);
}
