/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server records are untyped JSON */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDef, listAgentDefs } from "../../agents-lc/registry";
import { getLettaCodeClient, withTimeout } from "./client";
import { compactPointOf, contextWindowOf, LETTA_CODE_RESERVE, newbornOf } from "./context";
import { autoCompactOf } from "./autoCompact";
import type { Source } from "./autoCompactRules";
import { eventSummaries, transcriptFacts } from "./events";
import { createdAsKnown } from "./agentInfo";
import { agentRecordOf, conversationDir } from "./lettaData";
import { lifelongConversationId } from "./lifelong";
import { listMemory, withClient } from "./memoryApi";
import { thinkingOf } from "./modelChoice";
import { isBusy, queueNow } from "./queue";
import { callsOf, recentShapes, refreshUsage, toolsOf, usageReachable } from "./usageLog";

/*
 * What Agents Events & Debug shows, read only: one row per agent (all six, dormant Pythia too) and an agent's Debug tab (its page).
 * The App Server gives the agent, its system prompt and its messages; the transcripts give the events and the context the last
 * model call carried (events.ts); the key-proxy's usage log gives the model calls and the shape of the last requests (usageLog.ts).
 */
export type GlanceRow = {
  key: string; name: string; description: string; dormant: boolean; created: boolean | null; agentId: string | null;
  model: string | null; thinking: { set: string | null; levels: string[] } | null; busy: string | null; lastRun: string | number | null;
  ctx: null | { used: number; window: number | null; threshold: number | null; pct: number | null; at: number; fromCompaction: boolean };
  newborn: null | { tokens: number; parts: { system: number; memory: number; skills: number; tools: number }; measured: { tokens: number; at: number; model: string | null } | null };
  /** threshold: where it compacts now (its record's window); source: own value, its model's default, the global value or off (autoCompact.ts); modelWindow: the model's own. */
  autoCompact: { threshold: number | null; reserve: number; source: Source | null; modelWindow: number | null };
  compactions: number; lastCompaction: number | null; toolCalls: number; failed: number; lastToolCall: number | null;
};

const pct = (n: number, of: number | null) => (of ? Math.min(100, Math.round((n / of) * 100)) : null);

function busyLine(key: string): string | null {
  const q = queueNow().find((x) => x.agent === key);
  if (!q) return null;
  return q.holder ? `${q.holder.label || q.holder.door}${q.waiting ? ` · ${q.waiting} waiting` : ""}` : `a turn is about to start · ${q.waiting} waiting`;
}

/** One row per agent: model and thinking, context against the Auto Compact point, the newborn context, compactions, tool calls, last run. */
export async function glanceRows(): Promise<GlanceRow[]> {
  const sums = await eventSummaries();
  return Promise.all(listAgentDefs().map(async (def) => {
    let answered = true; // Letta Code did not answer: whether the agent is created is not known (agentInfo.ts createdAsKnown)
    const a = await agentRecordOf(def.key).catch(() => { answered = false; return undefined; });
    const facts = a ? await transcriptFacts(def.key).catch(() => null) : null;
    const window = contextWindowOf(a), threshold = compactPointOf(a);
    const ac = a ? await autoCompactOf(def.key, a).catch(() => null) : null;
    const nb = a ? await newbornOf(def.key, a) : null;
    const s = sums[def.key];
    const last = facts?.last ?? null;
    return {
      key: def.key, name: def.displayName, description: def.description, dormant: !!def.dormant, created: createdAsKnown(answered, a), agentId: a?.id ?? null,
      model: a?.model ?? null, thinking: a ? await thinkingOf(a).catch(() => null) : null, busy: busyLine(def.key), lastRun: a?.last_run_completion ?? null,
      ctx: last ? { used: last.used, window, threshold, pct: pct(last.used, threshold ?? window), at: last.at, fromCompaction: last.fromCompaction } : null,
      newborn: nb ? { tokens: nb.tokens, parts: nb.parts, measured: facts?.newborn ?? null } : null,
      autoCompact: { threshold, reserve: LETTA_CODE_RESERVE, source: ac?.source ?? null, modelWindow: ac?.modelWindow ?? null },
      compactions: s?.compactions ?? 0, lastCompaction: s?.lastCompaction ?? null,
      toolCalls: s?.toolCalls ?? 0, failed: s?.failed ?? 0, lastToolCall: s?.lastToolCall ?? null,
    };
  }));
}

export type ContextMessage = { id: string; time: string; type: string; text: string };
const textOf = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => (p?.type === "text" ? p.text : p?.type ? `[${p.type}]` : "")).join("") : c == null ? "" : JSON.stringify(c);
const FETCH_LIMIT = 2000;

/** The ids in context of the agent's lifelong conversation (its conversation.json), or undefined. */
function inContextIds(conversationId: string): string[] | undefined {
  try {
    const f = join(conversationDir(conversationId), "conversation.json");
    const ids = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).in_context_message_ids : undefined;
    return Array.isArray(ids) ? ids : undefined;
  } catch { return undefined; }
}

/** The messages of the agent's lifelong conversation that are in its context, newest first. */
export async function contextMessages(agentId: string): Promise<{ messages: ContextMessage[]; truncated: boolean; inContextKnown: boolean }> {
  const conversationId = await lifelongConversationId(agentId);
  const { raw, hasMore, ids } = await withClient(async (c: any) => {
    const list = await c.request("conversation_messages_list", { conversation_id: conversationId, query: { agent_id: agentId, order: "desc", limit: FETCH_LIMIT } });
    if (list?.success === false) throw new Error(`conversation_messages_list failed: ${list.error ?? "unknown error"}`);
    let ids = inContextIds(conversationId);
    if (!ids) { const conv = await c.request("conversation_retrieve", { conversation_id: conversationId }).catch(() => null); const x = conv?.conversation?.in_context_message_ids ?? conv?.in_context_message_ids; ids = Array.isArray(x) ? x : undefined; }
    return { raw: (list?.messages ?? []) as any[], hasMore: !!list?.has_more, ids };
  });
  const inContext = ids ? new Set(ids) : null;
  const messages = raw
    .filter((m) => !inContext || inContext.has(m.id) || inContext.has(String(m.id).split(":")[0]))
    .map((m) => ({ id: String(m.id), time: m.date ?? "", type: m.message_type ?? "", text: textOf(m.content ?? m.reasoning ?? m.text ?? "") }))
    .filter((m) => m.text);
  return { messages, truncated: hasMore, inContextKnown: !!inContext };
}

const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

/** One page of the messages in context, newest first; q = case-insensitive text the message says (its harness reminders left out). */
export async function contextMessagesPage(agentId: string, opts: { q?: string; page?: number; pageSize?: number }) {
  const all = await contextMessages(agentId);
  const q = String(opts.q ?? "").trim().toLowerCase().slice(0, 200);
  const list = q ? all.messages.filter((m) => m.text.replace(REMINDER, "").toLowerCase().includes(q)) : all.messages;
  const size = Math.min(50, Math.max(1, Number(opts.pageSize) || 5));
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(pages, Math.max(1, Number(opts.page) || 1));
  return { messages: list.slice((page - 1) * size, page * size), total: list.length, inContext: all.messages.length, page, pages, pageSize: size, truncated: all.truncated, inContextKnown: all.inContextKnown };
}

/** The harness reminders in the messages, grouped by their first real line: how many of each and one example. */
export function reminderKinds(messages: ContextMessage[]): { kind: string; n: number; example: string }[] {
  const kinds = new Map<string, { kind: string; n: number; example: string }>();
  for (const m of messages) for (const r of m.text.match(REMINDER) ?? []) {
    const line = r.replace(/<\/?system-reminder>/g, "").trim().split("\n").find((l) => l.trim() && !/^This is an automated/.test(l.trim())) ?? "reminder";
    const kind = line.replace(/^#+\s*/, "").slice(0, 80);
    const e = kinds.get(kind);
    kinds.set(kind, { kind, n: (e?.n ?? 0) + 1, example: e?.example ?? r });
  }
  return Array.from(kinds.values());
}

/**
 * An agent's Debug tab (and its Details tab's model card): its model and thinking, the context and its map (what the last request carried, by part, from the
 * key-proxy's shape of it, else the newborn estimate and the messages), its sources (system prompt, memory files, skills,
 * tools), its compactions, what it does right now and its tool calls. Null when the registry has no such agent.
 */
export async function agentDebug(key: string) {
  const def = getAgentDef(key);
  if (!def) return null;
  const listed = await agentRecordOf(key, 0);
  if (!listed) return { key, name: def.displayName, dormant: !!def.dormant, created: false as const };
  const a: any = await withTimeout(getLettaCodeClient().agents.retrieve(listed.id), 8000, "agents.retrieve").catch(() => listed);
  await refreshUsage();
  const shapes = await recentShapes().catch(() => []);
  const shape = [...shapes].reverse().find((s) => s.agent === a.id && s.tools?.length) ?? null;
  const tools = toolsOf(a.id);
  const memory = await listMemory(a.id).catch(() => []);
  const msgs = await contextMessages(a.id).catch(() => ({ messages: [] as ContextMessage[], truncated: false, inContextKnown: false }));
  const facts = await transcriptFacts(key).catch(() => null);
  const charsOf = (types: string[]) => msgs.messages.filter((m) => types.includes(m.type)).reduce((n, m) => n + m.text.length, 0);
  const window = contextWindowOf(a), threshold = compactPointOf(a);
  const ac = await autoCompactOf(key, a).catch(() => null);
  const nb = await newbornOf(key, a);
  const items = facts?.items ?? [];
  const calls = items.filter((e) => e.type === "Tool call");
  return {
    key, name: def.displayName, dormant: !!def.dormant, created: true as const, agentId: a.id, model: a.model ?? null, thinking: await thinkingOf(a).catch(() => ({ set: null, levels: [] })),
    busy: isBusy(key), lastRun: a.last_run_completion ?? null, window, threshold, reserve: LETTA_CODE_RESERVE,
    compactSource: ac?.source ?? null, modelWindow: ac?.modelWindow ?? null,
    context: facts?.last ? { ...facts.last, pct: pct(facts.last.used, threshold ?? window) } : null,
    newborn: nb ? { ...nb, measured: facts?.newborn ?? null } : null,
    baseSystem: String(a.system ?? ""),
    memory: memory.filter((e) => !e.relative_path.startsWith("skills/")).map((e) => ({ name: e.relative_path, size: e.size ?? (e.content ?? "").length, system: e.is_system, description: e.description })),
    skills: memory.filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e.relative_path)).map((e) => ({ name: e.relative_path.split("/")[1], description: e.description ?? "", size: e.size ?? (e.content ?? "").length })),
    tools, usageLog: usageReachable(),
    lastRequest: shape ? { time: shape.time, model: shape.model, effort: shape.effort, messages: shape.messages, chars: shape.chars, usage: shape.usage, skills: shape.skills } : null,
    calls: callsOf(a.id, 20),
    messageCount: msgs.messages.length, messagesTruncated: msgs.truncated, inContextKnown: msgs.inContextKnown,
    messageChars: { user: charsOf(["user_message"]), assistant: charsOf(["assistant_message", "reasoning_message"]), tools: charsOf(["tool_call_message", "tool_return_message"]) },
    reminders: reminderKinds(msgs.messages),
    compactions: items.filter((e) => e.type === "Compaction").slice(-20).reverse(),
    toolCalls: calls.slice(-30).reverse(),
    rightNow: calls.length && calls[calls.length - 1].status === "pending" ? calls[calls.length - 1] : null,
  };
}
