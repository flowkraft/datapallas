/*
 * The lines an agent can put in a reply in a call or a meeting to say something about what the user said (the agents' shared memory spelling.md
 * and meetings.md). They are not spoken and not shown as reply text: the page shows the first as a tag and the second as a "Did you mean?" window.
 *   UserAutocorrectedBy<Name>: <the phrase as the agent understood it>
 *   DidYouMean: {"heard":"<phrase>","options":["<A>","<B>"]}
 *   HandOffTo: <Name>          (a meeting: the question fits that colleague better; they answer next)
 *   InviteToMeeting: <Name>    (the user asked to bring that colleague in: they join at once; a call becomes a meeting)
 *   LeaveMeeting               (alone on its line: the user told the agent it can leave the meeting)
 *   NoReply                    (alone on its line: the message was not for the agent, or it has nothing to add: nothing is said or shown)
 *   WhisperJunk                (the user's newest message was speech-to-text noise; WhisperJunk: «<its opening words>» names an older one)
 *   React: <emoji>             (one of 👍 👎 😀 😍 😕 😡 on the newest message not its own; React: <emoji> «<its opening words>» on another)
 * Those two are the feedback on messages (src/services/feedback/feedback.ts): the others in the meeting are told at their next turn.
 * The todo list of the call or meeting (todo.ts), only while the user made one with /todolist; never spoken or shown:
 *   TodoAdd: <task>   TodoAdd for <Name>: <task>   TodoEdit <n>: <words>   TodoRemove <n>   TodoAssign <n>: <Name>   TodoStart <n>
 *   TodoFinished <n>   TodoDone <n>   TodoReopen <n>   TodoNote <n>: <words>   TodoGo <n>   TodoGo <n>: <Name>
 *   TodoSticky: <words>   TodoSticky <n>: <words>   TodoUnstick <n>
 */
export type Protocol =
  | { kind: "autocorrect"; by: string; phrase: string }
  | { kind: "did-you-mean"; heard: string; options: string[] }
  | { kind: "handoff"; to: string }
  | { kind: "invite"; who: string }
  | { kind: "leave" }
  | { kind: "silence" }
  | { kind: "junk"; words?: string }
  | { kind: "react"; emoji: string; words?: string }
  | { kind: "todo"; op: TodoOp; ids: number[]; text?: string; who?: string };
export type TodoOp = "add" | "edit" | "remove" | "assign" | "start" | "finished" | "done" | "reopen" | "note" | "go" | "sticky" | "unstick";

const AUTO = /^UserAutocorrectedBy([\p{L}]+):\s*(\S.*)$/u;
const DYM = /^DidYouMean:\s*(\{.*\})\s*$/;
const HANDOFF = /^HandOffTo:\s*([\p{L}][\p{L} '-]{0,30})\.?$/u;
const INVITE = /^InviteToMeeting:\s*([\p{L}][\p{L} '-]{0,30})\.?$/u;
const SILENCE = /^NoReply\.?$/i;
const LEAVE = /^LeaveMeeting\.?$/;
/** A quote of a message's opening words: 8 to 200 characters, in «» or "" or bare. */
const QUOTE = String.raw`(?:«([^»]{8,200})»|"([^"]{8,200})"|([^\s«"].{6,198}\S))`;
const JUNK = new RegExp(String.raw`^WhisperJunk(?::\s*${QUOTE})?\s*\.?$`, "u");
const REACT = new RegExp(String.raw`^React:\s*(👍|👎|😀|😍|😕|😡)(?:\s+${QUOTE})?\s*$`, "u");
const TODO = /^(?:[-*]\s+)?Todo(Add|Edit|Remove|Assign|Start|Finished|Done|Reopen|Note|Go|Sticky|Unstick)\b\s*(.*)$/;
/** A colleague's name in a todo line (the agents' names are Latin letters). */
const NAME = "[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F '-]{0,30}";
const TODO_WORDS = ["Add", "Edit", "Remove", "Assign", "Start", "Finished", "Done", "Reopen", "Note", "Go", "Sticky", "Unstick"];
const MARKERS = ["UserAutocorrectedBy", "DidYouMean:", "HandOffTo:", "InviteToMeeting:", "LeaveMeeting", "NoReply", "WhisperJunk", "React:", ...["", "- ", "* "].flatMap((b) => TODO_WORDS.map((w) => `${b}Todo${w}`))];

/** A todo line (todo.ts): the numbers it names (#4, 4, 5 and 6) and its words; null when it is not one after all. */
function todoLine(l: string): Protocol | null {
  const m = TODO.exec(l);
  if (!m) return null;
  const op = m[1].toLowerCase() as TodoOp, rest = m[2].trim();
  if (op === "add") {
    const a = new RegExp(`^(?:for\\s+(${NAME}?)\\s*)?:\\s*(\\S.*)$`).exec(rest);
    return a ? { kind: "todo", op, ids: [], text: a[2].trim().slice(0, 500), ...(a[1] ? { who: a[1].trim() } : {}) } : null;
  }
  if (op === "sticky") { // a sticky note of the list: without a number the first one (TodoSticky: Next Action: ...)
    const s = /^(?:#?(\d+)\s*:|:)?\s*(\S.*)$/.exec(rest);
    return s ? { kind: "todo", op, ids: s[1] ? [Number(s[1])] : [], text: s[2].trim().slice(0, 300) } : null;
  }
  if (op === "unstick" && !rest) return { kind: "todo", op, ids: [1] };
  const n = /^:?\s*#?(\d+(?:\s*(?:,|and|&)\s*#?\d+)*)\s*(?:(?::|\bto\b|\u2014|-)\s*(.*?))?\s*\.?$/.exec(rest);
  if (!n) return null;
  const ids = n[1].split(/\s*(?:,|and|&)\s*/).map((x) => Number(x.replace("#", ""))).filter((x) => Number.isInteger(x) && x > 0);
  const text = (n[2] ?? "").replace(/^["\u201c\u00ab]|["\u201d\u00bb]$/g, "").trim();
  if (!ids.length) return null;
  if (op === "assign") return new RegExp(`^${NAME}$`).test(text) ? { kind: "todo", op, ids, who: text } : null;
  if (op === "go") return { kind: "todo", op, ids, ...(new RegExp(`^${NAME}$`).test(text) ? { who: text } : {}) }; // whom the user named, if they did
  if (op === "edit" || op === "note") return text ? { kind: "todo", op, ids: ids.slice(0, 1), text: text.slice(0, op === "edit" ? 500 : 200) } : null;
  return { kind: "todo", op, ids, ...(text ? { text: text.slice(0, 200) } : {}) };
}

export function parseProtocolLine(line: string): Protocol | null {
  const l = line.trim();
  if (SILENCE.test(l)) return { kind: "silence" };
  if (LEAVE.test(l)) return { kind: "leave" };
  const j = JUNK.exec(l);
  if (j) { const w = (j[1] ?? j[2] ?? j[3])?.trim(); return { kind: "junk", ...(w ? { words: w } : {}) }; }
  const r = REACT.exec(l);
  if (r) { const w = (r[2] ?? r[3] ?? r[4])?.trim(); return { kind: "react", emoji: r[1], ...(w ? { words: w } : {}) }; }
  if (TODO.test(l)) return todoLine(l);
  const h = HANDOFF.exec(l);
  if (h) return { kind: "handoff", to: h[1].trim() };
  const inv = INVITE.exec(l);
  if (inv) return { kind: "invite", who: inv[1].trim() };
  const a = AUTO.exec(l);
  if (a) return { kind: "autocorrect", by: a[1], phrase: a[2].trim().slice(0, 500) };
  const d = DYM.exec(l);
  if (d) {
    try {
      const j = JSON.parse(d[1]) as { heard?: unknown; options?: unknown };
      const options = Array.isArray(j.options) ? j.options.filter((o): o is string => typeof o === "string" && !!o.trim()).map((o) => o.trim().slice(0, 300)).slice(0, 2) : [];
      if (typeof j.heard === "string" && options.length === 2) return { kind: "did-you-mean", heard: j.heard.trim().slice(0, 500), options };
    } catch { /* not valid: stays ordinary text */ }
  }
  return null;
}

/** Could this beginning of a line still turn into a protocol line? Then it is held back until the line is complete. */
const mayBeProtocol = (partial: string) => MARKERS.some((m) => m.startsWith(partial) || partial.startsWith(m));

/**
 * Streaming filter: text goes in as the agent writes it, ordinary text comes out at once, protocol lines are taken out and returned in `found`.
 * A line that merely starts like a protocol line is held until its end; if it was not one it is passed on unchanged.
 */
export class ProtocolFilter {
  private line = "";
  /** Nothing of the current line has been passed on yet (only then can it still be a protocol line). */
  private atStart = true;
  push(delta: string): { text: string; found: Protocol[] } {
    let text = "";
    const found: Protocol[] = [];
    for (const ch of delta) {
      if (!this.atStart) { text += ch; if (ch === "\n") this.atStart = true; continue; }
      if (ch === "\n") {
        const p = parseProtocolLine(this.line);
        if (p) found.push(p); else text += this.line + "\n";
        this.line = "";
        continue;
      }
      this.line += ch;
      if (!mayBeProtocol(this.line)) { text += this.line; this.line = ""; this.atStart = false; }
    }
    return { text, found };
  }
  /** After the last delta: the held line, if any. */
  flush(): { text: string; found: Protocol[] } {
    const p = parseProtocolLine(this.line);
    const out = p ? { text: "", found: [p] } : { text: this.line, found: [] };
    this.line = "";
    return out;
  }
}

/** What a whole reply holds: its text without the protocol lines, and those lines. */
export function splitProtocol(reply: string): { text: string; found: Protocol[] } {
  const f = new ProtocolFilter(), a = f.push(reply), b = f.flush();
  return { text: (a.text + b.text).trim(), found: [...a.found, ...b.found] };
}
