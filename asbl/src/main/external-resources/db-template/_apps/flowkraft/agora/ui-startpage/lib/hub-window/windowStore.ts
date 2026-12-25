import { useSyncExternalStore } from "react";
import { FIRST_TAB, agentOfTab, tabOfAgent, type HubTabKey } from "./tabs";

/*
 * The Agora window's state, one for the whole app (the layout's HubWindowHost shows it on every page): open or not, minimized to its bar, full
 * screen, the tab, whose board the Grails / Next.js tab shows, and the chat box (whose, shown or minimized). Closing the window leaves the chat
 * box as it is: a turn on its way goes on.
 */
export type ChatBoxState = { agent: string; hidden: boolean };
export type HubWindowState = {
  open: boolean; min: boolean; max: boolean; tab: HubTabKey; builder: string;
  chat: ChatBoxState | null;
  /** The plan the Plans tab shows (or is asked to: a board card's tag names one of its TODOs, the Plans view of /agents picks it), and its agent
   * (the one in charge of it, planIndex.ts writerOf): the chat box of the Plans tab is that agent's. */
  plan: { path: string; todo?: number; ask?: number } | null;
  planAgent: string | null;
  /** The Kanban boards' screens are switched off (/api/agent-boards answered 404): the tabs show the chat box in place of the slides. */
  boardsOff: boolean;
  /** The page has a button for the chat box in its own bar (ChatButton.tsx): none floats over it. */
  docked: boolean;
};

const START: HubWindowState = { open: false, min: false, max: false, tab: FIRST_TAB, builder: "hermes", chat: null, plan: null, planAgent: null, boardsOff: false, docked: false };
let state: HubWindowState = START;
const subs = new Set<() => void>();
const set = (patch: Partial<HubWindowState>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const hubWindow = () => state;
export const subscribeHubWindow = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useHubWindow = () => useSyncExternalStore(subscribeHubWindow, hubWindow, hubWindow);

/** Opens the window, shown (not minimized): on `agent`'s tab when it has one, else on `tab`, else on Athena's (G always opens Athena's). */
export function openHubWindow(o: { tab?: HubTabKey; agent?: string } = {}) {
  const byAgent = o.agent ? tabOfAgent(o.agent) : undefined;
  const tab = byAgent ?? o.tab ?? FIRST_TAB;
  set({ open: true, min: false, tab, ...(byAgent === "builders" && o.agent ? { builder: o.agent } : {}) });
}
/** The agent whose Chat is the hub's chat box (one with a tab: Athena, Hephaestus, Hermes, Apollo), or null (/agents?chat=<agent>, a card's Chat). */
export const windowAgent = (agent: string | null | undefined) => (agent && tabOfAgent(agent) ? agent : null);
/** A chat with `agent`: its chat box shown, the Agora window left as it is (P opens that). False for an agent with no tab (its Chat is its
 * own page). */
export function openAgentChat(agent: string | null | undefined): boolean {
  const a = windowAgent(agent);
  if (!a) return false;
  set({ chat: { agent: a, hidden: false } });
  return true;
}
export const closeHubWindow = () => set({ open: false, min: false });
/** Alt+1: minimized to its bar, or back; not open: opened (on Athena's tab). */
export function toggleMinimized() {
  if (!state.open) openHubWindow();
  else set({ min: !state.min });
}
export const setMinimized = (min: boolean) => set({ min });
export const setFullScreen = (max: boolean) => set({ max });
export const showTab = (tab: HubTabKey) => set({ tab });
export const setBuilder = (builder: string) => set({ builder });
/** A board card's plan tag: the Plans tab, on that TODO. */
let asks = 0;
export const openPlanTodo = (path: string, todo?: number) => set({ tab: "plans", plan: { path, ...(todo ? { todo, ask: ++asks } : {}) } });
/** The Plans view of /agents: the window open on the Plans tab, on that plan. */
export function openPlan(path: string) { openHubWindow({ tab: "plans" }); set({ plan: { path } }); }
/** The plan the Plans tab shows now (picked in its list, or opened at first) and its agent. */
export function showPlan(path: string, agent: string) {
  if (state.plan?.path !== path) set({ plan: { path }, planAgent: agent });
  else if (state.planAgent !== agent) set({ planAgent: agent });
}

/** The agent of the tab shown: on Plans the agent of the plan shown (none before one shows). */
export const tabAgent = (s = state) => (s.tab === "plans" ? s.planAgent ?? undefined : agentOfTab(s.tab, s.builder));

/** A (and the avatar): the chat box with the tab's agent shown, or minimized when it is already shown; another agent's box makes way for it. */
export function toggleChat(agent: string) {
  const c = state.chat;
  if (c && c.agent === agent) set({ chat: { agent, hidden: !c.hidden } });
  else set({ chat: { agent, hidden: false } });
}
/** Alt+2: the chat box shown or minimized; with none yet, the tab's agent's (Athena's with the window closed). */
export function toggleChatBox() {
  const c = state.chat;
  if (c) set({ chat: { ...c, hidden: !c.hidden } });
  else set({ chat: { agent: tabAgent() ?? "athena", hidden: false } });
}
export const showChat = (agent: string) => set({ chat: { agent, hidden: false } });
export const closeChat = () => set({ chat: null });
export const setChatDocked = (docked: boolean) => set({ docked });

/** For the tests: the window as it is at the start. */
export const resetHubWindow = () => set(START);
export const setBoardsOff = (boardsOff: boolean) => { if (boardsOff !== state.boardsOff) set({ boardsOff }); };
/** The chat box of `agent` is the window's tab itself (the boards switched off, its tab shown): no floating one then. */
export const chatInline = (agent: string, s = state) => s.open && !s.min && s.boardsOff && s.tab !== "plans" && tabAgent(s) === agent;
