/**
 * THE FIVE STAGES — the one file to tune scoring.
 *
 * Each valid answer gets a RARITY PERCENTILE inside its prompt's pool (0 = the most obvious
 * answer, 100 = the most obscure). The percentile picks one of four stages; the prompt's hidden
 * gem is always a GRAND SLAM. Every stage has fixed points and a fixed distance your car drives.
 *
 * Rarity percentile = blend of rank-in-pool and an estimated pick-share (softmax of familiarity);
 * once real answer counts exist (backend), observed shares replace the estimates.
 */

export type TierId = 'blowout' | 'q2' | 'q3' | 'winner' | 'grandslam';
/** How the driver reacts in the driver cam. */
export type Emotion = 'gutted' | 'meh' | 'pleased' | 'ecstatic' | 'legendary' | 'frustrated' | 'dazed';

export interface TierDef {
  id: TierId;
  /** Stage name, as shown big on the result card. */
  name: string;
  /** Upper bound (exclusive, except 100) of rarity percentile. Unused for the Grand Slam. */
  maxPct: number;
  points: number;
  /** Metres your car drives for this answer. */
  meters: number;
  color: string;
  /** Spoiler-free share grid emoji. */
  emoji: string;
  /** Position on the COMMON → RARE bar (1–5). */
  step: number;
  emotion: Emotion;
  /** One of these is shown under the stage name (varies answer to answer). */
  lines: string[];
  /** Race-engineer radio to YOUR driver ({name} = their first name). */
  radio: string[];
}

export const TIERS: TierDef[] = [
  {
    id: 'blowout', name: 'Tyre Blowout', maxPct: 20, points: 10, meters: 100, color: '#94a3b8', emoji: '⬛', step: 1, emotion: 'gutted',
    lines: [
      'Everyone said it. Your tyre lets go.',
      'The whole grid thought of that one. Puncture.',
      'Too obvious. You limp back to the pits.',
      'Same answer as the grandstands. Bang goes the rear-left.',
    ],
    radio: ['{name}, box box, we have a puncture.', 'Tyre\'s gone, {name}. Bring it home.', 'Puncture, {name}. Everybody went that way.'],
  },
  {
    id: 'q2', name: 'Eliminated in Q2', maxPct: 50, points: 25, meters: 400, color: '#f97316', emoji: '🟧', step: 2, emotion: 'meh',
    lines: [
      'Decent lap, but not quick enough. Out in Q2.',
      'Plenty got there first. You miss the cut.',
      'Respectable. Watching Q3 from the garage.',
      'Solid and safe, but not top ten.',
    ],
    radio: ['That\'s P12, {name}. Out in Q2, sorry.', 'Not quite enough, {name}. We\'re out in Q2.', 'Just missed the cut, {name}.'],
  },
  {
    id: 'q3', name: 'Qualified for Q3', maxPct: 80, points: 50, meters: 800, color: '#facc15', emoji: '🟨', step: 3, emotion: 'pleased',
    lines: [
      'Into the top-ten shootout. Nicely done.',
      'Fewer people found that one. Through to Q3.',
      'Strong lap. You\'re fighting for pole.',
      'A proper answer. Q3, here we come.',
    ],
    radio: ['Good lap, {name}! We\'re through to Q3.', 'Nice one, {name}. Top ten.', 'Q3, {name}! Great job.'],
  },
  {
    id: 'winner', name: 'Race Winner', maxPct: 100, points: 100, meters: 1500, color: '#22c55e', emoji: '🟩', step: 4, emotion: 'ecstatic',
    lines: [
      'Lights to flag. Hardly anyone said that.',
      'A deep cut. Champagne on the top step.',
      'That\'s a win. The paddock is impressed.',
      'Rare and right. You take the chequered flag.',
    ],
    radio: ['{name}, you\'ve won the race! Get in there!', 'P1, {name}! P1!', 'Race winner, {name}! What a drive!'],
  },
];

/** The prompt's hidden gem: rare, fun and gettable. One per prompt. */
export const GRAND_SLAM: TierDef = {
  id: 'grandslam', name: 'Grand Slam', maxPct: 100, points: 250, meters: 3000, color: '#a855f7', emoji: '🟪', step: 5, emotion: 'legendary',
  lines: [
    'Pole, win, fastest lap, led every lap. The perfect answer.',
    'You found today\'s hidden gem. Grand Slam.',
    'Nobody saw that coming. A total masterclass.',
  ],
  radio: ['{name}... that\'s a GRAND SLAM! Unbelievable!', 'Pole, win, fastest lap, every lap led! Mega, {name}!', 'Grand Slam, {name}! History made!'],
};

/** When the clock runs out without a correct answer: a puncture, a spin, and a red flag. */
export const STALLED = {
  id: 'none' as const, name: 'Red Flag', points: 0, meters: 0, color: '#ef4444', emoji: '🟥', step: 0, emotion: 'dazed' as Emotion,
  lines: [
    'The clock ran out. Puncture, spin, session stopped.',
    'Time’s up. Your driver is sitting on the track, seeing stars.',
    'No answer in time, so out comes the red flag.',
  ],
  radio: ['Red flag, red flag, {name}. Are you OK?', '{name}, red flag. Stay where you are, the marshals are coming.', 'Session stopped, {name}. Deep breaths.'],
};

export const ALL_STAGES: TierDef[] = [...TIERS, GRAND_SLAM];

export const RARITY_SOFTMAX_T = 12;
/** 0 = pure pick-share, 1 = pure rank percentile. */
export const RARITY_RANK_BLEND = 0.5;

/** Daily mode: seconds per prompt. Time spent in the "Which one?" picker is not counted. */
export const DAILY_SECONDS_PER_PROMPT = 25;
/** Normal gets a little longer to think than Niche. */
export const SECONDS_BY_MODE = { normal: 30, niche: 25 } as const;
export const secondsFor = (mode: 'normal' | 'niche'): number => SECONDS_BY_MODE[mode] ?? DAILY_SECONDS_PER_PROMPT;

/** Reuse rule: when true, an answer can't score again on another question the same day. Off: reuse freely. */
export const RED_FLAG_RULE = false;

/** Unlimited: number of timeouts before you're retired. */
export const UNLIMITED_STRIKES = 3;

/** "Most common answer" flag (kept for stats; not shown on the result card). */
export const WORLD_CHAMPION_BADGE = true;

/** Pick a line deterministically from a seed string (so a reload shows the same line). */
export function lineFor(lines: string[], seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return lines[Math.abs(h) % lines.length];
}

/** Stage lookup, including results saved before the five-stage system (old tier ids). */
export function stageOf(id: string | undefined | null): TierDef | null {
  const direct = ALL_STAGES.find((t) => t.id === id);
  if (direct) return direct;
  switch (id) {
    case 'grandstand': case 'fanzone': return TIERS[0];
    case 'midfield': case 'points': return TIERS[1];
    case 'podium': case 'frontrow': case 'pole': return TIERS[2];
    case 'parcferme': case 'backmarker': return TIERS[3];
    case 'purple': return GRAND_SLAM;
    default: return null; // 'none' / 'dnf' / unknown → stalled
  }
}
