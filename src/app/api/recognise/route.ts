import { recognise } from '@/server/game';
import { handle, rateLimited, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/recognise?kind=driver&q=raikonen → { names: ['Kimi Räikkönen'] } (recognition only). */
export function GET(req: Request) {
  if (rateLimited(req, 'recognise', 240)) return tooMany();
  const url = new URL(req.url);
  return handle(() => recognise(url.searchParams.get('kind'), url.searchParams.get('q')));
}
