'use client';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';

/** The question, as a broadcast graphic over the circuit. */
export default function PromptCard({ index, total, difficulty, children, reduced, compact = false, endless = false }: {
  index: number; total: number; difficulty: string; children: ReactNode; reduced: boolean; compact?: boolean;
  /** Unlimited: no "of N". */
  endless?: boolean;
}) {
  return (
    <motion.div
      key={index}
      initial={reduced ? { opacity: 0 } : { opacity: 0, x: -40, skewX: -6 }}
      animate={{ opacity: 1, x: 0, skewX: 0 }}
      transition={reduced ? { duration: 0.2 } : { type: 'spring', stiffness: 300, damping: 26 }}
      className="glass relative overflow-hidden"
    >
      <span aria-hidden="true" className="kerb absolute inset-y-0 left-0 w-1.5" />
      <div className={compact ? 'px-5 py-3 sm:px-7' : 'px-5 py-5 sm:px-8 sm:py-7'}>
        <p className="cond flex items-center gap-2 text-sm font-semibold text-mute">
          <span>Question {index + 1}{endless ? '' : ` of ${total}`}</span>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-mute" />
          <span>{difficulty}</span>
        </p>
        <div className={compact ? 'mt-1' : 'mt-2'}>{children}</div>
      </div>
    </motion.div>
  );
}
