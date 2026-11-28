'use client';

import { use } from 'react';
import AgentDebug from '@/components/agents-debug/AgentDebug';

/** An agent's debug page, opened from Agents Events & Debug only (nothing on /agents or the agent's own page links here). */
export default function AgentDebugPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return <AgentDebug agent={agentId} />;
}
