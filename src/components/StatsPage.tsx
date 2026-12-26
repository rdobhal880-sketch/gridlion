'use client';
import { useEffect, useState } from 'react';
import type { Mode } from '@/lib/daily/types';
import { dayIndexAt } from '@/lib/daily/schedule';
import { ALL_STAGES, STALLED, stageOf } from '@/lib/game/tiers.config';
import { computeStats, finishedDays, fmtKm, fmtNum, type DayProgress, type Stats } from '@/lib/client/progress';
import { trophiesFrom, type Trophy } from '@/lib/client/trophies';
import { scene } from '@/lib/client/scene';
import { PACKS } from '@/lib/packs';
import { loadRun } from './Unlimited';

const MODES: Mode[] = ['normal', 'niche'];
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Your record on this device: totals, how far your answers go, recent scores and trophies. */
export default function StatsPage({ go }: { go: (hash: string) => void }) {
  const [mode, setMode] = useState<Mode>('normal');
  const [all, setAll] = useState<{ days: Record<Mode, DayProgress[]>; stats: Record<Mode, Stats>; trophies: Trophy[] } | null>(null);
  useEffect(() => {
    scene.cruise();
    const today = dayIndexAt(Date.now());
    const d = { normal: finishedDays('normal'), niche: finishedDays('niche') };
    const stats = { normal: computeStats(today, 'normal'), niche: computeStats(today, 'niche') };
    setAll({ days: d, stats, trophies: trophiesFrom([...d.normal, ...d.niche], [stats.normal, stats.niche], PACKS.map((p) => loadRun(`pack-${p.id}`).best)) });
  }, []);
  if (!all) return null;

  const s = all.stats[mode];
  const recent = [...all.days[mode]].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const top = Math.max(100, ...recent.map((d) => d.points));
  const bars = [...ALL_STAGES.map((st) => ({ id: st.id as string, name: st.name, color: st.color })), { id: 'none', name: STALLED.name, color: STALLED.color }]
    .map((b) => ({ ...b, n: Object.entries(s.stages).reduce((n, [k, v]) => n + ((stageOf(k)?.id ?? 'none') === b.id ? v : 0), 0) }));
  const most = Math.max(1, ...bars.map((b) => b.n));
  const won = all.trophies.filter((t) => t.won).length;

  return (
    <div className="relative z-10 mx-auto max-w-3xl space-y-3 px-4 pb-[36vh]">
      <h1 className="text-4xl font-black italic">Your stats</h1>
      <div className="flex gap-2" role="tablist" aria-label="Mode">
        {MODES.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`btn ${mode === m ? (m === 'niche' ? 'bg-[#a855f7] text-white' : 'btn-primary') : 'btn-ghost'}`}>{m === 'normal' ? 'Normal' : 'Niche'}</button>
        ))}
      </div>

      {s.played === 0 ? (
        <section className="glass p-6">
          <p className="text-xl font-bold">No {mode === 'niche' ? 'Niche' : 'Normal'} races finished yet.</p>
          <button className="btn btn-primary mt-3 text-xl" onClick={() => go(mode === 'niche' ? 'niche' : 'daily')}>Race today’s Grand Prix</button>
        </section>
      ) : (
        <>
          <section className="glass p-5" aria-label="Totals">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {([['Races', fmtNum(s.played)], ['Average', `${fmtNum(s.avgPoints)} pts`], ['Best race', `${fmtNum(s.bestPoints)} pts`], ['Grand Slams', fmtNum(s.grandSlams)],
                ['Streak', days(s.currentStreak)], ['Best streak', days(s.bestStreak)], ['Distance', fmtKm(s.totalMeters)]] as const).map(([k, v]) => (
                <div key={k}><dt className="cond text-sm text-mute">{k}</dt><dd className="num text-2xl">{v}</dd></div>
              ))}
            </dl>
          </section>
          <section className="glass p-5" aria-labelledby="stage-counts">
            <h2 id="stage-counts" className="text-xl font-bold">How your answers did</h2>
            <ul className="mt-3 space-y-2">
              {bars.map((b) => (
                <li key={b.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)_2.5rem] items-center gap-2">
                  <span className="cond font-bold">{b.name}</span>
                  <span className="h-3 rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${(b.n / most) * 100}%`, background: b.color }} /></span>
                  <span className="num text-right">{b.n}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="glass p-5" aria-labelledby="recent">
            <h2 id="recent" className="text-xl font-bold">Last {recent.length === 1 ? 'race' : `${recent.length} races`}</h2>
            <ol className="mt-3 flex h-36 items-end gap-1.5">
              {recent.map((d) => (
                <li key={d.date} className="flex h-full max-w-12 flex-1 flex-col justify-end text-center" title={`${d.date}: ${d.points} points`}>
                  <span className="num text-xs">{d.points}</span>
                  <span className="mt-0.5 block rounded-t" style={{ height: `${Math.max(2, (d.points / top) * 78)}%`, background: mode === 'niche' ? '#a855f7' : '#f5f3ff' }} />
                  <span className="cond mt-1 text-xs text-mute">{Number(d.date.slice(8))}<span className="sr-only"> {d.date.slice(0, 7)}</span></span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <section className="glass p-5" aria-labelledby="trophies">
        <h2 id="trophies" className="flex items-baseline justify-between text-xl font-bold">Trophies <span className="num text-mute">{won}/{all.trophies.length}</span></h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {all.trophies.map((t) => (
            <li key={t.id} className={`flex items-center gap-3 rounded-xl p-3 ${t.won ? 'bg-[#facc15]/15' : 'bg-white/5'}`}>
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" className="flex-none" style={{ color: t.won ? '#facc15' : 'rgba(245,243,255,.3)' }}>
                <path fill="currentColor" d="M6 3h12v2h3v3a4 4 0 0 1-3.6 4A6 6 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A6 6 0 0 1 6.6 12 4 4 0 0 1 3 8V5h3V3Zm0 4H5v1a2 2 0 0 0 1 1.7V7Zm12 0v2.7A2 2 0 0 0 19 8V7h-1Z" />
              </svg>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{t.title}{t.won && <span className="sr-only"> (won)</span>}</span>
                <span className="block text-sm text-mute">{t.how}</span>
              </span>
              {!t.won && t.need > 1 && <span className="num flex-none text-mute">{t.have}/{t.need}</span>}
            </li>
          ))}
        </ul>
      </section>
      <p className="scene-plate px-4 py-2 text-sm text-mute">Your stats are kept on this device. To move them to another phone, use Settings, then Save file.</p>
      <button className="btn btn-ghost" onClick={() => go('')}>Back to the menu</button>
    </div>
  );
}
