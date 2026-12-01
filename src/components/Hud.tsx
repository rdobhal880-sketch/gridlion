'use client';
import { motion } from 'motion/react';
import type { Mode } from '@/lib/daily/types';
import { STALLED, stageOf } from '@/lib/game/tiers.config';
import type { AnswerRecord } from '@/lib/client/progress';

/**
 * Timing strip: Grand Prix number and mode, the seven questions as sectors (coloured by the
 * stage you reached), distance driven and points.
 */
export default function Hud({ gp, mode, archive, answers, current, total, meters, points, reduced }: {
  gp: number; mode: Mode; archive: boolean; answers: AnswerRecord[]; current: number; total: number; meters: number; points: number; reduced: boolean;
}) {
  return (
    <div className="glass flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
      <div className="flex items-baseline gap-2">
        <span className="cond text-2xl font-extrabold italic leading-none">GP {gp}</span>
        <span className={`cond rounded px-1.5 text-sm font-bold ${mode === 'niche' ? 'bg-[#a855f7] text-white' : 'bg-ink text-bg'}`}>{mode === 'niche' ? 'Niche' : 'Normal'}</span>
        {archive && <span className="cond text-sm text-mute">Archive</span>}
      </div>
      <ol className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1" aria-label={`Question ${Math.min(current + 1, total)} of ${total}`}>
        {Array.from({ length: total }, (_, i) => {
          const a = answers[i];
          const st = a ? (a.status === 'ok' ? stageOf(a.tier) : null) : null;
          const color = a ? st?.color ?? STALLED.color : undefined;
          const now = i === current && !a;
          return (
            <li key={i} className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/10" aria-label={a ? `Question ${i + 1}: ${st?.name ?? STALLED.name}` : now ? `Question ${i + 1}: now` : `Question ${i + 1}`}>
              {color && <motion.span className="absolute inset-0 rounded-full" style={{ background: color, transformOrigin: 'left' }} initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5 }} />}
              {now && <motion.span className="absolute inset-0 rounded-full bg-white/70" animate={reduced ? undefined : { opacity: [0.25, 0.9, 0.25] }} transition={{ duration: 1.6, repeat: Infinity }} />}
            </li>
          );
        })}
      </ol>
      <dl className="ml-auto flex items-baseline gap-4 sm:ml-0">
        <div className="text-right"><dt className="sr-only">Distance</dt><dd className="num text-2xl leading-none">{(meters / 1000).toFixed(2)}<span className="ml-0.5 text-sm text-mute">km</span></dd></div>
        <div className="text-right"><dt className="sr-only">Points</dt><dd className="num text-2xl leading-none">{points}<span className="ml-0.5 text-sm text-mute">pts</span></dd></div>
      </dl>
    </div>
  );
}
