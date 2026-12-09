/**
 * The Up / Down history of the Agora's chat boxes: Up brings back the lines sent before, newest first, to send again as they
 * are or changed; Down goes back towards the newest, and past it to what was being typed. No React here, so it is tested
 * alone (sent-history.test.ts); useSentHistory.ts keeps the lines and wires the keys.
 *
 * In a box of several lines the arrows still move the caret: they browse only from the first line (Up) or the last
 * line (Down). A line brought back and not changed yet is browsed past with no caret moves, however many lines it has.
 */

/** The lines a box keeps, oldest first. */
export const MAX_SENT = 100;

/** Where the browsing is: `at` -1 is the box's own text (`draft`, kept when Up is first pressed); 0 the newest line, 1 the one before…
 * `shown` is the line put in the box, so a box changed since (typed in, sent, a prompt inserted) starts again from the newest. */
export interface Browse { at: number; draft: string; shown: string }
export const NOT_BROWSING: Browse = { at: -1, draft: "", shown: "" };

/** `sent` with `text` added as the newest line: nothing blank, not twice in a row, the newest MAX_SENT kept. */
export function withSent(sent: readonly string[], text: string): string[] {
  const t = text.trim();
  if (!t) return [...sent];
  const next = sent[sent.length - 1] === t ? [...sent] : [...sent, t];
  return next.slice(-MAX_SENT);
}

/** The box as the key finds it. */
export interface BoxState { value: string; selectionStart: number; selectionEnd: number }

/** What Up or Down does to the box: the text to show and the browsing after it, or null when the key does its usual job. */
export function browseSent(sent: readonly string[], was: Browse, key: string, box: BoxState): { text: string; browse: Browse } | null {
  if (key !== "ArrowUp" && key !== "ArrowDown") return null;
  if (!sent.length) return null;
  const browsing = was.at !== -1 && box.value === was.shown;
  const b = browsing ? was : NOT_BROWSING;
  if (!browsing) {
    if (box.selectionStart !== box.selectionEnd) return null; // a selection: the arrows shrink or move it
    const before = box.value.slice(0, box.selectionStart), after = box.value.slice(box.selectionEnd);
    if (key === "ArrowUp" ? before.includes("\n") : after.includes("\n")) return null; // the caret moves between the lines
  }
  if (key === "ArrowUp") {
    const at = Math.min(b.at + 1, sent.length - 1);
    if (at === b.at) return { text: b.shown, browse: b }; // the oldest line: it stays
    const text = sent[sent.length - 1 - at];
    return { text, browse: { at, draft: b.at === -1 ? box.value : b.draft, shown: text } };
  }
  if (b.at === -1) return null; // Down with nothing brought back: the usual caret move
  const at = b.at - 1;
  if (at === -1) return { text: b.draft, browse: NOT_BROWSING };
  const text = sent[sent.length - 1 - at];
  return { text, browse: { ...b, at, shown: text } };
}

/** Where a box's lines are kept in the browser. */
export const sentKey = (scope: string) => `datapallas.chat-sent.${scope}`;

/** A box's lines as kept, oldest first; nothing kept, or not readable, is none. */
export function readSent(store: Pick<Storage, "getItem">, scope: string): string[] {
  try {
    const v: unknown = JSON.parse(store.getItem(sentKey(scope)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-MAX_SENT) : [];
  } catch {
    return [];
  }
}

/** Keeps a box's lines; false when the browser would not (private window, storage full or blocked). */
export function writeSent(store: Pick<Storage, "setItem">, scope: string, sent: readonly string[]): boolean {
  try {
    store.setItem(sentKey(scope), JSON.stringify(sent.slice(-MAX_SENT)));
    return true;
  } catch {
    return false;
  }
}
