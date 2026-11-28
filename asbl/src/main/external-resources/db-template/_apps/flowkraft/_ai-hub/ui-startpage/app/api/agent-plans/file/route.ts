import { readPlan, rememberWorked, savePlan } from '../../../../src/services/agent-plans/planFiles';

/**
 * One plan's file, by its path as the agents see it (src/services/agent-plans/planFiles.ts):
 *   GET  ?path=P                          -> { path, shown, group, agent?, writer, title, done, total, modified, text, version }
 *   PUT  { path, text, version }          -> the plan as saved; 409 when it changed since that version (an agent wrote it meanwhile)
 *   POST { path, action: "worked" }       -> { ok }: the user works on it (the Plans tab opens on it next time); a save counts too
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

const answer = (out: { ok: true } | { ok: false; status: number; error: string }) => {
  if (!out.ok) return Response.json({ error: out.error }, { status: out.status, headers });
  const rest: Record<string, unknown> = { ...out };
  delete rest.ok;
  return Response.json(rest, { headers });
};

export async function GET(req: Request) {
  return answer(await readPlan(new URL(req.url).searchParams.get('path')));
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const out = await savePlan(body?.path, body?.text, body?.version);
  if (out.ok) rememberWorked(out.path);
  return answer(out);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body?.action !== 'worked') return Response.json({ error: 'action must be "worked"' }, { status: 400, headers });
  return rememberWorked(body?.path) ? Response.json({ ok: true }, { headers }) : Response.json({ error: "That is not a plan's path." }, { status: 400, headers });
}
