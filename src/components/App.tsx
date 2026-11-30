'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import type { F1DB } from '@/lib/data/db';
import type { DailyPoolItem, Mode } from '@/lib/daily/types';
import { loadDailyPool, loadDatabase, loadDenylist } from '@/lib/data/load';
import { dayIndexAt, dayIndexForDate } from '@/lib/daily/schedule';
import { configureAudio, unlockAudio } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import Menu from './Menu';
import Archive from './Archive';
import dynamic from 'next/dynamic';
import { Faq, HowToPlay, SettingsPanel } from './Modals';

// The game screen (matcher, templates, animations) is loaded only when a race starts.
const DailyGame = dynamic(() => import('./DailyGame'), { ssr: false, loading: () => <p className="label animate-pulse py-20 text-center text-2xl text-mute">ROLLING OUT OF THE GARAGE…</p> });

interface Data { db: F1DB; pools: Record<Mode, DailyPoolItem[]>; deny: { input: string; entity: string }[] }

/** Routes on location.hash: '' menu · #daily (Normal) · #niche · #archive · #archive-normal-YYYY-MM-DD · #archive-niche-YYYY-MM-DD · #faq */
function useHash(): [string, (h: string) => void] {
  const [hash, setHash] = useState('');
  useEffect(() => {
    const read = () => setHash(decodeURIComponent(location.hash.replace(/^#/, '')));
    read();
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, []);
  const go = useCallback((h: string) => {
    try { location.hash = h ? `#${h}` : ''; } catch { /* sandboxed */ }
    setHash(h);
    window.scrollTo({ top: 0 });
  }, []);
  return [hash, go];
}

export default function App() {
  const settings = useSettings();
  const reduced = useReducedMotion();
  const [hash, go] = useHash();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [howTo, setHowTo] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dayKey, setDayKey] = useState(() => 0);

  useEffect(() => { settings.hydrate(); }, [settings]);
  useEffect(() => { configureAudio({ enabled: settings.sound, volume: settings.volume }); }, [settings.sound, settings.volume]);
  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', reduced); }, [reduced]);
  useEffect(() => {
    if (settings.hydrated && !settings.seenHowTo) { setHowTo(true); settings.set('seenHowTo', true); }
  }, [settings.hydrated, settings.seenHowTo, settings]);

  // Load the database lazily (after first paint) — never part of first-load JS.
  const load = useCallback(() => {
    setError(null);
    Promise.all([loadDatabase(), loadDailyPool('normal'), loadDailyPool('niche'), loadDenylist()])
      .then(([db, normal, niche, deny]) => setData({ db, pools: { normal, niche }, deny }))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    const id = 'requestIdleCallback' in window ? (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(load) : setTimeout(load, 300);
    return () => { if (typeof id === 'number') clearTimeout(id); };
  }, [load]);

  const route = hash.startsWith('archive-') ? 'archive-day' : hash || 'menu';
  // #archive-niche-2026-11-29, #archive-normal-2026-11-29 (or the older #archive-2026-11-29 = Normal)
  const archiveMatch = route === 'archive-day' ? /^archive-(?:(normal|niche)-)?(\d{4}-\d{2}-\d{2})$/.exec(hash) : null;
  const archiveMode: Mode = (archiveMatch?.[1] as Mode) ?? 'normal';
  const archiveDate = archiveMatch?.[2] ?? null;
  const today = dayIndexAt(Date.now());
  const archiveIdx = archiveDate ? dayIndexForDate(archiveDate) : null;
  const archiveValid = archiveIdx !== null && archiveIdx >= 0 && archiveIdx < today;

  const needsData = route === 'daily' || route === 'niche' || route === 'archive-day';

  return (
    <div className="min-h-screen" onPointerDown={unlockAudio} onKeyDown={unlockAudio}>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <button onClick={() => go('')} className="text-2xl font-black italic tracking-tight" aria-label="GRIDLION menu">GRID<span className="text-[#ff1e2d]">LION</span></button>
          <div className="flex items-center gap-1.5">
            <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={() => settings.set('sound', !settings.sound)} aria-label={settings.sound ? 'Mute sound' : 'Turn sound on'}>{settings.sound ? '🔊' : '🔇'}</button>
            <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={() => setHowTo(true)} aria-label="How to play">?</button>
            <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={() => setSettingsOpen(true)} aria-label="Settings">⚙</button>
          </div>
        </div>
      </header>

      <main className="pt-6">
        <AnimatePresence mode="wait">
          <motion.div key={`${route}-${archiveDate ?? ''}-${dayKey}`} initial={{ opacity: 0, y: reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            {route === 'menu' && <Menu go={go} onHowTo={() => setHowTo(true)} />}
            {route === 'archive' && <Archive go={go} />}
            {route === 'faq' && <Faq />}
            {needsData && !data && (
              <div className="mx-auto max-w-md space-y-3 px-4 py-20 text-center">
                {error ? (
                  <>
                    <p className="text-lg">Couldn&apos;t load the F1 database: {error}</p>
                    <button className="btn btn-red" onClick={load}>RETRY</button>
                  </>
                ) : (
                  <p className="label animate-pulse text-2xl text-mute">WARMING UP THE TYRES…</p>
                )}
              </div>
            )}
            {(route === 'daily' || route === 'niche') && data && (
              <DailyGame key={`${route}${today}-${dayKey}`} db={data.db} deny={data.deny} pool={data.pools[route === 'niche' ? 'niche' : 'normal']} mode={route === 'niche' ? 'niche' : 'normal'}
                dayIndex={today} archive={false} onExit={() => go('')} onArchive={() => go('archive')} />
            )}
            {route === 'archive-day' && data && (archiveValid ? (
              <DailyGame key={`a${archiveMode}${archiveIdx}`} db={data.db} deny={data.deny} pool={data.pools[archiveMode]} mode={archiveMode}
                dayIndex={archiveIdx!} archive onExit={() => go('')} onArchive={() => go('archive')} />
            ) : (
              <p className="px-4 py-20 text-center text-lg">That Grand Prix isn&apos;t in the archive. <button className="underline" onClick={() => go('archive')}>Open the archive</button></p>
            ))}
            {!['menu', 'archive', 'faq', 'daily', 'niche', 'archive-day'].includes(route) && <Menu go={go} onHowTo={() => setHowTo(true)} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-8 text-center text-xs text-mute">
        Unofficial fan game · not affiliated with Formula 1, the FIA or any team · Data: <a className="underline" href="https://github.com/f1db/f1db">f1db</a> (CC BY 4.0)
        {data && <> · updated to {data.db.meta.lastRaceWithResults.year} round {data.db.meta.lastRaceWithResults.round}</>}
      </footer>

      <HowToPlay open={howTo} onClose={() => setHowTo(false)} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      {/* rollover: when the day changes while on the daily page, remount it */}
      <DayWatcher today={today} onChange={() => setDayKey((k) => k + 1)} />
    </div>
  );
}

function DayWatcher({ today, onChange }: { today: number; onChange: () => void }) {
  useEffect(() => {
    const id = setInterval(() => { if (dayIndexAt(Date.now()) !== today) onChange(); }, 5000);
    return () => clearInterval(id);
  }, [today, onChange]);
  return null;
}
