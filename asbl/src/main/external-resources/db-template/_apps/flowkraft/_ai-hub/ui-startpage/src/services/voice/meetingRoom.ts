import { SpokenForm } from "../../../lib/voice/spokenForm";
import type { SpeakLang } from "../../../lib/voice/speakLang";
import { dropTurnEffort } from "../letta-code/turnEffort";
import { splitMessage } from "../../../lib/voice/parts";
import { TALK_MS, type CallDeps, type Mode, type VoiceCall } from "./call";
import { droppedAt, editedText, type Row } from "./history";
import { byName } from "./meeting/addressing";
import { Meeting, type Change, type Line } from "./meeting/meeting";
import { getMinutes, type Ask } from "./meeting/minutes";
import { canPlan, minutesThenPlan } from "./meeting/plan";
import { LIMITS, type AgentInfo, type TurnResult } from "./meeting/types";
import { ProtocolFilter, type Protocol } from "./protocol";
import { markClosing } from "./rooms";
import { TODOLIST, hostedTodo, todoCommand, type HostedTodo, type TodoHost } from "./todo";
import { agentMark, tellEdit } from "../feedback/feedback";

/*
 * The brain of one meeting in a LiveKit room: the user and two to four agents (and observers). Meeting (meeting/meeting.ts) decides who
 * answers what; this is its link to the room, the same as VoiceCall's for a call: what the voice worker hears goes in as the user's lines (in
 * the order spoken, typed lines after the spoken ones still in the speech to text), every agent's turn goes through its own queue (door
 * "meeting"), its reply streams to the page tagged with the agent and is said in that agent's voice. The protocol lines (protocol.ts) are
 * taken out: NoReply is silence, HandOffTo, InviteToMeeting and LeaveMeeting go to the meeting, an autocorrection and a "Did you mean?"
 * show as tags. Every event goes to the History (history.ts).
 *
 * To the page on "voice-ui", besides a call's messages (each with its `agent`): meeting (who is in it, who the user speaks with), lanes,
 * queue, turn, passed, switch, next-pick, joined, left, join-full, line-edited, line-gone, minutes.
 * Typed commands of the room itself (no agent gets the line): /todolist (todo.ts), /plan-write (meeting/plan.ts).
 */
/** "/plan-write": the first agent writes the minutes so far, then a plan from them. */
export const PLAN_WRITE = /^\/plan-write(?:\s|$)/i;
type Slot = { ticket?: number; text?: string; typed?: boolean; ready: boolean; target: string };
const REPLY_EVERY_MS = 120;
/** The longest a reply's speech is waited for before the next agent speaks (a worker that never says "played"). */
const SPEECH_MAX_MS = 120_000;

export type MeetingSetup = {
  room: string; participants: AgentInfo[]; observers?: AgentInfo[]; facilitator?: AgentInfo; topic?: string; mode?: Mode;
  device?: "phone" | "laptop"; block?: string; all: AgentInfo[];
  /** The time zone of the user's page (minutes.ts zoneOf): the times in the minutes. */
  tz?: string;
  /** A meeting rebuilt from its log (Continue). */
  restore?: Restored;
  /** The todo list of the call this meeting was (meetingFromCall): it goes on here. */
  todo?: HostedTodo;
};
export type Restored = { lines: Line[]; cursors: Record<string, number>; startedAt: number; endedAt: number; minutes?: string; left: string[] };

export class MeetingRoom implements TodoHost {
  readonly kind = "meeting" as const;
  readonly room: string;
  readonly meeting: Meeting;
  device: "phone" | "laptop";
  block = "";
  ended = false;
  /** The language the user speaks ("I speak"): the speech to text is told it. */
  lang: SpeakLang = "en";
  /** Continued from the History: its earlier part is kept, so it cannot be cancelled (only ended). */
  continued = false;
  /** Each member's thinking level in this meeting only (Thinking on its card); none: its saved level. */
  private efforts = new Map<string, string>();
  private inbox: Slot[] = [];
  private speakingSince = 0;
  private hushTimer: ReturnType<typeof setTimeout> | null = null;
  private holders: (() => void)[] = [];
  private turnNo = 0;
  private mutedUpTo = 0;
  private muted = new Set<number>();
  private speakSeq = 0;
  private spoken = new Map<number, { turn: number; agent: string }>();
  private playing = new Map<number, () => void>();
  private running = new Map<string, { ac: AbortController; turn: number; turnId?: string }>();
  private partSeq = 0;
  private deps: CallDeps;
  readonly all: AgentInfo[];
  /** The room's todo list (/todolist, todo.ts): none until the user makes one; kept with the room (Continue brings it back). */
  readonly todoBox: HostedTodo;
  get todo() { return this.todoBox.todo; }

  constructor(o: MeetingSetup, deps: CallDeps) {
    this.room = o.room; this.deps = deps; this.all = o.all;
    this.device = o.device ?? "laptop"; this.block = o.block ?? "";
    this.todoBox = o.todo ?? hostedTodo(o.room, deps.log);
    this.todoBox.attach(this);
    this.meeting = new Meeting([...o.participants], {
      runTurn: (agent, text, opts) => this.turnOf(agent, text, opts),
      hold: () => this.hold(),
      forget: (text) => this.log({ type: "line.dropped", agent: this.meeting.participants[0].key, text }),
      write: (e) => this.log(e),
      ui: (m) => this.fromMeeting(m),
      stopTurn: async (key) => this.stopTurn(key),
      allAgents: o.all,
      room: o.room,
      context: () => this.block,
      medium: () => [this.mediumLine(), this.deps.padNote?.() ?? ""].filter(Boolean).join("\n"),
      todo: { block: (a, x) => this.todo.block(a, x), watcher: () => this.todo.watcher(), forMinutes: () => this.todo.forMinutes() },
      limits: LIMITS,
    }, { topic: o.topic, mode: o.mode, observers: o.observers ? [...o.observers] : [], facilitator: o.facilitator, tz: o.tz, ...(o.restore ? { restore: true, startedAt: o.restore.startedAt } : {}) });
    if (o.restore) {
      this.continued = true;
      this.meeting.restore(o.restore.lines, o.restore.cursors);
      this.meeting.resume(o.restore.endedAt, o.restore.minutes, o.restore.left.map((k) => this.nameOf(k)));
    }
  }

  get mode(): Mode { return this.meeting.mode; }
  /** Everyone in the room (the registry: one call or meeting per agent). */
  get agents() { return this.meeting.keys; }
  get speaking() { return this.speakingSince > 0 && Date.now() - this.speakingSince < TALK_MS; }
  private nameOf(key: string) { return this.all.find((a) => a.key === key)?.displayName ?? key; }

  // ---- the todo list's side of the meeting (todo.ts TodoHost)
  todoMembers() { return this.meeting.members; }
  todoKeeper() { return this.meeting.writer; }
  todoTitle() { return this.meeting.title; }
  todoPrompt(agent: string, note: () => string | undefined, o: { onTurn?: (turnId: string) => void }) { return this.meeting.prompt(agent, note, o); }
  stopAt(agent: string, turnId: string) { if (this.running.get(agent)?.turnId === turnId) this.stopTurn(agent); }
  /** What was said in the meeting so far, for "/todolist make todos for everything we discussed". */
  private conversation() { return this.meeting.transcript.filter((l) => l.speaker !== "app").map((l) => `${l.speaker === "user" ? "The user" : this.nameOf(l.speaker)}: ${l.text}`).join("\n"); }

  /** What the page shows of the meeting. */
  state() {
    const m = this.meeting;
    return {
      kind: "meeting", room: this.room, participants: m.participants.map((p) => p.key), observers: m.observers.map((p) => p.key),
      ...(m.facilitator ? { facilitator: m.facilitator.key } : {}), ...(m.topic ? { topic: m.topic } : {}), title: m.title, mode: m.mode,
      talkingTo: m.talkingTo, picked: m.picked ?? null, startedAt: m.startedAt,
      /** The first agent has the plan-writing skill: the box offers /plan-write. */
      firstWritesPlans: canPlan(m.participants[0].key),
    };
  }

  private mediumLine() {
    return this.mode === "text"
      ? "Medium: a meeting in text mode, typed (answer in writing; nothing is said aloud)"
      : "Medium: a meeting in voice (what you write is said aloud in your own voice; the user's spoken lines come through speech to text and may have misheard words and names)";
  }

  private ui(m: Record<string, unknown>) {
    for (const p of splitMessage(m, `${this.room}-${++this.partSeq}`)) void Promise.resolve(this.deps.send(this.room, "voice-ui", p)).catch(() => {});
  }
  private ctl(m: Record<string, unknown>) { void Promise.resolve(this.deps.send(this.room, "voice-ctl", m)).catch(() => {}); }
  private log(e: { type: string; agent: string; [k: string]: unknown }) { try { this.deps.log?.(this.room, e); } catch { /* the History is best effort */ } }
  /** A message to the page from elsewhere in the hub (the sensitive-data pad changed). */
  tell(m: Record<string, unknown>) { this.ui(m); }
  /** The meeting's own messages to the page; after a change of who is in it or who the user speaks with, the whole state too. */
  private fromMeeting(m: Record<string, unknown>) {
    this.ui(m);
    if (["joined", "left", "switch", "next-pick"].includes(String(m.t))) this.ui({ t: "meeting", ...this.state() });
  }

  /** A colleague came in when the call became this meeting. */
  joinedNotice(agent: string, by: string) { this.fromMeeting({ t: "joined", agent, by }); }

  // ---- from the worker
  hello(device?: "phone" | "laptop") {
    if (device) this.device = device;
    this.ctl({ t: "listen", lang: this.lang }); this.ctl({ t: "mode", mode: this.mode });
    this.ui({ t: "ready" }); this.ui({ t: "meeting", ...this.state() });
    this.todo.show();
  }
  speakingNow(on: boolean) {
    this.speakingSince = on ? Date.now() : 0;
    if (this.hushTimer) { clearTimeout(this.hushTimer); this.hushTimer = null; }
    if (on) this.hushTimer = setTimeout(() => { this.hushTimer = null; this.pump(); }, TALK_MS + 50);
    else this.pump();
  }
  /** An utterance went to the speech to text: its place is kept, and who it goes to (when it names nobody) is fixed now. */
  speechEnd(ticket: number) { this.speakingSince = 0; this.inbox.push({ ticket, ready: false, target: this.meeting.tag() }); }
  heard(lines: { text: string; ticket: number }[]) {
    for (const l of lines) {
      const text = String(l.text ?? "").trim();
      const slot = this.inbox.find((s) => s.ticket === l.ticket);
      if (!text) { if (slot) this.inbox.splice(this.inbox.indexOf(slot), 1); continue; }
      if (slot) { slot.text = text; slot.ready = true; } else this.inbox.push({ ticket: l.ticket, text, ready: true, target: this.meeting.tag(text) });
      this.ui({ t: "user", text, spoken: true });
    }
    this.pump();
  }
  unheard(tickets: number[]) { this.inbox = this.inbox.filter((s) => s.ticket === undefined || !tickets.includes(s.ticket)); this.pump(); }
  played(id: number, interrupted: boolean, dropped: boolean) {
    const s = this.spoken.get(id);
    this.spoken.delete(id);
    this.playing.get(id)?.();
    if (s) this.ui({ t: "played", id, turn: s.turn, agent: s.agent, interrupted, dropped });
  }
  barge(upTo: number) { if (upTo > this.mutedUpTo) { this.mutedUpTo = upTo; this.ui({ t: "cut", upTo }); } }

  // ---- from the page
  typed(text: string, block?: string) {
    const t = text.trim();
    if (!t || this.ended) return false;
    if (block !== undefined) this.block = block;
    const todo = TODOLIST.exec(t);
    if (todo) { // the room's own command: no agent gets the line itself
      todoCommand(this.todo, todo[1]?.trim(), { meeting: true, nameOf: (k) => this.nameOf(k), conversation: () => this.conversation(), notice: (text) => this.ui({ t: "notice", text }) });
      return true;
    }
    if (PLAN_WRITE.test(t)) { this.planWrite(); return true; }
    this.inbox.push({ text: t, typed: true, ready: true, target: this.meeting.tag(t) });
    this.pump();
    return true;
  }
  /** /plan-write: the first agent writes the minutes of the meeting so far, then a plan from them, through its queue at its thinking level in
   * this meeting (meeting/plan.ts minutesThenPlan); the meeting goes on. How it goes shows as notices. */
  private planWrite() {
    const notice = (text: string) => this.ui({ t: "notice", text });
    const ask: Ask = async (agent, text) => {
      const r = await this.deps.turn(agent, text, new AbortController().signal, () => {}, "meeting", this.efforts.get(agent) ?? null);
      return { reply: r.text, failed: r.failed };
    };
    void minutesThenPlan(this.room, this.meeting.participants[0].key, (k) => this.nameOf(k), ask, notice)
      .then((r) => { if (!r.ok) notice(r.error); }, (e) => notice(`/plan-write failed: ${String((e as Error)?.message ?? e)}`));
  }
  looking(block: string) { this.block = block; }
  setMode(mode: Mode) {
    if (mode === this.mode) return;
    this.meeting.mode = mode;
    if (mode === "text") this.mutedUpTo = this.turnNo;
    this.ctl({ t: "mode", mode }); this.ui({ t: "mode", mode });
  }
  /** Stop: nobody talks any more, the running turns stop, the lines no agent was given yet are gone (meeting.ts stop). */
  stop() {
    this.mutedUpTo = this.turnNo;
    this.ctl({ t: "stop" }); this.ctl({ t: "drop-voice" });
    this.inbox = this.inbox.filter((s) => s.ready);
    this.releaseSpeech();
    this.todo.halt(); // the todo list asks nothing more by itself until the user speaks again
    void this.meeting.stop();
  }
  pick(key: string) { return this.meeting.pick(key); }
  skip(key: string) { return this.meeting.skip(key); }
  edit(id: number, text: string): Change { return this.meeting.editQueued(id, text); }
  /** The user corrects a line of theirs the agents have read (one still waiting is corrected in place: edit): the transcript holds the new
   * words, the page shows them, and the members who had read the old ones are told at their next turn (feedback.ts). */
  editLine(from: string, to: string): Change {
    const readers = this.meeting.correct(from, to);
    if (!readers) return { ok: false, reason: "That line is not in the meeting's transcript." };
    this.ui({ t: "line-edited", from, to });
    tellEdit(readers, from, to, this.mode === "voice");
    return { ok: true, from };
  }
  drop(id: number): Change { return this.meeting.dropQueued(id); }
  /** /invite: the colleague comes in (the caller checked that it is in no other meeting). */
  invite(who: string, by = "user"): Change {
    const a = byName(this.all, who);
    if (!a) return { ok: false, reason: `There is no agent called ${who.slice(0, 40)}.` };
    return this.meeting.join(a, by);
  }
  /** /leave: the member goes. */
  leave(who: string): Change {
    const a = byName(this.meeting.members, who);
    if (!a) return { ok: false, reason: `${who.slice(0, 40)} is not in the meeting.` };
    return this.meeting.leave(a, "user");
  }
  /** "I speak": the speech to text is told this language from now on (and again when the worker joins anew). */
  listen(lang: SpeakLang) { this.lang = lang; this.ctl({ t: "listen", lang }); }
  /** The member thinks at `level` in this meeting only (null: its saved level again). */
  setEffort(agent: string, level: string | null) { if (level) this.efforts.set(agent, level); else this.efforts.delete(agent); }
  /** After the meeting: the members it changed think at their saved levels again at once. */
  private dropEfforts() { const keys = [...this.efforts.keys()]; this.efforts.clear(); for (const k of keys) void dropTurnEffort(k); }
  /** Cancel meeting: over, and nothing of it is kept: no minutes, no closing catch-up (the caller deletes its History). */
  async cancel() {
    if (this.ended) return;
    this.ended = true;
    if (this.hushTimer) clearTimeout(this.hushTimer);
    this.mutedUpTo = this.turnNo;
    this.inbox = [];
    this.releaseHolders();
    this.releaseSpeech();
    this.meeting.cancel();
    this.dropEfforts();
    this.todo.close();
    await Promise.resolve(this.deps.close(this.room)).catch(() => {});
  }
  /** The meeting is over: nothing more is said, the room closes, the minutes are written and every member gets its closing catch-up. */
  async end(reason = "ended") {
    if (this.ended) return;
    this.ended = true;
    if (this.hushTimer) clearTimeout(this.hushTimer);
    this.mutedUpTo = this.turnNo;
    this.inbox = [];
    this.releaseHolders();
    this.releaseSpeech();
    this.meeting.end(reason);
    markClosing(this.room, this.meeting.closing); // Continue and Write minutes wait until its minutes are written and sent
    void this.meeting.closing.finally(() => this.dropEfforts()); // the closing catch-ups still at the meeting's levels
    this.todo.close(); // it stays with the meeting, read only (the closing catch-ups tell every agent)
    this.ui({ t: "ended", reason });
    await Promise.resolve(this.deps.close(this.room)).catch(() => {});
  }

  // ---- the user's lines into the meeting
  /** The lines ready at the front, each a round; none while the user speaks (an unready place keeps the ones behind it). */
  pump() {
    if (this.ended || this.speaking) return;
    while (this.inbox.length && this.inbox[0].ready) {
      const s = this.inbox.shift()!;
      void this.meeting.userSaid(s.text!, s.target, !!s.typed).then((to) => this.todo.ownerSaid(to), () => {});
    }
    if (!this.inbox.length) this.releaseHolders();
  }
  /** While the user speaks, or a place still waits for the speech to text: until their words are all in. */
  private hold(): Promise<void> | undefined {
    if (this.ended || (!this.speaking && !this.inbox.length)) return undefined;
    return new Promise((r) => this.holders.push(r));
  }
  private releaseHolders() { const h = this.holders; this.holders = []; for (const r of h) r(); }
  private releaseSpeech() { const p = Array.from(this.playing.values()); this.playing.clear(); for (const r of p) r(); }

  private stopTurn(key: string) {
    const r = this.running.get(key);
    if (!r) return;
    this.muted.add(r.turn);
    this.ctl({ t: "stop" });
    r.ac.abort();
  }

  /** When the sentences of a reply have all been said (or cut, or dropped). */
  private speechOf(ids: number[]): Promise<void> {
    if (!ids.length) return Promise.resolve();
    return new Promise((resolve) => {
      const left = new Set(ids);
      const done = () => { clearTimeout(t); for (const id of ids) this.playing.delete(id); resolve(); };
      const t = setTimeout(done, SPEECH_MAX_MS);
      (t as { unref?: () => void }).unref?.();
      for (const id of ids) this.playing.set(id, () => { left.delete(id); if (!left.size) done(); });
    });
  }

  /** One agent's turn through its queue: the reply to the page (and the voice), the protocol lines to the meeting. */
  private async turnOf(agent: AgentInfo, message: string, opts: { speak: boolean; text: boolean; turnId?: string }): Promise<TurnResult> {
    const turn = ++this.turnNo, ac = new AbortController(), show = opts.text && !this.ended;
    this.running.set(agent.key, { ac, turn, turnId: opts.turnId });
    if (show) this.ui({ t: "thinking", turn, agent: agent.key });
    const form = new SpokenForm(), filter = new ProtocolFilter(), found: Protocol[] = [], ids: number[] = [];
    let reply = "", delta = "", timer: ReturnType<typeof setTimeout> | null = null;
    const flushText = () => { if (timer) { clearTimeout(timer); timer = null; } if (delta && show) this.ui({ t: "reply", turn, agent: agent.key, delta }); delta = ""; };
    const say = (items: { text: string }[]) => {
      if (!opts.speak || this.mode !== "voice" || turn <= this.mutedUpTo || this.muted.has(turn) || this.ended) return;
      for (const s of items) { const id = ++this.speakSeq; this.spoken.set(id, { turn, agent: agent.key }); ids.push(id); this.ctl({ t: "speak", id, turn, text: s.text, voiceId: agent.voiceId, lang: "en" }); }
    };
    const take = (r: { text: string; found: Protocol[] }) => {
      found.push(...r.found);
      if (!r.text) return;
      reply += r.text; delta += r.text;
      if (!timer) timer = setTimeout(flushText, REPLY_EVERY_MS);
      say(form.push(r.text));
    };
    let failed: string | null = null;
    try {
      failed = (await this.deps.turn(agent.key, message, ac.signal, (t) => take(filter.push(t)), "meeting", this.efforts.get(agent.key) ?? null)).failed;
    } catch (e) { failed = (e as Error)?.message || String(e); }
    take(filter.flush());
    flushText();
    say(form.flush());
    if (this.running.get(agent.key)?.ac === ac) this.running.delete(agent.key);
    const out: TurnResult = { reply: reply.trim(), speech: this.speechOf(ids) };
    if (ac.signal.aborted) out.failed = "stopped"; else if (failed) out.failed = failed;
    for (const p of found) {
      if (p.kind === "todo") this.todo.apply(agent.key, p); // nothing without a list (todo.ts)
      else if (p.kind === "handoff") out.handoff ??= p.to;
      else if (p.kind === "invite") (out.invite ??= []).push(p.who);
      else if (p.kind === "leave") out.leave = true;
      else if (p.kind === "autocorrect" && show) { this.ui({ t: "autocorrect", agent: agent.key, phrase: p.phrase }); this.log({ type: "agent.autocorrected", agent: agent.key, phrase: p.phrase }); }
      else if (p.kind === "did-you-mean" && show) { this.ui({ t: "did-you-mean", agent: agent.key, heard: p.heard, options: p.options }); this.log({ type: "agent.did-you-mean", agent: agent.key, heard: p.heard, options: p.options }); }
      else if (p.kind === "junk" || p.kind === "react") // the others are told at their next turn (feedback.ts)
        agentMark(`room:${this.room}`, agent.key, p.kind === "junk" ? { kind: "junk" } : { kind: "react", emoji: p.emoji }, p.words, this.meeting.transcript.filter((l) => l.speaker !== "app").map((l) => ({ who: l.speaker, text: l.text })), this.meeting.keys);
    }
    if (show) this.ui({ t: "reply-end", turn, agent: agent.key, ...(out.failed ? { failed: out.failed } : {}), ...(!out.reply && !out.failed ? { silent: true } : {}) });
    this.todo.turnEnded(agent.key); // what it finished goes to the keeper to check
    return out;
  }
}

/** A call becomes a meeting in its own room: `invitee` comes in, what was said in the call opens the transcript, the lines still waiting go on. */
export function meetingFromCall(call: VoiceCall, invitee: AgentInfo, by: string, all: AgentInfo[], deps: CallDeps): MeetingRoom | string {
  const first = all.find((a) => a.key === call.agent);
  if (!first) return "The agent of this call cannot be in a meeting.";
  if (invitee.key === first.key) return `${first.displayName} is already in this call.`;
  const m = new MeetingRoom({ room: call.room, participants: [first, invitee], mode: call.mode, device: call.device, block: call.block, tz: call.tz, all, todo: call.todoBox }, deps);
  const waiting = call.handOver();
  m.meeting.seed(call.lines.map((l) => ({ speaker: l.speaker, text: l.text, ...(l.via ? { via: l.via } : {}) })), first, invitee, by);
  m.hello(call.device);
  m.joinedNotice(invitee.key, by);
  for (const w of waiting) m.typed(w.text);
  m.todo.moved(); // the call's todo list goes on in the meeting, kept by the same agent
  return m;
}

/**
 * A meeting rebuilt from its log, for Continue (and lost.ts, for one the hub lost in a restart): who was in it at the end, what was said, how
 * far each member had read. `before`: the lines said before its last part began (its start, or its last Continue); `ended`: that part ended.
 */
export function restoredFrom(room: string, rows: Row[]): (Restored & { participants: string[]; observers: string[]; facilitator?: string; topic?: string; mode: Mode; tz?: string; before: number; ended: boolean; lastAt: number }) | null {
  const at = rows.findIndex((e) => e.type === "meeting.start");
  if (at < 0) return null;
  const d = rows[at].data ?? {};
  const keys = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  let participants = keys(d.participants), observers = keys(d.observers);
  const cursors: Record<string, number> = {};
  const lines: Line[] = [];
  const dropped = droppedAt(rows);
  let part = at, before = 0, closed = -1;
  rows.forEach((e, i) => {
    if (i < at) return;
    if (e.type === "meeting.continue") { part = i; before = lines.length; }
    else if (e.type === "meeting.end") closed = i;
    if (e.type === "meeting.join" && !participants.includes(e.agent)) { participants.push(e.agent); observers = observers.filter((o) => o !== e.agent); }
    else if (e.type === "meeting.leave") { participants = participants.filter((p) => p !== e.agent); observers = observers.filter((o) => o !== e.agent); }
    else if (e.type === "meeting.cursor" && typeof e.data.n === "number") cursors[e.agent] = e.data.n;
    else if (e.type === "meeting.line" && !dropped.has(i)) {
      const text = String(e.data.text ?? ""), user = e.data.speaker === "user", now = user ? editedText(rows, i, text) : text;
      const via = user && (e.data.via === "spoken" || e.data.via === "typed") ? (now !== text ? "corrected" : e.data.via) : undefined;
      lines.push({ speaker: String(e.data.speaker), text: now, ...(via ? { via } : {}) });
    }
  });
  const end = [...rows].reverse().find((e) => e.type === "meeting.end");
  const minutes = getMinutes(room);
  return {
    participants, observers, ...(typeof d.facilitator === "string" && participants.includes(d.facilitator) ? { facilitator: d.facilitator } : {}),
    ...(typeof d.topic === "string" && d.topic.trim() ? { topic: d.topic.trim() } : {}), mode: d.mode === "text" ? "text" : "voice",
    lines, cursors, startedAt: rows[at].ts, endedAt: (end ?? rows[rows.length - 1]).ts, ...(minutes?.state === "ok" && minutes.text ? { minutes: minutes.text } : {}), left: [],
    ...(typeof d.tz === "string" && d.tz ? { tz: d.tz } : {}), before, ended: closed > part, lastAt: rows[rows.length - 1].ts,
  };
}
