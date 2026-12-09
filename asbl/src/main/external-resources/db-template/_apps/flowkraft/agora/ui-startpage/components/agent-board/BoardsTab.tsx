"use client";

import { useEffect, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { BOARD_AGENTS, type Boards } from "@/lib/agent-board/boardTypes";
import { KanbanBoard } from "./BoardCard";

/** The Kanban boards, loaded now and then every minute while `active` (the board is showing and the page is visible). `at`: when they were read. */
export function useBoards(active: boolean) {
  const [state, setState] = useState<{ data: Boards | null; error: string; at: number }>({ data: null, error: "", at: 0 });
  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/agent-boards", { cache: "no-store" })
        .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `the Agora answered ${r.status}`); return j as Boards; })
        .then((data) => { if (live) setState({ data, error: "", at: Date.now() }); })
        .catch((e) => { if (live) setState((s) => ({ ...s, error: String(e?.message || e), at: Date.now() })); });
    };
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60000);
    return () => { live = false; clearTimeout(first); clearInterval(t); };
  }, [active]);
  return state;
}

/** The Kanban board of one agent, for the Kanban board tab of its page. */
export function AgentBoardTab({ agent, active }: { agent: string; active: boolean }) {
  const keeps = BOARD_AGENTS.includes(agent);
  const { data, error, at } = useBoards(active && keeps);
  if (!keeps) return <NoBoard agent={agent} />;
  return (
    <div data-testid="agent-board">
      {error && <div className="alert alert-error text-sm" role="alert" data-testid="agent-board-error">Could not load the Kanban board: {error}</div>}
      {!data && !error && <div className="py-6 text-center" data-testid="agent-board-loading"><span className="loading loading-spinner" /></div>}
      {data && <KanbanBoard agent={agent} b={data.boards[agent]} now={at} />}
    </div>
  );
}

/** Mnemosyne has no Kanban board, on purpose: she teaches, she does not build. `compact` is the one-line version for the cards of the team. */
export function NoBoard({ agent, compact = false }: { agent: string; compact?: boolean }) {
  const cfg = CHAT_AGENTS[agent];
  const name = cfg?.name ?? agent;
  if (compact) return <div className="text-xs text-base-content/60" data-testid="no-board" data-agent={agent}>No Kanban board: {name} teaches, she does not build.</div>;
  const Avatar = cfg?.Avatar;
  return (
    <div className="alert flex gap-3 items-start max-w-xl" data-testid="no-board" data-agent={agent}>
      {Avatar && <Avatar size={48} />}
      <div>
        <div className="font-semibold">{name} has no Kanban board.</div>
        <div className="text-sm">She is the data tutor: she teaches SQL and data modelling and stands apart from the building work, so there is no work of hers to track.</div>
      </div>
    </div>
  );
}
