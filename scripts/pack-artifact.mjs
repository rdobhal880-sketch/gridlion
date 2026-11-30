// Packs the relative static build (npm run build:static) for hosts that reserve "_"-prefixed
// names: copies out/ → dist-artifact/, renames _next → assets, rewrites references, and drops
// Pages-Router leftovers (_app, _error, build manifests) that the App Router never loads.
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const SRC = 'out', DST = 'dist-artifact';
rmSync(DST, { recursive: true, force: true });
cpSync(SRC, DST, { recursive: true });
renameSync(join(DST, '_next'), join(DST, 'assets'));
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(DST)) {
  const base = f.split('/').pop();
  if (base.startsWith('_') || f.includes('/_not-found') || f.includes('/404')) { rmSync(f); continue; }
  if (!/\.(html|txt|js|css)$/.test(f)) continue;
  const s = readFileSync(f, 'utf8');
  const out = s.replaceAll('/_next/', '/assets/').replaceAll('"_next/', '"assets/').replaceAll('(_next/', '(assets/');
  if (out !== s) writeFileSync(f, out);
}
for (const d of walk(DST).map((f) => f.split('/').slice(0, -1).join('/'))) if (existsSync(d) && !readdirSync(d).length) rmSync(d, { recursive: true });
const files = walk(DST).filter((f) => !f.split('/').some((s) => s.startsWith('_')));
writeFileSync('.scratch/artifact-files.json', JSON.stringify(files.map((f) => ({ as: f.slice(DST.length + 1), path: join(process.cwd(), f) }))));
console.log(`packed ${files.length} files into ${DST}/`);
