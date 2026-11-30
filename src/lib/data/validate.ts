/** Pure validation of the built database (used by scripts/validate-data.ts and tests). */
import type { F1DB } from './db';
import { basicNormalize } from '../matcher/normalize';

export function validateDatabase(db: F1DB): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const thisYear = db.meta.currentSeason;

  for (const kind of ['driver', 'constructor', 'circuit', 'engine', 'grandprix', 'car'] as const) {
    const seen = new Set<string>();
    for (const e of db.entities(kind)) {
      if (seen.has(e.id)) errors.push(`duplicate ${kind} id ${e.id}`);
      seen.add(e.id);
      if (!e.name?.trim()) errors.push(`${kind} ${e.id} has no name`);
      if (!(e.familiarity >= 0 && e.familiarity <= 100)) errors.push(`${kind} ${e.id} familiarity out of range: ${e.familiarity}`);
      if (!e.aliases.length && kind !== 'engine' && kind !== 'car') warnings.push(`${kind} ${e.id} (${e.name}) has no aliases`);
    }
  }

  const names = new Map<string, string>();
  for (const d of db.drivers) {
    const dob = Date.parse(d.dob);
    const by = new Date(dob).getUTCFullYear();
    if (Number.isNaN(dob)) errors.push(`driver ${d.id} has an invalid birth date "${d.dob}"`);
    else if (by < 1880 || by > thisYear - 14) errors.push(`driver ${d.id} impossible birth year ${by}`);
    if (d.dod && Date.parse(d.dod) < dob) errors.push(`driver ${d.id} died before being born`);
    if (d.firstYear < 1950 || d.lastYear > thisYear || d.firstYear > d.lastYear) errors.push(`driver ${d.id} impossible career ${d.firstYear}–${d.lastYear}`);
    if (!Number.isNaN(dob) && d.firstYear - by < 15) errors.push(`driver ${d.id} raced aged ${d.firstYear - by}`);
    if (d.wins > d.podiums || d.podiums > d.starts) errors.push(`driver ${d.id} wins/podiums/starts inconsistent`);
    if (!db.countries[d.nat]) errors.push(`driver ${d.id} unknown nationality ${d.nat}`);
    for (const [, c] of d.teams) if (!db.ctor(c)) errors.push(`driver ${d.id} raced for unknown constructor ${c}`);
    const k = basicNormalize(d.name);
    if (names.has(k)) warnings.push(`two drivers share the name "${d.name}" (${names.get(k)}, ${d.id})`);
    names.set(k, d.id);
  }
  for (const r of db.races) {
    if (!db.circuit(r.circuit)) errors.push(`race ${r.id} unknown circuit ${r.circuit}`);
    if (!db.gp(r.gp)) errors.push(`race ${r.id} unknown GP ${r.gp}`);
    if (!r.rows.length) errors.push(`race ${r.id} has no results`);
    if (r.rows.filter((x) => x[3] === 1).length < 1) errors.push(`race ${r.year} ${r.gp} has no winner`);
    for (const [d, c] of r.rows) if (!db.drivers[d] || (c >= 0 && !db.constructors[c])) errors.push(`race ${r.id} bad row index`);
  }
  for (const c of db.cars) {
    if (!db.ctor(c.constructorId)) errors.push(`car ${c.id} unknown constructor ${c.constructorId}`);
    if (!c.years.length) errors.push(`car ${c.id} never raced`);
  }
  const champs = db.drivers.reduce((n, d) => n + d.titles.length, 0);
  if (champs !== db.meta.latestCompletedSeason - 1950 + 1) errors.push(`expected one champion per completed season, found ${champs}`);
  return { errors, warnings };
}
