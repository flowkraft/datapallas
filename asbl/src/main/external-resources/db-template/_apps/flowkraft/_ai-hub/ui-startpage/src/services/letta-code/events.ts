/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's transcript rows are untyped JSON */
import { existsSync, readFileSync, statSync } from "node:fs";
import { compactPointOf } from "./context";
import { lifelongConversationId } from "./lifelong";
import { agentRecordOf, debugAgentKeys, transcriptFile } from "./lettaData";

/*
 * What the agents' lifelong transcripts say (lettaData.ts): the events (compactions, the "compaction" rows, and tool calls, the
 * toolCall parts of assistant messages answered by the toolResult row of the same id), the context of the agent's last model call
 * (each assistant message keeps the model's usage) and its newborn size as the model counted it. Read only; a transcript is read
 * again only when its file changed.
 */
export type EventType = "Compaction" | "Tool call";
/** A compaction that started from a bigger context than the agent's Auto Compact point. */
export type CompactionWarning = { size: number; basis: "request" | "history"; threshold: number };
export type EventItem = {
  id: string; at: number; agent: string; type: EventType;
  tool?: string; before?: number; after?: number; reduction?: number;
  /** Compactions: true when Letta Code stored no size after it and "after" is estimated from the summary and the rows kept. */
  estimated?: boolean; messagesBefore?: number; messagesAfter?: number; trigger?: string;
  /** Compactions: the whole request (system prompt, memory, tools and history) of the last model call before it and the first after it. before/after count the history only. */
  requestBefore?: number; requestAfter?: number;
  model?: string;
  warning?: CompactionWarning;
  /** The tool's arguments as JSON, or the compaction's summary. */
  details: string; result?: string;
  /** Tool calls: ok, error (the tool reported a failure) or pending (no result stored yet). */
  status?: "ok" | "error" | "pending";
};
/** The context of the agent's last model call: the whole request plus the answer; after a compaction, the size it left. */
export type LastContext = { used: number; at: number; model: string | null; fromCompaction: boolean };
/** The first request of a fresh history (a new agent, or one whose history was cleaned), as the model counted it. */
export type MeasuredNewborn = { tokens: number; at: number; model: string | null };
export type TranscriptFacts = { items: EventItem[]; last: LastContext | null; newborn: MeasuredNewborn | null; touched: number };

const tokensOf = (chars: number) => Math.round(chars / 4);
const MAX_DETAILS = 20000;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n... (${s.length - n} more characters)` : s);
/** input + cacheRead + cacheWrite: the whole prompt of a model call. */
const promptOf = (m: any): number => { const u = m?.usage; return u ? (Number(u.input) || 0) + (Number(u.cacheRead) || 0) + (Number(u.cacheWrite) || 0) : 0; };
const modelOf = (m: any): string | null => (m?.model ? (m.provider ? `${m.provider}/${m.model}` : String(m.model)) : null);

export function readRows(file: string): any[] {
  const rows: any[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) { if (!line) continue; try { rows.push(JSON.parse(line)); } catch { /* a torn last line */ } }
  return rows;
}

/** The newborn size: the first assistant answer of a history that started fresh (a message or two before it, no compaction). */
function newbornOf(rows: any[]): MeasuredNewborn | null {
  let before = 0;
  for (const r of rows) {
    if (r?.type === "compaction") return null;
    if (r?.type !== "message") continue;
    const m = r.message;
    if (m?.role === "assistant" && m.usage) { const tokens = promptOf(m); return tokens > 0 ? { tokens, at: Date.parse(r.timestamp) || 0, model: modelOf(m) } : null; }
    if (++before > 3) return null;
  }
  return null;
}

export function parseTranscript(key: string, rows: any[]): Omit<TranscriptFacts, "touched"> {
  const results = new Map<string, { text: string; error: boolean }>();
  for (const r of rows) {
    const m = r?.message;
    if (r?.type === "message" && m?.role === "toolResult" && m.toolCallId) results.set(m.toolCallId, { text: (Array.isArray(m.content) ? m.content : []).map((p: any) => (p?.type === "text" ? p.text : "")).join(""), error: m.isError === true });
  }
  const index = new Map<string, number>();
  rows.forEach((r, i) => { if (r?.id) index.set(r.id, i); });
  const items: EventItem[] = [];
  let last: LastContext | null = null;
  rows.forEach((r, i) => {
    const at = Date.parse(r?.timestamp);
    if (!Number.isFinite(at)) return;
    if (r.type === "compaction") {
      // Letta Code's own sizes (details.stats, tokens); an older row has only tokensBefore, and "after" is then estimated
      const st = r.details?.stats;
      const real = Number.isFinite(st?.context_tokens_before) && Number.isFinite(st?.context_tokens_after);
      const before = real ? Number(st.context_tokens_before) : Number(r.tokensBefore) || 0;
      let after: number;
      if (real) after = Number(st.context_tokens_after);
      else {
        const from = index.get(r.firstKeptEntryId);
        let chars = String(r.summary || "").length;
        if (from !== undefined && from <= i) for (let j = from; j < i; j++) {
          const c = rows[j]?.type === "message" ? rows[j].message?.content : null;
          if (typeof c === "string") chars += c.length;
          else if (Array.isArray(c)) for (const p of c) chars += p?.type === "text" ? String(p.text).length : p?.type === "thinking" ? String(p.thinking).length : p?.type === "toolCall" ? JSON.stringify(p.arguments ?? {}).length : 0;
        }
        after = tokensOf(chars);
      }
      const assistantAt = (j: number) => (rows[j]?.type === "message" && rows[j].message?.role === "assistant" ? rows[j].message : null);
      let requestBefore: number | undefined, requestAfter: number | undefined, model: string | undefined;
      for (let j = i - 1; j >= 0 && rows[j]?.type !== "compaction" && requestBefore === undefined; j--) requestBefore = promptOf(assistantAt(j)) || undefined;
      for (let j = i + 1; j < rows.length && rows[j]?.type !== "compaction" && requestAfter === undefined; j++) requestAfter = promptOf(assistantAt(j)) || undefined;
      for (let j = i - 1; j >= 0 && rows[j]?.type !== "compaction" && !model; j--) model = modelOf(assistantAt(j)) ?? undefined;
      items.push({
        id: `${key}:${r.id}`, at, agent: key, type: "Compaction", before, after, estimated: !real, requestBefore, requestAfter, model,
        reduction: before ? Math.max(0, Math.round((1 - after / before) * 1000) / 10) : 0,
        messagesBefore: st?.messages_count_before, messagesAfter: st?.messages_count_after, trigger: st?.trigger,
        details: String(r.summary || ""),
      });
      // the history now is `after`; the fixed part (system prompt, memory, tools) is what the last request carried on top of the history
      const fixed = requestBefore && requestBefore > before ? Math.min(requestBefore - before, 80_000) : 0;
      last = { used: after + fixed, at, model: model ?? null, fromCompaction: true };
    } else if (r.type === "message" && r.message?.role === "assistant") {
      const prompt = promptOf(r.message);
      if (prompt > 0) last = { used: prompt + (Number(r.message.usage?.output) || 0), at, model: modelOf(r.message), fromCompaction: false };
      if (!Array.isArray(r.message.content)) return;
      for (const p of r.message.content) {
        if (p?.type !== "toolCall") continue;
        const res = results.get(p.id);
        items.push({ id: `${key}:${p.id}`, at, agent: key, type: "Tool call", tool: String(p.name || "?"), details: clip(JSON.stringify(p.arguments ?? {}), MAX_DETAILS), result: res === undefined ? undefined : clip(res.text, 8000), status: res === undefined ? "pending" : res.error ? "error" : "ok" });
      }
    }
  });
  return { items, last, newborn: newbornOf(rows) };
}

const G = globalThis as any;
const cache: Map<string, { sig: string; facts: Omit<TranscriptFacts, "touched"> }> = (G.__lcTranscriptFacts ??= new Map());
const EMPTY: TranscriptFacts = { items: [], last: null, newborn: null, touched: 0 };

/** What the agent's lifelong transcript says (nothing when the agent or its transcript is not there yet). */
export async function transcriptFacts(key: string): Promise<TranscriptFacts> {
  const a = await agentRecordOf(key);
  if (!a) return EMPTY;
  const file = transcriptFile(await lifelongConversationId(a.id));
  if (!existsSync(file)) return EMPTY;
  const st = statSync(file);
  const sig = `${st.size}:${st.mtimeMs}`;
  let hit = cache.get(file);
  if (!hit || hit.sig !== sig) { hit = { sig, facts: parseTranscript(key, readRows(file)) }; cache.set(file, hit); }
  return { ...hit.facts, touched: st.mtimeMs };
}

/** A transcript was edited by the hub: everything is read again (the edit may keep the same size and time). */
export const forgetTranscriptFacts = () => cache.clear();

/** When the agent's lifelong conversation was last written to (ms), or 0: a run going on shows here even outside the hub's queue. */
export const touchedAt = async (key: string) => (await transcriptFacts(key).catch(() => EMPTY)).touched;

export type EventSummary = { compactions: number; lastCompaction: number | null; toolCalls: number; failed: number; lastToolCall: number | null };

/** Per agent: how many compactions and tool calls (and failed ones), and when the last of each was. */
export async function eventSummaries(keys: string[] = debugAgentKeys()): Promise<Record<string, EventSummary>> {
  const out: Record<string, EventSummary> = {};
  await Promise.all(keys.map(async (k) => {
    const s: EventSummary = (out[k] = { compactions: 0, lastCompaction: null, toolCalls: 0, failed: 0, lastToolCall: null });
    for (const e of (await transcriptFacts(k).catch(() => EMPTY)).items) {
      if (e.type === "Compaction") { s.compactions++; s.lastCompaction = Math.max(s.lastCompaction ?? 0, e.at); }
      else { s.toolCalls++; if (e.status === "error") s.failed++; s.lastToolCall = Math.max(s.lastToolCall ?? 0, e.at); }
    }
  }));
  return out;
}

/** SQL-like: % is any text, the rest is literal; case does not matter. */
const likeOf = (q: string) => new RegExp(q.split("%").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*"), "i");

/** One page of events, newest first. agent = one agent, or all; types = which kinds; q = %like% over agent, type, tool, status and details. */
export async function pageEvents(opts: { agent?: string; types: EventType[]; q: string; page: number; size: number }) {
  const keys = opts.agent ? [opts.agent] : debugAgentKeys();
  const all = (await Promise.all(keys.map((k) => transcriptFacts(k).then((f) => f.items).catch(() => [] as EventItem[])))).flat().filter((e) => opts.types.includes(e.type));
  const re = opts.q ? likeOf(opts.q) : null;
  const rows = (re ? all.filter((e) => re.test(`${e.agent} ${e.type} ${e.tool ?? ""} ${e.status ?? ""} ${e.details}`)) : all).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  const pages = Math.max(1, Math.ceil(rows.length / opts.size));
  const page = Math.min(Math.max(1, opts.page), pages);
  const items = rows.slice((page - 1) * opts.size, page * opts.size);
  // a compaction past the agent's Auto Compact point (as it is now) is marked, on this page only
  const points = new Map<string, number | null>();
  for (const e of items) if (e.type === "Compaction" && !points.has(e.agent)) points.set(e.agent, compactPointOf(await agentRecordOf(e.agent).catch(() => undefined)));
  return {
    items: items.map((e) => {
      if (e.type !== "Compaction") return e;
      const threshold = points.get(e.agent) ?? null, size = e.requestBefore || e.before || 0;
      return threshold && size > threshold ? { ...e, warning: { size, basis: e.requestBefore ? "request" : "history", threshold } as CompactionWarning } : e;
    }),
    total: rows.length, page, pages,
  };
}
