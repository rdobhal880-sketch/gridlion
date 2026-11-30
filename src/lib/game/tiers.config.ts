/**
 * RARITY TIERS — the one file to tune scoring.
 *
 * Each valid answer gets a RARITY PERCENTILE (0 = the most obvious answer in this prompt's pool,
 * 100 = the most obscure). The percentile picks the tier; within a tier, speed is interpolated
 * by the exact percentile so answers aren't all identical.
 *
 * Rarity percentile = blend of
 *   - rank percentile: where the answer sits when the pool is sorted by familiarity, and
 *   - pick-share percentile: share of (estimated) players who'd pick a MORE familiar answer,
 *     using softmax(familiarity / RARITY_SOFTMAX_T). Once real answer counts exist (backend),
 *     these estimates are replaced by observed shares.
 */

export type TierId =
  | 'grandstand' | 'fanzone' | 'midfield' | 'points' | 'podium' | 'frontrow' | 'pole' | 'parcferme' | 'backmarker' | 'purple';

export interface TierDef {
  id: TierId;
  name: string;
  /** Upper bound (exclusive, except 100) of rarity percentile for this tier. */
  maxPct: number;
  speed: [number, number];
  color: string;
  /** Emoji used in the spoiler-free share grid. */
  emoji: string;
  /** Short text icon so tiers never rely on colour alone. */
  icon: string;
  blurb: string;
}

/** Nine tiers from most obvious to rarest (plus the Purple Lap gem). */
export const TIERS: TierDef[] = [
  { id: 'grandstand', name: 'Grandstand', maxPct: 8, speed: [5, 12], color: '#8d939b', emoji: '⬛', icon: '👥', blurb: 'What the whole crowd says' },
  { id: 'fanzone', name: 'Fan Zone', maxPct: 18, speed: [15, 25], color: '#c9ced4', emoji: '⬜', icon: '🎌', blurb: 'Every fan knows this one' },
  { id: 'midfield', name: 'Midfield', maxPct: 30, speed: [28, 40], color: '#a47148', emoji: '🟫', icon: '▤', blurb: 'Solid, safe, seen it before' },
  { id: 'points', name: 'Points Finish', maxPct: 44, speed: [45, 60], color: '#22c55e', emoji: '🟩', icon: '＋', blurb: 'In the points' },
  { id: 'podium', name: 'Podium', maxPct: 58, speed: [65, 85], color: '#f59e0b', emoji: '🟧', icon: '🏆', blurb: 'Champagne-worthy' },
  { id: 'frontrow', name: 'Front Row', maxPct: 70, speed: [90, 110], color: '#fb7185', emoji: '🔶', icon: 'P2', blurb: 'Starting right at the front' },
  { id: 'pole', name: 'Pole Position', maxPct: 82, speed: [115, 140], color: '#ffd400', emoji: '🟨', icon: 'P1', blurb: 'Yellow sector, top of the timesheet' },
  { id: 'parcferme', name: 'Parc Fermé', maxPct: 93, speed: [145, 180], color: '#1f5bff', emoji: '🟦', icon: '🔒', blurb: 'A sealed-garage deep cut' },
  { id: 'backmarker', name: 'Backmarker Legend', maxPct: 100, speed: [185, 230], color: '#c0141f', emoji: '🟥', icon: '🎞', blurb: 'Straight from the archive reel' },
];

export const PURPLE_LAP: TierDef = {
  id: 'purple', name: 'Purple Lap', maxPct: 100, speed: [250, 250], color: '#a020f0', emoji: '🟪', icon: '⏱', blurb: 'The fastest lap of the day: today\'s gem',
};

/** Purple Lap = base speed + flat bonus. */
export const PURPLE_LAP_BONUS = 50;

export const RARITY_SOFTMAX_T = 12;
/** 0 = pure pick-share, 1 = pure rank percentile. */
export const RARITY_RANK_BLEND = 0.5;

/** Share-grid emoji for a prompt where the clock ran out. */
export const NO_ANSWER_EMOJI = '✖️';

/** Running out of time scores nothing. */
export const NO_ANSWER_SPEED = 0;

/** "SAME AS THE WORLD CHAMPION" badge when you match the single most common answer. */
export const WORLD_CHAMPION_BADGE = true;

/** Daily mode: seconds per prompt (Krillion uses 25). Time spent in the "Which one?" picker is not counted. */
export const DAILY_SECONDS_PER_PROMPT = 25;

/** Red Flag rule: an answer can't be reused on another prompt the same day. */
export const RED_FLAG_RULE = true;

/** Unlimited: number of timeouts before you're retired. */
export const UNLIMITED_STRIKES = 3;
