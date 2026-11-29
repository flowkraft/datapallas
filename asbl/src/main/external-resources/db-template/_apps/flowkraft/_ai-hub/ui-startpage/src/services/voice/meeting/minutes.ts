import { BOARD_AGENTS } from "../../../../lib/agent-board/boardFormat";
import { kanbanBoardsOn } from "../../agent-board/boardReader";
import { droppedAt, editedText, patchRoom, roomDoc, rowsOf, shownMinutes, type MinutesDoc, type Row } from "../history";

/*
 * The Minutes of Meeting. When a meeting ends (End meeting, a hang-up, a closed tab, a hub restart that the next Continue closes) one agent
 * writes the minutes from the transcript and they are sent to everyone who was in the room (meeting.ts end). A meeting in which nothing was
 * said gets none, and nothing is sent to anybody.
 *   The hub writes the header (title, date, who was in the room, the room's id): facts, never left to a model. Its times are in the time
 *   zone of the user's page (the hub's own clock is UTC in its container), named after them.
 *   The writer writes four sections: Summary, Decisions, Action items, Open questions. Its answer is checked for the four headings.
 *   Who writes: the facilitator; else the first participant.
 *   Where they live: beside the room's log in the hub's SQLite (history.ts), removed with it. The user may correct them afterwards (the
 *   History); the agents are not sent the correction.
 */
export type Facts = {
  room: string; title: string; mode: "voice" | "text"; startedAt: number; endedAt: number; tz?: string;
  participants: { key: string; name: string }[]; observers: { key: string; name: string }[]; facilitator?: string;
  lines: { speaker: string; text: string }[];
};
export const MINUTES_MAX_CHARS = 20000;
export const USER = "the user (the human)";

export const getMinutes = (room: string): MinutesDoc | null => shownMinutes(roomDoc(room).minutes);
export const putMinutes = (room: string, doc: MinutesDoc) => { try { patchRoom(room, { minutes: doc }); } catch { /* best effort, like the rest of the History */ } };

/** The facilitator; else the first participant. */
export const writerOf = (f: { participants: string[]; facilitator?: string }) => f.facilitator ?? f.participants[0];

/** A time zone the page sent (Intl's name of it, "Europe/Berlin"), when it is one; else undefined (the minutes are then in UTC). */
export function zoneOf(tz: unknown): string | undefined {
  if (typeof tz !== "string" || !tz || tz.length > 64) return undefined;
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: tz }).resolvedOptions().timeZone; } catch { return undefined; }
}

/** The day and time of `ms` in the time zone `tz` (UTC without one). */
export function stamp(ms: number, tz?: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zoneOf(tz) ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** The header the hub writes: the facts of the meeting. */
export function header(f: Facts): string {
  const a = stamp(f.startedAt, f.tz), b = stamp(f.endedAt, f.tz), zone = zoneOf(f.tz) ?? "UTC";
  const when = (a.day === b.day ? `${a.day}, ${a.time}-${b.time}` : `${a.day} ${a.time} - ${b.day} ${b.time}`) + ` (${zone})`;
  const room = ["The user", ...f.participants.map((p) => p.name + (p.key === f.facilitator ? " (facilitator)" : ""))].join(", ");
  return [
    `* ${f.title.replace(/\s+/g, " ").trim() || "Meeting"}`,
    `  Date: ${when} · ${f.mode === "text" ? "Text" : "Voice"}`,
    `  In the room: ${room}`,
    ...(f.observers.length ? [`  Observers: ${f.observers.map((o) => o.name).join(", ")} (listen only)`] : []),
    `  Transcript: ${f.room}`,
  ].join("\n");
}

const SECTIONS = ["Summary", "Decisions", "Action items", "Open questions"] as const;

/** What the writer is asked: the four sections, in org-mode, nothing else. */
export const FORMAT = `** Summary
   - 3 to 6 short points, in the order they came up

** Decisions
   - What was decided, and by whom (nearly always the user)

** Action items
   | Task | Owner | By |
   |------+-------+----|
   | the task, in a few words | who takes it | YYYY-MM-DD |

** Open questions
   - Asked, but not answered in the meeting`;

const TRANSCRIPT_MAX_CHARS = 60000;
export function transcriptOf(f: Facts): string {
  const name = (k: string) => (k === "user" ? USER : [...f.participants, ...f.observers].find((p) => p.key === k)?.name ?? k);
  const rows = f.lines.map((l) => `${name(l.speaker)}: ${l.text}`);
  let dropped = 0;
  while (rows.join("\n").length > TRANSCRIPT_MAX_CHARS && rows.length > 1) { rows.shift(); dropped++; }
  return (dropped ? `(${dropped} earlier line${dropped === 1 ? " is" : "s are"} left out here)\n` : "") + rows.join("\n");
}

const RULES = `Use only what was said: nothing invented. Keep it short. Write each item in the words of the meeting. Owner is a person who was in the room (an agent's name, or the user). By is a date YYYY-MM-DD only when one was said, else "-". If a section has nothing, write "- none". An action item is something someone is to do after the meeting; a thing only discussed is a point of the summary.`;

/** The request to the writer: after its closing catch-up in a live meeting, or with the transcript attached (Write minutes in the History). */
export function writerRequest(f: Facts, o: { withTranscript?: boolean; extra?: string } = {}): string {
  return `You are the one who writes the Minutes of Meeting for "${f.title}". Write them now, as your whole answer: exactly these four sections in org-mode, starting with "** Summary", and no text before or after, no code fence, no header (the hub adds it).\n\n${FORMAT}\n\n${RULES}` +
    (o.extra ? `\n\n${o.extra}` : "") +
    (o.withTranscript ? `\n\nThe transcript of the meeting:\n\n${transcriptOf(f)}` : "");
}

export const REMINDER = `Your answer was not only the minutes. Answer again with exactly four sections in org-mode and nothing else, starting with "** Summary", then "** Decisions", "** Action items", "** Open questions".`;

/** The four sections from an answer (a code fence or a line before the first heading is dropped); undefined when one heading is missing. */
export function sectionsOf(reply: string): string | undefined {
  const t = reply.replace(/```[a-z-]*\n?/gi, "").replace(/\r\n?/g, "\n");
  const at = t.search(/^\*\*\s+Summary\s*$/im);
  if (at < 0) return undefined;
  const body = t.slice(at).trim();
  let from = 0;
  for (const s of SECTIONS) {
    const m = new RegExp(`^\\*\\*\\s+${s}\\s*$`, "im").exec(body.slice(from));
    if (!m) return undefined;
    from += m.index + m[0].length;
  }
  return body.slice(0, MINUTES_MAX_CHARS);
}

export const compose = (f: Facts, sections: string) => `${header(f)}\n\n${sections}\n`;

/** What each agent is asked to do with the minutes: an agent with a Kanban board (while the boards are on) adds its items to To Do; the others only read. */
export function whatToDo(agent: string): string {
  if (kanbanBoardsOn() && (BOARD_AGENTS as readonly string[]).includes(agent)) return "Make sure to update your Kanban board (if needed): add the action items that are yours to To Do (skill kanban-board) and do not start them.";
  return "For your information.";
}

export const minutesMessage = (f: { title: string; room: string }, text: string, agent: string) =>
  `Here are the Minutes of Meeting for "${f.title}" (${f.room}). ${whatToDo(agent)}\n\n${text}`;

// ---------------------------------------------------------------- a meeting rebuilt from its log (Write minutes, Continue)

/** The facts of a finished meeting, rebuilt from its log; undefined for a call and for a meeting in which nothing was said. */
export function factsFromRows(room: string, rows: Row[], names: (key: string) => string): Facts | undefined {
  const at = rows.findIndex((e) => e.type === "meeting.start");
  if (at < 0) return undefined;
  const d = rows[at].data ?? {};
  const keys = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const after = rows.slice(at + 1);
  const joined = after.filter((e) => e.type === "meeting.join").map((e) => String(e.agent));
  const participants = [...keys(d.participants), ...joined].filter((k, i, all) => all.indexOf(k) === i).map((key) => ({ key, name: names(key) }));
  const observers = keys(d.observers).filter((k) => !participants.some((p) => p.key === k)).map((key) => ({ key, name: names(key) }));
  const lines: Facts["lines"] = [];
  const dropped = droppedAt(rows);
  rows.forEach((e, i) => {
    if (i <= at || e.type !== "meeting.line" || dropped.has(i)) return;
    const text = String(e.data.text ?? "");
    lines.push({ speaker: String(e.data.speaker), text: e.data.speaker === "user" ? editedText(rows, i, text) : text });
  });
  if (!lines.length || !participants.length) return undefined;
  const end = [...after].reverse().find((e) => e.type === "meeting.end");
  const topic = typeof d.topic === "string" && d.topic.trim() ? d.topic.trim() : "";
  return {
    room, mode: d.mode === "text" ? "text" : "voice", startedAt: rows[at].ts, endedAt: (end ?? rows[rows.length - 1]).ts, participants, observers,
    ...(typeof d.facilitator === "string" ? { facilitator: d.facilitator } : {}), ...(zoneOf(d.tz) ? { tz: zoneOf(d.tz) } : {}),
    title: topic || `Meeting with ${[...participants, ...observers].map((p) => p.name).join(", ")}`, lines,
  };
}

export type Ask = (agent: string, text: string) => Promise<{ reply: string; failed?: string | null }>;

/** The writer is asked for the minutes, with the transcript, and they are stored ("ok" or "failed"); the caller stored "writing". Nothing is sent to the agents.
 * `mine`: the time of the caller's "writing" (/plan-write in a meeting that goes on): stored only while that is still the room's, so an End that began
 * meanwhile keeps its own minutes of the whole meeting. */
export async function writeMinutesNow(room: string, f: Facts, writer: string, ask: Ask, pauseMs = 3000, mine?: number): Promise<MinutesDoc> {
  const done = (doc: MinutesDoc) => { if (mine === undefined || roomDoc(room).minutes?.at === mine) putMinutes(room, doc); return doc; };
  try {
    let error = "the answer did not have the four sections";
    let req = writerRequest(f, { withTranscript: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await ask(writer, req);
      if (out.failed && !out.reply) { error = out.failed; await new Promise((r) => setTimeout(r, pauseMs)); continue; }
      const s = sectionsOf(out.reply);
      if (s) return done({ state: "ok", at: Date.now(), writer, text: compose(f, s) });
      req = REMINDER;
    }
    return done({ state: "failed", at: Date.now(), writer, error });
  } catch (e) { return done({ state: "failed", at: Date.now(), writer, error: String((e as Error)?.message || e) }); }
}

/** "Write minutes" in the History: a finished meeting that has none. Nothing is sent to the agents. `wrapping`: it is being wrapped up now
 * (its minutes are being written and sent: rooms.ts isClosing), the refusal to give. */
export function writeStandalone(room: string, names: (key: string) => string, ask: Ask, live: boolean, wrapping?: string): { ok: true } | { ok: false; status: number; error: string } {
  if (live) return { ok: false, status: 409, error: "This meeting is still on. End it first." };
  if (wrapping) return { ok: false, status: 409, error: wrapping };
  const f = factsFromRows(room, rowsOf(room), names);
  if (!f) return { ok: false, status: 404, error: "Nothing was recorded in this meeting, so there are no minutes." };
  const cur = getMinutes(room);
  if (cur?.state === "writing") return { ok: false, status: 409, error: "The minutes are being written." };
  if (cur?.state === "ok") return { ok: false, status: 409, error: "The minutes are already written." };
  const writer = writerOf({ participants: f.participants.map((p) => p.key), facilitator: f.facilitator });
  putMinutes(room, { state: "writing", at: Date.now(), writer });
  void writeMinutesNow(room, f, writer, ask);
  return { ok: true };
}

/** The user corrected the minutes (the History): kept as theirs, marked edited. */
export function correctMinutes(room: string, text: string): { ok: true } | { ok: false; status: number; error: string } {
  const cur = getMinutes(room);
  if (!cur || cur.state !== "ok") return { ok: false, status: 409, error: "There are no written minutes to correct." };
  if (!text.trim() || text.length > MINUTES_MAX_CHARS) return { ok: false, status: 400, error: `The minutes are 1 to ${MINUTES_MAX_CHARS} characters.` };
  putMinutes(room, { ...cur, text, edited: true, at: Date.now() });
  return { ok: true };
}
