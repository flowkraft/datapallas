"use client";

import { Fragment, useEffect, useState } from "react";
import { AgentFace, CopyBlock, Modal, clip, getJson, nameOf, short, when } from "./common";
import { searchToRun } from "@/lib/agents-debug/tableSearch";

/*
 * A server-side paged, %like%-searchable table of the agents' events, newest first.
 * "events": every agent's compactions and tool calls (Other Events). "tools": one agent's tool calls. "compactions": one agent's compactions.
 * A tool call opens whole (its arguments, each value with its real line breaks, and its result). A compaction that started past the
 * agent's Auto Compact point is marked.
 */
export type EventItem = {
  id: string; at: number; agent: string; type: "Compaction" | "Tool call";
  tool?: string; estimated?: boolean; messagesBefore?: number; messagesAfter?: number; trigger?: string; requestBefore?: number; requestAfter?: number;
  status?: "ok" | "error" | "pending"; before?: number; after?: number; reduction?: number; details: string; result?: string; model?: string;
  warning?: { size: number; basis: "request" | "history"; threshold: number };
};
type Mode = "tools" | "compactions" | "events";

const STATUS = { ok: ["badge-success", "OK", "The tool call succeeded"], error: ["badge-error", "Failed", "The tool reported an error"], pending: ["badge-ghost", "No result", "No result stored: still running, or never answered"] } as const;
export const Status = ({ s }: { s?: EventItem["status"] }) => { const x = STATUS[s ?? "pending"]; return <span className={`badge badge-sm ${x[0]} ml-1`} title={x[2]}>{x[1]}</span>; };
const requestText = (e: EventItem) => (e.requestBefore && e.requestAfter ? `≈ ${Math.round(e.requestBefore / 1000)}K → ≈ ${Math.round(e.requestAfter / 1000)}K` : "");

/** The arguments of a tool call: each value with its real line breaks (not JSON-escaped). */
export function ToolArguments({ raw }: { raw: string }) {
  let obj: Record<string, unknown> | null = null;
  try { const j = JSON.parse(raw); if (j && typeof j === "object" && !Array.isArray(j)) obj = j; } catch { /* shown as it is */ }
  if (!obj) return <CopyBlock label="Arguments" text={raw} />;
  const entries = Object.entries(obj);
  return (
    <CopyBlock label="Arguments" text={JSON.stringify(obj, null, 2)}>
      {entries.map(([k, v]) => (
        <div key={k} className="mb-2" data-testid="tool-arg">
          <span className="badge badge-ghost badge-sm font-mono mb-1">{k}</span>
          <pre className="bg-base-200 rounded p-2 text-xs whitespace-pre-wrap break-words max-h-80 overflow-auto">{typeof v === "string" ? v : JSON.stringify(v, null, 2)}</pre>
        </div>
      ))}
    </CopyBlock>
  );
}

export function ToolCallModal({ e, onClose }: { e: EventItem; onClose: () => void }) {
  return (
    <Modal testId="tool-call-modal" onClose={onClose} wide title={<><span>{e.tool}</span><Status s={e.status} /><span className="text-xs text-base-content/60 font-normal">{nameOf(e.agent)} · {when(e.at)}</span></>}>
      <ToolArguments raw={e.details} />
      <CopyBlock label="Result" text={e.result ?? ""}><pre className="bg-base-200 rounded p-2 text-xs whitespace-pre-wrap break-words max-h-96 overflow-auto">{e.result ?? "(no result stored)"}</pre></CopyBlock>
    </Modal>
  );
}

function WarningBox({ e }: { e: EventItem }) {
  const w = e.warning!;
  return (
    <div className="alert alert-warning py-2 text-xs" data-testid="compaction-warning">
      {nameOf(e.agent)} compacted from {short(w.size)} ({w.basis === "request" ? "the whole request" : "the chat history"}), past its Auto Compact point of {short(w.threshold)}: the request before it was bigger than the point the agents&apos; server compacts at (a long tool result, or the window changed since).
    </div>
  );
}

export default function EventsTable({ mode, agent, active = true, testId }: { mode: Mode; agent?: string; active?: boolean; testId: string }) {
  const [items, setItems] = useState<EventItem[] | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<EventItem | null>(null);
  const types = mode === "tools" ? "Tool call" : mode === "compactions" ? "Compaction" : "Compaction,Tool call";

  useEffect(() => { const next = searchToRun(typed, q); if (next === null) return; const t = setTimeout(() => { setQ(next); setPage(1); }, 300); return () => clearTimeout(t); }, [typed, q]);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const load = () => getJson<{ items: EventItem[]; total: number; pages: number; page: number }>(`/api/agents-debug/events?${agent ? `agent=${encodeURIComponent(agent)}&` : ""}types=${encodeURIComponent(types)}&page=${page}&size=10&q=${encodeURIComponent(q)}`)
      .then((j) => { if (!stop) { setItems(j.items); setTotal(j.total); setPages(j.pages); if (j.page !== page) setPage(j.page); setError(null); } })
      .catch((e) => { if (!stop) setError(e.message); });
    load();
    const t = setInterval(load, 10000);
    return () => { stop = true; clearInterval(t); };
  }, [active, agent, types, page, q]);

  const brief = (e: EventItem) => e.type === "Compaction"
    ? `chat history ${short(e.before ?? 0)} → ${e.estimated ? "~" : ""}${short(e.after ?? 0)}${e.messagesBefore != null ? ` (${e.messagesBefore} → ${e.messagesAfter} messages)` : ""}${requestText(e) ? ` · whole context ${requestText(e)}` : ""}`
    : mode === "events" ? `${e.tool}: ${clip(e.details, 80)}` : clip(e.details, 80);
  const cols = mode === "compactions" ? 6 : 4;
  return (
    <div data-testid={testId} className="mb-4">
      {mode !== "compactions" && <input type="search" className="input input-bordered input-sm w-full mb-3" placeholder="Search (% matches anything): Bash, a file name, a word …" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid={`${testId}-search`} />}
      {error && <div className="alert alert-error text-sm" data-testid={`${testId}-error`}>{error}</div>}
      {!items && !error && <div className="text-base-content/60 text-sm" data-testid={`${testId}-loading`}>Loading …</div>}
      {items && items.length === 0 && <div className="text-base-content/60 text-sm" data-testid={`${testId}-none`}>{q ? "Nothing matches." : mode === "compactions" ? "No compactions yet." : mode === "tools" ? "No tool calls yet." : "No other events yet."}</div>}
      {items && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table table-sm">
            <thead>
              {mode === "tools" && <tr><th className="w-48">Date/Time</th><th className="w-40">Tool</th><th className="w-24">Result</th><th>Brief Description</th></tr>}
              {mode === "compactions" && <tr><th className="w-48">Date/Time</th><th title="As the agents' server counts it: the chat history only">Chat history before</th><th title="After, as the agents' server recorded it; ~ marks an estimate">After</th><th>Reduction</th><th>Messages</th><th title="The whole request of the model call before it and after it">Whole context</th></tr>}
              {mode === "events" && <tr><th className="w-48">Date/Time</th><th className="w-40">Agent</th><th className="w-40">Type</th><th>Brief Description</th></tr>}
            </thead>
            <tbody>
              {items.map((e) => (
                <Fragment key={e.id}>
                  <tr className="hover" data-testid={`${testId}-row`} data-type={e.type}>
                    <td className="whitespace-nowrap">{when(e.at)}</td>
                    {mode === "tools" && <><td className="whitespace-nowrap">{e.tool}</td><td><Status s={e.status} /></td><td><button type="button" className="btn btn-xs btn-outline mr-2" data-testid={`${testId}-open`} onClick={() => setOpen(e)}>Open</button><code className="text-xs">{brief(e)}</code></td></>}
                    {mode === "compactions" && <><td>{(e.before ?? 0).toLocaleString()}</td><td>{e.estimated ? "~" : ""}{(e.after ?? 0).toLocaleString()}</td><td>{e.reduction ?? 0} %</td><td>{e.messagesBefore != null ? `${e.messagesBefore} → ${e.messagesAfter}` : "-"}</td><td className="whitespace-nowrap">{requestText(e) || "-"}</td></>}
                    {mode === "events" && <>
                      <td className="whitespace-nowrap"><AgentFace agent={e.agent} size={22} /></td>
                      <td><span className={`badge badge-sm ${e.type === "Compaction" ? "badge-warning" : "badge-ghost"}`}>{e.type}</span>{e.type === "Tool call" && <Status s={e.status} />}</td>
                      <td>{e.type === "Tool call" && <button type="button" className="btn btn-xs btn-outline mr-2" data-testid={`${testId}-open`} onClick={() => setOpen(e)}>Open</button>}<span className="text-xs">{brief(e)}</span></td>
                    </>}
                  </tr>
                  {e.warning && <tr data-testid={`${testId}-warning`}><td colSpan={cols} className="pt-0"><WarningBox e={e} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {items && total > 0 && (
        <div className="flex items-center gap-2 mt-2" data-testid={`${testId}-pager`}>
          <button type="button" className="btn btn-xs btn-outline" data-testid={`${testId}-prev`} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-xs text-base-content/60" data-testid={`${testId}-page`}>Page {page} of {pages} · {total} {total === 1 ? "event" : "events"}</span>
          <button type="button" className="btn btn-xs btn-outline" data-testid={`${testId}-next`} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      {open && <ToolCallModal e={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
