/**
 * UNLIMITED prompt generator: TEMPLATES × SLOTS, never repeating for a player.
 *
 * - Every prompt is computed from the database (8–2,000 valid answers, checked).
 * - `seen` holds hashes of every prompt this player has been shown (persisted by the caller:
 *   localStorage + account sync). A prompt whose hash is in `seen` is regenerated.
 * - Difficulty ramps: prompts 1–5 use broad (level 1) templates; then constraints stack.
 */
import type { F1DB } from '../data/db';
import { TEMPLATES, promptKey, resolvePrompt, type Params, type ResolvedPrompt, type Template } from '../game/prompts/templates';
import { hashHex, rngFromString } from '../rng/seed';

export const MIN_POOL = 8;
export const MAX_POOL = 2000;

const slotCache = new WeakMap<F1DB, Map<string, Params[]>>();
function slotsFor(db: F1DB, t: Template): Params[] {
  let m = slotCache.get(db);
  if (!m) slotCache.set(db, (m = new Map()));
  let s = m.get(t.id);
  if (!s) m.set(t.id, (s = t.slots(db)));
  return s;
}

/** Total number of distinct prompts the templates can produce. */
export const totalPromptCount = (db: F1DB) => TEMPLATES.reduce((n, t) => n + slotsFor(db, t).length, 0);

export const promptHash = (key: string) => hashHex(`gridlion-prompt:${key}`);

/** Template levels allowed at a given position in the run (0-based). */
export function levelsFor(n: number): (1 | 2 | 3)[] {
  if (n < 5) return [1];
  if (n < 15) return [1, 2];
  return [2, 3];
}

export class UnlimitedGenerator {
  private rng: () => number;
  private count = 0;

  constructor(private db: F1DB, private seen: Set<string> = new Set(), seed = `${Date.now()}`) {
    this.rng = rngFromString(`gridlion-unlimited-${seed}`);
  }

  get shown() { return this.count; }

  next(): ResolvedPrompt {
    const levels = levelsFor(this.count);
    for (let attempt = 0; attempt < 400; attempt++) {
      // Widen the level band if the player has exhausted it.
      const allowed = attempt < 300 ? levels : [1, 2, 3];
      const eligible = TEMPLATES.filter((t) => allowed.includes(t.level) && slotsFor(this.db, t).length);
      // Weight by sqrt(slot count): big templates appear more, but small ones still show up.
      const weights = eligible.map((t) => Math.sqrt(slotsFor(this.db, t).length));
      let r = this.rng() * weights.reduce((a, b) => a + b, 0);
      let t = eligible[0];
      for (let i = 0; i < eligible.length; i++) { r -= weights[i]; if (r <= 0) { t = eligible[i]; break; } }
      const slots = slotsFor(this.db, t);
      const p = slots[Math.floor(this.rng() * slots.length)];
      const key = promptKey({ t: t.id, p });
      const h = promptHash(key);
      if (this.seen.has(h)) continue;
      const rp = resolvePrompt({ t: t.id, p }, this.db);
      if (rp.pool.size < MIN_POOL || rp.pool.size > MAX_POOL) { this.seen.add(h); continue; }
      this.seen.add(h);
      this.count++;
      return rp;
    }
    throw new Error('Unlimited: no unseen prompts left');
  }
}
