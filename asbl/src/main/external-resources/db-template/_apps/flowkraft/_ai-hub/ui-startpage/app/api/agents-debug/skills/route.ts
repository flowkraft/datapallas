import { getAgentDef } from '../../../../src/agents-lc/registry';
import { agentRecordOf } from '../../../../src/services/letta-code/lettaData';
import { bodyOf, fail } from '../../../../src/services/letta-code/debugRoutes';
import { applySkillChanges, buildMap, type SkillChange } from '../../../../src/services/letta-code/skillsMap';

/**
 * GET /api/agents-debug/skills: Manage Skills, every agent against every skill. POST {agent, changes: [{skill, op: add | remove | sync}], apply}:
 * the changes for one agent (apply=false only says what would be written or removed).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return Response.json(await buildMap()); } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  const b = await bodyOf(request);
  const def = getAgentDef(String(b.agent || ''));
  if (!def) return Response.json({ error: 'There is no such agent.' }, { status: 404 });
  const changes: SkillChange[] = (Array.isArray(b.changes) ? b.changes : [])
    .filter((c: SkillChange) => typeof c?.skill === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(c.skill) && ['add', 'remove', 'sync'].includes(c.op))
    .map((c: SkillChange) => ({ skill: c.skill, op: c.op }));
  if (!changes.length) return Response.json({ error: 'No change was asked for.' }, { status: 400 });
  try {
    const a = await agentRecordOf(def.key, 0);
    if (!a) return Response.json({ error: `${def.displayName} is not on Letta Code yet.` }, { status: 404 });
    return Response.json({ agent: def.key, apply: b.apply === true, results: await applySkillChanges(def, a.id, changes, b.apply === true) });
  } catch (e) { return fail(e); }
}
