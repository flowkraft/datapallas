import { useEffect, useRef, useSyncExternalStore } from "react";

/*
 * The Prompts window, from anywhere: Alt+P (PromptsModal.tsx, mounted once in the layout) opens it on the agent the page is with (the chat box's
 * agent, the chat page's agent). A page says who that is, and how to put a prompt into its text box, with usePromptsContext.
 */
export type PromptsContext = { agent?: string; insert?: (text: string) => void };

let open: { agent?: string } | null = null;
const stack: { id: number; ctx: { current: PromptsContext } }[] = [];
let ids = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** The page's own context (the one registered last wins: the window's chat box over the page under it). */
export const promptsContext = (): PromptsContext => stack[stack.length - 1]?.ctx.current ?? {};
/** Opens the window; `agent` preselects that agent in the menu (else the page's agent). */
export function openPrompts(agent?: string) { open = { agent: agent ?? promptsContext().agent }; emit(); }
export function closePrompts() { if (open) { open = null; emit(); } }
export function togglePrompts() { if (open) closePrompts(); else openPrompts(); }
export const usePromptsOpen = () => useSyncExternalStore(subscribe, () => open, () => null);

/** Registers the page's agent and its text box for as long as the page (or the chat box) is there. `insert` may change at every render. */
export function usePromptsContext(ctx: PromptsContext) {
  const ref = useRef(ctx);
  useEffect(() => { ref.current = ctx; });
  useEffect(() => {
    const entry = { id: ++ids, ctx: ref };
    stack.push(entry);
    return () => { const i = stack.findIndex((e) => e.id === entry.id); if (i >= 0) stack.splice(i, 1); };
  }, []);
}

/** Puts a prompt into a text box: as it is when the box is empty, else after what is already there. */
export const withPrompt = (box: string, prompt: string) => (box.trim() ? `${box.replace(/\s+$/, "")}\n\n${prompt}` : prompt);
