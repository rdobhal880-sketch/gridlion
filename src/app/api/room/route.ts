import { answerRoom, createRoom, joinRoom, leaveRoom, openRooms, quickRace, raceAgain, roomState, setSettings, startRace } from '@/server/rooms';
import { handleAsync, json, rateLimited, rateLimitedKey, readBody, tooMany } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/room?code&pid&token → the room as this player sees it (polled about once a second). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const pid = u.searchParams.get('pid') ?? '';
  if (rateLimitedKey(`room-state:${pid}`, 150)) return tooMany();
  return handleAsync(() => roomState({ code: u.searchParams.get('code'), pid, token: u.searchParams.get('token') }));
}

const ACTIONS = { create: createRoom, join: joinRoom, settings: setSettings, start: startRace, again: raceAgain, leave: leaveRoom, answer: answerRoom, open: openRooms, quick: quickRace } as const;

/** POST /api/room { action: create | join | settings | start | again | leave | answer | open | quick, … } */
export async function POST(req: Request) {
  if (rateLimited(req, 'room', 240)) return tooMany();
  const body = await readBody(req, 2000);
  if (!body || typeof body.action !== 'string' || !(body.action in ACTIONS)) return json({ error: 'Bad request' }, 400);
  if (rateLimitedKey(`room-${body.action}:${String(body.pid)}`, body.action === 'answer' ? 60 : 30)) return tooMany();
  const fn = ACTIONS[body.action as keyof typeof ACTIONS] as (b: Record<string, unknown>) => Promise<unknown>;
  return handleAsync(() => fn(body));
}
