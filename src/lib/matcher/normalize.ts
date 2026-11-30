/**
 * Step 1 of the matching pipeline: normalisation.
 * Pure, dependency-free; used both at build time (alias keys) and at play time (input).
 */
import type { EntityKind } from '../data/types';

export const MAX_INPUT_LENGTH = 60;

/** Letters that NFD does not decompose into base + accent. */
const SPECIAL: Record<string, string> = {
  ø: 'o', Ø: 'o', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ß: 'ss', ł: 'l', Ł: 'l', đ: 'd', Đ: 'd',
  ð: 'd', þ: 'th', Þ: 'th', ı: 'i', ŀ: 'l',
};

/** Words dropped per answer kind (only if something is left afterwards). */
const FILLERS: Record<EntityKind, Set<string>> = {
  driver: new Set(['the', 'sir']),
  constructor: new Set(['the', 'f1', 'team', 'racing', 'grand', 'prix', 'gp', 'scuderia', 'formula', 'one']),
  circuit: new Set(['the', 'circuit', 'circuito', 'autodromo', 'autodrome', 'international', 'internazionale',
    'internacional', 'grand', 'prix', 'gp', 'f1', 'de', 'di', 'do', 'del', 'la', 'le', 'des']),
  grandprix: new Set(['the', 'grand', 'prix', 'gp', 'f1', 'formula', 'one']),
  engine: new Set(['the', 'f1', 'engine', 'engines', 'power', 'unit']),
  // Not 'f1': Ferrari's "F1-75" would collapse to a bare number.
  car: new Set(['the', 'car', 'chassis']),
};

/** Lowercase, strip accents/punctuation/emoji, collapse whitespace. No filler removal. */
export function basicNormalize(input: unknown): string {
  if (typeof input !== 'string') return '';
  let s = input.slice(0, 200);
  s = s.replace(/[øØæÆœŒßłŁđĐðþÞıŀ]/g, (c) => SPECIAL[c] ?? c);
  s = s.normalize('NFD').replace(/\p{M}+/gu, '');
  s = s.toLowerCase();
  s = s.replace(/&/g, ' and ');
  s = s.replace(/['’‘`´.]/g, ''); // O'Connor → oconnor, B.A.R → bar
  s = s.replace(/[\/\-]/g, ' '); // MP4/4 → mp4 4, F1-75 → f1 75
  s = s.replace(/[^a-z0-9]+/g, ' ');
  return s.trim().replace(/\s+/g, ' ');
}

/** Full normalisation for a given answer kind: basicNormalize + filler-word removal. */
export function normalize(input: unknown, kind?: EntityKind): string {
  const base = basicNormalize(input);
  if (!kind || !base) return base;
  const fillers = FILLERS[kind];
  const kept = base.split(' ').filter((t) => !fillers.has(t));
  return kept.length ? kept.join(' ') : base;
}

/** Normalised string with spaces removed — "de vries" and "devries" compare equal. */
export const compact = (s: string) => s.replace(/ /g, '');

/**
 * Sanitise raw user input before anything else touches it: enforce max length, drop control
 * characters. (Output is never inserted as HTML; React escapes it. The DB is static JSON, so
 * there is no SQL — but we still treat input as hostile.)
 */
// Control chars, zero-width chars, bidi overrides, BOM.
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069\\ufeff]', 'g');

export function sanitizeInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHARS, '').slice(0, MAX_INPUT_LENGTH).trim();
}
