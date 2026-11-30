/** Spoiler-free share text + an image card drawn on a canvas. */
import { NO_ANSWER_EMOJI, PURPLE_LAP, TIERS } from '../game/tiers.config';
import type { DayProgress } from './progress';

export const fmtSpeed = (n: number) => n.toLocaleString('en-GB');

export function emojiFor(tier: string): string {
  if (tier === 'purple') return PURPLE_LAP.emoji;
  return TIERS.find((t) => t.id === tier)?.emoji ?? NO_ANSWER_EMOJI;
}

export function shareText(p: DayProgress, url: string): string {
  const grid = p.answers.map((a) => emojiFor(a.tier)).join('');
  const head = `GRIDLION ${p.mode === 'niche' ? 'NICHE ' : ''}${p.archive ? 'Archive ' : ''}GP #${p.gp} 🏁 Top speed ${fmtSpeed(p.total)} km/h`;
  return `${head}\n${grid}\n${url}`;
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export async function nativeShare(text: string): Promise<boolean> {
  try {
    if (!navigator.share) return false;
    await navigator.share({ text });
    return true;
  } catch { return false; }
}

const colorFor = (tier: string) => (tier === 'purple' ? PURPLE_LAP.color : TIERS.find((t) => t.id === tier)?.color ?? '#3a3f47');

/** 1080×1080 results card. Returns a PNG data URL. */
export function drawShareCard(p: DayProgress): string {
  const S = 1080;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d')!;
  // carbon background
  g.fillStyle = '#0b0d10'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < S; x += 8) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(x, y, 4, 4); }
  // red stripe
  g.fillStyle = '#ff1e2d'; g.fillRect(0, 0, S, 14);
  // chequered corner
  for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) if ((r + q) % 2 === 0) { g.fillStyle = '#f2f2f2'; g.fillRect(S - 6 * 28 + q * 28 - 60, 70 + r * 28, 28, 28); }
  g.fillStyle = '#f2f2f2';
  g.font = '900 96px "Titillium Web", system-ui, sans-serif';
  g.fillText('GRIDLION', 70, 160);
  g.font = '600 40px "Titillium Web", system-ui, sans-serif';
  g.fillStyle = '#9aa0a6';
  g.fillText(`${p.mode === 'niche' ? 'NICHE · ' : ''}${p.archive ? 'ARCHIVE · ' : ''}GRAND PRIX #${p.gp} · ${p.date}`, 72, 220);
  // speed
  g.fillStyle = '#f2f2f2';
  g.font = '800 190px "JetBrains Mono", ui-monospace, monospace';
  g.fillText(fmtSpeed(p.total), 70, 470);
  g.font = '700 54px "Titillium Web", system-ui, sans-serif';
  g.fillStyle = '#ff1e2d';
  g.fillText('KM/H TOP SPEED', 76, 545);
  // tier tiles (no answers: spoiler-free)
  const w = 118, gap = 18, y = 640;
  p.answers.forEach((a, i) => {
    const x = 70 + i * (w + gap);
    g.fillStyle = colorFor(a.tier);
    g.fillRect(x, y, w, w);
    g.fillStyle = ['grandstand', 'fanzone', 'pole'].includes(a.tier) ? '#0b0d10' : '#f2f2f2';
    g.font = '800 34px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(a.speed ? `+${a.speed}` : '0', x + w / 2, y + w / 2 + 12);
    g.textAlign = 'start';
    g.fillStyle = '#9aa0a6';
    g.font = '600 26px "Titillium Web", sans-serif';
    g.fillText(`P${i + 1}`, x, y + w + 36);
  });
  const purple = p.answers.filter((a) => a.isGem).length;
  g.fillStyle = purple ? PURPLE_LAP.color : '#9aa0a6';
  g.font = '700 42px "Titillium Web", sans-serif';
  g.fillText(purple ? `⏱ ${purple} PURPLE LAP${purple > 1 ? 'S' : ''}` : 'NO PURPLE LAP TODAY', 70, 900);
  g.fillStyle = '#5b616b';
  g.font = '600 30px "Titillium Web", sans-serif';
  g.fillText('Name it. Go rarer. Go faster.', 70, 1010);
  return c.toDataURL('image/png');
}
