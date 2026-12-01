/**
 * Cars and drivers for each era, drawn from simple shapes in the player's team colours (no real
 * liveries, logos or sponsors). All cars share one coordinate system: 1000 units long, ground at
 * y = 260, nose to the right. Wheels are drawn by the engine (they spin), at `rear` / `front`.
 *
 *   modern  today's car (halo, shark fin, DRS)
 *   50s     front-engined roadster: long bonnet, grille, wire wheels, driver sitting up high
 *   60s     rear-engined "cigar": slim tube body, open-face helmet, exhaust trumpets
 *   70s     wedge nose, tall airbox, huge rear slicks, wing on a pillar
 *   80s     flat, low turbo car with a big two-element rear wing
 *   90s     raised nose, airbox, tall rear wing, no halo
 */
import type { Livery } from '../teams';
import type { Era } from './looks';
import { drawCarBody, shade, WHEEL_FRONT, WHEEL_R, WHEEL_REAR } from './car';

export interface CarDesign {
  era: Era;
  rear: { x: number; y: number; r: number };
  front: { x: number; y: number; r: number };
  /** Helmet centre, where the driver sits (the red-flag ejection starts here). */
  head: { x: number; y: number };
  wheel: 'modern' | 'cast' | 'wire';
  draw(g: CanvasRenderingContext2D, u: number, livery: Livery, number: string, opts: { drs?: boolean; noDriver?: boolean; helmet?: Livery; skin?: string }): void;
}

type Pt = [number, number];
const poly = (g: CanvasRenderingContext2D, u: number, pts: Pt[], fill: string | CanvasGradient) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * u, y * u) : g.moveTo(x * u, y * u)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};
/** Smooth closed shape through points (Catmull-Rom → Bézier). */
const blob = (g: CanvasRenderingContext2D, u: number, pts: Pt[], fill: string | CanvasGradient) => {
  const n = pts.length;
  g.beginPath();
  g.moveTo(pts[0][0] * u, pts[0][1] * u);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    g.bezierCurveTo((p1[0] + (p2[0] - p0[0]) / 6) * u, (p1[1] + (p2[1] - p0[1]) / 6) * u, (p2[0] - (p3[0] - p1[0]) / 6) * u, (p2[1] - (p3[1] - p1[1]) / 6) * u, p2[0] * u, p2[1] * u);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};
const bodyGrad = (g: CanvasRenderingContext2D, u: number, color: string, top: number, bottom: number) => {
  const gr = g.createLinearGradient(0, top * u, 0, bottom * u);
  gr.addColorStop(0, shade(color, 0.22));
  gr.addColorStop(0.5, color);
  gr.addColorStop(1, shade(color, -0.4));
  return gr;
};
const roundel = (g: CanvasRenderingContext2D, u: number, x: number, y: number, r: number, number: string) => {
  g.fillStyle = '#f7f3e8';
  g.beginPath();
  g.arc(x * u, y * u, r * u, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#141414';
  g.font = `900 ${r * 1.15 * u}px "Barlow Condensed", "Titillium Web", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(number, x * u, (y + 1) * u);
  g.textBaseline = 'alphabetic';
};

/** A helmet as seen from the side, in the style of its era. */
export function drawHelmet(g: CanvasRenderingContext2D, u: number, x: number, y: number, r: number, era: Era, livery: Livery, skin?: string) {
  const X = x * u, Y = y * u, R = r * u;
  if (era === '50s' || era === '60s') {
    // open-face: dome + goggles + scarf over the mouth
    g.fillStyle = '#efe6d2';
    g.beginPath();
    g.ellipse(X + R * 0.25, Y + R * 0.35, R * 0.72, R * 0.62, 0, 0, Math.PI * 2);
    g.fill(); // balaclava/face cloth area
    g.fillStyle = era === '50s' ? '#7a5a3a' : livery.accent;
    g.beginPath();
    g.arc(X, Y, R, Math.PI * 1.02, Math.PI * 1.98);
    g.lineTo(X + R, Y + R * 0.12);
    g.lineTo(X - R, Y + R * 0.12);
    g.fill();
    if (era === '50s') { g.fillStyle = '#5c4129'; g.fillRect(X - R * 0.2, Y - R * 0.05, R * 1.35, R * 0.16); }
    g.fillStyle = '#1b1b1f';
    g.fillRect(X - R * 0.95, Y + R * 0.12, R * 1.9, R * 0.16);
    g.fillStyle = '#9fd3e8';
    g.beginPath();
    g.arc(X + R * 0.62, Y + R * 0.22, R * 0.26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#2a2a2a';
    g.lineWidth = R * 0.08;
    g.stroke();
    if (skin) {
      // the driver's face shows between the goggles and the scarf
      g.fillStyle = skin;
      g.beginPath();
      g.ellipse(X + R * 0.5, Y + R * 0.46, R * 0.42, R * 0.2, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f7f3e8';
    g.beginPath();
    g.ellipse(X + R * 0.45, Y + R * 0.72, R * 0.55, R * 0.25, 0.1, 0, Math.PI * 2);
    g.fill();
    return;
  }
  const helm = g.createRadialGradient(X - R * 0.3, Y - R * 0.4, R * 0.1, X, Y, R * 1.1);
  helm.addColorStop(0, shade(livery.accent, 0.4));
  helm.addColorStop(1, shade(livery.accent, -0.25));
  g.fillStyle = helm;
  g.beginPath();
  g.arc(X, Y, R, 0, Math.PI * 2);
  g.fill();
  // retro stripe round the helmet for the 70s/80s
  if (era === '70s' || era === '80s') { g.fillStyle = livery.primary; g.fillRect(X - R, Y - R * 0.2, R * 2, R * 0.22); }
  g.fillStyle = '#0b0d10';
  const slot = era === '70s' ? 0.36 : 0.48;
  g.beginPath();
  g.roundRect(X + R * 0.05, Y - R * 0.25, R * 0.92, R * slot, R * 0.12);
  g.fill();
}

// ------------------------------------------------------------------ modern
const MODERN: CarDesign = {
  era: 'modern', rear: { ...WHEEL_REAR, r: WHEEL_R }, front: { ...WHEEL_FRONT, r: WHEEL_R }, head: { x: 522, y: 102 }, wheel: 'modern',
  draw: (g, u, livery, number, opts) => drawCarBody(g, u, livery, number, opts),
};

// ------------------------------------------------------------------ 1950s
const FIFTIES: CarDesign = {
  era: '50s', rear: { x: 250, y: 184, r: 76 }, front: { x: 815, y: 184, r: 76 }, head: { x: 452, y: 84 }, wheel: 'wire',
  draw(g, u, lv, number, opts) {
    // chassis rails / exhaust behind the body
    g.strokeStyle = '#b9b9b9';
    g.lineWidth = 9 * u;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(700 * u, 206 * u); g.quadraticCurveTo(480 * u, 222 * u, 300 * u, 216 * u); g.stroke();
    blob(g, u, [[30, 176], [120, 140], [300, 120], [420, 120], [520, 112], [700, 110], [880, 118], [960, 140], [988, 172], [970, 198], [900, 210], [500, 212], [140, 210], [50, 200]], bodyGrad(g, u, lv.primary, 110, 212));
    // nose band and grille
    poly(g, u, [[905, 124], [935, 132], [950, 206], [920, 210]], lv.secondary);
    g.fillStyle = '#121212';
    g.beginPath(); g.ellipse(980 * u, 170 * u, 12 * u, 26 * u, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#8a8a8a'; g.lineWidth = 2 * u;
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(972 * u, (170 + k * 9) * u); g.lineTo(988 * u, (170 + k * 9) * u); g.stroke(); }
    // bonnet louvres
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3 * u;
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo((640 + k * 28) * u, 130 * u); g.lineTo((652 + k * 28) * u, 160 * u); g.stroke(); }
    // cockpit, windscreen, driver
    g.fillStyle = '#0d0d0d';
    g.beginPath(); g.ellipse(455 * u, 118 * u, 62 * u, 10 * u, 0, 0, Math.PI * 2); g.fill();
    if (!opts.noDriver) {
      poly(g, u, [[420, 118], [430, 96], [478, 94], [492, 118]], lv.primary === '#f4f4f6' ? '#cfcfcf' : shade(lv.primary, -0.2));
      drawHelmet(g, u, 452, 84, 22, '50s', opts.helmet ?? lv, opts.skin);
    }
    g.fillStyle = 'rgba(200,230,240,0.55)';
    poly(g, u, [[505, 116], [512, 92], [526, 92], [522, 116]], 'rgba(200,230,240,0.55)');
    roundel(g, u, 640, 170, 28, number);
    // gloss
    blob(g, u, [[150, 136], [420, 118], [700, 114], [900, 124], [700, 124], [400, 128]], 'rgba(255,255,255,0.28)');
  },
};

// ------------------------------------------------------------------ 1960s
const SIXTIES: CarDesign = {
  era: '60s', rear: { x: 215, y: 194, r: 66 }, front: { x: 805, y: 194, r: 66 }, head: { x: 486, y: 118 }, wheel: 'cast',
  draw(g, u, lv, number, opts) {
    // exhaust trumpets over the engine
    g.strokeStyle = '#c9c9c9'; g.lineWidth = 7 * u; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo((330 - k * 8) * u, (172 + k * 4) * u); g.quadraticCurveTo(220 * u, (150 + k * 6) * u, (110 - k * 6) * u, (138 + k * 8) * u); g.stroke(); }
    blob(g, u, [[30, 196], [80, 172], [200, 160], [400, 150], [600, 150], [800, 160], [930, 176], [985, 194], [960, 208], [700, 212], [300, 212], [70, 208]], bodyGrad(g, u, lv.primary, 148, 212));
    // centre stripe
    g.strokeStyle = lv.accent; g.lineWidth = 6 * u;
    g.beginPath(); g.moveTo(120 * u, 166 * u); g.bezierCurveTo(400 * u, 150 * u, 700 * u, 152 * u, 960 * u, 182 * u); g.stroke();
    // roll hoop, cockpit, screen, driver
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 5 * u;
    g.beginPath(); g.moveTo(440 * u, 150 * u); g.lineTo(445 * u, 108 * u); g.lineTo(460 * u, 108 * u); g.stroke();
    g.fillStyle = '#0d0d0d';
    g.beginPath(); g.ellipse(500 * u, 150 * u, 60 * u, 8 * u, 0, 0, Math.PI * 2); g.fill();
    if (!opts.noDriver) {
      poly(g, u, [[455, 150], [462, 130], [520, 128], [532, 150]], shade(lv.primary, -0.25));
      drawHelmet(g, u, 486, 116, 22, '60s', opts.helmet ?? lv, opts.skin);
    }
    poly(g, u, [[540, 150], [548, 120], [566, 122], [566, 150]], 'rgba(200,230,240,0.5)');
    roundel(g, u, 660, 182, 22, number);
    blob(g, u, [[160, 166], [420, 154], [700, 156], [900, 172], [700, 164], [420, 160]], 'rgba(255,255,255,0.3)');
  },
};

// ------------------------------------------------------------------ 1970s
const SEVENTIES: CarDesign = {
  era: '70s', rear: { x: 225, y: 180, r: 80 }, front: { x: 820, y: 204, r: 56 }, head: { x: 545, y: 112 }, wheel: 'cast',
  draw(g, u, lv, number, opts) {
    // gearbox + engine block
    poly(g, u, [[110, 168], [270, 160], [270, 212], [120, 210]], '#1d1d22');
    g.strokeStyle = '#a3a3a3'; g.lineWidth = 6 * u;
    g.beginPath(); g.moveTo(250 * u, 196 * u); g.lineTo(90 * u, 186 * u); g.stroke();
    // rear wing on a central pillar
    poly(g, u, [[100, 168], [118, 168], [126, 92], [108, 92]], '#1d1d22');
    poly(g, u, [[8, 66], [180, 58], [180, 84], [10, 94]], lv.secondary);
    poly(g, u, [[8, 52], [30, 52], [30, 108], [8, 108]], lv.primary);
    // body: sidepod + monocoque + wedge nose
    poly(g, u, [[260, 214], [280, 168], [420, 150], [620, 150], [700, 168], [990, 204], [992, 214]], bodyGrad(g, u, lv.primary, 148, 214));
    poly(g, u, [[300, 214], [310, 182], [600, 178], [640, 214]], shade(lv.primary, -0.18));
    // front wing
    poly(g, u, [[870, 214], [1000, 210], [1000, 224], [870, 226]], lv.secondary);
    poly(g, u, [[972, 196], [998, 194], [1000, 230], [974, 230]], '#1b1b1f');
    // tall airbox behind the driver
    poly(g, u, [[400, 150], [418, 56], [492, 52], [512, 104], [520, 150]], bodyGrad(g, u, lv.secondary, 52, 150));
    g.fillStyle = '#0b0b0d';
    g.beginPath(); g.ellipse(486 * u, 66 * u, 10 * u, 12 * u, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = lv.accent;
    g.font = `italic 900 ${40 * u}px "Barlow Condensed", sans-serif`;
    g.textAlign = 'center';
    g.fillText(number, 458 * u, 124 * u);
    // pinstripe
    g.strokeStyle = lv.accent; g.lineWidth = 4 * u;
    g.beginPath(); g.moveTo(290 * u, 176 * u); g.lineTo(980 * u, 206 * u); g.stroke();
    // cockpit + driver + screen
    g.fillStyle = '#0b0b0d';
    poly(g, u, [[520, 150], [640, 150], [632, 158], [524, 158]], '#0b0b0d');
    if (!opts.noDriver) drawHelmet(g, u, 548, 120, 24, '70s', opts.helmet ?? lv);
    poly(g, u, [[640, 150], [652, 124], [668, 126], [668, 152]], 'rgba(200,230,240,0.5)');
  },
};

// ------------------------------------------------------------------ 1980s
const EIGHTIES: CarDesign = {
  era: '80s', rear: { x: 220, y: 186, r: 74 }, front: { x: 805, y: 200, r: 60 }, head: { x: 520, y: 124 }, wheel: 'cast',
  draw(g, u, lv, number, opts) {
    // gearbox + diffuser that the rear wing is bolted to
    poly(g, u, [[52, 214], [60, 182], [170, 172], [180, 214]], '#1d1d22');
    // big two-element rear wing over the back of the car, endplate down to the diffuser
    poly(g, u, [[54, 50], [86, 50], [100, 208], [62, 208]], lv.primary);
    poly(g, u, [[60, 60], [214, 52], [214, 82], [62, 92]], lv.secondary);
    poly(g, u, [[66, 100], [206, 94], [206, 106], [68, 112]], lv.secondary);
    // low engine cover + long flat sidepods + flat nose
    poly(g, u, [[120, 200], [140, 176], [300, 168], [440, 150], [600, 148], [640, 164], [990, 202], [992, 214], [140, 214]], bodyGrad(g, u, lv.primary, 146, 214));
    poly(g, u, [[260, 214], [270, 178], [700, 176], [760, 214]], shade(lv.primary, -0.15));
    g.strokeStyle = lv.secondary; g.lineWidth = 10 * u;
    g.beginPath(); g.moveTo(280 * u, 190 * u); g.lineTo(980 * u, 208 * u); g.stroke();
    g.strokeStyle = lv.accent; g.lineWidth = 3 * u;
    g.beginPath(); g.moveTo(280 * u, 182 * u); g.lineTo(980 * u, 201 * u); g.stroke();
    poly(g, u, [[860, 214], [1000, 210], [1000, 222], [860, 224]], lv.secondary);
    poly(g, u, [[976, 196], [998, 194], [1000, 228], [978, 228]], '#1b1b1f');
    // turbo intake and number
    g.fillStyle = '#0b0b0d';
    g.beginPath(); g.ellipse(330 * u, 172 * u, 22 * u, 8 * u, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = lv.accent;
    g.font = `italic 900 ${36 * u}px "Barlow Condensed", sans-serif`;
    g.textAlign = 'center';
    g.fillText(number, 390 * u, 182 * u);
    poly(g, u, [[460, 150], [600, 150], [594, 158], [462, 158]], '#0b0b0d');
    if (!opts.noDriver) drawHelmet(g, u, 520, 126, 24, '80s', opts.helmet ?? lv);
    poly(g, u, [[600, 150], [612, 128], [628, 130], [628, 152]], 'rgba(200,230,240,0.5)');
  },
};

// ------------------------------------------------------------------ 1990s
const NINETIES: CarDesign = {
  era: '90s', rear: { ...WHEEL_REAR, r: WHEEL_R }, front: { ...WHEEL_FRONT, r: WHEEL_R }, head: { x: 522, y: 108 }, wheel: 'modern',
  draw(g, u, lv, number, opts) {
    // gearbox + diffuser under the wing
    poly(g, u, [[48, 214], [58, 184], [160, 176], [172, 214]], '#1b1b1f');
    // tall rear wing over the back of the car, endplate down to the diffuser
    poly(g, u, [[44, 26], [74, 26], [92, 208], [56, 208]], lv.primary);
    poly(g, u, [[50, 36], [200, 30], [200, 54], [52, 58]], lv.secondary);
    poly(g, u, [[52, 70], [192, 66], [192, 80], [54, 84]], lv.secondary);
    // engine cover + tub + sidepods
    poly(g, u, [[110, 204], [120, 182], [240, 168], [400, 140], [470, 128], [600, 138], [650, 168], [650, 208], [130, 210]], bodyGrad(g, u, lv.primary, 126, 210));
    poly(g, u, [[300, 208], [310, 168], [600, 160], [640, 208]], shade(lv.primary, -0.15));
    g.fillStyle = '#08090a';
    g.beginPath(); g.ellipse(580 * u, 172 * u, 9 * u, 18 * u, 0, 0, Math.PI * 2); g.fill();
    // airbox
    poly(g, u, [[400, 140], [428, 74], [482, 72], [500, 132]], bodyGrad(g, u, lv.secondary, 72, 140));
    g.fillStyle = '#0b0b0d';
    g.beginPath(); g.ellipse(470 * u, 84 * u, 9 * u, 10 * u, 0, 0, Math.PI * 2); g.fill();
    // raised nose with the front wing hanging below
    poly(g, u, [[600, 140], [780, 150], [955, 172], [972, 184], [956, 190], [780, 178], [620, 176]], bodyGrad(g, u, lv.primary, 140, 190));
    g.fillStyle = '#1b1b1f';
    g.fillRect(880 * u, 182 * u, 8 * u, 32 * u);
    poly(g, u, [[850, 214], [1000, 211], [1000, 224], [850, 226]], lv.secondary);
    poly(g, u, [[976, 196], [998, 194], [1000, 230], [978, 230]], '#1b1b1f');
    g.strokeStyle = lv.accent; g.lineWidth = 4 * u;
    g.beginPath(); g.moveTo(240 * u, 176 * u); g.bezierCurveTo(500 * u, 150 * u, 760 * u, 156 * u, 950 * u, 178 * u); g.stroke();
    g.fillStyle = lv.accent;
    g.font = `italic 900 ${32 * u}px "Barlow Condensed", sans-serif`;
    g.textAlign = 'center';
    g.fillText(number, 676 * u, 168 * u);
    poly(g, u, [[480, 130], [610, 138], [604, 146], [482, 140]], '#0b0b0d');
    if (!opts.noDriver) drawHelmet(g, u, 522, 112, 24, '90s', opts.helmet ?? lv);
  },
};

export const DESIGNS: Record<Era, CarDesign> = { modern: MODERN, '50s': FIFTIES, '60s': SIXTIES, '70s': SEVENTIES, '80s': EIGHTIES, '90s': NINETIES };

/**
 * The driver on their own (thrown out of the car at a red flag): side view, centred on the hips.
 * `pose` tumble = flailing in the air; sit = sitting on the track, dazed.
 */
export function drawDriverFigure(g: CanvasRenderingContext2D, x: number, y: number, u: number, rot: number, livery: Livery, era: Era, pose: 'tumble' | 'sit', t: number, skin?: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const S = (v: number) => v * u;
  const limb = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, w: number, c: string) => {
    g.strokeStyle = c; g.lineWidth = S(w); g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(S(x1), S(y1)); g.lineTo(S(x2), S(y2)); g.lineTo(S(x3), S(y3)); g.stroke();
  };
  const suit = era === '50s' ? '#e9dfc8' : livery.primary;
  const flail = Math.sin(t * 18);
  if (pose === 'tumble') {
    limb(0, 0, 30, 30 + flail * 10, 60, 40, 20, suit); // leg
    limb(0, 0, -20, 34, 10 + flail * 14, 60, 20, shade(suit, -0.15));
    limb(-4, -60, 30 + flail * 12, -90, 56, -70 - flail * 20, 15, suit); // arm
    limb(-4, -60, -40, -80 - flail * 10, -60, -50 + flail * 16, 15, shade(suit, -0.15));
    g.fillStyle = livery.accent;
    g.beginPath(); g.arc(S(56), S(-70 - flail * 20), S(9), 0, Math.PI * 2); g.fill();
  } else {
    limb(0, 0, 50, -2, 92, 2, 22, suit); // legs forward
    limb(-6, -58, -40, -30, -46, -2, 15, shade(suit, -0.15)); // arm propping
    limb(-6, -58, 20, -36, 40, -22, 15, suit);
    g.fillStyle = '#1b1b1f';
    g.beginPath(); g.ellipse(S(96), S(-4), S(12), S(9), 0, 0, Math.PI * 2); g.fill();
  }
  // torso
  g.fillStyle = suit;
  g.beginPath(); g.roundRect(S(-22), S(-76), S(40), S(84), S(16)); g.fill();
  g.fillStyle = livery.secondary;
  g.fillRect(S(-22), S(-40), S(40), S(10));
  // helmet
  drawHelmet(g, u, 0, -104, 26, era, livery, skin);
  g.restore();
}
