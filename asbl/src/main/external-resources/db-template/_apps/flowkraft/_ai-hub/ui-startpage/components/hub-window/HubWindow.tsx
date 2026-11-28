"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { appUrl } from "@/lib/app-url";
import type { Boards } from "@/lib/agent-board/boardTypes";
import { BOARD_AGENTS } from "@/lib/agent-board/boardFormat";
import { boardSlides } from "@/lib/hub-window/boardSlides";
import { boardsFromResponse, bodyOf, windowLooking } from "@/lib/hub-window/windowView";
import { setWindowLooking, type Looking } from "@/lib/hub-window/lookingAt";
import { sendLine } from "@/lib/hub-window/chatSessions";
import { implementLine } from "@/lib/hub-window/planView";
import { BUILDER_LABEL, HUB_TABS, PROJECTS, codeServerOn, linksOf, nextTab, tabOf, type HubTabKey } from "@/lib/hub-window/tabs";
import { slideAfter, type KeyAction } from "@/lib/hub-window/windowKeys";
import { closeHubWindow, openPlanTodo, setBoardsOff, setBuilder, setFullScreen, setMinimized, showChat, showTab, tabAgent, toggleChat, useHubWindow } from "@/lib/hub-window/windowStore";
import { callOn, lookingChanged, startCall, useCall } from "@/lib/voice/callStore";
import { boardCardSpoken } from "@/lib/voice/readText";
import { BoardDeck } from "./BoardDeck";
import { ChatPanel, POSE } from "./ChatPanel";
import { ReadAloudBar, useReadAloud } from "./ReadAloud";
import { Key } from "./Key";
import { Links } from "./Links";
import { PlansTab } from "./PlansTab";

/*
 * The AI Hub window: a float window over every page, dragged by its header, minimized to a bar at the
 * bottom left (▁ or Alt+1), full screen (M), closed by ✕ or Esc only (a click beside it does nothing). Its tabs: Athena's (the first, the one G
 * opens), Hephaestus's, the Grails / Next.js tab (a switch picks Hermes or Apollo) and Plans. An agent tab shows the agent's Kanban board as
 * slides (Doing, then To Do, then Done; read again every minute and on U); with the boards switched off, the chat box in their place. Plans
 * shows the plans (PlansTab.tsx), its chat box the agent of the plan shown. At the bottom: "🔗 Links" and the agent's avatar: a click or A asks
 * "Start a call with <agent> about <the tab>? Yes No" (Y, Esc), then the call runs in the chat box at the bottom right, voice or typed, and A
 * shows or hides it; the avatar's ring is the agent's pose in the call (listening, thinking, speaking). R reads the card shown aloud in the
 * agent's voice (the Plans tab: the slide, PlanPane.tsx). Earlier calls offered as Continue come with the meetings. The builders' tabs have "Show Code Server": a second inner tab with the Code Server on the agent's project.
 */
const nameOf = (k: string) => CHAT_AGENTS[k]?.name ?? k;

type BoardsView = { data: Boards | null; off: boolean; error: string; loading: boolean };
/** The boards, read now, every minute while the window is shown, and on `reload`. 404: the switch is off. */
function useWindowBoards(active: boolean, reload: number): BoardsView {
  const [v, setV] = useState<BoardsView>({ data: null, off: false, error: "", loading: true });
  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () => {
      fetch("/api/agent-boards", { cache: "no-store" })
        .then(async (r) => {
          const got = boardsFromResponse(r.status, r.status === 404 ? null : await r.json().catch(() => ({})));
          if (!live) return;
          if (got.error) setV((s) => ({ ...s, error: got.error, loading: false })); // the boards read before stay
          else setV({ ...got, loading: false });
        })
        .catch((e) => { if (live) setV((s) => ({ ...s, error: String(e?.message || e), loading: false })); });
    };
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60000);
    return () => { live = false; clearTimeout(first); clearInterval(t); };
  }, [active, reload]);
  return v;
}

export function HubWindow({ keysRef, block }: { keysRef: MutableRefObject<((a: KeyAction) => void) | null>; block: () => string }) {
  const w = useHubWindow();
  const shown = w.open && !w.min;
  const [reload, setReload] = useState(0);
  const boards = useWindowBoards(shown, reload);
  const tab = tabOf(w.tab), plans = w.tab === "plans";
  const agent = plans ? undefined : tabAgent(w); // the tab's board's agent (none on Plans)
  const talk = tabAgent(w); // the chat box's agent: on Plans the plan's
  const plansKeys = useRef<((a: KeyAction) => boolean) | null>(null);
  const planLook = useRef<Looking["plan"] | null>(null); // the plan and slide shown, said lazily (PlansTab tells it)
  const onPlanView = useCallback((v: Looking["plan"] | null) => { planLook.current = v; }, []);
  const implement = (a: string, path: string, open: number) => { showChat(a); void sendLine(a, implementLine(path, open), [], block()); };
  const keeps = !!agent && BOARD_AGENTS.includes(agent);
  const board = agent ? boards.data?.boards[agent] : undefined;
  const missing = !!agent && !!boards.data && !board;
  const slides = useMemo(() => boardSlides(board), [board]);
  const [at, setAt] = useState<Record<string, number>>({});
  const i = Math.min(agent ? at[agent] ?? 0 : 0, Math.max(0, slides.length - 1));
  const cardSpoken = useMemo(() => (slides[i] ? boardCardSpoken(slides[i]) : ""), [slides, i]);
  const nextCardSpoken = useMemo(() => (slides[i + 1] ? boardCardSpoken(slides[i + 1]) : undefined), [slides, i]);
  const reader = useReadAloud(`board:${agent}#${slides[i]?.key ?? ""}`, shown ? agent : undefined, cardSpoken, nextCardSpoken);
  // a call with the tab's agent: asked first (Yes / No), then in the chat box
  const call = useCall();
  const talking = !!talk && !!call && call.kind === "call" && call.agent === talk && call.status !== "ended";
  const [asking, setAsking] = useState(false);
  const go = (n: number) => { if (agent) setAt((m) => ({ ...m, [agent]: Math.max(0, Math.min(slides.length - 1, n)) })); };
  // the Code Server inner tab (the builders' tabs): shown and in front, per tab
  const [code, setCode] = useState<Partial<Record<HubTabKey, { on: boolean; front: boolean }>>>({});
  const codeOn = !!tab.code && !!agent && !!PROJECTS[agent] && !!code[w.tab]?.on, codeFront = codeOn && !!code[w.tab]?.front;
  const [opened, setOpened] = useState<string[]>([]); // a Code Server frame, once shown, stays (hidden on the other tabs)
  const project = agent ? PROJECTS[agent] : undefined;
  if (codeFront && project && !opened.includes(project)) setOpened([...opened, project]); // adjusted while rendering, as React advises
  const [frameReloads, setFrameReloads] = useState<Record<string, number>>({});
  const body = bodyOf({ tab: w.tab, agent, codeFront, boardsOff: boards.off, loading: boards.loading, error: boards.error, hasData: !!boards.data, slides: slides.length });
  const inline = body === "chat"; // the boards switched off: the chat box in their place
  const empty = body === "empty" && keeps;
  // no board yet, or an empty one: the chat box open
  const chatAgent = w.chat?.agent;
  useEffect(() => { if (shown && agent && empty && chatAgent !== agent) showChat(agent); }, [shown, agent, empty, chatAgent]);
  useEffect(() => { if (shown) setBoardsOff(boards.off); }, [shown, boards.off]);

  // what the user is looking at, for each line typed (lookingAt.ts): said again after every render while the window is open
  const looking = windowLooking({
    tab: tab.title, agent, name: agent ? nameOf(agent) : undefined, boardsOff: boards.off, missing: missing || !keeps, slides, i,
    plan: plans ? w.plan : null, codeServer: codeFront ? project : undefined,
  });
  useEffect(() => { setWindowLooking(w.open ? () => (plans && planLook.current ? { ...looking, plan: planLook.current } : looking) : null); });
  useEffect(() => () => setWindowLooking(null), []);
  // a call on: the hub is told when what the user looks at changes (another tab, slide, plan)
  const lookKey = JSON.stringify(looking);
  useEffect(() => { if (callOn()) lookingChanged(block()); }, [lookKey]); // eslint-disable-line react-hooks/exhaustive-deps -- block(): the page's, read at the change
  const askCall = () => { if (!talk) return; if (talking) toggleChat(talk); else setAsking(true); };
  const yesCall = () => { setAsking(false); if (!talk) return; showChat(talk); void startCall(talk, block()); };

  const refresh = () => { if (codeFront && project) setFrameReloads((r) => ({ ...r, [project]: (r[project] ?? 0) + 1 })); else setReload((n) => n + 1); };
  const onKey = (a: KeyAction) => {
    if (asking) { if (a === "yes") yesCall(); else if (a === "close" || a === "chat") setAsking(false); return; }
    if (plans && plansKeys.current?.(a)) return;
    if (a === "next-tab") showTab(nextTab(w.tab));
    else if (a === "full-screen") setFullScreen(!w.max);
    else if (a === "refresh") refresh();
    else if (a === "close") closeHubWindow();
    else if (a === "chat") askCall();
    else if (a === "read") { if (body === "slides" && agent) reader.toggle(); }
    else if (["prev", "next", "first", "last"].includes(a) && !codeFront && slides.length) go(slideAfter(a, i, slides.length));
  };
  useEffect(() => { keysRef.current = onKey; });

  // dragged by the header (not by its buttons), the grabbed point kept inside the browser window
  const [off, setOff] = useState({ x: 0, y: 0 });
  const onHead = (e: ReactPointerEvent) => {
    if (w.max || e.button !== 0 || (e.target as Element).closest("button, a, input, select, label")) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, from = off;
    const move = (m: PointerEvent) => setOff({ x: from.x + Math.min(Math.max(m.clientX, 0), window.innerWidth) - x0, y: from.y + Math.min(Math.max(m.clientY, 0), window.innerHeight) - y0 });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  if (!w.open) return null;
  const chatShown = !!talk && w.chat?.agent === talk && !w.chat.hidden;
  const Avatar = talk ? CHAT_AGENTS[talk]?.Avatar : undefined;
  return (
    <>
      <div hidden={w.min}>
        <div className="fixed inset-0 bg-black/40 z-[55]" /* a click here does nothing: only ✕ or Esc closes the window */ />
        <div role="dialog" aria-modal={false} aria-labelledby="hub-window-title" data-testid="hub-window" data-tab={w.tab} data-max={w.max ? "true" : "false"}
          className="bg-base-100 text-base-content shadow-2xl flex flex-col z-[60] fixed"
          style={w.max ? { inset: 0 } : { top: "50%", left: "50%", transform: `translate(calc(-50% + ${off.x}px), calc(-50% + ${off.y}px))`, width: "min(1140px, calc(100vw - 16px))", height: "min(90vh, 900px)", borderRadius: 8 }}>
          <div className="flex items-center gap-2 border-b border-base-300 px-3 py-2 select-none" style={{ cursor: w.max ? undefined : "move" }} onPointerDown={onHead} data-testid="hub-window-head">
            <h2 id="hub-window-title" className="text-sm font-semibold flex-1 truncate">
              AI Hub<span className="opacity-60 font-normal"> · {tab.title}{talk ? ` · ${nameOf(talk)}` : ""}{codeFront && project ? ` · Code Server · ${project}` : ""}</span>
            </h2>
            <button type="button" className="btn btn-outline btn-xs" data-testid="hub-window-refresh" aria-keyshortcuts="U" title={codeFront ? "Reload the Code Server (U)" : plans ? "Read the plans again now (U)" : "Read the board again now (U)"} onClick={refresh}>↻<Key k="U" /></button>
            <button type="button" className="btn btn-outline btn-xs" data-testid="hub-window-min" aria-keyshortcuts="Alt+1" title="Minimize (Alt+1, anywhere): a bar at the bottom left keeps the window as it is; a click on it or Alt+1 brings it back" onClick={() => setMinimized(true)}>▁<Key k="Alt+1" /></button>
            <button type="button" className="btn btn-outline btn-xs" data-testid="hub-window-max" aria-pressed={w.max} aria-keyshortcuts="M" title={w.max ? "Normal size (M)" : "Full screen (M)"} onClick={() => setFullScreen(!w.max)}>{w.max ? "❐" : "⛶"}<Key k="M" /></button>
            <button type="button" className="btn btn-outline btn-xs" data-testid="hub-window-close" aria-keyshortcuts="Escape" title="Close (Esc): the chat box stays" onClick={closeHubWindow}>✕<Key k="Esc" /></button>
          </div>
          <div role="tablist" className="tabs tabs-bordered px-3 pt-1 text-sm">
            {HUB_TABS.map((t) => (
              <button key={t.key} type="button" role="tab" className={`tab ${w.tab === t.key ? "tab-active" : ""}`} aria-selected={w.tab === t.key} data-testid={`hub-tab-${t.key}`}
                title={`${t.title}${t.agents.length ? ` (${t.agents.map(nameOf).join(" or ")})` : ""} (N: the tabs in turn)`} onClick={() => showTab(t.key)}>
                {t.icon} {t.title}{w.tab === t.key && <Key k="N" />}
              </button>
            ))}
          </div>
          <div className="p-3 flex-1 min-h-0 flex flex-col">
            {codeOn && (
              <div role="tablist" className="tabs tabs-boxed tabs-xs mb-2 self-start" data-testid="hub-inner-tabs">
                <button type="button" role="tab" className={`tab ${codeFront ? "" : "tab-active"}`} aria-selected={!codeFront} data-testid="hub-inner-board" onClick={() => setCode((m) => ({ ...m, [w.tab]: { on: true, front: false } }))}>Kanban board</button>
                <button type="button" role="tab" className={`tab ${codeFront ? "tab-active" : ""}`} aria-selected={codeFront} data-testid="hub-inner-code" onClick={() => setCode((m) => ({ ...m, [w.tab]: { on: true, front: true } }))}>Code Server</button>
              </div>
            )}
            <div className="flex-1 min-h-0 flex flex-col" style={{ display: codeFront ? "flex" : "none" }}>
              {opened.map((p) => (
                <iframe key={`${p}#${frameReloads[p] ?? 0}`} src={appUrl(codeServerOn(p))} title={`The Code Server on ${p}`} data-testid="hub-code-frame" data-folder={p}
                  className="border border-base-300 flex-1 min-h-0 w-full" style={{ display: codeFront && p === project ? "block" : "none", background: "#1e1e1e" }} allow="clipboard-read; clipboard-write" />
              ))}
            </div>
            {body !== "code" && (body === "plans" ? (
              <PlansTab asked={w.plan} shownPath={w.plan?.path} reload={reload} active={shown} boards={boards.off ? null : boards.data} keysRef={plansKeys}
                onView={onPlanView} onImplement={implement} />
            ) : body === "chat" && agent ? (
              <ChatPanel agent={agent} block={block} inline />
            ) : body === "error" ? (
              <div className="alert alert-error text-sm" role="alert" data-testid="hub-board-error">Could not read the Kanban board: {boards.error}</div>
            ) : body === "loading" ? (
              <div className="m-auto"><span className="loading loading-spinner" /></div>
            ) : body === "empty" && agent ? (
              <div className="m-auto text-center opacity-80 max-w-md" data-testid="hub-board-empty">
                <div className="text-lg">{board ? `${nameOf(agent)}'s board has no card yet.` : `${nameOf(agent)} has no Kanban board yet.`}</div>
                <div className="text-sm mt-1 opacity-80">{nameOf(agent)} makes a card for each task you give: ask in the chat box, or send /board-add with a list of tasks.</div>
              </div>
            ) : (
              <>
                {!!board?.problems.length && <div className="alert alert-warning text-xs py-1 mb-2" data-testid="hub-board-problems" title={board.problems.join("\n")}>The board file has {board.problems.length} problem{board.problems.length === 1 ? "" : "s"}: {nameOf(agent!)} fixes them with /board-org-lint.</div>}
                <ReadAloudBar r={reader} name={nameOf(agent!)} />
                <BoardDeck slides={slides} i={i} onGo={go} onPlan={openPlanTodo} />
              </>
            ))}
          </div>
          <div className="flex items-center gap-3 border-t border-base-300 px-3 py-2 flex-wrap">
            {w.tab === "builders" && (
              <div className="join" role="radiogroup" aria-label="Whose board" data-testid="hub-builder-switch">
                {tab.agents.map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={w.builder === a} className={`btn btn-xs join-item ${w.builder === a ? "btn-primary" : "btn-outline"}`} data-testid={`hub-builder-${a}`}
                    onClick={() => setBuilder(a)}>{nameOf(a)} · {BUILDER_LABEL[a]}</button>
                ))}
              </div>
            )}
            {tab.code && project && (
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer" title={`A second tab: the Code Server on ${nameOf(agent!)}'s project (${project})`}>
                <input type="checkbox" className="checkbox checkbox-xs" data-testid="hub-show-code" checked={codeOn} onChange={(e) => { const on = e.target.checked; setCode((m) => ({ ...m, [w.tab]: { on, front: on } })); e.currentTarget.blur(); }} />
                Show Code Server
              </label>
            )}
            <div className="flex-1" />
            <Links links={linksOf(w.tab, agent, nameOf, appUrl)} />
            {talk && !inline && asking && (
              <div className="flex items-center gap-2 text-sm" data-testid="hub-call-ask">
                <span>Start a call with {nameOf(talk)} about {plans ? "the plan shown" : tab.what}?</span>
                <button type="button" className="btn btn-success btn-xs" data-testid="hub-call-yes" aria-keyshortcuts="Y" onClick={yesCall}>Yes<Key k="Y" /></button>
                <button type="button" className="btn btn-outline btn-xs" data-testid="hub-call-no" aria-keyshortcuts="Escape" onClick={() => setAsking(false)}>No<Key k="Esc" /></button>
              </div>
            )}
            {talk && !inline && (
              <button type="button" className="btn btn-ghost btn-sm p-0 gap-0 rounded-full" data-testid="hub-avatar" data-agent={talk} data-on={chatShown ? "true" : "false"} aria-pressed={chatShown} aria-keyshortcuts="A"
                data-call={talking ? "on" : "off"} data-pose={talking ? call.pose : undefined}
                style={talking ? { boxShadow: `0 0 0 3px ${POSE[call.pose].ink}` } : chatShown ? undefined : { filter: "grayscale(1)", opacity: 0.6 }}
                title={talking ? `In a call with ${nameOf(talk)}, ${POSE[call.pose].word}: A shows or hides its chat box` : `Talk with ${nameOf(talk)} about ${plans ? "the plan shown" : tab.what} (A): a call, voice or typed, in the chat box at the bottom right; with each line ${nameOf(talk)} gets the ${codeFront ? "Code Server's folder" : plans ? "plan file and the slide" : "card"} shown`}
                onClick={askCall}>
                {Avatar && <Avatar size={36} />}<Key k="A" />
              </button>
            )}
          </div>
        </div>
      </div>
      {w.min && (
        <button type="button" className="btn btn-sm shadow rounded-full fixed left-4 bottom-4 z-[70] max-w-[min(420px,calc(100vw-32px))]" data-testid="hub-window-bar" aria-keyshortcuts="Alt+1"
          title="Bring the AI Hub window back (Alt+1 anywhere)" onClick={() => setMinimized(false)}>
          <span className="truncate"><b>AI Hub</b> · {tab.title}</span><span aria-hidden="true">▴</span><Key k="Alt+1" />
        </button>
      )}
    </>
  );
}
