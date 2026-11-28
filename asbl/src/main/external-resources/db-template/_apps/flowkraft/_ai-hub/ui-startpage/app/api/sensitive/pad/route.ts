import { padAnswer } from '../../../../src/services/sensitive/pad';

/**
 * The sensitive-data pad of one call or meeting, for the user's page (src/services/sensitive/pad.ts padAnswer): GET ?room=R, POST { room, pick }.
 * Behind the hub's sign-in like the rest of the AI (middleware AI_ROUTES); 404 while AGENTS_SENSITIVE_PAD is off.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = padAnswer('GET', new URL(req.url).searchParams.get('room') ?? '');
  return Response.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const r = padAnswer('POST', String(b?.room ?? ''), b && typeof b === 'object' ? b : {});
  return Response.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
}
