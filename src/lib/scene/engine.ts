/**
 * THE RACE SCENE — a side-on, broadcast-style tracking shot of the player's car at the circuit
 * they picked, drawn on one <canvas>. Every answer is a run: the better the stage, the faster and
 * further the car goes, and each stage has its own moment. A timeout is a red flag: a puncture,
 * a spin, and the driver is thrown out of the car (unhurt, if a little dizzy).
 *
 * Layers, back to front (each scrolls at its own parallax factor):
 *   sky + clouds/stars → far horizon (mountains, hills, city, desert…) + far landmarks →
 *   near scenery (trees, palms, buildings, water, near landmarks) → floodlights → grandstands →
 *   barrier + run-off → track + kerbs + objects → car → particles → foreground → weather → film grade
 *
 * Every circuit has a look (see looks.ts); old circuits bring their era's car, barriers, crowds and
 * a film grade. Static layers are pre-rendered into tiles; the frame loop only blits and composes.
 * Reduced motion: nothing scrolls, shakes or flashes; the scene is redrawn only when it changes.
 */
import { CAR_H, CAR_LEN, WHEEL_R, drawWheel } from './car';
import { DESIGNS, drawDriverFigure, type CarDesign } from './designs';
import type { Era, Far, Landmark, Mid, SceneTime, TrackLook } from './looks';
import type { Livery } from '../teams';
import type { TierId } from '../game/tiers.config';

export type RunKind = TierId | 'none';
export type SceneEvent = 'launch' | 'burst' | 'drs' | 'finish' | 'firework' | 'stall' | 'eject' | 'redflag' | 'done';

interface Profile { peak: number; dur: number; acc: number }
const IDLE_V = 9; // m/s while you think
const PROFILES: Record<RunKind, Profile> = {
  none: { peak: 36, dur: 5.0, acc: 0.6 },
  blowout: { peak: 46, dur: 3.0, acc: 0.75 },
  q2: { peak: 52, dur: 2.6, acc: 0.9 },
  q3: { peak: 66, dur: 3.0, acc: 1.0 },
  winner: { peak: 82, dur: 3.8, acc: 1.1 },
  grandslam: { peak: 96, dur: 4.6, acc: 1.15 },
};
const BURST_AT = 0.8;
const DRS_AT = 1.1;
// red flag timeline
const POP_AT = 0.7;
const STOP_AT = 1.72;
const FLAG_AT = 1.95;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Car speed (m/s) at time t of a run. Pure, so the distance can be integrated up front. */
export function speedAt(kind: RunKind, t: number): number {
  const p = PROFILES[kind];
  if (kind === 'none') {
    if (t < POP_AT) return IDLE_V + (p.peak - IDLE_V) * smooth(0, p.acc, t);
    return Math.max(0, p.peak * (1 - smooth(POP_AT + 0.02, STOP_AT, t)));
  }
  if (kind === 'blowout') {
    if (t < BURST_AT) return IDLE_V + (p.peak - IDLE_V) * smooth(0, p.acc, t);
    const vb = IDLE_V + (p.peak - IDLE_V) * smooth(0, p.acc, BURST_AT);
    const limp = 5 + (vb - 5) * Math.exp(-(t - BURST_AT) * 2.4);
    return limp + (IDLE_V * 0.7 - limp) * smooth(p.dur - 0.7, p.dur, t);
  }
  const rise = smooth(0, p.acc, t);
  const fall = 1 - smooth(p.dur - 1.1, p.dur, t);
  const drs = kind === 'grandslam' ? 14 * smooth(DRS_AT, DRS_AT + 0.6, t) : 0;
  return IDLE_V + (p.peak + drs - IDLE_V) * rise * fall;
}

interface Run {
  kind: RunKind; t: number; dur: number;
  meters: number; odoStart: number;
  travel: number; travelled: number;
  fired: Set<string>;
  resolve: () => void;
}

type PKind = 'spark' | 'smoke' | 'debris' | 'confetti' | 'ember' | 'rocket' | 'spray';
interface Particle { k: PKind; x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; rot: number; vr: number }
interface WorldObject { kind: 'finish' | 'marshal' | 'skid'; x: number }
interface Ejected { x: number; y: number; vx: number; vy: number; rot: number; vr: number; state: 'air' | 'slide' | 'sit'; bounces: number; t: number }

// ------------------------------------------------------------------ colours by time of day
interface Palette {
  sky: [number, string][]; horizon: string; sun: string | null; sunX: number; stars: boolean; lights: boolean; litWindows: boolean;
  far: string; city: string; window: string; tree: string; trunk: string; hill: string; sand: string; water: string; waterHi: string;
  stand: string; standShade: string; roof: string; fence: string; barrier: string; asphalt: string; asphaltHi: string; line: string; grass: string;
  cloud: string | null; glow: string | null; snow: string;
}
const PAL: Record<SceneTime, Palette> = {
  day: {
    sky: [[0, '#2d6cc6'], [0.55, '#73afe8'], [1, '#d6ecfa']], horizon: '#cfe6f7', sun: 'rgba(255,252,235,0.55)', sunX: 0.8, stars: false, lights: false, litWindows: false,
    far: '#8aa3bf', city: '#7d8ea8', window: '#d9e6f2', tree: '#3d6b3a', trunk: '#4a3a2a', hill: '#5c8a5b', sand: '#d9b77a', water: '#2f7fc0', waterHi: '#bfe3ff',
    stand: '#566176', standShade: '#3b4456', roof: '#e3e6eb', fence: 'rgba(60,70,90,0.28)', barrier: '#2b3140', asphalt: '#45474e', asphaltHi: '#50525a', line: '#ffffff', grass: '#3f8a3e',
    cloud: 'rgba(255,255,255,0.85)', glow: null, snow: '#f4f7fb',
  },
  dusk: {
    sky: [[0, '#0d0b26'], [0.42, '#1f1748'], [0.7, '#4a2361'], [0.86, '#a3405e'], [0.95, '#e0714d'], [1, '#f6a554']], horizon: '#e0714d', sun: 'rgba(255,170,90,0.55)', sunX: 0.72, stars: true, lights: true, litWindows: true,
    far: '#2a1c47', city: '#1b1336', window: '#ffd27a', tree: '#140f2a', trunk: '#120d24', hill: '#22183d', sand: '#4a2f45', water: '#2a2357', waterHi: '#f6a554',
    stand: '#231d3f', standShade: '#151129', roof: '#2e2752', fence: 'rgba(200,200,230,0.22)', barrier: '#1a1832', asphalt: '#2a2a33', asphaltHi: '#33333e', line: '#e9e7f5', grass: '#173d2a',
    cloud: null, glow: 'rgba(255,140,90,0.25)', snow: '#c7b6d8',
  },
  night: {
    sky: [[0, '#03020c'], [0.6, '#0b0a22'], [1, '#2a1d4a']], horizon: '#2a1d4a', sun: null, sunX: 0.5, stars: true, lights: true, litWindows: true,
    far: '#120e28', city: '#0d0b20', window: '#ffe1a0', tree: '#08100d', trunk: '#060a08', hill: '#0e0c20', sand: '#2a2030', water: '#0a1430', waterHi: '#ffcf7a',
    stand: '#1b1830', standShade: '#0f0d1e', roof: '#26223f', fence: 'rgba(200,200,230,0.2)', barrier: '#15132a', asphalt: '#26262e', asphaltHi: '#2f2f39', line: '#e9e7f5', grass: '#0f2a1c',
    cloud: null, glow: 'rgba(255,170,110,0.28)', snow: '#7c7a96',
  },
  overcast: {
    sky: [[0, '#5f6874'], [0.6, '#9aa2ac'], [1, '#c4c9cf']], horizon: '#c4c9cf', sun: null, sunX: 0.5, stars: false, lights: false, litWindows: false,
    far: '#8c969f', city: '#7a838e', window: '#c9d0d8', tree: '#3c5040', trunk: '#3a3229', hill: '#5f7363', sand: '#bba98a', water: '#55707f', waterHi: '#d5e1e8',
    stand: '#535b68', standShade: '#3a414d', roof: '#cfd3d8', fence: 'rgba(50,55,65,0.3)', barrier: '#2b3038', asphalt: '#3f4147', asphaltHi: '#484a51', line: '#f2f2f2', grass: '#3e6b3f',
    cloud: 'rgba(120,128,138,0.9)', glow: null, snow: '#eef1f4',
  },
};

const CROWD = ['#ff2d3d', '#ff8000', '#00a19c', '#1e5bc6', '#ffd60a', '#f5f3ff', '#e10600', '#0090ff', '#52e252', '#ff87bc', '#26272b', '#c8ccce'];
const CROWD_OLD = ['#e8e1d0', '#7a6a55', '#3f4a5a', '#b8a888', '#5a3e2b', '#d9d2c3', '#8a2a2a', '#2f3f2f'];
const BOARDS = ['GRIDLION', 'RARER GOES FURTHER', 'BOX BOX', 'DRS ZONE', 'TURN 1', 'PIT LANE', 'SECTOR 2', 'NAME IT', 'GO FURTHER'];
const BOARDS_OLD = ['GRIDLION', 'MOTOR OIL', 'RACING TYRES', 'PETROL', 'SPARK PLUGS', 'GRAND PRIX', 'BRAKES'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexMix(a: string, b: string, k: number) {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (sh: number) => Math.round(((na >> sh) & 255) * (1 - k) + ((nb >> sh) & 255) * k);
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export interface SceneHooks {
  onOdometer?: (meters: number) => void;
  onEvent?: (e: SceneEvent, kind: RunKind) => void;
}

/** Where landmarks sit on the first screen: the sides stay visible around the cards. */
const SPOTS = [0.86, 0.13, 0.5];

/** The nearest step to `step` that repeats a whole number of times across `total` (seamless tiles). */
const fit = (total: number, step: number) => total / Math.max(1, Math.round(total / step));
/** Angular frequency close to 1/`wavelength` that completes whole cycles across `total`. */
const cyc = (total: number, wavelength: number) => (Math.PI * 2 * Math.max(1, Math.round(total / (Math.PI * 2 * wavelength)))) / total;
/** Widths from `next()` until they cover `total`, then scaled so they add up to exactly `total`. */
function rowFit(total: number, next: () => number): number[] {
  const ws: number[] = [];
  let sum = 0;
  while (sum < total) { const w = next(); ws.push(w); sum += w; }
  if (ws.length > 1 && sum - total > ws[ws.length - 1] / 2) { sum -= ws.pop()!; }
  return ws.map((w) => (w * total) / sum);
}

const NEAR_LANDMARKS: Landmark[] = ['ferris', 'arch', 'banking', 'stadium', 'hangar', 'windmill', 'lighthouse', 'tower', 'pagoda', 'sakhir', 'wings', 'leafroof', 'oldwalls', 'ship', 'bridge', 'dome'];

const DEFAULT_LOOK: TrackLook = { time: 'dusk', far: ['city'], mid: 'palms', water: true, yachts: true, landmarks: ['arch'], stands: 'modern', barrier: 'tecpro', kerb: ['#e8182a', '#f5f3ff'], runoff: 'gravel' };

export class RaceSceneEngine {
  private g: CanvasRenderingContext2D;
  private dpr = 1;
  private W = 0;
  private H = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private dirty = true;

  private livery: Livery;
  private kit: Livery | null = null;
  private skin: string | undefined;
  private number: string;
  private reduced: boolean;
  private look: TrackLook = DEFAULT_LOOK;
  private era: Era = 'modern';
  private design: CarDesign = DESIGNS.modern;
  private pal: Palette = PAL.dusk;

  // layout (css px)
  private carLen = 260;
  private ppm = 46;
  private ground = 0;
  private trackTop = 0;
  private trackH = 0;
  private carGround = 0;
  private barrierTop = 0;
  private fenceTop = 0;
  private standTop = 0;
  private standBottom = 0;
  private midBottom = 0;
  private horizon = 0;

  // tiles
  private tFar: HTMLCanvasElement | null = null;
  private tMid: HTMLCanvasElement | null = null;
  private tStand: HTMLCanvasElement | null = null;
  private tStandBlur: HTMLCanvasElement | null = null;
  private tFence: HTMLCanvasElement | null = null;
  private tFenceBlur: HTMLCanvasElement | null = null;
  private tAsphalt: HTMLCanvasElement | null = null;
  private tGrain: HTMLCanvasElement | null = null;
  private skyGrad: CanvasGradient | null = null;
  private stars: { x: number; y: number; r: number; p: number }[] = [];
  private clouds: { x: number; y: number; w: number; h: number; s: number; sprite: HTMLCanvasElement }[] = [];
  private rain: { x: number; y: number; l: number }[] = [];

  // motion state
  private v = 0;
  private target: 'cruise' | 'park' = 'park';
  private scroll = 0;
  private wheelAngle = 0;
  private pitch = 0;
  private prevV = 0;
  private surge = 0;
  private shake = 0;
  private flash = { color: '#fff', a: 0 };
  private flat = false;
  private frontFlat = false;
  private spin = 1;
  private drs = false;
  private glove = 0;
  private ejected: Ejected | null = null;
  private redFlag = 0;
  private run: Run | null = null;
  private odometer = 0;
  private particles: Particle[] = [];
  private objects: WorldObject[] = [];
  private flagWave = 0;

  constructor(private canvas: HTMLCanvasElement, opts: { livery: Livery; number: string; reduced: boolean; look?: TrackLook; era?: Era }, private hooks: SceneHooks = {}) {
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('Canvas 2D not supported');
    this.g = g;
    this.livery = opts.livery;
    this.number = opts.number;
    this.reduced = opts.reduced;
    if (opts.look) this.look = opts.look;
    if (opts.era) { this.era = opts.era; this.design = DESIGNS[opts.era]; }
    this.pal = PAL[this.look.time];
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    try { void document.fonts?.ready.then(() => { this.buildTiles(); this.dirty = true; }); } catch { /* ignore */ }
  }

  // ---------------------------------------------------------------- public API
  setLivery(livery: Livery, number: string, kit?: Livery, skin?: string) { this.livery = livery; this.number = number; this.kit = kit ?? null; this.skin = skin; this.dirty = true; }
  setReduced(reduced: boolean) { this.reduced = reduced; this.dirty = true; }
  setOdometer(m: number) { this.odometer = m; }
  /** Switch circuit: scenery, time of day, and the era's car. */
  setTrack(look: TrackLook, era: Era) {
    this.look = look;
    this.era = era;
    this.design = DESIGNS[era];
    this.pal = PAL[look.time];
    this.objects = [];
    this.layout();
    this.buildTiles();
    this.dirty = true;
  }

  cruise() {
    this.target = 'cruise'; this.flat = false; this.frontFlat = false; this.spin = 1; this.drs = false; this.glove = 0; this.ejected = null; this.redFlag = 0; this.dirty = true;
    for (const p of this.particles) if (p.k === 'confetti' || p.k === 'ember') p.max = Math.min(p.max, p.life + 0.6);
  }
  park() { this.target = 'park'; this.dirty = true; }

  play(kind: RunKind, meters: number): Promise<void> {
    if (this.run) { this.run.resolve(); this.finishRun(); }
    const p = PROFILES[kind];
    let travel = 0;
    for (let t = 0; t < p.dur; t += 1 / 240) travel += speedAt(kind, t) / 240;
    return new Promise((resolve) => {
      this.run = { kind, t: 0, dur: p.dur, meters, odoStart: this.odometer, travel, travelled: 0, fired: new Set(), resolve };
      this.flat = false; this.frontFlat = false; this.spin = 1; this.drs = false; this.glove = 0; this.ejected = null; this.redFlag = 0;
      this.dirty = true;
      if (kind === 'winner' || kind === 'grandslam') this.spawnFinish(kind);
      if (this.reduced) {
        this.odometer += meters;
        this.hooks.onOdometer?.(this.odometer);
        this.hooks.onEvent?.('done', kind);
        this.run = null;
        if (kind === 'blowout') this.flat = true;
        if (kind === 'none') { this.frontFlat = true; this.redFlag = 1; }
        if (kind === 'winner' || kind === 'grandslam') this.glove = 1;
        if (kind === 'grandslam') this.drs = true;
        resolve();
      }
    });
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.W = Math.max(320, Math.round(r.width || innerWidth));
    this.H = Math.max(320, Math.round(r.height || innerHeight));
    this.dpr = Math.min(this.W > 1400 ? 1.5 : 2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.layout();
    this.buildTiles();
    this.dirty = true;
  }

  private layout() {
    const narrow = this.W < 700;
    this.carLen = narrow ? Math.min(260, Math.max(165, this.W * 0.48)) : Math.min(380, Math.max(210, Math.min(this.W * 0.27, this.H * 0.31)));
    const L = this.carLen;
    this.ppm = L / 5.6;
    this.ground = this.H - Math.max(12, L * 0.06);
    this.trackH = L * 0.4;
    this.trackTop = this.ground - this.trackH;
    this.carGround = this.trackTop + this.trackH * 0.72;
    this.barrierTop = this.trackTop - L * 0.14;
    this.fenceTop = this.barrierTop - L * 0.2;
    this.standBottom = this.barrierTop - L * 0.02;
    this.standTop = this.standBottom - L * 0.46;
    this.midBottom = this.standTop + L * 0.1;
    this.horizon = this.standTop - (this.look.water ? L * 0.1 : 0) + L * 0.03;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.run?.resolve();
    this.run = null;
  }

  // ---------------------------------------------------------------- tiles
  /**
   * An offscreen tile. Repeating scenery passes `wrap`: the tile is drawn again one width to the
   * left and right, so anything crossing an edge reappears on the other side and the strip joins
   * without a seam.
   */
  private tile(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, wrap = false) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * this.dpr));
    c.height = Math.max(1, Math.ceil(h * this.dpr));
    const g = c.getContext('2d')!;
    g.scale(c.width / w, c.height / h);
    draw(g);
    if (wrap) for (const dx of [-w, w]) { g.save(); g.translate(dx, 0); draw(g); g.restore(); }
    return c;
  }

  private motionBlur(src: HTMLCanvasElement, span: number) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d')!;
    const n = 12;
    const step = (span * this.dpr) / n;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1 / n;
    for (let i = 0; i < n; i++) {
      const dx = Math.round(i * step);
      g.drawImage(src, dx, 0);
      g.drawImage(src, dx - src.width, 0);
    }
    return c;
  }

  private buildTiles() {
    const { W, H, carLen: L, pal, look } = this;
    this.skyGrad = this.g.createLinearGradient(0, 0, 0, this.horizon + L * 0.05);
    for (const [o, c] of pal.sky) this.skyGrad.addColorStop(o, c);
    const rs = rng(7);
    this.stars = Array.from({ length: Math.round((W * H) / 9000) }, () => ({ x: rs() * W, y: rs() * this.horizon * 0.75, r: rs() * 1.2 + 0.3, p: rs() * 6.28 }));
    const rc = rng(31);
    const over = look.time === 'overcast';
    const nClouds = over ? 16 : look.time === 'day' ? 7 : 0;
    this.clouds = Array.from({ length: nClouds }, (_, i) => {
      const w = L * (over ? 1.4 + rc() * 1.8 : 0.7 + rc() * 1.2), h = w * (over ? 0.32 : 0.42);
      return { x: rc() * W * 1.5, y: (over ? -h * 0.2 : 0) + rc() * this.horizon * (over ? 0.5 : 0.45), w, h, s: 0.3 + rc() * 0.6, sprite: this.cloudSprite(w, h, over, 100 + i) };
    });
    const rr = rng(53);
    this.rain = look.rain ? Array.from({ length: Math.round((W * H) / 2600) }, () => ({ x: rr() * W, y: rr() * H, l: 8 + rr() * 14 })) : [];

    this.tFar = this.buildFar();
    this.tMid = this.buildMid();
    this.tStand = this.buildStands();
    this.tFence = this.buildFence();
    this.tStandBlur = this.motionBlur(this.tStand, 26);
    this.tFenceBlur = this.motionBlur(this.tFence, 70);
    this.tAsphalt = this.tile(512, Math.ceil(this.trackH), (g) => {
      const r = rng(3);
      const old = this.era === '50s' || this.era === '60s';
      const grad = g.createLinearGradient(0, 0, 0, this.trackH);
      grad.addColorStop(0, old ? hexMix(pal.asphalt, '#8a8a80', 0.25) : pal.asphalt);
      grad.addColorStop(0.55, old ? hexMix(pal.asphaltHi, '#8a8a80', 0.25) : pal.asphaltHi);
      grad.addColorStop(1, pal.asphalt);
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, this.trackH);
      for (let k = 0; k < 900; k++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
        g.fillRect(r() * 512, r() * this.trackH, 1.5, 1.5);
      }
      if (old) for (let k = 0; k < 8; k++) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.beginPath(); g.ellipse(r() * 512, r() * this.trackH, 20 + r() * 40, 4 + r() * 6, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = look.rain ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.22)';
      g.fillRect(0, this.trackH * 0.58, 512, this.trackH * 0.22);
      if (look.rain) { g.fillStyle = 'rgba(180,200,220,0.08)'; g.fillRect(0, 0, 512, this.trackH); }
    }, true);
    if (!this.tGrain) {
      this.tGrain = document.createElement('canvas');
      this.tGrain.width = this.tGrain.height = 256;
      const gg = this.tGrain.getContext('2d')!;
      const r = rng(99);
      for (let k = 0; k < 5000; k++) { gg.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.16)'; gg.fillRect(r() * 256, r() * 256, 1, 1); }
    }
  }

  /** A soft, puffy cloud: overlapping lit circles with a flat, shaded base. */
  private cloudSprite(w: number, h: number, over: boolean, seed: number) {
    return this.tile(w, h, (g) => {
      const r = rng(seed);
      const top = over ? '#c3c9d1' : '#ffffff', bottom = over ? '#8a929d' : '#dfe8f2';
      const n = 6 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const cx = w * (0.15 + 0.7 * (k / (n - 1))) + (r() - 0.5) * w * 0.08;
        const rad = h * (0.28 + r() * 0.22) * (1 - Math.abs(k / (n - 1) - 0.5) * 0.9);
        const cy = Math.max(rad + 1, h * 0.68 - rad * 0.55); // keep every puff inside the sprite (no flat, clipped tops)
        const gr = g.createRadialGradient(cx - rad * 0.3, cy - rad * 0.4, rad * 0.1, cx, cy, rad);
        gr.addColorStop(0, top);
        gr.addColorStop(1, bottom);
        g.fillStyle = gr;
        g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
      }
      if (!over) {
        const base = g.createLinearGradient(0, h * 0.5, 0, h * 0.75);
        base.addColorStop(0, bottom); base.addColorStop(1, '#cdd8e4');
        g.fillStyle = base;
        g.beginPath(); g.ellipse(w * 0.5, h * 0.62, w * 0.34, h * 0.1, 0, 0, Math.PI * 2); g.fill();
      }
    });
  }

  // ------------------------------------------------ far horizon
  private buildFar() {
    const { carLen: L, look } = this;
    const FW = Math.ceil(Math.max(2400, this.W * 1.6));
    const FH = L * 1.6;
    return this.tile(FW, FH, (g) => {
      const n = look.far.length;
      look.far.forEach((layer, i) => {
        const depth = n > 1 ? 1 - i / (n - 1) : 0.4; // 1 = farthest
        this.drawFarLayer(g, layer, FW, FH, L, depth, 11 + i * 17);
      });
      const far = look.landmarks.filter((l) => !NEAR_LANDMARKS.includes(l));
      far.forEach((lm, k) => this.drawLandmark(g, lm, this.W * SPOTS[k % SPOTS.length], FH, L, false));
      if (look.haze) { const hz = g.createLinearGradient(0, FH * 0.4, 0, FH); hz.addColorStop(0, 'rgba(230,220,200,0)'); hz.addColorStop(1, 'rgba(230,220,200,0.45)'); g.fillStyle = hz; g.fillRect(0, 0, FW, FH); }
    }, true);
  }

  private drawFarLayer(g: CanvasRenderingContext2D, layer: Far, FW: number, FH: number, L: number, depth: number, seed: number) {
    const pal = this.pal;
    const r = rng(seed);
    const haze = 0.15 + depth * 0.45;
    const col = (c: string) => hexMix(c, pal.horizon, haze);
    switch (layer) {
      case 'mountains': {
        g.fillStyle = col(pal.far);
        g.beginPath();
        g.moveTo(0, FH);
        g.lineTo(0, FH - L * 0.3);
        let x = L * 0.2;
        const peaks: [number, number][] = [];
        while (x <= FW + 60) {
          const h = FH - L * (0.55 + r() * 0.7);
          g.lineTo(x, h);
          peaks.push([x, h]);
          x += L * (0.25 + r() * 0.35);
          g.lineTo(x, FH - L * (0.35 + r() * 0.3));
          x += L * (0.2 + r() * 0.3);
        }
        g.lineTo(FW, FH);
        g.closePath();
        g.fill();
        if (this.look.time !== 'night') {
          g.fillStyle = col(pal.snow);
          for (const [px, py] of peaks) if (py < FH - L * 0.95) { g.beginPath(); g.moveTo(px, py); g.lineTo(px - L * 0.07, py + L * 0.12); g.lineTo(px + L * 0.06, py + L * 0.1); g.closePath(); g.fill(); }
        }
        break;
      }
      case 'hills':
      case 'forest': {
        g.fillStyle = col(layer === 'forest' ? pal.tree : pal.hill);
        g.beginPath();
        g.moveTo(0, FH);
        const a = r() * 6, b = r() * 6;
        const k1 = cyc(FW, L * 1.7), k2 = cyc(FW, L * 0.6);
        const hAt = (x: number) => FH - L * (0.28 + 0.12 * Math.sin(x * k1 + a) + 0.07 * Math.sin(x * k2 + b));
        for (let x = 0; x < FW; x += 8) g.lineTo(x, hAt(x));
        g.lineTo(FW, hAt(FW));
        g.lineTo(FW, FH);
        g.closePath();
        g.fill();
        if (layer === 'forest') {
          for (let x = 0; x < FW; x += 5 + r() * 4) {
            const y = hAt(x) + 2;
            const th = L * (0.05 + r() * 0.05);
            g.beginPath(); g.moveTo(x - th * 0.3, y); g.lineTo(x, y - th); g.lineTo(x + th * 0.3, y); g.closePath(); g.fill();
          }
        }
        break;
      }
      case 'desert':
      case 'dunes': {
        g.fillStyle = col(pal.sand);
        g.beginPath();
        g.moveTo(0, FH);
        const a = r() * 6;
        const k1 = cyc(FW, L * 0.9), k2 = cyc(FW, L * 0.3);
        const dAt = (x: number) => FH - L * (layer === 'dunes' ? 0.24 : 0.16) - L * 0.06 * Math.sin(x * k1 + a) - L * 0.03 * Math.sin(x * k2);
        for (let x = 0; x < FW; x += 8) g.lineTo(x, dAt(x));
        g.lineTo(FW, dAt(FW));
        g.lineTo(FW, FH);
        g.closePath();
        g.fill();
        if (layer === 'dunes') { g.strokeStyle = col(pal.hill); g.lineWidth = 1.5; for (let x = 0; x < FW; x += 14 + r() * 20) { const y = FH - L * 0.2 - r() * L * 0.05; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y - 7); g.moveTo(x, y); g.lineTo(x + 3, y - 8); g.stroke(); } }
        break;
      }
      case 'flat': {
        g.fillStyle = col(pal.tree);
        for (let x = 0; x < FW; x += L * 0.05 + r() * L * 0.1) {
          const w = L * (0.08 + r() * 0.2), h = L * (0.03 + r() * 0.05);
          g.beginPath(); g.ellipse(x, FH - L * 0.14, w, h, 0, Math.PI, 0); g.fill();
        }
        g.fillRect(0, FH - L * 0.14, FW, L * 0.14);
        break;
      }
      case 'city': {
        let x = 0;
        while (x < FW) {
          const bw = L * (0.1 + r() * 0.22);
          const bh = L * (0.25 + r() * 0.75) * (r() < 0.1 ? 1.35 : 1);
          const top = FH - bh;
          g.fillStyle = col(pal.city);
          g.fillRect(x, top, bw, bh);
          if (r() < 0.25) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + bw / 2, top - L * 0.07); g.lineTo(x + bw, top); g.fill(); }
          if (r() < 0.15) { g.fillRect(x + bw * 0.45, top - L * 0.12, 2, L * 0.12); }
          g.fillStyle = pal.window;
          const lit = pal.litWindows;
          for (let wy = top + 6; wy < FH - 4; wy += 7) for (let wx = x + 4; wx < x + bw - 4; wx += 6) if (r() < (lit ? 0.18 : 0.35)) { g.globalAlpha = lit ? 0.35 + r() * 0.55 : 0.18 + r() * 0.2; g.fillRect(wx, wy, 2, 3); }
          g.globalAlpha = 1;
          x += bw + L * 0.015 * r();
        }
        break;
      }
    }
  }

  // ------------------------------------------------ near scenery (+ water)
  private buildMid() {
    const { carLen: L, pal, look } = this;
    const MW = 1800;
    const MH = L * 0.8;
    const base = MH - (look.water ? L * 0.2 : L * 0.1);
    return this.tile(MW, MH, (g) => {
      this.drawMidItems(g, look.mid, MW, base, L, 61);
      const near = look.landmarks.filter((l) => NEAR_LANDMARKS.includes(l));
      near.forEach((lm, k) => this.drawLandmark(g, lm, Math.min(this.W, MW) * SPOTS[(k + 1) % SPOTS.length], base, L, true));
      if (look.water) {
        const wg = g.createLinearGradient(0, base, 0, MH);
        wg.addColorStop(0, pal.water);
        wg.addColorStop(1, hexMix(pal.water, '#000000', 0.35));
        g.fillStyle = wg;
        g.fillRect(0, base, MW, MH - base);
        const r = rng(71);
        g.fillStyle = pal.waterHi;
        for (let k = 0; k < 120; k++) { g.globalAlpha = 0.15 + r() * 0.35; g.fillRect(r() * MW, base + 3 + r() * (MH - base - 6), 6 + r() * 18, 1.2); }
        g.globalAlpha = 1;
        if (look.yachts) {
          for (let x = 60; x < MW; x += 120 + r() * 160) {
            const w = L * (0.18 + r() * 0.2), y = base + L * 0.05 + r() * L * 0.04;
            g.fillStyle = '#f2f2f2';
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w * 0.85, y + L * 0.035); g.lineTo(x + w * 0.1, y + L * 0.035); g.closePath(); g.fill();
            g.fillRect(x + w * 0.25, y - L * 0.03, w * 0.45, L * 0.03);
            g.fillStyle = 'rgba(40,60,90,0.6)';
            g.fillRect(x + w * 0.3, y - L * 0.022, w * 0.35, L * 0.01);
            if (r() < 0.4) { g.fillStyle = '#d9d9d9'; g.fillRect(x + w * 0.5, y - L * 0.14, 1.5, L * 0.11); }
          }
        }
      }
    }, true);
  }

  private drawMidItems(g: CanvasRenderingContext2D, mid: Mid, MW: number, base: number, L: number, seed: number) {
    const pal = this.pal;
    const r = rng(seed);
    switch (mid) {
      case 'trees':
        for (let x = 0; x < MW; x += L * (0.12 + r() * 0.2)) {
          const s = L * (0.08 + r() * 0.07);
          g.fillStyle = pal.trunk; g.fillRect(x - 1.5, base - s, 3, s);
          g.fillStyle = hexMix(pal.tree, '#000000', r() * 0.25);
          g.beginPath(); g.arc(x, base - s * 1.4, s * 0.8, 0, Math.PI * 2); g.arc(x - s * 0.55, base - s * 1.1, s * 0.6, 0, Math.PI * 2); g.arc(x + s * 0.55, base - s * 1.1, s * 0.6, 0, Math.PI * 2); g.fill();
        }
        break;
      case 'pines':
        for (let x = 0; x < MW; x += L * (0.05 + r() * 0.08)) {
          const h = L * (0.18 + r() * 0.16);
          g.fillStyle = hexMix(pal.tree, '#000000', 0.1 + r() * 0.25);
          for (let k = 0; k < 3; k++) { const y = base - h * (k * 0.28); const w = h * (0.32 - k * 0.07); g.beginPath(); g.moveTo(x - w, y); g.lineTo(x, y - h * 0.5); g.lineTo(x + w, y); g.closePath(); g.fill(); }
        }
        break;
      case 'cypress':
        for (let x = 0; x < MW; x += L * (0.1 + r() * 0.2)) {
          const h = L * (0.22 + r() * 0.16);
          g.fillStyle = hexMix(pal.tree, '#000000', 0.2 + r() * 0.2);
          g.beginPath(); g.ellipse(x, base - h / 2, h * 0.11, h / 2, 0, 0, Math.PI * 2); g.fill();
        }
        break;
      case 'palms':
        for (let x = 0; x < MW; x += L * (0.18 + r() * 0.25)) {
          const h = L * (0.25 + r() * 0.15), lean = (r() - 0.5) * L * 0.08;
          g.strokeStyle = pal.trunk; g.lineWidth = 3;
          g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + lean * 0.3, base - h * 0.5, x + lean, base - h); g.stroke();
          g.strokeStyle = pal.tree; g.lineWidth = 3.5; g.lineCap = 'round';
          for (let k = 0; k < 7; k++) {
            const a = -Math.PI / 2 + (k - 3) * 0.48;
            const fx = x + lean, fy = base - h;
            g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + Math.cos(a) * h * 0.25, fy + Math.sin(a) * h * 0.18, fx + Math.cos(a) * h * 0.38, fy + Math.sin(a) * h * 0.1 + h * 0.12); g.stroke();
          }
        }
        break;
      case 'buildings': {
        const cols = this.look.time === 'day' ? ['#e9d8b8', '#e8c3a8', '#f1e7d0', '#d8c2a0', '#c9b7a0', '#efe0c8'] : this.look.time === 'overcast' ? ['#b8b0a2', '#a8a196', '#c4bcb0'] : ['#2a2340', '#231d38', '#302848'];
        let x = 0;
        for (const rw of rowFit(MW, () => L * (0.14 + r() * 0.18) + 2)) {
          const bw = rw - 2, bh = L * (0.18 + r() * 0.3);
          g.fillStyle = cols[Math.floor(r() * cols.length)];
          g.fillRect(x, base - bh, bw, bh);
          g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x, base - bh, bw, 3);
          for (let wy = base - bh + 6; wy < base - 6; wy += 9) for (let wx = x + 4; wx < x + bw - 6; wx += 9) {
            g.fillStyle = this.pal.litWindows ? (r() < 0.5 ? 'rgba(255,214,140,0.85)' : 'rgba(0,0,0,0.35)') : 'rgba(40,50,70,0.45)';
            g.fillRect(wx, wy, 4, 5);
          }
          x += bw + 2;
        }
        break;
      }
      case 'fields': {
        g.fillStyle = this.look.time === 'day' ? '#cdb468' : hexMix('#cdb468', pal.horizon, 0.4);
        g.fillRect(0, base - L * 0.04, MW, L * 0.06);
        for (let x = 30; x < MW; x += 90 + r() * 160) { g.fillStyle = '#b8954a'; g.beginPath(); g.arc(x, base - L * 0.035, L * 0.02, 0, Math.PI * 2); g.fill(); }
        for (let x = 0; x < MW; x += L * (0.5 + r())) { const s = L * 0.07; g.fillStyle = pal.tree; g.beginPath(); g.arc(x, base - L * 0.04 - s, s, 0, Math.PI * 2); g.fill(); }
        break;
      }
      default: break;
    }
  }

  // ------------------------------------------------ landmarks (generic shapes)
  private drawLandmark(g: CanvasRenderingContext2D, lm: Landmark, x: number, base: number, L: number, near: boolean) {
    const pal = this.pal;
    const night = pal.litWindows;
    const dark = near ? hexMix(pal.city, '#000000', 0.15) : pal.city;
    const steel = this.look.time === 'day' ? '#d4d8de' : this.look.time === 'overcast' ? '#b4b9c0' : '#3a3556';
    const lit = (c: string) => (night ? c : steel);
    g.save();
    switch (lm) {
      case 'ferris': {
        const R = L * 0.42, cy = base - R - L * 0.06;
        g.strokeStyle = lit('#9be8ff'); g.lineWidth = 2.5;
        g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 1;
        for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.beginPath(); g.moveTo(x, cy); g.lineTo(x + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
        g.fillStyle = lit('#ffd27a');
        for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * R, cy + Math.sin(a) * R + 4, 3.5, 0, Math.PI * 2); g.fill(); }
        g.strokeStyle = steel; g.lineWidth = 4;
        g.beginPath(); g.moveTo(x - R * 0.5, base); g.lineTo(x, cy); g.lineTo(x + R * 0.5, base); g.stroke();
        break;
      }
      case 'arch': {
        g.fillStyle = dark;
        g.fillRect(x - L * 0.6, base - L * 0.32, L * 1.2, L * 0.32);
        const grd = g.createLinearGradient(x - L, 0, x + L, 0);
        grd.addColorStop(0, lit('#5eead4')); grd.addColorStop(0.5, lit('#c084fc')); grd.addColorStop(1, lit('#5eead4'));
        g.strokeStyle = grd; g.lineWidth = L * 0.035;
        g.beginPath(); g.ellipse(x, base - L * 0.32, L * 0.95, L * 0.28, 0, Math.PI, 0); g.stroke();
        g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.25)';
        for (let k = -8; k <= 8; k++) { g.beginPath(); g.moveTo(x + k * L * 0.1, base - L * 0.32); g.lineTo(x + k * L * 0.1, base - L * 0.32 - Math.sqrt(Math.max(0, 1 - (k / 9.5) ** 2)) * L * 0.28); g.stroke(); }
        break;
      }
      case 'sphere': {
        const R = L * 0.45, cy = base - R * 0.9;
        const sg = g.createRadialGradient(x - R * 0.3, cy - R * 0.3, R * 0.1, x, cy, R);
        sg.addColorStop(0, night ? '#ffe066' : '#e6eaf0'); sg.addColorStop(0.5, night ? '#ff4fa3' : '#b9c2cf'); sg.addColorStop(1, night ? '#3b1fd1' : '#7d8796');
        g.fillStyle = sg; g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.fill();
        if (night) { const gl = g.createRadialGradient(x, cy, R, x, cy, R * 1.6); gl.addColorStop(0, 'rgba(255,80,170,0.35)'); gl.addColorStop(1, 'rgba(255,80,170,0)'); g.fillStyle = gl; g.fillRect(x - R * 1.6, cy - R * 1.6, R * 3.2, R * 3.2); }
        break;
      }
      case 'neon': {
        const cols = ['#ff4fa3', '#22d3ee', '#facc15', '#a855f7', '#4ade80'];
        for (let k = 0; k < 6; k++) {
          const bx = x - L * 1.4 + k * L * 0.55, bh = L * (0.6 + ((k * 37) % 5) * 0.12), bw = L * 0.22;
          g.fillStyle = dark; g.fillRect(bx, base - bh, bw, bh);
          g.strokeStyle = night ? cols[k % cols.length] : 'rgba(255,255,255,0.3)'; g.lineWidth = 2;
          g.strokeRect(bx + 2, base - bh + 2, bw - 4, bh - 2);
          if (night) { g.fillStyle = cols[(k + 2) % cols.length]; g.fillRect(bx + 4, base - bh * 0.7, bw - 8, 4); }
        }
        break;
      }
      case 'flames': {
        for (let k = 0; k < 3; k++) {
          const fx = x + (k - 1) * L * 0.32, h = L * (0.85 + (k === 1 ? 0.2 : 0)), w = L * 0.2;
          const fg = g.createLinearGradient(0, base - h, 0, base);
          fg.addColorStop(0, night ? '#ffb347' : '#9fb3c8'); fg.addColorStop(1, night ? '#ff4d00' : '#5f7590');
          g.fillStyle = fg;
          g.beginPath(); g.moveTo(fx - w / 2, base); g.quadraticCurveTo(fx - w * 0.7, base - h * 0.6, fx + w * 0.1, base - h); g.quadraticCurveTo(fx + w * 0.6, base - h * 0.5, fx + w / 2, base); g.closePath(); g.fill();
        }
        break;
      }
      case 'oldwalls': {
        g.fillStyle = this.look.time === 'day' ? '#c9a77a' : hexMix('#c9a77a', pal.horizon, 0.6);
        g.fillRect(x - L * 1.2, base - L * 0.16, L * 2.4, L * 0.16);
        for (let k = -12; k <= 12; k++) g.fillRect(x + k * L * 0.1, base - L * 0.2, L * 0.05, L * 0.04);
        g.fillRect(x - L * 0.2, base - L * 0.36, L * 0.18, L * 0.36);
        break;
      }
      case 'rock': {
        g.fillStyle = hexMix(pal.hill, '#6b5a4a', 0.4);
        g.beginPath(); g.moveTo(x - L * 0.9, base); g.quadraticCurveTo(x - L * 0.6, base - L * 0.5, x - L * 0.1, base - L * 0.55); g.lineTo(x + L * 0.6, base - L * 0.5); g.quadraticCurveTo(x + L * 0.85, base - L * 0.3, x + L, base); g.closePath(); g.fill();
        g.fillStyle = this.look.time === 'day' ? '#efe3c8' : hexMix('#efe3c8', pal.horizon, 0.5);
        g.fillRect(x - L * 0.25, base - L * 0.72, L * 0.7, L * 0.18);
        g.fillRect(x - L * 0.1, base - L * 0.82, L * 0.12, L * 0.1);
        break;
      }
      case 'tower': {
        g.fillStyle = steel;
        g.fillRect(x - 3, base - L * 0.9, 6, L * 0.9);
        g.fillStyle = '#d32f2f';
        g.beginPath(); g.moveTo(x, base - L * 0.95); g.lineTo(x - L * 0.25, base - L * 0.25); g.lineTo(x - L * 0.18, base - L * 0.25); g.lineTo(x, base - L * 0.85); g.lineTo(x + L * 0.18, base - L * 0.25); g.lineTo(x + L * 0.25, base - L * 0.25); g.closePath(); g.fill();
        g.fillStyle = steel; g.fillRect(x - L * 0.08, base - L * 0.98, L * 0.16, L * 0.06);
        break;
      }
      case 'banking': {
        g.fillStyle = this.look.time === 'day' ? '#bfb9ad' : hexMix('#bfb9ad', pal.horizon, 0.5);
        g.beginPath(); g.moveTo(x - L * 1.6, base); g.quadraticCurveTo(x - L * 0.5, base - L * 0.26, x + L * 0.3, base - L * 0.3); g.lineTo(x + L * 1.4, base - L * 0.3); g.lineTo(x + L * 1.4, base); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let k = 0; k < 10; k++) g.fillRect(x - L * 0.6 + k * L * 0.2, base - L * 0.26, 3, L * 0.26);
        break;
      }
      case 'pagoda': {
        for (let k = 0; k < 5; k++) { const w = L * (0.5 - k * 0.07), y = base - L * 0.18 * (k + 1); g.fillStyle = k % 2 ? steel : dark; g.fillRect(x - w / 2, y, w, L * 0.18); g.fillStyle = 'rgba(160,200,230,0.5)'; g.fillRect(x - w / 2 + 3, y + 4, w - 6, L * 0.06); }
        break;
      }
      case 'dome': {
        const R = L * 0.38, cy = base - R * 0.8;
        g.strokeStyle = steel; g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.stroke();
        for (let k = -3; k <= 3; k++) {
          g.beginPath(); g.ellipse(x, cy, Math.abs(R * (k / 3.5)) + 0.01, R, 0, 0, Math.PI * 2); g.stroke();
          const yy = (k * R) / 3.5, half = Math.sqrt(R * R - yy * yy);
          g.beginPath(); g.moveTo(x - half, cy + yy); g.lineTo(x + half, cy + yy); g.stroke();
        }
        break;
      }
      case 'stadium': {
        g.fillStyle = dark;
        g.beginPath(); g.moveTo(x - L * 1.1, base); g.lineTo(x - L * 0.9, base - L * 0.42); g.lineTo(x + L * 0.9, base - L * 0.42); g.lineTo(x + L * 1.1, base); g.closePath(); g.fill();
        g.fillStyle = steel; g.fillRect(x - L * 0.95, base - L * 0.48, L * 1.9, L * 0.06);
        if (pal.lights) for (let k = -2; k <= 2; k++) { g.fillStyle = '#fff6dc'; g.fillRect(x + k * L * 0.4 - 4, base - L * 0.52, 8, 3); }
        break;
      }
      case 'wings': {
        g.fillStyle = steel;
        for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, base - L * 0.4); g.quadraticCurveTo(x + d * L * 0.6, base - L * 0.7, x + d * L * 1.1, base - L * 0.42); g.lineTo(x + d * L * 1.1, base - L * 0.36); g.quadraticCurveTo(x + d * L * 0.6, base - L * 0.6, x, base - L * 0.34); g.closePath(); g.fill(); }
        g.fillStyle = dark; g.fillRect(x - L * 1.05, base - L * 0.34, L * 2.1, L * 0.34);
        break;
      }
      case 'leafroof': {
        g.fillStyle = dark; g.fillRect(x - L, base - L * 0.3, L * 2, L * 0.3);
        g.fillStyle = steel;
        for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(x + k * L * 0.42, base - L * 0.34, L * 0.24, L * 0.07, -0.2, 0, Math.PI * 2); g.fill(); }
        break;
      }
      case 'sakhir': {
        g.fillStyle = this.look.time === 'day' ? '#d8c8a8' : hexMix('#d8c8a8', pal.horizon, 0.55);
        g.fillRect(x - L * 0.09, base - L * 0.85, L * 0.18, L * 0.85);
        g.fillRect(x - L * 0.2, base - L * 0.95, L * 0.4, L * 0.12);
        if (night) { g.fillStyle = '#ffd27a'; for (let k = 0; k < 6; k++) g.fillRect(x - L * 0.05, base - L * 0.8 + k * L * 0.12, L * 0.1, 3); }
        break;
      }
      case 'castle': {
        g.fillStyle = hexMix(pal.hill, '#000000', 0.2);
        g.beginPath(); g.moveTo(x - L * 0.9, base); g.quadraticCurveTo(x, base - L * 0.5, x + L * 0.9, base); g.fill();
        g.fillStyle = hexMix('#8a8170', pal.horizon, 0.35);
        g.fillRect(x - L * 0.2, base - L * 0.62, L * 0.4, L * 0.24);
        g.fillRect(x - L * 0.08, base - L * 0.82, L * 0.16, L * 0.22);
        for (let k = 0; k < 3; k++) g.fillRect(x - L * 0.08 + k * L * 0.06, base - L * 0.86, L * 0.03, L * 0.04);
        break;
      }
      case 'cathedral': {
        g.fillStyle = hexMix('#b8a98f', pal.horizon, 0.45);
        g.fillRect(x - L * 0.3, base - L * 0.35, L * 0.6, L * 0.35);
        for (const d of [-1, 1]) { g.fillRect(x + d * L * 0.22 - L * 0.08, base - L * 0.62, L * 0.16, L * 0.62); g.beginPath(); g.moveTo(x + d * L * 0.22 - L * 0.08, base - L * 0.62); g.lineTo(x + d * L * 0.22, base - L * 0.72); g.lineTo(x + d * L * 0.22 + L * 0.08, base - L * 0.62); g.fill(); }
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(x, base - L * 0.25, L * 0.06, 0, Math.PI * 2); g.fill();
        break;
      }
      case 'fuji': {
        const fg = g.createLinearGradient(0, base - L * 1.4, 0, base);
        fg.addColorStop(0, hexMix('#6f86a8', pal.horizon, 0.3)); fg.addColorStop(1, hexMix('#4f6585', pal.horizon, 0.45));
        g.fillStyle = fg;
        g.beginPath(); g.moveTo(x - L * 2.2, base); g.quadraticCurveTo(x - L * 0.6, base - L * 1.2, x - L * 0.18, base - L * 1.42); g.lineTo(x + L * 0.18, base - L * 1.42); g.quadraticCurveTo(x + L * 0.6, base - L * 1.2, x + L * 2.2, base); g.closePath(); g.fill();
        g.fillStyle = pal.snow;
        g.beginPath(); g.moveTo(x - L * 0.18, base - L * 1.42); g.lineTo(x + L * 0.18, base - L * 1.42); g.lineTo(x + L * 0.5, base - L * 1.12); g.lineTo(x + L * 0.25, base - L * 1.18); g.lineTo(x + L * 0.05, base - L * 1.08); g.lineTo(x - L * 0.2, base - L * 1.17); g.lineTo(x - L * 0.48, base - L * 1.12); g.closePath(); g.fill();
        break;
      }
      case 'minarets': {
        g.fillStyle = hexMix('#a8a0b8', pal.horizon, 0.45);
        g.beginPath(); g.arc(x, base - L * 0.22, L * 0.22, Math.PI, 0); g.fill();
        g.fillRect(x - L * 0.3, base - L * 0.22, L * 0.6, L * 0.22);
        for (const d of [-1, 1]) { g.fillRect(x + d * L * 0.42 - 3, base - L * 0.75, 6, L * 0.75); g.beginPath(); g.moveTo(x + d * L * 0.42 - 4, base - L * 0.75); g.lineTo(x + d * L * 0.42, base - L * 0.85); g.lineTo(x + d * L * 0.42 + 4, base - L * 0.75); g.fill(); }
        break;
      }
      case 'fountain': {
        const fg = g.createLinearGradient(0, base - L * 1.3, 0, base);
        fg.addColorStop(0, 'rgba(255,255,255,0)'); fg.addColorStop(0.3, 'rgba(230,240,255,0.7)'); fg.addColorStop(1, 'rgba(230,240,255,0.9)');
        g.fillStyle = fg;
        g.beginPath(); g.moveTo(x - 3, base); g.lineTo(x - 1, base - L * 1.25); g.lineTo(x + 1, base - L * 1.25); g.lineTo(x + 3, base); g.fill();
        g.beginPath(); g.ellipse(x + L * 0.05, base - L * 1.2, L * 0.12, L * 0.08, 0, 0, Math.PI * 2); g.fill();
        break;
      }
      case 'hangar': {
        for (let k = 0; k < 2; k++) { const hx = x + k * L * 0.9; g.fillStyle = steel; g.beginPath(); g.moveTo(hx - L * 0.4, base); g.quadraticCurveTo(hx, base - L * 0.5, hx + L * 0.4, base); g.fill(); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(hx - L * 0.15, base - L * 0.16, L * 0.3, L * 0.16); }
        break;
      }
      case 'windmill': {
        g.fillStyle = '#5a4636';
        g.beginPath(); g.moveTo(x - L * 0.1, base); g.lineTo(x - L * 0.06, base - L * 0.5); g.lineTo(x + L * 0.06, base - L * 0.5); g.lineTo(x + L * 0.1, base); g.fill();
        g.save(); g.translate(x, base - L * 0.5); g.rotate(0.4);
        g.strokeStyle = '#e8e2d4'; g.lineWidth = 3;
        for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L * 0.32); g.stroke(); g.fillStyle = 'rgba(232,226,212,0.6)'; g.fillRect(2, -L * 0.32, L * 0.06, L * 0.24); }
        g.restore();
        break;
      }
      case 'lighthouse': {
        for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#d32f2f' : '#f5f3ee'; g.fillRect(x - L * 0.06 + k * 1.2, base - L * 0.14 * (k + 1), L * 0.12 - k * 2.4, L * 0.14); }
        g.fillStyle = night ? '#ffe680' : '#333'; g.fillRect(x - L * 0.05, base - L * 0.8, L * 0.1, L * 0.1);
        break;
      }
      case 'ship': {
        g.fillStyle = '#1b1b1f';
        g.beginPath(); g.moveTo(x - L * 1.2, base - L * 0.02); g.lineTo(x + L * 1.3, base - L * 0.02); g.lineTo(x + L * 1.1, base + L * 0.1); g.lineTo(x - L * 1.1, base + L * 0.1); g.closePath(); g.fill();
        g.fillStyle = '#f2efe6'; g.fillRect(x - L * 0.9, base - L * 0.2, L * 1.8, L * 0.18);
        for (let k = 0; k < 3; k++) { g.fillStyle = '#c62828'; g.fillRect(x - L * 0.5 + k * L * 0.45, base - L * 0.42, L * 0.16, L * 0.22); g.fillStyle = '#111'; g.fillRect(x - L * 0.5 + k * L * 0.45, base - L * 0.42, L * 0.16, L * 0.05); }
        break;
      }
      case 'peaks': {
        g.fillStyle = hexMix('#3f5a46', pal.horizon, 0.35);
        g.beginPath(); g.moveTo(x - L * 1.4, base); g.quadraticCurveTo(x - L * 1.2, base - L * 1.1, x - L * 0.8, base - L * 1.0); g.quadraticCurveTo(x - L * 0.5, base - L * 0.5, x - L * 0.2, base - L * 0.4); g.quadraticCurveTo(x + L * 0.4, base - L * 0.95, x + L * 0.8, base - L * 0.7); g.quadraticCurveTo(x + L * 1.2, base - L * 0.3, x + L * 1.5, base); g.closePath(); g.fill();
        break;
      }
      case 'cylinders': {
        for (let k = -2; k <= 2; k++) {
          const h = L * (k === 0 ? 1.1 : 0.75), w = L * 0.2, cx = x + k * L * 0.24;
          const cg = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
          cg.addColorStop(0, hexMix('#5c6f86', pal.horizon, 0.3)); cg.addColorStop(0.5, hexMix('#9fb5cc', pal.horizon, 0.3)); cg.addColorStop(1, hexMix('#4a5a70', pal.horizon, 0.3));
          g.fillStyle = cg; g.fillRect(cx - w / 2, base - h, w, h);
        }
        break;
      }
      case 'fourtowers': {
        for (let k = 0; k < 4; k++) { const h = L * (1.0 + (k % 2) * 0.12), w = L * 0.16, tx = x - L * 0.6 + k * L * 0.4; g.fillStyle = hexMix(['#6f86a0', '#8aa0b8', '#5d728c', '#7a8fa8'][k], pal.horizon, 0.3); g.fillRect(tx, base - h, w, h); if (k === 3) g.fillRect(tx + w * 0.2, base - h - L * 0.1, w * 0.6, L * 0.1); }
        break;
      }
      case 'bridge': {
        g.strokeStyle = steel; g.lineWidth = 4;
        g.beginPath(); g.moveTo(x - L, base - L * 0.08); g.lineTo(x + L, base - L * 0.08); g.stroke();
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(x - L * 0.2, base - L * 0.08); g.lineTo(x - L * 0.2, base - L * 0.5); g.lineTo(x + L * 0.6, base - L * 0.08); g.moveTo(x - L * 0.2, base - L * 0.5); g.lineTo(x - L * 0.8, base - L * 0.08); g.stroke();
        break;
      }
      case 'puy': {
        g.fillStyle = hexMix('#55704f', pal.horizon, 0.4);
        for (const [dx, h] of [[-1.2, 0.7], [0, 1.0], [1.3, 0.6]] as [number, number][]) { g.beginPath(); g.moveTo(x + dx * L - L * 0.8, base); g.quadraticCurveTo(x + dx * L, base - L * h * 1.3, x + dx * L + L * 0.8, base); g.fill(); }
        break;
      }
    }
    g.restore();
  }

  // ------------------------------------------------ grandstands
  private buildStands() {
    const { pal, look, carLen: L } = this;
    const stW = 1100;
    const stH = this.standBottom - this.standTop;
    const old = this.era !== 'modern';
    const palette = old ? CROWD_OLD : CROWD;
    const crowdCol = (r: () => number) => (look.crowd && r() < 0.5 ? look.crowd : palette[Math.floor(r() * palette.length)]);
    return this.tile(stW, stH, (g) => {
      const r = rng(23);
      switch (look.stands) {
        case 'banks': {
          const gg = g.createLinearGradient(0, 0, 0, stH);
          gg.addColorStop(0, hexMix(pal.grass, '#000000', 0.1)); gg.addColorStop(1, pal.grass);
          g.fillStyle = gg;
          const kb = cyc(stW, 90);
          g.beginPath(); g.moveTo(0, stH * 0.45); for (let x = 0; x < stW; x += 20) g.lineTo(x, stH * (0.42 + 0.06 * Math.sin(x * kb))); g.lineTo(stW, stH * 0.42); g.lineTo(stW, stH); g.lineTo(0, stH); g.closePath(); g.fill();
          this.drawMidItems(g, 'trees', stW, stH * 0.46, L * 0.7, 81);
          for (let x = 2; x < stW; x += 3 + r() * 5) { const y = stH * (0.45 + r() * 0.4); g.fillStyle = crowdCol(r); g.globalAlpha = 0.6; g.fillRect(x, y, 2, 4); }
          g.globalAlpha = 1;
          g.strokeStyle = 'rgba(240,240,240,0.5)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(0, stH * 0.9); g.lineTo(stW, stH * 0.9); g.stroke();
          break;
        }
        case 'trees': {
          this.drawMidItems(g, 'trees', stW, stH, L * 0.9, 83);
          for (let x = 2; x < stW; x += 6 + r() * 8) { g.fillStyle = crowdCol(r); g.globalAlpha = 0.55; g.fillRect(x, stH * (0.75 + r() * 0.2), 2, 4); }
          g.globalAlpha = 1;
          break;
        }
        case 'street': {
          const fac = look.time === 'day' ? ['#f1dcc0', '#ead0b8', '#f4e6cc', '#e2c9a6', '#efd9c8', '#f6ead8'] : look.time === 'overcast' ? ['#bdb3a3', '#c8bfb0', '#aea595'] : ['#2b2445', '#241e3b', '#332b4f'];
          let x = 0;
          for (const rw of rowFit(stW, () => 72 + r() * 70)) {
            const bw = rw - 2, bh = stH * (0.75 + r() * 0.25);
            g.fillStyle = fac[Math.floor(r() * fac.length)];
            g.fillRect(x, stH - bh, bw, bh);
            g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, stH - bh, bw, 3);
            for (let wy = stH - bh + 8; wy < stH - 16; wy += 14) for (let wx = x + 6; wx < x + bw - 10; wx += 14) {
              g.fillStyle = pal.litWindows ? (r() < 0.6 ? 'rgba(255,214,140,0.9)' : 'rgba(10,8,25,0.6)') : 'rgba(40,50,70,0.5)';
              g.fillRect(wx, wy, 7, 8);
              if (r() < 0.25) { g.fillStyle = crowdCol(r); g.fillRect(wx + 1, wy + 2, 2, 4); g.fillRect(wx + 4, wy + 2, 2, 4); }
              g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(wx - 2, wy + 8, 11, 2);
            }
            g.fillStyle = ['#c62828', '#1e5bc6', '#2e7d32', '#f9a825', '#6d4c41'][Math.floor(r() * 5)];
            g.fillRect(x + 4, stH - 16, bw - 8, 6);
            x += bw + 2;
          }
          break;
        }
        default: {
          const classic = look.stands === 'classic';
          const roofH = stH * (classic ? 0.06 : 0.08);
          const grad = g.createLinearGradient(0, 0, 0, stH);
          grad.addColorStop(0, classic ? hexMix(pal.standShade, '#6b5a48', 0.35) : pal.standShade);
          grad.addColorStop(1, classic ? hexMix(pal.stand, '#7a6a58', 0.35) : pal.stand);
          g.fillStyle = grad;
          g.fillRect(0, roofH, stW, stH - roofH);
          const rows = classic ? 6 : 8;
          const rowH = (stH - roofH * 1.6) / rows;
          for (let i = 0; i < rows; i++) {
            const y = roofH * 1.4 + i * rowH;
            g.fillStyle = 'rgba(0,0,0,0.25)';
            g.fillRect(0, y + rowH - 1.5, stW, 1.5);
            for (let x = 2; x < stW; x += 3.4 + r() * 2.2) {
              if (r() < 0.12) continue;
              g.fillStyle = crowdCol(r);
              g.globalAlpha = 0.22 + r() * 0.3;
              g.fillRect(x, y + rowH * 0.3 + r() * 1.5, Math.max(1.2, rowH * 0.22), Math.max(1.6, rowH * 0.36));
            }
          }
          g.globalAlpha = 1;
          const shade = g.createLinearGradient(0, roofH, 0, stH);
          shade.addColorStop(0, 'rgba(8,6,24,0.55)');
          shade.addColorStop(1, 'rgba(8,6,24,0.1)');
          g.fillStyle = shade;
          g.fillRect(0, roofH, stW, stH - roofH);
          g.fillStyle = classic ? hexMix(pal.roof, '#8a7a66', 0.3) : pal.roof;
          g.fillRect(0, 0, stW, roofH);
          g.fillStyle = 'rgba(255,255,255,0.12)';
          g.fillRect(0, roofH - 2, stW, 2);
          g.fillStyle = pal.standShade;
          for (let x = 60, st = fit(stW, classic ? 140 : 220); x < stW; x += st) g.fillRect(x, roofH, classic ? 3 : 4, stH - roofH);
          if (pal.lights) for (let x = 30, st = fit(stW, 110); x < stW; x += st) {
            const gl = g.createRadialGradient(x, roofH + 2, 0, x, roofH + 2, 26);
            gl.addColorStop(0, 'rgba(255,245,220,0.5)');
            gl.addColorStop(1, 'rgba(255,245,220,0)');
            g.fillStyle = gl;
            g.fillRect(x - 26, roofH - 24, 52, 52);
          }
        }
      }
    }, true);
  }

  // ------------------------------------------------ barrier, fence, run-off
  private buildFence() {
    const { pal, look, carLen: L } = this;
    const fW = 1300;
    const fH = this.trackTop - this.fenceTop;
    return this.tile(fW, fH, (g) => {
      const bTop = this.barrierTop - this.fenceTop;
      const bH = L * 0.1;
      const r = rng(5);
      const old = this.era !== 'modern';
      const boards = old ? BOARDS_OLD : BOARDS;
      const boardColors = old ? ['#c8b48a', '#7a2a1e', '#1f3a5f', '#e8dcc0', '#2f4a2f'] : ['#ff2d3d', '#f5f3ff', '#141233', '#ffd60a', '#1e5bc6', '#7c3aed'];
      const board = (x: number, y: number, w: number, h: number, i: number) => {
        const bg = boardColors[Math.floor(r() * boardColors.length)];
        g.fillStyle = bg;
        g.fillRect(x, y, w, h);
        g.fillStyle = ['#f5f3ff', '#ffd60a', '#e8dcc0', '#c8b48a'].includes(bg) ? '#141233' : '#f5f3ff';
        g.font = `${old ? '' : 'italic '}800 ${h * 0.56}px "Barlow Condensed", "Titillium Web", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(boards[i % boards.length], x + w / 2, y + h / 2 + 1);
      };
      // run-off strip
      const runY = bTop + bH;
      const run = look.runoff ?? 'gravel';
      let runCol = run === 'grass' ? pal.grass : run === 'sand' ? '#d8c08a' : run === 'stripes' ? '#1e4fb8' : '#b7a98c';
      if (look.time !== 'day' && run !== 'grass') runCol = hexMix(runCol, '#000000', 0.45);
      g.fillStyle = runCol;
      g.fillRect(0, runY, fW, fH - runY);
      if (run === 'stripes') { g.fillStyle = look.time === 'day' ? '#d6202a' : '#6b1a22'; for (let x = 0, st = fit(fW, 60); x < fW - 1; x += st) { g.beginPath(); g.moveTo(x, runY); g.lineTo(x + 30, runY); g.lineTo(x + 50, fH); g.lineTo(x + 20, fH); g.closePath(); g.fill(); } }
      if (run === 'gravel') for (let k = 0; k < 600; k++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'; g.fillRect(r() * fW, runY + r() * (fH - runY), 1.5, 1.5); }
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, runY, fW, 2);

      switch (look.barrier) {
        case 'hay': {
          const st = fit(fW, L * 0.16);
          for (let x = 0; x < fW - 1; x += st) {
            const w = st * 0.93, h = bH * 0.85, y = runY - h + 2;
            g.fillStyle = look.time === 'day' ? '#d9b65c' : hexMix('#d9b65c', '#000000', 0.45);
            g.beginPath(); g.roundRect(x, y, w, h, 4); g.fill();
            g.strokeStyle = 'rgba(120,80,20,0.5)'; g.lineWidth = 1;
            for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x + 3, y + (h * k) / 4); g.lineTo(x + w - 3, y + (h * k) / 4); g.stroke(); }
          }
          break;
        }
        case 'armco': {
          g.strokeStyle = pal.fence; g.lineWidth = 1;
          const dg = fit(fW, 9);
          for (let x = 0; x < fW - 1; x += dg) { g.beginPath(); g.moveTo(x, bTop * 0.45); g.lineTo(x + dg, bTop); g.stroke(); }
          const slot = fit(fW, L * 1.1);
          for (let x = 0, i = 0; x < fW - 1; x += slot) if (r() < 0.7) board(x + slot * 0.1, bTop - bH * 0.9, slot * 0.72, bH * 0.7, i++);
          g.fillStyle = '#6b6f76';
          for (let px = 0, st = fit(fW, L * 0.18); px < fW - 1; px += st) g.fillRect(px, bTop + bH * 0.2, 4, bH * 0.8);
          for (const yy of [0.3, 0.62]) {
            const ag = g.createLinearGradient(0, bTop + bH * yy, 0, bTop + bH * (yy + 0.22));
            ag.addColorStop(0, '#e6e9ee'); ag.addColorStop(1, '#8d939b');
            g.fillStyle = ag;
            g.fillRect(0, bTop + bH * yy, fW, bH * 0.22);
          }
          break;
        }
        case 'wall': {
          g.strokeStyle = pal.fence; g.lineWidth = 1;
          for (let x = 0, st = fit(fW, 7); x < fW - 1; x += st) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, bTop); g.stroke(); g.beginPath(); g.moveTo(x + 12, 0); g.lineTo(x, bTop); g.stroke(); }
          g.fillStyle = 'rgba(30,30,45,0.9)';
          for (let x = 0; x < fW; x += 100) g.fillRect(x, 0, 3, bTop);
          g.fillStyle = look.time === 'day' ? '#d4d6dc' : '#4a4a5a';
          g.fillRect(0, bTop, fW, bH);
          const slot = fit(fW, L * 1.1);
          for (let x = 0, i = 0; x < fW - 1; x += slot) {
            if (r() < 0.6) board(x + 6, bTop + 3, slot - 12, bH - 6, i++);
            else { g.fillStyle = '#c62828'; const bk = fit(slot, 24); for (let k = 0; k < slot - 1; k += bk) g.fillRect(x + k, bTop + 3, bk / 2, bH - 6); }
          }
          break;
        }
        default: {
          g.strokeStyle = pal.fence; g.lineWidth = 1;
          for (let x = 0, st = fit(fW, 7); x < fW - 1; x += st) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, bTop); g.stroke(); g.beginPath(); g.moveTo(x + 12, 0); g.lineTo(x, bTop); g.stroke(); }
          g.fillStyle = 'rgba(30,30,45,0.9)';
          for (let x = 0; x < fW; x += 130) g.fillRect(x, 0, 3, bTop);
          g.fillRect(0, 0, fW, 2);
          g.fillStyle = pal.barrier;
          g.fillRect(0, bTop, fW, bH);
          let n = 0;
          const widths = rowFit(fW, () => Math.max(L * 0.9, boards[n++ % boards.length].length * bH * 0.42 + bH));
          let x = 0;
          widths.forEach((bw, i) => { board(x + 2, bTop + 2, bw - 4, bH - 4, i); x += bw; });
        }
      }
    }, true);
  }

  // ---------------------------------------------------------------- frame loop
  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    if (this.reduced) {
      this.v = 0;
      this.particles.length = 0;
      if (this.dirty) { this.draw(); this.dirty = false; }
      return;
    }
    this.time += dt;
    this.update(dt);
    this.draw();
  }

  private update(dt: number) {
    const run = this.run;
    if (run) {
      run.t += dt;
      this.v = speedAt(run.kind, Math.min(run.t, run.dur));
      run.travelled += this.v * dt;
      const odo = run.odoStart + run.meters * Math.min(1, run.travelled / Math.max(1, run.travel));
      if (Math.round(odo) !== Math.round(this.odometer)) this.hooks.onOdometer?.(Math.round(odo));
      this.odometer = odo;
      this.choreograph(run, dt);
      if (run.t >= run.dur) {
        this.odometer = run.odoStart + run.meters;
        this.hooks.onOdometer?.(Math.round(this.odometer));
        this.hooks.onEvent?.('done', run.kind);
        this.finishRun();
        run.resolve();
      }
    } else if (!this.ejected) {
      const want = this.target === 'cruise' ? IDLE_V : 0;
      this.v += (want - this.v) * Math.min(1, dt * 1.6);
      if (Math.abs(this.v - want) < 0.01) this.v = want;
    } else {
      this.v = 0;
    }
    const accel = (this.v - this.prevV) / Math.max(dt, 1e-3);
    this.prevV = this.v;
    this.pitch += ((-accel * 0.0016) - this.pitch) * Math.min(1, dt * 6);
    this.pitch = Math.max(-0.03, Math.min(0.04, this.pitch));
    this.scroll += this.v * dt;
    this.wheelAngle += (this.v * dt) / 0.36;
    const surgeTarget = Math.max(-0.02, Math.min(0.09, accel * 0.0022));
    this.surge += (surgeTarget - this.surge) * Math.min(1, dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash.a = Math.max(0, this.flash.a - dt * 1.6);
    this.flagWave += dt * 9;
    this.updateEjected(dt);
    this.updateParticles(dt);
    if (this.v > 62 && Math.random() < (this.v - 60) / 40) this.emitSparks(1 + Math.floor(Math.random() * 3));
    if (this.flat && this.v > 3 && Math.random() < 0.5) this.emitRimSparks(this.rearWheel());
    if (this.look.rain && this.v > 12 && Math.random() < this.v / 60) this.emitSpray();
    const camLeft = this.scroll - this.W / this.ppm;
    this.objects = this.objects.filter((o) => o.x > camLeft - 50);
  }

  private choreograph(run: Run, dt: number) {
    const once = (k: string, at: number, fn: () => void) => { if (run.t >= at && !run.fired.has(k)) { run.fired.add(k); fn(); } };
    const { kind } = run;
    once('launch', 0, () => {
      this.hooks.onEvent?.('launch', kind);
      this.shake = 0.35;
      this.emitSmoke(this.rearWheel(), 4, 0.5);
    });
    if (kind === 'none') { this.redFlagRun(run, dt, once); return; }
    if (kind === 'blowout') {
      once('burst', BURST_AT, () => {
        this.flat = true;
        this.shake = 1;
        this.flash = { color: '#ffffff', a: 0.35 };
        this.emitDebris(this.rearWheel(), 18);
        this.emitSmoke(this.rearWheel(), 14, 1.2, '#8a8a96');
        this.hooks.onEvent?.('burst', kind);
      });
      if (this.flat && Math.random() < dt * 30) this.emitSmoke(this.rearWheel(), 1, 0.9, '#77778a');
      return;
    }
    const st = { q2: '#f97316', q3: '#facc15', winner: '#22c55e', grandslam: '#a855f7' }[kind];
    once('sector', run.dur * 0.42, () => { this.flash = { color: st, a: kind === 'q2' ? 0.12 : 0.22 }; });
    if (kind === 'grandslam' && this.era === 'modern') once('drs', DRS_AT, () => { this.drs = true; this.shake = 0.4; this.hooks.onEvent?.('drs', kind); });
    if (kind === 'winner' || kind === 'grandslam') {
      if (run.t > run.dur * 0.72) this.glove = Math.min(1, this.glove + dt * 3);
      const n = kind === 'grandslam' ? 7 : 4;
      for (let i = 0; i < n; i++) once(`fw${i}`, run.dur * 0.5 + i * 0.32, () => { this.launchRocket(kind); this.hooks.onEvent?.('firework', kind); });
      once('confetti', run.dur * 0.62, () => this.emitConfetti(kind === 'grandslam' ? 160 : 90, kind));
    }
  }

  /** Red flag: puncture, a full spin, the car stops dead and the driver is thrown out. */
  private redFlagRun(run: Run, dt: number, once: (k: string, at: number, fn: () => void) => void) {
    once('pop', POP_AT, () => {
      this.frontFlat = true;
      this.shake = 1;
      this.flash = { color: '#ffffff', a: 0.4 };
      const w = this.frontWheel();
      this.emitDebris(w, 22);
      this.emitSmoke(w, 16, 1.3, '#8a8a96');
      this.hooks.onEvent?.('burst', 'none');
    });
    if (run.t > POP_AT && run.t < STOP_AT) {
      const k = (run.t - POP_AT) / (STOP_AT - POP_AT);
      this.spin = Math.cos(k * Math.PI * 2);
      if (Math.random() < dt * 22) this.emitSmoke({ x: this.carX() + (Math.random() - 0.5) * this.carLen * 0.6, y: this.carGround - 6 }, 1, 0.9, '#9a9aa8');
      if (Math.random() < dt * 30) this.emitRimSparks(this.frontWheel());
      if (Math.random() < dt * 25) this.objects.push({ kind: 'skid', x: this.scroll + (Math.random() - 0.5) * 2 });
    }
    once('stop', STOP_AT, () => {
      this.spin = 1;
      this.shake = 1;
      const s = this.carLen / CAR_LEN;
      const hx = this.carX() - this.carLen / 2 + this.design.head.x * s;
      const hy = this.carTop() + this.design.head.y * s;
      this.ejected = { x: hx, y: hy + 30 * s, vx: this.carLen * 1.25, vy: -this.carLen * 2.6, rot: 0, vr: 9, state: 'air', bounces: 0, t: 0 };
      this.emitSmoke({ x: hx, y: hy }, 6, 0.8, '#b0b0bc');
      this.hooks.onEvent?.('eject', 'none');
    });
    once('flag', FLAG_AT, () => {
      this.redFlag = 1;
      this.flash = { color: '#ff1e1e', a: 0.4 };
      this.objects.push({ kind: 'marshal', x: this.scroll + (this.W * 0.3) / this.ppm });
      this.hooks.onEvent?.('redflag', 'none');
    });
  }

  private updateEjected(dt: number) {
    const e = this.ejected;
    if (!e) return;
    e.t += dt;
    const s = this.carLen / CAR_LEN;
    const floor = this.carGround - 16 * s;
    if (e.state === 'air') {
      e.vy += this.carLen * 7.5 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.rot += e.vr * dt;
      if (e.y >= floor && e.vy > 0) {
        e.y = floor;
        e.bounces++;
        this.shake = Math.max(this.shake, 0.35);
        this.emitSmoke({ x: e.x, y: floor }, 3, 0.6, '#a0a0aa');
        if (e.bounces >= 2) { e.state = 'slide'; e.vy = 0; } else { e.vy *= -0.38; e.vx *= 0.55; e.vr *= 0.6; }
      }
    } else if (e.state === 'slide') {
      e.x += e.vx * dt;
      e.vx *= Math.max(0, 1 - dt * 4);
      e.rot += (Math.round(e.rot / (Math.PI * 2)) * Math.PI * 2 - e.rot) * Math.min(1, dt * 6);
      if (Math.abs(e.vx) < 12) { e.state = 'sit'; e.rot = 0; }
    } else {
      e.rot = Math.sin(e.t * 3) * 0.05;
    }
    e.x = Math.min(e.x, this.W - this.carLen * 0.15);
  }

  private finishRun() {
    const kind = this.run?.kind;
    this.run = null;
    this.target = 'cruise';
    if (kind === 'winner' || kind === 'grandslam') this.glove = 1;
  }

  // ---------------------------------------------------------------- geometry helpers
  private carX() { return this.W * (this.W < 700 ? 0.6 : 0.4) + this.W * this.surge; }
  private carTop() { return this.carGround - CAR_H * (this.carLen / CAR_LEN); }
  private wheelAt(w: { x: number; r: number }) {
    const s = this.carLen / CAR_LEN;
    const cx = this.carX();
    const x = cx + (cx - this.carLen / 2 + w.x * s - cx) * this.spin;
    return { x, y: this.carGround - w.r * s * 0.3 };
  }
  private rearWheel() { return this.wheelAt(this.design.rear); }
  private frontWheel() { return this.wheelAt(this.design.front); }

  private spawnFinish(kind: RunKind) {
    const p = PROFILES[kind];
    let d = 0;
    for (let t = 0; t < p.dur * 0.7; t += 1 / 240) d += speedAt(kind, t) / 240;
    this.objects.push({ kind: 'finish', x: this.scroll + d + (this.carLen * 0.5) / this.ppm });
  }

  // ---------------------------------------------------------------- particles
  private emitSparks(n: number) {
    const s = this.carLen / CAR_LEN;
    const x0 = this.carX() - this.carLen / 2;
    for (let i = 0; i < n; i++) {
      this.particles.push({
        k: 'spark', x: x0 + (250 + Math.random() * 450) * s, y: this.carGround - 2, vx: -this.v * this.ppm * (0.25 + Math.random() * 0.3), vy: -40 - Math.random() * 160,
        life: 0, max: 0.18 + Math.random() * 0.25, size: 1 + Math.random() * 1.5, color: Math.random() < 0.3 ? '#ffffff' : '#ffb347', rot: 0, vr: 0,
      });
    }
  }
  private emitRimSparks(w: { x: number; y: number }) {
    for (let i = 0; i < 2; i++) {
      this.particles.push({ k: 'spark', x: w.x, y: this.carGround - 1, vx: -this.v * this.ppm * 0.4 - Math.random() * 80, vy: -60 - Math.random() * 140, life: 0, max: 0.25, size: 1.5, color: '#ffd27a', rot: 0, vr: 0 });
    }
  }
  private emitSmoke(at: { x: number; y: number }, n: number, life: number, color = '#9a9aa8') {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        k: 'smoke', x: at.x + (Math.random() - 0.5) * 20, y: at.y + (Math.random() - 0.5) * 10, vx: -this.v * this.ppm * 0.5 - 20 - Math.random() * 40, vy: -10 - Math.random() * 30,
        life: 0, max: life * (0.7 + Math.random() * 0.6), size: this.carLen * (0.05 + Math.random() * 0.06), color, rot: 0, vr: 0,
      });
    }
  }
  private emitSpray() {
    const w = this.rearWheel();
    this.particles.push({ k: 'spray', x: w.x - this.carLen * 0.05, y: this.carGround - 6, vx: -this.v * this.ppm * 0.35 - Math.random() * 60, vy: -20 - Math.random() * 40, life: 0, max: 0.6 + Math.random() * 0.4, size: this.carLen * 0.05, color: '#d8e0ea', rot: 0, vr: 0 });
  }
  private emitDebris(w: { x: number; y: number }, n: number) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        k: 'debris', x: w.x, y: w.y - 6, vx: -80 - Math.random() * 260 + (Math.random() < 0.3 ? 300 : 0), vy: -120 - Math.random() * 260, life: 0, max: 1.4, size: 2 + Math.random() * 5,
        color: Math.random() < 0.7 ? '#141416' : '#e10600', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 20,
      });
    }
  }
  private emitConfetti(n: number, kind: RunKind) {
    const cols = kind === 'grandslam' ? ['#a855f7', '#c084fc', '#ffd60a', '#ffffff', '#f0abfc'] : ['#22c55e', '#ffd60a', '#ffffff', this.livery.primary, this.livery.accent];
    for (let i = 0; i < n; i++) {
      this.particles.push({
        k: 'confetti', x: Math.random() * this.W, y: -20 - Math.random() * this.H * 0.3, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 90,
        life: 0, max: 3.5 + Math.random() * 1.5, size: 4 + Math.random() * 5, color: cols[i % cols.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
      });
    }
  }
  private launchRocket(kind: RunKind) {
    const x = this.W * (0.15 + Math.random() * 0.7);
    this.particles.push({
      k: 'rocket', x, y: this.standTop, vx: (Math.random() - 0.5) * 40, vy: -(this.H * 0.55 + Math.random() * this.H * 0.25), life: 0, max: 0.55 + Math.random() * 0.2,
      size: 2, color: kind === 'grandslam' ? (Math.random() < 0.6 ? '#c084fc' : '#ffd60a') : (Math.random() < 0.5 ? '#22c55e' : '#ffd60a'), rot: 0, vr: 0,
    });
  }
  private explode(p: Particle) {
    const n = 48;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.1;
      const sp = 90 + Math.random() * 120;
      this.particles.push({ k: 'ember', x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 1 + Math.random() * 0.6, size: 1.6, color: Math.random() < 0.2 ? '#ffffff' : p.color, rot: 0, vr: 0 });
    }
  }

  private updateParticles(dt: number) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) {
        if (p.k === 'rocket') this.explode(p);
        ps.splice(i, 1);
        continue;
      }
      switch (p.k) {
        case 'spark': p.vy += 900 * dt; break;
        case 'smoke': case 'spray': p.vx *= 1 - dt * 1.5; p.vy -= 12 * dt; p.size += this.carLen * 0.12 * dt; break;
        case 'debris':
          p.vy += 1100 * dt;
          if (p.y > this.carGround && p.vy > 0) { p.vy *= -0.35; p.vx *= 0.6; p.y = this.carGround; }
          p.vx -= this.v * this.ppm * 0.02;
          break;
        case 'confetti': p.vx += Math.sin(this.time * 3 + p.rot) * 30 * dt; break;
        case 'ember': p.vy += 60 * dt; p.vx *= 1 - dt * 0.9; p.vy *= 1 - dt * 0.9; break;
        case 'rocket': p.vy *= 1 - dt * 1.2; break;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    if (ps.length > 800) ps.splice(0, ps.length - 800);
  }

  // ---------------------------------------------------------------- drawing
  private strip(tile: HTMLCanvasElement | null, factor: number, y: number, h: number, blurred: HTMLCanvasElement | null = null) {
    if (!tile) return;
    const g = this.g;
    const w = tile.width / this.dpr;
    const off = ((this.scroll * this.ppm * factor) % w + w) % w;
    const pxPerFrame = (this.v * this.ppm * factor) / 60;
    const blur = blurred ? Math.min(1, Math.max(0, (pxPerFrame - 3) / 22)) : 0;
    if (blur < 1) for (let x = -off - w; x < this.W + w; x += w) g.drawImage(tile, x, y, w + 1, h);
    if (blur > 0 && blurred) {
      g.globalAlpha = blur;
      for (let x = -off - w; x < this.W + w; x += w) g.drawImage(blurred, x, y, w + 1, h);
      g.globalAlpha = 1;
    }
  }

  private draw() {
    const g = this.g;
    const { W, H, pal, carLen: L } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const speedK = Math.min(1, this.v / 100);
    const sh = this.reduced ? 0 : this.shake * L * 0.03 + speedK * speedK * L * 0.006;
    const sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh;

    g.fillStyle = this.skyGrad ?? '#141233';
    g.fillRect(0, 0, W, H);
    if (pal.sun) {
      const sy0 = this.horizon * (this.look.time === 'day' ? 0.25 : 1);
      const sun = g.createRadialGradient(W * pal.sunX, sy0, 0, W * pal.sunX, sy0, Math.max(W, H) * 0.5);
      sun.addColorStop(0, pal.sun);
      sun.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sun;
      g.fillRect(0, 0, W, H);
    }
    if (pal.glow) {
      const gl = g.createLinearGradient(0, this.horizon - L * 0.8, 0, this.horizon);
      gl.addColorStop(0, 'rgba(0,0,0,0)');
      gl.addColorStop(1, pal.glow);
      g.fillStyle = gl;
      g.fillRect(0, this.horizon - L * 0.8, W, L * 0.8);
    }
    if (pal.stars) {
      for (const s of this.stars) {
        g.globalAlpha = 0.35 + 0.35 * Math.sin(this.time * 1.3 + s.p);
        g.fillStyle = '#ffffff';
        g.fillRect(s.x, s.y, s.r, s.r);
      }
      g.globalAlpha = 1;
    }
    if (pal.cloud) {
      g.globalAlpha = this.look.time === 'overcast' ? 0.85 : 0.92;
      for (const c of this.clouds) {
        const span = W + c.w * 2;
        const x = ((c.x - this.time * 6 * c.s - this.scroll * this.ppm * 0.004) % span + span) % span - c.w;
        g.drawImage(c.sprite, x, c.y, c.w, c.h);
      }
      g.globalAlpha = 1;
    }

    const zoom = 1 + speedK * 0.035;
    g.save();
    g.translate(this.carX() + sx, this.carGround + sy);
    g.scale(zoom, zoom);
    g.translate(-this.carX(), -this.carGround);

    if (this.tFar) {
      const h = this.tFar.height / this.dpr;
      this.strip(this.tFar, 0.03, this.horizon - h, h);
    }
    this.drawSkyParticles();
    if (this.tMid) {
      const h = this.tMid.height / this.dpr;
      this.strip(this.tMid, 0.14, this.midBottom - h, h);
    }
    if (pal.lights) this.drawPylons();
    this.strip(this.tStand, 0.42, this.standTop, this.standBottom - this.standTop, this.tStandBlur);
    if (this.look.stands === 'modern' || this.look.stands === 'classic') this.drawCrowdFlashes();
    this.strip(this.tFence, 0.92, this.fenceTop, this.trackTop - this.fenceTop, this.tFenceBlur);
    this.strip(this.tAsphalt, 1, this.trackTop, this.trackH);
    g.fillStyle = pal.line;
    if (this.era !== '50s' && this.era !== '60s') g.fillRect(-W, this.trackTop + this.trackH * 0.06, W * 3, Math.max(2, L * 0.012));
    this.drawKerb();
    this.drawObjects();
    if (this.look.rain) this.drawReflection();
    this.drawTrail();
    this.drawCar();
    this.drawEjected();
    this.drawGroundParticles();
    g.fillStyle = this.look.runoff === 'sand' ? '#c8b07a' : pal.grass;
    g.fillRect(-W, this.ground, W * 3, H - this.ground + 20);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(-W, this.ground, W * 3, 3);
    g.restore();

    this.drawSpeedLines(speedK);
    this.drawConfetti();
    if (this.look.rain) this.drawRain();
    if (this.flash.a > 0 && !this.reduced) {
      g.globalAlpha = this.flash.a;
      g.fillStyle = this.flash.color;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    if (this.redFlag > 0 && !this.reduced) {
      g.globalAlpha = 0.07 + 0.05 * Math.sin(this.time * 6);
      g.fillStyle = '#ff1e1e';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    this.drawFilmGrade();
    // keep the interface readable: bright skies get a deeper scrim at the top
    const bright = this.look.time === 'day' || this.look.time === 'overcast';
    const vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, bright ? 'rgba(12,10,36,0.62)' : 'rgba(10,8,30,0.35)');
    vg.addColorStop(bright ? 0.62 : 0.45, 'rgba(10,8,30,0)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  /** Old footage look for the old eras: desaturated, warm, grainy, with the odd scratch. */
  private drawFilmGrade() {
    const strength = { '50s': 1, '60s': 0.8, '70s': 0.45, '80s': 0.2, '90s': 0, modern: 0 }[this.era];
    if (!strength) return;
    const g = this.g;
    const { W, H } = this;
    g.globalCompositeOperation = 'saturation';
    g.globalAlpha = 0.65 * strength;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.35 * strength;
    g.fillStyle = '#e8c38f';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    if (this.tGrain) {
      // grain shifts at film speed (12 fps), not every frame, so it reads as film rather than flicker
      const f = this.reduced ? 0 : Math.floor(this.time * 12);
      const ox = (f * 97) % 256, oy = (f * 61) % 256;
      g.globalAlpha = 0.35 * strength;
      for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) g.drawImage(this.tGrain, x, y);
    }
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(30,18,6,${0.45 * strength})`);
    g.globalAlpha = 1;
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  private drawPylons() {
    const g = this.g;
    const L = this.carLen, top = this.standTop - L * 0.55, base = this.standBottom;
    const spacing = L * 1.6;
    const off = ((this.scroll * this.ppm * 0.25) % spacing + spacing) % spacing;
    for (let x = -off; x < this.W + spacing; x += spacing) {
      g.fillStyle = 'rgba(20,16,40,0.9)';
      g.fillRect(x - 1.5, top, 3, base - top);
      g.fillRect(x - L * 0.07, top - L * 0.03, L * 0.14, L * 0.05);
      const gl = g.createRadialGradient(x, top, 0, x, top, L * 0.35);
      gl.addColorStop(0, 'rgba(255,246,220,0.55)');
      gl.addColorStop(0.2, 'rgba(255,246,220,0.18)');
      gl.addColorStop(1, 'rgba(255,246,220,0)');
      g.fillStyle = gl;
      g.fillRect(x - L * 0.35, top - L * 0.35, L * 0.7, L * 0.7);
      g.fillStyle = this.pal.line;
      for (let k = -2; k <= 2; k++) g.fillRect(x + k * L * 0.026 - 2, top - L * 0.022, 4, 3);
    }
  }

  private drawCrowdFlashes() {
    const g = this.g;
    const big = this.run && (this.run.kind === 'winner' || this.run.kind === 'grandslam') && this.run.t > this.run.dur * 0.5;
    const n = big ? 14 : 1;
    for (let i = 0; i < n; i++) {
      if (Math.random() > (big ? 0.9 : 0.25)) continue;
      const x = Math.random() * this.W;
      const y = this.standTop + (this.standBottom - this.standTop) * (0.2 + Math.random() * 0.7);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(x, y, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }

  private drawKerb() {
    const g = this.g;
    const L = this.carLen;
    const y = this.ground - L * 0.05;
    const h = L * 0.05;
    const kerb = this.look.kerb;
    if (!kerb) {
      g.fillStyle = hexMix(this.pal.grass, '#000000', 0.1);
      g.fillRect(-this.W, y, this.W * 3, h);
      return;
    }
    const blockW = this.ppm * 1.1;
    const pxPerFrame = (this.v * this.ppm) / 60;
    const blur = Math.min(1, Math.max(0, (pxPerFrame - blockW * 0.25) / (blockW * 0.6)));
    const mixed = hexMix(kerb[0], kerb[1], 0.5);
    if (blur >= 1) {
      g.fillStyle = mixed;
      g.fillRect(-this.W, y, this.W * 3, h);
    } else {
      const off = ((this.scroll * this.ppm) % (blockW * 2) + blockW * 2) % (blockW * 2);
      for (let x = -off - blockW * 2; x < this.W + blockW * 2; x += blockW * 2) {
        g.fillStyle = kerb[0];
        g.fillRect(x, y, blockW, h);
        g.fillStyle = kerb[1];
        g.fillRect(x + blockW, y, blockW, h);
      }
      if (blur > 0) { g.globalAlpha = blur; g.fillStyle = mixed; g.fillRect(-this.W, y, this.W * 3, h); g.globalAlpha = 1; }
    }
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(-this.W, y, this.W * 3, 2);
  }

  private worldToScreen(x: number) { return this.carX() + (x - this.scroll) * this.ppm; }

  private drawObjects() {
    const g = this.g;
    const L = this.carLen;
    for (const o of this.objects) {
      const x = this.worldToScreen(o.x);
      if (x < -L * 2 || x > this.W + L * 2) continue;
      if (o.kind === 'skid') {
        g.fillStyle = 'rgba(10,10,12,0.35)';
        g.fillRect(x - L * 0.3, this.carGround - 4, L * 0.6, 3);
        continue;
      }
      if (o.kind === 'finish') {
        const cw = L * 0.04;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 2; c++) {
          g.fillStyle = (r + c) % 2 ? '#111' : '#f5f3ff';
          g.fillRect(x + c * cw, this.trackTop + r * (this.trackH / 8), cw, this.trackH / 8);
        }
        const top = this.fenceTop - L * 0.7;
        g.fillStyle = '#1b1830';
        g.fillRect(x - 3, top, 6, this.barrierTop - top);
        g.fillRect(x - L * 0.25, top, L * 0.5, L * 0.12);
        g.fillStyle = '#e8182a';
        for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x - L * 0.18 + k * L * 0.09, top + L * 0.06, L * 0.022, 0, Math.PI * 2); g.fill(); }
        this.drawFlag(x + 3, top + L * 0.16, L * 0.22, L * 0.15, 'chequered');
        continue;
      }
      // marshal post: a marshal waving the red flag, and a flashing red light panel
      const baseY = this.trackTop - L * 0.02;
      g.fillStyle = '#2a2a33';
      g.fillRect(x + L * 0.25, baseY - L * 0.55, 5, L * 0.55);
      const on = Math.sin(this.time * 12) > 0;
      g.fillStyle = on ? '#ff1e1e' : '#4a1010';
      g.fillRect(x + L * 0.18, baseY - L * 0.66, L * 0.2, L * 0.13);
      if (on) { const gl = g.createRadialGradient(x + L * 0.28, baseY - L * 0.6, 0, x + L * 0.28, baseY - L * 0.6, L * 0.3); gl.addColorStop(0, 'rgba(255,40,40,0.6)'); gl.addColorStop(1, 'rgba(255,40,40,0)'); g.fillStyle = gl; g.fillRect(x - L * 0.1, baseY - L * 0.9, L * 0.8, L * 0.6); }
      g.fillStyle = '#ff7a00';
      g.beginPath(); g.roundRect(x - L * 0.04, baseY - L * 0.26, L * 0.08, L * 0.18, 4); g.fill();
      g.fillStyle = '#1b1b1f'; g.fillRect(x - L * 0.035, baseY - L * 0.08, L * 0.025, L * 0.08); g.fillRect(x + L * 0.01, baseY - L * 0.08, L * 0.025, L * 0.08);
      g.fillStyle = '#f5f3ff'; g.beginPath(); g.arc(x, baseY - L * 0.3, L * 0.035, 0, Math.PI * 2); g.fill();
      const ang = -1.1 + Math.sin(this.time * 9) * 0.5;
      const hx = x + Math.cos(ang) * L * 0.16, hy = baseY - L * 0.22 + Math.sin(ang) * L * 0.16;
      g.strokeStyle = '#ff7a00'; g.lineWidth = L * 0.02; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, baseY - L * 0.22); g.lineTo(hx, hy); g.stroke();
      g.strokeStyle = '#ddd'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + L * 0.02, hy - L * 0.16); g.stroke();
      this.drawFlag(hx + L * 0.02, hy - L * 0.16, L * 0.17, L * 0.11, 'red');
    }
  }

  private drawFlag(x: number, y: number, w: number, h: number, kind: 'chequered' | 'red') {
    const g = this.g;
    const cols = 6, rows = 4;
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(this.flagWave + c * 0.9) * h * 0.12;
      for (let r = 0; r < rows; r++) {
        g.fillStyle = kind === 'red' ? (c % 2 ? '#e11d1d' : '#ff2b2b') : (r + c) % 2 ? '#111' : '#f5f3ff';
        g.fillRect(x + (c * w) / cols, y + wave + (r * h) / rows, w / cols + 0.5, h / rows + 0.5);
      }
    }
  }

  private drawTrail() {
    if (this.v < 30 || this.spin < 0.9) return;
    const g = this.g;
    const s = this.carLen / CAR_LEN;
    const rearX = this.carX() - this.carLen / 2 + 30 * s;
    const y = this.carTop() + 170 * s;
    const len = this.carLen * (0.6 + (this.v / 100) * 2.4);
    const gs = this.run?.kind === 'grandslam';
    const grad = g.createLinearGradient(rearX, 0, rearX - len, 0);
    grad.addColorStop(0, gs ? 'rgba(192,132,252,0.75)' : 'rgba(255,60,60,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = grad;
    g.fillRect(rearX - len, y - 9 * s, len, 18 * s);
    if (gs) {
      const g2 = g.createLinearGradient(rearX, 0, rearX - len * 1.3, 0);
      g2.addColorStop(0, 'rgba(168,85,247,0.35)');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = g2;
      g.fillRect(rearX - len * 1.3, this.carTop() + 60 * s, len * 1.3, 150 * s);
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** Wet track: a faint upside-down reflection of the car. */
  private drawReflection() {
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(-this.W, this.carGround, this.W * 3, this.ground - this.carGround);
    g.clip();
    g.translate(0, this.carGround * 2);
    g.scale(1, -1);
    g.globalAlpha = 0.18;
    this.drawCar(true);
    g.restore();
  }

  private drawCar(reflection = false) {
    const g = this.g;
    const s = this.carLen / CAR_LEN;
    const cx = this.carX();
    const d = this.design;
    const speedK = Math.min(1, this.v / 100);
    const buzz = this.reduced ? 0 : Math.sin(this.time * 47) * s * (2 + speedK * 3) * (this.v > 0.5 ? 1 : 0.4);
    const x0 = cx - this.carLen / 2;
    const y0 = this.carTop() + buzz * 0.4;
    if (!reflection) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(cx, this.carGround + 2, this.carLen * 0.5 * Math.max(0.3, Math.abs(this.spin)), this.carLen * 0.025, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.save();
    // spin (red flag): squash through the side view, turning the car round
    g.translate(cx, 0);
    g.scale(Math.abs(this.spin) < 0.001 ? 0.001 : this.spin, 1);
    g.translate(-cx, 0);
    g.save();
    const wob = this.flat ? Math.sin(this.time * 22) * 0.02 : 0;
    const nose = this.frontFlat ? 0.03 : 0;
    g.translate(x0 + d.rear.x * s, this.carGround);
    g.rotate(this.pitch + wob + nose);
    g.translate(-(x0 + d.rear.x * s), -this.carGround);
    g.translate(x0, y0 + (this.flat ? d.rear.r * s * 0.12 : 0));
    d.draw(g, s, this.livery, this.number, { drs: this.drs, noDriver: !!this.ejected, helmet: this.kit ?? undefined, skin: this.skin });
    if (this.era === 'modern' && (this.v < 20 || this.redFlag > 0) && !reflection && Math.sin(this.time * 14) > 0) {
      g.globalCompositeOperation = 'lighter';
      const gl = g.createRadialGradient(62 * s, 168 * s, 0, 62 * s, 168 * s, 26 * s);
      gl.addColorStop(0, 'rgba(255,40,40,0.95)');
      gl.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = gl;
      g.fillRect(36 * s, 142 * s, 52 * s, 52 * s);
      g.globalCompositeOperation = 'source-over';
    }
    if (this.glove > 0 && !this.ejected) {
      g.save();
      g.translate((d.head.x - 22) * s, (d.head.y + 2) * s);
      g.rotate(-0.6 - this.glove * 0.5 + Math.sin(this.time * 10) * 0.25 * this.glove);
      g.fillStyle = (this.kit ?? this.livery).primary;
      g.fillRect(-6 * s, -80 * s * this.glove, 14 * s, 80 * s * this.glove);
      g.fillStyle = (this.kit ?? this.livery).accent;
      g.beginPath();
      g.arc(1 * s, -88 * s * this.glove, 13 * s, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
    const blur = Math.min(1, this.v / 35);
    const rx = x0 + d.rear.x * s, fx = x0 + d.front.x * s;
    // the front wheel follows the nose up a little on launch, and stays on the road under braking
    const lift = Math.max(0, Math.sin(this.pitch)) * (d.front.x - d.rear.x) * s;
    const style = d.wheel;
    const compound = this.era === 'modern' ? undefined : null;
    // each wheel turns at its own rate (big old rear tyres turn slower than small fronts)
    const spinOf = (r: number) => ({ angle: (this.wheelAngle * WHEEL_R) / r, v: (this.v * WHEEL_R) / r });
    const rs = spinOf(d.rear.r), fs = spinOf(d.front.r);
    drawWheel(g, rx, this.carGround - d.rear.r * s + (this.flat ? d.rear.r * s * 0.18 : 0), d.rear.r * s, rs.angle, blur, { flat: this.flat, style, compound, v: rs.v });
    drawWheel(g, fx, this.carGround - d.front.r * s - lift * 0.5 + (this.frontFlat ? d.front.r * s * 0.18 : 0), d.front.r * s, fs.angle, blur, {
      flat: this.frontFlat, style, compound, v: fs.v,
      glow: this.run && this.run.kind !== 'none' && this.run.t > this.run.dur - 1 && this.v > 25 ? 0.8 : 0,
    });
    g.restore();
  }

  private drawEjected() {
    const e = this.ejected;
    if (!e) return;
    const g = this.g;
    const s = this.carLen / CAR_LEN;
    const pose = e.state === 'air' ? 'tumble' : 'sit';
    g.fillStyle = 'rgba(0,0,0,0.35)';
    const hgt = Math.max(0, this.carGround - e.y);
    g.beginPath(); g.ellipse(e.x, this.carGround + 2, this.carLen * 0.08 * (1 - Math.min(0.7, hgt / this.carLen)), this.carLen * 0.015, 0, 0, Math.PI * 2); g.fill();
    drawDriverFigure(g, e.x, e.y, s * 1.35, e.rot, this.kit ?? this.livery, this.era, pose, e.t, this.skin);
    if (e.state !== 'air') {
      const hx = e.x, hy = e.y - 104 * s * 1.35;
      for (let k = 0; k < 3; k++) {
        const a = e.t * 4 + (k * Math.PI * 2) / 3;
        const px = hx + Math.cos(a) * this.carLen * 0.07, py = hy - this.carLen * 0.06 + Math.sin(a) * this.carLen * 0.02;
        g.fillStyle = '#ffd60a';
        g.beginPath();
        for (let i = 0; i < 10; i++) { const rr = i % 2 ? 2.5 : 6; const aa = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(px + Math.cos(aa) * rr, py + Math.sin(aa) * rr); }
        g.closePath();
        g.fill();
      }
    }
  }

  private drawSkyParticles() {
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (p.k !== 'ember' && p.k !== 'rocket') continue;
      g.globalAlpha = 1 - p.life / p.max;
      g.strokeStyle = p.color;
      g.lineWidth = p.size;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawGroundParticles() {
    const g = this.g;
    for (const p of this.particles) {
      const a = 1 - p.life / p.max;
      switch (p.k) {
        case 'smoke':
        case 'spray':
          g.globalAlpha = a * (p.k === 'spray' ? 0.22 : 0.45);
          g.fillStyle = p.color;
          g.beginPath();
          g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          g.fill();
          break;
        case 'spark':
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = a;
          g.strokeStyle = p.color;
          g.lineWidth = p.size;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
          g.stroke();
          g.globalCompositeOperation = 'source-over';
          break;
        case 'debris':
          g.globalAlpha = Math.min(1, a * 2);
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          g.fillStyle = p.color;
          g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          g.restore();
          break;
        default: break;
      }
    }
    g.globalAlpha = 1;
  }

  private drawConfetti() {
    const g = this.g;
    for (const p of this.particles) {
      if (p.k !== 'confetti') continue;
      g.globalAlpha = Math.min(1, (1 - p.life / p.max) * 3);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.scale(1, Math.abs(Math.sin(p.rot * 2)) * 0.8 + 0.2);
      g.fillStyle = p.color;
      g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  private drawRain() {
    const g = this.g;
    const dt = 1 / 60;
    g.strokeStyle = 'rgba(210,222,235,0.4)';
    g.lineWidth = 1;
    g.beginPath();
    for (const d of this.rain) {
      if (!this.reduced) {
        d.y += 900 * dt;
        d.x -= (120 + this.v * this.ppm * 0.25) * dt;
        if (d.y > this.H) { d.y = -d.l; d.x = Math.random() * (this.W + 200); }
        if (d.x < -20) d.x += this.W + 40;
      }
      g.moveTo(d.x, d.y);
      g.lineTo(d.x + d.l * 0.25, d.y - d.l);
    }
    g.stroke();
  }

  private drawSpeedLines(speedK: number) {
    if (speedK < 0.35 || this.reduced) return;
    const g = this.g;
    const n = Math.round(10 + speedK * 26);
    const r = rng(Math.floor(this.time * 30));
    g.strokeStyle = this.run?.kind === 'grandslam' ? 'rgba(216,180,254,0.5)' : 'rgba(255,255,255,0.35)';
    for (let i = 0; i < n; i++) {
      const y = this.standTop + r() * (this.ground - this.standTop);
      const len = this.carLen * (0.4 + r() * 1.4) * speedK;
      const x = r() * (this.W + len);
      g.globalAlpha = (speedK - 0.3) * r();
      g.lineWidth = r() < 0.2 ? 2 : 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - len, y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}
