import { REAL_ROOM, roomDoc } from '../../../../src/services/voice/history';
import { roomOf } from '../../../../src/services/voice/rooms';
import { getTodo, setWaitKept, viewOf, type TodoList } from '../../../../src/services/voice/todo';

/**
 * The todo list of one call or meeting (/todolist, src/services/voice/todo.ts), as the page shows it:
 *   GET ?room=R           -> { list }: null when it has none. The live room's own list while it is on, else the one kept with it (the
 *                            History's "☑ 3/21"). Its title is the room's name now (renamed in the History since, it follows).
 *   POST { room, wait }   -> { list, live }: the list's "Wait for my go" checkbox (todo.ts setWait): saved, and at once in the room that holds
 *                            it (`live`); a list whose room ended has it when the room goes on (Continue). 404 when the room has no list.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function shown(room: string, l: TodoList) {
  const own = roomDoc(room).title?.trim();
  return { ...viewOf(l), ...(own ? { title: own } : {}) };
}

export async function GET(req: Request) {
  const room = new URL(req.url).searchParams.get('room') ?? '';
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  const l = roomOf(room)?.todo.list ?? getTodo(room);
  return Response.json({ list: l ? shown(room, l) : null }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const room = String(b?.room ?? '');
  if (!REAL_ROOM.test(room)) return Response.json({ error: 'invalid room' }, { status: 400 });
  if (typeof b?.wait !== 'boolean') return Response.json({ error: 'wait must be true or false' }, { status: 400 });
  const held = roomOf(room)?.todo;
  let l: TodoList | null;
  if (held?.list) { held.setWait(b.wait); l = held.list; }
  else l = setWaitKept(room, b.wait);
  if (!l) return Response.json({ error: 'This call or meeting has no todo list.' }, { status: 404, headers: NO_STORE });
  return Response.json({ list: shown(room, l), live: !!held?.list && !l.closedAt }, { headers: NO_STORE });
}
