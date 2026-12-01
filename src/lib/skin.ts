/**
 * Skin tones for the pixel drivers. Each driver on the current grid has a default that matches how
 * they look; players can change it in the garage (it's their avatar).
 */
export interface SkinTone { name: string; base: string; shade: string; light: string }

export const SKIN_TONES: readonly SkinTone[] = [
  { name: 'Light', base: '#f3cfb1', shade: '#dcab88', light: '#fbe3cf' },
  { name: 'Light medium', base: '#e0b08a', shade: '#c38d67', light: '#ecc6a6' },
  { name: 'Medium', base: '#c68e62', shade: '#a26d45', light: '#d9a77d' },
  { name: 'Tan', base: '#a46a42', shade: '#80502e', light: '#b98257' },
  { name: 'Brown', base: '#7a4a2c', shade: '#5c341c', light: '#8f5d3b' },
  { name: 'Dark brown', base: '#56331f', shade: '#3d2213', light: '#6a432b' },
];

/** Defaults for drivers who aren't the lightest tone (everyone else starts at 0). */
const DEFAULTS: Record<string, number> = {
  'lewis-hamilton': 4,
  'sergio-perez': 2,
  'alexander-albon': 1,
  'isack-hadjar': 1,
  'arvid-lindblad': 1,
  'yuki-tsunoda': 1,
  'guanyu-zhou': 1,
  'esteban-ocon': 1,
};

export const isSkin = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < SKIN_TONES.length;
export const defaultSkin = (driverId: string | null | undefined) => (driverId && DEFAULTS[driverId]) || 0;
/** The tone a driver is drawn with: the player's choice, else the driver's default. */
export const skinFor = (driverId: string | null | undefined, chosen?: number | null) => (isSkin(chosen) ? chosen : defaultSkin(driverId));
