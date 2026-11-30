import { address, byName, namedOutside, type Addressing } from "./addressing";
import { REMINDER, USER, compose, minutesMessage, putMinutes, sectionsOf, whatToDo, writerOf, writerRequest, type Facts } from "./minutes";
import { MAX_TYPED, type AgentInfo, type TurnResult } from "./types";

export type MeetingMode = "voice" | "text";
/** `via`: how a line of the user's was given (spoken = speech to text wrote it, typed, corrected = fixed by hand afterwards). */
export type Line = { speaker: string; text: string; via?: "spoken" | "typed" | "corrected" };
export type Change = { ok: true; from?: string } | { ok: false; reason: string };

export type MeetingDeps = {
  /** One turn with `agent` through its queue: `speak` false = shown, not spoken; `text` false = not shown either (a closing call). */
  runTurn: (agent: AgentInfo, text: string, opts: { speak: boolean; text: boolean; turnId?: string }) => Promise<TurnResult>;
  /** The user is speaking, or the speech to text has not written all they said: when their words are all in (undefined: they are). A lane gives its agent nothing meanwhile. */
  hold?: () => Promise<void> | undefined;
  /** A line that never reached an agent was removed: its log rows go too. */
  forget?: (text: string) => void;
  write: (event: { type: string; agent: string; [k: string]: unknown }) => void;
  ui?: (message: Record<string, unknown>) => void;
  /** Stops one agent's running turn. */
  stopTurn: (agentKey: string) => Promise<void>;
  allAgents: AgentInfo[];
  /** The room: with it the meeting writes its minutes when it ends (without it, none). */
  room?: string;
  /** What the user is looking at ("" none): each agent reads it before the lines it missed. */
  context?: () => string;
  /** The medium line (voice or text, speech to text) and the notes that go with it, at the top of every message that asks for an answer. */
  medium?: () => string;
  /** The call's todo list (/todolist), only while the user has made one: what an agent reads of it, who keeps it, the items for the minutes. */
  todo?: { block: (agent: string, o: { closing?: boolean }) => string; watcher: () => string | undefined; forMinutes: () => string };
  limits: { lineMaxChars: number; catchUpMaxChars: number };
  /** How long a failed closing turn waits before its one more try (ms; 3 s, a test less). */
  pauseMs?: number;
};

/** Why a meeting cannot start (the API's reason), or who is in it. Dormant agents are not offered and cannot be invited. */
export function checkInvitation(wanted: string[], agents: AgentInfo[], opts: { observers?: string[]; facilitator?: string } = {}): { ok: true; participants: AgentInfo[]; observers: AgentInfo[]; facilitator?: AgentInfo } | { ok: false; reason: string } {
  const unknown = (w: string) => ({ ok: false as const, reason: `There is no agent called ${w.slice(0, 1).toUpperCase()}${w.slice(1, 40)}.` });
  const found: AgentInfo[] = [];
  for (const w of wanted) {
    const a = byName(agents, w);
    if (!a) return unknown(w);
    if (!found.some((f) => f.key === a.key)) found.push(a);
  }
  // observers do not count towards the two to four; a name also invited as a participant stays a participant
  const observers: AgentInfo[] = [];
  for (const w of opts.observers ?? []) {
    const a = byName(agents, w);
    if (!a) return unknown(w);
    if (!found.some((f) => f.key === a.key) && !observers.some((o) => o.key === a.key)) observers.push(a);
  }
  if (found.length < 1 || (found.length < 2 && observers.length === 0)) return { ok: false, reason: "A meeting needs at least two agents." };
  if (found.length > 4) return { ok: false, reason: "A meeting can have at most four agents." };
  let facilitator: AgentInfo | undefined;
  if (opts.facilitator) {
    facilitator = byName(agents, opts.facilitator);
    if (!facilitator) return unknown(opts.facilitator);
    if (!found.some((f) => f.key === facilitator!.key)) return { ok: false, reason: `${facilitator.displayName} can only facilitate as a participant.` };
  }
  return { ok: true, participants: found, observers, ...(facilitator ? { facilitator } : {}) };
}

const NOTHING_TO_ADD = "If you have nothing to add, reply with exactly NoReply on a line by itself and nothing else.";
/** The end of every message that asks an agent for an answer: how much to say, at the moment it answers (a rule only in memory, far back in a long meeting, does not hold). */
export const ANSWER_REMINDER = `Answer briefly: a sentence or two, more only when the user asks for it. ${NOTHING_TO_ADD}`;

/** The note an agent gets with a line of the user's that names colleagues who are not in the meeting: how to bring them in, should that be what the user asks. */
function inviteNote(outside: AgentInfo[]): string {
  const names = outside.map((a) => a.displayName);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `(A note from the meeting, not from the user: ${list} ${names.length === 1 ? "is" : "are"} not in this meeting. Only if the user asks you to bring ${names.length === 1 ? names[0] : "one of them"} in:` +
    " say so in a few words and end your reply with a line by itself, InviteToMeeting: <name> (one such line per colleague; they join at once; never explain that line). Otherwise ignore this note.)";
}
/** The one unspoken message an agent gets when the user takes it out of the meeting with /leave. */
const leftNote = (missed: boolean) => `(A note from the meeting, not from the user: the user took you out of this meeting (/leave): you are no longer in it, and the others go on without you.${missed ? " Above is what was said since your last message." : ""} There is nothing to answer: reply with exactly NoReply.)`;
/** A short reply that says the agent has nothing to add: its tile shows the shrug (the page reads it as `passed`). */
export const saysNothing = (reply: string) => reply.length < 120 && /^\W*(nothing to add|i have nothing|nothing from me|nothing more|no additions)/i.test(reply);

type Round = { cancelled: boolean; skipped: Set<string>; current?: string; multi: boolean; line?: Line; moved?: { from: string; to: string } };
/** One line of the user's (or a turn the meeting asks for: `app`) on one agent's lane: waiting behind that agent's earlier turns, or started. */
type Item = { id: number; text: string; line: Line; round: Round; agent: string; phase: "waiting" | "started"; first?: boolean; app?: boolean; dropped?: boolean };

/**
 * One meeting: two to four agents (and observers, who answer only when named); the user chairs unless one of the agents facilitates. The
 * opening teaches every agent how people behave in a meeting. There is one transcript and one cursor per member (how much of it that member
 * has read). Every line of the user's starts a round: who answers is decided by code (a name, "everyone", "respond to X", else the agent the
 * user speaks with); the agents answer one after another, each in its own voice. Every message to an agent is an ordinary user message of
 * its lifelong conversation holding what it has not read yet, so every member's conversation ends up holding the whole meeting.
 *
 * WHY IT IS BUILT THIS WAY (do not "simplify" it): the behaviour of a real meeting WITHOUT paying every member's model for every sentence.
 *   1. A line is written once into the transcript and goes to the ONE agent it is for: one sentence = one model call in the normal case.
 *   2. The others hear nothing then and cost nothing. When one is next asked, its message starts with what it missed ("Hermes said: ..."),
 *      so it takes part as if it had been listening all along.
 *   3. Observers are never asked in the rounds; they speak only when named.
 *   4. Extra calls come only when the meeting asks: "everyone" (one per participant, each may reply NoReply), a HandOffTo (one more), a
 *      facilitator naming people (one each).
 *   5. At the end each member that missed lines gets ONE closing catch-up (not spoken), so its own conversation holds the whole meeting.
 * One lane per agent: a line waits only behind that agent's own turns, so a busy agent never holds up the others. While the user speaks, and
 * until the speech to text has written all they said, no lane gives its agent anything (`hold`). A line still waiting can be corrected or
 * removed; every turn goes through the agent's own queue (door "meeting"), behind its chats and calls.
 */
export class Meeting {
  readonly participants: AgentInfo[];
  readonly observers: AgentInfo[];
  readonly facilitator: AgentInfo | undefined;
  readonly topic: string | undefined;
  readonly startedAt: number;
  mode: MeetingMode;
  readonly transcript: Line[] = [];
  /** Per agent key: how many transcript lines it has seen (its own replies count as seen). */
  readonly cursors = new Map<string, number>();
  ended = false;
  /** The agent the user speaks with: a line that names nobody goes to it. At the start the facilitator, else the first participant. */
  talkingTo: string;
  /** The closing catch-ups and the minutes (after `end`). */
  closing: Promise<void> = Promise.resolve();
  /** The agent picked with a click as the next one (until a line goes to it or the user names someone else). */
  picked?: string;
  /** The time zone of the user's page (minutes.ts zoneOf): the times in the minutes. */
  readonly tz: string | undefined;
  /** A meeting the hub lost in a restart (lost.ts): when it was cut off, the end its minutes give. */
  private lostAt: number | undefined;
  private opened = new Set<string>();
  /** How many lines a meeting rebuilt from its log (Continue) started with: it gets new minutes only when something more was said. */
  private restored = 0;
  private said = new WeakSet<Line>();
  private typed = new WeakSet<Line>();
  private recap: (() => string) | undefined;
  private joins: { agent: AgentInfo; by: string; told: Set<string>; left?: true; observer?: true }[] = [];
  private d: MeetingDeps;
  private lanes = new Map<string, Promise<void>>();
  private waiting = new Map<string, Item[]>();
  private items = new Map<number, Item>();
  private turnIds = 0;
  private uid = Math.random().toString(36).slice(2, 8);
  private running = new Set<string>();
  private rounds = new Set<Round>();
  private active = new Set<Promise<void>>();
  private laneId = 0;

  constructor(participants: AgentInfo[], deps: MeetingDeps, opts: { topic?: string; mode?: MeetingMode; observers?: AgentInfo[]; facilitator?: AgentInfo; restore?: boolean; startedAt?: number; tz?: string } = {}) {
    this.startedAt = opts.startedAt ?? Date.now(); this.tz = opts.tz;
    this.participants = participants; this.d = deps; this.topic = opts.topic?.trim() || undefined; this.mode = opts.mode ?? "voice";
    this.observers = opts.observers ?? []; this.facilitator = opts.facilitator;
    this.talkingTo = (opts.facilitator ?? participants[0]).key;
    for (const p of this.members) this.cursors.set(p.key, 0);
    if (!opts.restore) this.d.write({ type: "meeting.start", agent: participants[0].key, participants: participants.map((p) => p.key), ...(this.observers.length ? { observers: this.observers.map((o) => o.key) } : {}), ...(this.facilitator ? { facilitator: this.facilitator.key } : {}), ...(this.topic ? { topic: this.topic.slice(0, 200) } : {}), mode: this.mode, ...(this.tz ? { tz: this.tz } : {}) });
  }

  /** How much of the transcript `key` has read, written to the log too (Continue rebuilds the meeting from it). */
  private seen(key: string, n: number) { this.cursors.set(key, n); this.d.write({ type: "meeting.cursor", agent: key, n }); }
  private show(m: Record<string, unknown>) { this.d.ui?.(m); }

  /** A meeting rebuilt from its log (Continue): its lines, and how much each member had read. */
  restore(lines: Line[], cursors: Record<string, number>) {
    this.transcript.push(...lines);
    this.restored = this.transcript.length;
    for (const m of this.members) { const n = Math.min(cursors[m.key] ?? 0, lines.length); this.cursors.set(m.key, n); if (n > 0) this.opened.add(m.key); }
  }

  /**
   * A meeting the hub lost in a restart (lost.ts), rebuilt from its log to be closed now: its lines, how much each member had read, how many
   * lines were said before its last part began (its minutes are written again only when that part said something), when it was cut off.
   */
  recover(lines: Line[], cursors: Record<string, number>, before: number, lostAt: number) {
    this.restore(lines, cursors);
    this.restored = Math.min(before, this.transcript.length);
    this.lostAt = lostAt;
  }

  /** A colleague joins while the meeting is on (an agent's InviteToMeeting line the user asked for, or /invite): it reads the opening and what was said so far in its first message; the others hear that it joined in their next one. */
  join(agent: AgentInfo, by: string): Change {
    if (this.ended) return { ok: false, reason: "The meeting is over." };
    if (this.members.some((m) => m.key === agent.key)) return { ok: false, reason: `${agent.displayName} is already in the meeting.` };
    if (this.participants.length >= 4) { this.show({ t: "join-full", agent: agent.key }); return { ok: false, reason: `${agent.displayName} cannot join: a meeting can have at most four agents.` }; }
    this.participants.push(agent);
    this.cursors.set(agent.key, this.cursors.get(agent.key) ?? 0);
    this.joins.push({ agent, by, told: new Set([agent.key]) });
    this.d.write({ type: "meeting.join", agent: agent.key, by });
    this.show({ t: "joined", agent: agent.key, by });
    this.showLanes();
    return { ok: true };
  }

  /**
   * A member leaves while the meeting is on: its LeaveMeeting line (the user told it that it can go), or /leave. Never the first agent nor the
   * facilitator: they stay until the end. The lines that waited for it go to nobody (they stay in the transcript: the others read them). Let go
   * by /leave (`by` "user"), it gets one unspoken message now: what it had not read, and that it is out.
   */
  leave(agent: AgentInfo, by: string, speech: Promise<void> = Promise.resolve()): Change {
    if (this.ended) return { ok: false, reason: "The meeting is over." };
    if (!this.isIn(agent.key)) return { ok: false, reason: `${agent.displayName} is not in the meeting.` };
    if (agent.key === this.participants[0].key) return { ok: false, reason: `${agent.displayName} is the first agent of this meeting and stays until it ends (End meeting ends it).` };
    if (agent.key === this.facilitator?.key) return { ok: false, reason: `${agent.displayName} facilitates this meeting and stays until it ends.` };
    const observer = this.observers.some((o) => o.key === agent.key), list = observer ? this.observers : this.participants;
    list.splice(list.findIndex((m) => m.key === agent.key), 1);
    this.opened.delete(agent.key);
    this.joins.push({ agent, by, told: new Set([agent.key]), left: true, ...(observer ? { observer: true as const } : {}) });
    if (this.picked === agent.key) this.clearPick();
    if (this.talkingTo === agent.key) this.setTalking((this.facilitator ?? this.participants[0]).key);
    this.d.write({ type: "meeting.leave", agent: agent.key, by });
    this.showLanes();
    void speech.then(() => this.show({ t: "left", agent: agent.key, by }));
    if (by === "user") {
      const message = this.message(agent, { left: true, note: leftNote(this.unread(agent).length > 0) });
      this.seen(agent.key, this.transcript.length);
      void this.closingCall(agent, message);
    }
    return { ok: true };
  }

  /** A call that became this meeting: what was said in it opens the transcript. `seen`, the agent of the call, has all of it in its own conversation; `late` reads it in its first message. */
  seed(lines: Line[], seen: AgentInfo, late: AgentInfo, by: string) {
    for (const l of lines) this.add(l.speaker, l.text, l.via);
    this.seen(seen.key, this.transcript.length);
    this.joins.push({ agent: late, by, told: new Set([late.key]) });
  }

  /**
   * A meeting that ended goes on now (Continue in the History; restore came first): every member reads the opening again and a recap in its
   * first message. Its memory has moved on since (other chats, other meetings): the recap says so. The recap is the minutes, or, without them,
   * the last lines said. `left`: the members it goes on without (in another call now).
   */
  resume(endedAt: number, minutes: string | undefined, left: string[] = []) {
    const earlier = this.transcript.length, now = Date.now();
    const when = (t: number) => new Date(t).toUTCString();
    this.opened.clear();
    this.d.write({ type: "meeting.continue", agent: this.participants[0].key });
    this.recap = () => {
      const head = `This meeting was ended on ${when(endedAt)} and the user continues it now (${when(now)}), with the same people${left.length ? `, except ${left.join(", ")} (in another call now, not in this part)` : ""}. Since it ended you may have worked on other things: answer with what you know now, and say so when something has changed since.`;
      if (minutes) return `${head}\n\nThe Minutes of Meeting written when it ended:\n\n${minutes.slice(0, 8000)}`;
      const lines = this.transcript.slice(0, earlier).map((l) => this.cut(l));
      let dropped = 0;
      while (lines.join("\n\n").length > this.d.limits.catchUpMaxChars && lines.length > 1) { lines.shift(); dropped++; }
      return `${head}\n\nWhat was said in it${dropped ? ` (the last part: ${dropped} earlier line${dropped === 1 ? " is" : "s are"} left out)` : ""}:\n\n${lines.join("\n\n")}`;
    };
  }

  /** Everyone in the room: the participants first, then the observers. */
  get members(): AgentInfo[] { return [...this.participants, ...this.observers]; }
  /** Its name in the minutes and the History: the topic, else who was in it. */
  get title(): string { return this.topic || `Meeting with ${this.members.map((m) => m.displayName).join(", ")}`; }
  /** Who writes the minutes: the facilitator, else the first participant. */
  get writer(): AgentInfo { const k = writerOf({ participants: this.participants.map((p) => p.key), facilitator: this.facilitator?.key }); return this.members.find((m) => m.key === k) ?? this.participants[0]; }
  get keys() { return this.members.map((p) => p.key); }
  private isIn(key: string) { return this.members.some((m) => m.key === key); }
  private away(key: string) { return !this.isIn(key) && this.joins.some((j) => j.left && j.agent.key === key); }
  private nameOf(key: string) { return key === "user" ? USER : [...this.members, ...this.d.allAgents].find((p) => p.key === key)?.displayName ?? key; }

  private add(speaker: string, text: string, via?: Line["via"]): Line {
    const line: Line = { speaker, text, ...(via ? { via } : {}) };
    this.transcript.push(line);
    this.d.write({ type: "meeting.line", agent: speaker === "user" ? this.participants[0].key : speaker, speaker, text: text.slice(0, MAX_TYPED), ...(via ? { via } : {}) });
    return line;
  }

  // ---- what an agent is sent

  private opening(agent: AgentInfo): string {
    const role = (p: AgentInfo) => { const r = (p.description ?? "").split(/[:.]/)[0].trim().slice(0, 100); return r ? ` - ${r}` : ""; };
    const others = this.members.filter((p) => p.key !== agent.key).map((p) => p.displayName + (this.observers.includes(p) ? " (observer)" : "") + role(p));
    const f = this.facilitator;
    const chair = f ? (f.key === agent.key ? `you, who facilitate it for ${USER}` : `${f.displayName}, who facilitates it for ${USER}`) : `${USER}, who chairs it`;
    const mine = this.observers.some((o) => o.key === agent.key)
      ? " You are an observer: you listen, you are not asked in the rounds, and you speak only when someone names you. Once the user has spoken to you, you are the one they are speaking with: their next lines are for you too, named or not, until they turn to someone else."
      : "";
    const guide = f?.key === agent.key ? ' As facilitator you decide who speaks next: name the person at the start or the end of your reply ("Hermes, what do you think?"), keep your own words short, and let the others talk.' : "";
    const stays = agent.key === this.participants[0].key ? "You are the first agent of this meeting" : f?.key === agent.key ? "You facilitate this meeting" : "";
    const leaving = stays
      ? ` ${stays}, so you stay in it until it ends: should the user tell you that you can leave, say in a few words that you stay until the user ends the meeting.`
      : " When the user tells you that you can leave the meeting (or asks you to leave), say a short goodbye and end your reply with a line by itself: LeaveMeeting (you leave the meeting at once; never explain that line). Never leave on your own.";
    return `A meeting is on. In the room: ${chair}, ${this.facilitator ? "the user, " : ""}you${others.length ? " and " + others.join(", ") : ""}.` +
      (this.topic ? ` The topic: ${this.topic}.` : "") + mine + guide +
      ' Behave as a sensible professional would (meetings.md): answer when you are asked; listen to what the others say (what they said arrives as "X said: ..."; the lines of the user also say how they gave them: [spoken, speech to text] is a transcript that may have misheard names and numbers, [typed] was typed, [corrected by hand] they fixed afterwards);' +
      " speak up without being asked only when you are clearly the best placed to answer, by your expertise and the context; do not repeat what has been said;" +
      " stay on what this meeting is about: do not bring up earlier conversations, open questions or unfinished work from your other chats unless they matter to the discussion here;" +
      " do not talk over someone who is speaking (a soft rule: the user may interrupt anyone)." + (f ? " When the facilitator names someone, leave it to that person." : "") +
      " When the user speaks to you and the question clearly fits a colleague in the room better than you (by the roles above), say so in one short sentence and end your reply with a line by itself: HandOffTo: <their name> (that colleague answers next; never explain that line). If it is partly yours, answer your part first, then hand the rest over. If it is yours, just answer." +
      " When a message is not for you, or you have nothing to add, reply with exactly NoReply on a line by itself and nothing else: then nothing is said or shown. Never explain your silence." + leaving;
  }

  private cut(l: Line, earlier = false): string {
    const max = l.speaker === "user" ? Infinity : this.d.limits.lineMaxChars; // the user's words reach the agents whole; only a colleague's long reply is cut
    const text = l.text.length > max ? `${l.text.slice(0, max).trimEnd()} (the rest is in ${this.nameOf(l.speaker)}'s chat)` : l.text;
    const how = l.speaker !== "user" || !l.via ? "" : l.via === "spoken" ? " [spoken, speech to text]" : l.via === "typed" ? " [typed]" : " [corrected by hand]";
    return `${this.nameOf(l.speaker)} said${earlier ? " (earlier)" : ""}${how}: ${text}`;
  }

  /** The lines an agent has not read, labelled by speaker, cut to the limits. */
  catchUp(agent: AgentInfo, extra?: Line): string {
    const unseen = this.unread(agent);
    const rendered = unseen.map((l) => this.cut(l));
    if (extra && !unseen.includes(extra)) rendered.unshift(this.cut(extra, true));
    let dropped = 0;
    while (rendered.join("\n\n").length > this.d.limits.catchUpMaxChars && rendered.length > 1) { rendered.shift(); dropped++; }
    if (dropped) rendered.unshift(`(${dropped} earlier line${dropped === 1 ? " is" : "s are"} left out here)`);
    return rendered.join("\n\n");
  }

  private unread(agent: AgentInfo): Line[] { return this.transcript.slice(this.cursors.get(agent.key) ?? 0).filter((l) => l.speaker !== agent.key); }

  private message(agent: AgentInfo, o: { everyone?: boolean; extra?: Line; direct?: boolean; from?: AgentInfo; closing?: boolean; minutes?: string; request?: string; invite?: AgentInfo[]; note?: string; left?: boolean }): string {
    const todo = this.d.todo?.block(agent.key, { closing: o.closing }) ?? "";
    const reminder = o.closing || o.left ? "" : ANSWER_REMINDER;
    const parts: string[] = [];
    const fresh = !this.opened.has(agent.key);
    if (fresh) { parts.push(this.opening(agent)); if (this.recap) parts.push(this.recap()); this.opened.add(agent.key); }
    if (!o.closing && !o.left && !o.request) parts.push(this.d.medium?.() ?? "");
    if (fresh && this.joins.some((j) => j.agent.key === agent.key && !j.left)) parts.push("You joined while it was on, at the user's request: what was said before you came is below.");
    const news = this.joins.filter((j) => !j.told.has(agent.key));
    for (const j of news) j.told.add(agent.key);
    const told = news.filter((j) => j.left || !fresh);
    if (told.length) parts.push(told.map((j) => (j.left ? `${j.agent.displayName} left the meeting at the user's request.` : `${j.agent.displayName} joined the meeting${j.by === "user" ? "" : `, brought in by ${j.by === agent.key ? "you" : this.nameOf(j.by)}`} at the user's request.`)).join(" "));
    const looking = o.request || o.closing || o.left ? "" : this.d.context?.() ?? "";
    if (looking) parts.push(`What the user is looking at now:\n${looking}`);
    if (!o.request) parts.push(this.catchUp(agent, o.extra)); // the writer of the minutes gets the whole transcript in its request instead
    if (!o.closing) parts.push(todo);
    if (o.from) parts.push(`${o.from.displayName} passed the user's question to you because it fits your role: answer it.`);
    if (o.direct) parts.push("The user is speaking with you: this is for you, answer it.");
    if (o.closing) parts.push("The meeting is over.", todo);
    if (o.invite?.length) parts.push(inviteNote(o.invite));
    if (o.note) parts.push(o.note);
    if (o.request) parts.push(o.request);
    if (o.minutes) parts.push(o.minutes);
    parts.push(reminder);
    return parts.filter(Boolean).join("\n\n");
  }

  // ---- the rounds

  /** The user said something: a round starts (one with several agents still answering is cancelled for the rest, like a barge-in). Resolves with who it went to once it is on a lane. */
  userSaid(text: string, target?: string, typed?: boolean): Promise<string[]> {
    if (this.ended) return Promise.resolve([]);
    const how = address(text, this.members, this.observers);
    const line = this.add("user", text, typed === undefined ? undefined : typed ? "typed" : "spoken");
    this.said.add(line);
    if (typed) this.typed.add(line);
    this.bargeIn();
    let accept!: (to: string[]) => void;
    const accepted = new Promise<string[]>((r) => (accept = r));
    const done: Promise<void> = this.runRound(how, target, accept, line).catch(() => {}).finally(() => { accept([]); this.active.delete(done); });
    this.active.add(done);
    return accepted;
  }

  /** Runs `fn` on the agent's own lane: after its turns queued before, in parallel with the other agents' lanes. */
  private lane<T>(key: string, text: string, ctx: { line: Line; round: Round; first?: boolean; app?: boolean }, fn: (item: Item) => Promise<T>): Promise<T> {
    const item: Item = { id: ++this.laneId, text, line: ctx.line, round: ctx.round, agent: key, phase: "waiting", ...(ctx.first ? { first: true } : {}), ...(ctx.app ? { app: true } : {}) };
    this.items.set(item.id, item);
    this.waiting.set(key, [...(this.waiting.get(key) ?? []), item]);
    this.showLanes();
    const run = (this.lanes.get(key) ?? Promise.resolve()).then(async () => {
      const quiet = this.d.hold?.(); // the user is speaking: the agent gets everything at once when they have finished
      if (quiet) await quiet;
      this.waiting.set(key, (this.waiting.get(key) ?? []).filter((x) => x !== item));
      this.running.add(key);
      item.phase = "started";
      this.showLanes();
      try { return await fn(item); } finally { this.running.delete(key); this.items.delete(item.id); this.showLanes(); }
    });
    this.lanes.set(key, run.then(() => {}, () => {}));
    return run;
  }

  /** What the page shows next to each member: busy or free, and the lines waiting for it (a waiting line it has already read is not waiting: its turn is skipped). */
  private showLanes() {
    const read = (i: Item) => !!i.first && this.transcript.indexOf(i.line) < (this.cursors.get(i.agent) ?? 0);
    const queued = (k: string) => (this.waiting.get(k) ?? []).filter((i) => !i.app && !read(i)).map((i) => ({ id: i.id, text: i.text.slice(0, MAX_TYPED), editable: this.readers(i).length === 0 }));
    this.show({ t: "lanes", lanes: Object.fromEntries(this.members.map((m) => [m.key, { running: this.running.has(m.key), queued: queued(m.key) }])) });
  }

  /** Who has already read the line of this item (other than its own agent): such a line can no longer be changed. */
  private readers(item: Item): string[] {
    const at = this.transcript.indexOf(item.line);
    if (at < 0) return [];
    return this.members.filter((m) => m.key !== item.agent && (this.cursors.get(m.key) ?? 0) > at).map((m) => m.displayName);
  }

  private changeable(id: number): Item | Change {
    const item = this.items.get(id);
    if (!item || item.app || item.dropped) return { ok: false, reason: "That line is no longer waiting." };
    if (item.phase === "started" || this.transcript.indexOf(item.line) < (this.cursors.get(item.agent) ?? 0)) return { ok: false, reason: "The agent has already started on it." };
    const read = this.readers(item);
    if (read.length) return { ok: false, reason: `${read.join(" and ")} already read it.` };
    return item;
  }

  /** The user corrects a line that waits for its agent: the agent gets only the corrected words. */
  editQueued(id: number, text: string): Change {
    const item = this.changeable(id);
    if (!("line" in item)) return item;
    const was = item.line.text;
    item.line.text = text; item.text = text; if (item.line.via) item.line.via = "corrected";
    this.d.write({ type: "line.edited", agent: item.agent, from: was, to: text });
    this.show({ t: "line-edited", from: was, to: text });
    this.showLanes();
    return { ok: true, from: was };
  }

  /** The user removes a line that waits for its agent: it never existed, for the agents and for the log. */
  dropQueued(id: number): Change {
    const item = this.changeable(id);
    if (!("line" in item)) return item;
    const { line, round } = item, text = line.text;
    round.cancelled = true;
    for (const [k, list] of Array.from(this.waiting)) this.waiting.set(k, list.filter((x) => x.line !== line));
    for (const it of Array.from(this.items.values())) if (it.line === line) { it.dropped = true; if (it.phase === "waiting") this.items.delete(it.id); }
    this.remove(line);
    if (round.moved && this.talkingTo === round.moved.to) this.setTalking(round.moved.from);
    this.d.forget?.(text);
    this.show({ t: "line-gone", text });
    this.showLanes();
    return { ok: true };
  }

  /** A line leaves the transcript: the cursors past it move back one. */
  private remove(line: Line) {
    const at = this.transcript.indexOf(line);
    if (at < 0) return;
    this.transcript.splice(at, 1);
    for (const [k, n] of Array.from(this.cursors)) if (n > at) this.seen(k, n - 1);
  }

  /** The user corrected a line already sent: the transcript holds the new words; the members who had read the old ones are returned (they are
   * told); null: no such line of the user's. */
  correct(from: string, to: string): string[] | null {
    const f = (t: string) => t.replace(/\s+/g, " ").trim();
    const line = [...this.transcript].reverse().find((l) => l.speaker === "user" && f(l.text) === f(from));
    if (!line) return null;
    const at = this.transcript.indexOf(line);
    line.text = to; if (line.via) line.via = "corrected";
    let waits = false;
    for (const it of Array.from(this.items.values())) if (it.line === line) { it.text = to; waits = true; } // still waiting: its agent reads the new words
    this.d.write({ type: "line.edited", agent: this.participants[0].key, from, to });
    if (waits) this.showLanes();
    return this.members.filter((m) => (this.cursors.get(m.key) ?? 0) > at).map((m) => m.key);
  }

  private laneLoad(key: string) { return (this.running.has(key) ? 1 : 0) + (this.waiting.get(key)?.length ?? 0); }

  private plan(how: Addressing, target: string | undefined, round: Round): { targets: AgentInfo[]; everyone?: boolean; extra?: Line; direct?: boolean; reason: string } {
    if (how.kind === "named") {
      const to = how.targets[how.targets.length - 1].key, from = this.talkingTo;
      this.setTalking(to); if (from !== to) round.moved = { from, to };
      return { targets: how.targets, reason: "named" };
    }
    if (how.kind === "everyone") return { targets: [...this.participants], everyone: true, reason: "everyone" };
    if (how.kind === "respond") {
      const last = [...this.transcript].reverse().find((l) => l.speaker === how.to.key);
      return { targets: [how.target], ...(last ? { extra: last } : {}), reason: `respond to ${how.to.displayName}` };
    }
    // no name: decided when the line was SENT (tag), the agent the user speaks with; no model is asked
    const to = target ?? this.tag();
    return { targets: [this.members.find((p) => p.key === to) ?? this.participants[0]], reason: "default: the agent you speak with", direct: true };
  }

  private async runRound(how: Addressing, target: string | undefined, accept: (to: string[]) => void, line: Line) {
    const round: Round = { cancelled: false, skipped: new Set(), multi: false, line };
    this.rounds.add(round);
    try {
      const p = this.plan(how, target, round);
      round.multi = p.targets.length > 1 || !!p.everyone;
      const outside = namedOutside(line.text, this.d.allAgents.filter((a) => !this.keys.includes(a.key)));
      if (p.everyone) p.targets.sort((x, y) => this.laneLoad(x.key) - this.laneLoad(y.key)); // the free ones answer first
      this.d.write({ type: "meeting.route", agent: p.targets[0].key, chosen: p.targets.map((t) => t.key), reason: p.reason });
      const keeper = this.d.todo?.watcher();
      if (keeper && !p.targets.some((t) => t.key === keeper)) void this.watch(keeper, line);
      let previousSpeech: Promise<void> = Promise.resolve();
      const done = new Set<string>();
      this.show({ t: "queue", order: p.targets.map((t) => t.key), start: true });
      const targets = [...p.targets];
      const passedFrom = new Map<string, AgentInfo>();
      let handedOver = false; // one hand-off per question
      for (let i = 0; i < targets.length; i++) {
        const agent = targets[i];
        if (this.ended || round.cancelled) break;
        await previousSpeech;
        if (this.ended || round.cancelled) break;
        if (round.skipped.has(agent.key)) continue;
        this.show({ t: "queue", order: targets.map((t) => t.key).filter((k) => !round.skipped.has(k) && !done.has(k)) });
        const job = this.lane(agent.key, line.text, { line, round, first: i < p.targets.length }, async () => {
          if (this.ended || round.cancelled || round.skipped.has(agent.key) || !this.isIn(agent.key)) return undefined;
          // already read: the lines said while this agent was busy all went into its last message, which answered them
          if (i < p.targets.length && this.transcript.indexOf(line) < (this.cursors.get(agent.key) ?? 0)) return undefined;
          round.current = agent.key;
          try {
            const out = await this.turnOf(agent, () => this.message(agent, { everyone: p.everyone, extra: p.extra, direct: p.direct, from: passedFrom.get(agent.key), invite: outside.filter((a) => !this.keys.includes(a.key)) }), { talking: true });
            if (out?.leave) this.goes(agent, out.speech);
            return out;
          } finally { round.current = undefined; }
        });
        if (i === 0) accept(p.targets.map((t) => t.key));
        const out = await job;
        if (!out) continue;
        previousSpeech = out.speech;
        done.add(agent.key);
        for (const who of out.invite ?? []) this.invited(who, agent, outside);
        // a colleague named in a HandOffTo line answers next and becomes the one the user speaks with
        if (out.handoff && !handedOver && !passedFrom.has(agent.key) && !p.everyone && !this.facilitator) {
          const to = byName(this.members.filter((x) => x.key !== agent.key), out.handoff);
          if (to && !targets.slice(i + 1).some((x) => x.key === to.key)) { targets.push(to); passedFrom.set(to.key, agent); this.setTalking(to.key); handedOver = true; this.d.write({ type: "meeting.route", agent: to.key, chosen: [to.key], reason: `handed over by ${agent.displayName}` }); }
        }
        // the facilitator passes the floor by naming people: they answer next, in the order named
        if (this.facilitator?.key === agent.key && out.reply) {
          const asked: AgentInfo[] = [];
          for (const sentence of out.reply.split(/(?<=[.!?])\s+/)) {
            const next = address(sentence, this.members);
            for (const t of next.kind === "named" ? next.targets : next.kind === "everyone" || /\b(?:everyone|everybody|all of you)\b/i.test(sentence) ? this.participants : []) if (!asked.includes(t)) asked.push(t);
          }
          for (const t of asked) if (t.key !== agent.key && !targets.slice(i + 1).some((x) => x.key === t.key)) targets.push(t);
        }
      }
      await previousSpeech;
    } finally {
      this.rounds.delete(round);
      if (!this.rounds.size) this.show({ t: "queue", order: [] });
    }
  }

  /** An agent's LeaveMeeting line: it leaves; the first agent and the facilitator stay, and the user is told why. */
  private goes(agent: AgentInfo, speech: Promise<void>) {
    const r = this.leave(agent, agent.key, speech);
    if (!r.ok && this.isIn(agent.key)) this.show({ t: "notice", text: r.reason });
  }

  /** An agent's InviteToMeeting line: the colleague joins when the user named them in the line it answered, else the user is told why not. */
  private invited(who: string, by: AgentInfo, named: AgentInfo[]) {
    const a = byName(named, who);
    if (!a) {
      const other = byName(this.d.allAgents, who);
      if (other && this.keys.includes(other.key)) return;
      this.d.write({ type: "meeting.invite-refused", agent: by.key, who: who.slice(0, 40) });
      this.show({ t: "notice", text: `${by.displayName} wanted to bring ${other?.displayName ?? who} in, but your line did not name ${other ? "them" : "anyone by that name"}: type /invite ${other?.key ?? "<name>"} to bring them in.` });
      return;
    }
    const r = this.join(a, by.key);
    if (!r.ok && !this.keys.includes(a.key)) this.show({ t: "notice", text: r.reason });
  }

  /** The user spoke: the rest of a running round with several agents is cancelled; the agent answering now is NOT stopped (its reply is kept). */
  bargeIn() { for (const r of this.rounds) if (r.multi) r.cancelled = true; }

  /** Stop: the running turns and the rest of the rounds stop; the user's lines no agent was given yet are gone, as never said. */
  async stop() {
    const rs = Array.from(this.rounds);
    for (const r of rs) r.cancelled = true;
    const top = Math.max(0, ...Array.from(this.cursors.values()));
    for (const l of this.transcript.slice(top).filter((x) => this.said.has(x))) {
      for (const [k, list] of Array.from(this.waiting)) this.waiting.set(k, list.filter((x) => x.line !== l));
      for (const it of Array.from(this.items.values())) if (it.line === l) { it.dropped = true; if (it.phase === "waiting") this.items.delete(it.id); }
      this.remove(l);
      this.d.forget?.(l.text);
    }
    this.showLanes();
    await Promise.all(rs.map((r) => (r.current ? this.d.stopTurn(r.current) : undefined)));
  }

  /** "/skip Hermes": out of the current round (answering now, that turn is stopped and the round goes on). */
  async skip(key: string) {
    if (!this.rounds.size) return false;
    for (const r of this.rounds) {
      r.skipped.add(key);
      if (r.current === key) await this.d.stopTurn(key);
    }
    this.show({ t: "passed", agent: key });
    return true;
  }

  private clearPick() { if (this.picked) { this.picked = undefined; this.show({ t: "next-pick", agent: null }); } }
  private setTalking(key: string) { if (key === this.talkingTo) return; this.talkingTo = key; this.show({ t: "switch", agent: key }); }
  /**
   * Who a line that names nobody goes to, fixed when the line is sent (typed: when sent; spoken: when the user stops speaking, before the
   * speech to text is done): the avatar clicked as the next one (used up here, it becomes the current one), else the current one.
   */
  tag(text?: string): string {
    if (text !== undefined && address(text, this.members, this.observers).kind !== "router") return this.talkingTo;
    if (this.picked) { const k = this.picked; this.clearPick(); this.setTalking(k); }
    return this.talkingTo;
  }

  /** A click on an avatar: the lines that name nobody go to this agent next (a second click takes the pick back). */
  pick(key: string): boolean {
    if (this.ended || !this.members.some((p) => p.key === key)) return false;
    if (this.picked === key) { this.clearPick(); return true; }
    if (key === this.talkingTo) { this.clearPick(); return false; }
    this.picked = key;
    this.show({ t: "next-pick", agent: key });
    return true;
  }

  /** Waits until the rounds started so far are over. */
  async idle(): Promise<void> { while (this.active.size) await Promise.all(Array.from(this.active)); }

  /** A turn the meeting itself starts with `key` (the todo list): on its lane, its message the lines it missed and `note()` (undefined: nothing to do, no turn). */
  prompt(key: string, note: () => string | undefined, o: { onTurn?: (turnId: string) => void } = {}): Promise<TurnResult | undefined> {
    const agent = this.members.find((m) => m.key === key);
    if (this.ended || !agent) return Promise.resolve(undefined);
    const round: Round = { cancelled: false, skipped: new Set(), multi: false };
    return this.lane(key, "", { line: { speaker: "app", text: "" }, round, app: true }, () => this.turnOf(agent, () => {
      if (this.ended || !this.isIn(key)) return undefined;
      const ask = note();
      return ask ? this.message(agent, { note: ask }) : undefined;
    }, { onTurn: o.onTurn }));
  }

  /** One turn: its message made now (undefined: nothing to send), the agent's cursor moved past what it carries, the reply into the transcript. */
  private async turnOf(agent: AgentInfo, compose: () => string | undefined, o: { talking?: boolean; onTurn?: (turnId: string) => void } = {}): Promise<TurnResult | undefined> {
    const message = compose();
    if (!message) return undefined;
    this.seen(agent.key, this.transcript.length);
    this.showLanes();
    this.show({ t: "turn", agent: agent.key });
    const turnId = `${this.uid}m${++this.turnIds}`;
    o.onTurn?.(turnId); // the todo list knows which turn works on its item (it stops that one only)
    const out = await this.d.runTurn(agent, message, { speak: this.mode === "voice", text: true, turnId });
    if (out.reply) { this.add(agent.key, out.reply); if (saysNothing(out.reply)) this.show({ t: "passed", agent: agent.key }); else if (o.talking) this.setTalking(agent.key); }
    else if (!out.failed) this.show({ t: "passed", agent: agent.key }); // NoReply: silence, the tile shrugs
    return out;
  }

  /** The keeper of the todo list reads a line of the user's that went to others: it records the work it asks for, else says nothing. */
  private watch(key: string, line: Line) {
    return this.prompt(key, () => {
      const at = this.transcript.indexOf(line);
      if (at < 0 || at < (this.cursors.get(key) ?? 0)) return undefined;
      return "(From the meeting, not from the user: you keep the todo list, so you read their lines to your colleagues too. Do not answer what was said to them: only record the work it asks for, and say in one short sentence what you added. With nothing to record, reply with exactly NoReply.)";
    });
  }

  /** The facts of the meeting for its minutes. */
  facts(): Facts {
    const ref = (a: AgentInfo) => ({ key: a.key, name: a.displayName });
    const left = Array.from(new Map(this.joins.filter((j) => j.left).map((j) => [j.agent.key, j])).values()).filter((j) => this.away(j.agent.key));
    return {
      room: this.d.room!, mode: this.mode, startedAt: this.startedAt, endedAt: this.lostAt ?? Date.now(), title: this.title, ...(this.tz ? { tz: this.tz } : {}),
      participants: [...this.participants, ...left.filter((j) => !j.observer).map((j) => j.agent)].map(ref), observers: [...this.observers, ...left.filter((j) => j.observer).map((j) => j.agent)].map(ref),
      ...(this.facilitator ? { facilitator: this.facilitator.key } : {}),
      lines: this.transcript.map((l) => ({ speaker: l.speaker, text: l.text })),
    };
  }

  /** One unspoken closing turn; one more try after a pause. The error, or undefined when it went through. */
  private async closingCall(agent: AgentInfo, message: string, pauseMs = this.d.pauseMs ?? 3000): Promise<string | undefined> {
    const attempt = async () => { const out = await this.d.runTurn(agent, message, { speak: false, text: false }).catch((e) => ({ failed: String(e?.message ?? e) })); return out.failed && out.failed !== "stopped" ? out.failed : undefined; };
    let failed = await attempt();
    if (failed) { await new Promise((r) => setTimeout(r, pauseMs)); failed = await attempt(); }
    this.d.write({ type: "meeting.catchup", agent: agent.key, ok: !failed, ...(failed ? { error: failed.slice(0, 200) } : {}) });
    return failed;
  }

  /** The writer's closing call is the request for the minutes: its answer is the four sections. One more try on a failed turn, or with a reminder when the answer was not the sections. */
  private async writeMinutes(f: Facts, writer: AgentInfo): Promise<{ text: string } | { error: string }> {
    const mine = whatToDo(writer.key), todo = this.d.todo?.forMinutes() ?? "";
    const extra = [todo, mine === "For your information." ? "" : `Besides, like everyone who was in the meeting: ${mine} Your answer stays the minutes only.`].filter(Boolean).join("\n\n");
    const first = this.message(writer, { closing: true, request: writerRequest(f, { withTranscript: true, extra: extra || undefined }) });
    this.seen(writer.key, this.transcript.length);
    let ask = first, error = "the answer did not have the four sections";
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await this.d.runTurn(writer, ask, { speak: false, text: false }).catch((e) => ({ reply: "", failed: String(e?.message ?? e) }));
      if (out.failed && out.failed !== "stopped") { error = out.failed.slice(0, 200); ask = first; await new Promise((r) => setTimeout(r, this.d.pauseMs ?? 3000)); continue; } // a busy agent: a moment, then once more
      const s = sectionsOf(out.reply);
      if (s) { this.d.write({ type: "meeting.catchup", agent: writer.key, ok: true }); return { text: compose(f, s) }; }
      ask = REMINDER;
    }
    this.d.write({ type: "meeting.catchup", agent: writer.key, ok: false, error });
    return { error };
  }

  /** The user left without keeping the meeting: nothing more is logged, no minutes, nobody is sent anything. */
  cancel() {
    if (this.ended) return;
    this.ended = true;
    this.rounds.forEach((r) => { r.cancelled = true; });
    this.d = { ...this.d, write: () => {} };
  }

  /**
   * The meeting is over. Everyone in the room gets ONE last unspoken call, detached: the lines it has not seen and the minutes. The writer is
   * asked first, and its call is the request for the minutes. A meeting in which nothing was said gets no minutes. `logged`: its end is in the
   * log already (a restart came while it was being wrapped up: lost.ts closes it again).
   */
  end(reason?: string, o: { logged?: boolean } = {}) {
    if (this.ended) return;
    this.ended = true;
    this.rounds.forEach((r) => { r.cancelled = true; });
    if (!o.logged) this.d.write({ type: "meeting.end", agent: this.participants[0].key, participants: this.keys, ...(reason ? { reason } : {}) });
    this.closing = this.idle().then(async () => {
      const room = this.d.room;
      let f: Facts | undefined, minutes: string | undefined, wrote: string | undefined;
      if (room && this.transcript.length > this.restored) {
        f = this.facts();
        const writer = this.writer;
        putMinutes(room, { state: "writing", at: Date.now(), writer: writer.key });
        this.show({ t: "minutes", state: "writing", writer: writer.key });
        const out = await this.writeMinutes(f, writer);
        if ("text" in out) { minutes = out.text; wrote = writer.key; putMinutes(room, { state: "ok", at: Date.now(), writer: writer.key, text: out.text }); }
        else putMinutes(room, { state: "failed", at: Date.now(), writer: writer.key, error: out.error });
        this.show({ t: "minutes", state: "text" in out ? "ok" : "failed", writer: writer.key });
      }
      for (const agent of this.members) {
        if (agent.key === wrote) continue;
        const from = this.cursors.get(agent.key) ?? 0;
        if (!this.transcript.slice(from).some((l) => l.speaker !== agent.key) && !minutes && !this.d.todo?.block(agent.key, { closing: true })) continue;
        const message = this.message(agent, { closing: true, ...(minutes ? { minutes: minutesMessage(f!, minutes, agent.key) } : {}) });
        this.seen(agent.key, this.transcript.length);
        await this.closingCall(agent, message);
      }
    }).catch(() => {});
  }
}
