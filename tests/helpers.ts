import { loadDatabaseNode } from '../src/lib/data/load-node';
import { resolvePrompt, type Params } from '../src/lib/game/prompts/templates';
import { buildContext, evaluateInput, type Outcome } from '../src/lib/game/evaluate';
import deny from '../data/manual/denylist.json';

export const db = loadDatabaseNode();

/** Evaluate `input` against prompt template `t` with params `p`. */
export function play(t: string, p: Params, input: string, gemId: string | null = null, used?: Set<string>): Outcome {
  const ctx = buildContext(db, resolvePrompt({ t, p }, db), gemId, deny.pairs);
  return evaluateInput(input, ctx, used);
}

export const okId = (o: Outcome) => (o.status === 'ok' ? o.entityId : `${o.status}${'reason' in o ? `: ${o.reason}` : ''}`);
