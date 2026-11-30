// Copies the generated JSON into public/data so the client can fetch() it lazily (it never
// counts against first-load JS). Runs before `next dev` / `next build`.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
mkdirSync('public/data', { recursive: true });
for (const f of readdirSync('data/generated')) if (f.endsWith('.json')) cpSync(`data/generated/${f}`, `public/data/${f}`);
console.log('copied data → public/data');
