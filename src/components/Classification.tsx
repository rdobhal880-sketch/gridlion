'use client';
import { useMemo, useState } from 'react';
import type { PromptContext } from '@/lib/game/evaluate';
import { tierFor } from '@/lib/game/scoring';
import { PURPLE_LAP } from '@/lib/game/tiers.config';

/**
 * "Results classification" after each prompt: every valid answer with the share of players who
 * pick it (estimated until live player data exists), your answer highlighted, the gem in purple.
 */
export default function Classification({ ctx, yourId }: { ctx: PromptContext; yourId?: string }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => ctx.score.order.map((id, i) => {
    const e = ctx.db.get(ctx.prompt.kind, id)!;
    const pct = ctx.score.pct.get(id) ?? 0;
    const tier = id === ctx.gemId ? PURPLE_LAP : tierFor(pct);
    return { id, pos: i + 1, name: e.name, share: ctx.score.share.get(id) ?? 0, tier };
  }), [ctx]);
  const LIMIT = 15;
  const visible = all ? rows : rows.filter((r, i) => i < LIMIT || r.id === yourId || r.id === ctx.gemId);
  const max = rows[0]?.share || 1;

  return (
    <section aria-label="Results classification" className="panel p-3 sm:p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="label text-lg">CLASSIFICATION <span className="text-mute">· {rows.length} valid answers</span></h3>
        <span className="text-xs text-mute">{ctx.score.observed ? '% of players' : 'est. % of players'}</span>
      </div>
      <ol className="max-h-80 space-y-1 overflow-y-auto pr-1">
        {visible.map((r, i) => {
          const gap = i > 0 && visible[i - 1].pos !== r.pos - 1;
          const you = r.id === yourId;
          const gem = r.id === ctx.gemId;
          return (
            <li key={r.id}>
              {gap && <div className="py-0.5 text-center text-xs text-mute">⋯</div>}
              <div className={`tower-row rounded-md px-2 py-1 ${you ? 'bg-[#ff1e2d]/20 ring-1 ring-[#ff1e2d]' : gem ? 'bg-[#a020f0]/20 ring-1 ring-[#a020f0]' : 'bg-ink/[0.03]'}`}>
                <span className="num text-sm text-mute">{r.pos}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-4 w-1 flex-none rounded" style={{ background: r.tier.color }} title={r.tier.name} />
                  <span className="truncate font-semibold">{r.name}</span>
                  {you && <span className="label flex-none text-xs text-[#ff6b74]">YOU</span>}
                  {gem && <span className="label flex-none text-xs text-[#d8a6ff]">⏱ PURPLE LAP</span>}
                </span>
                <span className="flex items-center gap-2">
                  <span className="hidden h-1.5 w-16 overflow-hidden rounded bg-ink/10 sm:block" aria-hidden="true">
                    <span className="block h-full rounded bg-ink/60" style={{ width: `${(r.share / max) * 100}%` }} />
                  </span>
                  <span className="num w-14 text-right text-sm">{(r.share * 100).toFixed(r.share < 0.001 ? 2 : 1)}%</span>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length > visible.length && (
        <button className="btn btn-ghost mt-2 w-full !text-base" onClick={() => setAll(true)}>Show all {rows.length}</button>
      )}
    </section>
  );
}
