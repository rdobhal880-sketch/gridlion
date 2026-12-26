'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { dayIndexAt, gpNumber, dateKeyFor } from '@/lib/daily/schedule';
import type { Mode } from '@/lib/daily/types';
import { computeStats, fmtKm, loadProgress, loadResult, type DayProgress } from '@/lib/client/progress';
import { STALLED, secondsFor, stageOf } from '@/lib/game/tiers.config';
import { useGarage } from '@/lib/client/garage';
import { scene } from '@/lib/client/scene';
import { liveryFor } from '@/lib/teams';
import { useReducedMotion } from '@/lib/client/settings';
import Countdown from './Countdown';
import { fetchOnline } from '@/lib/client/api';
import { loadPass } from '@/lib/client/pass';

const MODE_CARDS: { mode: Mode; hash: string; title: string; desc: string; color: string }[] = [
  { mode: 'normal', hash: 'daily', title: 'Normal', desc: 'For every F1 fan. Famous teams, modern eras, plenty of ways in.', color: '#f5f3ff' },
  { mode: 'niche', hash: 'niche', title: 'Niche', desc: 'For the anoraks. Old seasons, stacked questions, single races.', color: '#a855f7' },
];

function ModeCard({ card, go, index, reduced }: { card: (typeof MODE_CARDS)[number]; go: (h: string) => void; index: number; reduced: boolean }) {
  const [p, setP] = useState<DayProgress | null>(null);
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    const di = dayIndexAt(Date.now());
    const date = dateKeyFor(di);
    const res = loadResult(card.mode, date, false);
    setP(res?.finished ? res : loadProgress(card.mode, date, gpNumber(di), false));
    setStreak(computeStats(di, card.mode).currentStreak);
  }, [card.mode]);
  const action = p?.finished ? 'See results' : p?.answers.length ? 'Continue' : 'Race';
  return (
    <motion.button
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + index * 0.1, type: 'spring', stiffness: 220, damping: 24 }}
      onClick={() => go(card.hash)}
      className="glass group relative flex w-full flex-col gap-3 overflow-hidden p-5 text-left transition-colors hover:bg-white/[0.04] sm:p-6"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: card.color }} />
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-4xl font-black italic leading-none">{card.title}</h2>
        <span className="cond text-sm text-mute">{secondsFor(card.mode)} s a question</span>
      </div>
      <p className="text-mute">{card.desc}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-sm">
          {!p ? ' ' : p.finished ? (
            <span className="flex items-center gap-2">
              <span className="inline-flex gap-0.5">{p.answers.map((a, i) => <span key={i} className="h-2.5 w-2.5 rounded-sm" style={{ background: (a.status === 'ok' ? stageOf(a.tier)?.color : null) ?? STALLED.color }} />)}</span>
              <span className="cond text-base font-bold">{p.points} pts · {fmtKm(p.meters)}</span>
            </span>
          ) : p.answers.length ? `${p.answers.length} of 7 answered` : 'Not started today'}
          {streak > 0 && <span className="text-mute"> · {streak}-day streak</span>}
        </span>
        <span className="btn !min-h-[44px] text-lg transition-transform group-hover:translate-x-0.5" style={{ background: card.color, color: card.mode === 'normal' ? '#141233' : '#fff' }}>{action}</span>
      </div>
    </motion.button>
  );
}

function ExtraCard({ title, kicker, desc, color, onClick, index, reduced, badge }: { title: string; kicker: string; desc: string; color: string; onClick: () => void; index: number; reduced: boolean; badge?: string }) {
  return (
    <motion.button onClick={onClick} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + index * 0.1, type: 'spring', stiffness: 220, damping: 24 }}
      className="glass group relative flex w-full flex-col gap-1.5 overflow-hidden p-4 text-left transition-colors hover:bg-white/[0.04] sm:p-5">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <span className="flex items-center justify-between gap-2">
        <span className="cond text-sm font-bold" style={{ color }}>{kicker}</span>
        {badge && <span className="cond rounded-full bg-white/10 px-2 text-xs font-bold">{badge}</span>}
      </span>
      <span className="text-3xl font-black italic leading-none">{title}</span>
      <span className="text-sm text-mute">{desc}</span>
    </motion.button>
  );
}

function UnlimitedCard({ reduced, go }: { reduced: boolean; go: (h: string) => void }) {
  const [active, setActive] = useState(false);
  useEffect(() => { setActive(!!loadPass()); }, []);
  return <ExtraCard index={5} reduced={reduced} onClick={() => go('unlimited')} title="Unlimited" kicker="Endless questions" color="#a855f7"
    desc="Normal or Niche, as many questions as you like." badge={active ? 'Unlocked' : 'Paid'} />;
}

export default function Menu({ go, onHowTo, onGarage }: { go: (hash: string) => void; onHowTo: () => void; onGarage: () => void }) {
  const reduced = useReducedMotion();
  const garage = useGarage((s) => s.garage);
  const [gp, setGp] = useState<number | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => { fetchOnline().then((o) => setOnline(o.ready)).catch(() => { /* leave the cards as they are */ }); }, []);
  useEffect(() => { setGp(gpNumber(dayIndexAt(Date.now()))); scene.cruise(); }, []);

  return (
    <div className="relative z-10 mx-auto max-w-6xl px-4 pb-[36vh]">
      <div className="grid gap-6 pt-4 sm:pt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <section>
          <motion.h1 initial={reduced ? { opacity: 0 } : { opacity: 0, x: -40, skewX: -10 }} animate={{ opacity: 1, x: 0, skewX: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 18 }}
            className="text-[clamp(3.4rem,11vw,7.5rem)] font-black italic leading-[0.85] tracking-[-0.03em]">
            GRIDLION
          </motion.h1>
          <motion.div aria-hidden="true" className="kerb mt-3 h-2.5 w-[min(100%,30rem)] origin-left rounded-sm" initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.25, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} />
          <p className="mt-5 max-w-md text-xl leading-snug">Seven F1 questions a day. The rarer your answer, the further your car goes.</p>
          <p className="cond scene-plate mt-2 inline-block px-3 py-1 text-lg text-mute">Grand Prix {gp ?? '…'} · <Countdown prefix="new questions in" /></p>
          {garage && (
            <button onClick={onGarage} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#0d0b26]/50 py-1.5 pl-2 pr-4 text-sm ring-1 ring-white/10 transition hover:bg-[#0d0b26]/70" aria-label={`Your garage: ${garage.driverName}, ${garage.teamName}. Change`}>
              <span className="h-5 w-1.5 rounded-sm" style={{ background: liveryFor(garage.teamId).primary }} />
              <span className="cond text-base font-bold">{garage.number ?? ''} {garage.driverLast}</span>
              <span className="text-mute">{garage.teamName}</span>
              <span className="text-mute underline decoration-white/30 underline-offset-2">Change</span>
            </button>
          )}
          <nav className="mt-5 flex flex-wrap gap-2" aria-label="More">
            <button onClick={() => go('stats')} className="btn btn-ghost !min-h-[42px] !text-lg">Your stats</button>
            <button onClick={() => go('archive')} className="btn btn-ghost !min-h-[42px] !text-lg">Archive</button>
            <button onClick={onHowTo} className="btn btn-ghost !min-h-[42px] !text-lg">How to play</button>
            <a href="#faq" onClick={(e) => { e.preventDefault(); go('faq'); }} className="btn btn-ghost !min-h-[42px] !text-lg">Questions and answers</a>
          </nav>
        </section>

        <div className="grid gap-3">
          <section className="grid gap-3" aria-label="Today's Grands Prix">
            {MODE_CARDS.map((c, i) => <ModeCard key={c.mode} card={c} go={go} index={i} reduced={reduced} />)}
          </section>
          <section className="grid gap-3 sm:grid-cols-2" aria-label="More ways to play">
            <ExtraCard index={2} reduced={reduced} onClick={() => go('room')} title="Head to head" kicker="Up to 8 drivers" color="#facc15"
              desc="Race friends or anyone online: same questions, same clock." badge={online === false ? 'Soon' : undefined} />
            <ExtraCard index={3} reduced={reduced} onClick={() => go('packs')} title="Themed packs" kicker="Free" color="#38bdf8"
              desc="Ten questions on Ferrari, Monaco, the 1980s and more." />
            <ExtraCard index={4} reduced={reduced} onClick={() => go('league')} title="Friends league" kicker="New table every Monday" color="#22c55e"
              desc="Your daily points against your friends." badge={online === false ? 'Soon' : undefined} />
            <UnlimitedCard reduced={reduced} go={go} />
          </section>
        </div>
      </div>

      <footer className="scene-plate mt-6 max-w-2xl px-4 py-3 text-sm text-mute">
        <p>Unofficial fan game, not affiliated with Formula 1, the FIA or any team. Data: <a className="underline" href="https://github.com/f1db/f1db">f1db</a> (CC BY 4.0). <a className="underline" href="/privacy">Privacy</a></p>
      </footer>
    </div>
  );
}
