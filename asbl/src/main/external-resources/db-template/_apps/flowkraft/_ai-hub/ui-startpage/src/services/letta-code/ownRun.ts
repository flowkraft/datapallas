/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { randomUUID } from "node:crypto";

/*
 * One turn, followed by its own run(s). Letta tags every stream message with the id of the run that wrote it, and the App Server's loop
 * status says which client messages each run answers (`client_message_ids_by_run_id`). The message is sent with an id of ours; only the
 * output of the runs that answer it is read, and the turn ends when one of THEM finishes, never earlier.
 *
 * Why not the SDK's session.stream(): it gives any output to the turn it waits for. A run the App Server starts by itself on the same
 * conversation (a background task's completion notice) ended our turn with ITS result, the SDK then dropped our real run's output as
 * "settled", the session was closed, and Letta never finished that run: every later turn of the agent failed with "already has an
 * active run". So the raw messages of the session's own connection are read here, and the SDK's own converter turns
 * our run's deltas into the usual SDK messages. `controller` and `turns` are SDK internals, only read: if a new SDK renames them, the
 * turn fails at once with a plain message instead of misreading.
 *
 * A turn takes more messages of ours while it runs (`add`): the App Server queues them and gives the agent everything
 * queued at its next step, together with the result of the tool it ran (or, after an answer that runs no more tools, in a run of their own
 * right after it). Their runs are ours too, and the turn ends only when every message it took has been answered, so that answer is read here
 * and never lost to a closed session. One that still waits in the App Server's queue can be taken back (`takeBack`); one the agent has
 * received is announced in the stream as `{ type: "steer_read", id }`.
 */

export type OwnEnd = { ok: boolean; stopReason: string; error?: string; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };

// the SDK's success stop reasons (SUCCESS_STOP_REASONS)
const SUCCESS = new Set(["end_turn", "tool_rule", "requires_approval"]);
// the App Server is idle, our message is in no queue and no run took it, for this long: it was dropped
const LOST_IDLE_MS = 10_000;
const HELD_MAX = 5000;

export class OwnRun {
  /** The client message id the message is sent with (`session.send(m, { otid })`). */
  readonly clientId = `hub-${randomUUID()}`;
  /** The runs that answer our message. */
  readonly mine = new Set<string>();
  /** Runs known to answer other messages (or none: the App Server's own). */
  private others = new Set<string>();
  /** Runs whose output came while we waited and was not ours. */
  get skipped(): Set<string> { return new Set(Array.from(this.seen).filter((r) => !this.mine.has(r))); }
  private seen = new Set<string>();
  end: OwnEnd | null = null;
  private queue: any[] = [];
  private wake: (() => void) | null = null;
  private held = new Map<string, any[]>(); // output of runs not known yet, by run id
  private heldCount = 0;
  private finished = new Map<string, OwnEnd>(); // runs that ended before we knew they were ours
  private offs: Array<() => void> = [];
  private controller: any = null;
  private sentAt = 0;
  private inQueue = false;
  private idleSince = 0; // the last loop status said: nothing running (0 = not idle, or not known)
  private syncedAt = 0;
  private looseError = ""; // the last error the App Server gave without a run or a client id
  /** Our messages: the first one and those added while the turn runs; a run that answers any of them is ours. */
  private ids = new Set<string>([this.clientId]);
  /** The added messages the agent has not received yet. */
  private unanswered = new Set<string>();
  /** Ours that wait in the App Server's queue: client message id -> queue item id (update_queue). */
  private queued = new Map<string, string>();
  private takingBack = new Set<string>();
  /** How our run ended while an added message was still unanswered: the turn ends with it once that one is answered (or taken back). */
  private lastEnd: OwnEnd | null = null;
  private closed = false;

  private constructor(private session: any) {}

  /** Listens BEFORE the message is sent, so nothing of the run is missed. */
  static async open(session: any): Promise<OwnRun> {
    await session.ready();
    const own = new OwnRun(session);
    own.attach();
    return own;
  }

  private attach() {
    const c = this.session.controller;
    if (typeof c?.onMessage !== "function" || typeof this.session.turns?.transformStreamDelta !== "function")
      throw new Error("the Letta SDK changed: the turn cannot follow its own run (services/letta-code/ownRun.ts)");
    this.controller = c;
    this.offs.push(c.onMessage((m: any) => { try { this.onRaw(m); } catch { /* one odd message never breaks the turn */ } }));
    const client = c.client;
    if (typeof client?.onDisconnect === "function")
      this.offs.push(client.onDisconnect(() => this.finish({ ok: false, stopReason: "stream_closed", error: "the connection to the App Server was lost" })));
  }

  /** Call right after `send`: the SDK replaces a connection that went idle, then the new one is listened to as well. */
  sent() {
    this.sentAt = Date.now();
    if (this.session.controller && this.session.controller !== this.controller) this.attach();
  }

  /**
   * Another message of ours, sent while the turn runs: the App Server gives it to the agent at its next step (or right after the answer), and
   * the turn follows the run that answers it. Its client id comes back (to take it back with); null when the turn has already ended.
   */
  async add(message: unknown): Promise<string | null> {
    if (this.end || this.closed) return null;
    const id = `hub-${randomUUID()}`;
    this.ids.add(id); this.unanswered.add(id); // before it is sent: an end that comes meanwhile waits for its answer
    try { await this.session.send(message, { otid: id }); this.sent(); return id; }
    catch { this.ids.delete(id); this.drop(id); return null; }
  }

  /** An added message is taken back out of the App Server's queue: true when it was still there (the agent never gets it). */
  async takeBack(id: string): Promise<boolean> {
    // just sent: its place in the queue may not be announced yet
    for (let i = 0; i < 20 && this.unanswered.has(id) && !this.queued.has(id) && !this.closed; i++) await new Promise((r) => setTimeout(r, 100));
    const item = this.queued.get(id);
    if (!item || !this.unanswered.has(id)) return false;
    this.takingBack.add(id);
    let removed = false;
    try { removed = (await this.session.removeQueuedMessage(item))?.removed === true; } catch { /* given to the agent meanwhile */ }
    this.takingBack.delete(id);
    if (!removed) return false;
    this.ids.delete(id); this.queued.delete(id); this.drop(id);
    return true;
  }

  /** Every added message the agent has not received is taken back (a turn that is stopped leaves nothing behind it in the queue). */
  async takeBackAll(): Promise<void> { await Promise.all(Array.from(this.unanswered).map((id) => this.takeBack(id))); }

  /** An added message that will never be answered: a turn whose run had ended waited only for it. */
  private drop(id: string) {
    this.unanswered.delete(id);
    if (this.lastEnd && !this.unanswered.size) this.finish(this.lastEnd);
  }

  /** An added message has reached the agent (it left the queue, or a run answers it). */
  private answered(id: string) {
    if (!this.unanswered.delete(id)) return;
    this.queue.push({ type: "steer_read", id }); this.poke();
  }

  /** A run of ours ended: the turn ends, unless an added message is still waiting for its run. */
  private ended(e: OwnEnd) {
    if (this.unanswered.size) this.lastEnd = e; else this.finish(e);
  }

  close() {
    this.closed = true;
    for (const off of this.offs.splice(0)) { try { off(); } catch { /* gone */ } }
    this.held.clear();
    this.poke();
  }

  /** Our run's messages, as SDK messages; ends when our run has ended (see `end`) or `signal` aborts. */
  async *messages(signal?: AbortSignal): AsyncGenerator<any> {
    const onAbort = () => this.poke();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setInterval(() => this.lostCheck(), 2000);
    try {
      while (true) {
        while (this.queue.length) yield this.queue.shift();
        if (this.end || signal?.aborted) return;
        await new Promise<void>((r) => (this.wake = r));
      }
    } finally {
      clearInterval(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  private poke() { const w = this.wake; this.wake = null; w?.(); }

  private onRaw(m: any) {
    // after the end only the queue is still followed: a steer left in it is taken back (ownTurn)
    if (!m || typeof m !== "object" || (this.end && m.type !== "update_queue")) return;
    const agent = this.session.agentId, conv = this.session.conversationId;
    const rt = m.runtime ?? { agent_id: m.agent_id, conversation_id: m.conversation_id };
    if ((rt.agent_id && rt.agent_id !== agent) || (rt.conversation_id && rt.conversation_id !== conv)) return;
    if (m.type === "update_loop_status") {
      const ls = m.loop_status ?? {};
      const by: Record<string, unknown> = ls.client_message_ids_by_run_id ?? {};
      for (const [run, ids] of Object.entries(by)) {
        if (Array.isArray(ids) && ids.some((id) => typeof id === "string" && this.ids.has(id))) { this.own(run); for (const id of ids) if (typeof id === "string") this.answered(id); }
        else if (!this.mine.has(run)) this.other(run);
      }
      // The App Server ties a run to its client messages before it sends the run's first delta (turnCorrelation.observeRun), so a held run
      // this status does not name answers no client message: one the App Server started by itself (a background task's notice).
      for (const run of Array.from(this.held.keys())) if (!(run in by)) this.other(run);
      const active: string[] = Array.isArray(ls.active_run_ids) ? ls.active_run_ids : [];
      const idle = ls.status === "WAITING_ON_INPUT" && active.length === 0;
      this.idleSince = idle ? this.idleSince || Date.now() : 0;
    } else if (m.type === "update_queue") {
      const items: any[] = Array.isArray(m.queue) ? m.queue : [];
      const now = new Map<string, string>(items.filter((i) => this.ids.has(i?.client_message_id) && i?.id !== undefined).map((i) => [i.client_message_id, String(i.id)]));
      // an added message that left the queue without being taken back: the App Server has given it to the agent
      for (const id of Array.from(this.queued.keys())) if (!now.has(id) && !this.takingBack.has(id)) this.answered(id);
      this.queued = now;
      this.inQueue = now.size > 0;
    } else if (m.type === "turn_finished" && typeof m.stop_reason === "string") {
      const e: OwnEnd = { ok: SUCCESS.has(m.stop_reason), stopReason: m.stop_reason, ...(typeof m.error === "string" ? { error: m.error } : {}), ...(m.usage && typeof m.usage === "object" ? { usage: m.usage } : {}) };
      const run = typeof m.run_id === "string" ? m.run_id : "";
      if (run && this.mine.has(run)) this.ended(e);
      else if (run && !this.others.has(run)) this.finished.set(run, e);
    } else if (m.type === "stream_delta" && m.delta && typeof m.delta === "object" && !Array.isArray(m.delta)) {
      const d = m.delta;
      const run = typeof d.run_id === "string" ? d.run_id : "";
      const named = Array.isArray(d.client_message_ids) && d.client_message_ids.some((id: unknown) => typeof id === "string" && this.ids.has(id));
      if (named && run) this.own(run);
      if (named || (run && this.mine.has(run))) {
        this.take(d);
        // an error that ends the turn before or without a run ("already has an active run")
        if (d.message_type === "loop_error" && d.is_terminal) this.finish({ ok: false, stopReason: typeof d.stop_reason === "string" ? d.stop_reason : "error", ...(typeof d.message === "string" ? { error: d.message } : {}) });
      } else if (!run && d.message_type === "loop_error" && typeof d.message === "string") this.looseError = d.message;
      else if (run) {
        this.seen.add(run);
        if (!this.others.has(run)) this.hold(run, d);
      }
    }
  }

  private own(run: string) {
    if (this.mine.has(run)) return;
    this.mine.add(run);
    this.others.delete(run);
    const h = this.held.get(run) ?? [];
    this.held.delete(run); this.heldCount -= h.length;
    for (const d of h) this.take(d);
    const f = this.finished.get(run);
    if (f) { this.finished.delete(run); this.ended(f); }
  }

  private other(run: string) {
    if (this.others.has(run)) return;
    this.others.add(run);
    const h = this.held.get(run);
    if (h) { this.held.delete(run); this.heldCount -= h.length; }
    this.finished.delete(run);
  }

  private hold(run: string, d: any) {
    const h = this.held.get(run) ?? [];
    h.push(d); this.held.set(run, h); this.heldCount++;
    while (this.heldCount > HELD_MAX) { // the oldest run held goes first
      const [first, list] = this.held.entries().next().value as [string, any[]];
      this.held.delete(first); this.heldCount -= list.length;
    }
  }

  private take(d: any) {
    const m = this.session.turns.transformStreamDelta(d);
    if (m) { this.queue.push(m); this.poke(); }
  }

  private finish(e: OwnEnd) {
    if (this.end) return;
    this.end = e;
    this.poke();
  }

  private lostCheck() {
    if (this.end) return;
    // output of a run nobody has told us about yet: ask for the loop status, which names the client messages of every run
    if (this.held.size && Date.now() - this.syncedAt >= 2000) {
      this.syncedAt = Date.now();
      const runtime = { agent_id: this.session.agentId, conversation_id: this.session.conversationId };
      void Promise.resolve().then(() => this.controller?.request?.("sync", { type: "sync", runtime })).catch(() => { /* the next tick asks again */ });
    }
    // our run has ended and the App Server sits idle with nothing of ours queued: an added message it took got no run (its answer never comes)
    if (this.lastEnd && !this.inQueue && this.idleSince && Date.now() - this.idleSince >= LOST_IDLE_MS) return this.finish(this.lastEnd);
    if (this.mine.size || !this.sentAt || this.inQueue || !this.idleSince) return;
    if (Date.now() - this.idleSince >= LOST_IDLE_MS && Date.now() - this.sentAt >= LOST_IDLE_MS)
      this.finish({ ok: false, stopReason: "error", error: this.looseError || "the App Server took the message but no run answered it" });
  }
}

/**
 * Sends `message` on `session` and yields only the messages of the run(s) that answer it (SDK messages), then one `result` made from how
 * THAT run ended (`success`, `error`, `errorCode` as the SDK's; plus `usage`, the runs followed and the runs skipped). Reading stops at the
 * result, or when `signal` aborts (then no result comes): a caller that passes a signal also aborts the run when it fires (session.abort()),
 * else the session would be closed under a run that is still going. `onOpen` gets the turn's OwnRun before the message is sent: to add more
 * messages to it while it runs (`add`), or take them back.
 */
export async function* ownTurn(session: any, message: unknown, signal?: AbortSignal, onOpen?: (own: OwnRun) => void): AsyncGenerator<any> {
  const own = await OwnRun.open(session);
  try {
    onOpen?.(own);
    await session.send(message, { otid: own.clientId });
    own.sent();
    yield* own.messages(signal);
    const e = own.end;
    if (!e) return;
    yield {
      type: "result", success: e.ok, stopReason: e.stopReason,
      ...(e.ok ? {} : { error: e.stopReason === "cancelled" ? "cancelled" : e.error || e.stopReason, errorCode: e.stopReason }),
      ...(e.usage ? { usage: e.usage } : {}),
      runIds: Array.from(own.mine), skipped: Array.from(own.skipped),
    };
  } finally {
    await own.takeBackAll(); // a turn that ended early (an error, a stop) leaves no steer of it in the App Server's queue
    own.close();
  }
}
