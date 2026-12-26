import { createLeague, joinLeague, leagueTable, leaveLeague } from '@/server/leagues';
import { handleAsync, json, rateLimited, rateLimitedKey, readBody, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ACTIONS = { create: createLeague, join: joinLeague, table: leagueTable, leave: leaveLeague } as const;

/** POST /api/league { action: create | join | table | leave, … } */
export async function POST(req: Request) {
  if (rateLimited(req, 'league', 90)) return tooMany();
  const body = await readBody(req, 2000);
  if (!body || typeof body.action !== 'string' || !Object.hasOwn(ACTIONS, body.action)) return json({ error: 'Bad request' }, 400);
  if (rateLimitedKey(`league-${body.action}:${String(body.pid)}`, body.action === 'table' ? 40 : 10)) return tooMany();
  return handleAsync(() => ACTIONS[body.action as keyof typeof ACTIONS](body));
}
