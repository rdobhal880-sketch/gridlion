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
  /** Stage fanfare, played when the result card lands. */
  tier(id: TierId | 'none') {
    const base: Record<TierId | 'none', number[]> = {
      none: [196, 147], blowout: [262, 220], q2: [392, 440], q3: [523, 659, 784], winner: [523, 659, 784, 1047], grandslam: [523, 659, 784, 1047, 1319, 1568],
    };
    base[id].forEach((f, i) => tone(f, i * 0.08, 0.32, id === 'blowout' || id === 'none' ? 'sawtooth' : 'triangle', 0.15));
    if (id === 'grandslam') noise(0.05, 0.8, 0.1, 9000, 2500);
  },
  /** Engine: a rising sawtooth through a low-pass, length and pitch scaled by how far the car goes. */
  engine(intensity: number, seconds: number) {
    const c = ready(); if (!c || !master) return;
    const t0 = c.currentTime;
    const o = c.createOscillator();
    const o2 = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    const lo = 70, hi = 160 + 260 * intensity;
    o.frequency.setValueAtTime(lo, t0);
    o.frequency.exponentialRampToValueAtTime(hi, t0 + seconds * 0.45);
    o.frequency.exponentialRampToValueAtTime(hi * 0.8, t0 + seconds * 0.6);
    o.frequency.exponentialRampToValueAtTime(hi * 1.08, t0 + seconds * 0.8);
    o.frequency.exponentialRampToValueAtTime(lo * 1.4, t0 + seconds);
    o2.frequency.setValueAtTime(lo / 2, t0);
    o2.frequency.exponentialRampToValueAtTime(hi / 2, t0 + seconds * 0.45);
    o2.frequency.exponentialRampToValueAtTime(lo * 0.7, t0 + seconds);
    f.type = 'lowpass'; f.frequency.setValueAtTime(900 + 1600 * intensity, t0); f.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.08);
    g.gain.setValueAtTime(0.11, t0 + seconds * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    o.connect(f); o2.connect(f); f.connect(g).connect(master);
    o.start(t0); o2.start(t0); o.stop(t0 + seconds + 0.05); o2.stop(t0 + seconds + 0.05);
  },
  /** Tyre blowout: a sharp pop, then a flapping rumble. */
  burst: () => { noise(0, 0.09, 0.6, 9000, 1500); noise(0.08, 1.1, 0.25, 700, 60); tone(70, 0.05, 0.6, 'sawtooth', 0.12, 40); },
  /** Team-radio squelch. */
  radio: () => { noise(0, 0.07, 0.12, 5000, 2500); tone(1800, 0.0, 0.05, 'square', 0.03); },
  /** Crowd roar for big results. */
  crowd: (strength = 1) => noise(0, 1.6, 0.16 * strength, 1400, 500),
  /** The stop: a crunch and a thud. */
  crash: () => { noise(0, 0.35, 0.5, 2500, 120); tone(60, 0, 0.4, 'sawtooth', 0.2, 35); },
  /** Red flag: an alternating warning tone. */
  redflag: () => { [880, 660, 880, 660].forEach((f, i) => tone(f, i * 0.18, 0.16, 'square', 0.08)); },
  firework: () => { noise(0, 0.05, 0.4, 7000, 1500); noise(0.05, 0.7, 0.12, 5000, 800); },
};

export function vibrate(pattern: number | number[], allowed: boolean) {
  if (!allowed) return;
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
