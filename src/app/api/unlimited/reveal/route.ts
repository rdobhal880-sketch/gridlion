import { revealUnlimited } from '@/server/unlimited';
import { handleAsync, json, rateLimited, readBody, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/unlimited/reveal (needs an Unlimited pass) */
export async function POST(req: Request) {
  if (rateLimited(req, 'unlimited-reveal', 60)) return tooMany();
  const body = await readBody(req);
  if (!body) return json({ error: 'Bad request' }, 400);
  return handleAsync(() => revealUnlimited(body));
}
