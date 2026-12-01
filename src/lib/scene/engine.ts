/**
 * THE RACE SCENE — a side-on, broadcast-style tracking shot of the player's car at a twilight
 * circuit, drawn on one <canvas>. Every answer is a run: the better the stage, the faster and
 * further the car goes, and each stage has its own moment (blowout, Q2, Q3, the win, the Grand Slam).
 *
 * Layers, back to front (each scrolls at its own parallax factor):
 *   sky + stars + sun glow → skyline → floodlight pylons → grandstand → catch fence + barrier →
 *   track + kerbs + objects (finish line, braking boards) → car → particles → foreground → overlays
 *
 * Static layers are pre-rendered into tiles on resize; the frame loop only blits and composes.
 * Reduced motion: nothing scrolls, shakes or flashes; the scene is redrawn only when it changes.
 */
import { CAR_H, CAR_LEN, WHEEL_FRONT, WHEEL_R, WHEEL_REAR, drawCarBody, drawWheel } from './car';
import type { Livery } from '../teams';
import type { TierId } from '../game/tiers.config';

export type RunKind = TierId | 'none';
export type SceneEvent = 'launch' | 'burst' | 'drs' | 'finish' | 'firework' | 'stall' | 'done';

interface Profile { peak: number; dur: number; acc: number }
const IDLE_V = 9; // m/s while you think
const PROFILES: Record<RunKind, Profile> = {
  none: { peak: 0, dur: 1.8, acc: 0 },
  blowout: { peak: 46, dur: 3.0, acc: 0.75 },
  q2: { peak: 52, dur: 2.6, acc: 0.9 },
  q3: { peak: 66, dur: 3.0, acc: 1.0 },
  winner: { peak: 82, dur: 3.8, acc: 1.1 },
  grandslam: { peak: 96, dur: 4.6, acc: 1.15 },
};
const BURST_AT = 0.8;
const DRS_AT = 1.1;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Car speed (m/s) at time t of a run. Pure, so the distance can be integrated up front. */
export function speedAt(kind: RunKind, t: number): number {
  const p = PROFILES[kind];
  if (kind === 'none') return IDLE_V * Math.max(0, 1 - t / 0.35) ** 2;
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
  /** Real metres this answer is worth (shown on the odometer), and where the odometer started. */
  meters: number; odoStart: number;
  /** Visual metres the run covers (integral of speedAt), for mapping progress → odometer. */
  travel: number; travelled: number;
  fired: Set<string>;
  resolve: () => void;
}

type PKind = 'spark' | 'smoke' | 'debris' | 'confetti' | 'ember' | 'rocket';
interface Particle { k: PKind; x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; rot: number; vr: number; trail?: number }

interface WorldObject { kind: 'finish' | 'board'; x: number; label?: string }

interface Palette {
  sky: [number, string][]; sun: string; skyline: string; window: string; stand: string; standShade: string; roof: string;
  fence: string; barrier: string; runoff: string; asphalt: string; asphaltHi: string; line: string; grass: string; star: boolean; lamp: string;
}
const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: {
    sky: [[0, '#0d0b26'], [0.42, '#1f1748'], [0.7, '#4a2361'], [0.86, '#a3405e'], [0.95, '#e0714d'], [1, '#f6a554']],
    sun: 'rgba(255,170,90,0.55)', skyline: '#1b1336', window: '#ffd27a', stand: '#231d3f', standShade: '#151129', roof: '#2e2752',
    fence: 'rgba(200,200,230,0.22)', barrier: '#1a1832', runoff: '#3b3a4a', asphalt: '#2a2a33', asphaltHi: '#33333e', line: '#e9e7f5', grass: '#173d2a', star: true, lamp: '#fff6dc',
  },
  light: {
    sky: [[0, '#4f8fd6'], [0.6, '#8fc1ec'], [0.9, '#d9ecf7'], [1, '#f4f1e4']],
    sun: 'rgba(255,250,220,0.6)', skyline: '#93a9c4', window: '#e6eef7', stand: '#5f6b80', standShade: '#4a5466', roof: '#d9dde4',
    fence: 'rgba(60,70,90,0.25)', barrier: '#2b3140', runoff: '#8a8f86', asphalt: '#4a4c53', asphaltHi: '#55575f', line: '#ffffff', grass: '#3f8a3e', star: false, lamp: '#ffffff',
  },
};

const CROWD = ['#ff2d3d', '#ff8000', '#00a19c', '#1e5bc6', '#ffd60a', '#f5f3ff', '#e10600', '#0090ff', '#52e252', '#ff87bc', '#26272b', '#c8ccce'];
const BOARDS = ['GRIDLION', 'RARER GOES FURTHER', 'BOX BOX', 'DRS ZONE', 'TURN 1', 'PIT LANE', 'SECTOR 2', 'NAME IT', 'GO RARER'];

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

export interface SceneHooks {
  onOdometer?: (meters: number) => void;
  onEvent?: (e: SceneEvent, kind: RunKind) => void;
}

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
  private number: string;
  private reduced: boolean;
  private pal: Palette;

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
  private skylineBase = 0;

  // tiles
  private tSkyline: HTMLCanvasElement | null = null;
  private tStand: HTMLCanvasElement | null = null;
  private tStandBlur: HTMLCanvasElement | null = null;
  private tFence: HTMLCanvasElement | null = null;
  private tFenceBlur: HTMLCanvasElement | null = null;
  private tAsphalt: HTMLCanvasElement | null = null;
  private skyGrad: CanvasGradient | null = null;
  private stars: { x: number; y: number; r: number; p: number }[] = [];

  // motion state
  private v = 0; // m/s
  private target: 'cruise' | 'park' = 'park';
  private scroll = 0; // metres travelled (world)
  private wheelAngle = 0;
  private pitch = 0;
  private prevV = 0;
  private surge = 0;
  private shake = 0;
  private flash = { color: '#fff', a: 0 };
  private flat = false;
  private drs = false;
  private glove = 0; // 0..1 celebration arm
  private run: Run | null = null;
  private odometer = 0;
  private particles: Particle[] = [];
  private objects: WorldObject[] = [];
  private flagWave = 0;

  constructor(private canvas: HTMLCanvasElement, opts: { livery: Livery; number: string; reduced: boolean; theme: 'dark' | 'light' }, private hooks: SceneHooks = {}) {
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('Canvas 2D not supported');
    this.g = g;
    this.livery = opts.livery;
    this.number = opts.number;
    this.reduced = opts.reduced;
    this.pal = PALETTES[opts.theme];
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    try { void document.fonts?.ready.then(() => { this.buildTiles(); this.dirty = true; }); } catch { /* ignore */ }
  }

  // ---------------------------------------------------------------- public API
  setLivery(livery: Livery, number: string) { this.livery = livery; this.number = number; this.dirty = true; }
  setTheme(theme: 'dark' | 'light') { this.pal = PALETTES[theme]; this.buildTiles(); this.dirty = true; }
  setReduced(reduced: boolean) { this.reduced = reduced; this.dirty = true; }
  setOdometer(m: number) { this.odometer = m; }
  hooksRef(h: SceneHooks) { this.hooks = h; }

  /** Rolling gently while the player thinks. */
  cruise() {
    this.target = 'cruise'; this.flat = false; this.drs = false; this.glove = 0; this.dirty = true;
    // the celebration is over: let the confetti and fireworks clear before the next question
    for (const p of this.particles) if (p.k === 'confetti' || p.k === 'ember') p.max = Math.min(p.max, p.life + 0.6);
  }
  /** Coming to a stop (menus, results, the start lights). */
  park() { this.target = 'park'; this.dirty = true; }

  /** Play the run for an answer. Resolves when the car settles back to cruising. */
  play(kind: RunKind, meters: number): Promise<void> {
    if (this.run) { this.run.resolve(); this.finishRun(); }
    const p = PROFILES[kind];
    let travel = 0;
    for (let t = 0; t < p.dur; t += 1 / 240) travel += speedAt(kind, t) / 240;
    return new Promise((resolve) => {
      this.run = { kind, t: 0, dur: p.dur, meters, odoStart: this.odometer, travel, travelled: 0, fired: new Set(), resolve };
      this.flat = false;
      this.drs = false;
      this.glove = 0;
      this.dirty = true;
      if (kind === 'winner' || kind === 'grandslam') this.spawnFinish(kind);
      if (this.reduced) {
        // No motion: settle immediately, keep the odometer honest.
        this.odometer += meters;
        this.hooks.onOdometer?.(this.odometer);
        this.hooks.onEvent?.('done', kind);
        this.run = null;
        if (kind === 'blowout') this.flat = true;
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
    const narrow = this.W < 700;
    this.carLen = narrow ? Math.min(260, Math.max(165, this.W * 0.48)) : Math.min(380, Math.max(210, Math.min(this.W * 0.27, this.H * 0.31)));
    this.ppm = this.carLen / 5.6;
    const fg = Math.max(12, this.carLen * 0.06);
    this.ground = this.H - fg;
    this.trackH = this.carLen * 0.4;
    this.trackTop = this.ground - this.trackH;
    this.carGround = this.trackTop + this.trackH * 0.72;
    this.barrierTop = this.trackTop - this.carLen * 0.04 - this.carLen * 0.1;
    this.fenceTop = this.barrierTop - this.carLen * 0.2;
    this.standBottom = this.barrierTop - this.carLen * 0.02;
    this.standTop = this.standBottom - this.carLen * 0.46;
    this.skylineBase = this.standTop + this.carLen * 0.16;
    this.buildTiles();
    this.dirty = true;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.run?.resolve();
    this.run = null;
  }

  // ---------------------------------------------------------------- tiles
  private tile(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * this.dpr);
    c.height = Math.ceil(h * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    draw(g);
    return c;
  }

  private buildTiles() {
    const { W, H, carLen: L, pal } = this;
    // sky
    this.skyGrad = this.g.createLinearGradient(0, 0, 0, this.skylineBase + L * 0.1);
    for (const [o, c] of pal.sky) this.skyGrad.addColorStop(o, c);
    const rs = rng(7);
    this.stars = Array.from({ length: Math.round((W * H) / 9000) }, () => ({ x: rs() * W, y: rs() * this.skylineBase * 0.75, r: rs() * 1.2 + 0.3, p: rs() * 6.28 }));

    // skyline: towers and an arched canopy far away
    const skW = Math.max(1400, W);
    const skH = L * 1.2;
    this.tSkyline = this.tile(skW, skH, (g) => {
      const r = rng(11);
      let x = 0;
      while (x < skW) {
        const bw = L * (0.12 + r() * 0.25);
        const bh = skH * (0.25 + r() * 0.7) * (r() < 0.12 ? 1.25 : 1);
        const top = skH - Math.min(skH, bh);
        g.fillStyle = pal.skyline;
        g.fillRect(x, top, bw, skH - top);
        if (r() < 0.3) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + bw / 2, top - L * 0.08); g.lineTo(x + bw, top); g.fill(); }
        g.fillStyle = pal.window;
        for (let wy = top + 6; wy < skH - 4; wy += 7) for (let wx = x + 4; wx < x + bw - 4; wx += 6) if (r() < 0.16) { g.globalAlpha = 0.35 + r() * 0.5; g.fillRect(wx, wy, 2, 3); }
        g.globalAlpha = 1;
        x += bw + L * 0.02 * r();
      }
      // a long, low arched canopy (generic modern venue)
      g.strokeStyle = pal.skyline;
      g.lineWidth = L * 0.05;
      g.beginPath();
      g.ellipse(skW * 0.62, skH, L * 1.4, L * 0.55, 0, Math.PI, 0);
      g.stroke();
    });

    // grandstand: tiers of crowd under a roof
    const stW = 1100;
    const stH = this.standBottom - this.standTop;
    this.tStand = this.tile(stW, stH, (g) => {
      const r = rng(23);
      const roofH = stH * 0.08;
      const grad = g.createLinearGradient(0, 0, 0, stH);
      grad.addColorStop(0, pal.standShade);
      grad.addColorStop(1, pal.stand);
      g.fillStyle = grad;
      g.fillRect(0, roofH, stW, stH - roofH);
      // tiers
      const rows = 8;
      const rowH = (stH - roofH * 1.6) / rows;
      for (let i = 0; i < rows; i++) {
        const y = roofH * 1.4 + i * rowH;
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(0, y + rowH - 1.5, stW, 1.5);
        for (let x = 2; x < stW; x += 3.4 + r() * 2.2) {
          if (r() < 0.12) continue;
          g.fillStyle = CROWD[Math.floor(r() * CROWD.length)];
          g.globalAlpha = 0.22 + r() * 0.3;
          g.fillRect(x, y + rowH * 0.3 + r() * 1.5, Math.max(1.2, rowH * 0.22), Math.max(1.6, rowH * 0.36));
        }
      }
      g.globalAlpha = 1;
      // shade: the back rows sit in darkness under the roof
      const shade = g.createLinearGradient(0, roofH, 0, stH);
      shade.addColorStop(0, 'rgba(8,6,24,0.55)');
      shade.addColorStop(1, 'rgba(8,6,24,0.1)');
      g.fillStyle = shade;
      g.fillRect(0, roofH, stW, stH - roofH);
      // roof + columns
      g.fillStyle = pal.roof;
      g.fillRect(0, 0, stW, roofH);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(0, roofH - 2, stW, 2);
      g.fillStyle = pal.standShade;
      for (let x = 60; x < stW; x += 220) g.fillRect(x, roofH, 4, stH - roofH);
      // floodlights under the roof
      for (let x = 30; x < stW; x += 110) {
        const gl = g.createRadialGradient(x, roofH + 2, 0, x, roofH + 2, 26);
        gl.addColorStop(0, 'rgba(255,245,220,0.5)');
        gl.addColorStop(1, 'rgba(255,245,220,0)');
        g.fillStyle = gl;
        g.fillRect(x - 26, roofH - 24, 52, 52);
      }
    });

    // catch fence + barrier with trackside boards
    const fW = 1300;
    const fH = this.trackTop - this.fenceTop;
    this.tFence = this.tile(fW, fH, (g) => {
      const bTop = this.barrierTop - this.fenceTop;
      const bH = L * 0.1;
      // fence mesh + posts
      g.strokeStyle = pal.fence;
      g.lineWidth = 1;
      for (let x = 0; x < fW; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, bTop); g.stroke(); g.beginPath(); g.moveTo(x + 12, 0); g.lineTo(x, bTop); g.stroke(); }
      g.fillStyle = 'rgba(30,30,45,0.9)';
      for (let x = 0; x < fW; x += 130) g.fillRect(x, 0, 3, bTop);
      g.fillRect(0, 0, fW, 2);
      // barrier
      g.fillStyle = pal.barrier;
      g.fillRect(0, bTop, fW, bH);
      const r = rng(5);
      const boardColors = ['#ff2d3d', '#f5f3ff', '#141233', '#ffd60a', '#1e5bc6', '#7c3aed'];
      let x = 0, i = 0;
      while (x < fW) {
        const label = BOARDS[i % BOARDS.length];
        const bw = Math.max(L * 0.9, label.length * bH * 0.42 + bH);
        const bg = boardColors[Math.floor(r() * boardColors.length)];
        g.fillStyle = bg;
        g.fillRect(x + 2, bTop + 2, bw - 4, bH - 4);
        g.fillStyle = bg === '#f5f3ff' || bg === '#ffd60a' ? '#141233' : '#f5f3ff';
        g.font = `italic 800 ${bH * 0.56}px "Barlow Condensed", "Titillium Web", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(label, x + bw / 2, bTop + bH / 2 + 1);
        x += bw;
        i++;
      }
      // run-off strip
      g.fillStyle = pal.runoff;
      g.fillRect(0, bTop + bH, fW, fH - bTop - bH);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, bTop + bH, fW, 2);
    });

    this.tStandBlur = this.motionBlur(this.tStand, 26);
    this.tFenceBlur = this.motionBlur(this.tFence, 70);

    // asphalt texture
    this.tAsphalt = this.tile(512, Math.ceil(this.trackH), (g) => {
      const r = rng(3);
      const grad = g.createLinearGradient(0, 0, 0, this.trackH);
      grad.addColorStop(0, pal.asphalt);
      grad.addColorStop(0.55, pal.asphaltHi);
      grad.addColorStop(1, pal.asphalt);
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, this.trackH);
      for (let k = 0; k < 900; k++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
        g.fillRect(r() * 512, r() * this.trackH, 1.5, 1.5);
      }
      // rubbered-in racing line
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, this.trackH * 0.58, 512, this.trackH * 0.22);
    });
  }

  /** A horizontally smeared copy of a tile (averaged shifted copies), for speed. */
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

  // ---------------------------------------------------------------- frame loop
  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    if (this.reduced) {
      // Static picture: settle values and draw only when something changed.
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
    } else {
      const want = this.target === 'cruise' ? IDLE_V : 0;
      this.v += (want - this.v) * Math.min(1, dt * 1.6);
      if (Math.abs(this.v - want) < 0.01) this.v = want;
    }
    const accel = (this.v - this.prevV) / Math.max(dt, 1e-3);
    this.prevV = this.v;
    this.pitch += ((-accel * 0.0016) - this.pitch) * Math.min(1, dt * 6);
    this.pitch = Math.max(-0.05, Math.min(0.05, this.pitch));
    this.scroll += this.v * dt;
    this.wheelAngle += (this.v * dt) / 0.36;
    // the car surges forward on screen under acceleration, then the camera catches up
    const surgeTarget = Math.max(-0.02, Math.min(0.09, accel * 0.0022));
    this.surge += (surgeTarget - this.surge) * Math.min(1, dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash.a = Math.max(0, this.flash.a - dt * 1.6);
    this.flagWave += dt * 9;
    this.updateParticles(dt);
    // sparks off the plank at high speed
    if (this.v > 62 && Math.random() < (this.v - 60) / 40) this.emitSparks(1 + Math.floor(Math.random() * 3));
    if (this.flat && this.v > 3 && Math.random() < 0.5) this.emitRimSparks();
    // cull objects behind the camera
    const camLeft = this.scroll - this.W / this.ppm;
    this.objects = this.objects.filter((o) => o.x > camLeft - 50);
  }

  private choreograph(run: Run, dt: number) {
    const once = (k: string, at: number, fn: () => void) => { if (run.t >= at && !run.fired.has(k)) { run.fired.add(k); fn(); } };
    const { kind } = run;
    once('launch', 0, () => {
      this.hooks.onEvent?.(kind === 'none' ? 'stall' : 'launch', kind);
      if (kind !== 'none') { this.shake = 0.35; this.emitSmoke(this.rearWheel(), 4, 0.5); }
    });
    if (kind === 'none') {
      once('puff', 0.35, () => { this.emitSmoke({ x: this.carX() - this.carLen * 0.46, y: this.carTop() + this.carLen * 0.14 }, 6, 0.8, '#5b5b66'); this.shake = 0.25; });
      return;
    }
    if (kind === 'blowout') {
      once('burst', BURST_AT, () => {
        this.flat = true;
        this.shake = 1;
        this.flash = { color: '#ffffff', a: 0.35 };
        this.emitDebris(18);
        this.emitSmoke(this.rearWheel(), 14, 1.2, '#8a8a96');
        this.hooks.onEvent?.('burst', kind);
      });
      if (this.flat && Math.random() < dt * 30) this.emitSmoke(this.rearWheel(), 1, 0.9, '#77778a');
      return;
    }
    const st = { q2: '#f97316', q3: '#facc15', winner: '#22c55e', grandslam: '#a855f7' }[kind];
    once('sector', run.dur * 0.42, () => { this.flash = { color: st, a: kind === 'q2' ? 0.12 : 0.22 }; });
    if (kind === 'grandslam') once('drs', DRS_AT, () => { this.drs = true; this.shake = 0.4; this.hooks.onEvent?.('drs', kind); });
    if (kind === 'winner' || kind === 'grandslam') {
      if (run.t > run.dur * 0.72) this.glove = Math.min(1, this.glove + dt * 3);
      const n = kind === 'grandslam' ? 7 : 4;
      for (let i = 0; i < n; i++) once(`fw${i}`, run.dur * 0.5 + i * 0.32, () => { this.launchRocket(kind); this.hooks.onEvent?.('firework', kind); });
      once('confetti', run.dur * 0.62, () => this.emitConfetti(kind === 'grandslam' ? 160 : 90, kind));
    }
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
  private rearWheel() {
    const s = this.carLen / CAR_LEN;
    return { x: this.carX() - this.carLen / 2 + WHEEL_REAR.x * s, y: this.carGround - WHEEL_R * s * 0.3 };
  }

  private spawnFinish(kind: RunKind) {
    // Put the finish line where the car will be ~70% of the way through the run.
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
  private emitRimSparks() {
    const w = this.rearWheel();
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
  private emitDebris(n: number) {
    const w = this.rearWheel();
    for (let i = 0; i < n; i++) {
      this.particles.push({
        k: 'debris', x: w.x, y: w.y - 6, vx: -80 - Math.random() * 260, vy: -120 - Math.random() * 260, life: 0, max: 1.4, size: 2 + Math.random() * 5,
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
        case 'smoke': p.vx *= 1 - dt * 1.5; p.vy -= 12 * dt; p.size += this.carLen * 0.12 * dt; break;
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
    if (ps.length > 700) ps.splice(0, ps.length - 700);
  }

  // ---------------------------------------------------------------- drawing
  private strip(tile: HTMLCanvasElement | null, factor: number, y: number, h: number, blurred: HTMLCanvasElement | null = null) {
    if (!tile) return;
    const g = this.g;
    const w = tile.width / this.dpr;
    const off = ((this.scroll * this.ppm * factor) % w + w) % w;
    const pxPerFrame = (this.v * this.ppm * factor) / 60;
    const blur = blurred ? Math.min(1, Math.max(0, (pxPerFrame - 3) / 22)) : 0;
    if (blur < 1) for (let x = -off - w; x < this.W + w; x += w) g.drawImage(tile, x, y, w, h);
    if (blur > 0 && blurred) {
      g.globalAlpha = blur;
      for (let x = -off - w; x < this.W + w; x += w) g.drawImage(blurred, x, y, w, h);
      g.globalAlpha = 1;
    }
  }

  private draw() {
    const g = this.g;
    const { W, H, pal, carLen: L } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // camera shake + a slight zoom at speed, anchored on the car
    const speedK = Math.min(1, this.v / 100);
    const sh = this.reduced ? 0 : this.shake * L * 0.03 + speedK * speedK * L * 0.006;
    const sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh;

    // sky (no zoom: it is "infinitely" far)
    g.fillStyle = this.skyGrad ?? '#141233';
    g.fillRect(0, 0, W, H);
    const sun = g.createRadialGradient(W * 0.72, this.skylineBase, 0, W * 0.72, this.skylineBase, Math.max(W, H) * 0.5);
    sun.addColorStop(0, pal.sun);
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);
    if (pal.star) {
      for (const s of this.stars) {
        g.globalAlpha = 0.35 + 0.35 * Math.sin(this.time * 1.3 + s.p);
        g.fillStyle = '#ffffff';
        g.fillRect(s.x, s.y, s.r, s.r);
      }
      g.globalAlpha = 1;
    }

    const zoom = 1 + speedK * 0.035;
    g.save();
    g.translate(this.carX() + sx, this.carGround + sy);
    g.scale(zoom, zoom);
    g.translate(-this.carX(), -this.carGround);

    // skyline
    if (this.tSkyline) {
      const h = this.tSkyline.height / this.dpr;
      this.strip(this.tSkyline, 0.03, this.skylineBase - h, h);
    }
    // fireworks over the skyline, behind the stands
    this.drawSkyParticles();
    // floodlight pylons
    this.drawPylons();
    // grandstand
    this.strip(this.tStand, 0.42, this.standTop, this.standBottom - this.standTop, this.tStandBlur);
    this.drawCrowdFlashes();
    // fence, barrier, run-off
    this.strip(this.tFence, 0.92, this.fenceTop, this.trackTop - this.fenceTop, this.tFenceBlur);
    // track
    this.strip(this.tAsphalt, 1, this.trackTop, this.trackH);
    g.fillStyle = pal.line;
    g.fillRect(-W, this.trackTop + this.trackH * 0.06, W * 3, Math.max(2, L * 0.012));
    this.drawKerb();
    this.drawObjects();
    this.drawTrail();
    this.drawCar();
    this.drawGroundParticles();
    // foreground verge (fastest layer)
    g.fillStyle = pal.grass;
    g.fillRect(-W, this.ground, W * 3, H - this.ground + 20);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(-W, this.ground, W * 3, 3);
    g.restore();

    this.drawSpeedLines(speedK);
    this.drawConfetti();
    if (this.flash.a > 0 && !this.reduced) {
      g.globalAlpha = this.flash.a;
      g.fillStyle = this.flash.color;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    // vignette for focus on the content above
    const vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(10,8,30,0.35)');
    vg.addColorStop(0.45, 'rgba(10,8,30,0)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  private drawPylons() {
    const g = this.g;
    const { L, top, base } = { L: this.carLen, top: this.standTop - this.carLen * 0.55, base: this.standBottom };
    const spacing = L * 1.6;
    const off = ((this.scroll * this.ppm * 0.25) % spacing + spacing) % spacing;
    for (let x = -off; x < this.W + spacing; x += spacing) {
      g.fillStyle = 'rgba(20,16,40,0.9)';
      g.fillRect(x - 1.5, top, 3, base - top);
      g.fillRect(x - L * 0.07, top - L * 0.03, L * 0.14, L * 0.05);
      if (this.pal.star) {
        const gl = g.createRadialGradient(x, top, 0, x, top, L * 0.35);
        gl.addColorStop(0, 'rgba(255,246,220,0.55)');
        gl.addColorStop(0.2, 'rgba(255,246,220,0.18)');
        gl.addColorStop(1, 'rgba(255,246,220,0)');
        g.fillStyle = gl;
        g.fillRect(x - L * 0.35, top - L * 0.35, L * 0.7, L * 0.7);
        g.fillStyle = this.pal.lamp;
        for (let k = -2; k <= 2; k++) g.fillRect(x + k * L * 0.026 - 2, top - L * 0.022, 4, 3);
      }
    }
  }

  /** Phone-camera flashes in the crowd; a storm of them for the big moments. */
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
    const blockW = this.ppm * 1.1;
    const pxPerFrame = (this.v * this.ppm) / 60;
    const blur = Math.min(1, Math.max(0, (pxPerFrame - blockW * 0.25) / (blockW * 0.6)));
    if (blur >= 1) {
      g.fillStyle = '#f2a0a6';
      g.fillRect(-this.W, y, this.W * 3, h);
    } else {
      const off = ((this.scroll * this.ppm) % (blockW * 2) + blockW * 2) % (blockW * 2);
      for (let x = -off - blockW * 2; x < this.W + blockW * 2; x += blockW * 2) {
        g.fillStyle = '#e8182a';
        g.fillRect(x, y, blockW, h);
        g.fillStyle = '#f5f3ff';
        g.fillRect(x + blockW, y, blockW, h);
      }
      if (blur > 0) { g.globalAlpha = blur; g.fillStyle = '#f2a0a6'; g.fillRect(-this.W, y, this.W * 3, h); g.globalAlpha = 1; }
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
      if (o.kind === 'finish') {
        // chequered line across the track
        const cw = L * 0.04;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 2; c++) {
          g.fillStyle = (r + c) % 2 ? '#111' : '#f5f3ff';
          g.fillRect(x + c * cw, this.trackTop + r * (this.trackH / 8), cw, this.trackH / 8);
        }
        // gantry pylon at the barrier with a waving chequered flag
        const top = this.fenceTop - L * 0.7;
        g.fillStyle = '#1b1830';
        g.fillRect(x - 3, top, 6, this.barrierTop - top);
        g.fillRect(x - L * 0.25, top, L * 0.5, L * 0.12);
        g.fillStyle = '#e8182a';
        for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x - L * 0.18 + k * L * 0.09, top + L * 0.06, L * 0.022, 0, Math.PI * 2); g.fill(); }
        this.drawFlag(x + 3, top + L * 0.16, L * 0.22, L * 0.15);
      }
    }
  }

  private drawFlag(x: number, y: number, w: number, h: number) {
    const g = this.g;
    const cols = 6, rows = 4;
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(this.flagWave + c * 0.9) * h * 0.12;
      for (let r = 0; r < rows; r++) {
        g.fillStyle = (r + c) % 2 ? '#111' : '#f5f3ff';
        g.fillRect(x + (c * w) / cols, y + wave + (r * h) / rows, w / cols + 0.5, h / rows + 0.5);
      }
    }
  }

  /** Light trail behind the car at speed (purple for a Grand Slam). */
  private drawTrail() {
    if (this.v < 30) return;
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
    g.fillRect(rearX - len, y - 3 * s * 3, len, 6 * s * 3);
    if (gs) {
      const g2 = g.createLinearGradient(rearX, 0, rearX - len * 1.3, 0);
      g2.addColorStop(0, 'rgba(168,85,247,0.35)');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = g2;
      g.fillRect(rearX - len * 1.3, this.carTop() + 60 * s, len * 1.3, 150 * s);
    }
    g.globalCompositeOperation = 'source-over';
  }

  private drawCar() {
    const g = this.g;
    const s = this.carLen / CAR_LEN;
    const cx = this.carX();
    const speedK = Math.min(1, this.v / 100);
    // suspension: road buzz at speed, engine shake at idle
    const buzz = this.reduced ? 0 : Math.sin(this.time * 47) * s * (2 + speedK * 3) * (this.v > 0.5 ? 1 : 0.4);
    const x0 = cx - this.carLen / 2;
    const y0 = this.carTop() + buzz * 0.4;
    // shadow
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.ellipse(cx, this.carGround + 2, this.carLen * 0.5, this.carLen * 0.025, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    // pitch around the rear axle (squat under power, dive under braking) + wobble on a flat tyre
    const wob = this.flat ? Math.sin(this.time * 22) * 0.02 : 0;
    g.translate(x0 + WHEEL_REAR.x * s, this.carGround);
    g.rotate(this.pitch + wob);
    g.translate(-(x0 + WHEEL_REAR.x * s), -this.carGround);
    g.translate(x0, y0 + (this.flat ? WHEEL_R * s * 0.12 : 0));
    drawCarBody(g, s, this.livery, this.number, { drs: this.drs });
    // rear rain light (blinks when slow)
    if (this.v < 20 || this.run?.kind === 'none') {
      const on = Math.sin(this.time * 14) > 0;
      if (on) {
        g.globalCompositeOperation = 'lighter';
        const gl = g.createRadialGradient(62 * s, 168 * s, 0, 62 * s, 168 * s, 26 * s);
        gl.addColorStop(0, 'rgba(255,40,40,0.95)');
        gl.addColorStop(1, 'rgba(255,0,0,0)');
        g.fillStyle = gl;
        g.fillRect(36 * s, 142 * s, 52 * s, 52 * s);
        g.globalCompositeOperation = 'source-over';
      }
    }
    // celebration: glove out of the cockpit, waving
    if (this.glove > 0) {
      g.save();
      g.translate(500 * s, 104 * s);
      g.rotate(-0.6 - this.glove * 0.5 + Math.sin(this.time * 10) * 0.25 * this.glove);
      g.fillStyle = this.livery.secondary;
      g.fillRect(-6 * s, -80 * s * this.glove, 14 * s, 80 * s * this.glove);
      g.fillStyle = this.livery.accent;
      g.beginPath();
      g.arc(1 * s, -88 * s * this.glove, 13 * s, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
    // wheels (outside the body transform so they stay round; follow the pitch roughly)
    const blur = Math.min(1, this.v / 35);
    const rx = x0 + WHEEL_REAR.x * s, fx = x0 + WHEEL_FRONT.x * s;
    const wy = this.carGround - WHEEL_R * s;
    const lift = Math.sin(this.pitch) * (WHEEL_FRONT.x - WHEEL_REAR.x) * s;
    drawWheel(g, rx, wy + (this.flat ? WHEEL_R * s * 0.18 : 0), WHEEL_R * s, this.wheelAngle, blur, { flat: this.flat });
    drawWheel(g, fx, wy + lift * 0.15, WHEEL_R * s, this.wheelAngle, blur, { glow: this.run && this.run.t > this.run.dur - 1 && this.v > 25 ? 0.8 : 0 });
  }

  private drawSkyParticles() {
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (p.k !== 'ember' && p.k !== 'rocket') continue;
      const a = 1 - p.life / p.max;
      g.globalAlpha = a;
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
          g.globalAlpha = a * 0.45;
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
