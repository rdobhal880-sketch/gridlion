/**
 * THEMED PACKS: free sets of ten questions on one subject. A pack is only a filter over the
 * Unlimited catalogues (nothing is written by hand), so add one here and it appears in the game.
 * `src/server/packs.ts` picks the questions; `tests/packs.test.ts` checks every pack can fill up.
 */
export const PACK_SIZE = 10;

type Params = Record<string, string | number>;
export interface PackDef {
  id: string; title: string; desc: string; color: string;
  /** Which catalogue the questions come from. */
  from: 'normal' | 'niche';
  match: (template: string, params: Params) => boolean;
}

const team = (id: string) => (_t: string, p: Params) => p.team === id || p.a === id || p.b === id;
const decade = (d: number) => (_t: string, p: Params) => p.decade === d || (typeof p.year === 'number' && Math.floor(p.year / 10) * 10 === d);
const driver = (...ids: string[]) => (_t: string, p: Params) => ids.includes(String(p.driver));

export const PACKS: PackDef[] = [
  { id: 'ferrari', title: 'Ferrari', desc: 'Drivers, wins and cars from Maranello.', color: '#ff2d3d', from: 'niche', match: team('ferrari') },
  { id: 'mclaren', title: 'McLaren', desc: 'From the first papaya cars to today.', color: '#ff8a1f', from: 'niche', match: team('mclaren') },
  { id: 'williams', title: 'Williams', desc: 'Grove’s glory years and everything since.', color: '#38bdf8', from: 'niche', match: team('williams') },
  { id: 'champions', title: 'The champions', desc: 'Team-mates, wins and poles of the greats.', color: '#facc15', from: 'normal', match: driver('lewis-hamilton', 'michael-schumacher', 'max-verstappen', 'sebastian-vettel', 'fernando-alonso', 'ayrton-senna', 'alain-prost', 'nigel-mansell', 'mika-hakkinen', 'kimi-raikkonen', 'jenson-button', 'nico-rosberg') },
  { id: 'monaco', title: 'Monaco', desc: 'Everything that happened between the barriers.', color: '#f472b6', from: 'niche', match: (_t, p) => p.circuit === 'monaco' || p.gp === 'monaco' || p.a === 'monaco' || p.b === 'monaco' },
  { id: 'eighties', title: 'The 1980s', desc: 'Turbos, Senna and Prost.', color: '#22c55e', from: 'normal', match: decade(1980) },
  { id: 'nineties', title: 'The 1990s', desc: 'High noses and title deciders.', color: '#2dd4bf', from: 'normal', match: decade(1990) },
  { id: 'noughties', title: 'The 2000s', desc: 'Red dominance, then a new generation.', color: '#fb7185', from: 'normal', match: decade(2000) },
  { id: 'circuits', title: 'Circuits', desc: 'Name the tracks, not the drivers.', color: '#a3e635', from: 'normal', match: (t) => t.startsWith('ci-') },
  { id: 'cars', title: 'Cars', desc: 'F2004, MP4/4, 72D. Chassis names only.', color: '#a855f7', from: 'normal', match: (t) => t.startsWith('car-') },
];
