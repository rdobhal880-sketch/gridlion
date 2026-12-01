/**
 * Shared helpers for the API routes: JSON responses, error mapping and a per-IP rate limiter.
 * The limiter is in-memory (per server instance), which stops casual brute-forcing of answers;
 * a shared store (e.g. Upstash/Redis) can replace it later without changing the routes.
 */
import 'server-only';
import { GameError } from './game';

const buckets = new Map<string, { tokens: number; at: number }>();

/** Token bucket: `perMinute` requests per minute per IP and route, with a small burst. */
export function rateLimited(req: Request, route: string, perMinute: number): boolean {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
  const key = `${route}:${ip}`;
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.at) / 60_000) * perMinute);
  b.at = now;
  if (b.tokens < 1) { buckets.set(key, b); return true; }
  b.tokens -= 1;
  buckets.set(key, b);
  if (buckets.size > 10_000) for (const [k, v] of buckets) if (now - v.at > 120_000) buckets.delete(k);
  return false;
}

export function json(data: unknown, status = 200, cache = 'no-store'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
  });
}

export function handle(fn: () => unknown): Response {
  try {
    return json(fn());
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong' }, 500);
  }
}

export const tooMany = () => json({ error: 'Too many requests: slow down a little.' }, 429);
