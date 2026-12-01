import { redeem } from '@/server/pass';
import { handleAsync, json, rateLimited, readBody, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/pass/redeem { code, pid } → { token, expires } */
export async function POST(req: Request) {
  if (rateLimited(req, 'redeem', 6)) return tooMany();
  const body = await readBody(req, 500);
  if (!body) return json({ error: 'Bad request' }, 400);
  return handleAsync(() => redeem(body.code, body.pid));
}
