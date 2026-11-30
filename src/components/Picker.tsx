'use client';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { PickCandidate } from '@/lib/game/evaluate';

/** "Which one?" pit board. The clock is paused while it's open. Number keys pick, Esc cancels. */
export default function Picker({ reason, candidates, onPick, onCancel, reduced }: { reason: string; candidates: PickCandidate[]; onPick: (id: string) => void; onCancel: () => void; reduced: boolean }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      const n = Number(e.key);
      if (n >= 1 && n <= candidates.length) onPick(candidates[n - 1].id);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [candidates, onPick, onCancel]);

  return (
    <motion.div role="dialog" aria-modal="true" aria-labelledby="picker-title"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20, rotateX: -30 }} animate={{ opacity: 1, y: 0, rotateX: 0 }}
      className="rounded-2xl border-4 border-[#ffd400] bg-[#15171b] p-4 text-white shadow-2xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id="picker-title" className="label text-2xl text-[#ffd400]">WHICH ONE?</h3>
        <span className="label text-xs text-zinc-400">CLOCK PAUSED</span>
      </div>
      <p className="mb-3 text-sm text-zinc-300">{reason}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {candidates.map((c, i) => (
          <button key={c.id} ref={i === 0 ? first : undefined} onClick={() => onPick(c.id)}
            className="flex min-h-[52px] items-center gap-3 rounded-lg bg-white/5 px-3 py-2 text-left ring-1 ring-white/10 transition hover:bg-white/10">
            <span className="num flex h-7 w-7 flex-none items-center justify-center rounded bg-[#ffd400] text-sm font-bold text-black">{i + 1}</span>
            <span className="min-w-0">
              <span className="block truncate text-lg font-bold">{c.name}</span>
              <span className="block truncate text-xs text-zinc-400">{c.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <button onClick={onCancel} className="btn btn-ghost mt-3 w-full !text-base">Type something else (Esc)</button>
    </motion.div>
  );
}
