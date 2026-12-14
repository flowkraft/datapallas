"use client";

import Link from "next/link";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import type { Boards } from "@/lib/agent-board/boardTypes";
import { BoardBody, BoardUpdated } from "@/components/agent-board/BoardCard";
import { NoBoard } from "@/components/agent-board/BoardsTab";
import { openAgentChat } from "@/lib/hub-window/windowStore";

export type CardView = {
  key: string;
  name: string;
  /** After the name on the card: "Athena (Data Lead)". */
  role?: string;
  description: string;
  chatHref: string;
  hasBoard: boolean;
  pageHref: string;
  /** null: Letta Code does not answer yet (it is starting), so whether the agent is created is not known and the card says nothing. */
  created: boolean | null;
  model: string | null;
};

function Head({ agent, size = 56 }: { agent: string; size?: number }) {
  const cfg = CHAT_AGENTS[agent];
  if (!cfg) return null;
  const Avatar = cfg.Avatar;
  return <Avatar size={size} />;
}

/** A chip per agent with Select all / Deselect all: the cards below show the selected agents. */
export function TeamChips({ cards, selected, onChange }: { cards: CardView[]; selected: Set<string>; onChange: (s: Set<string>) => void }) {
  const toggle = (k: string) => { const s = new Set(selected); if (s.has(k)) s.delete(k); else s.add(k); onChange(s); };
  return (
    <div id="team-chips" className="flex flex-wrap items-center gap-2">
      {cards.map((c) => (
        <button key={c.key} id={`team-chip-${c.key}`} type="button" onClick={() => toggle(c.key)} aria-pressed={selected.has(c.key)}
          className={`btn btn-sm btn-ghost font-medium border ${selected.has(c.key) ? "border-base-content/30 bg-base-200 text-base-content" : "border-base-300 text-base-content/45"}`}>
          {c.name}
        </button>
      ))}
      <button type="button" id="team-chips-all" className="ml-2 text-sm text-base-content/60 hover:text-base-content hover:underline" onClick={() => onChange(new Set(cards.map((c) => c.key)))}>Select all</button>
      <button type="button" id="team-chips-none" className="text-sm text-base-content/60 hover:text-base-content hover:underline" onClick={() => onChange(new Set())}>Deselect all</button>
    </div>
  );
}

export type TeamView = "agents" | "kanban" | "plans";

/** The views of The Team: Agents View (the cards), Kanban View (the selected agents' boards as one; only while the boards are on) and Plans
 * (the plans of the lobby and of the selected agents' offices; a click opens one on the Agora window's Plans tab). */
export function TeamViews({ view, onView, kanban }: { view: TeamView; onView: (v: TeamView) => void; kanban: boolean }) {
  const views: [TeamView, string][] = [["agents", "Agents View"], ...(kanban ? [["kanban", "Kanban View"] as [TeamView, string]] : []), ["plans", "Plans"]];
  return (
    <div className="flex items-center gap-4" role="radiogroup" aria-label="View" id="team-views">
      {views.map(([v, label]) => (
        <label key={v} className="flex items-center gap-2 cursor-pointer text-sm">
          <input type="radio" className="radio radio-sm radio-primary" name="team-view" checked={view === v} onChange={() => onView(v)} id={`team-view-${v}`} />
          <span className={view === v ? "font-semibold" : ""}>{label}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * The Agents View: one card per selected agent, Chat on each (Mnemosyne's is her page, the others' open the Agora window) and Talk (a call on
 * the Meetings tab: `onTalk`, the address too, /agents?talk=<agent>). With `boards`
 * (the Kanban boards are on): when the agent's board changed, and its board inside the card; Mnemosyne's card says she keeps none.
 */
export function AgentCards({ cards, boards, now = 0, onTalk }: { cards: CardView[]; boards?: Boards | null; now?: number; onTalk?: (agent: string) => void }) {
  if (!cards.length) return <div id="agent-cards-none" className="text-sm text-base-content/60 py-8 text-center">No agent selected.</div>;
  return (
    <div id="agent-cards" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => (
        <div key={c.key} id={`agent-card-${c.key}`} className="bg-base-100 border border-base-300 rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <Head agent={c.key} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 id={`agent-card-${c.key}-name`} className="text-lg font-semibold">{c.name}{c.role ? ` (${c.role})` : ""}</h3>
                <div className="dropdown dropdown-end">
                  <button type="button" id={`agent-more-${c.key}`} tabIndex={0} className="btn btn-ghost btn-xs" aria-label={`More for ${c.name}`}>...</button>
                  <ul tabIndex={0} className="dropdown-content menu bg-base-100 border border-base-300 rounded-box z-10 w-44 p-1 shadow">
                    <li><Link id={`agent-page-link-${c.key}`} href={c.pageHref} target="_blank" rel="noopener noreferrer" title={`${c.name}'s page, in a new tab`}>{c.name}&apos;s page</Link></li>
                  </ul>
                </div>
              </div>
              {c.created === false && <span id={`agent-card-${c.key}-not-created`} className="inline-flex items-center gap-1.5 text-xs text-base-content/60"><span className="w-1.5 h-1.5 rounded-full bg-warning" />not created yet</span>}
            </div>
          </div>
          <p id={`agent-card-${c.key}-description`} className="text-sm text-base-content/70 flex-1">{c.description}</p>
          {boards && c.hasBoard && boards.boards[c.key] && <BoardUpdated b={boards.boards[c.key]} now={now} />}
          {boards !== undefined && (c.hasBoard ? (boards && <div id={`agent-card-${c.key}-board`} className="border-t border-base-300 pt-2"><BoardBody agent={c.key} b={boards.boards[c.key]} now={now} /></div>) : <NoBoard agent={c.key} compact />)}
          <div className="flex gap-2">
            {/* Athena, Hephaestus, Hermes, Apollo: the Agora window on their tab (the address too, /agents?chat=<agent>); Mnemosyne: her page */}
            <Link id={`agent-chat-${c.key}`} href={c.chatHref} className="btn btn-sm btn-outline"
              onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0 && openAgentChat(c.key)) e.preventDefault(); }}>Chat</Link>
            <Link id={`agent-talk-${c.key}`} href={`/agents?talk=${c.key}`} className="btn btn-sm btn-outline" title={`A call with ${c.name}, voice or typed, on the Meetings tab`}
              onClick={(e) => { if (onTalk && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onTalk(c.key); } }}>📞 Talk</Link>
          </div>
        </div>
      ))}
    </div>
  );
}
