/*
 * One queue per agent, used by every door (its chat page, the AI Hub window, a call or meeting, the OpenAI-compatible
 * endpoint, Send from the Prompts tab): Letta Code runs one turn at a time per conversation, and each agent has one lifelong
 * conversation, so two doors never run a turn of the same agent at once. Different agents run in parallel. A turn still
 * waiting when its caller leaves (its signal aborts) drops out of the line.
 * Kept on globalThis, so a hot reload does not forget who holds an agent.
 */
export type Door = "chat" | "window" | "voice" | "meeting" | "api" | "kilo" | "prompts" | "a2a" | "actions" | "sync" | "system";
export type Holder = { agent: string; door: Door; label: string; since: number };
type Waiter = { agent: string; door: Door; since: number };

const G = globalThis as unknown as { __agentQueueTails?: Map<string, Promise<void>>; __agentQueueState?: { holders: Map<string, Holder>; waiting: Waiter[] } };
const tails: Map<string, Promise<void>> = (G.__agentQueueTails ??= new Map());
const S: { holders: Map<string, Holder>; waiting: Waiter[] } = (G.__agentQueueState ??= { holders: new Map(), waiting: [] });

const plain = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/[^A-Za-z0-9 _.:>#-]/g, "").slice(0, n) : "");

export class LeftTheQueue extends Error {
  constructor() { super("the caller left before its turn"); }
}

/** Waits for the agent's turn; returns the function that ends it (call it exactly once, in a finally). */
export async function waitForTurn(agent: string, door: Door, signal?: AbortSignal, label = ""): Promise<() => void> {
  const w: Waiter = { agent, door, since: Date.now() };
  S.waiting.push(w);
  const before = tails.get(agent) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const tail = before.then(() => mine);
  tails.set(agent, tail);
  tail.then(() => { if (tails.get(agent) === tail) tails.delete(agent); });
  try {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) return reject(new LeftTheQueue());
      const onAbort = () => reject(new LeftTheQueue());
      signal?.addEventListener("abort", onAbort, { once: true });
      before.then(() => { signal?.removeEventListener("abort", onAbort); resolve(); });
    });
  } catch (e) {
    S.waiting = S.waiting.filter((x) => x !== w);
    release(); // the ones behind go on as soon as the one before ends
    throw e;
  }
  S.waiting = S.waiting.filter((x) => x !== w);
  const me: Holder = { agent, door, label: plain(label, 80), since: Date.now() };
  S.holders.set(agent, me);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (S.holders.get(agent) === me) S.holders.delete(agent);
    release();
  };
}

/** Runs `fn` as the agent's turn: waits in its queue, runs, and always lets the next one go. */
export async function withAgentTurn<T>(agent: string, door: Door, fn: () => Promise<T>, opts: { signal?: AbortSignal; label?: string } = {}): Promise<T> {
  const done = await waitForTurn(agent, door, opts.signal, opts.label);
  try {
    return await fn();
  } finally {
    done();
  }
}

/** Who holds each busy agent and how many wait, for the screens ("Athena is busy: a chat message, 1 waiting"). */
export function queueNow(): { agent: string; holder: Holder | null; waiting: number }[] {
  const agents = new Set<string>([...S.holders.keys(), ...S.waiting.map((w) => w.agent)]);
  return [...agents].map((agent) => ({ agent, holder: S.holders.get(agent) ?? null, waiting: S.waiting.filter((w) => w.agent === agent).length }));
}

export const isBusy = (agent: string) => S.holders.has(agent) || S.waiting.some((w) => w.agent === agent);
