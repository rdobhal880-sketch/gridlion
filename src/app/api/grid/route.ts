import { currentGrid } from '@/server/game';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/grid → the current F1 grid (drivers + teams), from the latest race in the data. */
export function GET() {
  return handle(() => currentGrid());
}
