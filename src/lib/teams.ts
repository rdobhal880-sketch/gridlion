/**
 * Team livery colours for the cars in the race scene. Plain colour schemes only — no logos,
 * sponsor marks or real livery artwork. Teams not listed (new entries in future seasons) get a
 * stable generated scheme, so a grid change never breaks the game.
 */
export interface Livery {
  /** Main body colour. */
  primary: string;
  /** Secondary panels (engine cover, wings). */
  secondary: string;
  /** Pinstripe / number / helmet accent. */
  accent: string;
}

const KNOWN: Record<string, Livery> = {
  mclaren: { primary: '#ff8000', secondary: '#1b1b1f', accent: '#47c7fc' },
  ferrari: { primary: '#e8002d', secondary: '#1b1b1f', accent: '#ffffff' },
  'red-bull': { primary: '#1e2a5a', secondary: '#cc1e4a', accent: '#ffc906' },
  mercedes: { primary: '#26272b', secondary: '#c8ccce', accent: '#00d2be' },
  'aston-martin': { primary: '#006f62', secondary: '#0c3b33', accent: '#cedc00' },
  alpine: { primary: '#0090ff', secondary: '#0b1f3f', accent: '#ff87bc' },
  williams: { primary: '#005aff', secondary: '#041e42', accent: '#00a0de' },
  'racing-bulls': { primary: '#f4f4f6', secondary: '#1634cc', accent: '#ff1e1e' },
  rb: { primary: '#f4f4f6', secondary: '#1634cc', accent: '#ff1e1e' },
  haas: { primary: '#f4f4f6', secondary: '#1b1b1f', accent: '#e6002b' },
  audi: { primary: '#b9bec4', secondary: '#18181b', accent: '#f50537' },
  'kick-sauber': { primary: '#52e252', secondary: '#111111', accent: '#ffffff' },
  cadillac: { primary: '#141414', secondary: '#d9d9d9', accent: '#c8a45a' },
};

function hashHue(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

export function liveryFor(teamId: string | null | undefined): Livery {
  if (teamId && KNOWN[teamId]) return KNOWN[teamId];
  const h = hashHue(teamId ?? 'gridlion');
  return { primary: `hsl(${h} 75% 50%)`, secondary: `hsl(${(h + 200) % 360} 30% 14%)`, accent: `hsl(${(h + 40) % 360} 90% 65%)` };
}

/** Readable text colour on top of a livery's primary colour. */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#0b0d10' : '#ffffff';
}
