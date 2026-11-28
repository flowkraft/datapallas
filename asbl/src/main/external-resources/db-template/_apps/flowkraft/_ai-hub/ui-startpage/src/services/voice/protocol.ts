/*
 * The lines an agent can put in a reply in a call or a meeting to say something about what the user said (the agents' shared memory spelling.md
 * and meetings.md). They are not spoken and not shown as reply text: the page shows the first as a tag and the second as a "Did you mean?" window.
 *   UserAutocorrectedBy<Name>: <the phrase as the agent understood it>
 *   DidYouMean: {"heard":"<phrase>","options":["<A>","<B>"]}
 *   HandOffTo: <Name>          (a meeting: the question fits that colleague better; they answer next)
 *   InviteToMeeting: <Name>    (the user asked to bring that colleague in: they join at once; a call becomes a meeting)
 *   LeaveMeeting               (alone on its line: the user told the agent it can leave the meeting)
 *   NoReply                    (alone on its line: the message was not for the agent, or it has nothing to add: nothing is said or shown)
 */
export type Protocol =
  | { kind: "autocorrect"; by: string; phrase: string }
  | { kind: "did-you-mean"; heard: string; options: string[] }
  | { kind: "handoff"; to: string }
  | { kind: "invite"; who: string }
  | { kind: "leave" }
  | { kind: "silence" };

const AUTO = /^UserAutocorrectedBy([\p{L}]+):\s*(\S.*)$/u;
const DYM = /^DidYouMean:\s*(\{.*\})\s*$/;
const HANDOFF = /^HandOffTo:\s*([\p{L}][\p{L} '-]{0,30})\.?$/u;
const INVITE = /^InviteToMeeting:\s*([\p{L}][\p{L} '-]{0,30})\.?$/u;
const SILENCE = /^NoReply\.?$/i;
const LEAVE = /^LeaveMeeting\.?$/;
const MARKERS = ["UserAutocorrectedBy", "DidYouMean:", "HandOffTo:", "InviteToMeeting:", "LeaveMeeting", "NoReply"];

export function parseProtocolLine(line: string): Protocol | null {
  const l = line.trim();
  if (SILENCE.test(l)) return { kind: "silence" };
  if (LEAVE.test(l)) return { kind: "leave" };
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
