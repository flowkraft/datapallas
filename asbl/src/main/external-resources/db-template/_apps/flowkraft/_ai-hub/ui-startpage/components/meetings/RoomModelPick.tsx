"use client";

import { useCallback, useEffect, useState } from "react";
import { chooseInRoom } from "@/lib/voice/callStore";
import { capital, ModelsWindow } from "@/components/agents-lc/AgentModelPickers";

/*
 * An agent's model and thinking level in a call or meeting, for it only (roomChoices.ts): on the call's bar (ChatPanel.tsx) and on each
 * member's card (MeetingsPanel.tsx). The model's name opens the models window (AgentModelPickers.tsx): another model there is for this call
 * or meeting only, the agent's own again drops it. Thinking lists the levels of the model it runs on here. Both show in the warning colour
 * while they differ from the agent's own. A call keeps them for Continue; a meeting's go when it ends.
 */
export type RoomThinking = {
  model: string | null; label: string | null; set: string | null; levels: string[];
  room: { level: string | null; model: { handle: string; label: string | null; levels: string[] } | null } | null;
};

/** The agents' own models and levels, and what this call or meeting chose for them (GET /api/agents-lc/thinking); `reload` after a change.
 * `again`: read again when it changes (the call's status: a continued call gets its kept choice back once it is on). */
export function useRoomThinking(room: string, keys: string[], again?: unknown): [Record<string, RoomThinking>, () => void] {
  const [data, setData] = useState<Record<string, RoomThinking>>({});
  const [n, setN] = useState(0);
  const list = keys.join(",");
  useEffect(() => {
    let on = true;
    fetch(`/api/agents-lc/thinking?agents=${encodeURIComponent(list)}&room=${encodeURIComponent(room)}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (on && j?.agents) setData(j.agents); }, () => {});
    return () => { on = false; };
  }, [list, room, n, again]);
  return [data, useCallback(() => setN((x) => x + 1), [])];
}

const tail = (h: string | null) => (h ? h.slice(h.indexOf("/") + 1) : "-");

/** The model's name (Click: the models window) and Thinking, for `agent` in this call or meeting; `testId` prefixes their test ids. */
export function RoomModelPick({ agent, name, what, t, on, onChanged, testId }: {
  agent: string; name: string; what: "call" | "meeting"; t?: RoomThinking; on: boolean; onChanged: () => void; testId: string;
}) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  if (!t) return null;
  const other = t.room?.model ?? null;
  const own = t.label ?? tail(t.model);
  const label = other ? other.label ?? tail(other.handle) : own;
  const levels = other ? other.levels : t.levels;
  const level = t.room?.level ?? (other ? null : t.set);
  const levelChanged = !!t.room?.level && (!!other || t.room.level !== t.set);
  const only = `this ${what} only`;
  const pickLevel = async (l: string) => { setMsg(""); const e = await chooseInRoom(agent, { level: l }); if (e) setMsg(e); onChanged(); };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0" data-testid={`${testId}-pick`}>
      <button type="button" className={`link truncate max-w-[14rem] text-left ${other ? "link-warning" : "link-primary"}`} data-testid={`${testId}-model`} disabled={!on}
        title={other ? `${name} runs on ${label} in ${only}; after it, on its own ${own} again. Click: another model` : `${name}'s own model. Click: another one for ${only}`}
        onClick={() => setOpen(true)}>{label}</button>
      {levels.length ? (
        <select className={`select select-bordered select-xs max-w-[12rem] ${levelChanged ? "select-warning" : ""}`} data-testid={`${testId}-thinking`} value={level ?? ""} disabled={!on}
          aria-label={`${name}'s thinking effort in ${only}`}
          title={levelChanged ? `${name} thinks at ${capital(level ?? "")} in ${only}` : `${name}'s thinking effort: another one here is for ${only}`}
          onChange={(e) => void pickLevel(e.target.value)}>
          {!level && <option value="">Thinking: default</option>}
          {levels.map((l) => <option key={l} value={l}>Thinking: {capital(l)}</option>)}
        </select>
      ) : <span className="opacity-60" data-testid={`${testId}-thinking-none`}>no thinking level</span>}
      {msg && <span className="text-error" role="alert" data-testid={`${testId}-pick-error`}>{msg}</span>}
      {open && (
        <ModelsWindow title={`Model for ${name} in ${only}`} onClose={() => setOpen(false)}
          list={(q, page) => `/api/agents-debug/${encodeURIComponent(agent)}/models?q=${encodeURIComponent(q)}&page=${page}${(other?.handle ?? t.model) ? `&current=${encodeURIComponent(other?.handle ?? t.model ?? "")}` : ""}`}
          note={<>The models of the connected accounts (AI Providers). Another model is for {only}: after it, {name} runs on its own model ({own}) again, and choosing that one here drops the choice. The thinking level is kept when the model offers it, else it gets the model&apos;s least.</>}
          question={(m) => `Give ${name} ${m.label ?? m.name} for ${only}?`}
          onUse={async (m) => { const e = await chooseInRoom(agent, { model: m.handle }); if (e) throw new Error(e); onChanged(); }} />
      )}
    </div>
  );
}
