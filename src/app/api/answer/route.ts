import { checkAnswer, GameError } from '@/server/game';
import { handle, json, rateLimited, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/answer { mode, date?, index, input?, pick?, used? } → the verdict, never the answer list. */
export async function POST(req: Request) {
  if (rateLimited(req, 'answer', 60)) return tooMany();
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 4000) return json({ error: 'Request too large' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400);
  return handle(() => {
    if (Array.isArray(body)) throw new GameError('Bad request');
    return checkAnswer(body as Parameters<typeof checkAnswer>[0]);
  });
}
