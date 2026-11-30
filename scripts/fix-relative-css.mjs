// For STATIC_RELATIVE builds (hosting under a sub-path):
//  - CSS lives in _next/static/css/, so font URLs Next wrote as "_next/static/media/…",
//    "./_next/static/media/…" or "/_next/static/media/…" must become "../media/…".
//  - Root-absolute icon links in the HTML become relative.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const cssDir = 'out/_next/static/css';
for (const f of readdirSync(cssDir)) {
  const p = `${cssDir}/${f}`;
  const s = readFileSync(p, 'utf8');
  const fixed = s.replace(/url\((["']?)(?:\.?\/)?_next\/static\/media\//g, 'url($1../media/');
  if (fixed !== s) { writeFileSync(p, fixed); console.log('fixed asset urls in', f); }
}
for (const f of readdirSync('out').filter((x) => x.endsWith('.html') || x.endsWith('.txt'))) {
  const p = `out/${f}`;
  const s = readFileSync(p, 'utf8');
  const fixed = s.replace(/(["'(])\/icon\.svg/g, '$1./icon.svg');
  if (fixed !== s) { writeFileSync(p, fixed); console.log('fixed icon link in', f); }
}
