import { SpokenForm } from "../../../lib/voice/spokenForm";
import type { SpeakLang } from "../../../lib/voice/speakLang";
import { splitMessage } from "../../../lib/voice/parts";
import { withLookingAt } from "../../../lib/hub-window/lookingAt";
import { namedOutside } from "./meeting/addressing";
import type { AgentInfo } from "./meeting/types";
import { ProtocolFilter, type Protocol } from "./protocol";
import { TODOLIST, hostedTodo, todoCommand, type HostedTodo, type TodoHost } from "./todo";
import { RoomChoices, type TurnChoice } from "./roomChoices";
import { dropTurnEffort } from "../letta-code/turnEffort";
import { agentMark } from "../feedback/feedback";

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
 * The lines of the agents' protocol (protocol.ts) are taken out of the reply: NoReply says nothing, an autocorrection and a "Did you mean?"
 * show as tags, and InviteToMeeting, when the user's own words named that colleague, turns the call into a meeting in the same room
 * (meetingRoom.ts). Every line said and answered goes to the History (history.ts) through `log`.
 *
 * Messages: to the worker on topic "voice-ctl" (speak, listen, mode, stop, drop-voice); to the page on "voice-ui" (user, thinking, reply,
 * reply-end, played, cut, mode, notice, autocorrect, did-you-mean, meeting, ended); a long one in parts (lib/voice/parts.ts).
 */
export type Mode = "voice" | "text";
export type TurnResult = { text: string; failed: string | null };
export type CallDeps = {
  send: (room: string, topic: "voice-ctl" | "voice-ui", m: Record<string, unknown>) => Promise<void> | void;
  /** One turn through the agent's queue: door "voice" for a call, "meeting" for a meeting; `choice`: the call's or meeting's own model and
   * thinking level for the agent (roomChoices.ts; none: its own). */
  turn: (agent: string, message: string, signal: AbortSignal, onText: (t: string) => void, door?: "voice" | "meeting", choice?: TurnChoice | null) => Promise<TurnResult>;
  close: (room: string) => Promise<void> | void;
  /** The History's row for an event of this room (history.ts writeEvent); none in a test. */
  log?: (room: string, event: { type: string; agent: string; [k: string]: unknown }) => void;
  /** The hub's agents (not the dormant ones): the colleagues a call can bring in. */
  agents?: () => AgentInfo[];
  /** Brings `who` into this call, which becomes a meeting (meetingRoom.ts); the reason when it cannot. */
  invite?: (call: VoiceCall, who: string, by: string) => string | null;
  /** The sensitive-data pad's note for the agent, while the pad is on ("" off). */
  padNote?: () => string;
};
type Slot = { ticket?: number; text?: string; typed?: boolean; ready: boolean };
/** A turn the todo list asks for (todo.ts prompt): its words made when it goes, after the user's lines. */
type Job = { note: () => string | undefined; onTurn?: (turnId: string) => void; done: () => void };
/** A line of the call, as a meeting that it becomes reads it. */
export type CallLine = { speaker: string; text: string; via?: "spoken" | "typed" };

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

export class VoiceCall implements TodoHost {
  readonly kind = "call" as const;
  readonly room: string;
  readonly agent: string;
  readonly voiceId: string;
  mode: Mode;
  device: "phone" | "laptop";
  block = "";
  turnNo = 0;
  ended = false;
  /** What the call is about (optional, New call's Topic): the agent is told it with each message. */
  readonly topic?: string;
  /** The language the user speaks ("I speak"): the speech to text is told it. */
  lang: SpeakLang = "en";
  readonly startedAt = Date.now();
  /** The time zone of the user's page (minutes.ts zoneOf), for the minutes of a meeting this call becomes. */
  readonly tz?: string;
  /** What was said in the call, in order (the user's lines and the agent's replies). */
  readonly lines: CallLine[] = [];
  private inbox: Slot[] = [];
  private speakingSince = 0;
  private running: AbortController | null = null;
  private mutedUpTo = 0;
  private speakSeq = 0;
  private spoken = new Map<number, number>(); // speak id -> its turn
  private partSeq = 0;
  private deps: CallDeps;
  private hushTimer: ReturnType<typeof setTimeout> | null = null;
  private runningId = "";
  private jobs: Job[] = [];
  /** The model and thinking level of the agent in this call only (roomChoices.ts); a meeting this call becomes takes them on. */
  readonly choices = new RoomChoices();
  /** The call's todo list (/todolist, todo.ts): none until the user makes one; a meeting this call becomes takes it on. */
  readonly todoBox: HostedTodo;
  get todo() { return this.todoBox.todo; }

  constructor(o: { room: string; agent: string; voiceId?: string; mode?: Mode; device?: "phone" | "laptop"; block?: string; continued?: boolean; topic?: string; tz?: string }, deps: CallDeps) {
    this.room = o.room; this.agent = o.agent; this.voiceId = o.voiceId || o.agent; this.tz = o.tz;
    this.topic = o.topic?.trim().slice(0, 200) || undefined;
    this.mode = o.mode ?? "voice"; this.device = o.device ?? "laptop"; this.block = o.block ?? "";
    this.deps = deps;
    this.todoBox = hostedTodo(this.room, deps.log);
    this.todoBox.attach(this);
    this.log({ type: o.continued ? "call.continue" : "call.start", agent: this.agent, mode: this.mode, ...(this.topic && !o.continued ? { topic: this.topic } : {}) });
  }

  // ---- the todo list's side of the call (todo.ts TodoHost)
  private get info(): AgentInfo {
    const a = this.deps.agents?.().find((x) => x.key === this.agent);
    return a ?? { key: this.agent, displayName: this.agent.charAt(0).toUpperCase() + this.agent.slice(1), description: "", voiceId: this.voiceId };
  }
  todoMembers() { return [this.info]; }
  todoKeeper() { return this.info; }
  todoTitle() { return `Call with ${this.info.displayName}`; }
  /** A turn the todo list asks for: after the user's lines that wait (one item a turn, so theirs get in between). */
  todoPrompt(agent: string, note: () => string | undefined, o: { onTurn?: (turnId: string) => void }): Promise<unknown> {
    if (this.ended || agent !== this.agent) return Promise.resolve(undefined);
    return new Promise<void>((done) => { this.jobs.push({ note, onTurn: o.onTurn, done }); this.pump(); });
  }
  stopAt(agent: string, turnId: string) { if (agent === this.agent && this.runningId === turnId) this.running?.abort(); }
  private dropJobs() { const j = this.jobs; this.jobs = []; for (const x of j) x.done(); }
  /** What was said in the call so far, for "/todolist make todos for everything we discussed". */
  private conversation() { return this.lines.map((l) => `${l.speaker === "user" ? "The user" : this.info.displayName}: ${l.text}`).join("\n"); }

  /** The agents in it (the registry: one call or meeting per agent). */
  get agents() { return [this.agent]; }
  get busy() { return !!this.running; }
  get waiting() { return this.inbox.length; }
  get speaking() { return this.speakingSince > 0 && Date.now() - this.speakingSince < TALK_MS; }

  private ui(m: Record<string, unknown>) {
    for (const p of splitMessage(m, `${this.room}-${++this.partSeq}`)) void Promise.resolve(this.deps.send(this.room, "voice-ui", p)).catch(() => {});
  }
  private ctl(m: Record<string, unknown>) { void Promise.resolve(this.deps.send(this.room, "voice-ctl", m)).catch(() => {}); }
  private log(e: { type: string; agent: string; [k: string]: unknown }) { try { this.deps.log?.(this.room, e); } catch { /* the History is best effort */ } }
  /** A message to the page from elsewhere in the hub (the sensitive-data pad changed). */
  tell(m: Record<string, unknown>) { this.ui(m); }

  // ---- from the worker
  /** The worker joined: what to listen for, and the mode the page chose. */
  hello(device?: "phone" | "laptop") { if (device) this.device = device; this.ctl({ t: "listen", lang: this.lang }); this.ctl({ t: "mode", mode: this.mode }); this.ui({ t: "ready" }); this.todo.show(); }
  /** "I speak": the speech to text is told this language from now on (and again when the worker joins anew). */
  listen(lang: SpeakLang) { this.lang = lang; this.ctl({ t: "listen", lang }); }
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
      this.lines.push({ speaker: "user", text, via: "spoken" });
      this.log({ type: "user.spoken", agent: this.agent, text });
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
    const todo = TODOLIST.exec(t);
    if (todo) { // the call's own command: no agent gets the line itself
      todoCommand(this.todo, todo[1]?.trim(), { meeting: false, nameOf: () => this.info.displayName, conversation: () => this.conversation(), notice: (text) => this.ui({ t: "notice", text }) });
      return true;
    }
    this.inbox.push({ text: t, typed: true, ready: true });
    this.lines.push({ speaker: "user", text: t, via: "typed" });
    this.log({ type: "user.typed", agent: this.agent, text: t });
    this.pump();
    return true;
  }
  /** /invite in the call: the colleague comes in and the call becomes a meeting. The reason when it cannot. */
  inviteNow(who: string): string | null {
    if (this.ended) return "This call is over.";
    if (this.running) return "Wait until the agent has answered, then invite.";
    return this.deps.invite ? this.deps.invite(this, who, "user") : "Meetings are not available here.";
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
  stop() { this.mutedUpTo = this.turnNo; this.ctl({ t: "stop" }); this.ctl({ t: "drop-voice" }); this.inbox = this.inbox.filter((s) => s.ready); this.todo.halt(); this.dropJobs(); }
  /** The call is over (the user ended it, or the worker left): the turn running is left, the room closed. */
  async end(reason = "ended") {
    if (this.ended) return;
    this.ended = true;
    if (this.hushTimer) clearTimeout(this.hushTimer);
    this.running?.abort();
    this.dropJobs();
    // the call's todo list closes with it: its agent is told, in one last message that is not said or shown
    const note = this.todo.list && !this.todo.list.closedAt ? this.todo.closingNote(this.agent) : "";
    // then the agent runs on its own model and level again at once (the call keeps its choice for Continue: roomActions.ts)
    const back = () => { if (this.choices.of(this.agent)) void dropTurnEffort(this.agent); };
    if (note) void Promise.resolve().then(() => this.deps.turn(this.agent, `(From the call, not from the user: the call has ended.)\n${note}`, new AbortController().signal, () => {}, "voice", this.choices.turn(this.agent))).catch(() => {}).finally(back);
    else back();
    this.todo.close();
    this.log({ type: "call.end", agent: this.agent, reason });
    this.ui({ t: "ended", reason });
    await Promise.resolve(this.deps.close(this.room)).catch(() => {});
  }
  /** The call became a meeting in the same room: this brain stops, the room stays; the lines still waiting go to the meeting. */
  handOver(): { text: string; typed?: boolean }[] {
    this.ended = true;
    if (this.hushTimer) clearTimeout(this.hushTimer);
    const left = this.inbox.filter((s) => s.ready && s.text).map((s) => ({ text: s.text!, ...(s.typed ? { typed: true } : {}) }));
    this.inbox = [];
    this.dropJobs(); // the todo list asks again in the meeting (todo.ts moved)
    return left;
  }

  // ---- the agent's turns
  /** Everything ready at the front of the inbox, in one turn; none while the user speaks or a turn runs. With no line of theirs waiting, the
   * todo list's next turn. */
  pump() {
    if (this.ended || this.running || this.speaking) return;
    let n = 0;
    while (n < this.inbox.length && this.inbox[n].ready) n++;
    if (n) { void this.run(this.inbox.splice(0, n)); return; }
    if (this.inbox.length) return; // a spoken line still in the speech to text goes first
    while (this.jobs.length) {
      const job = this.jobs.shift()!;
      const note = job.note();
      if (note) { void this.run([], { note, job }); return; }
      job.done();
    }
  }

  /** The message the agent gets for these lines (or for a turn the todo list asks for: `note`), with the todo list while one is on. */
  messageOf(lines: Slot[], note?: string): string {
    const spoken = lines.some((l) => !l.typed), typed = lines.some((l) => l.typed) || !lines.length;
    const head = [mediumLine(this.mode, spoken, typed), this.topic ? `(The call's topic: ${this.topic}.)` : "", this.deps.padNote?.() ?? "", note ? "" : this.block].filter(Boolean).join("\n");
    const todo = this.todo.block(this.agent);
    if (note) return [head, todo, note].filter(Boolean).join("\n\n");
    const body = lines.map((l) => (spoken && typed && l.typed ? `(typed) ${l.text}` : l.text)).join("\n");
    return [withLookingAt(head, body), todo].filter(Boolean).join("\n\n");
  }

  private async run(lines: Slot[], app?: { note: string; job: Job }) {
    const turn = ++this.turnNo;
    const ac = new AbortController();
    this.running = ac;
    this.runningId = `${this.room}-c${turn}`;
    app?.job.onTurn?.(this.runningId);
    if (!app) this.todo.ownerSaid([this.agent]); // the user spoke to the agent: an item it stopped asking for goes on, behind their lines
    this.ui({ t: "thinking", turn });
    const form = new SpokenForm(), filter = new ProtocolFilter(), found: Protocol[] = [];
    let reply = "", delta = "", timer: ReturnType<typeof setTimeout> | null = null;
    const flushText = () => { if (timer) { clearTimeout(timer); timer = null; } if (delta) { this.ui({ t: "reply", turn, delta }); delta = ""; } };
    const say = (items: { text: string }[]) => {
      if (this.mode !== "voice" || turn <= this.mutedUpTo || this.ended) return;
      for (const s of items) { const id = ++this.speakSeq; this.spoken.set(id, turn); this.ctl({ t: "speak", id, turn, text: s.text, voiceId: this.voiceId, lang: "en" }); }
    };
    const take = (r: { text: string; found: Protocol[] }) => {
      found.push(...r.found);
      if (!r.text) return;
      reply += r.text; delta += r.text;
      if (!timer) timer = setTimeout(flushText, REPLY_EVERY_MS);
      say(form.push(r.text));
    };
    const message = this.messageOf(lines, app?.note);
    let result: TurnResult;
    try {
      result = await this.deps.turn(this.agent, message, ac.signal, (t) => take(filter.push(t)), "voice", this.choices.turn(this.agent));
    } catch (e) {
      result = { text: "", failed: (e as Error)?.message || String(e) };
    }
    take(filter.flush());
    flushText();
    say(form.flush());
    for (const p of found) this.protocol(p);
    if (reply.trim()) { this.lines.push({ speaker: this.agent, text: reply.trim() }); this.log({ type: "agent.reply", agent: this.agent, text: reply.trim() }); }
    this.ui({ t: "reply-end", turn, ...(result.failed ? { failed: result.failed } : {}), ...(!reply.trim() && !result.failed ? { silent: true } : {}) });
    if (this.running === ac) this.running = null;
    this.todo.turnEnded(this.agent); // what it finished goes to the keeper to check
    app?.job.done();
    const invites = found.filter((p): p is Extract<Protocol, { kind: "invite" }> => p.kind === "invite");
    if (invites.length && !this.ended) { this.invited(invites.map((p) => p.who), lines.map((l) => l.text ?? "").join("\n")); if (this.ended) return; }
    this.pump();
  }

  /** A protocol line of the agent's: the page shows it, the History keeps it. */
  private protocol(p: Protocol) {
    if (p.kind === "todo") this.todo.apply(this.agent, p); // nothing without a list (todo.ts)
    else if (p.kind === "autocorrect") { this.ui({ t: "autocorrect", agent: this.agent, phrase: p.phrase }); this.log({ type: "agent.autocorrected", agent: this.agent, phrase: p.phrase }); }
    else if (p.kind === "did-you-mean") { this.ui({ t: "did-you-mean", agent: this.agent, heard: p.heard, options: p.options }); this.log({ type: "agent.did-you-mean", agent: this.agent, heard: p.heard, options: p.options }); }
    else if (p.kind === "junk" || p.kind === "react") // on the agent's chat, as its call's lines are (the window shows them there)
      agentMark(`chat:${this.agent}`, this.agent, p.kind === "junk" ? { kind: "junk" } : { kind: "react", emoji: p.emoji }, p.words, this.lines.map((l) => ({ who: l.speaker, text: l.text })), [this.agent]);
  }

  /** The agent's InviteToMeeting lines: the colleague comes in only when the user's own words named them; else the user is told how. */
  private invited(who: string[], said: string) {
    const all = this.deps.agents?.() ?? [];
    const named = namedOutside(said, all.filter((a) => a.key !== this.agent));
    for (const w of who) {
      const a = named.find((x) => [x.displayName, x.key, ...(x.aliases ?? [])].some((n) => n.toLowerCase() === w.toLowerCase()));
      if (!a) { this.ui({ t: "notice", text: `The agent wanted to bring ${w} in, but your words did not name them: type /invite ${w.toLowerCase()} to bring them in.` }); continue; }
      const why = this.deps.invite ? this.deps.invite(this, a.key, this.agent) : "Meetings are not available here.";
      if (why) this.ui({ t: "notice", text: why });
      if (this.ended) return;
    }
  }
}
