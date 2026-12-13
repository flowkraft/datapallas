"use client";

import { useCallback, useEffect, useState } from "react";
import { AgentFace, Modal, getJson, nameOf, postJson } from "./common";

/*
 * Manage Skills: which agent (all six) has which skill of the hub's .skills folder. A click on a circle wishes a change (give,
 * take away, refresh); the changes are reviewed, then applied one agent after the other. An agent that works now is not changed.
 */
type State = "ok" | "stale" | "missing" | "extra" | "none";
type Cell = { state: State; wanted: boolean; stored: boolean; differ: number; files: number };
type Data = { agents: { key: string; agentId: string | null; error?: string }[]; skills: { name: string; description: string }[]; cells: Record<string, Record<string, Cell>> };
type Op = "add" | "remove" | "sync";
type Result = { skill: string; op: Op; written: number; removed: number; error?: string };

const LOOK: Record<State, { cls: string; glyph: string; word: string; help: string }> = {
  ok: { cls: "bg-success text-success-content border-success", glyph: "✓", word: "has it", help: "has it, and its copy is the shipped one" },
  stale: { cls: "bg-warning text-warning-content border-warning", glyph: "↻", word: "has a different copy", help: "has it, but its copy differs from the shipped one (an older one, or one the agent changed itself): a refresh replaces it with the shipped one" },
  missing: { cls: "bg-base-100 text-error border-error border-dashed", glyph: "!", word: "should have it", help: "it should have it, but it is not in its memory yet: refresh it" },
  extra: { cls: "bg-neutral text-neutral-content border-neutral", glyph: "✓", word: "has it (own)", help: "has it, though it should not (an old skill, or one it made itself)" },
  none: { cls: "bg-base-100 text-base-content/30 border-base-300", glyph: "", word: "does not have it", help: "does not have it" },
};
const OPLOOK: Record<Op, { cls: string; glyph: string; word: string }> = {
  add: { cls: "bg-primary text-primary-content border-primary", glyph: "+", word: "will be given" },
  remove: { cls: "bg-error text-error-content border-error", glyph: "−", word: "will be taken away" },
  sync: { cls: "bg-base-100 text-primary border-primary", glyph: "↻", word: "will be refreshed" },
};
const k2 = (a: string, s: string) => `${a}|${s}`;
const opText = (c: { skill: string; op: Op }) => `${c.op === "add" ? "give" : c.op === "remove" ? "take away" : "refresh"} ${c.skill}`;

export default function SkillsMap({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, Op>>({});
  const [phase, setPhase] = useState<"map" | "review" | "run" | "done">("map");
  const [working, setWorking] = useState<Record<string, boolean>>({});
  const [outcome, setOutcome] = useState<Record<string, { state: "wait" | "now" | "done" | "error"; results?: Result[]; error?: string }>>({});
  const [scanning, setScanning] = useState(false);

  const load = useCallback(async () => {
    setError(null); setScanning(true);
    try { setData(await getJson<Data>("/api/agents-debug/skills")); } catch (e) { setError((e as Error).message); }
    setScanning(false);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    let live = true;
    const tick = () => getJson<{ rows: { key: string; state: string }[] }>("/api/agents-debug/live").then((j) => { if (live) setWorking(Object.fromEntries(j.rows.map((r) => [r.key, r.state === "working" || r.state === "waiting"]))); }).catch(() => {});
    tick();
    const t = setInterval(tick, 5000);
    return () => { live = false; clearInterval(t); };
  }, []);

  const cellOf = (a: string, s: string) => data?.cells[a]?.[s];
  const click = (a: string, s: string) => {
    const c = cellOf(a, s);
    if (!c) return;
    const cur = pending[k2(a, s)];
    const next: Op | undefined = c.state === "none" ? (cur ? undefined : "add") : c.state === "ok" || c.state === "extra" ? (cur ? undefined : "remove") : cur === undefined ? "sync" : cur === "sync" ? "remove" : undefined;
    setPending((p) => { const n = { ...p }; if (next) n[k2(a, s)] = next; else delete n[k2(a, s)]; return n; });
  };
  const agents = data?.agents ?? [];
  const skills = data?.skills ?? [];
  const notAsShipped = agents.flatMap((a) => skills.filter((s) => ["stale", "missing"].includes(cellOf(a.key, s.name)?.state ?? "")).map((s) => [a.key, s.name] as [string, string]));
  const refreshAll = () => setPending((p) => { const n = { ...p }; for (const [a, s] of notAsShipped) n[k2(a, s)] = "sync"; return n; });
  const changes = Object.entries(pending).map(([k, op]) => { const [agent, skill] = k.split("|"); return { agent, skill, op }; });
  const count = (op: Op) => changes.filter((c) => c.op === op).length;
  const involved = agents.map((a) => a.key).filter((k) => changes.some((c) => c.agent === k));
  const busy = involved.filter((k) => working[k]);

  const apply = async () => {
    setPhase("run");
    const out: typeof outcome = Object.fromEntries(involved.map((k) => [k, { state: "wait" as const }]));
    setOutcome({ ...out });
    for (const k of involved) {
      out[k] = { state: "now" }; setOutcome({ ...out });
      try {
        const j = await postJson<{ results: Result[] }>("/api/agents-debug/skills", { agent: k, apply: true, changes: changes.filter((c) => c.agent === k).map(({ skill, op }) => ({ skill, op })) });
        out[k] = { state: j.results.some((r) => r.error) ? "error" : "done", results: j.results };
      } catch (e) { out[k] = { state: "error", error: (e as Error).message }; }
      setOutcome({ ...out });
    }
    setPhase("done");
  };
  const again = async () => { setPending({}); setOutcome({}); setPhase("map"); setData(null); await load(); };

  const circle = (a: string, s: string) => {
    const c = cellOf(a, s)!;
    const op = pending[k2(a, s)];
    const look = LOOK[c.state];
    const disabled = (c.state === "none" && !c.files) || phase !== "map";
    const label = `${nameOf(a)}: ${s}: ${look.word}${op ? `, ${OPLOOK[op].word}` : ""}`;
    return (
      <button type="button" disabled={disabled} onClick={() => click(a, s)} aria-label={label} title={`${label}. ${look.help}`}
        data-testid={`skill-cell-${a}-${s}`} data-state={c.state} data-pending={op ?? ""}
        className={`w-8 h-8 rounded-full border-2 font-bold ${op ? OPLOOK[op].cls : look.cls} ${op ? "ring ring-primary/30" : ""} ${disabled && phase === "map" ? "opacity-40" : ""}`}>
        {op ? OPLOOK[op].glyph : look.glyph}
      </button>
    );
  };

  const footer = (
    <div className="flex items-center justify-between gap-2 w-full">
      <span className="text-xs text-base-content/60" data-testid="skills-pending">{phase === "map" && (changes.length ? <><b>{changes.length}</b> change(s) waiting: {count("add")} to give, {count("remove")} to take away, {count("sync")} to refresh <button type="button" className="link" data-testid="skills-clear" onClick={() => setPending({})}>clear</button></> : "Click a circle to wish a change.")}</span>
      <span className="flex gap-2">
        {phase === "map" && <button type="button" className="btn btn-sm btn-primary" disabled={!changes.length} data-testid="skills-review-button" onClick={() => setPhase("review")}>Review {changes.length || ""} change(s)</button>}
        {phase === "review" && <><button type="button" className="btn btn-sm btn-primary" disabled={busy.length > 0} data-testid="skills-apply" onClick={apply}>Apply</button><button type="button" className="btn btn-sm btn-ghost" data-testid="skills-back" onClick={() => setPhase("map")}>Back</button></>}
        {phase === "done" && <button type="button" className="btn btn-sm btn-outline" data-testid="skills-back-to-map" onClick={again}>Back to the map</button>}
        <button type="button" className="btn btn-sm btn-ghost" disabled={phase === "run"} data-testid="skills-close" onClick={onClose}>Close</button>
      </span>
    </div>
  );

  return (
    <Modal testId="skills-modal" wide busy={phase === "run"} onClose={onClose} footer={footer}
      title={<><span>Manage Skills</span>{phase === "map" && <button type="button" className="btn btn-xs btn-outline ml-3" data-testid="skills-rescan" onClick={load} disabled={scanning}>{scanning ? "Rescanning…" : "Rescan"}</button>}</>}>
      {error && <div className="alert alert-error text-xs mb-2" data-testid="skills-error">{error}</div>}
      {!data && !error && <div className="text-base-content/60" data-testid="skills-loading"><span className="loading loading-spinner loading-xs mr-2" />Reading the agents and the hub&apos;s skills…</div>}
      {data && phase === "map" && (
        <>
          <p className="text-xs text-base-content/60 mb-2">Which agent has which skill. Click a circle to change it, then review and apply: a skill given is written into the agent&apos;s memory, one taken away is deleted from it, a refresh replaces the agent&apos;s copy with the shipped one. The skills are written once, when an agent is created, so a copy the agent changed stays until it is refreshed here. The choices stay across a sync or a memory reset.</p>
          <div className="flex flex-wrap gap-3 text-xs mb-3" data-testid="skills-legend">
            {(["ok", "stale", "missing", "extra", "none"] as State[]).map((s) => <span key={s} className="inline-flex items-center gap-1"><span className={`w-4 h-4 rounded-full border-2 text-[10px] leading-3 text-center ${LOOK[s].cls}`}>{LOOK[s].glyph}</span>{LOOK[s].word}</span>)}
            {notAsShipped.length > 0 && <button type="button" className="btn btn-xs btn-outline btn-primary" data-testid="skills-refresh-all" onClick={refreshAll}>↻ Refresh all {notAsShipped.length} to the shipped copy</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="table table-sm" data-testid="skills-grid">
              <thead>
                <tr>
                  <th className="min-w-56">{skills.length} skills</th>
                  {agents.map((a) => (
                    <th key={a.key} className="text-center" title={a.error ?? ""} data-testid={`skills-col-${a.key}`}>
                      <div className="flex flex-col items-center gap-1"><AgentFace agent={a.key} size={30} withName={false} /><span className="text-xs">{nameOf(a.key)}</span>
                        {working[a.key] ? <span className="badge badge-xs badge-warning" data-testid="skills-col-working">working</span> : a.error ? <span className="badge badge-xs badge-error" data-testid="skills-col-unreachable">unreachable</span> : null}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {skills.map((s) => (
                  <tr key={s.name} data-testid={`skills-row-${s.name}`}>
                    <td><div className="font-semibold">{s.name}</div>{s.description && <div className="text-xs text-base-content/60 truncate max-w-72" title={s.description}>{s.description}</div>}</td>
                    {agents.map((a) => <td key={a.key} className="text-center">{cellOf(a.key, s.name) ? circle(a.key, s.name) : null}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {phase === "review" && (
        <div data-testid="skills-review">
          <div className="mb-2"><b>{changes.length}</b> change(s) for {involved.length} agent(s):</div>
          <ul className="list-disc ml-5 mb-2">{involved.map((k) => <li key={k} data-testid="skills-review-agent" data-agent={k}><b>{nameOf(k)}</b>{working[k] && <span className="badge badge-sm badge-warning ml-2">working now</span>}: {changes.filter((c) => c.agent === k).map(opText).join(", ")}</li>)}</ul>
          <div className="text-xs text-base-content/60">The agent sees the change from its next turn. Nothing else in its memory is touched.</div>
          {busy.length > 0 && <div className="text-error font-semibold text-xs mt-2" data-testid="skills-busy">{busy.map(nameOf).join(", ")} {busy.length === 1 ? "is" : "are"} working right now. Wait until idle: this window checks every 5 seconds.</div>}
        </div>
      )}
      {(phase === "run" || phase === "done") && (
        <div data-testid="skills-progress">
          {phase === "run" && <div className="font-semibold mb-2">Applying the changes, one agent after the other. Please keep this window open.</div>}
          <ul>{involved.map((k) => { const o = outcome[k] ?? { state: "wait" as const }; return (
            <li key={k} className="mb-1" data-testid="skills-progress-agent" data-agent={k} data-state={o.state}>{o.state === "done" ? "✓ " : o.state === "error" ? "✗ " : o.state === "now" ? <span className="loading loading-spinner loading-xs mr-1" /> : "· "}<b>{nameOf(k)}</b>: {o.state === "wait" ? "waiting" : o.state === "now" ? "working…" : o.error ? <span className="text-error">{o.error}</span> : null}
              {o.results && <ul className="text-xs ml-5">{o.results.map((r) => <li key={r.skill}>{opText(r)}: {r.error ? <span className="text-error">{r.error}</span> : r.op === "remove" ? `${r.removed} file(s) deleted` : r.written ? `${r.written} file(s) written` : "already up to date"}</li>)}</ul>}
            </li>); })}</ul>
          {phase === "done" && <div className="mt-3 font-semibold" data-testid="skills-done">{involved.some((k) => outcome[k]?.state === "error") ? "Finished, but not everything worked (red lines). The rest is done." : `Done for ${involved.length} agent(s).`}</div>}
        </div>
      )}
    </Modal>
  );
}
