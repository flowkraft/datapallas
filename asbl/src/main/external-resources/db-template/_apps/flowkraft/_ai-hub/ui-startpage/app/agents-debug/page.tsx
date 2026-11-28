import { listAgentDefs } from '../../src/agents-lc/registry';
import AgentsDebugPage from '@/components/agents-debug/AgentsDebugPage';

/** Agents Events & Debug: opened from the navbar's gear menu only, for administrators (middleware.ts AI_ROUTES). All six agents, Pythia too. */
export const dynamic = 'force-dynamic';

export default function Page() {
  return <AgentsDebugPage agents={listAgentDefs().map((d) => d.key)} />;
}
