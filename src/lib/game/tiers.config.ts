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
  | 'grandstand' | 'midfield' | 'points' | 'podium' | 'pole' | 'parcferme' | 'backmarker' | 'purple';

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

export const TIERS: TierDef[] = [
  { id: 'grandstand', name: 'Grandstand', maxPct: 10, speed: [5, 15], color: '#9aa0a6', emoji: '⬛', icon: '👥', blurb: 'What the whole crowd says' },
  { id: 'midfield', name: 'Midfield', maxPct: 30, speed: [20, 35], color: '#f2f2f2', emoji: '⬜', icon: '▤', blurb: 'Solid, safe, seen it before' },
  { id: 'points', name: 'Points Finish', maxPct: 50, speed: [40, 60], color: '#2ecc71', emoji: '🟩', icon: '＋', blurb: 'In the points' },
  { id: 'podium', name: 'Podium', maxPct: 70, speed: [65, 90], color: '#d4a64a', emoji: '🟧', icon: '🏆', blurb: 'Champagne-worthy' },
  { id: 'pole', name: 'Pole Position', maxPct: 88, speed: [95, 130], color: '#ffd400', emoji: '🟨', icon: 'P1', blurb: 'Yellow sector, top of the timesheet' },
  { id: 'parcferme', name: 'Parc Fermé', maxPct: 97, speed: [135, 180], color: '#1f5bff', emoji: '🟦', icon: '🔒', blurb: 'A sealed-garage deep cut' },
  { id: 'backmarker', name: 'Backmarker Legend', maxPct: 100, speed: [185, 230], color: '#b3121b', emoji: '🟥', icon: '🎞', blurb: 'Straight from the archive reel' },
];

export const PURPLE_LAP: TierDef = {
  id: 'purple', name: 'Purple Lap', maxPct: 100, speed: [250, 250], color: '#a020f0', emoji: '🟪', icon: '⏱', blurb: 'The fastest lap of the day: today\'s gem',
};

/** Purple Lap = base speed + flat bonus. */
export const PURPLE_LAP_BONUS = 50;

export const RARITY_SOFTMAX_T = 12;
/** 0 = pure pick-share, 1 = pure rank percentile. */
export const RARITY_RANK_BLEND = 0.5;

/** Share-grid emoji for an answer that scored nothing. */
export const DNF_EMOJI = '✖️';

/** A DNF / red flag scores nothing. */
export const DNF_SPEED = 0;

/** "SAME AS THE WORLD CHAMPION" badge when you match the single most common answer. */
export const WORLD_CHAMPION_BADGE = true;

/** Daily mode: seconds per prompt (Krillion uses 25). Time spent in the "Which one?" picker is not counted. */
export const DAILY_SECONDS_PER_PROMPT = 25;

/** Red Flag rule: an answer can't be reused on another prompt the same day. */
export const RED_FLAG_RULE = true;

/** Unlimited: number of DNFs before you're retired. */
export const UNLIMITED_STRIKES = 3;
