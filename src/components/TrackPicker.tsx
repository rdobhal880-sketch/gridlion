'use client';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ERA_LABEL, SEASON, TRACKS, defaultTrackId, eraFor, type TrackMeta } from '@/lib/scene/looks';
import { useSettings } from '@/lib/client/settings';
import { useTrack } from '@/lib/client/track';

let outlinePromise: Promise<Record<string, string>> | null = null;
function useOutlines() {
  const [o, setO] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    outlinePromise ??= import('@/lib/scene/track-outlines.json').then((m) => m.default as Record<string, string>);
    let live = true;
    void outlinePromise.then((x) => { if (live) setO(x); });
    return () => { live = false; };
  }, []);
  return o;
}

function Outline({ path, color, size = 40 }: { path?: string; color: string; size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="flex-none">
      {path ? <path d={path} fill="none" stroke={color} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" /> : (
        <g fill={color}><rect x="28" y="18" width="5" height="66" rx="2" /><path d="M33 20 h40 l-8 12 8 12 h-40z" opacity="0.85" /></g>
      )}
    </svg>
  );
}

const fmtDate = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

/** The small chip in the header: the current background circuit. */
export function TrackChip({ onOpen }: { onOpen: () => void }) {
  const t = useTrack();
  const outlines = useOutlines();
  return (
    <button onClick={onOpen} className="btn btn-ghost !min-h-[40px] !gap-1.5 !px-2.5 !text-base" aria-label={`Background track: ${t.meta.name}. Change track`}>
      <Outline path={outlines?.[t.id]} color="currentColor" size={22} />
      <span className="hidden max-w-[9rem] truncate sm:inline">{t.meta.name}</span>
    </button>
  );
}

/**
 * Choose the circuit behind the game: every circuit F1 has raced on. Today's calendar and recently
 * dropped circuits use today's car; the history books bring their era's car, kit and look.
 */
export default function TrackPicker({ onClose }: { onClose: () => void }) {
  const set = useSettings((s) => s.set);
  const current = useTrack();
  const outlines = useOutlines();
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);

  const nextId = defaultTrackId();
  const match = (t: TrackMeta) => !q.trim() || `${t.name} ${t.full} ${t.place} ${t.country}`.toLowerCase().includes(q.trim().toLowerCase());
  const groups = useMemo(() => {
    const list = TRACKS.filter(match);
    return {
      calendar: list.filter((t) => t.current),
      recent: list.filter((t) => !t.current && eraFor(t) === 'modern').sort((a, b) => b.last - a.last),
      retro: list.filter((t) => eraFor(t) !== 'modern').sort((a, b) => b.last - a.last || a.name.localeCompare(b.name)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const choose = (id: string) => { set('track', id); onClose(); };
  const isOn = (id: string) => !current.auto && current.id === id;

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0d0b26]/75 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="track-title" onClick={onClose}>
      <div className="mx-auto max-w-4xl px-4 py-8" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h1 id="track-title" className="text-[clamp(1.8rem,5vw,2.8rem)] font-black italic leading-none">Pick your circuit</h1>
            <p className="mt-2 max-w-xl text-mute">Every circuit F1 has raced on, {TRACKS.length} in all. Choose one from the history books and your car, your driver’s kit and the whole scene go back to that era.</p>
          </div>
          <button className="btn btn-ghost !min-h-[40px] flex-none" onClick={onClose}>Close</button>
        </div>

        <div className="sticky top-0 z-10 -mx-4 bg-[#0d0b26]/95 px-4 pb-3 pt-2 shadow-[0_12px_24px_-12px_rgba(0,0,0,0.8)] backdrop-blur">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search circuits, cities or countries" aria-label="Search circuits" autoFocus
            className="h-12 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/70 px-5 text-lg outline-none focus:border-white/60" />
          <button onClick={() => choose('auto')} aria-pressed={current.auto}
            className={`mt-3 flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left transition ${current.auto ? 'bg-white/15 ring-2 ring-white/70' : 'bg-white/5 hover:bg-white/10'}`}>
            <span className="cond rounded bg-[#22c55e] px-1.5 text-sm font-bold text-[#141233]">Auto</span>
            <span className="min-w-0"><span className="font-bold">Follow the calendar</span><span className="text-mute"> · always the next race (now {TRACKS.find((t) => t.id === nextId)?.name})</span></span>
          </button>
        </div>

        {groups.calendar.length > 0 && (
          <section aria-labelledby="g-cal">
            <h2 id="g-cal" className="cond mb-2 mt-2 text-lg font-bold">The {SEASON} calendar</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {groups.calendar.map((t) => (
                <li key={t.id}>
                  <button onClick={() => choose(t.id)} aria-pressed={isOn(t.id)}
                    className={`glass flex w-full items-center gap-3 !rounded-xl p-3 text-left transition hover:bg-white/5 ${isOn(t.id) ? 'ring-2 ring-white/80' : ''}`}>
                    <Outline path={outlines?.[t.id]} color="#f5f3ff" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold leading-tight">{t.name}</span>
                      <span className="block truncate text-sm text-mute">{t.place}, {t.country}</span>
                      <span className="cond mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-mute">
                        Round {t.round} · {fmtDate(t.date)}
                        {t.id === nextId && <span className="rounded bg-[#22c55e] px-1 text-[#141233]">Next race</span>}
                      </span>
                    </span>
                    <span className="cond flex-none rounded bg-white/10 px-1.5 text-xs font-bold">Current</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {groups.recent.length > 0 && (
          <section aria-labelledby="g-recent">
            <h2 id="g-recent" className="cond mb-2 mt-6 text-lg font-bold">Recently dropped</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {groups.recent.map((t) => (
                <li key={t.id}>
                  <button onClick={() => choose(t.id)} aria-pressed={isOn(t.id)}
                    className={`flex w-full items-center gap-3 rounded-xl bg-white/[0.04] p-3 text-left ring-1 ring-white/10 transition hover:bg-white/[0.08] ${isOn(t.id) ? 'ring-2 ring-white/80' : ''}`}>
                    <Outline path={outlines?.[t.id]} color="#b2add6" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold leading-tight">{t.name}</span>
                      <span className="block truncate text-sm text-mute">{t.place}, {t.country}</span>
                      <span className="cond mt-0.5 block text-xs font-semibold text-mute">{t.first}–{t.last}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {groups.retro.length > 0 && (
          <section aria-labelledby="g-retro">
            <h2 id="g-retro" className="cond mb-1 mt-6 text-lg font-bold">From the history books</h2>
            <p className="mb-3 text-sm text-mute">Retro circuits come with the car, kit and look of their era.</p>
            <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {groups.retro.map((t) => {
                const era = eraFor(t);
                return (
                  <li key={t.id}>
                    <motion.button whileHover={{ rotate: -0.6, y: -1 }} whileTap={{ scale: 0.98 }} onClick={() => choose(t.id)} aria-pressed={isOn(t.id)}
                      className={`relative flex w-full items-center gap-3 rounded-lg p-3 text-left text-[#3a2616] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)] ${isOn(t.id) ? 'ring-4 ring-[#b4382c]' : ''}`}
                      style={{ background: 'linear-gradient(135deg,#f3e6c8,#e6d3a8)', boxShadow: 'inset 0 0 0 2px #f8efd9, inset 0 0 0 4px #8a6a42' }}>
                      <Outline path={outlines?.[t.id]} color="#6b4a2a" />
                      <span className="min-w-0 flex-1">
                        <span className="cond block truncate text-lg font-extrabold uppercase italic leading-tight tracking-wide">{t.name}</span>
                        <span className="block truncate text-sm text-[#6b4a2a]">{t.place}, {t.country}</span>
                        <span className="cond mt-0.5 block text-xs font-bold text-[#6b4a2a]">{t.first === t.last ? t.first : `${t.first}–${t.last}`}</span>
                      </span>
                      <span className="cond flex h-12 w-12 flex-none -rotate-12 items-center justify-center rounded-full border-2 border-dashed border-[#f3e6c8] bg-[#b4382c] text-sm font-extrabold text-[#f8efd9] shadow">{ERA_LABEL[era]}</span>
                    </motion.button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {!groups.calendar.length && !groups.recent.length && !groups.retro.length && <p className="glass p-6 text-center">No circuit matches “{q}”.</p>}
        <p className="mt-6 text-center text-xs text-mute">Circuit list: f1db (CC BY 4.0). Track outlines: bacinger/f1-circuits (MIT).</p>
      </div>
    </div>,
    document.body,
  );
}
