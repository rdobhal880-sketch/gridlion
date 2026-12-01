'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchGrid, type GridInfo } from '@/lib/client/api';
import { useGarage, type Garage } from '@/lib/client/garage';
import { liveryFor } from '@/lib/teams';
import CarPreview from './CarPreview';
import DriverCam from './DriverCam';
import { SKIN_TONES, defaultSkin } from '@/lib/skin';

/**
 * One-time garage setup: pick a team (your car) and a driver (in your cockpit), from the current
 * grid. Shown before the first race only; Settings can reopen it.
 */
export default function GarageSetup({ onDone, onCancel, reduced, editing = false }: { onDone: () => void; onCancel?: () => void; reduced: boolean; editing?: boolean }) {
  const current = useGarage((s) => s.garage);
  const save = useGarage((s) => s.save);
  const [grid, setGrid] = useState<GridInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'team' | 'driver'>('team');
  const [teamId, setTeamId] = useState<string | null>(current?.teamId ?? null);
  const [driverId, setDriverId] = useState<string | null>(current?.driverId ?? null);
  // Skin tone follows the driver you pick (their own), and can be changed.
  const [skin, setSkin] = useState<number>(current?.skin ?? defaultSkin(current?.driverId));
  const pickDriver = (id: string) => { setDriverId(id); setSkin(defaultSkin(id)); };

  const load = () => { setError(null); fetchGrid().then(setGrid).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && onCancel) onCancel(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onCancel]);

  const teams = grid?.teams ?? [];
  const byTeam = useMemo(() => {
    const m = new Map<string, GridInfo['drivers']>();
    for (const d of grid?.drivers ?? []) m.set(d.teamId, [...(m.get(d.teamId) ?? []), d]);
    return m;
  }, [grid]);
  const driver = grid?.drivers.find((d) => d.id === driverId) ?? null;
  const team = teams.find((t) => t.id === teamId) ?? null;

  const finish = () => {
    if (!grid || !team || !driver) return;
    const g: Garage = {
      teamId: team.id, teamName: team.name, driverId: driver.id, driverName: driver.name, driverFirst: driver.first, driverLast: driver.last,
      number: driver.number, code: driver.code, driverTeamId: driver.teamId, nat: driver.nat, skin, season: grid.season,
    };
    save(g);
    onDone();
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0d0b26]/75 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="garage-title">
      <div className="mx-auto flex min-h-full max-w-4xl flex-col px-4 py-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="cond text-sm font-semibold text-mute">{step === 'team' ? 'Step 1 of 2' : 'Step 2 of 2'}{grid ? ` · ${grid.season} grid` : ''}</p>
            <h1 id="garage-title" className="text-[clamp(1.9rem,5vw,3rem)] font-black italic leading-none">{step === 'team' ? 'Pick your team' : 'Who’s in your cockpit?'}</h1>
            <p className="mt-2 max-w-xl text-mute">
              {step === 'team'
                ? 'This is the car you drive. Better answers take it further down the road.'
                : 'Your favourite driver reacts to every answer you give. Any driver on the grid, any team.'}
              {!editing && ' You only choose once; change it any time in Settings.'}
            </p>
          </div>
          {onCancel && <button className="btn btn-ghost !min-h-[40px] flex-none" onClick={onCancel}>Close</button>}
        </div>

        {!grid && (
          <div className="glass p-8 text-center">
            {error ? (<><p className="mb-3">{error}</p><button className="btn btn-primary" onClick={load}>Try again</button></>) : <p className="cond animate-pulse text-xl text-mute">Loading the grid…</p>}
          </div>
        )}

        <AnimatePresence mode="wait">
          {grid && step === 'team' && (
            <motion.ul key="team" initial={reduced ? { opacity: 0 } : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduced ? 0 : -30 }}
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Teams">
              {teams.map((t) => {
                const lv = liveryFor(t.id);
                const on = t.id === teamId;
                const num = String(byTeam.get(t.id)?.[0]?.number ?? '');
                return (
                  <li key={t.id}>
                    <button onClick={() => setTeamId(t.id)} aria-pressed={on}
                      className={`glass group block w-full p-3 text-left transition ${on ? 'ring-2 ring-offset-0' : 'hover:bg-white/5'}`}
                      style={on ? { boxShadow: `0 0 0 2px ${lv.primary}, 0 20px 50px -24px ${lv.primary}` } : undefined}>
                      <CarPreview livery={lv} number={num} className="transition-transform duration-300 group-hover:translate-x-1" />
                      <span className="mt-2 flex items-center gap-2">
                        <span className="h-4 w-1.5 rounded-sm" style={{ background: lv.primary }} />
                        <span className="font-bold leading-tight">{t.name}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </motion.ul>
          )}
          {grid && step === 'driver' && (
            <motion.div key="driver" initial={reduced ? { opacity: 0 } : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
              <ul className="grid gap-2 sm:grid-cols-2" aria-label="Drivers">
                {teams.map((t) => (byTeam.get(t.id) ?? []).map((d) => {
                  const lv = liveryFor(d.teamId);
                  const on = d.id === driverId;
                  return (
                    <li key={d.id}>
                      <button onClick={() => pickDriver(d.id)} aria-pressed={on}
                        className={`glass flex w-full items-center gap-3 !rounded-xl p-2.5 text-left transition ${on ? '' : 'hover:bg-white/5'}`}
                        style={on ? { boxShadow: `0 0 0 2px ${lv.primary}` } : undefined}>
                        <span className="cond w-10 flex-none text-center text-3xl font-extrabold italic leading-none" style={{ color: lv.primary === '#26272b' || lv.primary === '#141414' || lv.primary === '#1e2a5a' ? lv.accent : lv.primary }}>{d.number ?? '–'}</span>
                        <span className="min-w-0">
                          <span className="block text-sm leading-tight text-mute">{d.first}</span>
                          <span className="block truncate text-lg font-bold uppercase leading-tight">{d.last}</span>
                        </span>
                        <span className="cond ml-auto flex-none text-xs text-mute">{t.name}</span>
                      </button>
                    </li>
                  );
                }))}
              </ul>
              <aside className="glass sticky top-6 hidden h-fit flex-col items-center gap-3 p-4 md:flex" aria-live="polite">
                {driver && team ? (
                  <>
                    <DriverCam mood="pleased" livery={liveryFor(driver.teamId)} number={String(driver.number ?? '')} name={driver.last} nat={driver.nat} reduced={reduced} size={150} skin={skin} />
                    <p className="text-center text-sm text-mute">{driver.name}, driving your {team.name}</p>
                    <SkinPicker value={skin} onChange={setSkin} />
                  </>
                ) : <p className="py-10 text-center text-mute">Pick a driver</p>}
              </aside>
            </motion.div>
          )}
        </AnimatePresence>

        {grid && step === 'driver' && driver && (
          <div className="glass mt-4 flex items-center gap-3 p-3 md:hidden">
            <div className="w-16 flex-none"><DriverCam mood="pleased" livery={liveryFor(driver.teamId)} number={String(driver.number ?? '')} name={driver.last} nat={driver.nat} reduced={reduced} skin={skin} /></div>
            <SkinPicker value={skin} onChange={setSkin} />
          </div>
        )}
        {grid && (
          <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-3 bg-gradient-to-t from-[#0d0b26] via-[#0d0b26]/90 to-transparent px-4 pb-4 pt-8">
            {step === 'driver' ? <button className="btn btn-ghost" onClick={() => setStep('team')}>Back</button> : <span />}
            {step === 'team'
              ? <button className="btn btn-primary min-w-[12rem]" disabled={!teamId} onClick={() => setStep('driver')}>Next: your driver</button>
              : <button className="btn btn-primary min-w-[12rem]" disabled={!driverId} onClick={finish}>{editing ? 'Save garage' : 'Into the car'}</button>}
          </div>
        )}
        {grid && <p className="text-center text-xs text-mute">Grid as of the {grid.asOf}. It updates as the season goes on.</p>}
      </div>
    </div>,
    document.body,
  );
}

function SkinPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div>
      <p className="cond mb-1 text-sm font-semibold text-mute">Skin tone</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Skin tone">
        {SKIN_TONES.map((t, i) => (
          <button key={t.name} role="radio" aria-checked={i === value} aria-label={t.name} title={t.name} onClick={() => onChange(i)}
            className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-[#1e1b46] transition ${i === value ? 'ring-2 ring-white' : 'ring-1 ring-white/20 hover:ring-white/60'}`}
            style={{ background: `linear-gradient(135deg, ${t.light}, ${t.base} 55%, ${t.shade})` }} />
        ))}
      </div>
    </div>
  );
}
