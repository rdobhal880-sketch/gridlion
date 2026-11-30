/**
 * Data validation: duplicates, missing fields, impossible dates, entities with no aliases,
 * broken references. Exits non-zero on errors (so CI / the weekly refresh fails loudly).
 *
 *   npm run validate-data
 */
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { validateDatabase } from '../src/lib/data/validate';

const db = loadDatabaseNode();
const { errors, warnings } = validateDatabase(db);
for (const w of warnings.slice(0, 40)) console.warn('warn:', w);
if (warnings.length > 40) console.warn(`…and ${warnings.length - 40} more warnings`);
for (const e of errors) console.error('ERROR:', e);
console.log(`Validation: ${errors.length} errors, ${warnings.length} warnings (${db.drivers.length} drivers, ${db.races.length} races).`);
process.exit(errors.length ? 1 : 0);
