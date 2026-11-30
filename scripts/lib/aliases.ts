/**
 * Builds each entity's alias list = automatic aliases + hand-curated ones (data/manual/aliases.json).
 * Stored raw (not normalised) so changes to normalisation don't require a rebuild.
 */
import type { Car, Circuit, Constructor, Driver, Engine, GrandPrix } from '../../src/lib/data/types';
import { basicNormalize } from '../../src/lib/matcher/normalize';

interface All { drivers: Driver[]; constructors: Constructor[]; circuits: Circuit[]; engines: Engine[]; grandsPrix: GrandPrix[]; cars: Car[] }

const stripSuffix = (s: string) => s.replace(/,?\s+(jr\.?|sr\.?|junior|senior|ii|iii)$/i, '').trim();

/** Dedupe by normalised form, drop the canonical name itself. */
function finalize(name: string, list: (string | null | undefined)[]): string[] {
  const seen = new Set([basicNormalize(name)]);
  const out: string[] = [];
  for (const a of list) {
    if (a === null || a === undefined) continue;
    const k = basicNormalize(String(a));
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(String(a));
  }
  return out;
}

export function buildAutoAliases(all: All, manual: Record<string, Record<string, string[]>>): void {
  const m = (kind: string, id: string) => manual[kind]?.[id] ?? [];

  // First names shared by ≤3 drivers become aliases ("Kimi" → Räikkönen / Antonelli picker);
  // very common first names ("John") would only create noisy pickers.
  const firstCount = new Map<string, number>();
  for (const d of all.drivers) {
    const k = basicNormalize(d.first);
    firstCount.set(k, (firstCount.get(k) ?? 0) + 1);
  }

  for (const d of all.drivers) {
    const last = stripSuffix(d.last);
    const auto: (string | null)[] = [
      d.full, `${d.first} ${d.last}`, `${d.first} ${last}`, d.last, last,
      (firstCount.get(basicNormalize(d.first)) ?? 99) <= 3 ? d.first : null,
      d.lastYear >= 2000 && d.code ? d.code : null,
      d.permanentNumber ? String(d.permanentNumber) : null,
    ];
    d.aliases = finalize(d.name, [...auto, ...m('driver', d.id)]);
  }

  for (const c of all.constructors) c.aliases = finalize(c.name, [c.full, ...m('constructor', c.id)]);

  const placeCount = new Map<string, number>();
  for (const c of all.circuits) placeCount.set(basicNormalize(c.place), (placeCount.get(basicNormalize(c.place)) ?? 0) + 1);
  for (const c of all.circuits) {
    c.aliases = finalize(c.name, [c.full, ...c.aliases, placeCount.get(basicNormalize(c.place)) === 1 ? c.place : null, ...m('circuit', c.id)]);
  }
  for (const e of all.engines) e.aliases = finalize(e.name, m('engine', e.id));
  for (const g of all.grandsPrix) g.aliases = finalize(g.name, [...g.aliases, ...m('grandprix', g.id)]);
  for (const c of all.cars) c.aliases = finalize(c.name, [...c.aliases, ...m('car', c.id)]);

  // Warn about manual alias ids that don't exist (typos in aliases.json).
  const ids: Record<string, Set<string>> = {
    driver: new Set(all.drivers.map((d) => d.id)), constructor: new Set(all.constructors.map((c) => c.id)),
    circuit: new Set(all.circuits.map((c) => c.id)), engine: new Set(all.engines.map((e) => e.id)),
    grandprix: new Set(all.grandsPrix.map((g) => g.id)),
    car: new Set(all.cars.map((c) => c.id)),
  };
  for (const [kind, map] of Object.entries(manual)) {
    if (kind.startsWith('_')) continue;
    for (const id of Object.keys(map)) if (!ids[kind]?.has(id)) console.warn(`aliases.json: unknown ${kind} id "${id}"`);
  }
}
