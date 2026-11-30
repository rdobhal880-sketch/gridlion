'use client';
import { AnimatePresence, motion } from 'motion/react';
import type { AnswerRecord } from '@/lib/client/progress';
import { TIERS, PURPLE_LAP } from '@/lib/game/tiers.config';
import CarSvg from './CarSvg';
import TierBadge, { tierDef } from './TierBadge';

const metal = ['linear-gradient(180deg,#e8e8e8,#9a9a9a)', 'linear-gradient(180deg,#ffe27a,#c99a1b)', 'linear-gradient(180deg,#f0b27a,#9c5a2a)'];

/** The banner animation for each tier. Only transform/opacity are animated. */
export function Stage({ a, reduced }: { a: AnswerRecord; reduced: boolean }) {
  const t = tierDef(a.tier);
  if (reduced) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-full items-center justify-center">
        <span className="label text-4xl" style={{ color: t?.color ?? '#8d929a' }}>{t ? `${t.icon} ${t.name.toUpperCase()}` : "TIME'S UP"}</span>
      </motion.div>
    );
  }
  switch (a.tier) {
    case 'grandstand':
    case 'fanzone':
      return (
        <div className="relative flex h-full items-end justify-center gap-1.5 overflow-hidden pb-4">
          {Array.from({ length: 16 }, (_, i) => (
            <motion.div key={i} initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.025 }} className="flex flex-col items-center">
              <div className="h-5 w-7 origin-left rounded-sm" style={{ background: a.tier === 'fanzone' ? (i % 2 ? '#ffffff' : '#ff1e2d') : i % 3 ? '#8d939b' : '#c9ced4', animation: `flagwave ${0.55 + (i % 4) * 0.1}s ease-in-out ${i * 0.05}s infinite` }} />
              <div className="h-10 w-0.5 bg-zinc-500" />
            </motion.div>
          ))}
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25, type: 'spring', stiffness: 300, damping: 16 }}
            className="label absolute top-3 text-3xl text-white/90">{a.tier === 'fanzone' ? '🎌 THE FAN ZONE CHEERS' : '👥 THE WHOLE CROWD SAID IT'}</motion.span>
        </div>
      );
    case 'midfield':
    case 'points':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 px-2">
          {[-1, 0, 1].map((k) => (
            <motion.div key={k} initial={{ y: 60 + k * 10, opacity: 0 }} animate={{ y: 0, opacity: k === 0 ? 1 : 0.35 }} transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.05 * (k + 1) }}
              className={`tower-row w-full max-w-md overflow-hidden rounded-lg px-3 py-1.5 text-white ${k === 0 ? 'bg-black/80 ring-1 ring-white/20' : 'bg-black/40'}`}>
              <span className="num text-lg font-bold">P{Math.max(1, Math.round((a.pct ?? 0) / 5)) + k}</span>
              <span className="flex items-center gap-2 truncate"><span className="h-5 w-1.5 rounded" style={{ background: k === 0 ? t!.color : '#3a3f47' }} /><span className="label truncate text-lg">{k === 0 ? a.name?.toUpperCase() : '▬▬▬▬▬▬'}</span></span>
              <span className="num font-bold" style={{ color: k === 0 ? t!.color : '#5b616b' }}>{k === 0 ? `+${a.speed}` : ''}</span>
            </motion.div>
          ))}
        </div>
      );
    case 'podium':
      return (
        <div className="flex h-full items-end justify-center gap-2 pb-1">
          {[1, 0, 2].map((pos, i) => (
            <motion.div key={pos} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.1 + i * 0.12, type: 'spring', stiffness: 180, damping: 16 }}
              className="shimmer relative flex w-20 origin-bottom items-start justify-center overflow-hidden rounded-t-md pt-2 sm:w-24"
              style={{ height: [95, 125, 75][pos === 0 ? 1 : pos === 1 ? 0 : 2], background: metal[pos] }}>
              <span className="num text-2xl font-extrabold text-black/70">{pos + 1}</span>
            </motion.div>
          ))}
        </div>
      );
    case 'frontrow':
      return (
        <div className="relative flex h-full items-center justify-center gap-6 overflow-hidden">
          {['P1', 'P2'].map((slot, i) => (
            <div key={slot} className="relative flex h-28 w-40 flex-col items-center justify-end rounded-md border-2 border-dashed border-white/40 pb-2" style={{ transform: `translateY(${i * 18}px)` }}>
              <span className="label absolute left-2 top-1 text-sm text-white/70">{slot}</span>
              <motion.div className="w-32" initial={{ x: i ? -260 : 260, opacity: 0 }} animate={{ x: 0, opacity: i ? 1 : 0.4 }} transition={{ delay: 0.1 + i * 0.2, type: 'spring', stiffness: 120, damping: 16 }}>
                <CarSvg color={i ? '#fb7185' : '#5b616b'} number={i ? undefined : 1} />
              </motion.div>
            </div>
          ))}
          <motion.span initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }} className="label absolute top-2 text-2xl text-[#fb7185]">FRONT ROW LOCKOUT</motion.span>
        </div>
      );
    case 'pole':
      return (
        <div className="relative flex h-full items-center justify-center overflow-hidden">
          <motion.div className="absolute inset-y-6 left-0 right-0 bg-[#ffd400]" initial={{ opacity: 0, scaleX: 0.2 }} animate={{ opacity: [0, 1, 0.35, 1], scaleX: 1 }} transition={{ duration: 0.7 }} />
          <motion.span initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25, type: 'spring', stiffness: 300, damping: 15 }}
            className="num relative text-6xl font-extrabold text-black">P1</motion.span>
        </div>
      );
    case 'parcferme':
      return (
        <div className="relative h-full overflow-hidden rounded-lg bg-[#0a1640]">
          <motion.div className="absolute inset-0 flex flex-col" initial={{ y: '-100%' }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="flex-1 border-b-2 border-[#0b1a55] bg-gradient-to-b from-[#2a5bff] to-[#1f45c9]" />)}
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
            <motion.div key={k} className="absolute bottom-4 left-0 w-56" initial={{ x: '-120%' }} animate={{ x: '160vw' }} transition={{ duration: 0.75, delay: 0.15 + k * 0.025, ease: 'easeIn' }} style={{ opacity: 1 - k * 0.28 }}>
              <CarSvg color="#a020f0" number={1} />
            </motion.div>
          ))}
          <motion.div className="absolute inset-x-0 top-5 flex justify-center" initial={{ x: '-100%' }} animate={{ x: 0 }} transition={{ delay: 0.55, type: 'spring', stiffness: 220, damping: 20 }}>
            <span className="label rounded-md bg-black/80 px-5 py-1 text-4xl text-[#d8a6ff] ring-2 ring-[#a020f0]">⏱ FASTEST LAP</span>
          </motion.div>
        </div>
      );
    default: // time ran out
      return (
        <div className="relative flex h-full items-end justify-center overflow-hidden pb-3">
          <motion.div className="w-56" initial={{ x: 0 }} animate={{ x: [0, -6, 5, -3, 0] }} transition={{ duration: 0.5 }}><CarSvg color="#5b616b" number="—" /></motion.div>
          <motion.span initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="label absolute top-4 text-5xl text-zinc-300">⏱ TIME&apos;S UP</motion.span>
        </div>
      );
  }
}

/** Vertical tier ladder: a marker slides up to the tier this answer reached. */
export function TierLadder({ tier, reduced }: { tier: string; reduced: boolean }) {
  const all = [PURPLE_LAP, ...[...TIERS].reverse()];
  const idx = all.findIndex((t) => t.id === tier);
  return (
    <ol className="flex flex-col gap-0.5" aria-label="Tier ladder">
      {all.map((t, i) => {
        const hit = i === idx;
        const below = idx >= 0 && i > idx;
        return (
          <motion.li key={t.id}
            initial={reduced ? false : { opacity: 0, x: 10 }}
            animate={{ opacity: hit ? 1 : below ? 0.7 : 0.3, x: 0, scale: hit && !reduced ? [1, 1.08, 1] : 1 }}
            transition={{ delay: reduced ? 0 : (all.length - i) * 0.05 + (hit ? 0.5 : 0), duration: hit ? 0.5 : 0.25 }}
            className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] leading-tight ${hit ? 'ring-2 ring-white/70' : ''}`}
            style={{ background: hit ? t.color : below ? `${t.color}55` : 'transparent', color: hit && ['grandstand', 'fanzone', 'pole'].includes(t.id) ? '#0b0d10' : undefined }}>
            <span aria-hidden="true" className="w-4 text-center">{t.icon}</span>
            <span className="label whitespace-nowrap">{t.name.toUpperCase()}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/** The result, revealed in place under the prompt (Krillion-style). */
export default function AnswerResult({ a, reduced }: { a: AnswerRecord; reduced: boolean }) {
  const t = tierDef(a.tier);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
        <div className="relative h-44 overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10 sm:h-52"><Stage a={a} reduced={reduced} /></div>
        <div className="hidden sm:block"><TierLadder tier={a.tier} reduced={reduced} /></div>
      </div>
      {a.badges?.includes('undercut') && !reduced && (
        <div className="relative h-14 overflow-hidden rounded-lg bg-black/40" aria-hidden="true">
          <motion.div className="absolute bottom-1 w-28" initial={{ x: '10%' }} animate={{ x: '60%' }} transition={{ duration: 1.6 }}><CarSvg color="#ff1e2d" /></motion.div>
          <motion.div className="absolute bottom-1 w-28" initial={{ x: '-120%' }} animate={{ x: '420%' }} transition={{ duration: 1.6, ease: 'easeOut' }}><CarSvg color="#ffffff" ghost /></motion.div>
        </div>
      )}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 0.35 }} className="relative space-y-2 text-center">
        {a.status === 'ok' ? (
          <p className="text-2xl font-bold sm:text-3xl">
            {a.corrected && <><s className="text-mute decoration-red-500">{a.input}</s><span className="px-2 text-mute">→</span></>}
            {a.name} <span className="text-[#22c55e]" aria-label="correct">✓</span>
          </p>
        ) : (
          <p className="text-xl font-semibold sm:text-2xl">No correct answer in time</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {/* tier stamp slams in */}
          <motion.span initial={reduced ? false : { scale: 2.4, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ delay: 0.45, type: 'spring', stiffness: 420, damping: 13 }}>
            <TierBadge tier={a.tier} />
          </motion.span>
          <span className="num text-xl font-extrabold" style={{ color: t?.color ?? '#8d929a' }}>+{a.speed} km/h</span>
          {!!a.misses && <span className="text-sm text-mute">after {a.misses} incorrect {a.misses === 1 ? 'guess' : 'guesses'}</span>}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {a.badges?.includes('undercut') && <span className="label rounded-md bg-white/10 px-2 py-0.5 text-sm">👻 UNDERCUT FAILED · everyone thought of that one</span>}
          {a.badges?.includes('world-champion') && <span className="label rounded-md bg-white/10 px-2 py-0.5 text-sm">🏆 SAME AS THE WORLD CHAMPION · the most common answer</span>}
        </div>
        {/* +km/h flies up toward the speedometer */}
        <AnimatePresence>
          {!reduced && a.speed > 0 && (
            <motion.span key="gain" className="num pointer-events-none absolute left-1/2 top-0 text-4xl font-extrabold"
              style={{ color: t?.color ?? '#fff', textShadow: '0 2px 12px rgba(0,0,0,.6)' }}
              initial={{ x: '-50%', y: 0, opacity: 0, scale: 0.6 }} animate={{ y: -220, opacity: [0, 1, 1, 0], scale: [0.6, 1.3, 1, 0.8] }} transition={{ duration: 1.3, delay: 0.6, ease: 'easeOut' }}>
              +{a.speed}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
