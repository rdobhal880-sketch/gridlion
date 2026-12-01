'use client';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { ALL_STAGES, STALLED, stageOf } from '@/lib/game/tiers.config';
import { dayIndexAt } from '@/lib/daily/schedule';
import { computeStats, fmtKm, fmtNum, playerId, resetArchive, type DayProgress, type Stats } from '@/lib/client/progress';
import { copyText, drawShareCard, nativeShare, shareText } from '@/lib/client/share';
import { postFinish, type FinishResult } from '@/lib/client/api';
import { carNumber, garageSkin, kitTeam, useGarage } from '@/lib/client/garage';
import { liveryFor } from '@/lib/teams';
import { useTrack } from '@/lib/client/track';
import Countdown from './Countdown';
import DriverCam, { type CamMood } from './DriverCam';
import StageIcon from './StageIcon';

function moodFor(p: DayProgress): CamMood {
  if (p.answers.some((a) => a.tier === 'grandslam')) return 'legendary';
  if (p.points >= 380) return 'ecstatic';
  if (p.points >= 200) return 'pleased';
  if (p.points >= 90) return 'meh';
  return 'gutted';
}

/** Section heading with a dashed rule, as on a timing sheet. */
function Rule({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mt-8 flex items-center gap-3">
      <h2 className="cond flex-none text-base font-bold text-ink">{title}{note && <span className="ml-2 font-semibold text-mute">{note}</span>}</h2>
      <span aria-hidden="true" className="h-px flex-1 border-t border-dashed border-white/20" />
    </div>
  );
}

// ------------------------------------------------------------------ distribution curve
function smoothCounts(counts: number[], sigma: number): number[] {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  return counts.map((_, i) => {
    let s = 0, w = 0;
    for (let j = -r; j <= r; j++) { const c = counts[i + j]; if (c === undefined) continue; s += c * k[j + r]; w += k[j + r]; }
    return w ? s / w : 0;
  });
}
function curvePath(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function Distribution({ dist, points, reduced }: { dist: FinishResult | null; points: number; reduced: boolean }) {
  const W = 600, H = 170, base = 140, top = 14;
  const model = useMemo(() => {
    if (!dist) return null;
    const last = dist.counts.reduce((m, c, i) => (c > 0 ? i : m), 0);
    const xMax = Math.max(600, Math.ceil(Math.max((last + 4) * dist.bucket, points + 60) / 100) * 100);
    const n = Math.ceil(xMax / dist.bucket) + 1;
    const counts = Array.from({ length: n }, (_, i) => dist.counts[i] ?? 0);
    const sm = smoothCounts(counts, Math.max(1.5, n / 40));
    const peak = Math.max(...sm, 1e-9);
    const x = (v: number) => (v / xMax) * W;
    const y = (c: number) => base - (c / peak) * (base - top);
    const pts: [number, number][] = sm.map((c, i) => [x(i * dist.bucket + dist.bucket / 2), y(c)]);
    pts.unshift([0, base]);
    pts.push([W, base]);
    const line = curvePath(pts);
    const youX = x(Math.min(points, xMax));
    const bi = Math.min(sm.length - 1, Math.floor(points / dist.bucket));
    const youY = y(sm[bi] ?? 0);
    const step = xMax > 1000 ? 200 : 100;
    const ticks = Array.from({ length: Math.floor(xMax / step) + 1 }, (_, i) => i * step);
    return { line, area: `${line} L${W} ${base} L0 ${base} Z`, youX, youY, ticks, x };
  }, [dist, points]);

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img"
        aria-label={dist ? `Score curve for today: you are better than ${dist.percentile}% of ${dist.source === 'players' ? 'players' : 'estimated scores'}` : 'Loading today’s score curve'}>
        <defs>
          <linearGradient id="dist-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a5b4fc" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#a5b4fc" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={base} y2={base} stroke="rgba(245,243,255,0.25)" />
        {model ? (
          <>
            <motion.path d={model.area} fill="url(#dist-fill)" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
            <motion.path d={model.line} fill="none" stroke="#c7d2fe" strokeWidth="2" initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: 'easeOut' }} />
            <motion.g initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 1 }}>
              <line x1={model.youX} x2={model.youX} y1={base} y2={model.youY - 6} stroke="#ff2d3d" strokeWidth="2.5" />
              <circle cx={model.youX} cy={model.youY - 6} r="5" fill="#ff2d3d" stroke="#141233" strokeWidth="2" />
            </motion.g>
            {model.ticks.map((t) => (
              <text key={t} x={model.x(t)} y={base + 18} textAnchor="middle" className="cond" fontSize="13" fill="rgba(178,173,214,0.9)">{t}</text>
            ))}
            <text x={model.youX} y={base + 34} textAnchor="middle" className="cond" fontSize="14" fontWeight="800" fill="#ff2d3d">YOU</text>
          </>
        ) : (
          <path d={`M0 ${base} C150 ${base} 200 40 300 40 C400 40 450 ${base} 600 ${base}`} fill="none" stroke="rgba(245,243,255,0.15)" strokeWidth="2" strokeDasharray="4 6" />
        )}
      </svg>
      <figcaption className="cond mt-1 text-lg font-bold text-[#c7d2fe]" aria-live="polite">
        {dist ? (
          dist.source === 'players'
            ? <>Better than {dist.percentile}% of today’s players <span className="font-semibold text-mute">· {fmtNum(dist.players)} finished</span></>
            : <>Better than about {dist.percentile}% of players <span className="font-semibold text-mute">· our estimate until more people finish</span></>
        ) : <span className="text-mute">Comparing with today’s players…</span>}
      </figcaption>
    </figure>
  );
}

// ------------------------------------------------------------------ race log
function CarMark({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 40 14" width="34" height="12" aria-hidden="true">
      <path d="M2 9 L6 5 L14 4 L18 1 L21 1 L22 5 L30 6 L38 8 L39 10 L2 11 Z" fill={color} />
      <circle cx="9" cy="11" r="3" fill="#0b0a18" stroke={color} strokeWidth="1" />
      <circle cx="31" cy="11" r="3" fill="#0b0a18" stroke={color} strokeWidth="1" />
    </svg>
  );
}

function RaceLog({ p, reduced }: { p: DayProgress; reduced: boolean }) {
  const max = 3000;
  return (
    <div>
      <div className="cond mb-1 grid grid-cols-[1.5rem_minmax(0,1fr)] text-xs text-mute" aria-hidden="true">
        <span />
        <span className="flex justify-between"><span>0</span><span>1 km</span><span>2 km</span><span>3 km</span></span>
      </div>
      <ol className="space-y-2.5">
        {p.answers.map((a, i) => {
          const st = a.status === 'ok' ? stageOf(a.tier) : null;
          const color = st?.color ?? STALLED.color;
          const frac = Math.max(0.012, Math.min(1, a.meters / max));
          return (
            <li key={i} className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-0" title={a.text}>
              <span className="cond text-sm font-bold text-mute">{i + 1}</span>
              <div>
                <div className="relative h-4">
                  <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/15" />
                  <motion.span aria-hidden="true" className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ background: color, width: `${frac * 100}%`, transformOrigin: 'left' }}
                    initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: reduced ? 0 : 0.2 + i * 0.12, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} />
                  <motion.span aria-hidden="true" className="absolute top-1/2 -translate-y-1/2" style={{ left: `clamp(0px, calc(${frac * 100}% - 17px), calc(100% - 34px))` }}
                    initial={reduced ? false : { opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduced ? 0 : 0.5 + i * 0.12 }}>
                    <CarMark color={color} />
                  </motion.span>
                </div>
                <p className="mt-0.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{a.status === 'ok' ? a.name : <span className="text-mute">No answer in time</span>}</span>
                  <span className="cond flex-none font-bold" style={{ color }}>{st?.name ?? STALLED.name} · {a.meters.toLocaleString('en-GB')} m</span>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** After the seventh answer, laid out like a race report: score, today's curve, your race log, the stages. */
export default function ResultsScreen({ progress, onMenu, onArchive, reduced }: { progress: DayProgress; onMenu: () => void; onArchive: () => void; reduced: boolean }) {
  const garage = useGarage((s) => s.garage);
  const [stats, setStats] = useState<Stats | null>(null);
  const [dist, setDist] = useState<FinishResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [img, setImg] = useState<string | null>(null);
  const livery = garage ? liveryFor(garage.teamId) : { primary: '#e9e7f5', secondary: '#1d1a40', accent: '#ff2d3d' };
  const { era } = useTrack();

  useEffect(() => { if (!progress.archive) setStats(computeStats(dayIndexAt(Date.now()), progress.mode)); }, [progress]);
  useEffect(() => {
    let live = true;
    postFinish({
      mode: progress.mode, date: progress.archive ? progress.date : undefined, pid: playerId(),
      answers: progress.answers.map((a) => (a.status === 'ok' && a.used && a.sig ? { tier: String(a.tier), key: a.used, sig: a.sig } : null)),
    }).then((d) => {
      if (!live) return;
      // Place the marker by the score shown on screen (older saves carry no signatures).
      const total = d.counts.reduce((a, b) => a + b, 0) || 1;
      const b = Math.floor(progress.points / d.bucket);
      const below = d.counts.slice(0, b).reduce((a, c) => a + c, 0) + (d.counts[b] ?? 0) / 2;
      setDist({ ...d, points: progress.points, percentile: Math.min(99, Math.max(1, Math.round((below / total) * 100))) });
    }).catch(() => { /* the curve is optional */ });
    return () => { live = false; };
  }, [progress]);

  const url = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : 'https://gridlion.app';
  const text = shareText(progress, url);
  const flash = () => { setCopied(true); setTimeout(() => setCopied(false), 1800); };
  const copy = async () => { if (await copyText(text)) flash(); };
  const share = async () => { if (!(await nativeShare(text)) && (await copyText(text))) flash(); };
  const makeImage = () => { try { setImg(drawShareCard(progress, livery)); } catch { /* canvas unavailable */ } };
  const reached = new Set(progress.answers.map((a) => a.tier));

  return (
    <div className="relative z-10 mx-auto max-w-2xl px-4 pb-[30vh]">
      <motion.section initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass p-5 sm:p-8" aria-labelledby="final-score">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="cond text-sm font-semibold text-mute">{progress.mode === 'niche' ? 'Niche' : 'Normal'}{progress.archive ? ' · archive' : ''} · Grand Prix {progress.gp} complete</p>
            <h1 id="final-score" className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="num text-[clamp(4.5rem,18vw,7.5rem)] leading-[0.85]">{fmtNum(progress.points)}</span>
              <span className="cond text-xl font-bold text-[#c7d2fe]">+{fmtKm(progress.meters)}</span>
            </h1>
            <p className="sr-only">points</p>
          </div>
          {garage && (
            <div className="w-[96px] flex-none sm:w-[128px]">
              <DriverCam mood={moodFor(progress)} livery={liveryFor(kitTeam(garage))} number={carNumber(garage)} name={garage.driverLast} nat={garage.nat} skin={garageSkin(garage)} reduced={reduced} era={era} />
            </div>
          )}
        </div>

        <div className="mt-4"><Distribution dist={dist} points={progress.points} reduced={reduced} /></div>

        <Rule title="Race log" note="further = more legendary" />
        <div className="mt-3"><RaceLog p={progress} reduced={reduced} /></div>

        <Rule title="The stages" />
        <ul className="mt-2 divide-y divide-white/10">
          {ALL_STAGES.map((s) => {
            const on = reached.has(s.id);
            return (
              <li key={s.id} className={`grid grid-cols-[2rem_6.5rem_minmax(0,1fr)] items-center gap-2 py-2.5 text-sm ${on ? '' : 'opacity-55'}`}>
                <StageIcon id={s.id} color={s.color} size={26} />
                <span className="cond font-bold" style={{ color: s.color }}>{s.points} pts · {s.meters >= 1000 ? `${s.meters / 1000} km` : `${s.meters} m`}</span>
                <span className={on ? 'text-ink' : 'text-mute'}><b className="font-semibold">{s.name}.</b> {s.lines[0]}</span>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <button className="btn btn-red !rounded-xl text-xl tracking-wide" onClick={copy}>{copied ? 'Copied' : 'Copy result'}</button>
          <button className="btn btn-ghost !rounded-xl" onClick={share}>Share…</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn btn-ghost !min-h-[44px] !rounded-xl" onClick={makeImage}>Make an image</button>
          <button className="btn btn-ghost !min-h-[44px] !rounded-xl" onClick={onArchive}>Archive</button>
          {progress.archive && <button className="btn btn-ghost !min-h-[44px] !rounded-xl" onClick={() => { resetArchive(progress.mode, progress.date); location.reload(); }}>Race it again</button>}
          <button className="btn btn-ghost !min-h-[44px] !rounded-xl" onClick={onMenu}>Menu</button>
        </div>
        {img && (
          <div className="mt-4 flex items-end gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="Your result card: points, distance and the stage for each question, without the answers" className="w-40 rounded-xl ring-1 ring-white/10" />
            <a className="btn btn-ghost !min-h-[40px] !rounded-xl" href={img} download={`gridlion-gp${progress.gp}-${progress.mode}.png`}>Download</a>
          </div>
        )}
        <p className="cond mt-5 text-base text-mute">{progress.archive ? 'Archive races don’t count toward your streak.' : <Countdown prefix="Next Grand Prix in" />}</p>
      </motion.section>

      {stats && (
        <section aria-labelledby="your-record" className="glass mt-4 p-5 sm:p-6">
          <h2 id="your-record" className="cond text-base font-bold">Your record</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['Played', fmtNum(stats.played)], ['Streak', `${stats.currentStreak} day${stats.currentStreak === 1 ? '' : 's'}`], ['Best', `${fmtNum(stats.bestPoints)} pts`], ['Grand Slams', fmtNum(stats.grandSlams)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white/5 p-3"><dt className="cond text-sm text-mute">{k}</dt><dd className="num text-2xl">{v}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
