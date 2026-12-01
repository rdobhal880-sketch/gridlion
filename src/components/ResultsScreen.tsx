'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { ALL_STAGES, STALLED, stageOf } from '@/lib/game/tiers.config';
import { dayIndexAt } from '@/lib/daily/schedule';
import { computeStats, fmtKm, fmtNum, resetArchive, type DayProgress, type Stats } from '@/lib/client/progress';
import { copyText, drawShareCard, nativeShare, shareText } from '@/lib/client/share';
import { carNumber, useGarage } from '@/lib/client/garage';
import { liveryFor } from '@/lib/teams';
import Countdown from './Countdown';
import DriverCam, { type CamMood } from './DriverCam';

function moodFor(p: DayProgress): CamMood {
  if (p.answers.some((a) => a.tier === 'grandslam')) return 'legendary';
  if (p.points >= 380) return 'ecstatic';
  if (p.points >= 200) return 'pleased';
  if (p.points >= 90) return 'meh';
  return 'gutted';
}

/** After the seventh answer: your score, your seven stages, sharing, and your record. */
export default function ResultsScreen({ progress, onMenu, onArchive, reduced }: { progress: DayProgress; onMenu: () => void; onArchive: () => void; reduced: boolean }) {
  const garage = useGarage((s) => s.garage);
  const [stats, setStats] = useState<Stats | null>(null);
  const [copied, setCopied] = useState(false);
  const [img, setImg] = useState<string | null>(null);
  const livery = garage ? liveryFor(garage.teamId) : { primary: '#e9e7f5', secondary: '#1d1a40', accent: '#ff2d3d' };

  useEffect(() => { if (!progress.archive) setStats(computeStats(dayIndexAt(Date.now()), progress.mode)); }, [progress]);

  const url = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : 'https://gridlion.app';
  const text = shareText(progress, url);
  const share = async () => {
    if (await nativeShare(text)) return;
    if (await copyText(text)) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  };
  const copy = async () => { if (await copyText(text)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } };
  const makeImage = () => { try { setImg(drawShareCard(progress, livery)); } catch { /* canvas unavailable */ } };

  return (
    <div className="relative z-10 mx-auto max-w-3xl space-y-4 px-4 pb-[34vh]">
      <motion.section initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="glass relative overflow-hidden p-5 sm:p-8">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 grid h-3 grid-cols-[repeat(24,1fr)]">
          {Array.from({ length: 48 }, (_, i) => <span key={i} className={(Math.floor(i / 24) + i) % 2 ? 'bg-[#0b0a18]' : 'bg-[#f5f3ff]'} style={{ height: 6 }} />)}
        </span>
        <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_150px]">
          <div>
            <p className="cond text-base font-semibold text-mute">{progress.mode === 'niche' ? 'Niche' : 'Normal'}{progress.archive ? ' archive' : ''} · Grand Prix {progress.gp} · {progress.date}</p>
            <h1 className="mt-1 text-4xl font-black italic leading-none sm:text-5xl">Chequered flag</h1>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <p><span className="num text-6xl leading-none sm:text-7xl">{fmtNum(progress.points)}</span> <span className="cond text-xl text-mute">points</span></p>
              <p><span className="num text-4xl leading-none">{fmtKm(progress.meters)}</span> <span className="cond text-xl text-mute">driven</span></p>
            </div>
            <ol className="mt-4 flex gap-1.5" aria-label="Your seven stages">
              {progress.answers.map((a, i) => {
                const st = a.status === 'ok' ? stageOf(a.tier) : null;
                return (
                  <motion.li key={i} initial={reduced ? false : { scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.15 + i * 0.07, type: 'spring', stiffness: 400, damping: 18 }}
                    className="cond flex h-11 w-11 items-center justify-center rounded-lg text-sm font-extrabold" title={st?.name ?? 'Stalled'}
                    style={{ background: st?.color ?? '#3b3a5c', color: st?.id === 'q3' || st?.id === 'blowout' ? '#141233' : '#fff' }}>
                    {a.points ? `+${a.points}` : '0'}
                  </motion.li>
                );
              })}
            </ol>
          </div>
          {garage && (
            <div className="mx-auto w-[130px] sm:w-[150px]">
              <DriverCam mood={moodFor(progress)} livery={livery} number={carNumber(garage)} name={garage.driverLast} reduced={reduced} />
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={share}>{copied ? 'Copied' : 'Share result'}</button>
          <button className="btn btn-ghost" onClick={copy}>Copy text</button>
          <button className="btn btn-ghost" onClick={makeImage}>Make an image</button>
        </div>
        {img && (
          <div className="mt-4 space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="Your result card: points, distance and the stage for each question, without the answers" className="w-56 rounded-xl ring-1 ring-white/10" />
            <a className="btn btn-ghost !min-h-[40px]" href={img} download={`gridlion-gp${progress.gp}-${progress.mode}.png`}>Download image</a>
          </div>
        )}
      </motion.section>

      <section aria-labelledby="your-answers" className="glass p-5 sm:p-6">
        <h2 id="your-answers" className="text-2xl font-black italic">Your race</h2>
        <ol className="mt-3 divide-y divide-white/10">
          {progress.answers.map((a, i) => {
            const st = a.status === 'ok' ? stageOf(a.tier) : null;
            return (
              <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-start gap-3 py-3">
                <span className="cond pt-0.5 text-lg font-bold text-mute">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-sm leading-snug text-mute">{a.text}</p>
                  <p className="truncate text-lg font-bold">{a.status === 'ok' ? a.name : <span className="text-mute">No answer in time</span>}</p>
                </div>
                <span className="cond flex flex-none items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold" style={{ background: `${st?.color ?? STALLED.color}26`, color: st?.color ?? '#b2add6' }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: st?.color ?? STALLED.color }} />
                  {st?.name ?? 'Stalled'}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {stats && (
        <section aria-labelledby="your-record" className="glass p-5 sm:p-6">
          <h2 id="your-record" className="text-2xl font-black italic">Your record</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['Played', fmtNum(stats.played)], ['Streak', `${stats.currentStreak} day${stats.currentStreak === 1 ? '' : 's'}`], ['Best', `${fmtNum(stats.bestPoints)} pts`], ['Grand Slams', fmtNum(stats.grandSlams)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white/5 p-3"><dt className="cond text-sm text-mute">{k}</dt><dd className="num text-2xl">{v}</dd></div>
            ))}
          </dl>
          <StageBars stats={stats} />
        </section>
      )}

      <div className="glass flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-mute">{progress.archive ? 'Archive races don’t count toward your streak.' : <Countdown prefix="Next Grand Prix in" />}</p>
        <div className="flex flex-wrap gap-2">
          {progress.archive && <button className="btn btn-ghost" onClick={() => { resetArchive(progress.mode, progress.date); location.reload(); }}>Race it again</button>}
          <button className="btn btn-ghost" onClick={onArchive}>Archive</button>
          <button className="btn btn-primary" onClick={onMenu}>Menu</button>
        </div>
      </div>
    </div>
  );
}

function StageBars({ stats }: { stats: Stats }) {
  const total = Object.values(stats.stages).reduce((a, b) => a + b, 0) || 1;
  return (
    <ul className="mt-4 space-y-1.5" aria-label="How often you reach each stage">
      {[...ALL_STAGES].reverse().map((s) => {
        const n = stats.stages[s.id] ?? 0;
        return (
          <li key={s.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm">
            <span className="cond font-semibold">{s.name}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${(n / total) * 100}%`, background: s.color }} /></span>
            <span className="num text-right text-mute">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}
