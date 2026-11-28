import { altDigit, shortcutLetter, sizeKey } from "./keys";

/*
 * The AI Hub window's keys (the letter alone while not typing, Alt+the letter anywhere; keys.ts):
 *   P            opens the window on Athena's tab, on every page (shown or minimized, it comes back on her tab); not Alt+P: the Prompts window
 *   Alt+1        minimizes the window to its bar, or brings it back; not open: opens it
 *   Alt+2        shows or minimizes the chat box (none yet: the tab's agent's)
 *   Alt+3        the todo list of the call or meeting on now (HubWindowHost)
 * and while the window is shown:
 *   A            a call with the tab's agent: "Start a call …? Yes No" (Y yes, Esc no); once it is on, its chat box shown or minimized
 *   R            read the slide shown aloud (a Plans slide, an agent tab's card), in the agent's voice; again: pause and go on
 *   N            the next tab        M   full screen and back        U   read the board again now        Esc   close
 *   ← →          the slide before / after; Shift+← Shift+→ the first / last
 *   + -          the chat box bigger / smaller
 * and on the Plans tab:
 *   S            the plan as slides or whole        W   edit the part shown (or the whole plan); in the editor Ctrl+S saves, Esc or Alt+W ends it
 * Typing in the chat box, the letters are typed: only Alt+ works there. In a plan's editor only Alt+1 and Alt+2 are the window's (the editor
 * has its own keys). A dialog over the window (aria-modal) takes the keys first.
 */
export type KeyAction =
  | "open" | "toggle-min" | "chat-box" | "chat" | "next-tab" | "full-screen" | "refresh" | "close"
  | "prev" | "next" | "first" | "last" | "bigger" | "smaller" | "plan-view" | "plan-edit" | "read" | "yes";
export type KeyLike = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing" | "repeat" | "defaultPrevented">;
/** Where the key was pressed: `shown` the window is open and not minimized; `typing` in a field; `inChat` in the chat box; `inEditor` in a plan's
 * editor (Plans tab); `dialog` a dialog is over the window. */
export type KeyPlace = { open: boolean; shown: boolean; typing: boolean; inChat: boolean; inEditor?: boolean; dialog: boolean };

export function windowKey(e: KeyLike, at: KeyPlace): KeyAction | null {
  if (e.isComposing || e.defaultPrevented) return null;
  const ev = e as KeyboardEvent;
  const digit = e.repeat ? 0 : altDigit(ev);
  if (digit === 1) return "toggle-min";
  if (digit === 2) return "chat-box";
  if (digit) return null; // Alt+3 …: not the window's
  if (at.inEditor) return null; // the plan's editor: its own keys
  const letter = shortcutLetter(ev, at.typing);
  if (letter === "p" && !e.altKey && !e.repeat && !at.dialog) return "open"; // Alt+P is the Prompts window's (PromptsModal.tsx)
  if (!at.shown || at.dialog) return null;
  if (at.inChat && !e.altKey) return null; // typed in the chat box
  if (e.key === "Escape" && !e.altKey && !e.ctrlKey && !e.metaKey) return "close";
  if (e.repeat && letter) return null;
  switch (letter) {
    case "a": return "chat";
    case "n": return "next-tab";
    case "m": return "full-screen";
    case "u": return "refresh";
    case "s": return "plan-view";
    case "w": return "plan-edit";
    case "r": return "read";
    case "y": return "yes";
  }
  const size = sizeKey(ev, at.typing); // before the letters: + and - are one-character keys too
  if (size) return size > 0 ? "bigger" : "smaller";
  if (letter || at.typing || e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === "ArrowLeft") return e.shiftKey ? "first" : "prev";
  if (e.key === "ArrowRight") return e.shiftKey ? "last" : "next";
  return null;
}

/** The slide to show after a slide key: `i` the one shown, `count` how many. */
export function slideAfter(action: KeyAction, i: number, count: number): number {
  const last = Math.max(0, count - 1);
  if (action === "first") return 0;
  if (action === "last") return last;
  if (action === "prev") return Math.max(0, i - 1);
  if (action === "next") return Math.min(last, i + 1);
  return i;
}
