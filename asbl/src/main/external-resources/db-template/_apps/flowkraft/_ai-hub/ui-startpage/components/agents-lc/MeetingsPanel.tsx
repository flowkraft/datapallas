"use client";

import { useEffect, useState } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { currentLooking } from "@/lib/hub-window/lookingAt";
import { startCall, useCall } from "@/lib/voice/callStore";
import { ChatPanel } from "@/components/hub-window/ChatPanel";
import type { CardView } from "./AgentCards";

/*
 * The Meetings tab of The Team: a call with one agent, voice or typed, on its lifelong conversation (the same one as its chat box). A card's
 * Talk (or /agents?talk=<agent>) opens this tab and starts the call with that agent; the agents' row picks whose chat box shows, its 📞 Call
 * starts one. Meetings with several agents, and the earlier calls to continue, come with the meetings.
 */
const block = () => currentLooking("/agents");

export function MeetingsPanel({ cards, talk }: { cards: CardView[]; talk: { agent: string; n: number } | null }) {
  const call = useCall();
  const [picked, setPicked] = useState<string | null>(null);
  // another Talk: its agent shown (adjusted while rendering, as React advises)
  const [seen, setSeen] = useState(talk?.n);
  if (talk && talk.n !== seen) { setSeen(talk.n); setPicked(null); }
  const agent = picked ?? talk?.agent ?? (call && call.status !== "ended" ? call.agent : null) ?? cards[0]?.key ?? null;
  // Talk: the call starts (the one before ends)
  useEffect(() => { if (talk) void startCall(talk.agent, block()); }, [talk]);
  return (
    <div className="flex flex-col gap-3" id="meetings-panel">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="With whom">
        {cards.map((c) => {
          const Avatar = CHAT_AGENTS[c.key]?.Avatar, on = c.key === agent, live = !!call && call.agent === c.key && call.status !== "ended";
          return (
            <button key={c.key} type="button" role="radio" aria-checked={on} id={`meetings-agent-${c.key}`} className={`btn btn-sm gap-2 ${on ? "btn-primary" : "btn-outline"}`}
              onClick={() => setPicked(c.key)}>
              {Avatar && <Avatar size={22} />}{c.name}{live && <span title="In a call">📞</span>}
            </button>
          );
        })}
      </div>
      {agent ? <div className="flex flex-col" style={{ height: "min(70vh, 640px)" }}><ChatPanel key={agent} agent={agent} block={block} inline /></div>
        : <div className="text-sm text-base-content/60 py-8 text-center">No agent selected.</div>}
    </div>
  );
}
