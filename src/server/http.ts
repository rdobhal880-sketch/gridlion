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

/** Parse a small JSON object body (or null if it isn't one). */
export async function readBody(req: Request, max = 4000): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > max) return null;
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch { return null; }
}

export async function handleAsync(fn: () => Promise<unknown> | unknown): Promise<Response> {
  try {
    return json(await fn());
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong' }, 500);
  }
}

/** Rate limit keyed by player rather than IP (a whole party can share one Wi-Fi address). */
export function rateLimitedKey(key: string, perMinute: number): boolean {
  return rateLimited(new Request('http://x', { headers: { 'x-real-ip': key } }), 'k', perMinute);
}
