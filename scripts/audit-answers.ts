/**
 * Completeness audit: for every question in the live daily pools, typing ANY valid answer's
 * name must be accepted (directly or via the "Which one?" picker). Drivers are also checked by
 * surname alone. Prints every failure.
 *
 *   npx tsx scripts/audit-answers.ts
 */
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { resolvePrompt } from '../src/lib/game/prompts/templates';
import { buildContext, evaluateInput } from '../src/lib/game/evaluate';
import type { DailyPoolItem } from '../src/lib/daily/types';
import type { Driver } from '../src/lib/data/types';
import deny from '../data/manual/denylist.json';
import normal from '../data/generated/daily-pool-normal-v2.json';
import niche from '../data/generated/daily-pool-niche-v2.json';

const db = loadDatabaseNode();
const accepts = (o: ReturnType<typeof evaluateInput>, id: string) =>
  (o.status === 'ok' && o.entityId === id) || (o.status === 'pick' && o.candidates.some((c) => c.id === id));

let checks = 0;
const failures: string[] = [];
for (const item of [...(normal as unknown as DailyPoolItem[]), ...(niche as unknown as DailyPoolItem[])]) {
  const ctx = buildContext(db, resolvePrompt(item.spec, db), item.gem.id, deny.pairs);
  for (const id of ctx.prompt.pool) {
    const e = db.get(ctx.prompt.kind, id)!;
    const inputs = [e.name];
    if (e.kind === 'driver') inputs.push((e as Driver).last);
    // --aliases: also every nickname / alternative name (car numbers only for drivers).
    if (process.argv.includes('--aliases')) inputs.push(...e.aliases.filter((a) => e.kind === 'driver' || !/^\d+$/.test(a)));
    for (const input of inputs) {
      if (input.length > 60) continue; // longer than the answer box allows
      checks++;
      const o = evaluateInput(input, ctx);
      // Typing exactly another valid answer's own name selects that answer (by design).
      if (o.status === 'ok' && o.entityId !== id && db.get(ctx.prompt.kind, o.entityId)!.name.toLowerCase() === input.toLowerCase()) continue;
      if (!accepts(o, id)) failures.push(`${item.text} | "${input}" → ${o.status}${'name' in o ? ` (${o.name})` : ''}${o.status === 'pick' ? ` [${o.candidates.map((c) => c.id).join(',')}]` : ''} | expected ${id}`);
    }
  }
}
console.log(`Checked ${checks} answer spellings across ${normal.length + niche.length} questions: ${failures.length} not accepted.`);
const uniq = [...new Set(failures.map((f) => f.split(' | ')[1] + ' | ' + f.split(' | ')[2]))];
console.log(uniq.slice(0, 60).join('\n'));
if (process.argv.includes('--strict') && failures.length) process.exit(1);
