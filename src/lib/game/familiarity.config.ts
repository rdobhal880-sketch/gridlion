/**
 * FAMILIARITY BLEND — tune here.
 *
 * Every entity gets a 0–100 familiarity score: a weighted blend of the components below.
 * If a component is unavailable for an entity (e.g. Wikipedia pageviews haven't been
 * fetched yet, or nobody hand-rated it), it is dropped and the remaining weights are
 * re-normalised for that entity.
 *
 *  - pageviews  : Wikipedia pageviews over the last 12 months, log-scaled
 *                 (scripts/fetch-pageviews.ts → data/manual/pageviews.json)
 *  - prominence : career numbers: log(starts) + wins + titles + podiums
 *  - recency    : how recently they raced (recent = more familiar)
 *  - fame       : hand-rated "name recognition" (data/manual/fame.json). Stand-in for the
 *                 brief's media/name-frequency signal until a real source is wired up.
 *  - players    : live answer frequency from real players (backend). Starts at weight 0
 *                 and ramps up to its full weight as answer counts grow.
 */
export const FAMILIARITY_WEIGHTS = {
  pageviews: 35,
  prominence: 20,
  recency: 15,
  fame: 15,
  players: 15,
} as const;

/** Number of recorded player answers for a prompt type before `players` reaches full weight. */
export const PLAYER_DATA_FULL_WEIGHT_AT = 5000;

/** Prominence sub-weights (drivers). Raw score is log-scaled then mapped to 0–100. */
export const DRIVER_PROMINENCE = {
  logStarts: 1.0,
  win: 0.06,
  title: 0.45,
  podium: 0.015,
  pole: 0.02,
  /** Cap for wins/podium contributions so 100-win drivers don't dwarf everything. */
  cap: 4.5,
};

/** Recency half-life in years: familiarity from recency halves every N years since last race. */
export const RECENCY_HALF_LIFE_YEARS = 12;

/** Pageviews mapping: log10(monthly avg views) → 0–100 between these bounds. */
export const PAGEVIEWS_LOG_RANGE = { min: 1.5, max: 6.0 };
