/*
 * How a message is named for its feedback (src/services/feedback/feedback.ts), the same on the pages and in the hub: a chat or a room keeps no
 * ids that last, so a message is known by its opening words. `ref`: its first 40 characters, spaces made one and lower case; an agent may
 * quote fewer (at least 8), and a mark whose ref starts the message's ref is that message's. A correction is known by the first 400.
 */
export const REACTIONS = ["👍", "👎", "😀", "😍", "😕", "😡"] as const;
export type Reaction = (typeof REACTIONS)[number];
export const isReaction = (x: unknown): x is Reaction => typeof x === "string" && (REACTIONS as readonly string[]).includes(x);

/** A mark on a message: its WhisperJunk mark (the user's message was speech-to-text noise) and the reactions, one per person. `who`: whose message. */
export type Mark = { ref: string; who: string; excerpt: string; junk?: { by: string; at: number }; reacts: Record<string, string> };
/** The user's correction of their own message: `from` its first words as sent, `to` the new ones; `whisper`: it was spoken (speech-to-text). */
export type Edit = { from: string; to: string; at: number; whisper?: boolean };

const flat = (t: string) => t.replace(/\s+/g, " ").trim();
export const REF_CHARS = 40;
export const REF_MIN = 8;
export const refOf = (text: string) => flat(text).toLowerCase().slice(0, REF_CHARS);
export const editKey = (text: string) => flat(text).toLowerCase().slice(0, 400);
export const excerptOf = (text: string, n = 90) => { const t = flat(text); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** The mark of a message: the one of its own ref, else the longest one that starts it (an agent's short quote). */
export function markOf(marks: Mark[], text: string): Mark | undefined {
  const r = refOf(text);
  return marks.find((m) => m.ref === r) ?? marks.filter((m) => m.ref.length >= REF_MIN && r.startsWith(m.ref)).sort((a, b) => b.ref.length - a.ref.length)[0];
}

/** The correction of a message (by its words as sent). */
export const editOf = (edits: Edit[], text: string) => { const k = editKey(text); return edits.find((e) => editKey(e.from) === k); };
