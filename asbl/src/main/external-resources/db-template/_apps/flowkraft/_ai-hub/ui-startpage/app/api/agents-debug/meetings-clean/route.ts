import { forgetRooms, historySize } from '../../../../src/services/voice/history';
import { liveSummary } from '../../../../src/services/voice/start';

/**
 * Delete All Meetings and Calls (Manage Skills & Clean The System): the History of calls and meetings, with their minutes and pads.
 *   GET  -> { rooms, live }: how many there are, and the ones on now
 *   POST -> { deleted }: all deleted; refused (409) while a call or meeting is on. The agents' own conversations keep what they heard.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ rooms: historySize(), live: liveSummary() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST() {
  const live = liveSummary();
  if (live.length) return Response.json({ error: `${live.length} call(s) or meeting(s) are on now: end them first.`, live }, { status: 409 });
  try { return Response.json({ deleted: forgetRooms() }); }
  catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}
