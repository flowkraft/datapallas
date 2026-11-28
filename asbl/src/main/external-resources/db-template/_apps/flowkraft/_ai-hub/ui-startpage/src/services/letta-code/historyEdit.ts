/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's transcript rows are untyped JSON */
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { lifelongConversationId } from "./lifelong";
import { backupsFolder, conversationDir, conversationsDir, stamp, toolOutputsDir, writeAtomic } from "./lettaData";

/*
 * Removes stored messages from an agent's conversations for good. The App Server has no call for it, so this edits the
 * transcript (lettaData.ts): one JSON row per message, each naming its parent row; the rows after a removed one follow its
 * nearest kept ancestor. The App Server reads a transcript again when it changed on disk. A copy of the file is kept first in
 * the hub's data folder (history-backups/<agent id>/): the history is not in git, so that copy is the only way back.
 * The callers run these inside the agent's queue (withAgentTurn), never beside a turn.
 */
export class HistoryEditError extends Error {}

/** The messages list shows ids like ui-msg-56:reasoning:0 and ui-msg-56:assistant:1: both belong to the stored message ui-msg-56. */
export const storedIdOf = (listedId: string) => String(listedId).split(":")[0];

type Row = { text: string; row: any };
type Loaded = { dir: string; file: string; rows: Row[]; trailing: string | undefined };

const parse = (lines: string[]): Row[] => lines.map((text) => { try { return { text, row: JSON.parse(text) }; } catch { return { text, row: null }; } });

function load(conversationId: string): Loaded {
  const dir = conversationDir(conversationId);
  const file = join(dir, "messages.jsonl");
  if (!existsSync(file)) throw new HistoryEditError("The agent has no stored history yet.");
  const lines = readFileSync(file, "utf8").split("\n");
  const trailing = lines[lines.length - 1] === "" ? lines.pop() : undefined;
  return { dir, file, rows: parse(lines), trailing };
}

const isMessage = (r: Row) => r.row?.type === "message" && r.row.message?.id;
const stampOf = (r: Row) => Date.parse(r.row?.timestamp || r.row?.message?.metadata?.created_at || "");

/** A removed assistant message takes the results of its tool calls with it; a tool result alone is never removed (a call would be left without its answer). */
function withToolResults(rows: Row[], remove: Set<number>) {
  const calls = new Set<string>();
  remove.forEach((i) => { for (const p of (Array.isArray(rows[i].row.message.content) ? rows[i].row.message.content : [])) if (p?.type === "toolCall" && p.id) calls.add(p.id); });
  rows.forEach((r, i) => { if (r.row?.message?.role === "toolResult" && calls.has(r.row.message.toolCallId)) remove.add(i); });
  rows.forEach((r, i) => { if (remove.has(i) && r.row.message.role === "toolResult" && !calls.has(r.row.message.toolCallId)) remove.delete(i); });
}

/** Writes the transcript without the rows in `remove` (a backup first) and takes them out of the context list. Returns the stored ids removed. */
function write(agentId: string, ctx: Loaded, remove: Set<number>): string[] {
  const { rows, file, dir, trailing } = ctx;
  const parentOf = new Map<string, string | null>();
  rows.forEach((r) => { if (r.row?.id) parentOf.set(r.row.id, r.row.parentId ?? null); });
  const removedRowIds = new Set(Array.from(remove).map((i) => rows[i].row.id));
  const kept = rows.filter((_, i) => !remove.has(i)).map((r) => {
    if (!r.row || !removedRowIds.has(r.row.parentId)) return r.text;
    let p: string | null = r.row.parentId;
    while (p && removedRowIds.has(p)) p = parentOf.get(p) ?? null;
    return JSON.stringify({ ...r.row, parentId: p });
  });
  copyFileSync(file, join(backupsFolder(agentId), `messages.${stamp()}.jsonl`));
  writeAtomic(file, kept.join("\n") + (trailing !== undefined ? "\n" : ""));
  const removedIds = Array.from(remove).map((i) => rows[i].row.message.id as string);
  const convFile = join(dir, "conversation.json");
  if (existsSync(convFile)) {
    const conv = JSON.parse(readFileSync(convFile, "utf8"));
    if (Array.isArray(conv.in_context_message_ids)) {
      conv.in_context_message_ids = conv.in_context_message_ids.filter((x: string) => !removedIds.includes(x));
      writeAtomic(convFile, JSON.stringify(conv, null, 2) + "\n");
    }
  }
  return removedIds;
}

/** Removes the stored message (its reasoning and reply go with it), and the tool results of the tool calls it made. */
export async function removeStoredMessage(agentId: string, listedId: string): Promise<string[]> {
  const id = storedIdOf(listedId);
  if (!/^[\w-]+$/.test(id)) throw new HistoryEditError("That is not a message of the conversation.");
  const ctx = load(await lifelongConversationId(agentId));
  const at = ctx.rows.findIndex((r) => isMessage(r) && r.row.message.id === id);
  if (at < 0) throw new HistoryEditError("That message is not in the stored history (it may be removed already).");
  if (ctx.rows[at].row.message.role === "toolResult") throw new HistoryEditError("This is a tool result: remove the message that made the tool call instead.");
  const remove = new Set<number>([at]);
  withToolResults(ctx.rows, remove);
  return write(agentId, ctx, remove);
}

export const UNIT_MS = { hours: 3600e3, days: 86400e3, weeks: 7 * 86400e3, months: 30 * 86400e3 } as const;
export type Unit = keyof typeof UNIT_MS;

/** How many stored messages are older than n units (months are 30 days) and the oldest one's time; with apply, they are removed. */
export async function cleanOlderThan(agentId: string, n: number, unit: Unit, apply: boolean): Promise<{ total: number; oldest: string | null; matching: number; removed: string[] }> {
  if (!(unit in UNIT_MS)) throw new HistoryEditError("The unit must be hours, days, weeks or months.");
  if (!Number.isFinite(n) || n < 1 || n > 100000) throw new HistoryEditError("The number must be 1 or more.");
  const cutoff = Date.now() - n * UNIT_MS[unit];
  const ctx = load(await lifelongConversationId(agentId));
  const stamps = ctx.rows.map((r) => (isMessage(r) ? stampOf(r) : NaN));
  const remove = new Set<number>();
  stamps.forEach((t, i) => { if (Number.isFinite(t) && t < cutoff) remove.add(i); });
  withToolResults(ctx.rows, remove);
  const all = stamps.filter((t) => Number.isFinite(t));
  const out = { total: all.length, oldest: all.length ? new Date(Math.min(...all)).toISOString() : null, matching: remove.size, removed: [] as string[] };
  if (apply && remove.size) out.removed = write(agentId, ctx, remove);
  return out;
}

/** Every conversation folder of the agent: its lifelong one and any other (conversation.json names the agent). */
export function conversationsOf(agentId: string): { dir: string; id: string }[] {
  if (!existsSync(conversationsDir())) return [];
  const out: { dir: string; id: string }[] = [];
  for (const name of readdirSync(conversationsDir())) {
    try {
      const c = JSON.parse(readFileSync(join(conversationsDir(), name, "conversation.json"), "utf8"));
      if (c.agent_id === agentId) out.push({ dir: join(conversationsDir(), name), id: String(c.id) });
    } catch { /* not a conversation folder */ }
  }
  return out;
}

/**
 * Empties every conversation of the agent: its messages AND the summaries its compactions left, nothing left in context
 * (in_context_message_ids = [], summary = null, as in a new conversation). Each transcript is copied first. conversation.json is
 * written last: when it changes on disk the App Server reads the conversation again. With apply=false it only counts.
 * The lifelong conversation keeps its name ("lifelong"): only its summary line is a compaction's, never its name.
 */
export function wipeAllConversations(agentId: string, apply: boolean): { conversations: number; messages: number; summaries: number; oldest: string | null } {
  const out = { conversations: 0, messages: 0, summaries: 0, oldest: null as string | null };
  let oldest = Infinity;
  for (const { dir, id } of conversationsOf(agentId)) {
    const file = join(dir, "messages.jsonl");
    const convFile = join(dir, "conversation.json");
    const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
    const trailing = lines[lines.length - 1] === "" ? lines.pop() : undefined;
    const rows = parse(lines);
    const messages = rows.filter((r) => r.row?.type === "message").length;
    const summaries = rows.filter((r) => r.row?.type === "compaction").length;
    rows.forEach((r) => { if (r.row?.type === "message") { const t = stampOf(r); if (t < oldest) oldest = t; } });
    const conv = JSON.parse(readFileSync(convFile, "utf8"));
    const inContext = Array.isArray(conv.in_context_message_ids) ? conv.in_context_message_ids.length : 0;
    if (!messages && !summaries && !inContext) continue;
    out.conversations++; out.messages += messages; out.summaries += summaries;
    if (!apply) continue;
    if (messages || summaries) {
      copyFileSync(file, join(backupsFolder(agentId), `messages.${id.replace(/[^\w.-]/g, "_")}.${stamp()}.jsonl`));
      writeAtomic(file, rows.filter((r) => r.row?.type !== "message" && r.row?.type !== "compaction").map((r) => r.text).join("\n") + (trailing !== undefined ? "\n" : ""));
    }
    writeAtomic(convFile, JSON.stringify({ ...conv, in_context_message_ids: [] }, null, 2) + "\n");
  }
  if (Number.isFinite(oldest)) out.oldest = new Date(oldest).toISOString();
  return out;
}

/** The long tool outputs Letta Code saved for the agent (the agent reads the rest by path); with apply, they are deleted. Its office is never touched. */
export function cleanToolOutputs(key: string, apply: boolean): number {
  const dir = toolOutputsDir(key);
  const files = existsSync(dir) ? readdirSync(dir) : [];
  if (apply) for (const f of files) rmSync(join(dir, f), { recursive: true, force: true });
  return files.length;
}
