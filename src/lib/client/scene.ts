'use client';
/**
 * One race scene lives behind every screen. Screens drive it through this tiny controller
 * (the engine is attached by <RaceScene/> in the app shell).
 */
import type { RaceSceneEngine, RunKind, SceneEvent } from '../scene/engine';

let engine: RaceSceneEngine | null = null;
let pending: (() => void) | null = null;
const odoListeners = new Set<(m: number) => void>();
const eventListeners = new Set<(e: SceneEvent, k: RunKind) => void>();

export const scene = {
  attach(e: RaceSceneEngine) { engine = e; pending?.(); pending = null; },
  detach(e: RaceSceneEngine) { if (engine === e) engine = null; },
  /** Plays the run for an answer; resolves when it's over (immediately if there's no scene). */
  play(kind: RunKind, meters: number): Promise<void> { return engine ? engine.play(kind, meters) : Promise.resolve(); },
  cruise() { if (engine) engine.cruise(); else pending = () => engine?.cruise(); },
  park() { if (engine) engine.park(); else pending = () => engine?.park(); },
  setOdometer(m: number) { engine?.setOdometer(m); odoListeners.forEach((f) => f(m)); },
  emitOdometer(m: number) { odoListeners.forEach((f) => f(m)); },
  emitEvent(e: SceneEvent, k: RunKind) { eventListeners.forEach((f) => f(e, k)); },
  onOdometer(f: (m: number) => void) { odoListeners.add(f); return () => { odoListeners.delete(f); }; },
  onEvent(f: (e: SceneEvent, k: RunKind) => void) { eventListeners.add(f); return () => { eventListeners.delete(f); }; },
};
