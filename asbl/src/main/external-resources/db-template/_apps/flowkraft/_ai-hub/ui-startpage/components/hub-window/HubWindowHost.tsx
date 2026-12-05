"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useDpSession } from "@/components/layout/DpSession";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { altDigit, typingIn } from "@/lib/hub-window/keys";
import { currentLooking, subscribePageContext } from "@/lib/hub-window/lookingAt";
import { pageEntered } from "@/lib/hub-window/pageProblems";
import { windowKey, type KeyAction } from "@/lib/hub-window/windowKeys";
import { chatInline, closeChat, hubWindow, openHubWindow, showChat, toggleChatBox, toggleMinimized, useHubWindow } from "@/lib/hub-window/windowStore";
import { callOn, currentCall, lookingChanged, setTodoOpen, useCall } from "@/lib/voice/callStore";
import { TodoListModal } from "@/components/meetings/TodoListModal";
import { ChatPanel } from "./ChatPanel";
import { HubWindow } from "./HubWindow";
import { Key } from "./Key";

/*
 * The Agora window and its chat box, in the app's layout: on every page, so the window (open or minimized) and the chat box stay while the user
 * goes to another page. For the users who may use the agents (the same ones who see the AI links of the navbar). The keys that work anywhere:
 * P opens the window on Athena's tab (not while typing: Alt+P is the Prompts window), Alt+1 minimizes it or brings it back, Alt+2 shows or minimizes the chat box; the
 * window's own keys go to it while it is shown (windowKeys.ts). Alt+3 shows or closes the todo list of the call or meeting on now (/todolist), on
 * every page too. On /explore-data and its canvases, with no chat box and the window not in front, Athena's avatar at the bottom right opens her chat box.
 */
type Box = { w: number; h: number };
const BOX: Box = { w: 420, h: 560 }, BOX_STORE = "hub-chat-box", STEP = 60;
const fit = (b: Box): Box => ({ w: Math.round(Math.min(Math.max(b.w, 300), window.innerWidth - 32)), h: Math.round(Math.min(Math.max(b.h, 260), window.innerHeight - 32)) });
const kept = (): Box => { try { const v = JSON.parse(localStorage.getItem(BOX_STORE) || "null"); return v?.w > 0 && v?.h > 0 ? v : BOX; } catch { return BOX; } };

export function HubWindowHost() {
  const { needsSignIn, canUseAi, dashboardsOnly } = useDpSession();
  const on = !!canUseAi && !needsSignIn && !dashboardsOnly;
  const w = useHubWindow();
  const pathname = usePathname() || "/";
  const path = useRef(pathname);
  useEffect(() => { path.current = pathname; pageEntered(pathname); }, [pathname]); // the errors of the page before are not this one's
  const block = () => currentLooking(path.current);
  // a call on: what the page says about itself changed (a canvas's widget got its rows): the call's spoken lines get the block as it is now
  useEffect(() => subscribePageContext(() => { if (callOn()) lookingChanged(block()); }), []);
  const windowKeys = useRef<((a: KeyAction) => void) | null>(null);
  const call = useCall();
  const [box, setBox] = useState<Box>(() => (typeof window === "undefined" ? BOX : fit(kept()))); // the box shows only in the browser
  const resize = (by: number) => setBox((b) => { const n = fit({ w: b.w + by * STEP, h: b.h + by * STEP }); try { localStorage.setItem(BOX_STORE, JSON.stringify(n)); } catch { /* no storage */ } return n; });

  useEffect(() => {
    if (!on) return;
    const f = (e: KeyboardEvent) => {
      if (!e.repeat && altDigit(e) === 3) { // the todo list of the call or meeting, when it has one
        const c = currentCall();
        if (c?.todo) { e.preventDefault(); setTodoOpen(!c.todoOpen); }
        return;
      }
      const s = hubWindow(), t = e.target as Element | null;
      const a = windowKey(e, {
        open: s.open, shown: s.open && !s.min, typing: typingIn(e.target), inChat: !!t?.closest?.("[data-testid=hub-chat]"), inEditor: !!t?.closest?.("[data-plan-editor]"),
        dialog: !!document.querySelector("[aria-modal='true']"),
      });
      if (!a) return;
      e.preventDefault();
      if (a === "open") openHubWindow();
      else if (a === "toggle-min") toggleMinimized();
      else if (a === "chat-box") toggleChatBox();
      else if (a === "bigger" || a === "smaller") resize(a === "bigger" ? 1 : -1);
      else windowKeys.current?.(a);
    };
    window.addEventListener("keydown", f, true);
    // <html data-hub-keys="on">: the keys work from now on (an e2e waits for it before its first key: earlier, a key is lost)
    document.documentElement.dataset.hubKeys = "on";
    return () => { window.removeEventListener("keydown", f, true); delete document.documentElement.dataset.hubKeys; };
  }, [on]);

  if (!on) return null;
  const c = w.chat, floating = !!c && !chatInline(c.agent, w), cfg = c ? CHAT_AGENTS[c.agent] : undefined;
  const Athena = CHAT_AGENTS.athena?.Avatar, bubble = (pathname === "/explore-data" || pathname.startsWith("/explore-data/")) && !c && !(w.open && !w.min) && !!Athena;
  return (
    <>
      <HubWindow keysRef={windowKeys} block={block} />
      {floating && c && !c.hidden && (
        <div className="fixed right-4 bottom-4 z-[65] bg-base-100 text-base-content border border-base-300 rounded-box shadow-2xl overflow-hidden flex flex-col"
          style={{ width: box.w, height: box.h }} data-testid="hub-chat-box" data-agent={c.agent}>
          <ChatPanel agent={c.agent} block={block} onHide={() => toggleChatBox()} onClose={closeChat} />
        </div>
      )}
      {floating && c && c.hidden && (
        <button type="button" className="btn btn-sm shadow rounded-full fixed right-4 bottom-4 z-[65]" data-testid="hub-chat-bar" title="Show the chat box again (Alt+2)" onClick={() => toggleChatBox()}>
          💬 {cfg?.name ?? c.agent}<Key k="Alt+2" />
        </button>
      )}
      {bubble && Athena && (
        <button type="button" className="fixed right-4 bottom-4 z-[65] rounded-full overflow-hidden bg-base-100 border border-base-300 shadow-lg p-1 hover:scale-105 transition-transform"
          data-testid="hub-athena-bubble" title="Chat with Athena (Alt+2)" aria-label="Chat with Athena" onClick={() => showChat("athena")}>
          <Athena size={48} />
        </button>
      )}
      {call?.todo && call.todoOpen && <TodoListModal list={call.todo} nameOf={(k) => CHAT_AGENTS[k]?.name ?? k} onClose={() => setTodoOpen(false)} />}
    </>
  );
}
