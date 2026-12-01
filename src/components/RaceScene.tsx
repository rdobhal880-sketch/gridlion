'use client';
import { useEffect, useRef } from 'react';
import { RaceSceneEngine } from '@/lib/scene/engine';
import { scene } from '@/lib/client/scene';
import { carNumber, garageSkin, kitTeam, useGarage } from '@/lib/client/garage';
import { SKIN_TONES } from '@/lib/skin';
import { liveryFor } from '@/lib/teams';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import { sfx, vibrate } from '@/lib/client/audio';
import { useTrack } from '@/lib/client/track';

/** Neutral show-car livery until the player picks a team. */
const SHOW_CAR = { primary: '#e9e7f5', secondary: '#1d1a40', accent: '#ff2d3d' };

/** The full-screen circuit behind the whole app. Purely decorative: hidden from assistive tech. */
export default function RaceScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RaceSceneEngine | null>(null);
  const garage = useGarage((s) => s.garage);
  const track = useTrack();
  const haptics = useSettings((s) => s.haptics);
  const reduced = useReducedMotion();

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let e: RaceSceneEngine;
    try {
      e = new RaceSceneEngine(c, { livery: SHOW_CAR, number: '1', reduced, look: track.look, era: track.era }, {
        onOdometer: (m) => scene.emitOdometer(m),
        onEvent: (ev, kind) => scene.emitEvent(ev, kind),
      });
    } catch { return; }
    engineRef.current = e;
    scene.attach(e);
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => { clearTimeout(t); t = setTimeout(() => e.resize(), 120); };
    addEventListener('resize', onResize);
    return () => { removeEventListener('resize', onResize); scene.detach(e); e.destroy(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setLivery(garage ? liveryFor(garage.teamId) : SHOW_CAR, garage ? carNumber(garage) : '1', garage ? liveryFor(kitTeam(garage)) : undefined, garage ? SKIN_TONES[garageSkin(garage)].base : undefined);
  }, [garage]);
  useEffect(() => { engineRef.current?.setTrack(track.look, track.era); }, [track]);
  useEffect(() => { engineRef.current?.setReduced(reduced); }, [reduced]);

  // Sound + haptics for scene moments.
  useEffect(() => scene.onEvent((ev, kind) => {
    const intensity = { none: 0.3, blowout: 0.35, q2: 0.45, q3: 0.6, winner: 0.8, grandslam: 1 }[kind];
    if (ev === 'launch') sfx.engine(intensity, kind === 'grandslam' ? 4.4 : kind === 'winner' ? 3.6 : kind === 'none' ? 1.6 : 2.6);
    if (ev === 'burst') { sfx.burst(); vibrate([40, 30, 90], haptics); }
    if (ev === 'stall') sfx.dnf();
    if (ev === 'eject') { sfx.crash(); vibrate([80, 40, 160], haptics); }
    if (ev === 'redflag') sfx.redflag();
    if (ev === 'firework') sfx.firework();
    if (ev === 'drs') vibrate(30, haptics);
  }), [haptics]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-[100lvh] w-screen" />;
}
