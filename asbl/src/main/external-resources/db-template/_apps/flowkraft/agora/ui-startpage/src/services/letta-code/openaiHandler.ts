/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { createHash, randomUUID } from "node:crypto";
import { getAgentDef, listAgentDefs } from "../../agents-lc/registry";
import { closeSession, findKnownAgentByKey, openLifelongConversation, releaseStuckRun, type KnownAgent } from "./conversations";
import { LeftTheQueue, withAgentTurn, type Door } from "./queue";
import { ownTurn } from "./ownRun";
import { noteActiveRunRefused } from "./live";
import { withSavedPictures } from "./pictures";
import { applyTurnEffort } from "./turnEffort";
import { applyAutoCompact, compactWhenIdle, runAutoCompactCommand, windowOnModel } from "./autoCompact";
import type { TurnChoice } from "../voice/roomChoices";
import { feedbackBlock, giveBackFeedback, takeFeedback } from "../feedback/feedback";
import { agentsHaveAiAccount } from "./aiProviders";
import { syncStatus } from "./startupSync";
import { AGENTS_BEING_PREPARED, AI_ACCOUNT_NEEDED } from "../../../lib/chat/errors";

/*
 * The OpenAI-compatible endpoint of each agent, on top of the Letta Code SDK:
 *   POST /api/openai/<agent>/v1/chat/completions   GET /api/openai/<agent>/v1/models
 * <agent> is the registry key (athena, hephaestus ...); the model names are `letta:<agent>`, and the `model` field of a request
 * is accepted and ignored (the path names the agent). Who may call it is decided by the middleware (the `useAi` capability; a
 * caller without a browser session sends its own machine token as a Bearer token).
 *
 * The agent has ONE lifelong conversation and already holds its history, so only the NEWEST user message of the request is
 * sent to it. Earlier messages in the body (a client replaying its transcript) and `system` messages (the persona is in the
 * agent's memory) are ignored on purpose. Chat2DB sends one user message and never a system one, so the rule fits it as is.
 * Every door of the agent (its chat page, the Agora window, a call, this endpoint ...) shares that one conversation, so the
 * turn waits for the agent's queue (queue.ts): the SDK would queue a second message itself, but its stream then returns the
 * FIRST request's answer.
 *
 * Kilo Code (the editor extension in code-server) is recognised by the header `X-Client: kilo` its provider config sets. For it:
 *   - the path agent `kilo` means "the agent is named in the sentinel of the system prompt" (the request's `model` only as a
 *     fallback), so ONE Kilo provider serves all the agents;
 *   - only requests whose system message holds KILO_SENTINEL (put there by each Kilo agent file) are chat turns; Kilo's own
 *     helper calls (title, summary, compaction, prompt enhancing) are answered here and never reach the agent;
 *   - the text part Kilo adds with the editor state (<environment_details>) is dropped from the user message;
 *   - a retry (same session, same number of user messages, same last message) gets the stored answer, not a second turn.
 * The Agora window sends `X-Agora-Door: window`: its turn waits in the queue as the window's, and the pictures of its message are also
 * saved in the agent's office (pictures.ts), the agent told where.
 * The App Server token is never sent to a client and never accepted from one.
 */

type ErrorType = "invalid_request_error" | "authentication_error" | "server_error";
type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };

/** The model name of an agent, as the models list gives it and the callers send it. */
export const modelName = (key: string) => `letta:${key}`;
const keyOf = (s: string) => s.replace(/^letta:/, "").trim().toLowerCase();

/** How long a turn waits while a run of the App Server's own holds the conversation (see runTurn). Changed only by tests. */
export const HELD = { retryMs: 5000, releaseAfterMs: 120_000, maxMs: 600_000 };

const zeroUsage = (): Usage => ({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
const json = (status: number, body: unknown) => Response.json(body, { status });
const sendError = (status: number, message: string, type: ErrorType, code: string | null = null) =>
  json(status, { error: { message, type, param: null, code } });

/** Each Kilo agent file puts this in its prompt; a Kilo request without it is a helper call, not a chat turn. */
const KILO_SENTINEL = "[[datapallas-chat";
const textOfContent = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => (p?.type === "text" ? p.text || "" : "")).join("\n") : "";
/** The agent named in the sentinel `[[datapallas-chat:athena]]` of the system prompt: Kilo's model picker is independent of its agent picker, so the prompt decides. */
const kiloAgentOf = (messages: unknown): string => {
  if (!Array.isArray(messages)) return "";
  for (const m of messages as any[]) {
    if (m?.role !== "system" && m?.role !== "developer") continue;
    const hit = /\[\[datapallas-chat:([a-z0-9-]{1,40})\]\]/.exec(textOfContent(m.content));
    if (hit) return hit[1];
  }
  return "";
};
const hasKiloSentinel = (messages: unknown) =>
  Array.isArray(messages) && messages.some((m: any) => (m?.role === "system" || m?.role === "developer") && textOfContent(m.content).includes(KILO_SENTINEL));
const isKiloRequest = (req: Request) => (req.headers.get("x-client") || "").toLowerCase() === "kilo";
/** Last answer per Kilo session: the retry check. Small and in memory; a restart only means a retry runs as a new turn. */
const lastKiloAnswer = new Map<string, { users: number; sig: string; reply: string }>();

type Part = { type: string; text?: string; image_url?: string | { url?: string } };
export type Sendable = string | ({ type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } })[];

/** The newest user message as something the SDK can send, or an error text for a 400. */
export function newestUserMessage(messages: unknown, kilo = false): { send: Sendable } | { error: string } {
  if (!Array.isArray(messages) || messages.length === 0) return { error: "`messages` must be a non-empty array." };
  const m: any = [...messages].reverse().find((x: any) => x?.role === "user");
  if (!m) return { error: "`messages` has no message with role \"user\"." };
  if (typeof m.content === "string") return m.content.trim() ? { send: m.content } : { error: "The newest user message is empty." };
  if (!Array.isArray(m.content)) return { error: "The newest user message has no usable content." };
  const out: Exclude<Sendable, string> = [];
  for (const p of m.content as Part[]) {
    if (kilo && p?.type === "text" && p.text?.trimStart().startsWith("<environment_details>")) continue; // Kilo's editor state, not typed by the user
    if (p?.type === "text" && p.text?.trim()) out.push({ type: "text", text: p.text });
    else if (p?.type === "image_url") {
      const url = typeof p.image_url === "string" ? p.image_url : p.image_url?.url || "";
      const mt = /^data:(image\/(?:png|jpeg|gif|webp));base64,([\s\S]+)$/.exec(url);
      if (!mt) return { error: "Image parts must be base64 data URLs (png, jpeg, gif or webp); http image URLs are not supported." };
      out.push({ type: "image", source: { type: "base64", media_type: mt[1], data: mt[2] } });
    }
  }
  return out.length ? { send: out } : { error: "The newest user message has no usable content." };
}

const SSE_HEADERS = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" };
const sseLine = (data: object | string) => `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;

/** A turn that did not reach the agent (agentForTurn's sentence): the same wire shape as a failed turn's, streamed or not. */
function sendFailedTurn(body: any, model: string, failed: string): Response {
  if (body?.stream !== true) return sendError(502, failed, "server_error", "agent_turn_failed");
  const id = `chatcmpl-${randomUUID()}`, created = Math.floor(Date.now() / 1000);
  const first = sseLine({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] });
  const error = sseLine({ error: { message: failed, type: "server_error", param: null, code: "agent_turn_failed" } });
  return new Response(first + error + sseLine("[DONE]"), { status: 200, headers: SSE_HEADERS });
}

/** A complete answer without the agent: Kilo's helper calls and replayed retries. Same wire shape as a real answer, streamed or not. */
function sendCanned(body: any, model: string, text: string): Response {
  const id = `chatcmpl-${randomUUID()}`, created = Math.floor(Date.now() / 1000);
  if (body?.stream === true) {
    const c = (delta: object, finish: string | null = null) => ({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] });
    let out = sseLine(c({ role: "assistant", content: "" })) + sseLine(c({ content: text })) + sseLine(c({}, "stop"));
    if (body?.stream_options?.include_usage === true) out += sseLine({ id, object: "chat.completion.chunk", created, model, choices: [], usage: zeroUsage() });
    return new Response(out + sseLine("[DONE]"), { status: 200, headers: SSE_HEADERS });
  }
  return json(200, { id, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage: zeroUsage() });
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((r) => { const t = setTimeout(r, ms); signal.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });

type TurnOutcome = { text: string; failed: string | null; usage: Usage };
/** What a turn's caller may add: `onStart`, called when the turn is the agent's (it waited its turn in the queue); `label`, the queue's words for it. */
export type TurnHooks = { onStart?: () => void; label?: string };

/** The doors whose turns bring the agent the feedback on its messages (feedback.ts): the ones that talk with people, not the hub's own work. */
const FEEDBACK_DOORS = new Set<Door>(["chat", "window", "voice", "meeting", "api", "prompts", "a2a", "actions"]);
const LABELS: Partial<Record<Door, string>> = { kilo: "Kilo Code", voice: "a call", meeting: "a meeting", prompts: "a prompt sent from the Prompts tab", a2a: "a message of another agent", actions: "an action sent from the Actions window" };

/** The feedback block in front of a message (its first text part, for one with pictures). */
function withFeedback(message: Sendable, block: string): Sendable {
  if (typeof message === "string") return `${block}\n\n${message}`;
  return [{ type: "text", text: block }, ...message];
}

/** What agentForTurn asks, each when it needs it; a test gives its own (setTurnReadinessDeps). */
export type TurnReadinessDeps = {
  hasAiAccount: () => boolean;
  /** Letta Code answered its readiness check the last time the hub's sync loop asked (startupSync.ts). */
  lettaCodeAnswered: () => boolean;
  /** The agent, null when the sync has not created it yet; throws when Letta Code does not answer. */
  findAgent: (key: string) => Promise<KnownAgent | null>;
};
let turnReadiness: TurnReadinessDeps = {
  hasAiAccount: () => agentsHaveAiAccount(),
  lettaCodeAnswered: () => syncStatus().ready,
  findAgent: (key) => findKnownAgentByKey(key),
};
/** A test's own answers to what agentForTurn asks. */
export const setTurnReadinessDeps = (d: Partial<TurnReadinessDeps>) => { turnReadiness = { ...turnReadiness, ...d }; };

/** The agent to run the turn with, or the one sentence the door answers with instead, as it is. */
export type AgentForTurn = { known: KnownAgent } | { answer: string };

/**
 * The one place that decides, for every agent turn, whether the agent can answer now. Every door asks it before its turn: the chat
 * windows and Kilo Code, /chat2db's and /chat2mnemo's agent (handleChatCompletions), the Actions window (actions.ts), the prompts
 * (prompts/send.ts), Agent2Agent (a2a.ts), calls and meetings (voice/callDeps.ts). First, no AI account: AI_ACCOUNT_NEEDED, which says
 * where to set one up. Then the agents still being prepared, AGENTS_BEING_PREPARED, at once, never after a wait: Letta Code did not
 * answer the sync loop's last check (it is being downloaded or started after the Agora, or restarted), does not answer now, or the sync
 * has not created the agent yet. Each door passes the sentence on unchanged.
 */
export async function agentForTurn(key: string): Promise<AgentForTurn> {
  if (!turnReadiness.hasAiAccount()) return { answer: AI_ACCOUNT_NEEDED };
  if (!turnReadiness.lettaCodeAnswered()) return { answer: AGENTS_BEING_PREPARED };
  const known = await turnReadiness.findAgent(key).catch(() => null);
  return known ? { known } : { answer: AGENTS_BEING_PREPARED };
}

/**
 * One turn of the agent's lifelong conversation, in the agent's queue: `message` is sent and only its own run is read (ownRun.ts).
 * `onText` gets the answer as it comes. A run the App Server started by itself (a wake after a background task) can hold the
 * conversation outside the queue: the turn then waits for it (up to HELD.maxMs) instead of failing, and once it has waited
 * HELD.releaseAfterMs the run is taken for a left-over and cancelled (releaseStuckRun). `signal` (the caller left) aborts the
 * turn, or takes the caller out of the queue (LeftTheQueue). `choice`: a call's or meeting's own model and thinking level for the agent
 * (turnEffort.ts, voice/roomChoices.ts); none, the agent's own. Before it runs, the agent's window is set for its Auto Compact point (on
 * the call's or meeting's model too); after it, the conversation is compacted in the quiet time when it is nearly there (autoCompact.ts).
 */
export async function runTurn(known: KnownAgent, message: Sendable, signal: AbortSignal, door: Door, onText: (t: string) => void, choice: TurnChoice | null = null, hooks: TurnHooks = {}): Promise<TurnOutcome> {
  // No AI account yet (AI Providers): the agent could only fail with the provider's own words. Every door asks agentForTurn first, which
  // answers it; this stays for a turn that comes another way, so nothing reaches the agent's conversation.
  if (!agentsHaveAiAccount()) return { text: "", failed: AI_ACCOUNT_NEEDED, usage: zeroUsage() };
  const out = await withAgentTurn(known.def.key, door, async () => {
    try { hooks.onStart?.(); } catch { /* the caller's own */ }
    // the feedback on its messages since its last turn, in front (given back below when the turn answers nothing)
    const fed = FEEDBACK_DOORS.has(door) ? takeFeedback(known.def.key) : [];
    const block = fed.length ? feedbackBlock(fed, known.def.key, (k) => getAgentDef(k)?.displayName ?? k) : "";
    if (block) message = withFeedback(message, block);
    await applyAutoCompact(known.id, known.def.key);
    await applyTurnEffort(known.id, choice, choice?.model ? await windowOnModel(known.def.key, choice.model) : null);
    const started = Date.now();
    let text = "", failed: string | null = null, usage = zeroUsage(), released = false;
    let session: any = await openLifelongConversation(known);
    const onGone = () => { Promise.resolve(session?.abort?.()).catch(() => {}); };
    signal.addEventListener("abort", onGone, { once: true });
    try {
      for (;;) {
        failed = null;
        for await (const m of ownTurn(session, message, signal)) {
          if (m.type === "assistant" && m.content) { text += m.content; onText(m.content); }
          else if (m.type === "stream_event" && m.event?.message_type === "usage_statistics") {
            const u = m.event;
            usage = { prompt_tokens: u.prompt_tokens ?? 0, completion_tokens: u.completion_tokens ?? 0, total_tokens: u.total_tokens ?? 0 };
          } else if (m.type === "error") failed = failed || m.message;
          else if (m.type === "result") {
            if (!m.success && !failed) failed = m.error || m.errorCode || "the turn failed";
            if (m.usage && !usage.total_tokens) usage = { prompt_tokens: m.usage.prompt_tokens ?? 0, completion_tokens: m.usage.completion_tokens ?? 0, total_tokens: m.usage.total_tokens ?? 0 };
            break;
          }
        }
        if (typeof failed === "string" && /already has an active run/i.test(failed)) noteActiveRunRefused(known.def.key, failed); // Agents Events & Debug: a run nobody works on
        const held = typeof failed === "string" && /already has an active run/i.test(failed) && !text && !signal.aborted && Date.now() - started < HELD.maxMs;
        if (!held) break;
        console.log(`[openai] ${known.def.key}: another run holds the conversation, waiting`);
        await closeSession(session);
        if (!released && Date.now() - started >= HELD.releaseAfterMs) { released = true; await releaseStuckRun(known).catch(() => {}); }
        await sleep(HELD.retryMs, signal);
        if (signal.aborted) break;
        session = await openLifelongConversation(known);
      }
    } catch (e: any) {
      failed = failed || e?.message || String(e);
    } finally {
      signal.removeEventListener("abort", onGone);
      await closeSession(session);
      if (fed.length && failed && !text) giveBackFeedback(known.def.key, fed);
    }
    return { text, failed, usage };
  }, { signal, label: hooks.label ?? LABELS[door] ?? "OpenAI endpoint" });
  setTimeout(() => void compactWhenIdle(known), 0);
  return out;
}

/** POST /api/openai/<agent>/v1/chat/completions. `pathAgent` is the path's agent (`kilo` for Kilo Code's one provider). */
export async function handleChatCompletions(req: Request, pathAgent: string): Promise<Response> {
  const t0 = Date.now();
  let body: any;
  try { body = await req.json(); } catch { return sendError(400, "The request body is not JSON.", "invalid_request_error", "invalid_json"); }
  const kilo = isKiloRequest(req);
  let agentKey = keyOf(pathAgent || "");
  // one Kilo provider for every agent: the path agent `kilo` takes the agent from the sentinel, else from the model field ("athena" or "datapallas/athena")
  if (kilo && agentKey === "kilo") agentKey = keyOf(kiloAgentOf(body?.messages) || String(body?.model || "").split("/").pop() || "");
  const stream = body?.stream === true;
  const log = (status: number | string) => console.log(`[openai] ${agentKey} ${stream ? "stream" : "json"} ${status} ${Date.now() - t0} ms`);

  if (kilo && !hasKiloSentinel(body?.messages)) { log("kilo helper call answered here"); return sendCanned(body, modelName(agentKey), "Chat"); }
  if (!getAgentDef(agentKey)) { log(404); return sendError(404, `The agent '${agentKey}' does not exist.`, "invalid_request_error", "model_not_found"); }

  // no AI account, or the agents still being prepared: the sentence at once, as a failed turn (agentForTurn, the one place that decides)
  const ready = await agentForTurn(agentKey);
  if ("answer" in ready) { log(`answered at once: ${ready.answer}`); return sendFailedTurn(body, modelName(agentKey), ready.answer); }
  const known = ready.known;

  const parsed = newestUserMessage(body?.messages, kilo);
  if ("error" in parsed) { log(400); return sendError(400, parsed.error, "invalid_request_error", "invalid_messages"); }
  const model = modelName(agentKey);
  // /autocompact is answered here, never by the agent (autoCompact.ts)
  const typed = typeof parsed.send === "string" ? parsed.send : parsed.send.map((p: any) => (p?.type === "text" ? p.text : "")).join("\n");
  const said = await runAutoCompactCommand(typed, agentKey);
  if (said !== null) { log("/autocompact answered here"); return sendCanned(body, model, said); }

  const fromWindow = !kilo && (req.headers.get("x-agora-door") || "").toLowerCase() === "window";
  if (fromWindow) parsed.send = withSavedPictures(agentKey, parsed.send);

  // a Kilo retry: same session, same number of user messages, same last message -> the stored answer
  const sid = req.headers.get("x-session-id") || "";
  const users = Array.isArray(body?.messages) ? body.messages.filter((x: any) => x?.role === "user").length : 0;
  const sig = kilo && sid ? createHash("sha1").update(JSON.stringify(parsed.send)).digest("hex") : "";
  const retryKey = `${agentKey}:${sid}`;
  const before = sig ? lastKiloAnswer.get(retryKey) : undefined;
  if (before && before.users === users && before.sig === sig) { log("kilo retry replayed"); return sendCanned(body, model, before.reply); }
  const remember = (r: TurnOutcome) => {
    if (!sig || r.failed || !r.text) return;
    lastKiloAnswer.set(retryKey, { users, sig, reply: r.text });
    if (lastKiloAnswer.size > 200) lastKiloAnswer.delete(lastKiloAnswer.keys().next().value as string);
  };

  // A client that leaves aborts the turn (or takes it out of the agent's queue).
  const gone = new AbortController();
  req.signal?.addEventListener("abort", () => gone.abort(), { once: true });
  const door: Door = kilo ? "kilo" : fromWindow ? "window" : "api";
  const id = `chatcmpl-${randomUUID()}`, created = Math.floor(Date.now() / 1000);
  const chunk = (delta: object, finish: string | null = null) => ({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] });
  const outcome = (e: any): TurnOutcome | null => (e instanceof LeftTheQueue ? null : { text: "", failed: e?.message || String(e), usage: zeroUsage() });

  if (!stream) {
    let r: TurnOutcome | null;
    try { r = await runTurn(known, parsed.send, gone.signal, door, () => {}); } catch (e) { r = outcome(e); }
    if (!r || gone.signal.aborted) { log("client left"); return new Response(null, { status: 499 }); }
    remember(r);
    log(r.failed ? "failed" : 200);
    if (r.failed) return sendError(502, r.failed, "server_error", "agent_turn_failed");
    return json(200, { id, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: r.text }, finish_reason: "stop" }], usage: r.usage });
  }

  // Streamed: the headers go out at once and a comment line every 15 s keeps the connection open while the turn waits in the queue.
  const includeUsage = body?.stream_options?.include_usage === true;
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const write = (s: string) => { if (closed) return; try { ctrl.enqueue(enc.encode(s)); } catch { closed = true; } };
  const out = new ReadableStream<Uint8Array>({
    start(c) { ctrl = c; },
    cancel() { closed = true; gone.abort(); },
  });
  void (async () => {
    write(sseLine(chunk({ role: "assistant", content: "" })));
    const heartbeat = setInterval(() => write(": keep-alive\n\n"), 15000);
    let r: TurnOutcome | null;
    try { r = await runTurn(known, parsed.send, gone.signal, door, (t) => write(sseLine(chunk({ content: t })))); }
    catch (e) { r = outcome(e); }
    finally { clearInterval(heartbeat); }
    if (r && !gone.signal.aborted) {
      if (r.failed) write(sseLine({ error: { message: r.failed, type: "server_error", param: null, code: "agent_turn_failed" } }));
      else { write(sseLine(chunk({}, "stop"))); if (includeUsage) write(sseLine({ id, object: "chat.completion.chunk", created, model, choices: [], usage: r.usage })); }
      write(sseLine("[DONE]"));
      remember(r);
    }
    log(!r || gone.signal.aborted ? "client left" : r.failed ? "failed" : 200);
    if (!closed) { closed = true; try { ctrl.close(); } catch { /* already closed */ } }
  })();
  return new Response(out, { status: 200, headers: SSE_HEADERS });
}

/** GET /api/openai/<agent>/v1/models: the registry's agents as OpenAI models (the path's agent is only the base URL). */
export function handleModels(): Response {
  return json(200, { object: "list", data: listAgentDefs().map((d) => ({ id: modelName(d.key), object: "model", created: 0, owned_by: "datapallas" })) });
}
