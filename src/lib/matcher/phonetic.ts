/** Double Metaphone codes for sound-alike matching ("Lekler" ≈ "Leclerc"). */
import { doubleMetaphone } from 'double-metaphone';

export interface PhoneticCode {
  /** Primary codes joined per token: "LKLRK". */
  primary: string;
  /** Alternate codes joined per token. */
  alternate: string;
  /** Per-token [primary, alternate]. */
  tokens: [string, string][];
}

export function phonetic(normalized: string): PhoneticCode {
  const tokens = normalized.split(' ').filter(Boolean).map((t) => doubleMetaphone(t) as [string, string]);
  return {
    primary: tokens.map((t) => t[0]).join(' '),
    alternate: tokens.map((t) => t[1]).join(' '),
    tokens,
  };
}
