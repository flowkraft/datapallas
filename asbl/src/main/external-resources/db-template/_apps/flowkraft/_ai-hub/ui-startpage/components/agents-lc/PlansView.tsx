"use client";

import { useEffect, useMemo, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { LOBBY_GROUP, changedLabel, groupName, planHits, type PlanRow } from "@/lib/hub-window/planView";
import { openPlan } from "@/lib/hub-window/windowStore";

/*
 * The Plans view of The Team (/agents): the plans of the shared lobby first, then one group per agent's office (GET /api/agent-plans), the
 * offices of the agents the chips select; searched (the file, the title, the agent) and paged here. A click opens the plan on the Agora
 * window's Plans tab: there is one plan screen.
 */
const PAGE = 10;
const nameOf = (k: string) => CHAT_AGENTS[k]?.name ?? k.charAt(0).toUpperCase() + k.slice(1);

export function PlansView({ agents }: { agents: string[] }) {
  const [rows, setRows] = useState<PlanRow[]>();
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/agent-plans", { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!live) return; if (!r.ok) setErr(j.error || `the Agora answered ${r.status}`); else { setErr(""); setRows(j.rows ?? []); } })
      .catch(() => { if (live) setErr("Could not reach the Agora."); });
    const first = setTimeout(load, 0), t = setInterval(load, 30000);
    return () => { live = false; clearTimeout(first); clearInterval(t); };
  }, []);

  const hits = useMemo(() => planHits((rows ?? []).filter((r) => r.group === LOBBY_GROUP || (r.agent && agents.includes(r.agent))), q, nameOf), [rows, agents, q]);
  const pages = Math.max(1, Math.ceil(hits.length / PAGE)), at = Math.min(page, pages - 1);
  const slice = hits.slice(at * PAGE, at * PAGE + PAGE);

  return (
    <div className="flex flex-col gap-3" id="team-plans" data-testid="team-plans">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className="input input-bordered input-sm w-72" placeholder="Search the plans" value={q} aria-label="Search the plans (file, title, agent)" id="team-plans-search"
          onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        <span className="text-sm opacity-60" data-testid="team-plans-total">{rows ? `${hits.length} plan${hits.length === 1 ? "" : "s"}` : "Looking for the plans…"}</span>
      </div>
      {err && <div className="alert alert-error text-sm" role="alert" data-testid="team-plans-error">Could not read the plans: {err}</div>}
      {rows && !hits.length && <div className="text-sm opacity-60 py-4" data-testid="team-plans-none">{q.trim() ? "No plan matches." : "No plan yet: the agents write them in the shared lobby or in their office."}</div>}
      {slice.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table table-sm">
            <thead><tr><th>Plan</th><th>Where</th><th>In charge</th><th>TODOs done</th><th>Changed</th></tr></thead>
            <tbody>
              {slice.map((r, i) => {
                const Avatar = CHAT_AGENTS[r.writer]?.Avatar, groupStarts = i === 0 || slice[i - 1].group !== r.group;
                return (
                  <tr key={r.path} className={`hover cursor-pointer ${groupStarts && i ? "border-t-2 border-base-300" : ""}`} data-testid="team-plan" data-path={r.path}
                    title={`${r.shown}\nOpens it on the Agora window's Plans tab`} onClick={() => openPlan(r.path)}>
                    <td><button type="button" className="link link-hover text-left font-medium" data-testid="team-plan-open" onClick={(e) => { e.stopPropagation(); openPlan(r.path); }}>{r.title}</button><div className="text-xs opacity-60 font-mono">{r.shown}</div></td>
                    <td className="whitespace-nowrap" data-testid="team-plan-where">{groupName(r.group, nameOf)}</td>
                    <td data-testid="team-plan-writer" data-agent={r.writer}><span className="flex items-center gap-2 whitespace-nowrap">{Avatar && <Avatar size={22} />}{nameOf(r.writer)}</span></td>
                    <td data-testid="team-plan-done" data-done={r.done} data-total={r.total}>{r.done}/{r.total}</td>
                    <td className="whitespace-nowrap">{changedLabel(r.modified)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center gap-2" data-testid="team-plans-pages">
          <button type="button" className="btn btn-outline btn-xs" data-testid="team-plans-prev" disabled={at <= 0} onClick={() => setPage(at - 1)} aria-label="The page before">‹</button>
          <span className="text-sm opacity-60" data-testid="team-plans-page">Page {at + 1} of {pages}</span>
          <button type="button" className="btn btn-outline btn-xs" data-testid="team-plans-next" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="The next page">›</button>
        </div>
      )}
    </div>
  );
}
