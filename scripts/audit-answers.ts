/**
 * Completeness audit: for every question in the live daily pools, typing ANY valid answer's
 * full name must be accepted outright. Drivers are also checked by surname alone, which may
 * instead ask for the full name when namesakes share it. Prints every failure.
 *
 *   npx tsx scripts/audit-answers.ts
 */
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { resolvePrompt } from '../src/lib/game/prompts/templates';
import { buildContext, evaluateTyped } from '../src/lib/game/evaluate';
import type { DailyPoolItem } from '../src/lib/daily/types';
import type { Driver } from '../src/lib/data/types';
import deny from '../data/manual/denylist.json';
import normal from '../data/generated/daily-pool-normal-v2.json';
import niche from '../data/generated/daily-pool-niche-v2.json';

const db = loadDatabaseNode();
/** Full names must be accepted outright; a surname or nickname may instead ask for the full name. */
const accepts = (o: ReturnType<typeof evaluateTyped>, id: string, fullName: boolean) =>
  (o.status === 'ok' && o.entityId === id) || (!fullName && o.status === 'ambiguous' && o.why === 'namesakes');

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
      const o = evaluateTyped(input, ctx);
      // Typing exactly another valid answer's own name selects that answer (by design).
      if (o.status === 'ok' && o.entityId !== id && db.get(ctx.prompt.kind, o.entityId)!.name.toLowerCase() === input.toLowerCase()) continue;
      if (!accepts(o, id, input === e.name)) failures.push(`${item.text} | "${input}" → ${o.status}${'name' in o ? ` (${o.name})` : ''} | expected ${id}`);
    }
  }
}
console.log(`Checked ${checks} answer spellings across ${normal.length + niche.length} questions: ${failures.length} not accepted.`);
const uniq = [...new Set(failures.map((f) => f.split(' | ')[1] + ' | ' + f.split(' | ')[2]))];
console.log(uniq.slice(0, 60).join('\n'));
if (process.argv.includes('--strict') && failures.length) process.exit(1);
