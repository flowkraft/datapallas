/*
 * What can be said aloud of an agent's markdown (no model): the words a person would say. Code blocks, tables and web
 * addresses are left out silently; the agent decides what to say about them. Client-safe: the call's brain (src/services/voice/call.ts) and
 * "Read it aloud" (lib/voice/readAloud.ts) both use it.
 */
type Lang = "en" | "ro";
export type SpokenItem = { kind: "sentence"; text: string; lang: Lang | undefined };

const LINK = /\[([^\]]*)\]\([^)]*\)/g;

/** Reduces one line of markdown to the words a person would say. */
export function plainLine(line: string): string {
  return line
    .replace(LINK, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
    .replace(/^\s*>\s?/, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_]+)[*_](?=[\s).,!?]|$)/g, "$1$2")
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A whole markdown text as the lines to read aloud (one per heading, list item or paragraph line), code blocks and tables left out. */
export function speakable(md: string): string {
  const out: string[] = [];
  let fence = "";
  for (const raw of md.split("\n")) {
    const fm = /^\s*(`{3,}|~{3,})/.exec(raw);
    if (fm) { if (!fence) fence = fm[1]; else if (raw.trim() === fence) fence = ""; continue; }
    if (fence || /^\s*\|.*\|\s*$/.test(raw)) continue;
    const t = plainLine(raw);
    if (t) out.push(t);
  }
  return out.join("\n");
}

/**
 * Streaming spoken-form converter: feed the reply's text deltas, get back the sentences to say; code blocks and tables are left out.
 * Complete lines only are converted; a sentence is cut at . ! ? … (or at a line end).
 */
export class SpokenForm {
  private buf = "";
  private inFence = false;
  private inTable = false;
  private pending = "";
  private fence = "";

  push(delta: string): SpokenItem[] {
    this.buf += delta;
    const out: SpokenItem[] = [];
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      this.line(line, out);
    }
    // a complete sentence inside the unfinished line is spoken at once (the first audio must not wait for the reply's end)
    if (!this.inFence && !this.inTable && this.buf && !/^\s*(\||```|~~~)/.test(this.buf)) {
      const ends = Array.from(this.buf.matchAll(/[.!?…]+\s+/g));
      if (ends.length) {
        const last = ends[ends.length - 1];
        const upto = last.index! + last[0].length;
        const head = this.buf.slice(0, upto);
        this.buf = this.buf.slice(upto);
        const text = plainLine(head);
        if (text) { this.pending += (this.pending ? " " : "") + text; this.cut(out, false); }
      }
    }
    return out;
  }

  /** The end of the reply: whatever is left is a last line. */
  flush(): SpokenItem[] {
    const out: SpokenItem[] = [];
    if (this.buf) { this.line(this.buf, out); this.buf = ""; }
    this.cut(out, true);
    return out;
  }

  private line(raw: string, out: SpokenItem[]) {
    // a fence is 3+ backticks or tildes and ends with the same mark (so a snippet of markdown can hold ``` lines inside a ```` fence)
    const fm = /^\s*(`{3,}|~{3,})/.exec(raw);
    if (fm && (!this.inFence || (raw.trim() === fm[1] && fm[1][0] === this.fence[0] && fm[1].length >= this.fence.length))) {
      this.cut(out, true);
      if (!this.inFence) this.fence = fm[1];
      this.inFence = !this.inFence;
      return;
    }
    if (this.inFence) return;
    if (/^\s*\|.*\|\s*$/.test(raw) || /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(raw)) {
      if (!this.inTable) this.cut(out, true);
      this.inTable = true;
      return;
    }
    this.inTable = false;
    const text = plainLine(raw);
    if (!text) { this.cut(out, true); return; }
    this.pending += (this.pending ? " " : "") + text;
    this.cut(out, false);
  }

  private cut(out: SpokenItem[], all: boolean) {
    const re = /^([\s\S]*?[.!?…]+)(?=\s|$)\s*/;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.pending))) {
      const s = m[1].trim();
      this.pending = this.pending.slice(m[0].length);
      if (/\p{L}|\d/u.test(s)) out.push({ kind: "sentence", text: s, lang: undefined });
    }
    if (all) {
      const s = this.pending.trim();
      this.pending = "";
      if (/\p{L}|\d/u.test(s)) out.push({ kind: "sentence", text: s, lang: undefined });
    }
  }
}
