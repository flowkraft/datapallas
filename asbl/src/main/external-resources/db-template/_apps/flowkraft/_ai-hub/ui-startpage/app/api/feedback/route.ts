import { feedbackOf, MEMBER, SCOPE, setEdit, setJunk, setReact, USER } from '../../../src/services/feedback/feedback';

/**
 * Feedback on messages (src/services/feedback/feedback.ts): reactions, WhisperJunk marks and the user's corrections of their own messages.
 *   GET ?scope=chat:<agent> | room:<room>   -> { marks, edits }
 *   POST { scope, kind: "react" | "junk" | "edit", text, who?, emoji?, on?, to?, whisper?, members: [agent] }   -> { marks, edits }
 *     react: `who` wrote `text` ("user" or an agent), `emoji` one of the six or null (taken back); junk: `on` (default true) on the user's
 *     message `text`; edit: a chat's message of the user, `to` its new words. `members`: the agents of the chat or meeting, who are told.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const bad = (error: string, status = 400) => Response.json({ error }, { status, headers: NO_STORE });

export async function GET(req: Request) {
  const scope = new URL(req.url).searchParams.get('scope') ?? '';
  if (!SCOPE.test(scope)) return bad('scope is chat:<agent> or room:<room>');
  return Response.json(feedbackOf(scope), { headers: NO_STORE });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const scope = String(b?.scope ?? ''), text = typeof b?.text === 'string' ? b.text : '';
  if (!SCOPE.test(scope)) return bad('scope is chat:<agent> or room:<room>');
  if (!text.trim()) return bad('text is the message (its words as shown)');
  const members = Array.isArray(b?.members) ? b.members.filter((m: unknown): m is string => typeof m === 'string' && MEMBER.test(m)).slice(0, 12) : [];
  let r;
  if (b?.kind === 'react') {
    const who = typeof b.who === 'string' && (b.who === USER || MEMBER.test(b.who)) ? b.who : '';
    if (!who) return bad('who wrote the message: "user" or an agent');
    r = setReact(scope, USER, text, who, b.emoji ?? null, members);
  } else if (b?.kind === 'junk') {
    r = setJunk(scope, USER, text, b.on !== false, members);
  } else if (b?.kind === 'edit') {
    if (!scope.startsWith('chat:')) return bad('a meeting\'s line is corrected in the meeting');
    if (typeof b.to !== 'string' || !b.to.trim()) return bad('to is the message\'s new words');
    r = setEdit(scope, text, b.to, b.whisper === true, members);
  } else return bad('kind is react, junk or edit');
  return r.ok ? Response.json(feedbackOf(scope), { headers: NO_STORE }) : bad(r.error);
}
