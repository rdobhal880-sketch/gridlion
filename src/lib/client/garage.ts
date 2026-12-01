'use client';
/**
 * The player's garage: favourite team (the car's livery) and favourite driver (in the cockpit,
 * reacting to every answer). Chosen once, before the first race; changeable in Settings.
 */
import { create } from 'zustand';
import { readJSON, writeJSON } from './storage';
import { skinFor } from '../skin';

export interface Garage {
  teamId: string;
  teamName: string;
  driverId: string;
  driverName: string;
  driverFirst: string;
  driverLast: string;
  number: number | null;
  code: string | null;
  /** The team the driver races for (their kit colours), and their nationality (flag patch). */
  driverTeamId?: string;
  nat?: string;
  /** Skin tone of the pixel driver (index into SKIN_TONES); defaults to the driver's own. */
  skin?: number;
  /** Season of the grid it was picked from. */
  season: number;
}

const KEY = 'gridlion:garage';

interface GarageStore {
  garage: Garage | null;
  hydrated: boolean;
  hydrate(): void;
  save(g: Garage): void;
}

export const useGarage = create<GarageStore>((set, get) => ({
  garage: null,
  hydrated: false,
  hydrate() {
    if (get().hydrated) return;
    const g = readJSON<Garage | null>(KEY, null);
    set({ garage: g && g.teamId && g.driverId ? g : null, hydrated: true });
  },
  save(g) {
    writeJSON(KEY, g);
    set({ garage: g });
  },
}));

/** Number painted on the car: the driver's race number, else their initials. */
/** The driver's kit colours: their own team, falling back to the chosen car's team. */
export const kitTeam = (g: Garage | null) => g?.driverTeamId ?? g?.teamId ?? null;

/** The pixel driver's skin tone: the player's choice, else the driver's own. */
export const garageSkin = (g: Garage | null) => skinFor(g?.driverId, g?.skin);

export const carNumber = (g: Garage | null) => (g?.number != null ? String(g.number) : g?.code?.slice(0, 3) ?? '1');
