'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { EntityKind } from '@/lib/data/types';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { recognise } from '@/lib/client/api';

export interface Wrong { id: number; text: string; sub?: string; tone: 'incorrect' | 'flag' }

/** Live "recognised" preview while typing: names only, never whether they fit. */
export function useNamePreview(kind: EntityKind | undefined, input: string, active: boolean): string | null {
  const [preview, setPreview] = useState<string | null>(null);
  const cache = useRef(new Map<string, string | null>());
  useEffect(() => {
    if (!active || !kind) { setPreview(null); return; }
    const q = input.trim();
    if (q.length < 3) { setPreview(null); return; }
    const k = `${kind}:${q.toLowerCase()}`;
    if (cache.current.has(k)) { setPreview(cache.current.get(k)!); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      recognise(kind, q, ctl.signal).then((r) => {
        const text = !r.names.length ? null : r.unsure ? `Close to ${r.names.join(' / ')}` : r.names.length === 1 ? `✓ ${r.names[0]}` : `${r.names.join(' / ')}${r.names.length >= 3 ? '…' : ''}`;
        cache.current.set(k, text);
        setPreview(text);
      }).catch(() => { /* preview is optional */ });
    }, 280);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [input, kind, active]);
  return preview;
}

/** The answer box, timer bar and feedback, shared by every mode. */
export default function AnswerForm({ value, onChange, onSubmit, busy, wrong, onClearFlag, left, seconds, preview, misses, inputRef, reduced, placeholder = 'Type your answer' }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean;
  wrong: Wrong | null; onClearFlag: () => void; left: number; seconds: number; preview: string | null; misses: number;
  inputRef: RefObject<HTMLInputElement | null>; reduced: boolean; placeholder?: string;
}) {
  return (
    <motion.form key="form" exit={{ opacity: 0, y: -16 }} onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="glass space-y-2 p-3 sm:p-4">
      <motion.div key={wrong?.id ?? 0} animate={wrong?.tone === 'incorrect' && !reduced ? { x: [0, -12, 10, -7, 4, 0] } : undefined} transition={{ duration: 0.4 }} className="relative flex gap-2">
        <div className="relative w-full">
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => { onChange(e.target.value.slice(0, MAX_INPUT_LENGTH)); if (wrong?.tone === 'flag') onClearFlag(); }}
            maxLength={MAX_INPUT_LENGTH}
            aria-label="Your answer"
            aria-describedby="answer-feedback"
            autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
            placeholder={placeholder}
            disabled={busy}
            className="answer h-14 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-xl font-semibold text-ink outline-none transition-colors focus:border-white/60 disabled:opacity-70"
          />
          {wrong?.tone === 'incorrect' && <motion.span key={wrong.id} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full ring-4 ring-[#ff2d3d]" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.9 }} />}
        </div>
        <button type="submit" className="btn btn-primary h-14 w-20 flex-none" disabled={busy}>{busy ? '…' : 'Go'}</button>
      </motion.div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className="h-full origin-left rounded-full" style={{ transform: `scaleX(${Math.max(0, left) / seconds})`, background: left <= 5 ? '#ff2d3d' : left <= 10 ? '#ffd60a' : '#22c55e', transition: 'transform 100ms linear' }} />
      </div>
      <div className="flex min-h-6 items-center justify-between gap-3 px-1 text-sm">
        <span className="truncate text-[#86efac]" aria-live="polite">{preview}</span>
        <span className="flex flex-none items-center gap-2">
          {misses > 0 && <span className="cond font-bold text-[#ff8a94]" aria-label={`${misses} incorrect guesses`}>{misses} wrong</span>}
          <span className={`num text-base ${left <= 5 ? 'text-[#ff8a94]' : 'text-mute'}`}>{Math.max(0, left).toFixed(1)}s</span>
        </span>
      </div>
      <div id="answer-feedback" role="status" aria-live="assertive">
        <AnimatePresence mode="popLayout">
          {wrong && (
            <motion.div key={wrong.id} initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 24 }}
              className={`rounded-xl px-4 py-2 text-center ${wrong.tone === 'flag' ? 'bg-[#ffd60a]/15' : 'bg-[#ff2d3d]/20'}`}>
              <p className="text-xl font-black italic">{wrong.text}</p>
              {wrong.sub && <p className="text-sm text-mute">{wrong.sub}</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.form>
  );
}
