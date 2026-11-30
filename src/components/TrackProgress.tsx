'use client';
import { motion } from 'motion/react';
import type { AnswerRecord } from '@/lib/client/progress';
import CarSvg from './CarSvg';
import { tierDef } from './TierBadge';

/** A 7-sector lap: each sector lights up in its tier colour; the car drives to the current sector. */
export default function TrackProgress({ answers, current, total, reduced }: { answers: AnswerRecord[]; current: number; total: number; reduced: boolean }) {
  const pos = Math.min(current, total) / total;
  return (
    <div className="relative overflow-hidden pt-7 pr-2" aria-label={`Sector ${Math.min(current + 1, total)} of ${total}`}>
      {/* The moving layer is (track width − car width) wide, so x: N% lands the car exactly. Transform only. */}
      <motion.div className="absolute left-0 top-0" style={{ width: 'calc(100% - 56px)' }} initial={false} animate={{ x: `${pos * 100}%` }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 60, damping: 14 }} aria-hidden="true">
        <div className="w-14"><CarSvg color="#ff1e2d" /></div>
      </motion.div>
      <ol className="flex gap-1">
        {Array.from({ length: total }, (_, i) => {
          const a = answers[i];
          const t = a ? tierDef(a.tier) : null;
          return (
            <li key={i} className="relative h-2.5 flex-1 overflow-hidden rounded-sm bg-line" title={a ? `${i + 1}: ${t?.name ?? "Time's up"}` : `Prompt ${i + 1}`}>
              <motion.span className="absolute inset-0 origin-left" initial={false}
                animate={{ scaleX: a ? 1 : 0, opacity: a ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.5 }}
                style={{ background: a ? t?.color ?? '#5b616b' : 'transparent' }} />
              {!a && i === current && <span className="absolute inset-0 bg-[#ff1e2d]" style={{ animation: 'blink 1.2s infinite' }} />}
            </li>
          );
        })}
      </ol>
      {/* chequered finish line */}
      <div className="absolute right-0 top-6 grid h-4 w-2 grid-cols-2" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => <span key={i} style={{ background: (i + Math.floor(i / 2)) % 2 ? '#0b0d10' : '#f2f2f2' }} />)}
      </div>
    </div>
  );
}
