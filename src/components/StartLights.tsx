'use client';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { sfx } from '@/lib/client/audio';

/**
 * Five red lights come on one per second (with a tick), hold for a random 0.2–3 s, then go out.
 * (The hold is deliberately random — it's not game content, so Math.random is fine here.)
 */
export default function StartLights({ onDone, reduced }: { onDone: () => void; reduced: boolean }) {
  const [lit, setLit] = useState(0);
  const [out, setOut] = useState(false);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const step = reduced ? 250 : 800;
    for (let i = 1; i <= 5; i++) timers.push(setTimeout(() => { setLit(i); sfx.lightOn(); }, i * step));
    const hold = reduced ? 200 : 200 + Math.random() * 2800;
    timers.push(setTimeout(() => { setOut(true); sfx.lightsOut(); }, 5 * step + hold));
    timers.push(setTimeout(onDone, 5 * step + hold + (reduced ? 150 : 650)));
    return () => timers.forEach(clearTimeout);
  }, [onDone, reduced]);

  return (
    <div className="glass flex flex-col items-center gap-5 px-4 py-8" role="status" aria-live="polite">
      <div className="flex gap-2 rounded-2xl bg-[#0b0a18]/90 p-3 shadow-2xl ring-1 ring-white/10 sm:gap-3 sm:p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-xl bg-[#17152e] p-2">
            {[0, 1].map((row) => (
              <motion.div
                key={row}
                className="h-9 w-9 rounded-full sm:h-12 sm:w-12"
                animate={{ opacity: !out && lit > i ? 1 : 0.12, scale: !out && lit > i && !reduced ? [1.12, 1] : 1 }}
                transition={{ duration: 0.12 }}
                style={{ background: 'radial-gradient(circle at 35% 35%, #ff6b74, #ff1e2d 45%, #7a0a12)', boxShadow: !out && lit > i ? '0 0 26px 6px rgba(255,30,45,.55)' : 'none' }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="text-2xl font-black italic">{out ? 'Lights out and away we go' : lit < 5 ? 'Get ready' : 'Hold…'}</p>
    </div>
  );
}
