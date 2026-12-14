"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentFace, Sure, ago, dur, getJson, postJson, short, when } from "./common";
import RestartLettaCode from "./RestartLettaCode";

/*
 * "All Agents: Live Status, Model and Context": one row per agent, all six (dormant Pythia too). The status is live (every 2 s,
 * /api/agents-debug/live): working, waiting, stuck or idle, what it does now or its last action; the rest every 5 s
 * (/api/agents-debug): model and thinking level, the context of its last model call against its Auto Compact point, its newborn
 * context, compactions, tool calls and failures, its last run. The agent's name opens its page's Debug tab; a stuck agent has Clear stuck run.
 */
export type GlanceRow = {
  key: string; name: string; dormant: boolean; created: boolean | null; agentId: string | null; model: string | null;
  thinking: { set: string | null; levels: string[] } | null; busy: string | null; lastRun: string | number | null;
  ctx: null | { used: number; window: number | null; threshold: number | null; pct: number | null; at: number; fromCompaction: boolean };
  newborn: null | { tokens: number; parts: { system: number; memory: number; skills: number; tools: number }; measured: { tokens: number; at: number; model: string | null } | null };
  autoCompact: { threshold: number | null; reserve: number; source: "own" | "model" | "global" | "off" | null; modelWindow: number | null };
  compactions: number; lastCompaction: number | null; toolCalls: number; failed: number; lastToolCall: number | null;
};
type Step = { tool: string; what: string; status: string; at: number };
/** Where an agent's Auto Compact point comes from (autoCompact.ts). */
export const SOURCE: Record<string, string> = { own: "its own value", model: "its model's default: it costs more for long requests", global: "the global value", off: "off: the model's full window" };
export type Live = { key: string; state: "idle" | "working" | "waiting" | "stuck" | "unknown"; doing: string | null; loop: string | null; since: number | null; now: Step | null; last: Step | null; queued: number; why: string | null; room?: { kind: "call" | "meeting"; title: string; room: string } | null };

export const CHIP: Record<Live["state"], { cls: string; text: string; edge: string }> = {
  working: { cls: "badge-warning", text: "Working", edge: "border-l-warning" }, waiting: { cls: "badge-info", text: "Waiting for you", edge: "border-l-info" },
  stuck: { cls: "badge-error", text: "Stuck", edge: "border-l-error" }, idle: { cls: "badge-success", text: "Idle", edge: "border-l-transparent" }, unknown: { cls: "badge-ghost", text: "Unknown", edge: "border-l-transparent" },
};

/** Live state of all agents every 2 s (while the tab is visible). */
export function useLive(active = true) {
  const [live, setLive] = useState<{ rows: Map<string, Live>; at: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      getJson<{ rows: Live[] }>("/api/agents-debug/live").then((j) => { if (!stop) setLive({ rows: new Map(j.rows.map((l) => [l.key, l])), at: Date.now() }); }).catch(() => { /* the column falls back to the table's own busy */ });
    };
    load();
    const t = setInterval(load, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [active]);
  return live;
}

function StatusBadge({ r, l }: { r: GlanceRow; l: Live | undefined }) {
  if (!l) return <span data-testid="glance-status">{r.busy ? <span className="badge badge-sm badge-warning" title={r.busy}>Busy</span> : <span className="badge badge-sm badge-success">Idle</span>}</span>;
  const chip = CHIP[l.state] ?? CHIP.unknown;
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="glance-status" data-state={l.state} title="Live, every 2 s">
      <span className={`badge badge-sm ${chip.cls}`}>{chip.text}</span>
      {l.since !== null && l.state !== "idle" && <span className="text-xs text-base-content/60" data-testid="glance-since">{dur(l.since)}</span>}
      {l.queued > 0 && <span className="badge badge-sm badge-outline" data-testid="glance-queued">queue {l.queued}</span>}
    </span>
  );
}

/** The call or meeting the agent is in now: a meeting's name links to it on the Meetings tab. */
const InRoom = ({ r }: { r: NonNullable<Live["room"]> }) => (
  <div className="text-xs mt-1 truncate max-w-56" data-testid="glance-room" data-kind={r.kind}>
    {r.kind === "meeting" ? <>👥 in a meeting: <a className="link" data-testid="glance-room-link" href={`/agents?meeting=${encodeURIComponent(r.room)}`}>{r.title}</a></> : <>📞 in a call</>}
  </div>
);

/** Under the name: what it does now, why it is stuck, or its last action; the call or meeting it is in. */
export function StatusDetail({ l, now }: { l: Live | undefined; now: number }) {
  if (!l) return null;
  return <>{l.room && <InRoom r={l.room} />}<Detail l={l} now={now} /></>;
}

function Detail({ l, now }: { l: Live; now: number }) {
  if (l.state === "stuck" || l.state === "unknown") return <div className="text-xs text-error mt-1" data-testid="glance-doing">{l.why}</div>;
  const doing = l.now ? `${l.now.tool}: ${l.now.what}` : l.loop && l.state !== "idle" ? l.loop : null;
  if (l.state !== "idle") return (
    <div className="text-xs mt-1 break-words" data-testid="glance-doing">
      {l.doing && <span className="text-base-content/60">{l.doing}{doing ? " · " : ""}</span>}
      {doing && <code>{doing}</code>}
      {l.now && <span className="text-base-content/60"> · {dur(now - l.now.at)}</span>}
      {!l.doing && !doing && <span className="text-base-content/60">working</span>}
    </div>
  );
  return l.last ? <div className="text-xs text-base-content/60 mt-1 truncate max-w-56" title={`${l.last.tool} ${l.last.what}`} data-testid="glance-last-action">last action {dur(now - l.last.at)} ago: {l.last.tool} <code>{l.last.what}</code> {l.last.status === "error" ? "✗" : "✓"}</div> : null;
}

const bar = (pct: number, cls: string, title: string, testid: string) => <progress className={`progress ${cls} w-full h-1.5`} value={Math.max(2, pct)} max={100} title={title} data-testid={testid} />;

function Newborn({ nb, limit, main }: { nb: NonNullable<GlanceRow["newborn"]>; limit: number | null; main: boolean }) {
  const k = (n: number) => Math.round(n / 100), K = (t: number) => `${(t / 10).toFixed(1)}K`;
  const parts = [["system prompt", k(nb.parts.system)], ["memory", k(nb.parts.memory)], ["skills", k(nb.parts.skills)], ["tools", k(nb.parts.tools)]] as const;
  const sum = parts.reduce((s, [, t]) => s + t, 0), estimate = sum * 100;
  const m = nb.measured, tokens = m ? m.tokens : estimate, pct = limit ? Math.min(100, Math.round((tokens / limit) * 100)) : null;
  const title = `${m ? `Measured: what the model counted for the first request after the last fresh start (${when(m.at)}, ${m.model ?? "model"}). ` : ""}Estimate: rebuilt from the parts, characters ÷ 4. System prompt = the built-in one; memory = the memory files; skills = ours and the built-in ones; tools = the tool definitions.`;
  return (
    <div className={main ? "" : "mt-2"} title={title} data-testid="glance-newborn">
      <div className="text-xs">{m ? "" : "≈"}{short(tokens)}{m ? <span className="text-base-content/60"> measured</span> : null}{limit ? <> of {short(limit)} <span className="text-base-content/60">({pct} %)</span></> : null}</div>
      {limit ? bar(pct ?? 0, "progress-neutral", title, "glance-newborn-bar") : null}
      <div className="text-xs font-bold mt-1" data-testid="glance-newborn-math">Newborn {m ? "estimate " : ""}({K(sum)}): {parts.map(([n, t]) => `${n} (${K(t)})`).join(" + ")}</div>
      {m && <div className="text-xs text-base-content/60" data-testid="glance-newborn-measured">measured {short(m.tokens)} at the last fresh start ({when(m.at)})</div>}
      {limit ? <div className="text-xs text-base-content/60">leaves {short(Math.max(0, limit - tokens))} for the conversation</div> : null}
    </div>
  );
}

/** Clear stuck run for one agent: aborts the run Letta Code still counts as active, then asks again; still stuck, it offers Restart Letta Code. */
export function ClearStuckRun({ agent }: { agent: string }) {
  const [step, setStep] = useState<"idle" | "sure" | "working" | "freed" | "still">("idle");
  const [still, setStill] = useState<{ why: string | null; working: string[] } | null>(null);
  const [err, setErr] = useState("");
  const run = async () => {
    setStep("working"); setErr("");
    try {
      const r = await postJson<{ stuck: boolean; why: string | null; working: string[] }>(`/api/agents-debug/${encodeURIComponent(agent)}/unstick`, {});
      if (r.stuck) { setStill({ why: r.why, working: r.working }); setStep("still"); } else setStep("freed");
    } catch (e) { setErr((e as Error).message); setStep("idle"); }
  };
  return (
    <div className="mt-1 text-xs flex flex-wrap items-center gap-2" data-testid="clear-stuck">
      {step === "idle" && <button type="button" className="btn btn-xs btn-error btn-outline" data-testid="clear-stuck-run" onClick={() => setStep("sure")}>Clear stuck run</button>}
      {step === "sure" && <Sure testId="clear-stuck-sure" onYes={run} onNo={() => setStep("idle")} />}
      {step === "working" && <span className="inline-flex items-center gap-1" data-testid="clear-stuck-working"><span className="loading loading-spinner loading-xs" />Clearing …</span>}
      {step === "freed" && <span className="text-success" data-testid="clear-stuck-freed">The run is cleared.</span>}
      {step === "still" && <span className="text-error" data-testid="clear-stuck-still">Still stuck{still?.why ? ` (${still.why})` : ""}. Restart the agents&apos; server: <RestartLettaCode busyNames={still?.working.length ? still.working : undefined} /></span>}
      {err && <span className="text-error" data-testid="clear-stuck-error">{err}</span>}
    </div>
  );
}

export default function AgentsGlance({ active = true }: { active?: boolean }) {
  const [rows, setRows] = useState<GlanceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useLive(active);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const load = () => getJson<{ agents: GlanceRow[] }>("/api/agents-debug").then((j) => { if (!stop) { setRows(j.agents); setError(null); } }).catch((e) => { if (!stop) setError(e.message); });
    load();
    const t = setInterval(load, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [active]);
  const count = (s: Live["state"]) => (live ? [...live.rows.values()].filter((l) => l.state === s).length : 0);
  return (
    <div data-testid="glance" className="mb-4">
      {error && <div className="alert alert-error text-sm" data-testid="glance-error">{error}</div>}
      {!rows && !error && <div className="text-base-content/60 text-sm" data-testid="glance-loading">Loading …</div>}
      {rows && live && (
        <div className="flex flex-wrap gap-2 mb-3 items-center" data-testid="glance-summary">
          {(["working", "waiting", "stuck", "idle"] as const).filter((s) => count(s) > 0 || s === "working" || s === "idle").map((s) => <span key={s} className={`badge ${CHIP[s].cls}`}>{count(s)} {CHIP[s].text.toLowerCase()}</span>)}
          <span className="text-xs text-base-content/60 ml-1">status live, every 2 s</span>
        </div>
      )}
      {rows && (
        <div className="overflow-x-auto">
          <table className="table table-sm">
            <thead><tr><th className="w-60" title="Live, every 2 s">Agent</th><th>Model</th><th className="min-w-60" title="Tokens of its last model call (actual) and what a newborn agent carries, against the point where the agents' server compacts">Context</th><th title="Tool calls in the stored history, and how many reported an error">Tool calls</th><th>Last run</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const l = live?.rows.get(r.key);
                const limit = r.ctx?.threshold ?? r.autoCompact.threshold ?? r.ctx?.window ?? null;
                const pct = r.ctx?.pct ?? 0;
                return (
                  <tr key={r.key} data-testid="glance-row" data-agent={r.key} className={`border-l-4 ${CHIP[l?.state ?? "idle"].edge}`}>
                    <td className="align-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/agents/${r.key}?tab=debug`} className="link link-hover" title={`Open ${r.name}'s Debug tab`} data-testid="glance-debug-link"><AgentFace agent={r.key} /></Link>
                        <StatusBadge r={r} l={l} />
                        {r.dormant && <span className="badge badge-sm badge-ghost" title="Only /chat2pythia, typed by the user, reaches her">dormant</span>}
                      </div>
                      {r.created === false && <div className="text-xs text-base-content/60 mt-1">not created yet: the sync creates it</div>}
                      <StatusDetail l={l} now={live?.at ?? 0} />
                      {l?.state === "stuck" && <ClearStuckRun agent={r.key} />}
                    </td>
                    <td className="text-xs align-top">
                      {r.model?.includes("/") ? r.model.slice(0, r.model.indexOf("/") + 1) : null}<b data-testid="glance-model">{r.model ? r.model.slice(r.model.indexOf("/") + 1) : "-"}</b>
                      {r.thinking && <div className="text-base-content/60 mt-1" data-testid="glance-thinking">Thinking: <b>{r.thinking.set ?? (r.thinking.levels.length ? "the model's default" : "none")}</b>{r.thinking.levels.length ? <> · offers {r.thinking.levels.join(", ")}</> : " · no level to choose for this model"}</div>}
                    </td>
                    <td className="align-top">
                      {r.ctx && r.ctx.used > 0 && limit ? <div data-testid="glance-actual">
                        <div className="text-xs">{short(r.ctx.used)} of {short(limit)} <span className="text-base-content/60">({pct} %)</span></div>
                        {bar(pct, pct >= 90 ? "progress-error" : "progress-primary", `${pct} % of the Auto Compact point`, "glance-actual-bar")}
                        <div className="text-xs font-bold mt-1" title={`measured ${when(r.ctx.at)}`}>Actual: {r.ctx.fromCompaction ? "after its last compaction" : "its last model call"}<span className="font-normal text-base-content/60"> · {ago(r.ctx.at)}</span></div>
                      </div> : !r.newborn ? <span className="text-xs text-base-content/60">no request yet</span> : null}
                      {r.newborn && <Newborn nb={r.newborn} limit={limit} main={!(r.ctx && r.ctx.used > 0 && limit)} />}
                      <div className="text-xs mt-1" data-testid="glance-autocompact" data-source={r.autoCompact.source ?? ""} title="Set on Team & AI Settings, AI Providers, Auto Compact (Context), or with /autocompact in a chat">Auto Compact: {r.autoCompact.threshold ? <>at {short(r.autoCompact.threshold)} <span className="text-base-content/60">({SOURCE[r.autoCompact.source ?? ""] ?? "window − compaction reserve"}{r.autoCompact.modelWindow ? ` · model window ${short(r.autoCompact.modelWindow)}` : ""})</span></> : "window not known"}</div>
                      <div className="text-xs" data-testid="glance-compactions">Compactions: {r.compactions}{r.lastCompaction ? <span className="text-base-content/60"> · last {ago(r.lastCompaction)}</span> : null}</div>
                    </td>
                    <td className="text-xs whitespace-nowrap align-top" title={r.lastToolCall ? `last: ${when(r.lastToolCall)}` : ""} data-testid="glance-tools">{r.toolCalls}{r.failed ? <span className="badge badge-sm badge-error ml-2">{r.failed} failed</span> : null}</td>
                    <td className="text-xs whitespace-nowrap align-top" data-testid="glance-last-run" title={when(r.lastRun)}>{ago(r.lastRun)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
