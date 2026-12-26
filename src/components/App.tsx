'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Mode } from '@/lib/daily/types';
import { dayIndexAt, dayIndexForDate } from '@/lib/daily/schedule';
import { configureAudio, unlockAudio } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import { useGarage } from '@/lib/client/garage';
import { fetchGrid } from '@/lib/client/api';
import Menu from './Menu';
import Archive from './Archive';
import RaceScene from './RaceScene';
import GarageSetup from './GarageSetup';
import TrackPicker, { TrackChip } from './TrackPicker';
import { Faq, HowToPlay, SettingsPanel } from './Modals';

const Loading = () => <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Rolling out of the garage…</p>;
const Unlimited = dynamic(() => import('./Unlimited'), { ssr: false, loading: Loading });
const Rooms = dynamic(() => import('./Rooms'), { ssr: false, loading: Loading });
const Leagues = dynamic(() => import('./Leagues'), { ssr: false, loading: Loading });
const Packs = dynamic(() => import('./Packs'), { ssr: false, loading: Loading });
const StatsPage = dynamic(() => import('./StatsPage'), { ssr: false, loading: Loading });
// The game screen is loaded only when a race starts.
const DailyGame = dynamic(() => import('./DailyGame'), { ssr: false, loading: () => <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Rolling out of the garage…</p> });

/** Routes on location.hash: '' menu · #daily (Normal) · #niche · #archive · #archive-normal-YYYY-MM-DD · #archive-niche-YYYY-MM-DD · #faq · #unlimited · #room · #room-CODE · #packs · #pack-ID · #league · #league-CODE · #stats */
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
  const hydrateGarage = useGarage((s) => s.hydrate);
  const reduced = useReducedMotion();
  const [hash, go] = useHash();
  const [howTo, setHowTo] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [dayKey, setDayKey] = useState(0);
  const [today, setToday] = useState<number | null>(null);

  useEffect(() => { settings.hydrate(); hydrateGarage(); setToday(dayIndexAt(Date.now())); }, [settings, hydrateGarage]);
  // Garages saved before drivers wore their own team's kit: look the driver up once.
  const garage = useGarage((s) => s.garage);
  const saveGarage = useGarage((s) => s.save);
  useEffect(() => {
    if (!garage || garage.driverTeamId) return;
    fetchGrid().then((g) => {
      const d = g.drivers.find((x) => x.id === garage.driverId);
      saveGarage({ ...garage, driverTeamId: d?.teamId ?? garage.teamId, nat: d?.nat });
    }).catch(() => { /* try again next visit */ });
  }, [garage, saveGarage]);
  useEffect(() => { configureAudio({ enabled: settings.sound, volume: settings.volume }); }, [settings.sound, settings.volume]);
  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', reduced); }, [reduced]);
  useEffect(() => {
    if (settings.hydrated && !settings.seenHowTo) { setHowTo(true); settings.set('seenHowTo', true); }
  }, [settings.hydrated, settings.seenHowTo, settings]);

  const route = hash.startsWith('archive-') ? 'archive-day' : /^room-[A-Za-z0-9]{5}$/.test(hash) ? 'room' : /^league-[A-Za-z0-9]{6}$/.test(hash) ? 'league' : /^pack-[a-z]+$/.test(hash) ? 'packs' : hash || 'menu';
  const roomCode = /^room-([A-Za-z0-9]{5})$/.exec(hash)?.[1]?.toUpperCase() ?? null;
  const leagueCode = /^league-([A-Za-z0-9]{6})$/.exec(hash)?.[1]?.toUpperCase() ?? null;
  const packId = /^pack-([a-z]+)$/.exec(hash)?.[1] ?? null;
  // #archive-niche-2026-11-29, #archive-normal-2026-11-29 (or the older #archive-2026-11-29 = Normal)
  const archiveMatch = route === 'archive-day' ? /^archive-(?:(normal|niche)-)?(\d{4}-\d{2}-\d{2})$/.exec(hash) : null;
  const archiveMode: Mode = (archiveMatch?.[1] as Mode) ?? 'normal';
  const archiveDate = archiveMatch?.[2] ?? null;
  const archiveIdx = archiveDate ? dayIndexForDate(archiveDate) : null;
  const archiveValid = today !== null && archiveIdx !== null && archiveIdx >= 0 && archiveIdx < today;
  const known = ['menu', 'archive', 'faq', 'daily', 'niche', 'archive-day', 'unlimited', 'room', 'packs', 'league', 'stats'].includes(route);

  return (
    <div className="relative min-h-screen" onPointerDown={unlockAudio} onKeyDown={unlockAudio}>
      <RaceScene />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">Skip to the game</a>
      <header className="on-scene relative z-30">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <button onClick={() => go('')} className={`text-2xl font-black italic tracking-tight transition-opacity ${route === 'menu' ? 'pointer-events-none opacity-0' : ''}`} aria-label="GRIDLION menu" tabIndex={route === 'menu' ? -1 : 0}>GRIDLION</button>
          <div className="flex items-center gap-1.5">
            <TrackChip onOpen={() => setTrackOpen(true)} />
            <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={() => settings.set('sound', !settings.sound)} aria-label={settings.sound ? 'Mute sound' : 'Turn sound on'}>{settings.sound ? '🔊' : '🔇'}</button>
            <button className="btn btn-ghost !min-h-[40px] !px-3.5" onClick={() => setHowTo(true)} aria-label="How to play">?</button>
            <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={() => setSettingsOpen(true)} aria-label="Settings">⚙</button>
          </div>
        </div>
      </header>

      <main id="main" className="on-scene relative z-10">
        <AnimatePresence mode="wait">
          <motion.div key={`${route}-${archiveDate ?? ''}-${roomCode ?? leagueCode ?? packId ?? ''}-${['room', 'unlimited', 'packs'].includes(route) ? 0 : dayKey}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            {(route === 'menu' || !known) && <Menu go={go} onHowTo={() => setHowTo(true)} onGarage={() => setGarageOpen(true)} />}
            {route === 'archive' && <Archive go={go} />}
            {route === 'faq' && <Faq />}
            {route === 'unlimited' && <Unlimited onExit={() => go('')} />}
            {route === 'room' && <Rooms code={roomCode} go={go} />}
            {route === 'packs' && <Packs id={packId} go={go} />}
            {route === 'league' && <Leagues code={leagueCode} go={go} />}
            {route === 'stats' && <StatsPage go={go} />}
            {(route === 'daily' || route === 'niche') && (
              <DailyGame key={`${route}-${dayKey}`} mode={route === 'niche' ? 'niche' : 'normal'} archive={false} onExit={() => go('')} onArchive={() => go('archive')} />
            )}
            {route === 'archive-day' && today !== null && (archiveValid ? (
              <DailyGame key={`a${archiveMode}${archiveDate}`} mode={archiveMode} date={archiveDate!} archive onExit={() => go('')} onArchive={() => go('archive')} />
            ) : (
              <p className="glass relative z-10 mx-auto max-w-md p-6 text-center text-lg">That Grand Prix isn&apos;t in the archive. <button className="underline" onClick={() => go('archive')}>Open the archive</button></p>
            ))}
          </motion.div>
        </AnimatePresence>
      </main>


      <HowToPlay open={howTo} onClose={() => setHowTo(false)} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} onGarage={() => { setSettingsOpen(false); setGarageOpen(true); }} onTrack={() => { setSettingsOpen(false); setTrackOpen(true); }} />
      {trackOpen && <TrackPicker onClose={() => setTrackOpen(false)} />}
      {garageOpen && <GarageSetup editing reduced={reduced} onDone={() => setGarageOpen(false)} onCancel={() => setGarageOpen(false)} />}
      {today !== null && <DayWatcher today={today} onChange={() => { setToday(dayIndexAt(Date.now())); setDayKey((k) => k + 1); }} />}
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
