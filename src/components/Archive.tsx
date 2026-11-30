'use client';
import { useEffect, useState } from 'react';
import { dateKeyFor, dayIndexAt, gpNumber } from '@/lib/daily/schedule';
import { loadProgress } from '@/lib/client/progress';
import { emojiFor, fmtSpeed } from '@/lib/client/share';

/** Every past Grand Prix, newest first. Archive runs never count toward the streak. */
export default function Archive({ go }: { go: (hash: string) => void }) {
  const [rows, setRows] = useState<{ di: number; date: string; gp: number; daily: string; archive: string }[]>([]);
  useEffect(() => {
    const today = dayIndexAt(Date.now());
    const out = [];
    for (let di = today - 1; di >= 0; di--) {
      const date = dateKeyFor(di);
      const d = loadProgress(date, gpNumber(di), false);
      const a = loadProgress(date, gpNumber(di), true);
      const fmt = (p: typeof d) => (p.finished ? `${p.answers.map((x) => emojiFor(x.tier)).join('')} ${fmtSpeed(p.total)} km/h` : p.answers.length ? `${p.answers.length}/7 played` : '');
      out.push({ di, date, gp: gpNumber(di), daily: fmt(d), archive: fmt(a) });
    }
    setRows(out);
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-16">
      <h1 className="label text-4xl">📼 ARCHIVE</h1>
      <p className="text-mute">Replay any past Grand Prix. Archive runs are marked as such and don&apos;t count toward your streak.</p>
      {rows.length === 0 && <p className="panel p-4">No past Grands Prix yet: come back tomorrow.</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.di}>
            <button onClick={() => go(`archive-${r.date}`)} className="panel flex w-full items-center justify-between gap-3 p-3 text-left transition hover:-translate-y-0.5">
              <span>
                <span className="label text-xl">GP #{r.gp}</span> <span className="text-mute">· {r.date}</span>
                {(r.daily || r.archive) && <span className="block text-sm">{r.daily ? `Live: ${r.daily}` : ''}{r.daily && r.archive ? ' · ' : ''}{r.archive ? `Archive: ${r.archive}` : ''}</span>}
              </span>
              <span className="btn btn-ghost flex-none !min-h-[38px] !text-base">{r.archive ? 'VIEW' : 'PLAY'}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
