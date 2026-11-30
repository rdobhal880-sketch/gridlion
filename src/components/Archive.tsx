'use client';
import { useEffect, useState } from 'react';
import { dateKeyFor, dayIndexAt, gpNumber } from '@/lib/daily/schedule';
import type { Mode } from '@/lib/daily/types';
import { loadProgress } from '@/lib/client/progress';
import { emojiFor, fmtSpeed } from '@/lib/client/share';

type Row = { di: number; date: string; gp: number; live: string; archive: string };

/** Every past Grand Prix in both modes, newest first. Archive runs never count toward the streak. */
export default function Archive({ go }: { go: (hash: string) => void }) {
  const [mode, setMode] = useState<Mode>('normal');
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const today = dayIndexAt(Date.now());
    const out: Row[] = [];
    const fmt = (p: ReturnType<typeof loadProgress>) => (p.finished ? `${p.answers.map((x) => emojiFor(x.tier)).join('')} ${fmtSpeed(p.total)} km/h` : p.answers.length ? `${p.answers.length}/7 played` : '');
    for (let di = today - 1; di >= 0; di--) {
      const date = dateKeyFor(di);
      out.push({ di, date, gp: gpNumber(di), live: fmt(loadProgress(mode, date, gpNumber(di), false)), archive: fmt(loadProgress(mode, date, gpNumber(di), true)) });
    }
    setRows(out);
  }, [mode]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-16">
      <h1 className="label text-4xl">📼 ARCHIVE</h1>
      <p className="text-mute">Replay any past Grand Prix. Archive runs are marked as such and don&apos;t count toward your streak.</p>
      <div className="flex gap-2" role="tablist" aria-label="Mode">
        {(['normal', 'niche'] as Mode[]).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`btn ${mode === m ? (m === 'niche' ? 'bg-[#a020f0] text-white' : 'btn-red') : 'btn-ghost'}`}>{m === 'normal' ? 'NORMAL' : 'NICHE'}</button>
        ))}
      </div>
      {rows.length === 0 && <p className="panel p-4">No past Grands Prix yet: come back tomorrow.</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.di}>
            <button onClick={() => go(`archive-${mode}-${r.date}`)} className="panel flex w-full items-center justify-between gap-3 p-3 text-left transition hover:-translate-y-0.5">
              <span>
                <span className="label text-xl">GP #{r.gp}</span> <span className="text-mute">· {r.date}</span>
                {(r.live || r.archive) && <span className="block text-sm">{r.live ? `Live: ${r.live}` : ''}{r.live && r.archive ? ' · ' : ''}{r.archive ? `Archive: ${r.archive}` : ''}</span>}
              </span>
              <span className="btn btn-ghost flex-none !min-h-[38px] !text-base">{r.archive ? 'VIEW' : 'PLAY'}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
