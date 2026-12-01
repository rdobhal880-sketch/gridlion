import { getPuzzle } from '@/server/game';
import { handle, rateLimited, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/puzzle?mode=normal|niche[&date=YYYY-MM-DD] → today's (or a past day's) question text only. */
export function GET(req: Request) {
  if (rateLimited(req, 'puzzle', 60)) return tooMany();
  const url = new URL(req.url);
  return handle(() => getPuzzle(url.searchParams.get('mode'), url.searchParams.get('date')));
}
