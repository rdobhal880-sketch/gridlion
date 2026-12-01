'use client';
/** The circuit behind the game: the player's pick, or the next race on the calendar. */
import { useMemo } from 'react';
import { defaultTrackId, eraFor, lookFor, trackById, TRACKS, type Era, type TrackLook, type TrackMeta } from '../scene/looks';
import { useSettings } from './settings';

export interface TrackState { id: string; auto: boolean; meta: TrackMeta; look: TrackLook; era: Era }

export function resolveTrack(setting: string, now = Date.now()): TrackState {
  const auto = !setting || setting === 'auto' || !trackById(setting);
  const id = auto ? defaultTrackId(now) : setting;
  const meta = trackById(id) ?? TRACKS[0];
  return { id: meta.id, auto, meta, look: lookFor(meta), era: eraFor(meta) };
}

export function useTrack(): TrackState {
  const setting = useSettings((s) => s.track);
  return useMemo(() => resolveTrack(setting), [setting]);
}
