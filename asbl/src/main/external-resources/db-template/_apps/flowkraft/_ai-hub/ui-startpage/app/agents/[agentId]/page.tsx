'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { AgentBoardTab } from '@/components/agent-board/BoardsTab';
import AgentDebug, { useAgentDebug } from '@/components/agents-debug/AgentDebug';
import { AgentFace } from '@/components/agents-debug/common';
import { AgentDetailsTab, AgentStatusBanner, type AgentDetail } from '@/components/agents-lc/AgentDetails';
import { openAgentChat } from '@/lib/hub-window/windowStore';

type Tab = 'details' | 'board' | 'debug';

/**
 * An agent's page on Letta Code: its avatar, role, Chat and Talk, and what it does right now; then its tabs. Kanban board, first and
 * the one it opens on, while the boards are on (Mnemosyne's tab says she keeps none). Details: its skills and tools, its memory files
 * with their text and history, the model and context window card. Debug: model, context and its map, the messages in context,
 * sources, compactions, right now, tool calls, Reset Memory (components/agents-debug/AgentDebug.tsx). `?tab=debug` (Agents Events &
 * Debug's agent names) or `?tab=details` opens on that tab. For administrators, as all of /agents (middleware.ts).
 */
export default function AgentLcPage({ params, searchParams }: { params: Promise<{ agentId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { agentId } = use(params);
  const { tab: asked } = use(searchParams);
  const [a, setA] = useState<AgentDetail | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Tab | null>(null);
  const debug = useAgentDebug(agentId);

  useEffect(() => {
    fetch(`/api/agents-lc/${encodeURIComponent(agentId)}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); setA(j); })
      .catch((e) => setError(e.message));
  }, [agentId]);

  if (error) return <div id="agent-page-error" className="max-w-6xl mx-auto py-8 px-4 text-error">{error}</div>;
  if (!a) return <div id="agent-page-loading" className="py-12 text-center"><span className="loading loading-spinner" /></div>;
  const boardTab = a.kanbanBoards && !a.dormant;
  const tab: Tab = picked ?? (asked === 'debug' || asked === 'details' ? asked : boardTab ? 'board' : 'details');
  const tabButton = (key: Tab, label: string) => (
    <button type="button" role="tab" id={`agent-tab-${key}`} aria-selected={tab === key} className={`tab ${tab === key ? 'tab-active' : ''}`} onClick={() => setPicked(key)}>{label}</button>
  );
  return (
    <div className="max-w-6xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <Link id="agent-page-team-link" href="/agents" className="link text-sm text-base-content/60">The Team</Link>
        <div className="flex flex-wrap items-start gap-4 mt-2">
          <AgentFace agent={a.key} size={80} withName={false} />
          <div className="flex-1 min-w-0">
            <h1 id="agent-page-heading" className="text-3xl font-bold">{a.name}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {a.role && <span id="agent-page-role" className="badge badge-primary">{a.role}</span>}
              {a.dormant && <span id="agent-page-dormant" className="badge badge-ghost">dormant</span>}
            </div>
            <p id="agent-page-description" className="text-base-content/70 mt-1">{a.description}</p>
          </div>
          {!a.dormant && (
            <div className="flex gap-2">
              {/* the same Chat and Talk as the agent's card on The Team */}
              <Link id="agent-page-chat" href={a.chatHref} className="btn btn-sm btn-primary"
                onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0 && openAgentChat(a.key)) e.preventDefault(); }}>Chat</Link>
              <Link id="agent-page-talk" href={`/agents?talk=${a.key}`} className="btn btn-sm btn-outline btn-primary" title={`A call with ${a.name}, voice or typed, on the Meetings tab`}>📞 Talk</Link>
            </div>
          )}
        </div>
      </div>
      {a.created && <AgentStatusBanner agent={a.key} name={a.name} />}
      <div role="tablist" id="agent-tabs" className="tabs tabs-bordered self-start">
        {boardTab && tabButton('board', 'Kanban board')}
        {tabButton('details', 'Details')}
        {tabButton('debug', 'Debug')}
      </div>
      {tab === 'board' && boardTab ? <AgentBoardTab agent={a.key} active />
        : tab === 'debug' ? (debug.d ? <AgentDebug d={debug.d} onChanged={debug.load} /> : debug.error ? <div id="agent-debug-error" className="text-error text-sm">{debug.error}</div> : <div id="agent-debug-loading" className="py-8 text-center"><span className="loading loading-spinner" /></div>)
          : <AgentDetailsTab a={a} d={debug.d} debugError={debug.error} onChanged={debug.load} />}
    </div>
  );
}
