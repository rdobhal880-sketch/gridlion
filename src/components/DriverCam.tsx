'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Emotion } from '@/lib/game/tiers.config';
import type { Livery } from '@/lib/teams';
import type { Era } from '@/lib/scene/looks';
import { SKIN_TONES, type SkinTone } from '@/lib/skin';

export type CamMood = Emotion | 'focused' | 'nervous';

/*
 * PIXEL DRIVER — a 40×44 pixel-art driver, from the chest up, in their own team's race suit and
 * helmet colours, with their national flag and race number on the suit. Faces stay behind the
 * balaclava and visor (no likenesses); the driver acts out every answer with frame animation.
 *
 * The sprite is built in code from parts (torso, helmet for the era, eyes, brows, arms, props),
 * then drawn as merged runs of <rect>s with crisp edges.
 */
const GW = 40;
const GH = 44;
type Grid = (string | null)[][];
type P = [number, number];

function shade(hex: string, amt: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `#${[f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function lum(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

// 3×5 digits for the race number
const DIGITS: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'], '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'], '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'], '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
};

// 6×3 national flags (r red, w white, b blue, y yellow, g green, k black, l light blue, o orange)
const FLAG_COL: Record<string, string> = { r: '#d7262e', w: '#f5f5f5', b: '#1f3f9a', y: '#f2c200', g: '#16904a', k: '#151515', l: '#6db3e8', o: '#f28c28' };
const FLAGS: Record<string, string[]> = {
  'united-kingdom': ['bwrrwb', 'rrrrrr', 'bwrrwb'], netherlands: ['rrrrrr', 'wwwwww', 'bbbbbb'], monaco: ['rrrrrr', 'rrrrrr', 'wwwwww'],
  spain: ['rrrrrr', 'yyyyyy', 'rrrrrr'], mexico: ['ggwwrr', 'ggwwrr', 'ggwwrr'], italy: ['ggwwrr', 'ggwwrr', 'ggwwrr'], france: ['bbwwrr', 'bbwwrr', 'bbwwrr'],
  belgium: ['kkyyrr', 'kkyyrr', 'kkyyrr'], ireland: ['ggwwoo', 'ggwwoo', 'ggwwoo'], germany: ['kkkkkk', 'rrrrrr', 'yyyyyy'], austria: ['rrrrrr', 'wwwwww', 'rrrrrr'],
  australia: ['bwrbbb', 'bbbbwb', 'bbwbbb'], 'new-zealand': ['bwrbbb', 'bbbbrb', 'bbbrbb'], canada: ['rwwwwr', 'rwrrwr', 'rwwwwr'], thailand: ['rrrrrr', 'bbbbbb', 'rrrrrr'],
  japan: ['wwwwww', 'wwrrww', 'wwwwww'], china: ['ryrrrr', 'rrrrrr', 'rrrrrr'], finland: ['wbwwww', 'bbbbbb', 'wbwwww'], sweden: ['bybbbb', 'yyyyyy', 'bybbbb'],
  denmark: ['rwrrrr', 'wwwwww', 'rwrrrr'], switzerland: ['rrwwrr', 'rwwwwr', 'rrwwrr'], brazil: ['ggyygg', 'gybbyg', 'ggyygg'], argentina: ['llllll', 'wwwyww', 'llllll'],
  'united-states-of-america': ['bbrrrr', 'bbwwww', 'rrrrrr'], poland: ['wwwwww', 'rrrrrr', 'rrrrrr'], russia: ['wwwwww', 'bbbbbb', 'rrrrrr'],
  colombia: ['yyyyyy', 'bbbbbb', 'rrrrrr'], venezuela: ['yyyyyy', 'bbbbbb', 'rrrrrr'], portugal: ['ggrrrr', 'gyrrrr', 'ggrrrr'], hungary: ['rrrrrr', 'wwwwww', 'gggggg'],
  india: ['oooooo', 'wwbbww', 'gggggg'], indonesia: ['rrrrrr', 'wwwwww', 'wwwwww'], 'south-africa': ['grrrrr', 'yggggg', 'gbbbbb'],
};

interface Kit { suit: string; suitShade: string; panel: string; accent: string; helmet: string; helmetShade: string; helmetHi: string; glove: string; gloveShade: string }
interface Run { color: string; x: number; y: number; w: number; o?: number }

function build(mood: CamMood, era: Era, f: number, kit: Kit, number: string, nat: string | undefined, glow: string, skin: SkinTone): Run[] {
  const g: Grid = Array.from({ length: GH }, () => Array<string | null>(GW).fill(null));
  const bg: Grid = Array.from({ length: GH }, () => Array<string | null>(GW).fill(null));
  const OUT = '#07061a';
  const set = (x: number, y: number, c: string, layer = g) => { const X = Math.round(x), Y = Math.round(y); if (X >= 0 && X < GW && Y >= 0 && Y < GH) layer[Y][X] = c; };
  const rect = (x0: number, y0: number, w: number, h: number, c: string) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c); };
  const disc = (cx: number, cy: number, r: number, c: string, layer = g) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.3) set(x, y, c, layer); };
  const pattern = (x0: number, y0: number, rows: string[], map: Record<string, string>) => rows.forEach((row, dy) => [...row].forEach((ch, dx) => { if (map[ch]) set(x0 + dx, y0 + dy, map[ch]); }));
  const line = (a: P, b: P, r: number, c: string) => {
    const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2 || 1;
    for (let i = 0; i <= steps; i++) disc(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, r, c);
  };

  disc(20, 27, 19.5, glow, bg);
  const old = era === '50s' || era === '60s';
  const retro = era === '70s' || era === '80s';

  // ---------------------------------------------------------- torso: race suit in the team's colours
  for (let y = 31; y < GH; y++) {
    const hw = Math.min(19, 9 + (y - 31) * 1.6);
    for (let x = Math.ceil(20 - hw); x < 20 + hw; x++) {
      const edge = x < 20 - hw + 1 || x >= 20 + hw - 1;
      const panel = x < 20 - hw + 4 || x >= 20 + hw - 4;
      set(x, y, edge ? OUT : panel ? kit.panel : y >= 41 ? kit.suitShade : kit.suit);
    }
  }
  if (retro) { rect(6, 34, 28, 1, kit.panel); rect(5, 35, 30, 1, kit.accent); }
  else if (!old) rect(8, 34, 24, 1, kit.accent);
  if (era === 'modern' || era === '90s') { rect(14, 30, 12, 2, '#1c1b24'); rect(15, 32, 10, 1, '#1c1b24'); }
  else { rect(16, 31, 3, 2, '#f3efe4'); rect(21, 31, 3, 2, '#f3efe4'); }
  // national flag + race number on the chest
  const flag = (nat && FLAGS[nat]) || null;
  rect(10, 36, 8, 5, OUT);
  if (flag) pattern(11, 37, flag, FLAG_COL); else rect(11, 37, 6, 3, '#9aa0a8');
  rect(22, 36, 9, 7, OUT);
  rect(23, 37, 7, 5, '#100e2a');
  const digits = number.replace(/\D/g, '').slice(0, 2);
  const ink = { '#': lum(kit.accent) > 0.4 ? kit.accent : '#ffffff' };
  if (digits.length === 1) pattern(25, 37, DIGITS[digits], ink);
  else if (digits.length === 2) { pattern(23, 37, DIGITS[digits[0]], ink); pattern(27, 37, DIGITS[digits[1]], ink); }

  // ---------------------------------------------------------- head: helmet of the era
  const bob = mood === 'pleased' ? f % 2 : mood === 'gutted' ? 2 : mood === 'dazed' ? f % 2 : mood === 'ecstatic' || mood === 'legendary' ? -(f % 2) : 0;
  const sway = mood === 'frustrated' ? (f % 2 ? 1 : -1) : mood === 'dazed' ? (f % 4 < 2 ? -1 : 1) : 0;
  const hx = (x: number) => x + sway;
  const hy = (y: number) => y + bob;
  const inHelmet = (x: number, y: number) => {
    const cy = 20.5, r = 11.2;
    let hw: number;
    if (y < 21) { const d = y + 0.5 - cy; hw = r * r - d * d > 0 ? Math.sqrt(r * r - d * d) : -1; }
    else hw = y <= 26 ? r : r - (y - 26) * 1.15;
    return y >= 9 && y <= 31 && hw > 0 && Math.abs(x + 0.5 - 20) <= hw;
  };
  const shell = (x: number, y: number) => (old ? inHelmet(x, y) && y <= 15 : inHelmet(x, y));
  for (let y = 8; y <= 32; y++) for (let x = 6; x < 34; x++) {
    if (!shell(x, y)) continue;
    const edge = !shell(x - 1, y) || !shell(x + 1, y) || !shell(x, y - 1) || !shell(x, y + 1);
    const base = era === '50s' ? '#6b4a2e' : old ? kit.accent : kit.helmet;
    const dark = era === '50s' ? '#4a3220' : old ? shade(kit.accent, -0.3) : kit.helmetShade;
    const hi = era === '50s' ? '#8a6444' : old ? shade(kit.accent, 0.35) : kit.helmetHi;
    let c = base;
    if (x >= 25) c = dark;
    if (x <= 13 && y >= 12 && y <= 17) c = hi;
    set(hx(x), hy(y), edge ? OUT : c);
  }
  if (old) {
    // cloth hood, goggles and scarf (open-face era)
    for (let y = 15; y <= 31; y++) for (let x = 11; x <= 28; x++) {
      const corner = (y >= 29 && (x <= 12 || x >= 27)) || (y === 31 && (x <= 13 || x >= 26));
      if (corner) continue;
      const edge = x === 11 || x === 28 || y === 31 || (y >= 29 && (x === 13 || x === 26));
      set(hx(x), hy(y), edge ? OUT : '#efe6d2');
    }
    if (era === '60s') rect(hx(19), hy(9), 2, 6, kit.helmet);
    rect(hx(10), hy(18), 20, 2, '#2b2b2b');
    for (const lx of [13, 22]) { rect(hx(lx), hy(17), 6, 5, OUT); rect(hx(lx + 1), hy(18), 4, 3, '#cfe9f5'); }
    // face between the goggles and the scarf
    for (let x = 12; x <= 27; x++) for (const y of [22, 23]) set(hx(x), hy(y), x >= 25 ? skin.shade : skin.base);
    rect(hx(12), hy(24), 16, 6, '#f7f3e8');
    rect(hx(12), hy(24), 16, 1, OUT);
    rect(hx(14), hy(26), 12, 1, '#d9d1bf');
  } else {
    for (let x = 6; x < 34; x++) for (const y of [11, 12]) if (inHelmet(x, y) && inHelmet(x - 1, y) && inHelmet(x + 1, y)) set(hx(x), hy(y), kit.accent);
    if (retro) for (let x = 6; x < 34; x++) if (inHelmet(x, 14) && inHelmet(x - 1, 14) && inHelmet(x + 1, 14)) set(hx(x), hy(14), kit.panel);
    const ox0 = retro ? 13 : 12, ox1 = retro ? 26 : 27, oy0 = retro ? 18 : 17, oy1 = retro ? 23 : 24;
    rect(hx(ox0 - 1), hy(oy0 - 2), ox1 - ox0 + 3, 2, '#15122c');
    rect(hx(ox0 + 1), hy(oy0 - 2), 4, 1, '#5a5480');
    for (let y = oy0 - 1; y <= oy1 + 1; y++) for (let x = ox0 - 1; x <= ox1 + 1; x++) {
      if ((y === oy0 - 1 || y === oy1 + 1) && (x === ox0 - 1 || x === ox1 + 1)) continue;
      const rim = y === oy0 - 1 || y === oy1 + 1 || x === ox0 - 1 || x === ox1 + 1;
      // visor up: the driver's face, with the fireproof balaclava over the nose and mouth
      const fill = y >= oy1 - 1 ? (y === oy1 - 1 ? '#3a3748' : '#2b2838') : x >= ox1 - 1 ? skin.shade : x === ox0 && y === oy0 ? skin.light : skin.base;
      set(hx(x), hy(y), rim ? OUT : fill);
    }
    for (let x = 6; x < 34; x++) for (const y of [27, 28]) if (inHelmet(x, y) && inHelmet(x - 1, y) && inHelmet(x + 1, y)) set(hx(x), hy(y), kit.panel);
  }

  // ---------------------------------------------------------- face (eyes + brows on the balaclava)
  const INK = '#17152e';
  const eyeY = 19;
  const L = 14, R = 23;
  // On darker skin, open eyes get whites at the sides so they still read.
  const dark = lum(skin.base) < 0.5;
  const eye = (x0: number, rows: string[], open = false) => {
    if (open && dark && !old) rows.forEach((row, dy) => { if (/[ew]/.test(row)) { set(hx(x0 - 1), hy(eyeY + dy), '#efe6dc'); set(hx(x0 + row.length), hy(eyeY + dy), '#efe6dc'); } });
    pattern(hx(x0), hy(eyeY), rows, { e: INK, w: '#ffffff', Y: '#ffd60a' });
  };
  const brow = (pts: P[]) => pts.forEach(([x, y]) => set(hx(x), hy(y - (old ? 2 : 0)), old ? '#3a2a1a' : INK));
  const OPEN = f % 12 === 11 ? ['..', '..', 'ee'] : ['we', 'ee', 'ee'];
  switch (mood) {
    case 'gutted':
      brow([[14, 18], [15, 18], [16, 17], [25, 18], [24, 18], [23, 17]]);
      eye(L, ['...', 'eee', 'e.e'], true); eye(R, ['...', 'eee', 'e.e'], true);
      set(26, 23 + bob + (f % 3) * 2, '#7dd3fc'); set(26, 24 + bob + (f % 3) * 2, '#7dd3fc');
      break;
    case 'meh':
      brow([[14, 18], [15, 18], [16, 18], [23, 18], [24, 17], [25, 17]]);
      eye(L, ['...', 'eee', '...']); eye(R, ['...', 'eee', '...']);
      break;
    case 'pleased':
      brow([[14, 17], [15, 17], [16, 17], [23, 17], [24, 17], [25, 17]]);
      eye(L, ['...', '.e.', 'e.e']); eye(R, ['...', '.e.', 'e.e']);
      break;
    case 'ecstatic':
      brow([[14, 17], [15, 17], [16, 17], [23, 17], [24, 17], [25, 17]]);
      eye(L, ['wee', 'eee', 'eee'], true); eye(R, ['wee', 'eee', 'eee'], true);
      break;
    case 'legendary':
      brow([[14, 17], [15, 17], [16, 17], [23, 17], [24, 17], [25, 17]]);
      eye(L, ['.Y.', 'YYY', '.Y.']); eye(R, ['.Y.', 'YYY', '.Y.']);
      break;
    case 'frustrated':
      brow([[14, 17], [15, 17], [15, 18], [16, 18], [25, 17], [24, 17], [24, 18], [23, 18]]);
      eye(L, ['...', 'eee', '.e.']); eye(R, ['...', 'eee', '.e.']);
      break;
    case 'dazed':
      brow([[14, 17], [15, 17], [16, 18], [23, 18], [24, 18], [25, 17]]);
      eye(L, f % 2 ? ['e.e', '.e.', 'e.e'] : ['eee', 'e.e', 'eee'], true); eye(R, f % 2 ? ['eee', 'e.e', 'eee'] : ['e.e', '.e.', 'e.e'], true);
      break;
    case 'nervous': {
      brow([[14, 18], [15, 18], [16, 17], [25, 18], [24, 18], [23, 17]]);
      const dx = f % 2;
      eye(L + dx, OPEN, true); eye(R + dx, OPEN, true);
      set(31, 13 + (f % 3), '#7dd3fc'); set(31, 14 + (f % 3), '#7dd3fc');
      break;
    }
    default:
      brow([[14, 17], [15, 17], [16, 18], [25, 17], [24, 17], [23, 18]]);
      eye(L + 1, OPEN, true); eye(R, OPEN, true);
  }

  // ---------------------------------------------------------- arms and gloves
  const SL: P = [8, 35], SR: P = [31, 35];
  type Pose = { l: [P, P]; r: [P, P] };
  const poses: Record<CamMood, Pose> = {
    focused: { l: [[5, 41], [9, 38]], r: [[34, 41], [30, 38]] },
    nervous: { l: [[5, 41], [9, 38]], r: [[34, 41], [30, 38]] },
    gutted: { l: [[3, 30], [9, 23 + bob]], r: [[36, 30], [30, 23 + bob]] },
    meh: { l: [[4, 38], [2, 30]], r: [[35, 38], [37, 30]] },
    pleased: { l: [[6, 41], [10, 43]], r: [[37, 32], [34, 25 - (f % 2)]] },
    ecstatic: f % 2 ? { l: [[2, 20], [6, 5]], r: [[37, 20], [33, 5]] } : { l: [[2, 22], [5, 8]], r: [[37, 22], [34, 8]] },
    legendary: { l: [[3, 18], [14, 6 + bob]], r: [[36, 18], [25, 6 + bob]] },
    frustrated: { l: [[5, 41], [10, 42]], r: [[36, 22], [27 + (f % 2), 9]] },
    dazed: { l: [[6, 40], [11, 43]], r: [[33, 40], [28, 43]] },
  };
  const pose = poses[mood];
  if (mood === 'focused' || mood === 'nervous') {
    for (let y = 37; y < GH; y++) for (let x = 7; x <= 32; x++) {
      if (y === 37 && (x <= 8 || x >= 31)) continue;
      const edge = y === 37 || x === 7 || x === 32 || (y === 38 && (x === 8 || x === 31));
      set(x, y, edge ? OUT : '#1b1a24');
    }
    rect(16, 38, 8, 3, OUT); rect(17, 39, 6, 1, '#2dd4bf');
    set(11, 40, '#ff2d3d'); set(13, 41, '#facc15'); set(26, 41, '#22c55e'); set(28, 40, '#3b82f6');
  }
  const arms = [[SL, pose.l], [SR, pose.r]] as [P, [P, P]][];
  for (const [sh, [el, hand]] of arms) { line(sh, el, 2, OUT); line(el, hand, 2, OUT); }
  for (const [sh, [el, hand]] of arms) { line(sh, el, 1, kit.suit); line(el, hand, 1, kit.suit); }
  for (const [, [, hand]] of arms) {
    rect(hand[0] - 2, hand[1] - 2, 5, 5, OUT);
    rect(hand[0] - 1, hand[1] - 1, 3, 3, kit.glove);
    set(hand[0] + 1, hand[1] + 1, kit.gloveShade);
  }
  if (mood === 'pleased') { const [tx, ty] = pose.r[1]; rect(tx - 1, ty - 6, 3, 5, OUT); rect(tx, ty - 5, 1, 4, kit.glove); }

  // ---------------------------------------------------------- props
  const star = (x: number, y: number, c = '#ffd60a') => { set(x, y, c); set(x - 1, y, c); set(x + 1, y, c); set(x, y - 1, c); set(x, y + 1, c); };
  if (mood === 'legendary') {
    const cup = ['.oooooooo.', 'oYYYYYYYYo', 'oYwYYYYYYo', 'ooYYYYYYoo', '.oYYYYYYo.', '..ooYYoo..', '...oYYo...', '..oYYYYo..', '..oooooo..'];
    pattern(15, -2 + bob, cup, { o: OUT, Y: '#ffd60a', w: '#fff7c2' });
    if (f % 2) { star(5, 3); star(35, 12); } else { star(34, 3); star(4, 13); }
  }
  if (mood === 'ecstatic') { if (f % 2) { star(14, 3); star(27, 6); } else { star(13, 7); star(26, 2); } }
  if (mood === 'dazed') {
    const orbit: P[] = [[8, 7], [20, 4], [32, 7], [20, 9]];
    for (let k = 0; k < 3; k++) { const [sx, sy] = orbit[(f + k) % 4]; star(sx + sway, sy + bob); }
  }
  if (mood === 'frustrated') {
    const puff = (x: number, y: number, r: number) => disc(x, y, r, '#d7d7e4');
    if (f % 2) { puff(10, 5, 2); puff(30, 3, 1.2); } else { puff(9, 2, 1.2); puff(30, 6, 2); }
  }

  // ---------------------------------------------------------- merge into horizontal runs
  const runs: Run[] = [];
  const push = (layer: Grid, o?: number) => {
    for (let y = 0; y < GH; y++) {
      let x = 0;
      while (x < GW) {
        const c = layer[y][x];
        if (!c) { x++; continue; }
        let w = 1;
        while (x + w < GW && layer[y][x + w] === c) w++;
        runs.push({ color: c, x, y, w, o });
        x += w;
      }
    }
  };
  push(bg, 0.22);
  push(g);
  return runs;
}

/**
 * The player's favourite driver as pixel art: their team's kit, their race number and national
 * flag, the helmet of the track's era, and a reaction to every answer.
 * `livery` is the DRIVER'S team colours (not necessarily the car's).
 */
export default function DriverCam({ mood, livery, number, name, reduced, size, era = 'modern', nat, skin = 0 }: {
  mood: CamMood; livery: Livery; number: string; name: string; reduced: boolean; size?: number; era?: Era; nat?: string;
  /** Index into SKIN_TONES. */
  skin?: number;
}) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (reduced) { setF(0); return; }
    const id = setInterval(() => setF((x) => (x + 1) % 120), mood === 'nervous' || mood === 'ecstatic' ? 220 : 320);
    return () => clearInterval(id);
  }, [mood, reduced]);
  const glow = mood === 'legendary' ? '#a855f7' : mood === 'ecstatic' ? '#22c55e' : mood === 'pleased' ? '#facc15' : mood === 'gutted' || mood === 'frustrated' || mood === 'dazed' ? '#ff2d3d' : livery.primary;
  const kit: Kit = useMemo(() => ({
    suit: livery.primary, suitShade: shade(livery.primary, -0.22), panel: livery.secondary, accent: livery.accent,
    helmet: livery.primary, helmetShade: shade(livery.primary, -0.3), helmetHi: shade(livery.primary, 0.35), glove: livery.accent, gloveShade: shade(livery.accent, -0.35),
  }), [livery]);
  const frame = reduced ? 0 : f;
  const tone = SKIN_TONES[skin] ?? SKIN_TONES[0];
  const runs = useMemo(() => build(mood, era, frame, kit, number, nat, glow, tone), [mood, era, frame, kit, number, nat, glow, tone]);
  return (
    <figure className="m-0 flex flex-col items-center" aria-label={`${name}, ${mood}`}>
      <div className={size ? 'relative' : 'relative w-full'} style={size ? { width: size } : undefined}>
        <svg viewBox={`0 0 ${GW} ${GH}`} width={size ?? '100%'} aria-hidden="true" shapeRendering="crispEdges" className="block overflow-visible" style={{ imageRendering: 'pixelated' }}>
          {runs.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.color} fillOpacity={r.o} />)}
        </svg>
      </div>
      <figcaption className="cond -mt-1 flex items-center gap-1.5 rounded-md bg-[#0d0b26]/85 px-2 py-0.5 text-sm font-bold uppercase tracking-wide text-white">
        <span className="h-3 w-1 rounded-sm" style={{ background: livery.primary }} />{name}
      </figcaption>
    </figure>
  );
}
