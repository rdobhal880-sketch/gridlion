'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { PACKS, PACK_SIZE } from '@/lib/packs';
import { packAnswer, packNext, packReveal } from '@/lib/client/api';
import { unlockAudio } from '@/lib/client/audio';
import { useGarage } from '@/lib/client/garage';
import { useReducedMotion } from '@/lib/client/settings';
import { scene } from '@/lib/client/scene';
import GarageSetup from './GarageSetup';
import { loadRun, UnlimitedRun, type RunSource } from './Unlimited';

/** Themed packs: free sets of ten questions on one subject, as many times as you like. */
export default function Packs({ id, go }: { id: string | null; go: (hash: string) => void }) {
  const reduced = useReducedMotion();
  const garage = useGarage((s) => s.garage);
  const garageReady = useGarage((s) => s.hydrated);
  const pack = PACKS.find((p) => p.id === id);
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => {
    if (pack) return;
    scene.cruise();
    setBest(Object.fromEntries(PACKS.map((p) => [p.id, loadRun(`pack-${p.id}`).best])));
  }, [pack]);

  if (pack) {
    if (!garageReady) return null;
    if (!garage) return <GarageSetup reduced={reduced} onDone={() => undefined} onCancel={() => go('packs')} />;
    const source: RunSource = {
      id: `pack-${pack.id}`, title: pack.title, badge: 'Themed pack', color: pack.color, count: PACK_SIZE,
      next: (n) => packNext({ pack: pack.id, n }),
      answer: (qid, input) => packAnswer({ qid, input }),
      reveal: (qid) => packReveal({ qid }),
    };
    return <UnlimitedRun key={pack.id} mode={pack.from} source={source} switchLabel="Other packs" onSwitch={() => go('packs')} onExit={() => go('')} onExpired={() => go('packs')} />;
  }

  return (
    <div className="relative z-10 mx-auto max-w-4xl px-4 pb-[38vh] pt-2">
      <h1 className="text-[clamp(2.6rem,8vw,4.6rem)] font-black italic leading-[0.9]">Themed packs</h1>
      <p className="mt-3 max-w-xl text-xl leading-snug">Ten questions on one subject. Free, and you can race each one as often as you like.</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {PACKS.map((p, i) => (
          <motion.li key={p.id} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : i * 0.03 }}>
            <button onClick={() => { unlockAudio(); go(`pack-${p.id}`); }} className="glass relative flex h-full w-full flex-col gap-1 overflow-hidden p-4 pl-6 text-left transition-colors hover:bg-white/[0.04]">
              <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: p.color }} />
              <span className="text-2xl font-black italic leading-none">{p.title}</span>
              <span className="text-mute">{p.desc}</span>
              <span className="cond mt-1 text-sm font-bold" style={{ color: p.color }}>{best[p.id] ? `Your best: ${best[p.id]} pts` : `${PACK_SIZE} questions${p.from === 'niche' ? ' · Niche' : ''}`}</span>
            </button>
          </motion.li>
        ))}
      </ul>
      <button className="btn btn-ghost mt-4" onClick={() => go('')}>Back to the menu</button>
    </div>
  );
}
