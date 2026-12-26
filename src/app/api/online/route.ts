import { json } from '@/server/http';
import { storeReady } from '@/server/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/online → whether the modes that need the shared database (rooms, leagues) can work. */
export function GET() {
  return json({ ready: storeReady() });
}
