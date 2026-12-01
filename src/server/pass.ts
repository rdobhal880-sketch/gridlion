/**
 * UNLIMITED PASS. Unlimited is a paid mode; an access code unlocks it free for a week.
 * Codes are never stored in the source: only a slow, salted hash (PBKDF2), so the code can't be
 * read from the repository. More codes can be added with the GRIDLION_EXTRA_CODES environment
 * variable (comma-separated). A redeemed pass is a signed token: player id + expiry.
 */
import 'server-only';
import { createHmac, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { GameError, passSecret } from './game';
import { store } from './store';

const WEEK_MS = 7 * 24 * 3600 * 1000;
/** Salted PBKDF2-SHA256 hashes of the access codes that give a free week. */
const CODE_HASHES: { salt: string; hash: string; iterations: number }[] = [
  { salt: 'pAxIWUs5j6mCHkdKqq7OuQ', hash: 'rglDQw3dIXLbRqrm4BLCOX1Gjcdp9F1XW9c76G_POjY', iterations: 400_000 },
];

export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);

function codeMatches(raw: string): boolean {
  const code = normalizeCode(raw);
  if (code.length < 4) return false;
  const extra = (process.env.GRIDLION_EXTRA_CODES ?? '').split(',').map(normalizeCode).filter(Boolean);
  if (extra.includes(code)) return true;
  return CODE_HASHES.some(({ salt, hash, iterations }) => {
    const got = pbkdf2Sync(code, salt, iterations, 32, 'sha256');
    const want = Buffer.from(hash, 'base64url');
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

const sign = (pid: string, exp: number) => createHmac('sha256', passSecret()).update(`pass|${pid}|${exp}`).digest('base64url').slice(0, 24);
export const isPid = (pid: unknown): pid is string => typeof pid === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(pid);

export interface Pass { token: string; expires: number }

export function verifyPass(token: unknown, pid: unknown): number | null {
  if (typeof token !== 'string' || !isPid(pid)) return null;
  const m = /^v1\.([A-Za-z0-9_-]+)\.(\d+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!m || m[1] !== pid) return null;
  const exp = Number(m[2]);
  if (!(exp > Date.now())) return null;
  const want = Buffer.from(sign(pid, exp));
  const got = Buffer.from(m[3]);
  return want.length === got.length && timingSafeEqual(want, got) ? exp : null;
}

export function requirePass(token: unknown, pid: unknown): void {
  if (!verifyPass(token, pid)) throw new GameError('Unlimited needs a pass.', 402);
}

/** Redeem an access code: a week of Unlimited from the first time this player redeems it. */
export async function redeem(codeIn: unknown, pid: unknown): Promise<Pass> {
  if (!isPid(pid)) throw new GameError('Bad player id');
  if (typeof codeIn !== 'string' || !codeMatches(codeIn)) throw new GameError("That code doesn't work.", 403);
  let expires = Date.now() + WEEK_MS;
  // The week starts at the first redemption: using the code again doesn't add more time.
  const key = `gl:pass:${pid}`;
  if (!(await store.setNx(key, String(expires), 400 * 24 * 3600))) {
    const prev = Number(await store.get(key));
    if (prev > Date.now()) expires = prev;
    else throw new GameError('Your free week with that code has ended.', 403);
  }
  return { token: `v1.${pid}.${expires}.${sign(pid, expires)}`, expires };
}
