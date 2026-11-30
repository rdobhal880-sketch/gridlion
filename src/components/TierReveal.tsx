'use client';
import { motion } from 'motion/react';
import type { AnswerRecord } from '@/lib/client/progress';
import CarSvg from './CarSvg';
import TierBadge, { tierDef } from './TierBadge';

const metal = ['linear-gradient(180deg,#e8e8e8,#9a9a9a)', 'linear-gradient(180deg,#ffe27a,#c99a1b)', 'linear-gradient(180deg,#f0b27a,#9c5a2a)'];

/** The stage animation for each tier. Only transform/opacity are animated. */
function Stage({ a, reduced }: { a: AnswerRecord; reduced: boolean }) {
  const t = tierDef(a.tier);
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.25 } };
  if (reduced) {
    return (
      <motion.div {...fade} className="flex h-full items-center justify-center">
        <span className="label text-4xl" style={{ color: t?.color ?? '#8d929a' }}>{t ? `${t.icon} ${t.name.toUpperCase()}` : 'DNF'}</span>
      </motion.div>
    );
  }
  switch (a.tier) {
    case 'grandstand':
      return (
        <div className="flex h-full items-end justify-center gap-1.5 pb-6">
          {Array.from({ length: 14 }, (_, i) => (
            <motion.div key={i} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.03 }} className="flex flex-col items-center">
              <div className="h-5 w-7 origin-left rounded-sm" style={{ background: i % 3 ? '#9aa0a6' : '#d0d3d6', animation: `flagwave ${0.6 + (i % 4) * 0.1}s ease-in-out ${i * 0.05}s infinite` }} />
              <div className="h-10 w-0.5 bg-zinc-500" />
            </motion.div>
          ))}
        </div>
      );
    case 'midfield':
    case 'points':
      return (
        <div className="flex h-full items-center justify-center">
          <motion.div initial={{ y: 70, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            className="tower-row w-full max-w-md overflow-hidden rounded-lg bg-black/70 px-3 py-2 text-white ring-1 ring-white/10">
            <span className="num text-xl font-bold">P{Math.max(1, Math.round((a.pct ?? 0) / 5))}</span>
            <span className="flex items-center gap-2 truncate"><span className="h-6 w-1.5 rounded" style={{ background: t!.color }} /><span className="label truncate text-xl">{a.name?.toUpperCase()}</span></span>
            <span className="num font-bold" style={{ color: t!.color }}>+{a.speed}</span>
          </motion.div>
        </div>
      );
    case 'podium':
      return (
        <div className="flex h-full items-end justify-center gap-2 pb-2">
          {[1, 0, 2].map((pos, i) => (
            <motion.div key={pos} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.1 + i * 0.12, type: 'spring', stiffness: 180, damping: 16 }}
              className="shimmer relative flex w-20 origin-bottom items-start justify-center overflow-hidden rounded-t-md pt-2 sm:w-24"
              style={{ height: [110, 140, 90][pos === 0 ? 1 : pos === 1 ? 0 : 2], background: metal[pos] }}>
              <span className="num text-2xl font-extrabold text-black/70">{pos + 1}</span>
            </motion.div>
          ))}
        </div>
      );
    case 'pole':
      return (
        <div className="relative flex h-full items-center justify-center overflow-hidden">
          <motion.div className="absolute inset-y-8 left-0 right-0 bg-[#ffd400]" initial={{ opacity: 0, scaleX: 0.2 }} animate={{ opacity: [0, 1, 0.35, 1], scaleX: 1 }} transition={{ duration: 0.7 }} />
          <motion.span initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25, type: 'spring', stiffness: 300, damping: 15 }}
            className="num relative text-6xl font-extrabold text-black">P1</motion.span>
        </div>
      );
    case 'parcferme':
      return (
        <div className="relative h-full overflow-hidden rounded-lg bg-[#0a1640]">
          <motion.div className="absolute inset-0 flex flex-col" initial={{ y: '-100%' }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
            {Array.from({ length: 9 }, (_, i) => <div key={i} className="flex-1 border-b-2 border-[#0b1a55] bg-gradient-to-b from-[#2a5bff] to-[#1f45c9]" />)}
          </motion.div>
          <motion.div className="absolute inset-0 flex items-center justify-center" initial={{ scale: 2.5, opacity: 0, rotate: -12 }} animate={{ scale: 1, opacity: 1, rotate: -6 }} transition={{ delay: 0.45, type: 'spring', stiffness: 300, damping: 14 }}>
            <span className="label rounded-md border-4 border-white px-4 py-1 text-3xl text-white">🔒 SEALED</span>
          </motion.div>
        </div>
      );
    case 'backmarker':
      return (
        <div className="relative h-full overflow-hidden rounded-lg bg-[#2b1a10]">
          <motion.div className="absolute inset-0 bg-[#f1d9a8]" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.6 }} />
          <div className="grain" />
          <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 80px 30px rgba(0,0,0,.75)' }} />
          <motion.div className="absolute inset-0 flex flex-col items-center justify-center text-[#f1d9a8]" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 }}>
            <span className="label text-sm tracking-[0.3em]">ARCHIVE REEL · {a.name?.toUpperCase()}</span>
            <span className="label text-4xl" style={{ color: '#ff5a5f' }}>🎞 BACKMARKER LEGEND</span>
          </motion.div>
        </div>
      );
    case 'purple':
      return (
        <div className="relative h-full overflow-hidden rounded-lg">
          <motion.div className="absolute inset-0 bg-[#a020f0]" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.85, 0.35] }} transition={{ duration: 0.9 }} />
          {[0, 1, 2, 3].map((k) => (
            <motion.div key={k} className="absolute bottom-6 left-0 w-56" initial={{ x: '-120%' }} animate={{ x: '160vw' }} transition={{ duration: 0.75, delay: 0.15 + k * 0.025, ease: 'easeIn' }} style={{ opacity: 1 - k * 0.28 }}>
              <CarSvg color="#a020f0" number={1} />
            </motion.div>
          ))}
          <motion.div className="absolute inset-x-0 top-6 flex justify-center" initial={{ x: '-100%' }} animate={{ x: 0 }} transition={{ delay: 0.55, type: 'spring', stiffness: 220, damping: 20 }}>
            <span className="label rounded-md bg-black/80 px-5 py-1 text-4xl text-[#d8a6ff] ring-2 ring-[#a020f0]">⏱ FASTEST LAP</span>
          </motion.div>
        </div>
      );
    default: // DNF / timeout
      return (
        <motion.div className="relative flex h-full items-end justify-center pb-4" initial={{ x: 0 }} animate={{ x: [0, -8, 7, -5, 3, 0] }} transition={{ duration: 0.45 }}>
          <div className="w-56 opacity-80"><CarSvg color="#5b616b" number="—" /></div>
          <span className="label absolute top-6 text-5xl text-zinc-300">{a.status === 'timeout' ? 'OUT OF TIME' : 'DNF'}</span>
        </motion.div>
      );
  }
}

export default function TierReveal({ a, reduced }: { a: AnswerRecord; reduced: boolean }) {
  const t = tierDef(a.tier);
  return (
    <div className="space-y-4">
      <div className="h-48 sm:h-56"><Stage a={a} reduced={reduced} /></div>
      {a.badges?.includes('undercut') && !reduced && (
        <div className="relative h-14 overflow-hidden rounded-lg bg-black/40" aria-hidden="true">
          <motion.div className="absolute bottom-1 w-28" initial={{ x: '10%' }} animate={{ x: '60%' }} transition={{ duration: 1.6 }}><CarSvg color="#ff1e2d" /></motion.div>
          <motion.div className="absolute bottom-1 w-28" initial={{ x: '-120%' }} animate={{ x: '420%' }} transition={{ duration: 1.6, ease: 'easeOut' }}><CarSvg color="#ffffff" ghost /></motion.div>
        </div>
      )}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 0.5 }} className="space-y-2 text-center">
        {a.status === 'ok' ? (
          <p className="text-2xl font-bold sm:text-3xl">
            {a.corrected && <><s className="text-mute decoration-red-500">{a.input}</s><span className="px-2 text-mute">→</span></>}
            {a.name} <span className="text-[#22d36b]" aria-label="accepted">✓</span>
          </p>
        ) : (
          <p className="text-xl font-semibold sm:text-2xl">{a.input ? <>“{a.input}” </> : null}<span className="text-zinc-400">· {a.status === 'timeout' ? 'no answer in time' : 'not valid here'}</span></p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <TierBadge tier={a.tier} />
          <span className="num text-xl font-extrabold" style={{ color: t?.color ?? '#8d929a' }}>+{a.speed} km/h</span>
          {a.badges?.includes('undercut') && <span className="label rounded-md bg-white/10 px-2 py-0.5 text-sm">👻 UNDERCUT FAILED · everyone thought of that one</span>}
          {a.badges?.includes('world-champion') && <span className="label rounded-md bg-white/10 px-2 py-0.5 text-sm">🏆 SAME AS THE WORLD CHAMPION · the most common answer</span>}
        </div>
        {a.reason && <p className="mx-auto max-w-xl text-mute">{a.reason}</p>}
      </motion.div>
    </div>
  );
}
