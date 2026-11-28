import { useEffect, useRef } from "react";

/*
 * The AI Hub's one-letter shortcuts, in one way everywhere: the letter alone while not typing, Alt+the letter anywhere (while typing too, as
 * Alt never types a letter). Alt+1, Alt+2 and Alt+3 work anywhere: the AI Hub window (Alt+1), its chat box (Alt+2), the todo list of a call or meeting (Alt+3).
 */

/** What takes typing: a page's letter keys leave it alone. */
export const TYPING = "input, textarea, select, [contenteditable='true']";
export const typingIn = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.(TYPING);

/**
 * The letter of a one-letter shortcut ("" when `e` is none): Alt+the letter anywhere, or the letter alone while not typing (`typing`: the
 * caller's own test, if it has one). Never with Ctrl or Cmd (Ctrl+Alt is AltGr, which types letters on some keyboards), nor Alt with Shift.
 * Alt+ goes by the key's place (code): the same key on any layout.
 */
export function shortcutLetter(e: KeyboardEvent, typing = typingIn(e.target)): string {
  if (e.ctrlKey || e.metaKey || e.isComposing) return "";
  if (e.altKey) return !e.shiftKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : "";
  return e.key.length === 1 && !typing ? e.key.toLowerCase() : "";
}

/** Alt+1 … Alt+9 (the keypad's too): the digit, 0 for none. */
export function altDigit(e: KeyboardEvent): number {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return 0;
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  return m ? Number(m[1]) : 0;
}

/** + and - (the keypad's too) while not typing: the chat box bigger or smaller (1, -1; 0 for neither). */
export function sizeKey(e: KeyboardEvent, typing = typingIn(e.target)): number {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || typing) return 0;
  return e.key === "+" || e.code === "NumpadAdd" ? 1 : e.key === "-" || e.code === "NumpadSubtract" ? -1 : 0;
}

/** A one-letter shortcut that opens something (P: the AI Hub window): Alt+P, or P while not typing; not with a dialog open, nor held down;
 * `when`, asked at the press: it is this page's to take now. */
export function usePageKey(letter: string, run: () => void, when?: () => boolean) {
  const now = useRef({ run, when });
  useEffect(() => { now.current = { run, when }; });
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (shortcutLetter(e) !== letter || e.repeat || e.defaultPrevented || document.querySelector("[aria-modal='true']") || now.current.when?.() === false) return;
      e.preventDefault(); now.current.run();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [letter]);
}
