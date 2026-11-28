import { SpokenForm } from "../../../lib/voice/spokenForm";
import { splitMessage } from "../../../lib/voice/parts";
import { withLookingAt } from "../../../lib/hub-window/lookingAt";

/*
 * The brain of one call: the user and one agent, in a LiveKit room. The voice worker hears and speaks; this decides. It holds what the user
 * said (the worker's utterances, in the order they were spoken, a place kept for each one still in the speech to text) and what they typed,
 * and gives the agent everything that waits in ONE turn, through the agent's own queue (door "voice"), like any other door. The reply streams
 * to the page as text and, sentence by sentence (its spoken form: no code, no tables, no addresses), to the worker to say.
 *
 * Nothing goes to the agent while the user is speaking (the worker tells when the voice starts and stops; a voice that never says it stopped
 * is let go after TALK_MS). The user's words over the agent's voice cut it off: the worker says up to which turn (barge), and the rest of
 * those turns is no longer said, only shown.
 *
 * Messages: to the worker on topic "voice-ctl" (speak, listen, mode, stop, drop-voice); to the page on "voice-ui" (user, thinking, reply,
 * reply-end, played, cut, mode, notice, ended); a long one in parts (lib/voice/parts.ts).
 */
export type Mode = "voice" | "text";
export type TurnResult = { text: string; failed: string | null };
export type CallDeps = {
  send: (room: string, topic: "voice-ctl" | "voice-ui", m: Record<string, unknown>) => Promise<void> | void;
  turn: (agent: string, message: string, signal: AbortSignal, onText: (t: string) => void) => Promise<TurnResult>;
  close: (room: string) => Promise<void> | void;
};
type Slot = { ticket?: number; text?: string; typed?: boolean; ready: boolean };

export const TALK_MS = 20_000;
const REPLY_EVERY_MS = 120;

export const mediumLine = (mode: Mode, spoken: boolean, typed: boolean) =>
  mode === "text"
    ? "Medium: a call in text mode, typed (answer in writing; nothing is said aloud)"
    : spoken && typed
      ? "Medium: a voice call, spoken and typed (speech to text: the spoken words and names may be misheard)"
      : spoken
        ? "Medium: a voice call, spoken (speech to text: words and names may be misheard)"
        : "Medium: a voice call, typed";

export class VoiceCall {
  readonly room: string;
  readonly agent: string;
  readonly voiceId: string;
  mode: Mode;
  device: "phone" | "laptop";
  block = "";
  turnNo = 0;
  ended = false;
  private inbox: Slot[] = [];
  private speakingSince = 0;
  private running: AbortController | null = null;
  private mutedUpTo = 0;
  private speakSeq = 0;
  private spoken = new Map<number, number>(); // speak id -> its turn
  private partSeq = 0;
  private deps: CallDeps;
  private hushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(o: { room: string; agent: string; voiceId?: string; mode?: Mode; device?: "phone" | "laptop"; block?: string }, deps: CallDeps) {
    this.room = o.room; this.agent = o.agent; this.voiceId = o.voiceId || o.agent;
    this.mode = o.mode ?? "voice"; this.device = o.device ?? "laptop"; this.block = o.block ?? "";
    this.deps = deps;
  }

  get busy() { return !!this.running; }
  get waiting() { return this.inbox.length; }
  get speaking() { return this.speakingSince > 0 && Date.now() - this.speakingSince < TALK_MS; }

  private ui(m: Record<string, unknown>) {
    for (const p of splitMessage(m, `${this.room}-${++this.partSeq}`)) void Promise.resolve(this.deps.send(this.room, "voice-ui", p)).catch(() => {});
  }
  private ctl(m: Record<string, unknown>) { void Promise.resolve(this.deps.send(this.room, "voice-ctl", m)).catch(() => {}); }

  // ---- from the worker
  /** The worker joined: what to listen for, and the mode the page chose. */
  hello(device?: "phone" | "laptop") { if (device) this.device = device; this.ctl({ t: "listen", lang: "en" }); this.ctl({ t: "mode", mode: this.mode }); this.ui({ t: "ready" }); }
  /** The user's voice started or stopped: nothing goes to the agent meanwhile. */
  speakingNow(on: boolean) {
    this.speakingSince = on ? Date.now() : 0;
    if (this.hushTimer) { clearTimeout(this.hushTimer); this.hushTimer = null; }
    if (on) this.hushTimer = setTimeout(() => { this.hushTimer = null; this.pump(); }, TALK_MS + 50);
    else this.pump();
  }
  /** An utterance ended and went to the speech to text: its place is kept, so that lines typed after it wait for its words. */
  speechEnd(ticket: number) { this.speakingSince = 0; this.inbox.push({ ticket, ready: false }); }
  /** The speech to text's words, for the places kept. */
  heard(lines: { text: string; ticket: number }[]) {
    for (const l of lines) {
      const text = String(l.text ?? "").trim();
      const slot = this.inbox.find((s) => s.ticket === l.ticket);
      if (!text) { if (slot) this.inbox.splice(this.inbox.indexOf(slot), 1); continue; }
      if (slot) { slot.text = text; slot.ready = true; } else this.inbox.push({ ticket: l.ticket, text, ready: true });
      this.ui({ t: "user", text, spoken: true });
    }
    this.pump();
  }
  /** Places whose sound had no words: let go. */
  unheard(tickets: number[]) { this.inbox = this.inbox.filter((s) => s.ticket === undefined || !tickets.includes(s.ticket)); this.pump(); }
  /** A sentence was said (or cut, or dropped). */
  played(id: number, interrupted: boolean, dropped: boolean) {
    const turn = this.spoken.get(id);
    this.spoken.delete(id);
    if (turn !== undefined) this.ui({ t: "played", id, turn, interrupted, dropped });
  }
  /** The user's words over the agent: the turns up to `upTo` are not said any more. */
  barge(upTo: number) {
    if (upTo > this.mutedUpTo) { this.mutedUpTo = upTo; this.ui({ t: "cut", upTo }); }
  }

  // ---- from the page
  typed(text: string, block?: string) {
    const t = text.trim();
    if (!t) return false;
    if (block !== undefined) this.block = block;
    this.inbox.push({ text: t, typed: true, ready: true });
    this.pump();
    return true;
  }
  looking(block: string) { this.block = block; }
  setMode(mode: Mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === "text") this.mutedUpTo = this.turnNo; // nothing more is said
    this.ctl({ t: "mode", mode });
    this.ui({ t: "mode", mode });
  }
  /** Stop: the agent stops talking and what is still in the speech to text is dropped; the turn running is left to finish, unsaid. */
  stop() { this.mutedUpTo = this.turnNo; this.ctl({ t: "stop" }); this.ctl({ t: "drop-voice" }); this.inbox = this.inbox.filter((s) => s.ready); }
  /** The call is over (the user ended it, or the worker left): the turn running is left, the room closed. */
  async end(reason = "ended") {
    if (this.ended) return;
    this.ended = true;
    if (this.hushTimer) clearTimeout(this.hushTimer);
    this.running?.abort();
    this.ui({ t: "ended", reason });
    await Promise.resolve(this.deps.close(this.room)).catch(() => {});
  }

  // ---- the agent's turns
  /** Everything ready at the front of the inbox, in one turn; none while the user speaks or a turn runs. */
  pump() {
    if (this.ended || this.running || this.speaking) return;
    let n = 0;
    while (n < this.inbox.length && this.inbox[n].ready) n++;
    if (!n) return;
    const lines = this.inbox.splice(0, n);
    void this.run(lines);
  }

  /** The message the agent gets for these lines. */
  messageOf(lines: Slot[]): string {
    const spoken = lines.some((l) => !l.typed), typed = lines.some((l) => l.typed);
    const body = lines.map((l) => (spoken && typed && l.typed ? `(typed) ${l.text}` : l.text)).join("\n");
    return withLookingAt([mediumLine(this.mode, spoken, typed), this.block].filter(Boolean).join("\n"), body);
  }

  private async run(lines: Slot[]) {
    const turn = ++this.turnNo;
    const ac = new AbortController();
    this.running = ac;
    this.ui({ t: "thinking", turn });
    const form = new SpokenForm();
    let delta = "", timer: ReturnType<typeof setTimeout> | null = null;
    const flushText = () => { if (timer) { clearTimeout(timer); timer = null; } if (delta) { this.ui({ t: "reply", turn, delta }); delta = ""; } };
    const say = (items: { text: string }[]) => {
      if (this.mode !== "voice" || turn <= this.mutedUpTo || this.ended) return;
      for (const s of items) { const id = ++this.speakSeq; this.spoken.set(id, turn); this.ctl({ t: "speak", id, turn, text: s.text, voiceId: this.voiceId, lang: "en" }); }
    };
    let result: TurnResult;
    try {
      result = await this.deps.turn(this.agent, this.messageOf(lines), ac.signal, (t) => {
        delta += t;
        if (!timer) timer = setTimeout(flushText, REPLY_EVERY_MS);
        say(form.push(t));
      });
    } catch (e) {
      result = { text: "", failed: (e as Error)?.message || String(e) };
    }
    flushText();
    say(form.flush());
    this.ui({ t: "reply-end", turn, ...(result.failed ? { failed: result.failed } : {}) });
    if (this.running === ac) this.running = null;
    this.pump();
  }
}

// ---- the calls of this hub (one per agent: a new call with an agent ends its earlier one)
const G = globalThis as unknown as { __aiHubVoiceCalls?: Map<string, VoiceCall> };
const calls = () => (G.__aiHubVoiceCalls ??= new Map());
export const callOf = (room: string) => calls().get(room);
export const callWith = (agent: string) => Array.from(calls().values()).find((c) => c.agent === agent && !c.ended);
export function addCall(c: VoiceCall) {
  for (const old of Array.from(calls().values())) if (old.agent === c.agent && old.room !== c.room) { void old.end("another call with this agent started"); calls().delete(old.room); }
  calls().set(c.room, c);
}
export function dropCall(room: string) { calls().delete(room); }
