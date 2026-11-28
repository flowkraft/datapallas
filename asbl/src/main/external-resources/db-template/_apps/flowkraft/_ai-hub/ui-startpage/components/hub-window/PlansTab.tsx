"use client";

import { useEffect, useMemo, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import type { Boards } from "@/lib/agent-board/boardTypes";
import { cardsByTodo, changedLabel, groupName, planLines, planToShow, type PlanLine, type PlanRow } from "@/lib/hub-window/planView";
import { showPlan } from "@/lib/hub-window/windowStore";
import { PlanPane, type PlanPaneKeys } from "./PlanPane";

/*
 * The Plans tab of the AI Hub window: the plans (GET /api/agent-plans: the shared lobby's first, then each agent's office) to read, edit and
 * have implemented. At the left the tree: the search box (the file, the title, the agent), each group (the lobby, an office
 * with its agent's avatar) with how many plans, folded or opened by a click, and its plans, 12 lines a page. At the right the plan itself
 * (PlanPane). At first the plan asked for (a board card's tag, the Plans view of /agents), else the one the user worked on last, else the
 * newest; a plan picked here is worked on (the next time the tab opens on it). The chat box of the tab is the plan's agent's.
 */
const PAGE = 12;
const nameOf = (k: string) => CHAT_AGENTS[k]?.name ?? k.charAt(0).toUpperCase() + k.slice(1);
const worked = (path: string) => fetch("/api/agent-plans/file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, action: "worked" }) }).catch(() => null);

export function PlansTab({ asked, shownPath, reload, active, boards, keysRef, onView, onImplement }: {
  asked: { path: string; todo?: number; ask?: number } | null; shownPath?: string; reload: number; active: boolean; boards: Boards | null; keysRef: PlanPaneKeys;
  onView: (v: { path: string; slide?: { n: number; of: number; text: string } } | null) => void; onImplement: (agent: string, path: string, open: number) => void;
}) {
  const [rows, setRows] = useState<PlanRow[]>();
  const [last, setLast] = useState<string>();
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [folded, setFolded] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [list, setList] = useState(0); // read the list again (a plan gone)

  useEffect(() => {
    let live = true;
    fetch("/api/agent-plans", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) { setErr(j.error || `the AI Hub answered ${r.status}`); return; }
        setErr(""); setRows(j.rows ?? []); setLast(j.last);
      })
      .catch(() => { if (live) setErr("Could not reach the AI Hub."); });
    return () => { live = false; };
  }, [reload, list]);

  const plan = useMemo(() => (rows ? planToShow(rows, { asked: asked?.path, shown: shownPath, last }) : undefined), [rows, asked?.path, shownPath, last]);
  // the plan shown and its agent, for the window (its chat box, the "looking at" block)
  useEffect(() => { if (plan) showPlan(plan.path, plan.writer); }, [plan]);
  useEffect(() => { if (!plan) onView(null); }, [plan, onView]);

  const lines = useMemo(() => planLines(rows ?? [], q, folded, nameOf), [rows, q, folded]);
  const pages = Math.max(1, Math.ceil(lines.length / PAGE));
  const shownAt = lines.findIndex((l) => l.kind === "plan" && l.row.path === plan?.path);
  // the page of the plan shown, when it changes (adjusted while rendering)
  const [pageOf, setPageOf] = useState<string | undefined>(undefined);
  if (plan?.path !== pageOf && shownAt >= 0) { setPageOf(plan?.path); setPage(Math.floor(shownAt / PAGE)); }
  const at = Math.min(page, pages - 1);
  const slice = lines.slice(at * PAGE, at * PAGE + PAGE);
  const lead = slice[0]?.kind === "plan" ? lines.slice(0, at * PAGE).reverse().find((l) => l.kind === "group") : undefined;
  const cards = useMemo(() => cardsByTodo(boards, plan?.path ?? ""), [boards, plan?.path]);
  const searching = !!q.trim();

  const pick = (r: PlanRow) => { if (r.path !== plan?.path) { showPlan(r.path, r.writer); void worked(r.path); } };
  const fold = (g: string) => setFolded((f) => (f.includes(g) ? f.filter((x) => x !== g) : [...f, g]));
  const groupLine = (l: Extract<PlanLine, { kind: "group" }>, again?: boolean) => {
    const open = searching || !folded.includes(l.group), Avatar = l.agent ? CHAT_AGENTS[l.agent]?.Avatar : undefined;
    return (
      <button key={`g:${l.group}${again ? ":again" : ""}`} type="button" className="flex items-center gap-2 w-full text-left rounded px-1.5 py-1 hover:bg-base-200 font-semibold text-sm"
        data-testid="plans-tree-group" data-group={l.group} aria-expanded={open} disabled={searching} title={searching ? undefined : open ? "Fold this group" : "Open this group"} onClick={() => fold(l.group)}>
        <span aria-hidden="true" className="opacity-60 w-2.5">{open ? "▾" : "▸"}</span>
        {Avatar ? <Avatar size={22} /> : <span aria-hidden="true">🏛️</span>}
        <span className="truncate">{groupName(l.group, nameOf)}</span>
        <span className="text-xs opacity-60 font-normal ml-auto" data-testid="plans-tree-count">{l.n}</span>
      </button>
    );
  };
  const planLine = (r: PlanRow) => {
    const on = r.path === plan?.path, Avatar = CHAT_AGENTS[r.writer]?.Avatar;
    return (
      <button key={r.path} type="button" className={`flex items-center gap-2 w-full text-left rounded px-1.5 py-1 pl-6 hover:bg-base-200 ${on ? "bg-primary/10" : ""}`} style={on ? { boxShadow: "inset 3px 0 0 #0d6efd" } : undefined}
        data-testid="plans-tree-plan" data-path={r.path} data-agent={r.writer} aria-current={on ? "true" : undefined}
        title={`${r.title}\n${r.shown}\n${nameOf(r.writer)} is in charge of it · ${r.done}/${r.total} TODOs done · changed ${changedLabel(r.modified)}`} onClick={() => pick(r)}>
        {Avatar && <Avatar size={20} />}
        <span className="text-sm leading-tight line-clamp-2">{r.title}</span>
        <span className="text-[10px] opacity-60 ml-auto shrink-0">{r.done}/{r.total}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-1 min-h-0 gap-3" data-testid="plans-tab">
      <nav className="w-72 shrink-0 flex flex-col min-h-0" aria-label="The plans" data-testid="plans-tree">
        <input type="search" className="input input-bordered input-sm mb-1" placeholder="Search the plans" value={q} data-testid="plans-tree-search" aria-label="Search the plans (file, title, agent)"
          title="The file, the title or the agent" onChange={(e) => { setQ(e.target.value); setPage(0); setPageOf(undefined); }} />
        <div className="text-xs opacity-60 mb-1" data-testid="plans-tree-total">
          {rows ? (searching ? `${lines.filter((l) => l.kind === "plan").length} of ${rows.length} plans` : `${rows.length} plan${rows.length === 1 ? "" : "s"}`) : "Looking for the plans…"}
        </div>
        {err && <div className="text-xs text-error mb-1" data-testid="plans-tree-error">{err}</div>}
        <div className="flex-1 min-h-0 overflow-auto" data-testid="plans-tree-lines">
          {rows && !lines.length && <div className="text-sm opacity-60 p-2" data-testid="plans-tree-none">{searching ? "No plan matches." : "No plan yet: the agents write them in the shared lobby or their office (ask one in its chat box)."}</div>}
          {lead?.kind === "group" && groupLine(lead, true)}
          {slice.map((l) => (l.kind === "group" ? groupLine(l) : planLine(l.row)))}
        </div>
        {pages > 1 && (
          <div className="flex items-center gap-1 pt-1 border-t border-base-300" data-testid="plans-tree-pages">
            <button type="button" className="btn btn-outline btn-xs" data-testid="plans-tree-prev" disabled={at <= 0} aria-label="The page before" onClick={() => setPage(at - 1)}>‹</button>
            <span className="text-xs opacity-60 flex-1 text-center" data-testid="plans-tree-page">Page {at + 1} of {pages}</span>
            <button type="button" className="btn btn-outline btn-xs" data-testid="plans-tree-next" disabled={at >= pages - 1} aria-label="The next page" onClick={() => setPage(at + 1)}>›</button>
          </div>
        )}
      </nav>
      <div className="flex flex-col flex-1 min-w-0 min-h-0">
        {plan ? (
          <PlanPane key={plan.path} path={plan.path} todo={asked?.path === plan.path ? asked.todo : undefined} ask={asked?.path === plan.path ? asked.ask : undefined}
            agent={plan.writer} agentName={nameOf(plan.writer)} cards={cards} keysRef={keysRef} active={active}
            onView={(slide) => onView({ path: plan.path, ...(slide ? { slide } : {}) })} onImplement={(open) => onImplement(plan.writer, plan.path, open)} onGone={() => setList((n) => n + 1)} />
        ) : rows && !rows.length ? <div className="m-auto opacity-60" data-testid="plans-tab-none">No plan yet.</div>
          : !err && <div className="m-auto"><span className="loading loading-spinner" /></div>}
      </div>
    </div>
  );
}
