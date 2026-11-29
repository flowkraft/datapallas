import { patchRoom, roomDoc } from "./history";
import type { AgentInfo } from "./meeting/types";
import type { Protocol } from "./protocol";

/*
 * The todo list of one call or meeting. A call has none until the user types /todolist in it: without one nothing here runs, the agents get
 * exactly the messages they got before, and the todo lines of a reply are ignored. Made, it stays with the call (the History keeps it with the
 * room: Continue brings it back, deleting the call deletes it; a new call has none). It is kept by one agent, the keeper (the writer of the
 * minutes when it was made: the facilitator, else the first participant; in a call its agent), who stays the keeper when others join later.
 *
 * What the agents decide: what is work to do (and what is only talk), the words of an item, merging and splitting, who does what and in what order,
 * whether an item is really done, what they say about it. They say it with todo lines in their replies (protocol.ts), never spoken or shown.
 * What the hub does (here): the numbers and times, the storage, the count on the page, the 90 seconds in which the user can still correct a new
 * item before anyone starts on it, and the turns that keep the work going: the keeper is asked to hand the items out, each agent gets its next
 * item when it is free (one item a turn, so the user's lines get in between), the keeper is asked to check what a colleague finished. The rules go
 * in the agents' messages only while a list is on, so nothing about a list is in any agent's memory.
 *
 * A list that waits for the user's go (`wait`: /todolist --wait-for-go, or "Wait for my go" on the page, any time): its items are recorded the same
 * way but nobody starts one, and none is handed out, until the user says to do it, in their own words ("do item 2"); the keeper writes TodoGo for
 * it, and from there that item goes on as above. Switched back, every item goes on by itself.
 *
 * Sticky notes, optional: short lines the keeper pins above the items (TodoSticky: <words>, TodoSticky <n>: <words>, TodoUnstick <n>), in the
 * list's Markdown as `> 🟨 <words>` lines in their order. The first one is shown where it is seen most (the call's bar); the rules steer it to
 * the next action ("TodoSticky: Next Action: Draft the CHANGELOG entry"). Compact, as a sticky note: a few words, the details in the answer.
 */

/** How long a new item waits before anyone may start on it: the user can still correct it or take it back meanwhile. */
export const GRACE_MS = Number(process.env.VOICE_TODO_GRACE_MS || 90000);

/** `new`: in its 90 seconds; `open`: waiting for its agent (`to`) or to be handed out; `working`: its agent began it; `finished`: a colleague
 * says it is finished, the keeper has not checked it yet; `done`: ticked by the keeper. A removed item is gone (its number is not used again). */
export type TodoState = "new" | "open" | "working" | "finished" | "done";
/** `go`: when the user said to do it (TodoGo), or its agent began it; what a list that waits needs before anyone starts on it. */
export type TodoItem = { id: number; text: string; state: TodoState; addedAt: number; readyAt: number; to?: string; startedAt?: number; finishedAt?: number; doneAt?: number; note?: string; go?: number };
/** `wait`: the items wait for the user's go (absent: they go on by themselves after their 90 seconds). `sticky`: its sticky notes. */
export type TodoList = { room: string; title: string; keeper: string; createdAt: number; next: number; items: TodoItem[]; closedAt?: number; wait?: true; sticky?: string[] };
/** What the page and the History show of a list. */
export type TodoView = { room: string; title: string; keeper: string; createdAt: number; closed: boolean; wait?: true; sticky?: string[]; done: number; total: number; items: { id: number; text: string; state: TodoState; to?: string; note?: string; go?: true }[] };
type TodoLine = Extract<Protocol, { kind: "todo" }>;

export const countOf = (l: Pick<TodoList, "items">) => ({ done: l.items.filter((i) => i.state === "done").length, total: l.items.length });
export function viewOf(l: TodoList): TodoView {
  return { room: l.room, title: l.title, keeper: l.keeper, createdAt: l.createdAt, closed: !!l.closedAt, ...(l.wait ? { wait: true as const } : {}), ...(l.sticky?.length ? { sticky: l.sticky } : {}), ...countOf(l),
    items: l.items.map((i) => ({ id: i.id, text: i.text, state: i.state, ...(i.to ? { to: i.to } : {}), ...(i.note ? { note: i.note } : {}), ...(i.go ? { go: true as const } : {}) })) };
}
/** May anyone work on this item now: always, unless its list waits for the user's go and they have not given it (one in progress goes on). */
const ready = (l: Pick<TodoList, "wait">, i: TodoItem) => !l.wait || !!i.go || i.state === "working";
const isList = (v: unknown): v is TodoList => !!v && typeof v === "object" && Array.isArray((v as TodoList).items) && typeof (v as TodoList).keeper === "string";
/** The list kept with a call or meeting (the History's record of its room), or null. */
export function getTodo(room: string): TodoList | null {
  try { const t = roomDoc(room).todo; return isList(t) ? t : null; } catch { return null; }
}
const putTodo = (l: TodoList) => { try { patchRoom(l.room, { todo: l }); } catch { /* best effort, like the rest of the History */ } };
/** Whether the list of a call the hub does not hold now (it ended: the History) waits for the user's go; it is so when the call goes on. */
export function setWaitKept(room: string, wait: boolean): TodoList | null {
  const l = getTodo(room);
  if (!l) return null;
  if (wait) l.wait = true; else delete l.wait;
  putTodo(l);
  return l;
}

const same = (a: string, b: string) => a.replace(/\W+/g, " ").trim().toLowerCase() === b.replace(/\W+/g, " ").trim().toLowerCase();
/** When an item may be ticked (`tick`: TodoDone for the keeper, TodoFinished for a colleague): not while it is blocked. */
const onlyDone = (tick: string) => `${tick} <n> only when the work is really finished; if it is blocked or waiting on the user, write TodoNote <n>: <why> and leave it open.`;
/** One message in so many carries the whole rules again (an agent's conversation may have been compacted since). */
const TEACH_EVERY = 8;

type Kind = "dispatch" | "work" | "judge" | "request";
export type TodoDeps = {
  room: string;
  /** Who is in the call now (a call: its agent; a meeting: everyone in the room). */
  members: () => AgentInfo[];
  /** A call with one agent (not a meeting). */
  plain: () => boolean;
  /** Who keeps a list made now (or when its keeper is not in the room any more). */
  keeperOf: () => AgentInfo;
  title: () => string;
  /** A turn the list starts with `agent`, after its earlier turns, when the user's lines are in; its message is the lines it has not read and
   * `note()`, made when the turn goes (undefined: nothing to do any more, no turn). */
  prompt: (agent: string, note: () => string | undefined, o: { onTurn?: (turnId: string) => void }) => Promise<unknown>;
  /** Stops one turn of `agent` (an item taken off the list while its agent was on it, in a turn of its own). */
  stopTurn: (agent: string, turnId: string) => void;
  page: (m: Record<string, unknown>) => void;
  write: (e: { type: string; agent: string; [k: string]: unknown }) => void;
};

export class Todo {
  list: TodoList | null = null;
  /** A list was on in this session of the room: its agents get the closing note at the end. */
  private live = false;
  private told = new Map<string, number>(); // per agent: the messages with the list it has had in this session
  private queued = new Map<string, Map<Kind, { again: boolean }>>();
  private stalled = new Set<string>(); // its last item turn began nothing: no next one until something changes for it, or the user speaks to it
  private moves = new Map<string, number>(); // per agent: the items it began, finished or ticked
  private work = new Map<string, { turnId?: string; began: Set<number> }>(); // the item turn an agent is in now
  private news = new Map<string, string[]>(); // per agent: what changed for it, told in its next message
  private judging = new Set<string>(); // finished an item in the turn it is in: the keeper checks it once that turn is over
  private closedIn: "call" | "meeting" | undefined; // the closing notes are written after the meeting is gone
  private timer: ReturnType<typeof setTimeout> | undefined;
  private gen = 0; // Stop drops what was asked before it
  private d: TodoDeps;

  constructor(deps: TodoDeps) { this.d = deps; }

  private get where() { return this.list?.closedAt && this.closedIn ? this.closedIn : this.d.plain() ? "call" : "meeting"; }
  private isOpen() { return !!this.list && !this.list.closedAt; }
  private nameOf(k: string) { return this.d.members().find((m) => m.key === k)?.displayName ?? k.slice(0, 1).toUpperCase() + k.slice(1); }
  private member(k: string) { return this.d.members().some((m) => m.key === k); }
  private byName(w: string) { const f = (v: string) => v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); return this.d.members().find((x) => [x.displayName, x.key, ...(x.aliases ?? [])].some((n) => f(n) === f(w))); }

  private save() { if (this.list) putTodo(this.list); }
  /** The page shows the list now (`open`: it opens it, /todolist without words when there is one). */
  show(open = false) { if (this.list) this.d.page({ t: "todo", list: viewOf(this.list), ...(open ? { open: true } : {}) }); }
  private changed() { this.save(); this.show(); }
  private log(type: string, agent: string, data: Record<string, unknown> = {}) { this.d.write({ type: `todo.${type}`, agent, ...data }); }

  /** The room was made again (Continue): its list, if it had one (resume() puts it on again). */
  load() { this.list = getTodo(this.d.room); }
  /** A meeting the hub lost in a restart is closed now (lost.ts): its list, if it had one, goes in its minutes and its members' last message. */
  recover() { this.load(); this.live = !!this.list; }

  /** /todolist: the list of this call, kept by the keeper from now on (`wait`: /todolist --wait-for-go). */
  create(wait = false): TodoList {
    const k = this.d.keeperOf();
    const l: TodoList = { room: this.d.room, title: this.d.title(), keeper: k.key, createdAt: Date.now(), next: 1, items: [], ...(wait ? { wait: true as const } : {}) };
    this.list = l; this.live = true;
    this.log("created", k.key, { keeper: k.key, title: l.title.slice(0, 200), ...(wait ? { wait } : {}) });
    this.changed();
    return l;
  }

  /** The user switched the list ("Wait for my go" on the page, /todolist --wait-for-go or --auto-work): `wait`, its items wait for their go.
   * Every agent is told and reads the rules whole again; switched back, what waited goes on now. */
  setWait(wait: boolean) {
    const l = this.list;
    if (!l || !!l.wait === wait) return;
    if (wait) l.wait = true; else delete l.wait;
    this.log("mode", l.keeper, { wait });
    if (this.isOpen()) {
      this.told.clear();
      for (const a of this.d.members()) this.tell(a.key, wait ? "The user switched the todo list: from now on nobody starts an item until they say to do it (an item already in progress is finished)." : "The user switched the todo list: from now on the items are worked on by themselves, each after its 90 seconds.");
      if (!wait) this.handOut(false);
    }
    this.changed();
  }

  /** The keeper must be in the room: a call that went on without it gives the list to another. */
  private keeper(): string {
    const l = this.list!;
    if (!this.member(l.keeper)) { const k = this.d.keeperOf(); this.log("keeper", k.key, { from: l.keeper }); l.keeper = k.key; this.save(); }
    return l.keeper;
  }

  /** `/todolist <words>`: the keeper does what they ask with the list (made first when there was none); `conversation`: what was said so far. */
  request(words: string, conversation: string) {
    const k = this.keeper();
    this.log("request", k, { text: words.slice(0, 500) });
    const note = `The user typed in the ${this.where}: /todolist ${words}\n\n(From the ${this.where}, not from the user: this is about the todo list you keep. Do what it asks with the list.` +
      " When it asks for items from what was said, read the whole conversation below and record every piece of work in it that the user asked for, as the rules say (nothing that is on the list already);" +
      ` then say back only a short summary: how many items, and what they are about, not each one.)\n\nThe conversation so far:\n\n${conversation || "(nothing was said yet)"}`;
    this.ask(k, "request", () => note);
  }

  // ---- what an agent reads with each message while the list is on

  private row(i: TodoItem, me: string): string {
    const who = (k?: string) => (!k ? "" : k === me ? "you" : this.nameOf(k));
    const state = i.state === "new" ? `new, in the user's 90 seconds to correct it: nobody starts it yet${i.to ? `; for ${who(i.to)}` : ""}`
      : i.state === "open" && !ready(this.list!, i) ? `to do, waits for the user's go${i.to ? `; for ${who(i.to)}` : ""}`
      : i.state === "open" ? (i.to ? `to do, ${who(i.to) === "you" ? "yours" : `${who(i.to)}'s`}` : "to do, not handed out yet")
      : i.state === "working" ? `in progress, ${who(i.to)}` : i.state === "finished" ? `finished by ${who(i.to)}, to be checked by ${who(this.list!.keeper)}` : "done";
    const text = i.state === "done" && i.text.length > 90 ? `${i.text.slice(0, 90).trimEnd()}…` : i.text;
    return `- [${i.state === "done" ? "x" : " "}] #${i.id} ${text}${i.state === "done" ? "" : ` (${state})`}${i.note ? ` (note: ${i.note})` : ""}`; // a Markdown task list, as on the page
  }
  private rows(me: string): string {
    const l = this.list!, { done, total } = countOf(l);
    return [total ? `The list now (${done} of ${total} done):` : "The list is empty.", ...(l.sticky ?? []).map((t) => `> 🟨 ${t}`), ...l.items.map((i) => this.row(i, me))].join("\n");
  }

  private rules(me: string, whole: boolean): string {
    const l = this.list!, w = this.where, keeper = this.nameOf(l.keeper), lines = "These lines stand alone on their own line, best at the end of your answer; never say them aloud or explain them.";
    const go = `TodoGo <n>${w === "meeting" ? " (TodoGo <n>: <name> when the user said who does it)" : ""}`;
    if (me === l.keeper) {
      if (!whole) return `(From the ${w}, not from the user: the todo list you keep, as before: TodoAdd: <task> for each piece of work the user asks for, before anyone starts on it (nothing that is only talk); TodoEdit <n>: <words>, TodoRemove <n>,` +
        `${w === "meeting" ? " TodoAssign <n>: <name>," : ""} TodoStart <n>, TodoDone <n>, TodoNote <n>: <words>; optional, shown at the top: TodoSticky: Next Action: <the next step in a few words, like a sticky note>. ${l.wait ? `The items wait for the user's go: nobody starts one before they say to do it; then ${go}. ` : ""}${onlyDone("TodoDone")} ${lines}`;
      return `(From the ${w}, not from the user: the user started a todo list for this ${w} (/todolist), and you keep it.` +
        "\n- When their words ask for work to be done (to do, fix, check, find out, write, change, send something...), record it before anyone starts on it: one line per item, TodoAdd: <the task, short and complete in itself>." +
        (w === "meeting" ? " You read their lines to your colleagues too: record that work the same way (TodoAdd for <name>: <task> when the user said who does it)." : "") +
        " Not items: context, opinions, thinking aloud, plans they do not ask to carry out now, and questions you can answer at once from what you know (just answer those). Merge what belongs together, split what is separate, never add what is on the list already. When you are not sure they want it done, ask in one short sentence instead of adding it." +
        `\n- Say back briefly what you added ("Added #4: ..."). A correction of an item is an edit, not a new item: TodoEdit <n>: <new words>. "Remove 17" is TodoRemove 17.` +
        (l.wait ? `\n- This list waits for the user's go: do not start an item, nor hand one out, until they say to do it, in any words ("do item 2", "go on with 3 and 4", "do them all"). Then write ${go} for each item they named; the ${w} then ` +
          (w === "meeting" ? "gives each one their items, one at a time (it asks you to hand out the ones the user named nobody for). When a colleague writes TodoFinished <n>, you check it and tick it: TodoDone <n>." : "gives you them to work on, one at a time.")
        : `\n- Do not start an item in the turn you record it: the ${w} gives the user 90 seconds to correct a new item, then ` +
          (w === "meeting" ? "asks you to hand the items out (TodoAssign <n>: <name>, you too) and gives each one their items, one at a time. When a colleague writes TodoFinished <n>, you check it and tick it: TodoDone <n>." : "gives you the items to work on, one at a time.")) +
        ` As you begin one: TodoStart <n>. ${onlyDone("TodoDone")} Say what you start and what you finished, in a few words.` +
        `\n- Sticky notes, optional (the list works the same without them): short lines pinned above the items (> 🟨 in the list). The first one is shown to the user at the top of the ${w}, so use it` +
        " for what helps them most, the next action: TodoSticky: Next Action: <the one next step, short and concrete> (e.g. TodoSticky: Next Action: Draft the CHANGELOG entry)." +
        " Keep each note compact, like a real sticky note: a few words (about ten), no paths, lists or explanations; the details go in your answer or the items." +
        " Keep it current as the work moves on (the same line again replaces it). A sticky note can hold anything else worth keeping in sight too (TodoSticky 2: Waiting on: the user's OK for the date);" +
        " TodoSticky <n>: <words> sets the nth, TodoUnstick <n> takes one off." +
        `\n- ${lines}`;
    }
    if (!whole) return `(From the ${w}, not from the user: the todo list, kept by ${keeper}, as before: you work only on items handed to you${l.wait ? ` (they wait for the user's go; ${keeper} records it)` : ""}; TodoStart <n>, TodoFinished <n>, TodoNote <n>: <words>. ${onlyDone("TodoFinished")} ${lines}`;
    return `(From the ${w}, not from the user: this ${w} has a todo list (the user started it with /todolist), kept by ${keeper}.` +
      ` Work only on the items handed to you: what the user asks for goes on the list first (${keeper} records it), so do not start work from their words, even when they name you; say in a few words that it goes on the list, or answer at once when it needs no work.` +
      (l.wait ? ` The items wait for the user's go: when they tell you to do one, ${keeper} records it and the ${w} hands it to you; just say in a few words that you will.` : "") +
      ` When an item is handed to you: TodoStart <n> as you begin, TodoFinished <n> when you have finished, with one sentence on the result (${keeper} checks it). ${onlyDone("TodoFinished")}` +
      ` ${lines}`;
  }

  /** What `agent` reads with its message while the list is on ("" without one); `closing`: its last message of the call or meeting. */
  block(agent: string, o: { closing?: boolean } = {}): string {
    if (o.closing) return this.closingNote(agent);
    if (!this.isOpen() || !this.member(agent)) return "";
    this.keeper();
    const n = this.told.get(agent) ?? 0;
    this.told.set(agent, n + 1);
    const news = this.news.get(agent) ?? [];
    this.news.delete(agent);
    return [this.rules(agent, n % TEACH_EVERY === 0), ...news.map((x) => `(${x})`), this.rows(agent) + ")"].join("\n");
  }

  /** The items not done, each with who has it and how far it is (`me`: its own are "yours"); "" when all are done. */
  private notDone(me?: string): string {
    return this.list!.items.filter((i) => i.state !== "done").map((i) => `#${i.id} ${i.text} (${!i.to ? "not handed out" : i.to === me ? "yours" : this.nameOf(i.to)}, ${i.state === "working" ? "in progress" : i.state === "finished" ? "finished, not checked" : "to do"})`).join("; ");
  }
  /** The last message of an agent of a call or meeting that had a list on: it closed with it. */
  closingNote(agent: string): string {
    if (!this.live || !this.list) return "";
    const open = this.notDone(agent), { done, total } = countOf(this.list);
    return `(The todo list of this ${this.where} closed with it and does not carry over: do not go on with its open items unless the user asks you again.` +
      ` As it closed (${done} of ${total} done)${open ? `, not done: ${open}` : ""}.)`;
  }
  /** For the minutes: the items not done, which belong in their Action items. */
  forMinutes(): string {
    if (!this.live || !this.list?.items.length) return "";
    const open = this.notDone(), { done, total } = countOf(this.list);
    const pins = this.list.sticky?.length ? ` Its sticky notes: ${this.list.sticky.join("; ")}.` : "";
    return `The meeting kept a todo list (${done} of ${total} done). ${open ? `Its items not done belong in the Action items, with who had them: ${open}.` : "All its items were done."}${pins}`;
  }
  /** Who should read the user's lines to others in a meeting (to record their work): the keeper, while a list is on. */
  watcher(): string | undefined { return this.isOpen() && !this.d.plain() ? this.keeper() : undefined; }

  // ---- the todo lines of the agents' replies

  apply(agent: string, p: TodoLine) {
    const l = this.list;
    if (!l) return; // no list: the line means nothing (the agents are not told about lists then)
    if (l.closedAt && !["done", "finished", "note"].includes(p.op)) return; // a turn that ran on after the end may still report its item
    const keeper = agent === l.keeper, now = Date.now();
    const items = p.ids.map((id) => l.items.find((i) => i.id === id)).filter((i): i is TodoItem => !!i);
    const moved = () => this.moves.set(agent, (this.moves.get(agent) ?? 0) + 1);
    const refused = () => this.log("refused", agent, { op: p.op, ids: p.ids });
    switch (p.op) {
      case "add": {
        if (!keeper) return refused();
        const text = (p.text ?? "").replace(/\s+/g, " ").trim();
        if (!text || l.items.some((i) => same(i.text, text))) return;
        const to = p.who ? this.byName(p.who)?.key : undefined;
        const it: TodoItem = { id: l.next++, text, state: "new", addedAt: now, readyAt: now + GRACE_MS, ...(to ? { to } : {}) };
        l.items.push(it);
        this.log("add", agent, { id: it.id, text: text.slice(0, 500), ...(to ? { to } : {}) });
        this.schedule();
        break;
      }
      case "edit": {
        if (!keeper) return refused();
        const it = items[0];
        if (!it || !p.text) return;
        it.text = p.text.replace(/\s+/g, " ").trim();
        if (it.to && it.to !== agent && it.state === "working") this.tell(it.to, `Todo item #${it.id} was changed to: ${it.text}`);
        this.log("edit", agent, { id: it.id, text: it.text.slice(0, 500) });
        break;
      }
      case "remove": {
        if (!keeper) return refused();
        for (const it of items) {
          l.items = l.items.filter((x) => x !== it);
          this.log("remove", agent, { id: it.id, text: it.text.slice(0, 200) });
          if (it.state !== "working" || !it.to || it.to === agent) continue;
          const w = this.work.get(it.to);
          // a turn of its own for this one item: it stops now; else its agent is told in its next message
          if (w?.turnId && w.began.size === 1 && w.began.has(it.id)) { this.d.stopTurn(it.to, w.turnId); this.log("stopped", it.to, { id: it.id }); }
          this.tell(it.to, `Todo item #${it.id} (${it.text}) was taken off the list: stop working on it.`);
        }
        break;
      }
      case "assign": {
        if (!keeper) return refused();
        const to = p.who ? this.byName(p.who) : undefined;
        if (!to) return refused();
        for (const it of items) {
          if (it.state === "done") continue;
          if (it.to && it.to !== to.key && it.to !== agent && it.state === "working") this.tell(it.to, `Todo item #${it.id} (${it.text}) was handed to ${to.displayName}: stop working on it.`);
          if ((it.to !== to.key && it.state === "working") || it.state === "finished") { it.state = "open"; it.startedAt = undefined; } // handed on, or handed back: not finished after all
          it.to = to.key;
          this.log("assign", agent, { id: it.id, to: to.key });
        }
        this.stalled.delete(to.key);
        this.kick(to.key);
        break;
      }
      case "start": {
        for (const it of items) {
          if (it.state === "done" || (it.to && it.to !== agent && !keeper)) continue;
          it.to = agent; it.state = "working"; it.startedAt = now; it.go ??= now;
          this.work.get(agent)?.began.add(it.id);
          moved();
          this.log("start", agent, { id: it.id });
        }
        break;
      }
      case "go": {
        // the user said to do these (a list that waits for their go): they need no more of their 90 seconds; `who`, the one they named
        const to = p.who ? this.byName(p.who)?.key : undefined;
        if (!keeper && to && to !== agent) return refused();
        for (const it of items) {
          if (it.state === "done" || it.state === "finished") continue;
          it.go = now;
          if (it.state === "new") it.state = "open";
          if (it.state === "open") { if (to) it.to = to; else if (!keeper) it.to ??= agent; }
          this.log("go", agent, { id: it.id, ...(it.to ? { to: it.to } : {}) });
        }
        this.handOut(false);
        break;
      }
      case "finished":
      case "done": {
        for (const it of items) {
          if (it.state === "done") continue;
          if (p.op === "done" && keeper) { it.state = "done"; it.doneAt = now; } // the keeper ticks (its own items too)
          else if (keeper && it.to === agent) { it.state = "done"; it.doneAt = now; } // the keeper finished its own item
          else { it.state = "finished"; it.finishedAt = now; it.to ??= agent; }
          if (p.text && it.state !== "done") it.note = p.text;
          moved();
          this.log(it.state === "done" ? "done" : "finished", agent, { id: it.id });
        }
        if (l.closedAt) break;
        if (items.some((i) => i.state === "finished")) this.judging.add(agent); // turnEnded
        this.kick(agent); // its next item, after this turn
        break;
      }
      case "reopen": {
        if (!keeper) return refused();
        for (const it of items) { it.state = "open"; it.doneAt = undefined; it.finishedAt = undefined; this.log("reopen", agent, { id: it.id }); if (it.to) { this.stalled.delete(it.to); this.kick(it.to); } }
        break;
      }
      case "note": {
        const it = items[0];
        if (!it || !p.text) return;
        it.note = p.text;
        this.log("note", agent, { id: it.id, text: p.text.slice(0, 200) });
        break;
      }
      case "sticky": {
        // the nth sticky note (none named: the first); a number past the last adds one at the end
        if (!keeper) return refused();
        const text = (p.text ?? "").replace(/\s+/g, " ").trim(), notes = l.sticky ?? [], n = p.ids[0] ?? 1;
        if (!text) return;
        if (n <= notes.length) notes[n - 1] = text; else notes.push(text);
        l.sticky = notes;
        this.log("sticky", agent, { n: Math.min(n, notes.length), text });
        break;
      }
      case "unstick": {
        if (!keeper) return refused();
        const notes = l.sticky ?? [];
        for (const n of Array.from(new Set(p.ids)).sort((a, b) => b - a)) if (n <= notes.length) { this.log("unstick", agent, { n, text: notes[n - 1] }); notes.splice(n - 1, 1); }
        if (notes.length) l.sticky = notes; else delete l.sticky;
        break;
      }
    }
    this.changed();
  }

  private tell(agent: string, text: string) { this.news.set(agent, [...(this.news.get(agent) ?? []), text]); }

  /** A turn of `agent` is over: what it finished in it goes to the keeper to check, once its answer is in the transcript (right after this, hence the timer). */
  turnEnded(agent: string) {
    if (!this.judging.delete(agent)) return;
    const t = setTimeout(() => { if (this.list && this.isOpen()) this.ask(this.list.keeper, "judge", () => this.judgeNote()); }, 0);
    t.unref?.();
  }

  // ---- the turns that keep the work going

  /** The 90 seconds of the earliest new item: then the items whose time is up are ready. */
  private schedule() {
    clearTimeout(this.timer); this.timer = undefined;
    if (!this.isOpen()) return;
    const next = Math.min(...this.list!.items.filter((i) => i.state === "new").map((i) => i.readyAt));
    if (!Number.isFinite(next)) return;
    this.timer = setTimeout(() => this.ripe(), Math.max(0, next - Date.now()) + 50);
    this.timer.unref?.();
  }
  private ripe() {
    this.timer = undefined;
    if (!this.isOpen()) return;
    const now = Date.now(), due = this.list!.items.filter((i) => i.state === "new" && i.readyAt <= now);
    for (const i of due) i.state = "open";
    if (due.length) { this.log("ready", this.list!.keeper, { ids: due.map((i) => i.id) }); this.changed(); this.handOut(); }
    this.schedule();
  }
  /** The open items go on (in a list that waits, the ones the user gave the go for): a call's (or a one-agent room's) to its agent; in a meeting
   * the keeper hands out the ones nobody has. `judge`: and the keeper checks what is finished. */
  private handOut(judge = true) {
    const l = this.list!, k = this.keeper();
    const loose = l.items.filter((i) => i.state === "open" && !i.to && ready(l, i));
    if (loose.length && this.d.members().length === 1) { for (const i of loose) i.to = k; this.save(); this.show(); }
    else if (loose.length) this.ask(k, "dispatch", () => this.dispatchNote());
    for (const a of Array.from(new Set(l.items.filter((i) => i.to && (i.state === "open" || i.state === "working") && ready(l, i)).map((i) => i.to!)))) { this.stalled.delete(a); this.kick(a); }
    if (judge && l.items.some((i) => i.state === "finished")) this.ask(k, "judge", () => this.judgeNote());
  }

  /** `agent` gets its next item when it is free (one turn per item, so the user's lines get in between): unless it is stalled. */
  private kick(agent: string) {
    if (!this.isOpen() || this.stalled.has(agent) || !this.member(agent)) return;
    if (!this.list!.items.some((i) => i.to === agent && (i.state === "open" || i.state === "working") && ready(this.list!, i))) return;
    this.ask(agent, "work", () => this.workNote(agent));
  }

  /**
   * One turn of `kind` waiting for `agent` at a time (a request: as many as typed); its words are made when it goes, from the list as it is then.
   * A work turn holds its place until it is over: asked again meanwhile, it goes once more afterwards; else the next one goes only when it moved
   * an item (an item turn that began nothing is not asked again by itself).
   */
  private ask(agent: string, kind: Kind, note: () => string | undefined) {
    if (!this.isOpen()) return;
    const q = this.queued.get(agent) ?? new Map<Kind, { again: boolean }>();
    this.queued.set(agent, q);
    const waiting = kind === "request" ? undefined : q.get(kind);
    if (waiting) { waiting.again = true; return; }
    const token = { again: false }, gen = this.gen, before = () => this.moves.get(agent) ?? 0, mine: { turnId?: string; began: Set<number> } = { began: new Set() };
    if (kind !== "request") q.set(kind, token);
    const free = () => { if (q.get(kind) === token) q.delete(kind); };
    let ran = false, from = 0;
    void this.d.prompt(agent, () => {
      if (kind !== "work") free(); // from here one more of its kind may wait behind it
      if (gen !== this.gen || !this.isOpen() || !this.member(agent)) return undefined;
      if (kind === "work" && this.stalled.has(agent)) return undefined;
      token.again = false;
      const t = note();
      if (t) { ran = true; from = before(); if (kind === "work") this.work.set(agent, mine); }
      return t;
    }, { onTurn: (id) => { if (kind === "work") mine.turnId = id; } }).catch(() => undefined).then(() => {
      free();
      if (this.work.get(agent) === mine) this.work.delete(agent);
      if (gen !== this.gen) return;
      if (kind === "work") { if ((ran && before() > from) || token.again) this.kick(agent); else if (ran) this.stalled.add(agent); }
      if (kind === "judge" && ran && this.list) this.kick(this.list.keeper);
    });
  }

  private item(i: TodoItem) { return `#${i.id} "${i.text}"${i.note ? ` (note: ${i.note})` : ""}`; }
  private workNote(agent: string): string | undefined {
    const l = this.list!, w = this.where, keeper = agent === l.keeper;
    const going = l.items.filter((i) => i.to === agent && i.state === "working"), open = l.items.filter((i) => i.to === agent && i.state === "open" && ready(l, i));
    if (!going.length && !open.length) return undefined;
    return `(From the ${w}, not from the user: your todo items.` +
      (going.length ? ` Still in progress for you: ${going.map((i) => this.item(i)).join("; ")}: finish ${going.length > 1 ? "them" : "it"} first, or say what is in the way (TodoNote <n>: <a few words>).` : "") +
      (open.length ? ` Waiting for you: ${open.map((i) => this.item(i)).join("; ")}.${going.length ? "" : " Take the one that should come first: TodoStart <n>, a few words on which one you start, then do it."}` : "") +
      ` ${onlyDone(keeper ? "TodoDone" : "TodoFinished")} The result in one sentence. Only one item in this turn: the ${w} gives you the next one afterwards.)`;
  }
  private dispatchNote(): string | undefined {
    const l = this.list!, loose = l.items.filter((i) => i.state === "open" && !i.to && ready(l, i));
    if (!loose.length) return undefined;
    const why = l.wait ? (loose.length === 1 ? "the user said to do this item, and it is" : "the user said to do these items, and they are") : loose.length === 1 ? "this item has had its 90 seconds and is" : "these items have had their 90 seconds and are";
    return `(From the meeting, not from the user: ${why} ready: ${loose.map((i) => this.item(i)).join("; ")}.` +
      " Hand each one out now: TodoAssign <n>: <name>, to whoever in the room fits it best (you too), and say who does what in one short sentence. The meeting then gives each one their items, one at a time.)";
  }
  private judgeNote(): string | undefined {
    const done = this.list!.items.filter((i) => i.state === "finished");
    if (!done.length) return undefined;
    return `(From the ${this.where}, not from the user: ${done.map((i) => `${this.nameOf(i.to ?? "")} finished ${this.item(i)}`).join("; ")} (what they said is above). Check ${done.length > 1 ? "each one" : "it"}:` +
      ` ${onlyDone("TodoDone")} If something is missing, say what in one short sentence and hand it back (TodoAssign <n>: <name>).)`;
  }

  /** The user spoke to these agents (`to`): one that stopped asking for its next item (an item turn that began nothing, or Stop) goes on with it;
   * the others keep still (a line to one agent never sets another thinking). */
  ownerSaid(to: string[]) {
    if (!this.isOpen()) return;
    for (const a of to) if (this.stalled.delete(a)) this.kick(a);
  }
  /** Stop: nothing more is asked by itself (what waits is dropped; the running turns are stopped by the room), and the items in progress wait
   * again; the user's next line to an agent sets its work going again. */
  halt() {
    if (!this.isOpen()) return;
    this.gen++; this.queued.clear(); this.work.clear();
    for (const a of this.d.members()) this.stalled.add(a.key);
    let any = false;
    for (const i of this.list!.items) if (i.state === "working") { i.state = "open"; any = true; }
    if (any) this.changed();
  }

  /** The call or meeting goes on (Continue): the list is on again; an item that was in progress goes back to its agent, who checks what is
   * already done and finishes it; new items have their 90 seconds again; the work goes on by itself. */
  resume(why = "the call ended") {
    const l = this.list;
    if (!l) return;
    l.closedAt = undefined;
    this.live = true; this.told.clear(); this.stalled.clear(); this.gen++; this.queued.clear(); this.work.clear();
    const now = Date.now();
    for (const i of l.items) {
      if (i.state === "working") { i.state = "open"; i.note = `it was in progress when ${why}: check what is already done first`; }
      if (i.state === "new") i.readyAt = now + GRACE_MS;
    }
    this.log("continue", l.keeper, countOf(l));
    this.changed();
    this.handOut();
    this.schedule();
  }
  /** The call became a meeting: what was asked of the call's agent and not begun goes again, in the meeting, and everyone reads the rules whole. */
  moved() {
    if (!this.isOpen()) return;
    this.gen++; this.queued.clear(); this.work.clear(); this.told.clear();
    this.handOut();
  }
  /** The call or meeting is over: the list stays with it, read only, and nothing more is asked. */
  close() {
    const l = this.list;
    if (!l || l.closedAt) return;
    this.closedIn = this.where;
    l.closedAt = Date.now();
    clearTimeout(this.timer); this.timer = undefined;
    this.gen++; this.queued.clear();
    this.log("closed", l.keeper, countOf(l));
    this.changed();
  }
}

/**
 * "/todolist [--wait-for-go | --auto-work] [words]" typed in a call or meeting. Without words: the call's todo list is made (kept by the writer of
 * the minutes, in a call its agent), or the page shows the one it has. With words: its keeper does what they ask with it (made first when there was
 * none), with what was said so far. --wait-for-go: its items wait for the user's go; --auto-work (as without): they go on by themselves; on a list
 * that is there, either one switches it. Only a typed /todolist makes a list: nothing an agent says, nothing spoken. The notices for the page.
 */
export const TODOLIST = /^\/todolist(?:\s+(\S[\s\S]*))?$/i;
export function todoCommand(todo: Todo, typed: string | undefined, o: { meeting: boolean; nameOf: (k: string) => string; conversation: () => string; notice: (text: string) => void }) {
  const flags = /^((?:--\S+\s*)*)([\s\S]*)$/.exec(typed ?? "")!, opts = flags[1].split(/\s+/).filter(Boolean).map((f) => f.toLowerCase()), words = flags[2].trim() || undefined;
  const odd = opts.find((f) => f !== "--wait-for-go" && f !== "--auto-work");
  if (odd) return o.notice(`/todolist does not know ${odd.slice(0, 40)}: --wait-for-go (the items wait until you say to do them) or --auto-work (they go on by themselves after 90 seconds, as without).`);
  const wait = opts.length ? opts[opts.length - 1] === "--wait-for-go" : undefined;
  const had = !!todo.list && !todo.list.closedAt;
  if (!todo.list) todo.create(!!wait);
  else if (!had) todo.resume(); // the list of this same room, closed when it ended before
  const switched = wait !== undefined && !!todo.list!.wait !== wait;
  if (switched) todo.setWait(wait!);
  const name = o.nameOf(todo.list!.keeper), waits = !!todo.list!.wait;
  if (switched) o.notice(waits ? "Todo list switched: the items now wait for your go (say which one to do: \"do item 2\")." : "Todo list switched: the items now go on by themselves, each after its 90 seconds.");
  if (!words) {
    if (had) { if (!switched) todo.show(true); return; }
    return o.notice(`Todo list started for this ${o.meeting ? "meeting" : "call"}, kept by ${name}: each task you ask for is recorded before anyone starts on it, and ${waits ? "waits for your go (say which one to do: \"do item 2\")" : "waits 90 seconds for your corrections"}. ☑ (Alt+3) shows it.`);
  }
  o.notice(`/todolist ${words} → ${name}`);
  todo.request(words, o.conversation());
}

/** What a live call or meeting gives its todo list (call.ts VoiceCall, meetingRoom.ts MeetingRoom). */
export type TodoHost = {
  readonly kind: "call" | "meeting";
  todoMembers(): AgentInfo[];
  todoKeeper(): AgentInfo;
  todoTitle(): string;
  todoPrompt(agent: string, note: () => string | undefined, o: { onTurn?: (turnId: string) => void }): Promise<unknown>;
  stopAt(agent: string, turnId: string): void;
  tell(m: Record<string, unknown>): void;
};
/** The todo list of a room and the live call or meeting that holds it now: a call that becomes a meeting hands it on (attach). */
export type HostedTodo = { todo: Todo; attach: (host: TodoHost) => void };
export function hostedTodo(room: string, log?: (room: string, e: { type: string; agent: string; [k: string]: unknown }) => void): HostedTodo {
  const box: { host?: TodoHost } = {};
  const todo = new Todo({
    room,
    members: () => box.host?.todoMembers() ?? [],
    plain: () => box.host?.kind !== "meeting",
    keeperOf: () => box.host!.todoKeeper(),
    title: () => { try { const own = roomDoc(room).title?.trim(); if (own) return own; } catch { /* no History: the room's own name */ } return box.host?.todoTitle() ?? "Call"; },
    prompt: (agent, note, o) => box.host?.todoPrompt(agent, note, o) ?? Promise.resolve(undefined),
    stopTurn: (agent, turnId) => box.host?.stopAt(agent, turnId),
    page: (m) => box.host?.tell(m),
    write: (e) => { try { log?.(room, e); } catch { /* the History is best effort */ } },
  });
  return { todo, attach: (host) => { box.host = host; } };
}
