'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { dailyPuzzle, dayIndexAt, gpNumber, dateKeyFor } from '@/lib/daily/schedule';
import { loadProgress, computeStats, type DayProgress } from '@/lib/client/progress';
import { fmtSpeed } from '@/lib/client/share';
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

export default function Menu({ go, onHowTo }: { go: (hash: string) => void; onHowTo: () => void }) {
  const [today, setToday] = useState<{ gp: number; date: string; progress: DayProgress } | null>(null);
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    const di = dayIndexAt(Date.now());
    const date = dateKeyFor(di);
    setToday({ gp: gpNumber(di), date, progress: loadProgress(date, gpNumber(di), false) });
    setStreak(computeStats(di).currentStreak);
  }, []);
  const p = today?.progress;
  const status = !p ? '' : p.finished ? `Finished · ${fmtSpeed(p.total)} km/h` : p.answers.length ? `In progress · ${p.answers.length}/7` : 'Not started';

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 pb-16">
      <section className="grid items-center gap-6 pt-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <h1 className="text-[clamp(3rem,10vw,6rem)] font-black italic leading-[0.9] tracking-tight">
            GRID<span className="text-[#ff1e2d]">LION</span>
          </h1>
          <p className="max-w-md text-lg text-mute">Seven F1 prompts a day. Name a valid answer: the rarer it is, the faster you go. Hamilton barely moves the needle. Nicola Larini? Now you&apos;re flying.</p>
        </div>
        <div className="relative h-40 overflow-hidden rounded-2xl bg-gradient-to-br from-[#16191e] to-[#0b0d10] ring-1 ring-line sm:h-48" aria-hidden="true">
          <div className="absolute inset-x-0 bottom-10 h-px bg-white/10" />
          {[0, 1, 2, 3, 4].map((k) => <div key={k} className="absolute h-px w-24 bg-white/20" style={{ top: `${20 + k * 14}%`, left: `${(k * 37) % 80}%` }} />)}
          <motion.div className="absolute bottom-6 w-64" initial={{ x: -280 }} animate={{ x: 60 }} transition={{ type: 'spring', stiffness: 40, damping: 12 }}>
            <CarSvg color="#ff1e2d" number={1} />
          </motion.div>
        </div>
      </section>

      <motion.button
        whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}
        onClick={() => go('daily')}
        className="panel group flex w-full flex-col gap-3 overflow-hidden p-5 text-left sm:flex-row sm:items-center sm:justify-between sm:p-6"
      >
        <div>
          <p className="label text-sm text-[#ff6b74]">DAILY GRAND PRIX {today ? `· GP #${today.gp}` : ''}</p>
          <p className="text-3xl font-black">Today&apos;s 7 prompts</p>
          <p className="text-mute">{status}{streak ? ` · 🔥 ${streak}-day streak` : ''}</p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className="btn btn-red text-xl">{p?.finished ? 'SEE RESULTS' : p?.answers.length ? 'CONTINUE' : 'RACE'}</span>
          <span className="text-sm text-mute"><Countdown prefix="New GP in" /></span>
        </div>
      </motion.button>

      <div className="grid gap-3 sm:grid-cols-3">
        <button onClick={() => go('archive')} className="panel p-4 text-left transition hover:-translate-y-0.5">
          <p className="label text-lg">📼 ARCHIVE</p><p className="text-sm text-mute">Replay any past Grand Prix</p>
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
