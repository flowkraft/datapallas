"use client";

import { useEffect } from "react";
import { useDpSession } from "@/components/layout/DpSession";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { setChatDocked, showChat, toggleChatBox, useHubWindow } from "@/lib/hub-window/windowStore";

/** Who may use the agents: the users who see the AI links of the navbar. */
export function useMayChat(): boolean {
  const { needsSignIn, canUseAi, dashboardsOnly } = useDpSession();
  return !!canUseAi && !needsSignIn && !dashboardsOnly;
}

/** The chat box of a page that has a bar of its own: Athena, or whoever the chat is with, stands in the bar. As a round button at the bottom
 *  right she would cover what the page has there, like the settings of a widget. */
export function ChatButton() {
  const isAllowed = useMayChat();
  const { chat } = useHubWindow();
  useEffect(() => { setChatDocked(true); return () => setChatDocked(false); }, []);
  const agent = CHAT_AGENTS[chat?.agent ?? "athena"];
  if (!isAllowed || !agent) return null;
  const isOpen = !!chat && !chat.hidden;
  return (
    <button id="btnChatInBar" type="button" data-testid={chat ? "hub-chat-bar" : "hub-athena-bubble"} aria-pressed={isOpen}
      title={chat ? `${isOpen ? "Minimize the chat box" : "Show the chat box again"} (Alt+2)` : `Chat with ${agent.name} (Alt+2)`}
      onClick={() => (chat ? toggleChatBox() : showChat("athena"))}
      className={`flex items-center gap-1.5 rounded-md py-1 pl-1.5 pr-2.5 text-xs font-medium transition-colors ${isOpen ? "bg-primary/10 text-primary" : "text-base-content/70 hover:bg-base-200"}`}>
      <span className="overflow-hidden rounded-full"><agent.Avatar size={24} /></span>
      {agent.name}
    </button>
  );
}
