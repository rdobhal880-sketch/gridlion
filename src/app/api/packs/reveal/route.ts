import { revealPack } from '@/server/packs';
import { handleAsync, json, rateLimited, readBody, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/packs/reveal (free) */
export async function POST(req: Request) {
  if (rateLimited(req, 'packs-reveal', 60)) return tooMany();
  const body = await readBody(req);
  if (!body) return json({ error: 'Bad request' }, 400);
  return handleAsync(() => revealPack(body));
}
