'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { AgentBoardTab } from '@/components/agent-board/BoardsTab';

type Detail = {
  key: string; name: string; description: string; workdir: string; created: boolean;
  agentId: string | null; model: string | null; contextWindow: number | null; dormant: boolean;
  hasBoard: boolean; kanbanBoards: boolean;
  files: { path: string; size: number }[];
};

/**
 * An agent's page on Letta Code: who it is, its model, and its memory files (each one readable here) on the Details tab; its Kanban board
 * on the Kanban board tab while the boards are on (Mnemosyne's tab says she keeps none).
 */
export default function AgentLcPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<{ path: string; content: string } | null>(null);
  const [tab, setTab] = useState<'details' | 'board'>('details');

  useEffect(() => {
    fetch(`/api/agents-lc/${encodeURIComponent(agentId)}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); setD(j); })
      .catch((e) => setError(e.message));
  }, [agentId]);

  const show = async (path: string) => {
    const r = await fetch(`/api/agents-lc/${encodeURIComponent(agentId)}?file=${encodeURIComponent(path)}`);
    const j = await r.json();
    setOpen(r.ok ? j : { path, content: j?.error || `HTTP ${r.status}` });
  };

  if (error) return <div className="max-w-5xl mx-auto py-8 px-4 text-error">{error}</div>;
  if (!d) return <div className="py-12 text-center"><span className="loading loading-spinner" /></div>;
  return (
    <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <Link href="/agents" className="link text-sm text-base-content/60">The Team</Link>
        <h1 id="agent-page-heading" className="text-3xl font-bold mt-1">{d.name}</h1>
        <p className="text-base-content/70 mt-1">{d.description}</p>
      </div>
      {d.kanbanBoards && !d.dormant && (
        <div role="tablist" className="tabs tabs-bordered">
          <button type="button" role="tab" id="agent-tab-details" aria-selected={tab === 'details'} className={`tab ${tab === 'details' ? 'tab-active' : ''}`} onClick={() => setTab('details')}>Details</button>
          <button type="button" role="tab" id="agent-tab-board" aria-selected={tab === 'board'} className={`tab ${tab === 'board' ? 'tab-active' : ''}`} onClick={() => setTab('board')}>Kanban board</button>
        </div>
      )}
      {tab === 'board' && d.kanbanBoards && !d.dormant ? <AgentBoardTab agent={d.key} active /> : (<>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div className="border border-base-300 rounded-lg p-3"><div className="text-base-content/60">Model</div><div className="font-mono break-all">{d.model ?? 'not created yet'}</div></div>
          <div className="border border-base-300 rounded-lg p-3"><div className="text-base-content/60">Context window</div><div>{d.contextWindow ? `${d.contextWindow.toLocaleString()} tokens` : '-'}</div></div>
          <div className="border border-base-300 rounded-lg p-3"><div className="text-base-content/60">Office</div><div className="font-mono break-all">{d.workdir}</div></div>
        </div>
        <section>
          <h2 className="text-xl font-semibold mb-2">Memory files</h2>
          {!d.created ? <p className="text-sm text-base-content/60">The agent is not created yet: the hub creates it once Letta Code is ready.</p> : (
            <div id="agent-memory-files" className="border border-base-300 rounded-lg divide-y divide-base-300">
              {d.files.map((f) => (
                <button key={f.path} type="button" onClick={() => show(f.path)} className="w-full text-left px-4 py-2 hover:bg-base-200 flex justify-between gap-4">
                  <span className="font-mono text-sm break-all">{f.path}</span>
                  <span className="text-xs text-base-content/50 whitespace-nowrap">{f.size.toLocaleString()} chars</span>
                </button>
              ))}
            </div>
          )}
          {open && (
            <div className="mt-4 border border-base-300 rounded-lg">
              <div className="flex justify-between items-center px-4 py-2 bg-base-200/50">
                <span className="font-mono text-sm">{open.path}</span>
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => setOpen(null)}>Close</button>
              </div>
              <pre className="p-4 text-xs whitespace-pre-wrap break-words max-h-[60vh] overflow-auto">{open.content}</pre>
            </div>
          )}
        </section>
      </>)}
    </div>
  );
}
