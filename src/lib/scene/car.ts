/**
 * Draws a modern F1 car in side profile (nose to the right) on a 2D canvas, from simple shapes.
 * Generic design in the player's team colours — no real livery artwork, logos or sponsors.
 *
 * Coordinates are in "car units": the car is 1000 units long and ~250 tall. Wheels are drawn
 * separately (they rotate every frame), at WHEEL_REAR / WHEEL_FRONT with radius WHEEL_R.
 */
import type { Livery } from '../teams';

export const CAR_LEN = 1000;
export const CAR_H = 260;
export const WHEEL_R = 64;
export const WHEEL_REAR = { x: 215, y: 196 };
export const WHEEL_FRONT = { x: 792, y: 196 };

export function shade(hex: string, amt: number): string {
  // amt -1..1 → darker..lighter (works for #rrggbb; hsl() strings are returned unchanged)
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Car body (everything except the wheels). */
export function drawCarBody(g: CanvasRenderingContext2D, scale: number, livery: Livery, number: string, opts: { drs?: boolean; noDriver?: boolean; helmet?: Livery } = {}) {
  const u = scale;
  const P = (pts: number[][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * u, y * u) : g.moveTo(x * u, y * u)));
    g.closePath();
  };
  g.save();
  g.lineJoin = 'round';

  // floor + plank + diffuser
  g.fillStyle = '#0d0e10';
  P([[60, 214], [130, 226], [880, 226], [905, 232], [880, 238], [120, 238], [40, 236]]);
  g.fill();
  g.fillStyle = '#1b1d21';
  P([[120, 238], [880, 238], [880, 241], [120, 241]]);
  g.fill();

  // rear wing: endplate, beam wing, mainplane, flap (DRS opens the flap)
  g.fillStyle = shade(livery.secondary, -0.15);
  P([[28, 46], [70, 40], [74, 182], [34, 186]]);
  g.fill();
  g.fillStyle = livery.secondary;
  P([[20, 64], [118, 60], [118, 82], [22, 86]]);
  g.fill();
  g.save();
  if (opts.drs) {
    g.translate(110 * u, 46 * u);
    g.rotate(-0.42);
    g.translate(-110 * u, -46 * u);
  }
  g.fillStyle = livery.accent;
  P([[24, 40], [116, 36], [116, 54], [26, 58]]);
  g.fill();
  g.restore();
  g.fillStyle = '#16181c';
  P([[50, 150], [120, 146], [120, 158], [52, 162]]);
  g.fill();
  // wing pillar
  g.fillStyle = '#16181c';
  P([[96, 82], [108, 82], [130, 170], [118, 172]]);
  g.fill();

  // main body / engine cover / nose
  const body = g.createLinearGradient(0, 70 * u, 0, 210 * u);
  body.addColorStop(0, shade(livery.primary, 0.18));
  body.addColorStop(0.45, livery.primary);
  body.addColorStop(1, shade(livery.primary, -0.35));
  g.fillStyle = body;
  P([[110, 182], [150, 122], [300, 100], [405, 74], [458, 74], [476, 112], [612, 124], [712, 146], [880, 172], [962, 186], [972, 196], [960, 204], [870, 206], [640, 206], [330, 208], [120, 206]]);
  g.fill();

  // sidepod with undercut shadow
  const pod = g.createLinearGradient(0, 132 * u, 0, 208 * u);
  pod.addColorStop(0, shade(livery.primary, 0.08));
  pod.addColorStop(1, shade(livery.primary, -0.45));
  g.fillStyle = pod;
  P([[318, 146], [560, 134], [652, 150], [664, 176], [640, 204], [340, 206], [300, 182]]);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.35)';
  P([[340, 196], [640, 194], [636, 206], [340, 208]]);
  g.fill();
  // sidepod inlet
  g.fillStyle = '#08090a';
  P([[548, 136], [566, 134], [570, 160], [552, 162]]);
  g.fill();

  // secondary-colour livery band along the body
  g.fillStyle = livery.secondary;
  P([[150, 160], [330, 150], [600, 156], [880, 180], [880, 186], [600, 168], [330, 164], [150, 176]]);
  g.fill();
  // accent pinstripe
  g.strokeStyle = livery.accent;
  g.lineWidth = 4 * u;
  g.beginPath();
  g.moveTo(160 * u, 157 * u);
  g.bezierCurveTo(360 * u, 140 * u, 640 * u, 150 * u, 930 * u, 186 * u);
  g.stroke();

  // shark fin on the engine cover, with the car number
  g.fillStyle = shade(livery.secondary, 0.05);
  P([[150, 120], [212, 52], [392, 70], [300, 100]]);
  g.fill();
  g.fillStyle = livery.accent;
  g.font = `italic 900 ${40 * u}px "Titillium Web", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.fillText(number, 262 * u, 94 * u);

  // airbox + roll hoop
  g.fillStyle = '#0a0b0d';
  g.beginPath();
  g.ellipse(446 * u, 86 * u, 15 * u, 11 * u, 0, 0, Math.PI * 2);
  g.fill();

  // cockpit, helmet, halo, mirror
  g.fillStyle = '#060708';
  P([[468, 116], [612, 124], [604, 132], [470, 128]]);
  g.fill();
  if (!opts.noDriver) {
    const helm = g.createRadialGradient(512 * u, 92 * u, 4 * u, 520 * u, 100 * u, 30 * u);
    const hc = (opts.helmet ?? livery).accent;
    helm.addColorStop(0, shade(hc, 0.4));
    helm.addColorStop(1, shade(hc, -0.2));
    g.fillStyle = helm;
    g.beginPath();
    g.arc(522 * u, 102 * u, 25 * u, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0b0d10';
    P([[524, 94], [548, 94], [550, 106], [526, 108]]);
    g.fill();
  }
  g.strokeStyle = '#121418';
  g.lineWidth = 9 * u;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(474 * u, 116 * u);
  g.bezierCurveTo(500 * u, 70 * u, 590 * u, 70 * u, 640 * u, 124 * u);
  g.stroke();
  g.fillStyle = '#121418';
  P([[592, 112], [618, 108], [620, 118], [596, 120]]);
  g.fill();

  // number on the nose
  g.fillStyle = livery.accent;
  g.font = `italic 900 ${34 * u}px "Titillium Web", system-ui, sans-serif`;
  g.fillText(number, 742 * u, 176 * u);

  // front wing: elements + endplate
  g.fillStyle = livery.secondary;
  P([[860, 222], [996, 220], [998, 230], [862, 232]]);
  g.fill();
  g.fillStyle = livery.accent;
  P([[880, 212], [994, 210], [994, 216], [880, 218]]);
  g.fill();
  g.fillStyle = '#121418';
  P([[960, 196], [998, 194], [1000, 236], [962, 238]]);
  g.fill();

  // suspension arms
  g.strokeStyle = '#1a1c20';
  g.lineWidth = 3 * u;
  for (const [x1, y1, x2, y2] of [[700, 160, WHEEL_FRONT.x, WHEEL_FRONT.y - 6], [720, 182, WHEEL_FRONT.x, WHEEL_FRONT.y + 4], [300, 168, WHEEL_REAR.x, WHEEL_REAR.y - 8], [300, 188, WHEEL_REAR.x, WHEEL_REAR.y + 4]]) {
    g.beginPath();
    g.moveTo(x1 * u, y1 * u);
    g.lineTo(x2 * u, y2 * u);
    g.stroke();
  }

  // gloss highlight across the top
  const gloss = g.createLinearGradient(0, 70 * u, 0, 140 * u);
  gloss.addColorStop(0, 'rgba(255,255,255,0.35)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gloss;
  P([[150, 122], [300, 100], [405, 76], [458, 76], [476, 112], [612, 124], [712, 144], [880, 170], [880, 176], [700, 152], [450, 130], [160, 140]]);
  g.fill();
  g.restore();
}

/** One wheel at (cx, cy) in canvas pixels. `angle` spins it; `blur` 0..1 smears the spokes at speed. */
/**
 * How far a wheel's markings should be blurred out at road speed `v` (m/s, for a standard-size
 * wheel). Spokes are faded out before the frame rate makes them strobe (the "wagon wheel"
 * effect, which looks like the wheel glitching backwards).
 */
export function spokeBlur(spokes: number, v: number | undefined, fallback: number) {
  if (v === undefined) return fallback;
  const strobe = ((Math.PI * 2) / spokes) * 0.45 * 60 * 0.36; // speed where markings alias at 60 fps
  return Math.max(0, Math.min(1, (v - 0.5 * strobe) / (0.5 * strobe)));
}

export function drawWheel(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, blur: number, opts: { flat?: boolean; glow?: number; compound?: string | null; style?: 'modern' | 'cast' | 'wire'; v?: number } = {}) {
  if (opts.style === 'wire' || opts.style === 'cast') return drawRetroWheel(g, cx, cy, r, angle, spokeBlur(opts.style === 'wire' ? 24 : 6, opts.v, blur), opts.style, !!opts.flat);
  const spokes = spokeBlur(5, opts.v, blur);
  const marks = spokeBlur(2, opts.v, blur > 0.6 ? 0.7 : 0);
  g.save();
  g.translate(cx, cy);
  if (opts.flat) g.scale(1.06, 0.82);
  // tyre
  g.fillStyle = '#121214';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  // compound stripe on the sidewall
  g.strokeStyle = opts.compound ?? '#e10600';
  g.lineWidth = r * 0.06;
  g.globalAlpha = 0.9;
  g.beginPath();
  g.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  g.stroke();
  // sidewall lettering marks (show rotation)
  g.rotate(angle);
  g.globalAlpha = 0.85 * (1 - marks) + 0.1 * marks;
  g.strokeStyle = '#d9d9d9';
  g.lineWidth = r * 0.05;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    g.arc(0, 0, r * 0.92, k * Math.PI, k * Math.PI + 0.55);
    g.stroke();
  }
  g.globalAlpha = 1;
  // rim / aero cover
  const rim = g.createRadialGradient(-r * 0.15, -r * 0.2, r * 0.05, 0, 0, r * 0.66);
  rim.addColorStop(0, '#5b616b');
  rim.addColorStop(1, '#1d2025');
  g.fillStyle = rim;
  g.beginPath();
  g.arc(0, 0, r * 0.64, 0, Math.PI * 2);
  g.fill();
  if (spokes < 1) {
    g.strokeStyle = `rgba(200,205,212,${0.55 * (1 - spokes)})`;
    g.lineWidth = r * 0.07;
    for (let k = 0; k < 5; k++) {
      g.rotate((Math.PI * 2) / 5);
      g.beginPath();
      g.moveTo(r * 0.14, 0);
      g.lineTo(r * 0.58, 0);
      g.stroke();
    }
  }
  if (spokes > 0) {
    g.fillStyle = `rgba(200,205,212,${0.18 * spokes})`;
    g.beginPath();
    g.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    g.fill();
  }
  // brake glow
  if (opts.glow && opts.glow > 0) {
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.6);
    gl.addColorStop(0, `rgba(255,120,30,${0.85 * opts.glow})`);
    gl.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gl;
    g.beginPath();
    g.arc(0, 0, r * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  // hub nut
  g.fillStyle = '#ffd400';
  g.beginPath();
  g.arc(0, 0, r * 0.1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Older wheels: wire spokes (1950s) or cast spokes (1960s–80s), black sidewalls, no compound stripe. */
function drawRetroWheel(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, blur: number, style: 'cast' | 'wire', flat: boolean) {
  g.save();
  g.translate(cx, cy);
  if (flat) g.scale(1.06, 0.82);
  g.fillStyle = '#151517';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = r * 0.05;
  g.beginPath();
  g.arc(0, 0, r * 0.86, 0, Math.PI * 2);
  g.stroke();
  const hub = style === 'wire' ? 0.7 : 0.6;
  g.fillStyle = style === 'wire' ? '#b8b8b8' : '#6b6f76';
  g.beginPath();
  g.arc(0, 0, r * hub, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a2b30';
  g.beginPath();
  g.arc(0, 0, r * (hub - 0.08), 0, Math.PI * 2);
  g.fill();
  g.rotate(angle);
  if (blur < 1) {
    g.strokeStyle = style === 'wire' ? `rgba(225,225,225,${0.8 * (1 - blur)})` : `rgba(160,166,175,${0.9 * (1 - blur)})`;
    g.lineWidth = style === 'wire' ? Math.max(0.6, r * 0.018) : r * 0.09;
    const n = style === 'wire' ? 24 : 6;
    for (let k = 0; k < n; k++) {
      g.rotate((Math.PI * 2) / n);
      g.beginPath();
      g.moveTo(r * 0.1, style === 'wire' ? r * 0.05 : 0);
      g.lineTo(r * (hub - 0.1), 0);
      g.stroke();
    }
  }
  if (blur > 0) {
    // spinning: the spokes become a soft disc
    g.fillStyle = style === 'wire' ? `rgba(215,215,215,${0.45 * blur})` : `rgba(200,200,200,${0.25 * blur})`;
    g.beginPath();
    g.arc(0, 0, r * (hub - 0.1), 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = style === 'wire' ? '#d8b04a' : '#9aa0a8';
  g.beginPath();
  g.arc(0, 0, r * 0.12, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Static preview of a car (body + wheels) into a canvas, e.g. for the garage picker. */
export function paintCarPreview(canvas: HTMLCanvasElement, livery: Livery, number: string) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 300;
  const scale = w / CAR_LEN;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(CAR_H * scale * dpr);
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, CAR_H * scale);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(500 * scale, 246 * scale, 470 * scale, 12 * scale, 0, 0, Math.PI * 2);
  g.fill();
  drawCarBody(g, scale, livery, number);
  drawWheel(g, WHEEL_REAR.x * scale, WHEEL_REAR.y * scale, WHEEL_R * scale, 0.4, 0);
  drawWheel(g, WHEEL_FRONT.x * scale, WHEEL_FRONT.y * scale, WHEEL_R * scale, 1.2, 0);
}
