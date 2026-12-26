/**
 * SHARED STORE for things several players or devices must see: head-to-head rooms and Unlimited
 * passes. Uses Redis over REST (Vercel → Storage → Upstash for Redis sets KV_REST_API_URL and
 * KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_URL / _TOKEN). Without one it keeps everything in this
 * server's memory, which is fine for local play and tests but not for a deployed site, where each
 * request can land on a different server: `storeReady()` says whether rooms can work.
 */
import 'server-only';

function redisEnv(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

/** Rooms need a shared store when deployed (Vercel runs many servers); locally memory is enough. */
export const storeReady = () => !!redisEnv() || !process.env.VERCEL;

export class StoreError extends Error {}

async function pipeline(cmds: (string | number)[][]): Promise<unknown[]> {
  const env = redisEnv()!;
  const res = await fetch(`${env.url}/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds.map((c) => c.map(String))), cache: 'no-store',
  });
  if (!res.ok) throw new StoreError(`Store error ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  return out.map((r) => { if (r.error) throw new StoreError(r.error); return r.result; });
}

// ------------------------------------------------------------------ memory fallback
interface MemEntry { v: string | Map<string, string>; exp: number }
const g = globalThis as unknown as { __gridlionMem?: Map<string, MemEntry> };
const mem = (g.__gridlionMem ??= new Map());
function memGet(key: string): MemEntry | undefined {
  const e = mem.get(key);
  if (e && e.exp && e.exp < Date.now()) { mem.delete(key); return undefined; }
  return e;
}
function memHash(key: string, ttl: number): Map<string, string> {
  const e = memGet(key);
  if (e && e.v instanceof Map) { if (ttl) e.exp = Date.now() + ttl * 1000; return e.v; }
  const m = new Map<string, string>();
  mem.set(key, { v: m, exp: ttl ? Date.now() + ttl * 1000 : 0 });
  return m;
}

// Lua: compare-and-set a string (atomic update of a JSON blob), and lock a player's answer.
const CAS = "local cur = redis.call('GET', KEYS[1]) if (cur or '') == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) return 1 end return 0";
const LOCK = "if redis.call('HSETNX', KEYS[1], ARGV[1], ARGV[2]) == 1 then local n = redis.call('HINCRBY', KEYS[1], ARGV[3], 1) if n >= tonumber(ARGV[4]) then redis.call('HSETNX', KEYS[1], ARGV[5], ARGV[6]) end redis.call('EXPIRE', KEYS[1], ARGV[7]) return 1 end return 0";

/** Redis returns a hash as a flat [field, value, …] list. */
function pairs(flat: string[] | null): Record<string, string> {
  const rec: Record<string, string> = {};
  for (let i = 0; flat && i + 1 < flat.length; i += 2) rec[flat[i]] = flat[i + 1];
  return rec;
}

export const store = {
  async get(key: string): Promise<string | null> {
    if (redisEnv()) return ((await pipeline([['GET', key]]))[0] as string | null) ?? null;
    const e = memGet(key);
    return typeof e?.v === 'string' ? e.v : null;
  },

  /** SET only if absent. */
  async setNx(key: string, value: string, ttl: number): Promise<boolean> {
    if (redisEnv()) return (await pipeline([['SET', key, value, 'NX', 'EX', ttl]]))[0] === 'OK';
    if (memGet(key)) return false;
    mem.set(key, { v: value, exp: Date.now() + ttl * 1000 });
    return true;
  },

  /** Replace `key` with `next` only if it still holds `prev` ('' = absent). */
  async cas(key: string, prev: string, next: string, ttl: number): Promise<boolean> {
    if (redisEnv()) return (await pipeline([['EVAL', CAS, 1, key, prev, next, ttl]]))[0] === 1;
    const e = memGet(key);
    const cur = typeof e?.v === 'string' ? e.v : '';
    if (cur !== prev) return false;
    mem.set(key, { v: next, exp: Date.now() + ttl * 1000 });
    return true;
  },

  async del(...keys: string[]): Promise<void> {
    if (redisEnv()) { await pipeline([['DEL', ...keys]]); return; }
    for (const k of keys) mem.delete(k);
  },

  /** A string and a hash in one round trip (room + its answers). */
  async getWithHash(key: string, hashKey: string): Promise<[string | null, Record<string, string>]> {
    if (redisEnv()) {
      const [s, h] = await pipeline([['GET', key], ['HGETALL', hashKey]]);
      return [(s as string | null) ?? null, pairs(h as string[] | null)];
    }
    const e = memGet(key);
    const he = memGet(hashKey);
    return [typeof e?.v === 'string' ? e.v : null, he?.v instanceof Map ? Object.fromEntries(he.v) : {}];
  },

  async hset(key: string, field: string, value: string, ttl: number): Promise<void> {
    if (redisEnv()) { await pipeline([['HSET', key, field, value], ['EXPIRE', key, ttl]]); return; }
    memHash(key, ttl).set(field, value);
  },

  /** Set a hash field only if it isn't set yet. */
  async hsetNx(key: string, field: string, value: string, ttl: number): Promise<boolean> {
    if (redisEnv()) return (await pipeline([['HSETNX', key, field, value], ['EXPIRE', key, ttl]]))[0] === 1;
    const h = memHash(key, ttl);
    if (h.has(field)) return false;
    h.set(field, value);
    return true;
  },

  async hdel(key: string, ...fields: string[]): Promise<void> {
    if (!fields.length) return;
    if (redisEnv()) { await pipeline([['HDEL', key, ...fields]]); return; }
    const h = memGet(key)?.v;
    if (h instanceof Map) for (const f of fields) h.delete(f);
  },

  /** Several strings and several hashes in one round trip. */
  async getMany(keys: string[], hashKeys: string[] = []): Promise<[(string | null)[], Record<string, string>[]]> {
    if (!keys.length && !hashKeys.length) return [[], []];
    if (redisEnv()) {
      const out = await pipeline([...keys.map((k) => ['GET', k]), ...hashKeys.map((k) => ['HGETALL', k])]);
      return [out.slice(0, keys.length).map((v) => (v as string | null) ?? null), out.slice(keys.length).map((v) => pairs(v as string[] | null))];
    }
    return [
      keys.map((k) => { const v = memGet(k)?.v; return typeof v === 'string' ? v : null; }),
      hashKeys.map((k) => { const v = memGet(k)?.v; return v instanceof Map ? Object.fromEntries(v) : {}; }),
    ];
  },

  async hincr(key: string, field: string, ttl: number): Promise<number> {
    if (redisEnv()) return (await pipeline([['HINCRBY', key, field, 1], ['EXPIRE', key, ttl]]))[0] as number;
    const h = memHash(key, ttl);
    const n = Number(h.get(field) ?? 0) + 1;
    h.set(field, String(n));
    return n;
  },

  /**
   * Lock in an answer once: set `field` if it isn't set, count it in `countField`, and when the count
   * reaches `need` also set `doneField` (first time only). Returns false if it was already locked.
   */
  async lockAnswer(key: string, field: string, value: string, countField: string, need: number, doneField: string, doneValue: string, ttl: number): Promise<boolean> {
    if (redisEnv()) return (await pipeline([['EVAL', LOCK, 1, key, field, value, countField, need, doneField, doneValue, ttl]]))[0] === 1;
    const h = memHash(key, ttl);
    if (h.has(field)) return false;
    h.set(field, value);
    const n = Number(h.get(countField) ?? 0) + 1;
    h.set(countField, String(n));
    if (n >= need && !h.has(doneField)) h.set(doneField, doneValue);
    return true;
  },
};
