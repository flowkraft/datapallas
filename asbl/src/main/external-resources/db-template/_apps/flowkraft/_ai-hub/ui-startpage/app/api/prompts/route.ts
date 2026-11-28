import { loadAll, loadFile, owners, saveFile, shownPath } from '../../../src/services/prompts/prompts';

/**
 * The prompt files (src/services/prompts/prompts.ts): the Prompts tab of the Team & AI Settings window, the Prompts window (Alt+P) and the chat
 * pages' prompts panel.
 *   GET                          -> { prompts: [{ id, owner, title, text, ... }], files: [{ owner, path, error? }] }
 *   GET ?file=<owner>            -> { owner, path, text, version }   (owner: an agent's key or "everyone")
 *   PUT { file, text, version }  -> { ok: true, version, errors } (saved, errors and all) | 409 { conflict: true, text, version } (changed meanwhile)
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get('file') ?? '';
  if (owner && !owners().includes(owner)) return fail(404, `There is no prompts file '${owner}'.`);
  try {
    return Response.json(owner ? { owner, path: shownPath(owner), ...(await loadFile(owner)) } : await loadAll(), { headers });
  } catch (e) { return fail(503, `Prompts unavailable: ${String((e as Error).message || e)}`); }
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const owner = typeof body?.file === 'string' ? body.file : '';
  if (!owner || typeof body?.text !== 'string' || typeof body?.version !== 'string') return fail(400, 'Send { file, text, version }.');
  if (!owners().includes(owner)) return fail(404, `There is no prompts file '${owner}'.`);
  try {
    const r = await saveFile(owner, body.text, body.version);
    return Response.json(r, { status: r.ok ? 200 : 409, headers });
  } catch (e) { return fail(503, `Not saved: ${String((e as Error).message || e)}`); }
}
