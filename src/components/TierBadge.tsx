import { PURPLE_LAP, TIERS } from '@/lib/game/tiers.config';

export const tierDef = (id: string) => (id === 'purple' ? PURPLE_LAP : TIERS.find((t) => t.id === id));
const darkText = new Set(['fanzone', 'pole', 'grandstand']);

/** Tier chip: colour + icon + name, so tiers never rely on colour alone (colour-blind safe). */
export default function TierBadge({ tier, small = false }: { tier: string; small?: boolean }) {
  const t = tierDef(tier);
  if (!t) {
    return <span className={`label inline-flex items-center gap-1 rounded-md bg-zinc-700 px-2 ${small ? 'py-0 text-xs' : 'py-0.5 text-sm'} text-white`}>⏱ TIME&apos;S UP</span>;
  }
  return (
    <span
      className={`label inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 ${small ? 'py-0 text-xs' : 'py-0.5 text-sm'}`}
      style={{ background: t.color, color: darkText.has(t.id) ? '#0b0d10' : '#fff' }}
    >
      <span aria-hidden="true">{t.icon}</span>
      {t.name.toUpperCase()}
    </span>
  );
}
