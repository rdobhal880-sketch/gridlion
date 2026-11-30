'use client';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { DailyPuzzle } from '@/lib/daily/schedule';
import { dayIndexAt } from '@/lib/daily/schedule';
import { computeStats, type DayProgress } from '@/lib/client/progress';
import { copyText, drawShareCard, emojiFor, fmtSpeed, nativeShare, shareText } from '@/lib/client/share';
import TierBadge, { tierDef } from './TierBadge';
import Countdown from './Countdown';
import Speedometer from './Speedometer';

function Chequered({ reduced }: { reduced: boolean }) {
  return (
    <div className="flex justify-center gap-0" aria-hidden="true">
      {Array.from({ length: 10 }, (_, col) => (
        <div key={col} className="flex flex-col" style={reduced ? undefined : { animation: `chequer 1.1s ease-in-out ${col * 0.08}s infinite` }}>
          {Array.from({ length: 4 }, (_, row) => <div key={row} className="h-4 w-4 sm:h-5 sm:w-5" style={{ background: (row + col) % 2 ? '#0b0d10' : '#f2f2f2' }} />)}
        </div>
      ))}
    </div>
  );
}

export default function ResultsScreen({ progress, puzzle, onMenu, onArchive, reduced }: {
  progress: DayProgress; puzzle: DailyPuzzle;
  onMenu: () => void; onArchive: () => void; reduced: boolean;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  useEffect(() => { try { setUrl(location.origin && location.origin !== 'null' ? location.origin + location.pathname : 'gridlion.app'); } catch { setUrl('gridlion.app'); } }, []);
  const stats = useMemo(() => computeStats(dayIndexAt(Date.now()), progress.mode), [progress.mode]);
  const podium = useMemo(() => [...progress.answers].map((a, i) => ({ ...a, i })).filter((a) => a.speed > 0).sort((a, b) => b.speed - a.speed).slice(0, 3), [progress]);
  const text = shareText(progress, url || 'gridlion.app');
  const purple = progress.answers.filter((a) => a.isGem).length;

  const doCopy = async () => { setCopied((await copyText(text)) ? 'Copied! Paste it anywhere.' : 'Couldn\'t copy: select the text below.'); };
  const doShare = async () => { if (!(await nativeShare(text))) await doCopy(); };

  return (
    <div className="relative mx-auto max-w-3xl space-y-6 px-4 pb-20">
      <Chequered reduced={reduced} />
      <div className="text-center">
        <p className="label text-lg text-mute">{progress.archive ? '📼 ARCHIVE · ' : ''}{progress.mode === 'niche' ? 'NICHE · ' : 'NORMAL · '}GRAND PRIX #{progress.gp} · {progress.date}</p>
        <h1 className="label text-5xl">CHEQUERED FLAG</h1>
      </div>

      <div className="panel flex flex-col items-center gap-2 p-5">
        <Speedometer speed={progress.total} size={230} reduced={reduced} />
        <p className="label text-xl">TOP SPEED</p>
        {/* tier tiles flip in one by one */}
        <div className="flex gap-1.5" aria-label={`Your tier grid: ${progress.answers.map((a) => emojiFor(a.tier)).join('')}`} style={{ perspective: 600 }}>
          {progress.answers.map((a, i) => {
            const t = tierDef(a.tier);
            return (
              <motion.div key={i} initial={reduced ? { opacity: 0 } : { rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }}
                transition={{ delay: 0.3 + i * 0.12, type: 'spring', stiffness: 220, damping: 18 }}
                className="flex h-12 w-10 flex-col items-center justify-center rounded-md text-xs font-bold sm:h-14 sm:w-12"
                style={{ background: t?.color ?? '#3a3f47', color: ['grandstand', 'fanzone', 'pole'].includes(a.tier) ? '#0b0d10' : '#fff' }}
                title={`${i + 1}: ${t?.name ?? "Time's up"}`}>
                <span aria-hidden="true">{t?.icon ?? '⏱'}</span>
                <span className="num">{a.speed ? `+${a.speed}` : '0'}</span>
              </motion.div>
            );
          })}
        </div>
        {purple > 0 && <p className="label text-[#c77dff]">⏱ {purple} PURPLE LAP{purple > 1 ? 'S' : ''}!</p>}
      </div>

      {podium.length > 0 && (
        <section aria-label="Your podium" className="flex items-end justify-center gap-2">
          {[1, 0, 2].map((rank) => {
            const a = podium[rank];
            if (!a) return <div key={rank} className="w-28" />;
            return (
              <motion.div key={rank} initial={reduced ? { opacity: 0 } : { scaleY: 0 }} animate={reduced ? { opacity: 1 } : { scaleY: 1 }} transition={{ delay: 0.2 + rank * 0.15, type: 'spring', stiffness: 170, damping: 16 }}
                className="flex w-28 origin-bottom flex-col items-center sm:w-36">
                <p className="mb-1 line-clamp-2 text-center text-sm font-bold">{a.name}</p>
                <div className="flex w-full flex-col items-center justify-start rounded-t-md pt-2" style={{ height: [130, 100, 80][rank], background: ['linear-gradient(#ffe27a,#c99a1b)', 'linear-gradient(#ececec,#9a9a9a)', 'linear-gradient(#f0b27a,#9c5a2a)'][rank] }}>
                  <span className="num text-2xl font-extrabold text-black/75">{rank + 1}</span>
                  <span className="num text-sm font-bold text-black/70">+{a.speed}</span>
                </div>
              </motion.div>
            );
          })}
        </section>
      )}

      <section className="panel divide-y divide-line" aria-label="Your answers">
        {progress.answers.map((a, i) => (
          <div key={i} className="grid grid-cols-[1.6rem_minmax(0,1fr)_auto] items-start gap-3 p-3">
            <span className="num text-mute">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm text-mute">{a.text}</p>
              <p className="font-bold">{a.status === 'ok' ? a.name : "Time's up"}{a.misses ? <span className="ml-2 text-xs font-normal text-mute">{a.misses} incorrect</span> : null}</p>
              {!a.isGem && <p className="text-xs text-[#c77dff]">⏱ Purple Lap: {a.gem.name}</p>}
            </div>
            <div className="flex flex-col items-end gap-1"><TierBadge tier={a.tier} small /><span className="num text-sm font-bold">+{a.speed}</span></div>
          </div>
        ))}
      </section>

      <section className="panel space-y-3 p-4" aria-label="Share">
        <pre className="num whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-sm">{text}</pre>
        <div className="grid gap-2 sm:grid-cols-3">
          <button className="btn btn-red" onClick={doCopy}>COPY RESULT</button>
          <button className="btn btn-ghost" onClick={doShare}>SHARE</button>
          <button className="btn btn-ghost" onClick={() => setImage(drawShareCard(progress))}>IMAGE CARD</button>
        </div>
        {copied && <p role="status" className="text-center text-sm text-[#22d36b]">{copied}</p>}
        {image && (
          <div className="space-y-2 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt={`GRIDLION GP #${progress.gp} results card: ${fmtSpeed(progress.total)} km/h`} className="mx-auto w-full max-w-sm rounded-lg ring-1 ring-line" />
            <p className="text-xs text-mute">Long-press or right-click the card to save or share it.</p>
          </div>
        )}
      </section>

      {!progress.archive && (
        <section className="panel grid grid-cols-2 gap-3 p-4 text-center sm:grid-cols-4" aria-label="Your stats">
          {[['Streak', stats.currentStreak], ['Best streak', stats.bestStreak], ['Best speed', fmtSpeed(stats.best)], ['Purple Laps', stats.purpleLaps]].map(([k, v]) => (
            <div key={k}><p className="num text-2xl font-extrabold">{v}</p><p className="label text-xs text-mute">{String(k).toUpperCase()}</p></div>
          ))}
        </section>
      )}

      <div className="space-y-3 text-center">
        {!progress.archive && <p className="label text-xl"><Countdown prefix="Next Grand Prix: lights out in" /></p>}
        <div className="flex flex-wrap justify-center gap-2">
          <button className="btn btn-ghost" onClick={onArchive}>📼 PLAY THE ARCHIVE</button>
          <button className="btn btn-ghost" onClick={onMenu}>MENU</button>
        </div>
        {puzzle.prompts.length !== progress.answers.length && <p className="text-xs text-mute">Incomplete run.</p>}
        <p className="text-xs text-mute">Try the {progress.mode === 'normal' ? 'Niche' : 'Normal'} Grand Prix too: <a className="underline" href={progress.mode === 'normal' ? '#niche' : '#daily'}>{progress.mode === 'normal' ? 'for the anoraks' : 'for every fan'}</a></p>
      </div>
    </div>
  );
}
