import { useMemo, useState, type KeyboardEvent } from "react";
import { accepted, ghostOf, suggestions, type SlashCommand } from "./slashCommands";

/**
 * The slash-command help of a box: while the text is one word that starts with "/", the commands that fit it (`sug`, shown by SlashMenu) and
 * the rest of the first one in grey (`ghost`). `keys` is the box's onKeyDown: arrows choose, Tab (or Enter on a command not complete yet)
 * completes, Esc closes the list; any other key goes on as usual.
 */
export function useSlashBox(text: string, setText: (t: string) => void, all: SlashCommand[]) {
  const [sel, setSel] = useState(0), [off, setOff] = useState(false);
  const sug = useMemo(() => (off ? [] : suggestions(text, all)), [off, text, all]);
  const at = Math.min(sel, Math.max(0, sug.length - 1));
  const pick = (c: SlashCommand) => { setText(accepted(c)); setSel(0); };
  /** Call when the text was typed: the list starts again from the first command and opens again after an Esc. */
  const changed = () => { setSel(0); setOff(false); };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (!sug.length || e.nativeEvent.isComposing) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setSel((at + (e.key === "ArrowDown" ? 1 : sug.length - 1)) % sug.length); return true; }
    if (e.key === "Escape") { e.preventDefault(); setOff(true); return true; }
    if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && sug[at].name !== text.trim())) { e.preventDefault(); pick(sug[at]); return true; }
    return false;
  };
  return { sug, at, setSel, pick, changed, keys, ghost: ghostOf(text, all) };
}
