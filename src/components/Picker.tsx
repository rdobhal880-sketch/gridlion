'use client';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
interface PickCandidate { id: string; name: string; hint: string }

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
      className="glass p-4" style={{ borderColor: '#ffd60a88' }}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id="picker-title" className="text-2xl font-black italic text-[#ffd60a]">Which one?</h3>
        <span className="cond text-sm text-mute">Clock paused</span>
      </div>
      <p className="mb-3 text-sm text-mute">{reason}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {candidates.map((c, i) => (
          <button key={c.id} ref={i === 0 ? first : undefined} onClick={() => onPick(c.id)}
            className="flex min-h-[52px] items-center gap-3 rounded-xl bg-white/5 px-3 py-2 text-left ring-1 ring-white/10 transition hover:bg-white/10">
            <span className="num flex h-7 w-7 flex-none items-center justify-center rounded-md bg-[#ffd60a] text-sm text-[#141233]">{i + 1}</span>
            <span className="min-w-0">
              <span className="block truncate text-lg font-bold">{c.name}</span>
              <span className="block truncate text-xs text-mute">{c.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <button onClick={onCancel} className="btn btn-ghost mt-3 w-full !text-base">Type something else (Esc)</button>
    </motion.div>
  );
}
