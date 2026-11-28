'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type Ctx = {
  key: string; agentId: string; conversationId: string; inContextKnown: boolean; truncated: boolean;
  messages: { id: string; time: string; type: string; text: string }[];
  size: { tokens: number; memoryTokens: number; messageTokens: number; window: number | null };
};

/** An agent's debug page on Letta Code: the messages in its lifelong conversation's context and the context's size. */
export default function AgentLcDebugPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  const [c, setC] = useState<Ctx | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    fetch(`/api/agents-lc/${encodeURIComponent(agentId)}/context`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); setC(j); setError(''); })
      .catch((e) => setError(e.message));
  }, [agentId]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="max-w-5xl mx-auto py-8 px-4 text-error">{error}</div>;
  if (!c) return <div className="py-12 text-center"><span className="loading loading-spinner" /></div>;
  const pct = c.size.window ? Math.min(100, Math.round((c.size.tokens / c.size.window) * 100)) : null;
  return (
    <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Link href={`/agents/${agentId}`} className="link text-sm text-base-content/60">{agentId}</Link>
          <h1 id="agent-debug-heading" className="text-3xl font-bold mt-1">Context</h1>
        </div>
        <button type="button" className="btn btn-sm" onClick={load}>Refresh</button>
      </div>
      <section id="agent-context-size" className="border border-base-300 rounded-lg p-4 text-sm flex flex-col gap-2">
        <div>
          About <b>{c.size.tokens.toLocaleString()}</b> tokens{c.size.window ? <> of <b>{c.size.window.toLocaleString()}</b> ({pct}%)</> : null}:
          memory files {c.size.memoryTokens.toLocaleString()}, messages {c.size.messageTokens.toLocaleString()} (4 characters a token).
        </div>
        {pct !== null && <progress className="progress progress-primary w-full" value={pct} max={100} />}
      </section>
      <section>
        <h2 className="text-xl font-semibold mb-2">Messages in context ({c.messages.length})</h2>
        {!c.inContextKnown && <p className="text-xs text-base-content/60 mb-2">Letta Code did not say which messages are in context: the newest ones are shown.</p>}
        <div id="agent-context-messages" className="border border-base-300 rounded-lg divide-y divide-base-300">
          {c.messages.map((m) => (
            <div key={m.id} className="px-4 py-2">
              <div className="text-xs text-base-content/50 flex gap-3"><span>{m.type}</span><span>{m.time}</span></div>
              <pre className="text-xs whitespace-pre-wrap break-words max-h-48 overflow-auto">{m.text}</pre>
            </div>
          ))}
        </div>
        {c.truncated && <p className="text-xs text-base-content/60 mt-2">Older messages are not shown.</p>}
      </section>
    </div>
  );
}
