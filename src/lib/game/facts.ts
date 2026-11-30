/** Data-derived facts for the Purple Lap reveal. Every fact is computed, never hand-written. */
import type { AnyEntity, Car, Constructor, Driver } from '../data/types';
import type { F1DB } from '../data/db';
import type { ResolvedPrompt } from './prompts/templates';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const span = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);

export function genericFact(e: AnyEntity, db: F1DB): string {
  switch (e.kind) {
    case 'driver': {
      const d = e as Driver;
      const teams = [...new Set(d.teams.map((t) => db.ctorName(t[1])))];
      const res = d.wins ? `${plural(d.wins, 'win')}, ${plural(d.podiums, 'podium')}` : d.podiums ? plural(d.podiums, 'podium') : d.starts <= 3 ? 'no points' : 'no podiums';
      const nat = d.nat2 ? `${db.demonym(d.nat)}-${db.demonym(d.nat2)}` : db.demonym(d.nat);
      return `${d.name} (${nat}) made ${plural(d.starts, 'start')} ${d.firstYear === d.lastYear ? 'in' : 'between'} ${span(d.firstYear, d.lastYear)} for ${teams.slice(0, 3).join(', ')}${teams.length > 3 ? ' and others' : ''}: ${res}.`;
    }
    case 'constructor': {
      const c = e as Constructor;
      return `${c.name} started ${plural(c.starts, 'race')} (${span(c.firstYear, c.lastYear)})${c.wins ? `, winning ${c.wins}` : ''}.`;
    }
    case 'circuit': return `${e.name} hosted ${plural(e.races, 'World Championship race')} (${span(e.years[0], e.years[e.years.length - 1])}).`;
    case 'engine': return `${e.name} engines started ${plural(e.starts, 'race')}${e.wins ? ` and won ${e.wins}` : ''} (${span(e.years[0], e.years[e.years.length - 1])}).`;
    case 'grandprix': return `The ${e.name} has been held ${plural(e.years.length, 'time')} (${span(e.years[0], e.years[e.years.length - 1])}).`;
    case 'car': {
      const c = e as Car;
      const ds = c.drivers.map((id) => db.driver(id)?.name).filter(Boolean) as string[];
      return `The ${c.name} raced ${c.years.length === 1 ? `in ${c.years[0]}` : `from ${c.years[0]} to ${c.years[c.years.length - 1]}`}${ds.length ? `, driven by ${ds.slice(0, 3).join(', ')}${ds.length > 3 ? ' and others' : ''}` : ''}.`;
    }
  }
}

/** Short "why it's fun" flavour line from the entity's record. */
export function flavour(e: AnyEntity, short = false): string | null {
  if (e.kind === 'driver') {
    const d = e as Driver;
    if (d.wonOnDebut && d.wins === 1) return 'Won on debut, and never won again.';
    if (d.wonOnDebut) return 'Won their very first World Championship race.';
    if (d.titles.length) return `World Champion in ${d.titles.join(', ')}.`;
    if (d.wins === 1) return 'A one-time World Championship race winner.';
    if (d.starts === 1) return 'One start, one shot.';
    if (d.cult) return 'A cult hero the whole paddock remembers.';
    if (short) return null;
    if (d.podiums && !d.wins) return 'Never won a race.';
  }
  if (e.cult) return 'A cult favourite.';
  return null;
}

export function gemFact(e: AnyEntity, prompt: ResolvedPrompt, db: F1DB): string {
  const specific = prompt.template.fact?.(e, prompt.spec.p, db) ?? null;
  const base = specific ?? genericFact(e, db);
  const f = flavour(e, specific !== null);
  return f ? `${base} ${f}` : base;
}
