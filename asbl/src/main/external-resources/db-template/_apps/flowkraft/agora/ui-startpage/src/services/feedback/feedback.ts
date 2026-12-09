import { dbAll, dbGet, dbRun, dbTx } from "../../../lib/db";
import { editKey, excerptOf, isReaction, refOf, type Edit, type Mark } from "../../../lib/feedback/feedbackRef";

/*
 * Feedback on messages, in a chat (scope `chat:<agent>`: its chat page, the Agora window and its calls) or a meeting (`room:<room>`):
 *  - a reaction (one of REACTIONS, one per person per message; the same again takes it back),
 *  - WhisperJunk on the user's message: it was speech-to-text noise; the agents ignore it (the user, or an agent, sets it; the user takes it off),
 *  - the user's correction of their own message (a chat's; a meeting's goes through the meeting, meetingRoom.ts editLine).
 * Nobody is answered for it: each agent concerned is told at its next turn, in a block in front of the turn's message (openaiHandler.ts
 * runTurn); a turn that fails before any answer gives the block back for the next one. A reaction on an agent's reply goes to that agent;
 * a mark on the user's message to the members of the chat or meeting but the one who set it.
 * Kept in the hub's SQLite (lib/db: feedback_mark, feedback_edit, feedback_pending). A meeting's marks go with the meeting (deleteVoiceRooms);
 * a chat's marks and corrections, and what an agent was never told, after 60 days.
 */
export const SCOPE = /^(chat:[a-z0-9_-]{1,64}|room:[A-Za-z0-9_.:-]{1,120})$/;
export const MEMBER = /^[a-z0-9_-]{1,64}$/;
export const USER = "user";
const KEEP_MS = 60 * 24 * 3600 * 1000;
const PENDING_MAX = 100;
const TEXT_MAX = 4000;

export type Pending = {
  kind: "junk" | "unjunk" | "react" | "unreact" | "edit";
  /** Who did it ("user" or an agent's key); `on`: whose message it is about. */
  by: string; on: string; excerpt: string; ref: string; at: number;
  emoji?: string; to?: string; whisper?: boolean;
};

let prunedAt = 0;
function prune(now: number) {
  if (now - prunedAt < 3600 * 1000) return;
  prunedAt = now;
  const before = now - KEEP_MS;
  dbRun("DELETE FROM feedback_mark WHERE scope LIKE 'chat:%' AND at < ?", before);
  dbRun("DELETE FROM feedback_edit WHERE at < ?", before);
  dbRun("DELETE FROM feedback_pending WHERE at < ?", before);
}

const parse = <T>(s: string): T | null => { try { return JSON.parse(s) as T; } catch { return null; } };

/** The marks and corrections of a chat or meeting. */
export function feedbackOf(scope: string): { marks: Mark[]; edits: Edit[] } {
  const marks = dbAll<{ data: string }>("SELECT data FROM feedback_mark WHERE scope = ? ORDER BY at", scope).map((r) => parse<Mark>(r.data)).filter((m): m is Mark => !!m);
  const edits = dbAll<{ data: string }>("SELECT data FROM feedback_edit WHERE scope = ? ORDER BY at", scope).map((r) => parse<Edit>(r.data)).filter((e): e is Edit => !!e);
  return { marks, edits };
}

function markFor(scope: string, text: string, who: string): Mark {
  const ref = refOf(text);
  const row = dbGet<{ data: string }>("SELECT data FROM feedback_mark WHERE scope = ? AND ref = ?", scope, ref);
  return (row && parse<Mark>(row.data)) || { ref, who, excerpt: excerptOf(text), reacts: {} };
}
function saveMark(scope: string, m: Mark, now: number) {
  if (!m.junk && !Object.keys(m.reacts).length) { dbRun("DELETE FROM feedback_mark WHERE scope = ? AND ref = ?", scope, m.ref); return; }
  dbRun("INSERT INTO feedback_mark (scope, ref, data, at) VALUES (?, ?, ?, ?) ON CONFLICT(scope, ref) DO UPDATE SET data = excluded.data, at = excluded.at", scope, m.ref, JSON.stringify(m), now);
}

/** Each agent named is told `p` at its next turn (its newest PENDING_MAX kept). */
function tell(agents: string[], p: Pending) {
  for (const a of new Set(agents)) {
    if (!MEMBER.test(a) || a === USER) continue;
    if (p.kind === "edit") dbRun("DELETE FROM feedback_pending WHERE agent = ? AND json_extract(data, '$.kind') IN ('edit', 'junk', 'unjunk') AND json_extract(data, '$.ref') = ?", a, p.ref); // the newest words only; a junk mark of the old ones is moot
    dbRun("INSERT INTO feedback_pending (agent, data, at) VALUES (?, ?, ?)", a, JSON.stringify(p), p.at);
    dbRun("DELETE FROM feedback_pending WHERE agent = ? AND id NOT IN (SELECT id FROM feedback_pending WHERE agent = ? ORDER BY id DESC LIMIT ?)", a, a, PENDING_MAX);
  }
}

export type Done = { ok: true } | { ok: false; error: string };
const clip = (t: string) => t.slice(0, TEXT_MAX);

/** WhisperJunk on (or off) the user's message `text`, by the user or an agent; `members`: who is in the chat or meeting (told, but `by`). */
export function setJunk(scope: string, by: string, text: string, on: boolean, members: string[], now = Date.now()): Done {
  if (!text.trim()) return { ok: false, error: "That message has no words to mark." };
  return dbTx(() => {
    prune(now);
    const m = markFor(scope, clip(text), USER);
    if (on === !!m.junk) return { ok: true } as Done;
    if (on) m.junk = { by, at: now }; else delete m.junk;
    saveMark(scope, m, now);
    tell(members.filter((a) => a !== by), { kind: on ? "junk" : "unjunk", by, on: USER, excerpt: m.excerpt, ref: m.ref, at: now });
    return { ok: true } as Done;
  });
}

/** `by`'s reaction on the message `text` of `who` (the user or an agent): `emoji`, or none (taken back). */
export function setReact(scope: string, by: string, text: string, who: string, emoji: string | null, members: string[], now = Date.now()): Done {
  if (emoji !== null && !isReaction(emoji)) return { ok: false, error: "A reaction is one of 👍 👎 😀 😍 😕 😡." };
  if (!text.trim()) return { ok: false, error: "That message has no words to react to." };
  if (who === by) return { ok: false, error: "Nobody reacts to their own message." };
  return dbTx(() => {
    prune(now);
    const m = markFor(scope, clip(text), who);
    if ((m.reacts[by] ?? null) === emoji) return { ok: true } as Done;
    if (emoji) m.reacts[by] = emoji; else delete m.reacts[by];
    saveMark(scope, m, now);
    const to = who === USER ? members : [who];
    tell(to.filter((a) => a !== by), { kind: emoji ? "react" : "unreact", by, on: who, excerpt: m.excerpt, ref: m.ref, at: now, ...(emoji ? { emoji } : {}) });
    return { ok: true } as Done;
  });
}

/** The user corrects their own message `from` (as sent) in a chat: it now reads `to`; the chat's agent is told. */
export function setEdit(scope: string, from: string, to: string, whisper: boolean, members: string[], now = Date.now()): Done {
  const f = clip(from.trim()), t = clip(to.trim());
  if (!f || !t) return { ok: false, error: "A correction needs the message and its new words." };
  return dbTx(() => {
    prune(now);
    if (t === f) dbRun("DELETE FROM feedback_edit WHERE scope = ? AND key = ?", scope, editKey(f));
    else dbRun("INSERT INTO feedback_edit (scope, key, data, at) VALUES (?, ?, ?, ?) ON CONFLICT(scope, key) DO UPDATE SET data = excluded.data, at = excluded.at", scope, editKey(f), JSON.stringify({ from: f, to: t, at: now, ...(whisper ? { whisper: true } : {}) } satisfies Edit), now);
    tellEdit(members, f, t, whisper, now);
    return { ok: true } as Done;
  });
}

/** The agents named are told that the user's message `from` now reads `to` (a chat's correction, or a meeting's line its readers had read). */
export function tellEdit(agents: string[], from: string, to: string, whisper: boolean, now = Date.now()) {
  tell(agents, { kind: "edit", by: USER, on: USER, excerpt: excerptOf(from, 300), ref: refOf(from), at: now, to: excerptOf(to, 1000), ...(whisper ? { whisper: true } : {}) });
}

/**
 * Clean The Message History of an agent (systemClean.ts cleanAgent, "history"): its chat's marks and corrections go with the
 * messages they were on, and so does all it was never told, as a meeting's marks go with the meeting (lib/db deleteVoiceRooms).
 * Left behind, a mark met the same words again in the cleaned chat: a reaction given again took the old one back.
 */
export function forgetChatFeedback(agent: string): void {
  dbTx(() => {
    dbRun("DELETE FROM feedback_mark WHERE scope = ?", `chat:${agent}`);
    dbRun("DELETE FROM feedback_edit WHERE scope = ?", `chat:${agent}`);
    dbRun("DELETE FROM feedback_pending WHERE agent = ?", agent);
  });
}

/** What the agent has not been told yet, taken (it is no longer waiting). */
export function takeFeedback(agent: string): Pending[] {
  try {
    return dbTx(() => {
      const rows = dbAll<{ data: string }>("SELECT data FROM feedback_pending WHERE agent = ? ORDER BY id", agent);
      if (rows.length) dbRun("DELETE FROM feedback_pending WHERE agent = ?", agent);
      return rows.map((r) => parse<Pending>(r.data)).filter((p): p is Pending => !!p);
    });
  } catch { return []; }
}

/** A turn that failed before answering anything: what it took waits for the next one. */
export function giveBackFeedback(agent: string, items: Pending[]) {
  try { dbTx(() => { for (const p of items) dbRun("INSERT INTO feedback_pending (agent, data, at) VALUES (?, ?, ?)", agent, JSON.stringify(p), p.at); }); } catch { /* best effort */ }
}

/**
 * The block in front of the agent's turn ("" for nothing): the newest of each kind of thing per message and person, the ones that cancel
 * out (a reaction taken back, a junk mark taken off) left out. `nameOf`: an agent's name; `me`: the agent told.
 */
export function feedbackBlock(items: Pending[], me: string, nameOf: (key: string) => string): string {
  const cls = (k: Pending["kind"]) => (k === "edit" ? "edit" : k === "react" || k === "unreact" ? "react" : "junk");
  const first = new Map<string, Pending>(), last = new Map<string, Pending>();
  for (const p of items) { const k = `${cls(p.kind)}|${p.ref}|${p.by}`; if (!first.has(k)) first.set(k, p); last.delete(k); last.set(k, p); }
  const who = (k: string) => (k === USER ? "the user" : k === me ? "you" : nameOf(k));
  const whose = (p: Pending) => (p.on === me ? "your reply" : p.on === USER ? "the user's message" : `${nameOf(p.on)}'s message`);
  const lines: string[] = [];
  for (const [k, p] of last) {
    const was = first.get(k)!;
    if (p.kind === "unreact" && was.kind === "react" && was !== p) continue; // given and taken back: nothing happened
    if (p.kind === "unjunk" && was.kind === "junk" && was !== p) continue;
    if (p.kind === "junk") lines.push(`- WhisperJunk: ${who(p.by)} marked ${whose(p)} «${p.excerpt}» as speech-to-text noise. Ignore that message: do not answer it, do not act on it.`);
    else if (p.kind === "unjunk") lines.push(`- Not junk: ${who(p.by)} took the WhisperJunk mark off ${whose(p)} «${p.excerpt}»; it was real. Answer it now if you skipped it.`);
    else if (p.kind === "react") lines.push(`- ${p.emoji} from ${who(p.by)} on ${whose(p)} «${p.excerpt}»`);
    else if (p.kind === "unreact") lines.push(`- ${who(p.by)} took back the reaction on ${whose(p)} «${p.excerpt}»`);
    else lines.push(`- Edited: the user corrected their earlier message «${p.excerpt}»; it now reads «${p.to}». ${p.whisper ? "It was spoken, so the first words were what speech-to-text heard." : "It was typed."} Take the new words as the message: if your answer to it would change, say so.`);
  }
  if (!lines.length) return "";
  return `[Feedback since your last turn, on earlier messages named by their opening words. It needs no reply of its own, except that a correction can change an answer you gave.]\n${lines.join("\n")}`;
}

/**
 * An agent's own WhisperJunk or React line in a call or meeting (protocol.ts): on the message its quote opens (`words`), else on the newest
 * one not its own (WhisperJunk: the user's only). `lines`: the conversation so far, oldest first.
 */
export function agentMark(scope: string, by: string, p: { kind: "junk" } | { kind: "react"; emoji: string }, words: string | undefined, lines: { who: string; text: string }[], members: string[]): Done {
  const q = words ? refOf(words) : "";
  const fits = (l: { who: string; text: string }) => l.who !== by && (p.kind !== "junk" || l.who === USER) && !!l.text.trim();
  const target = [...lines].reverse().find((l) => fits(l) && (!q || refOf(l.text).startsWith(q.slice(0, Math.min(q.length, 40)))));
  if (!target) return { ok: false, error: "no such message" };
  return p.kind === "junk" ? setJunk(scope, by, target.text, true, members) : setReact(scope, by, target.text, target.who, p.emoji, members);
}

