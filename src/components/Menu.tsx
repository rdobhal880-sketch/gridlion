'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { dayIndexAt, gpNumber, dateKeyFor } from '@/lib/daily/schedule';
import type { Mode } from '@/lib/daily/types';
import { loadProgress, computeStats, type DayProgress } from '@/lib/client/progress';
import { fmtSpeed, emojiFor } from '@/lib/client/share';
import CarSvg from './CarSvg';
import Countdown from './Countdown';

const SOON = [
  ['Unlimited', 'Endless prompts, never repeats, 3 strikes'],
  ['Engine Blow Party', 'Pass the overheating engine, 2–16 players'],
  ['Qualifying', 'Head-to-head, same 7 prompts, live timing tower'],
  ['Themed Packs', '1990s Chaos, Ferrari Only, Backmarkers'],
  ['Friends League', 'Weekly table with F1 points'],
  ['My Garage', 'Profile, tier chart, season table'],
];

const MODE_CARDS: { mode: Mode; hash: string; title: string; who: string; desc: string; color: string; car: string }[] = [
  { mode: 'normal', hash: 'daily', title: 'Normal', who: 'For every F1 fan', desc: 'Famous teams, modern eras, plenty of ways in.', color: '#ff1e2d', car: '#ff1e2d' },
  { mode: 'niche', hash: 'niche', title: 'Niche', who: 'For the anoraks', desc: 'Old seasons, stacked questions, single races, deep cuts.', color: '#a020f0', car: '#a020f0' },
];

function ModeCard({ card, go, index }: { card: (typeof MODE_CARDS)[number]; go: (h: string) => void; index: number }) {
  const [p, setP] = useState<DayProgress | null>(null);
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    const di = dayIndexAt(Date.now());
    setP(loadProgress(card.mode, dateKeyFor(di), gpNumber(di), false));
    setStreak(computeStats(di, card.mode).currentStreak);
  }, [card.mode]);
  const status = !p ? '' : p.finished ? `Finished · ${fmtSpeed(p.total)} km/h` : p.answers.length ? `In progress · ${p.answers.length}/7` : 'Not started';
  return (
    <motion.button
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + index * 0.12, type: 'spring', stiffness: 200, damping: 20 }}
      whileHover={{ y: -4, rotate: index ? 0.4 : -0.4 }} whileTap={{ scale: 0.98 }}
      onClick={() => go(card.hash)}
      className="panel group relative flex w-full flex-col gap-3 overflow-hidden p-5 text-left"
      style={{ borderColor: `${card.color}88` }}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: card.color }} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label text-sm" style={{ color: card.color }}>DAILY GRAND PRIX · {card.who.toUpperCase()}</p>
          <p className="text-4xl font-black italic">{card.title}</p>
        </div>
        <motion.div className="w-24 flex-none" aria-hidden="true" animate={{ x: [0, 6, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut', delay: index * 0.4 }}>
          <CarSvg color={card.car} number={index + 1} />
        </motion.div>
      </div>
      <p className="text-mute">{card.desc}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          {status}{streak ? ` · 🔥 ${streak}-day streak` : ''}
          {p?.finished && <span className="ml-2 tracking-wider">{p.answers.map((a) => emojiFor(a.tier)).join('')}</span>}
        </span>
        <span className="btn text-xl text-white" style={{ background: card.color }}>{p?.finished ? 'RESULTS' : p?.answers.length ? 'CONTINUE' : 'RACE'}</span>
      </div>
    </motion.button>
  );
}

export default function Menu({ go, onHowTo }: { go: (hash: string) => void; onHowTo: () => void }) {
  const [gp, setGp] = useState<number | null>(null);
  useEffect(() => { setGp(gpNumber(dayIndexAt(Date.now()))); }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 pb-16">
      <section className="grid items-center gap-6 pt-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <motion.h1 initial={{ opacity: 0, x: -30, skewX: -12 }} animate={{ opacity: 1, x: 0, skewX: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 16 }}
            className="text-[clamp(3rem,10vw,6rem)] font-black italic leading-[0.9] tracking-tight">
            GRID<span className="text-[#ff1e2d]">LION</span>
          </motion.h1>
          <p className="max-w-md text-lg text-mute">Seven F1 prompts a day. Name a valid answer: the rarer it is, the faster you go. Hamilton barely moves the needle. Nicola Larini? Now you&apos;re flying.</p>
          <p className="text-sm text-mute">GP #{gp ?? '…'} · <Countdown prefix="new prompts in" /></p>
        </div>
        <div className="relative h-40 overflow-hidden rounded-2xl bg-gradient-to-br from-[#16191e] to-[#0b0d10] ring-1 ring-line sm:h-48" aria-hidden="true">
          <div className="absolute inset-x-0 bottom-10 h-px bg-white/10" />
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <motion.div key={k} className="absolute h-px w-24 bg-white/25" style={{ top: `${15 + k * 13}%` }}
              initial={{ x: 700 }} animate={{ x: -200 }} transition={{ duration: 0.9 + (k % 3) * 0.3, repeat: Infinity, ease: 'linear', delay: k * 0.17 }} />
          ))}
          <motion.div className="absolute bottom-6 left-0 w-64" initial={{ x: -280 }} animate={{ x: [60, 70, 60] }} transition={{ x: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } }}>
            <CarSvg color="#ff1e2d" number={1} />
          </motion.div>
          <motion.div className="absolute bottom-3 left-0 w-44 opacity-80" initial={{ x: -200 }} animate={{ x: [230, 250, 230] }} transition={{ x: { duration: 2.6, repeat: Infinity, ease: 'easeInOut', delay: 0.3 } }}>
            <CarSvg color="#a020f0" number={2} />
          </motion.div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2" aria-label="Today's Grands Prix">
        {MODE_CARDS.map((c, i) => <ModeCard key={c.mode} card={c} go={go} index={i} />)}
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <button onClick={() => go('archive')} className="panel p-4 text-left transition hover:-translate-y-0.5">
          <p className="label text-lg">📼 ARCHIVE</p><p className="text-sm text-mute">Replay any past Grand Prix, both modes</p>
        </button>
        <button onClick={onHowTo} className="panel p-4 text-left transition hover:-translate-y-0.5">
          <p className="label text-lg">❔ HOW TO PLAY</p><p className="text-sm text-mute">Tiers, Purple Laps, Red Flags</p>
        </button>
        <a href="#faq" onClick={(e) => { e.preventDefault(); go('faq'); }} className="panel p-4 text-left transition hover:-translate-y-0.5">
          <p className="label text-lg">📋 FAQ</p><p className="text-sm text-mute">How rarity is worked out</p>
        </a>
      </div>

      <section aria-label="Coming soon">
        <h2 className="label mb-3 text-lg text-mute">IN THE PIT LANE · COMING SOON</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SOON.map(([name, desc]) => (
            <div key={name} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line p-3 opacity-70">
              <div><p className="font-bold">{name}</p><p className="text-sm text-mute">{desc}</p></div>
              <span className="label flex-none rounded bg-ink/10 px-2 text-xs">SOON</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
