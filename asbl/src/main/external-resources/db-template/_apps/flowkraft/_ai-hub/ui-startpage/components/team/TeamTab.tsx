"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { openAgentChat } from "@/lib/hub-window/windowStore";
import { closeTeamSettings } from "@/lib/team/teamSettings";
import { SyncStatus, type SyncStatusView } from "@/components/agents-lc/SyncStatus";
import type { CardView } from "@/components/agents-lc/AgentCards";
import { TeamChart } from "./TeamChart";

/*
 * The Team tab of the Team & AI Settings window: the chart (who leads whom), then a card per agent with its model, whether it is set up, its
 * voice and its chat (the AI Hub window on its tab; Mnemosyne's page), and the state of the last sync (the hub creates and refreshes the agents
 * by itself whenever Letta Code is ready). From GET /api/agents-lc, read again every few seconds while the tab is open.
 */
type Card = CardView & { voice?: string };
type Overview = { reachable: boolean; cards: Card[]; sync: (SyncStatusView & { startedAt?: number | null }) | null };

const when = (t: number | null | undefined) => (t ? new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

export function TeamTab() {
  const [o, setO] = useState<Overview | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/agents-lc", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`answered ${r.status}`))))
      .then((j) => { if (live) { setO({ reachable: j.reachable !== false, cards: j.cards ?? [], sync: j.sync ?? null }); setErr(""); } })
      .catch((e) => { if (live) setErr(`Could not reach the AI Hub (${String(e.message || e)}).`); });
    void load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const sync = o?.sync;
  const chat = (c: Card) => {
    if (c.chatHref.startsWith("/agents?chat=") && openAgentChat(c.key)) { closeTeamSettings(); return; }
    closeTeamSettings(); window.location.assign(c.chatHref);
  };
  return (
    <div className="flex flex-col gap-4" data-testid="team-tab">
      <TeamChart />
      <div className="text-xs opacity-60" data-testid="team-caption">A line: works under. Athena leads the builders; Mnemosyne stands apart. A guide, not a rulebook: every agent has the same in its memory (team.md).</div>
      {err && <div className="text-sm text-error">{err}</div>}
      <SyncStatus sync={sync ?? null} />
      {sync && (
        <div className="text-sm opacity-80" data-testid="team-sync" data-phase={sync.phase}>
          {sync.phase === "done" ? `Last sync: finished ${when(sync.finishedAt)}${sync.errors.length ? `, with errors for ${sync.errors.map((e) => e.key).join(", ")}` : ", all agents up to date"}.`
            : sync.phase === "failed" ? `Last sync: failed ${when(sync.finishedAt)}.` : sync.phase === "syncing" ? `Syncing now (${sync.done} of ${sync.total}).` : "The sync waits for Letta Code."}
        </div>
      )}
      {o && !o.reachable && <div className="text-sm text-warning">Letta Code is not reachable yet: the models show once it is.</div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(o?.cards ?? []).map((c) => {
          const Avatar = CHAT_AGENTS[c.key]?.Avatar;
          return (
            <div key={c.key} className="rounded-lg border border-base-300 p-3 flex flex-col gap-1" data-testid="team-card" data-agent={c.key} data-created={c.created ? "true" : "false"}>
              <div className="flex items-center gap-2">
                {Avatar && <Avatar size={32} />}
                <span className="font-semibold">{c.name}</span>
                <span className={`badge badge-sm ml-auto ${c.created ? "badge-success" : "badge-ghost"}`} data-testid="team-card-status">{c.created ? "ready" : "not set up yet"}</span>
              </div>
              <div className="text-xs opacity-70 line-clamp-2">{c.description}</div>
              <div className="text-xs"><span className="opacity-60">Model:</span> <span data-testid="team-card-model">{c.model ?? "—"}</span></div>
              <div className="text-xs"><span className="opacity-60">Voice:</span> <span data-testid="team-card-voice">{c.voice || "—"}</span></div>
              <div className="flex gap-2 mt-1">
                <button type="button" className="btn btn-xs btn-primary" data-testid="team-card-chat" onClick={() => chat(c)}>Chat</button>
                <Link href={c.pageHref} className="btn btn-xs btn-ghost" data-testid="team-card-page" onClick={() => closeTeamSettings()}>Page</Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
