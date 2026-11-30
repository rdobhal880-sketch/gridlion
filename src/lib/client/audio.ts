/**
 * Tiny Web Audio synth — every sound is generated, so there are no audio files to download.
 * Audio stays silent until the first user interaction (browsers require it anyway).
 */
import type { TierId } from '../game/tiers.config';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlocked = false;
let enabled = true;
let volume = 0.6;

export function configureAudio(opts: { enabled: boolean; volume: number }) {
  enabled = opts.enabled;
  volume = opts.volume;
  if (master) master.gain.value = enabled ? volume * 0.5 : 0;
}

/** Call from a click/keydown handler. */
export function unlockAudio() {
  if (unlocked) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? volume * 0.5 : 0;
    master.connect(ctx.destination);
    void ctx.resume();
    unlocked = true;
  } catch { /* no audio */ }
}

const ready = () => (enabled && ctx && master && unlocked ? ctx : null);

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', gain = 0.25, slideTo?: number) {
  const c = ready(); if (!c || !master) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(master);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.02);
}

function noise(start: number, dur: number, gain = 0.3, filterFrom = 4000, filterTo = 300) {
  const c = ready(); if (!c || !master) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(filterFrom, c.currentTime + start);
  f.frequency.exponentialRampToValueAtTime(filterTo, c.currentTime + start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  src.connect(f).connect(g).connect(master);
  src.start(c.currentTime + start);
}

export const sfx = {
  lightOn: () => tone(880, 0, 0.09, 'square', 0.18),
  lightsOut: () => { tone(220, 0, 0.5, 'sawtooth', 0.12, 660); noise(0, 0.5, 0.12, 6000, 800); },
  whoosh: () => noise(0, 0.35, 0.22, 2500, 200),
  tick: () => tone(1400, 0, 0.03, 'square', 0.06),
  error: () => { tone(160, 0, 0.18, 'sawtooth', 0.18); tone(120, 0.12, 0.25, 'sawtooth', 0.15); },
  dnf: () => { noise(0, 0.7, 0.35, 1200, 100); tone(90, 0, 0.5, 'sawtooth', 0.15, 50); },
  pick: () => tone(660, 0, 0.06, 'triangle', 0.15),
  flag: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.18)); },
  tier(id: TierId) {
    const base: Record<TierId, number[]> = {
      grandstand: [330], fanzone: [349, 392], midfield: [392, 440], points: [440, 554], podium: [523, 659, 784],
      frontrow: [554, 698, 830], pole: [587, 740, 880], parcferme: [392, 494, 587, 784], backmarker: [262, 311, 392, 523], purple: [523, 659, 784, 1047, 1319],
    };
    base[id].forEach((f, i) => tone(f, i * 0.07, 0.3, id === 'backmarker' ? 'sawtooth' : 'triangle', 0.16));
    if (id === 'purple') noise(0.05, 0.6, 0.1, 8000, 2000);
    if (id === 'parcferme') noise(0, 0.25, 0.25, 900, 80);
  },
};

export function vibrate(pattern: number | number[], allowed: boolean) {
  if (!allowed) return;
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
