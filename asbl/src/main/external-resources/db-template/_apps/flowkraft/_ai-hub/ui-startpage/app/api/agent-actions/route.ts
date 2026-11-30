import { listShownAgentDefs } from '../../../src/agents-lc/registry';
import { batchOf, loadActions, loadFile, recentBatches, saveFile, sendActions } from '../../../src/services/agent-actions/actions';

/**
 * The Actions window of the Agents page (src/services/agent-actions/actions.ts).
 *   GET                              -> { path, actions: { id: { title, text, agents?, ticked?, own? } }, errors, agents: [{ key, name }], recent: [batch] }
 *   GET ?file=1                      -> { path, text, version }   (the file, for the editor)
 *   GET ?batch=<id>                  -> batch { id, at, actions, rows: [{ agent, status, actions, reply?, error? }] }
 *   PUT { text, version }            -> { ok: true, version, errors } | 409 { conflict: true, text, version } (changed meanwhile)
 *   POST { actions: [id], agents: [key] }  -> 202 batch (the turns go on; read it again with ?batch=)
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 100) : []);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    if (q.get('file')) return Response.json(await loadFile(), { headers });
    const id = q.get('batch');
    if (id) { const b = batchOf(id); return b ? Response.json(b, { headers }) : fail(404, `There is no send '${id}'.`); }
    const agents = listShownAgentDefs().map((a) => ({ key: a.key, name: a.displayName }));
    return Response.json({ ...(await loadActions()), agents, recent: recentBatches(10) }, { headers });
  } catch (e) { return fail(503, `Actions unavailable: ${String((e as Error).message || e)}`); }
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.text !== 'string' || typeof body?.version !== 'string') return fail(400, 'Send { text, version }.');
  try {
    const r = await saveFile(body.text, body.version);
    return Response.json(r, { status: r.ok ? 200 : 409, headers });
  } catch (e) { return fail(503, `Not saved: ${String((e as Error).message || e)}`); }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  try {
    const r = await sendActions(words(body?.actions), words(body?.agents));
    return r.ok ? Response.json(r.batch, { status: 202, headers }) : fail(r.status, r.error);
  } catch (e) { return fail(503, `Not sent: ${String((e as Error).message || e)}`); }
}
