import { GameError, resolveDay } from '@/server/game';
import { distribution, percentile, record, scoreRace } from '@/server/stats';
import { recordResult } from '@/server/leagues';
import { json, rateLimited, tooMany } from '@/server/http';
import { dayIndexAt } from '@/lib/daily/schedule';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/finish { mode, date?, pid, answers: [{ tier, key, sig } | null] × 7 }
 * → today's score distribution and where you sit in it. Live races are recorded once per player.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'finish', 20)) return tooMany();
  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 6000) return json({ error: 'Request too large' }, 413);
    body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  try {
    const { mode, dayIndex } = resolveDay(body.mode, body.date);
    const points = scoreRace(mode, dayIndex, body.answers);
    const pid = typeof body.pid === 'string' && /^[a-z0-9-]{8,40}$/i.test(body.pid) ? body.pid : null;
    if (pid && dayIndex === dayIndexAt(Date.now())) {
      await record(mode, dayIndex, pid, points);
      // A database hiccup must not cost the player their results screen.
      await recordResult(mode, dayIndex, pid, points).catch((e) => console.error(e));
    }
    const d = await distribution(mode, dayIndex);
    return json({ ...d, points, percentile: percentile(d, points) });
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong' }, 500);
  }
}
