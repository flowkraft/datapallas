import { altDigit, shortcutLetter, sizeKey } from "./keys";

/*
 * The AI Hub window's keys (the letter alone while not typing, Alt+the letter anywhere; keys.ts):
 *   G            opens the window on Athena's tab, on every page (shown or minimized, it comes back on her tab)
 *   Alt+1        minimizes the window to its bar, or brings it back; not open: opens it
 *   Alt+2        shows or minimizes the chat box (none yet: the tab's agent's)
 *   Alt+3        kept for a call's todo list
 * and while the window is shown:
 *   A            the chat box with the tab's agent, shown or minimized
 *   N            the next tab        M   full screen and back        U   read the board again now        Esc   close
 *   ← →          the slide before / after; Shift+← Shift+→ the first / last
 *   + -          the chat box bigger / smaller
 * Typing in the chat box, the letters are typed: only Alt+ works there. A dialog over the window (aria-modal) takes the keys first.
 */
export type KeyAction =
  | "open" | "toggle-min" | "chat-box" | "chat" | "next-tab" | "full-screen" | "refresh" | "close"
  | "prev" | "next" | "first" | "last" | "bigger" | "smaller";
export type KeyLike = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing" | "repeat" | "defaultPrevented">;
/** Where the key was pressed: `shown` the window is open and not minimized; `typing` in a field; `inChat` in the chat box; `dialog` a dialog is over the window. */
export type KeyPlace = { open: boolean; shown: boolean; typing: boolean; inChat: boolean; dialog: boolean };

export function windowKey(e: KeyLike, at: KeyPlace): KeyAction | null {
  if (e.isComposing || e.defaultPrevented) return null;
  const ev = e as KeyboardEvent;
  const digit = e.repeat ? 0 : altDigit(ev);
  if (digit === 1) return "toggle-min";
  if (digit === 2) return "chat-box";
  if (digit) return null; // Alt+3 …: not the window's
  const letter = shortcutLetter(ev, at.typing);
  if (letter === "g" && !e.repeat && !at.dialog && (!at.shown || !at.typing)) return "open";
  if (!at.shown || at.dialog) return null;
  if (at.inChat && !e.altKey) return null; // typed in the chat box
  if (e.key === "Escape" && !e.altKey && !e.ctrlKey && !e.metaKey) return "close";
  if (e.repeat && letter) return null;
  switch (letter) {
    case "a": return "chat";
    case "n": return "next-tab";
    case "m": return "full-screen";
    case "u": return "refresh";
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
