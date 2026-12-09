"use client";

import { useState, type ReactNode } from "react";
import { CHIP, ClearStuckRun, StatusDetail, useLive } from "@/components/agents-debug/AgentsGlance";
import { ModelContextCard, type Debug } from "@/components/agents-debug/AgentDebug";
import { when } from "@/components/agents-debug/common";

/*
 * An agent's page, above its tabs and on its Details tab: what it does right now (a bar), its skills (each one opens its SKILL.md) and
 * tools, each memory file with its text, and the commits that changed them; beside them the model and context window card (the Debug
 * tab's first card).
 */

/** GET /api/agents-lc/<agent> (agentInfo.ts agentDetail). */
export type AgentDetail = {
  key: string; name: string; role: string | null; description: string; chatHref: string; workdir: string; dormant: boolean; created: boolean;
  agentId: string | null; model: string | null; contextWindow: number | null; hasBoard: boolean; kanbanBoards: boolean;
  memory: { path: string; description: string | null; size: number; content: string; system: boolean }[];
  skills: { name: string; description: string; size: number; content: string }[];
  history: { sha: string; message: string; timestamp: string }[];
};

/** The files that say who the agent is come first, then the others by name. */
const FIRST = ["persona.md", "role.md", "human.md", "MEMORY.md"];
const TITLE: Record<string, string> = { "persona.md": "Persona", "role.md": "Role", "human.md": "Human" };
const base = (path: string) => path.split("/").pop() ?? path;
const rank = (path: string) => { const i = FIRST.indexOf(base(path)); return i < 0 ? FIRST.length : i; };
const tokens = (chars: number) => Math.max(1, Math.round(chars / 4));

function Card({ title, note, right, children, file, id }: { title: ReactNode; note?: ReactNode; right?: ReactNode; children: ReactNode; file?: string; id?: string }) {
  return (
    <section id={id} className="border border-base-300 rounded-box" data-testid={file ? "agent-memory-file" : undefined} data-file={file}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2 border-b border-base-300 bg-base-200/40">
        <span><span className="font-semibold" data-testid="agent-card-title">{title}</span>{note && <span className="text-xs text-base-content/60 ml-2">{note}</span>}</span>
        {right && <span className="text-xs text-base-content/60 whitespace-nowrap">{right}</span>}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

const Badges = ({ items }: { items: { name: string; description: string }[] }) => (
  <div className="flex flex-wrap gap-1.5">{items.map((s) => <span key={s.name} className="badge badge-ghost border-base-300 font-medium" data-testid="agent-tool" data-tool={s.name} title={s.description}>{s.name}</span>)}</div>
);

/** The skills, each a button that shows its SKILL.md below them (one at a time; again closes it). */
function Skills({ skills }: { skills: AgentDetail["skills"] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!skills.length) return <span className="text-sm text-base-content/60" id="agent-skills-none">No skills.</span>;
  const s = skills.find((x) => x.name === open);
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {skills.map((x) => (
          <button key={x.name} type="button" data-testid="agent-skill" aria-pressed={open === x.name} title={x.description} data-skill={x.name}
            className={`badge font-medium cursor-pointer ${open === x.name ? "badge-primary" : "badge-ghost border-base-300 hover:border-primary"}`}
            onClick={() => setOpen((now) => (now === x.name ? null : x.name))}>{x.name}</button>
        ))}
      </div>
      {s && (
        <div className="mt-3 border border-base-300 rounded-box" id="agent-skill-open" data-skill={s.name}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-1.5 border-b border-base-300 bg-base-200/40">
            <span><span className="font-semibold">{s.name}</span><span className="text-xs text-base-content/60 ml-2">SKILL.md</span></span>
            <span className="text-xs text-base-content/60 whitespace-nowrap">{s.size.toLocaleString()} chars · ≈ {tokens(s.size).toLocaleString()} tokens · read only
              <button type="button" id="agent-skill-close" className="btn btn-ghost btn-xs ml-2" onClick={() => setOpen(null)}>Close</button></span>
          </div>
          <pre id="agent-skill-text" className="px-3 py-2 text-sm whitespace-pre-wrap break-words font-sans m-0 max-h-[60vh] overflow-auto">{s.content}</pre>
        </div>
      )}
    </>
  );
}

/** What the agent does right now, live every 2 s: calm green when it is free, yellow while it works or waits, red when it is stuck. */
export function AgentStatusBanner({ agent, name }: { agent: string; name: string }) {
  const live = useLive();
  const l = live?.rows.get(agent);
  if (!l) return null;
  if (l.state === "idle") {
    return (
      <div role="status" className="alert alert-success text-lg" id="agent-status" data-state="idle">
        <span className="inline-block w-6 h-6 rounded-full bg-success-content/30 animate-pulse" aria-hidden="true" />
        <span><span aria-hidden="true">🌿 </span>Chill &amp; relaxing ...</span>
      </div>
    );
  }
  if (l.state === "stuck" || l.state === "unknown") {
    return (
      <div role="alert" className={`alert ${l.state === "stuck" ? "alert-error" : ""}`} id="agent-status" data-state={l.state}>
        <span aria-hidden="true">⚠</span>
        <div className="flex-1 min-w-0"><b>{name}: {CHIP[l.state].text}</b>{l.why && <div className="text-sm">{l.why}</div>}</div>
        {l.state === "stuck" && <ClearStuckRun agent={agent} />}
      </div>
    );
  }
  return (
    <div role="status" className="alert alert-warning" id="agent-status" data-state={l.state}>
      <span className="loading loading-spinner loading-md" aria-label="busy" />
      <div className="flex-1 min-w-0"><b>{name}: {CHIP[l.state].text}</b><StatusDetail l={l} now={live?.at ?? 0} /></div>
    </div>
  );
}

/** The Details tab. `d`: the Debug data (skills, tools, the model card), null while it loads or when it could not be read (`debugError`). */
export function AgentDetailsTab({ a, d, debugError, onChanged }: { a: AgentDetail; d: Debug | null; debugError: string; onChanged: () => void }) {
  if (!a.created) return <p id="agent-details-not-created" className="text-sm text-base-content/60">The agent is not created yet: the hub creates it once Letta Code is ready.</p>;
  const loading = debugError ? <span className="text-sm text-error" data-testid="agent-details-debug-error">{debugError}</span> : <span className="loading loading-dots loading-sm" data-testid="agent-details-loading" />;
  const tools = d?.tools?.tools ?? [];
  const files = [...a.memory].sort((x, y) => rank(x.path) - rank(y.path) || x.path.localeCompare(y.path));
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
        <Card id="agent-skills" title={`Skills (${a.skills.length})`} note="open one to read it"><Skills skills={a.skills} /></Card>
        <Card id="agent-tools" title={`Tools${d?.tools ? ` (${tools.length})` : ""}`} note={d?.tools ? `from its request of ${when(d.tools.at)}` : undefined}>
          {!d ? loading : d.tools ? <Badges items={tools} /> : (
            <span className="text-sm text-base-content/60" id="agent-tools-none">
              {d.usageLog === false ? "Not shown: the key-proxy's usage log is not reachable." : `Not shown yet: an agent's tools are read from its last request to the model. They appear after ${a.name}'s next turn.`}
            </span>
          )}
        </Card>
        <hr className="border-base-300 my-2" />
        <div id="agent-memory-files" className="flex flex-col gap-4">
          {files.map((f) => (
            <Card key={f.path} file={f.path} title={TITLE[base(f.path)] ?? f.path} note={f.description}
              right={`${f.size.toLocaleString()} chars · ≈ ${tokens(f.size).toLocaleString()} tokens · read only`}>
              <pre className="text-sm whitespace-pre-wrap break-words font-sans m-0" data-testid="agent-memory-file-text">{f.content}</pre>
            </Card>
          ))}
        </div>
        <Card id="agent-memory-history" title={`Memory history (${a.history.length})`}>
          {a.history.length ? (
            <ul className="divide-y divide-base-300 text-sm">
              {a.history.map((c) => (
                <li key={c.sha} className="flex justify-between gap-3 py-1.5" data-testid="agent-memory-commit" data-sha={c.sha}>
                  <span className="min-w-0 break-words" data-testid="agent-memory-commit-message">{c.message}</span>
                  <span className="text-xs text-base-content/60 whitespace-nowrap">{when(c.timestamp)} · {c.sha.slice(0, 7)}</span>
                </li>
              ))}
            </ul>
          ) : <span className="text-sm text-base-content/60" id="agent-memory-history-none">No commits yet.</span>}
        </Card>
      </div>
      <div className="min-w-0">{d ? <ModelContextCard d={d} onChanged={onChanged} /> : loading}</div>
    </div>
  );
}
