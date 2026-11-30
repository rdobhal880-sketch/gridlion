/**
 * Clones (or updates) the f1db source data into vendor/f1db.
 * f1db: https://github.com/f1db/f1db (CC BY 4.0), updated after every race weekend.
 *
 *   npm run fetch-f1db
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = resolve(__dirname, '..');
const DIR = join(ROOT, 'vendor/f1db');
const run = (cmd: string, cwd = ROOT) => execSync(cmd, { cwd, stdio: 'inherit' });

if (existsSync(join(DIR, '.git'))) {
  run('git fetch --depth 1 origin main', DIR);
  run('git reset --hard origin/main', DIR);
} else {
  mkdirSync(join(ROOT, 'vendor'), { recursive: true });
  run(`git clone --depth 1 https://github.com/f1db/f1db.git ${JSON.stringify(DIR)}`);
}
console.log('f1db is up to date.');
