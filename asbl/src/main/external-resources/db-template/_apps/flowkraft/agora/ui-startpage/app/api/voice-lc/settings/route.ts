import { listAgentDefs } from '../../../../src/agents-lc/registry';
import { CATALOGUE, ENGINES, loadDoc, randomVoices, saveDoc, validate, type Engine } from '../../../../src/services/voice/voiceSettings';

/**
 * The Voices tab (Team & AI Settings): the voice settings document (src/services/voice/voiceSettings.ts), read by the voice worker at each call's
 * start and by "Read it aloud".
 *   GET               -> { doc, catalogue, engines, agents }
 *   PUT { doc }       -> checked, then saved: { doc } or 400 { errors } (every problem, with its path)
 *   POST { doc?, only? } -> the document given (as the box holds it; else the saved one) with other random voices, only that engine's when
 *                        given: { doc } or 400 { errors }. Not saved here: the box saves it as any edit.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const agents = () => listAgentDefs().map((d) => ({ key: d.key, displayName: d.displayName }));

export async function GET() {
  try { return Response.json({ doc: loadDoc(), catalogue: CATALOGUE, engines: ENGINES, agents: agents() }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => null) as { doc?: unknown } | null;
  const v = validate(b?.doc);
  if (!v.ok) return Response.json({ errors: v.errors }, { status: 400 });
  saveDoc(v.doc);
  return Response.json({ doc: v.doc });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { doc?: unknown; only?: unknown };
  const only = (ENGINES as readonly string[]).includes(String(b?.only)) ? (b.only as Engine) : undefined;
  const v = b?.doc === undefined ? { ok: true as const, doc: loadDoc() } : validate(b.doc);
  if (!v.ok) return Response.json({ errors: v.errors }, { status: 400 });
  return Response.json({ doc: randomVoices(v.doc, only) });
}
