"use client";

import { useEffect, useState } from "react";
import { AgentFace, Modal, clip, getJson, nameOf, when } from "./common";
import { searchToRun } from "@/lib/agents-debug/tableSearch";

/*
 * Agent2Agent Communication: the agents' messages to each other (src/services/a2a/a2a.ts), newest first, 10 a page, searchable
 * (% matches anything), read again every 5 s. A row opens the exchange: the message and the answer, and whether the answer reached
 * the sender.
 */
type Message = {
  id: string; at: number; from: string; to: string; status: "queued" | "working" | "answered" | "failed";
  text: string; reply?: string; error?: string; startedAt?: number; doneAt?: number; delivered?: boolean; deliveryError?: string;
};
const STATUS: Record<Message["status"], [string, string]> = {
  queued: ["badge-ghost", "Queued"], working: ["badge-info", "Working"], answered: ["badge-success", "Answered"], failed: ["badge-error", "Failed"],
};
const Badge = ({ s }: { s: Message["status"] }) => <span className={`badge badge-sm ${STATUS[s][0]} ml-1`} data-testid="a2a-status" data-status={s}>{STATUS[s][1]}</span>;

function Exchange({ m, onClose }: { m: Message; onClose: () => void }) {
  return (
    <Modal testId="a2a-modal" onClose={onClose} wide title={<><span>{nameOf(m.from)} → {nameOf(m.to)}</span><Badge s={m.status} /><span className="text-xs text-base-content/60 font-normal ml-2">{m.id} · {when(m.at)}</span></>}>
      <div className="flex flex-col gap-3">
        <div className="rounded border border-base-300 p-3" data-testid="a2a-message">
          <div className="flex items-center gap-2 mb-2 text-xs text-base-content/60"><AgentFace agent={m.from} size={22} /> · {when(m.at)}</div>
          <pre className="whitespace-pre-wrap break-words text-sm max-h-80 overflow-auto" data-testid="a2a-message-text">{m.text}</pre>
        </div>
        {(m.reply !== undefined || m.error) && (
          <div className="rounded border border-base-300 p-3" data-testid="a2a-answer">
            <div className="flex items-center gap-2 mb-2 text-xs text-base-content/60"><AgentFace agent={m.to} size={22} /> · {when(m.doneAt ?? null)}</div>
            {m.error ? <div className="text-error text-sm" data-testid="a2a-answer-error">No answer: {m.error}</div> : <pre className="whitespace-pre-wrap break-words text-sm max-h-80 overflow-auto" data-testid="a2a-answer-text">{m.reply || "(no text)"}</pre>}
          </div>
        )}
        <div className="text-sm" data-testid="a2a-delivery" data-state={m.delivered ? "delivered" : m.deliveryError ? "failed" : m.status === "answered" || m.status === "failed" ? "on-its-way" : "waiting"}>
          {m.delivered ? <span className="text-success">✓ The answer was delivered to {nameOf(m.from)}.</span>
            : m.deliveryError ? <span className="text-error">The answer did not reach {nameOf(m.from)}: {m.deliveryError}</span>
            : m.status === "answered" || m.status === "failed" ? <span className="opacity-70">On its way back to {nameOf(m.from)}…</span>
            : <span className="opacity-70">{m.status === "working" ? `${nameOf(m.to)} is answering…` : `Waits for ${nameOf(m.to)}.`}</span>}
        </div>
      </div>
    </Modal>
  );
}

export default function A2aLog() {
  const [items, setItems] = useState<Message[] | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Message | null>(null);

  useEffect(() => { const next = searchToRun(typed, q); if (next === null) return; const t = setTimeout(() => { setQ(next); setPage(1); }, 300); return () => clearTimeout(t); }, [typed, q]);
  useEffect(() => {
    let stop = false;
    const load = () => getJson<{ items: Message[]; total: number; pages: number; page: number }>(`/api/a2a?page=${page}&size=10&q=${encodeURIComponent(q)}`)
      .then((j) => { if (!stop) { setItems(j.items); setTotal(j.total); setPages(j.pages); if (j.page !== page) setPage(j.page); setError(null); } })
      .catch((e) => { if (!stop) setError(e.message); });
    load();
    const t = setInterval(load, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [page, q]);
  // the open exchange follows the reads (its answer may come meanwhile)
  const shown = open ? items?.find((m) => m.id === open.id) ?? open : null;

  return (
    <div data-testid="a2a-log" className="mb-4">
      <input type="search" className="input input-bordered input-sm w-full mb-3" placeholder="Search (% matches anything): an agent, a word of a message or an answer …" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="a2a-log-search" />
      {error && <div className="alert alert-error text-sm" data-testid="a2a-log-error">{error}</div>}
      {!items && !error && <div className="text-base-content/60 text-sm" data-testid="a2a-log-loading">Loading …</div>}
      {items && items.length === 0 && <div className="text-base-content/60 text-sm" data-testid="a2a-log-none">{q ? "Nothing matches." : "No messages between agents yet."}</div>}
      {items && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table table-sm">
            <thead><tr><th className="w-48">Date/Time</th><th className="w-72">From → To</th><th>Brief Description</th></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id} className="hover cursor-pointer" data-testid="a2a-log-row" data-status={m.status} onClick={() => setOpen(m)}>
                  <td className="whitespace-nowrap" data-testid="a2a-log-when">{when(m.at)}</td>
                  <td className="whitespace-nowrap" data-from={m.from} data-to={m.to} data-testid="a2a-log-who"><span className="inline-flex items-center gap-1"><AgentFace agent={m.from} size={20} /> → <AgentFace agent={m.to} size={20} /></span><Badge s={m.status} /></td>
                  <td className="text-xs" data-testid="a2a-log-brief">{clip(m.text.replace(/\s+/g, " "), 140)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {items && total > 0 && (
        <div className="flex items-center gap-2 mt-2" data-testid="a2a-log-pager">
          <button type="button" className="btn btn-xs btn-outline" data-testid="a2a-log-prev" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-xs text-base-content/60" data-testid="a2a-log-page">Page {page} of {pages} · {total} {total === 1 ? "message" : "messages"}</span>
          <button type="button" className="btn btn-xs btn-outline" data-testid="a2a-log-next" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      {shown && <Exchange m={shown} onClose={() => setOpen(null)} />}
    </div>
  );
}
