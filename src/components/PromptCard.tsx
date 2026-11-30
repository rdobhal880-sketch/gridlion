'use client';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useEffect, type ReactNode } from 'react';

/**
 * The prompt on a pit board: drops in on its pole and tilts gently with the mouse
 * (or the phone's gyro, where the browser allows it).
 */
export default function PromptCard({ index, total, difficulty, children, reduced }: { index: number; total: number; difficulty: string; children: ReactNode; reduced: boolean }) {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-1, 1], [5, -5]), { stiffness: 120, damping: 14 });
  const ry = useSpring(useTransform(mx, [-1, 1], [-7, 7]), { stiffness: 120, damping: 14 });

  useEffect(() => {
    if (reduced) return;
    const onMove = (e: PointerEvent) => { mx.set((e.clientX / innerWidth) * 2 - 1); my.set((e.clientY / innerHeight) * 2 - 1); };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      mx.set(Math.max(-1, Math.min(1, e.gamma / 30)));
      my.set(Math.max(-1, Math.min(1, (e.beta - 45) / 30)));
    };
    addEventListener('pointermove', onMove);
    addEventListener('deviceorientation', onTilt);
    return () => { removeEventListener('pointermove', onMove); removeEventListener('deviceorientation', onTilt); };
  }, [mx, my, reduced]);

  return (
    <div style={{ perspective: 900 }} className="relative">
      <motion.div
        key={index}
        initial={reduced ? { opacity: 0 } : { y: -70, opacity: 0, rotateZ: -3 }}
        animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1, rotateZ: 0 }}
        transition={reduced ? { duration: 0.2 } : { type: 'spring', stiffness: 260, damping: 18, mass: 0.9 }}
        style={reduced ? undefined : { rotateX: rx, rotateY: ry }}
        className="relative mx-auto w-full max-w-2xl"
      >
        {/* the pole */}
        <div className="absolute -top-8 left-1/2 h-8 w-2 -translate-x-1/2 rounded-t bg-gradient-to-b from-zinc-500 to-zinc-700" aria-hidden="true" />
        <div className="relative overflow-hidden rounded-2xl border-4 border-zinc-800 bg-[#111317] text-white shadow-[0_30px_60px_-25px_rgba(0,0,0,.9)] ring-1 ring-white/10">
          <div className="flex items-center justify-between bg-[#ff1e2d] px-4 py-1.5">
            <span className="label text-base text-white sm:text-lg">PROMPT {index + 1}/{total}</span>
            <span className="label text-sm uppercase text-white/85">{difficulty}</span>
          </div>
          <div className="px-5 py-6 sm:px-8 sm:py-9">{children}</div>
          {/* lap-board grid lines */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(0deg, #fff 1px, transparent 1px)', backgroundSize: '100% 28px' }} />
        </div>
      </motion.div>
    </div>
  );
}
