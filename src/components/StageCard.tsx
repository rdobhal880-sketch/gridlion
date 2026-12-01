'use client';
import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { STALLED, lineFor, stageOf } from '@/lib/game/tiers.config';
import type { AnswerRecord } from '@/lib/client/progress';
import { fmtKm } from '@/lib/client/progress';
import StageIcon from './StageIcon';

/** Counts up from 0 to `to` (instantly when reduced). */
function useCount(to: number, ms: number, reduced: boolean, delay = 0) {
  const [n, setN] = useState(reduced ? to : 0);
  useEffect(() => {
    if (reduced) { setN(to); return; }
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, reduced, delay]);
  return n;
}

/** Team-radio strip: the race engineer talking to your driver. */
export function RadioLine({ text, to, teamColor, reduced }: { text: string; to: string; teamColor: string; reduced: boolean }) {
  return (
    <motion.div initial={reduced ? { opacity: 0 } : { opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduced ? 0 : 0.5 }}
      className="flex items-stretch overflow-hidden rounded-xl bg-[#0d0b26]/85 text-left text-white">
      <span className="w-1.5 flex-none" style={{ background: teamColor }} />
      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
        <span className="flex h-6 flex-none items-end gap-[3px]" aria-hidden="true">
          {[0.9, 0.5, 1, 0.7, 0.4].map((h, i) => <span key={i} className="radio-bar w-[3px] rounded-sm bg-white/80" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.11}s` }} />)}
        </span>
        <div className="min-w-0">
          <p className="cond text-xs font-semibold text-white/60">Team radio to {to}</p>
          <p className="line-clamp-2 text-sm font-semibold italic sm:text-base">“{text}”</p>
        </div>
      </div>
    </motion.div>
  );
}

/**
 * The verdict for one answer, laid out like the reference: stage icon, the stage in big type,
 * a Common → Rare bar, your answer, points and distance, and a line that changes every time.
 * No percentages, no other answers.
 */
export default function StageCard({ a, seed, totalMeters, radio, driverName, teamColor, onNext, last, reduced, extra, nextLabel }: {
  a: AnswerRecord; seed: string; totalMeters: number; radio: string; driverName: string; teamColor: string;
  onNext: () => void; last: boolean; reduced: boolean;
  /** Shown under the verdict (Unlimited: the question's Grand Slam answer). */
  extra?: ReactNode; nextLabel?: string;
}) {
  const st = a.status === 'ok' ? stageOf(a.tier) : null;
  const color = st?.color ?? STALLED.color;
  const name = st?.name ?? STALLED.name;
  const step = st?.step ?? 0;
  const line = lineFor(st?.lines ?? STALLED.lines, seed);
  const pts = useCount(a.points, 700, reduced, 450);
  const big = st && st.step >= 4;

  return (
    <motion.section aria-labelledby="stage-name" initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
      className="glass relative overflow-hidden px-5 pb-5 pt-6 text-center sm:px-8"
      style={{ borderColor: `${color}66`, boxShadow: big ? `0 0 0 1px ${color}55, 0 30px 80px -30px ${color}aa` : undefined }}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <motion.div className="mx-auto w-fit" initial={reduced ? false : { scale: 0, rotate: -25 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 14, delay: 0.05 }}>
        <StageIcon id={st?.id ?? 'none'} color={color} size={68} />
      </motion.div>
      <h2 id="stage-name" className="mt-1 text-balance text-[clamp(2rem,7vw,3.2rem)] font-black italic leading-none tracking-tight" style={{ color }}>
        {name}
      </h2>

      {/* Common → Rare: five segments, filled up to this stage */}
      <div className="mx-auto mt-4 flex max-w-xs items-center gap-2" role="img" aria-label={`Stage ${step} of 5, from common to legendary`}>
        <span className="cond text-sm font-semibold text-mute">Common</span>
        <span className="flex flex-1 gap-1">
          {[1, 2, 3, 4, 5].map((k) => (
            <motion.span key={k} className="h-2.5 flex-1 rounded-full" initial={{ background: 'rgba(245,243,255,0.14)' }}
              animate={{ background: k <= step ? color : 'rgba(245,243,255,0.14)' }} transition={{ delay: reduced ? 0 : 0.25 + k * 0.09, duration: 0.2 }} />
          ))}
        </span>
        <span className="cond text-sm font-semibold" style={{ color: '#d8b4fe' }}>Legendary</span>
      </div>

      <p className="mt-4 text-balance text-2xl font-bold leading-tight">
        {a.status === 'ok' ? <>“{a.name}”</> : <span className="text-mute">No answer in time</span>}
      </p>
      {a.corrected && a.input && <p className="text-sm text-mute">You typed “{a.input}”, close enough.</p>}
      <p className="cond mt-2 text-xl font-bold">
        <span style={{ color }}>+{pts} pts</span>
        <span className="text-mute"> · +{a.meters.toLocaleString('en-GB')} m · {fmtKm(totalMeters)} total</span>
      </p>
      <p className="mx-auto mt-1 max-w-md text-balance text-mute">{line}</p>

      {extra}
      <div className="mx-auto mt-4 max-w-md"><RadioLine text={radio} to={driverName} teamColor={teamColor} reduced={reduced} /></div>

      <button className="btn btn-primary mt-5 w-full text-xl sm:w-auto sm:min-w-[16rem]" onClick={onNext} autoFocus>
        {nextLabel ?? (last ? 'Take the chequered flag' : 'Next question')}
      </button>
      <p className="mt-2 hidden text-xs text-mute sm:block">or press Enter</p>
    </motion.section>
  );
}
