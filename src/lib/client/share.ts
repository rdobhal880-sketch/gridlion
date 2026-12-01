/** Spoiler-free share text + an image card drawn on a canvas. Never includes answers. */
import { ALL_STAGES, STALLED, stageOf } from '../game/tiers.config';
import { fmtKm, fmtNum, type DayProgress } from './progress';

export function emojiFor(tier: string): string {
  return stageOf(tier)?.emoji ?? STALLED.emoji;
}
const colorFor = (tier: string) => stageOf(tier)?.color ?? '#3b3a5c';

export function shareText(p: DayProgress, url: string): string {
  const grid = p.answers.map((a) => emojiFor(a.tier)).join('');
  const head = `GRIDLION ${p.mode === 'niche' ? 'Niche ' : ''}${p.archive ? 'Archive ' : ''}GP #${p.gp} 🏁 ${fmtNum(p.points)} pts · ${fmtKm(p.meters)}`;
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

/** 1080×1350 results card (portrait, fits stories and chats). Returns a PNG data URL. */
export function drawShareCard(p: DayProgress, livery?: { primary: string; accent: string }): string {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // dusk sky
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#141233');
  sky.addColorStop(0.55, '#3b1f5c');
  sky.addColorStop(0.82, '#c2475e');
  sky.addColorStop(1, '#f29a4a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // kerb stripe
  for (let x = 0; x < W; x += 60) { g.fillStyle = (x / 60) % 2 ? '#f5f3ff' : '#ff2d3d'; g.fillRect(x, H - 36, 60, 36); }
  // team stripe
  if (livery) { g.fillStyle = livery.primary; g.fillRect(0, 0, W, 18); g.fillStyle = livery.accent; g.fillRect(0, 18, W, 6); }

  g.fillStyle = '#f5f3ff';
  g.font = 'italic 900 112px "Titillium Web", system-ui, sans-serif';
  g.fillText('GRIDLION', 72, 190);
  g.font = '700 44px "Barlow Condensed", system-ui, sans-serif';
  g.fillStyle = '#c9c5ea';
  g.fillText(`${p.mode === 'niche' ? 'Niche' : 'Normal'}${p.archive ? ' archive' : ''} · Grand Prix #${p.gp} · ${p.date}`, 76, 254);

  g.fillStyle = '#f5f3ff';
  g.font = '800 230px "Barlow Condensed", system-ui, sans-serif';
  g.fillText(fmtNum(p.points), 66, 500);
  g.font = '700 56px "Barlow Condensed", system-ui, sans-serif';
  g.fillStyle = '#ffd60a';
  g.fillText(`points  ·  ${fmtKm(p.meters)} driven`, 76, 578);

  // stage tiles (spoiler-free)
  const w = 124, gap = 16, y = 680;
  p.answers.forEach((a, i) => {
    const x = 72 + i * (w + gap);
    g.fillStyle = colorFor(a.tier);
    g.beginPath(); g.roundRect(x, y, w, w, 18); g.fill();
    g.fillStyle = a.tier === 'q3' || a.tier === 'blowout' ? '#141233' : '#ffffff';
    g.font = '800 46px "Barlow Condensed", sans-serif';
    g.textAlign = 'center';
    g.fillText(a.points ? `+${a.points}` : '0', x + w / 2, y + w / 2 + 16);
    g.textAlign = 'start';
  });
  // legend
  let ly = 900;
  g.font = '700 36px "Barlow Condensed", sans-serif';
  for (const st of [...ALL_STAGES].reverse()) {
    const n = p.answers.filter((a) => a.tier === st.id).length;
    if (!n) continue;
    g.fillStyle = st.color; g.beginPath(); g.roundRect(76, ly - 28, 32, 32, 6); g.fill();
    g.fillStyle = '#f5f3ff'; g.fillText(`${st.name}  ×${n}`, 124, ly);
    ly += 52;
  }
  g.fillStyle = 'rgba(245,243,255,0.75)';
  g.font = '600 34px "Titillium Web", sans-serif';
  g.fillText('Name it. Go rarer. Go further.', 72, H - 84);
  return c.toDataURL('image/png');
}
