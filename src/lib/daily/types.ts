import type { EntityKind } from '../data/types';
import type { PromptSpec } from '../game/prompts/templates';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'veryhard' | 'wildcard';

export interface DailyPoolItem {
  key: string;
  spec: PromptSpec;
  text: string;
  kind: EntityKind;
  category: string;
  difficulty: Difficulty;
  poolSize: number;
  /** Answers with familiarity ≥ 55: the "way in" for casual players. */
  obvious: number;
  gem: { id: string; name: string; fact: string };
}
