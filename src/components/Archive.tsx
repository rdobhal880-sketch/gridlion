'use client';
import { useEffect, useState } from 'react';
import { dateKeyFor, dayIndexAt, gpNumber } from '@/lib/daily/schedule';
import type { Mode } from '@/lib/daily/types';
import { fmtKm, loadProgress, loadResult, type DayProgress } from '@/lib/client/progress';
import { stageOf, STALLED } from '@/lib/game/tiers.config';

type Row = { di: number; date: string; gp: number; live: DayProgress | null; archive: DayProgress | null; partial: number };

function Dots({ p }: { p: DayProgress }) {
  return <span className="inline-flex gap-0.5 align-middle">{p.answers.map((a, i) => <span key={i} className="h-2.5 w-2.5 rounded-sm" style={{ background: (a.status === 'ok' ? stageOf(a.tier)?.color : null) ?? STALLED.color }} />)}</span>;
}

/** Every past Grand Prix in both modes, newest first. Archive runs never count toward the streak. */
export default function Archive({ go }: { go: (hash: string) => void }) {
  const [mode, setMode] = useState<Mode>('normal');
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const today = dayIndexAt(Date.now());
    const out: Row[] = [];
    for (let di = today - 1; di >= 0; di--) {
      const date = dateKeyFor(di);
      const live = loadResult(mode, date, false);
      const archive = loadResult(mode, date, true);
      const partial = archive?.finished ? 0 : loadProgress(mode, date, gpNumber(di), true).answers.length;
      out.push({ di, date, gp: gpNumber(di), live: live?.finished ? live : null, archive: archive?.finished ? archive : null, partial });
    }
    setRows(out);
  }, [mode]);

  return (
    <div className="relative z-10 mx-auto max-w-3xl space-y-4 px-4 pb-[34vh]">
      <h1 className="text-4xl font-black italic">Archive</h1>
      <p className="text-mute">Replay any past Grand Prix. Archive races don&apos;t count toward your streak.</p>
      <div className="flex gap-2" role="tablist" aria-label="Mode">
        {(['normal', 'niche'] as Mode[]).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`btn ${mode === m ? (m === 'niche' ? 'bg-[#a855f7] text-white' : 'btn-primary') : 'btn-ghost'}`}>{m === 'normal' ? 'Normal' : 'Niche'}</button>
        ))}
      </div>
      {rows.length === 0 && <p className="glass p-4">No past Grands Prix yet. Come back tomorrow.</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.di}>
            <button onClick={() => go(`archive-${mode}-${r.date}`)} className="glass flex w-full items-center justify-between gap-3 !rounded-xl p-3 text-left transition hover:bg-white/5">
              <span className="min-w-0">
                <span className="cond text-xl font-extrabold italic">GP {r.gp}</span> <span className="text-mute">{r.date}</span>
                {(r.live || r.archive || r.partial > 0) && (
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    {r.live && <span className="flex items-center gap-1.5"><span className="text-mute">Live</span><Dots p={r.live} /> {r.live.points} pts · {fmtKm(r.live.meters)}</span>}
                    {r.archive && <span className="flex items-center gap-1.5"><span className="text-mute">Replay</span><Dots p={r.archive} /> {r.archive.points} pts</span>}
                    {r.partial > 0 && <span className="text-mute">Replay in progress, {r.partial} of 7</span>}
                  </span>
                )}
              </span>
              <span className="btn btn-ghost flex-none !min-h-[38px] !text-base">{r.archive ? 'View' : r.partial ? 'Continue' : 'Race'}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
