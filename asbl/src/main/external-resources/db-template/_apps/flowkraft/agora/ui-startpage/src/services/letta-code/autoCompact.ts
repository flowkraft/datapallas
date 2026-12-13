/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's agent records are untyped JSON */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDef, listAgentDefs } from "../../agents-lc/registry";
import { getLettaCodeClient, withTimeout } from "./client";
import { contextWindowOf } from "./context";
import type { KnownAgent } from "./conversations";
import { transcriptFacts, touchedAt } from "./events";
import { agentRecordOf } from "./lettaData";
import { lifelongConversationId } from "./lifelong";
import { withClient } from "./memoryApi";
import { handleOf, modelInfo } from "./modelChoice";
import { isBusy, withAgentTurn } from "./queue";
import { hubDataDir } from "./seeds";
import {
  DEFAULT_THRESHOLD, MIN_THRESHOLD, checkSize, compactPointOfWindow, fmt, modelCapOf, pick, priceStepOf, readCommand, settingsOf, windowOf,
  type AutoCompactSettings, type Source,
} from "./autoCompactRules";

/*
 * Auto Compact: where each agent compacts its conversation (autoCompactRules.ts has the rules). The settings are the global value and the
 * agents' own values, kept in the hub's data folder (auto-compact.json); they are set on AI Providers (Auto Compact) or with the
 * /autocompact command in any chat, call or meeting box.
 *
 * Applied to an agent's Letta Code record (its window) before every turn of it (runTurn), so a new agent, an agent set up again, a model
 * changed elsewhere or a restart never loses it; also at once after a change, to the agents that are free, and by the agent sync. A call's
 * or meeting's own model for an agent gets the agent's point on that model (windowOnModel, put on the conversation by turnEffort.ts).
 *
 * Letta Code compacts inside the turn that passes the point, before the model call, and that turn waits for it. So the same compaction is
 * done earlier, in the quiet time: after a turn that leaves the context at 90 % of the point or more, the agent's queue is taken, the
 * conversation compacted (Letta Code's own compaction) and the queue released (compactWhenIdle). The next turn finds a small context.
 */
/** stored false: no global value chosen (the default; not written, so a later default reaches it). */
type Saved = AutoCompactSettings & { stored?: boolean; windows?: Record<string, { model: string | null; window: number }> };
const file = () => join(hubDataDir(), "auto-compact.json");

function readSaved(): Saved & { stored: boolean } {
  let j: any = null;
  try { if (existsSync(file())) j = JSON.parse(readFileSync(file(), "utf8")); } catch { j = null; }
  const windows = j?.windows && typeof j.windows === "object" ? j.windows : {};
  return { ...settingsOf(j), windows };
}
/** Written whole and then renamed: a reader never sees half a file. */
function writeSaved(s: Saved) {
  const f = file();
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...(s.stored === false ? {} : { global: s.global }), agents: s.agents, windows: s.windows ?? {} }, null, 2) + "\n", { mode: 0o644 });
  renameSync(tmp, f);
}
export const autoCompactSettings = (): AutoCompactSettings & { stored: boolean } => { const s = readSaved(); return { global: s.global, agents: s.agents, stored: s.stored }; };

/**
 * The model's own window for the agent (tokens): Letta Code's model list; for a model the list has no window for (a model of Other), the
 * window Letta Code gave the agent with that model, remembered before Auto Compact changes it. A definition's contextWindowLimit caps it.
 */
async function modelWindowOf(key: string, handle: string | null, current: number | null): Promise<number | null> {
  let w = handle ? (await modelInfo(handle).catch(() => null))?.context ?? null : null;
  if (!w) {
    const s = readSaved();
    const kept = s.windows?.[key];
    if (kept && kept.model === handle) w = kept.window;
    else if (current) { w = current; writeSaved({ ...s, windows: { ...s.windows, [key]: { model: handle, window: current } } }); }
  }
  const def = getAgentDef(key)?.contextWindowLimit ?? null;
  return def && w ? Math.min(def, w) : def ?? w;
}

export type AutoCompactOf = { threshold: number | null; source: Source; modelWindow: number | null; window: number | null; point: number | null };

/** Where the agent compacts, from its record (`a`): its threshold and where it comes from, the model's window, the window it gets. */
export async function autoCompactOf(key: string, a: any): Promise<AutoCompactOf> {
  const handle = handleOf(a);
  const modelWindow = await modelWindowOf(key, handle, contextWindowOf(a));
  const { threshold, source } = pick(readSaved(), key, handle);
  const window = modelWindow ? windowOf(threshold, modelWindow) : null;
  return { threshold, source, modelWindow, window, point: window ? compactPointOfWindow(window) : null };
}

/** Puts the agent's window right for its point (the record `a` when given, else read). A failure is logged: the turn goes on. */
export async function applyAutoCompact(agentId: string, key: string, a?: any): Promise<AutoCompactOf | null> {
  try {
    const c: any = getLettaCodeClient();
    const rec = a ?? await withTimeout(c.agents.retrieve(agentId), 8000, "agents.retrieve");
    const at = await autoCompactOf(key, rec);
    if (at.window && contextWindowOf(rec) !== at.window) await withTimeout(c.agents.update(agentId, { contextWindowLimit: at.window }), 8000, "agents.update");
    return at;
  } catch (e: any) {
    console.warn(`[auto-compact] ${key}: its window could not be set (${e?.message || e})`);
    return null;
  }
}

/** The window of an agent's turns on another model, for a call or meeting only: its point on that model. Null: the model's window is not
 * known (Letta Code's own default for the model counts). */
export async function windowOnModel(key: string, handle: string): Promise<number | null> {
  const w = (await modelInfo(handle).catch(() => null))?.context ?? null;
  return w ? windowOf(pick(readSaved(), key, handle).threshold, w) : null;
}

/** After a change: every agent that is free gets its window at once (a busy one at its next turn). */
async function applyAll(): Promise<void> {
  for (const def of listAgentDefs()) {
    const a = await agentRecordOf(def.key, 0).catch(() => undefined);
    if (a && !isBusy(def.key)) await applyAutoCompact(a.id, def.key);
  }
}

// ---------------------------------------------------------------- changes (AI Providers, /autocompact)

const nameOf = (key: string) => getAgentDef(key)?.displayName ?? key;
function agentKeyOf(word: string): string | null {
  const w = word.toLowerCase();
  for (const d of listAgentDefs()) if ([d.key, d.displayName, ...(d.aliases ?? [])].some((x) => x.toLowerCase() === w)) return d.key;
  return null;
}

/** The largest window a value may need: the biggest of the agents' models (a value above what every model holds is refused). */
async function largestModelWindow(keys: string[]): Promise<number | null> {
  let most: number | null = null;
  for (const k of keys) {
    const a = await agentRecordOf(k).catch(() => undefined);
    const w = a ? (await autoCompactOf(k, a)).modelWindow : null;
    if (w && (!most || w > most)) most = w;
  }
  return most;
}

/** Saves a change of the settings (read again just before) and gives every free agent its window at once. */
async function change(fn: (s: Saved) => Saved): Promise<void> {
  writeSaved(fn(readSaved()));
  await applyAll();
}

/**
 * The global value: a size, "off" (no threshold: the model's full window) or "default" (160K); `clear`: agents whose own value goes too
 * (the agent of the chat a global value is typed in). Returns the value saved (null: off); a size that cannot be used is refused.
 */
export async function setGlobal(value: string, clear: string[] = []): Promise<number | null> {
  const v = value.trim().toLowerCase();
  let g: number | null;
  const byDefault = v === "default" || v === "reset";
  if (v === "off") g = null;
  else if (byDefault) g = DEFAULT_THRESHOLD;
  else {
    const n = checkSize(value, await largestModelWindow(listAgentDefs().map((d) => d.key)));
    if (typeof n === "string") throw new Error(n);
    g = n;
  }
  await change((s) => { const agents = { ...s.agents }; for (const k of clear) delete agents[k]; return { ...s, global: g, agents, stored: !byDefault }; });
  return g;
}

/** Own values: `value` (a size) for each of `agents`, or null to remove theirs (they follow the global value or their model's default again). */
export async function setOwn(agents: string[], value: string | null): Promise<void> {
  const keys = agents.filter((k) => getAgentDef(k));
  if (!keys.length) throw new Error("Which agents?");
  let n: number | null = null;
  if (value !== null) {
    const r = checkSize(value, await largestModelWindow(keys));
    if (typeof r === "string") throw new Error(r);
    n = r;
  }
  await change((s) => { const own = { ...s.agents }; for (const k of keys) { if (n === null) delete own[k]; else own[k] = n; } return { ...s, agents: own }; });
}

export type AutoCompactAgent = { key: string; name: string; created: boolean; model: string | null; own: number | null } & Omit<AutoCompactOf, "window" | "point"> & { point: number | null; priceStep: number | null };
/** What AI Providers shows: the global value (stored, or the default), the default and the smallest value, and each agent's point. */
export async function autoCompactView() {
  const s = readSaved();
  const agents: AutoCompactAgent[] = await Promise.all(listAgentDefs().filter((d) => !d.dormant).map(async (d) => {
    const a = await agentRecordOf(d.key).catch(() => undefined);
    const at = a ? await autoCompactOf(d.key, a) : { ...pick(s, d.key, null), modelWindow: null, point: null };
    const model = a ? handleOf(a) : null;
    return { key: d.key, name: d.displayName, created: !!a, model, own: s.agents[d.key] ?? null, threshold: at.threshold, source: at.source, modelWindow: at.modelWindow, point: at.point, priceStep: priceStepOf(model) };
  }));
  return { global: s.global, stored: s.stored, default: DEFAULT_THRESHOLD, min: MIN_THRESHOLD, agents };
}

// ---------------------------------------------------------------- /autocompact

const HELP = [
  "/autocompact sets where the agents compact their conversation (the model's own window does not change).",
  "",
  "/autocompact 150k              all agents compact at 150K (the agent of this chat follows it too, its own value is removed)",
  "/autocompact 300k --athena     only Athena compacts at 300K; the others keep theirs (works from any chat)",
  "/autocompact                   the global value and this agent's",
  "/autocompact --athena          Athena's",
  "/autocompact --athena off      removes Athena's own value: Athena follows the global one again",
  "/autocompact off               no global value: the agents compact only at their model's full window",
  "/autocompact reset             the global value back to the default, 160K",
  "",
  `Until it is changed every agent compacts at ${fmt(DEFAULT_THRESHOLD)}. Sizes: 150k, 150000, 1m, 1.5m (at least ${fmt(MIN_THRESHOLD)}).`,
  "A model that costs more for long requests has its own default: Claude Haiku costs 5x above 100K tokens, so an agent on it compacts at 95K.",
  "The same is on Team & AI Settings, AI Providers, Auto Compact (Context). It applies from the agent's next turn.",
].join("\n");

async function line(key: string): Promise<string> {
  const a = await agentRecordOf(key).catch(() => undefined);
  const at = a ? await autoCompactOf(key, a) : { ...pick(readSaved(), key, null), modelWindow: null };
  const where = at.threshold ? fmt(at.threshold) : "its model's full window";
  const why = at.source === "own" ? "its own value" : at.source === "model" ? `the default of its model: it costs more above ${fmt(priceStepOf(a ? handleOf(a) : null) ?? 100_000)} tokens` : at.source === "global" ? "the global value" : "Auto Compact is off";
  return `${nameOf(key)}: ${where} (${why})${at.modelWindow ? `, model window ${fmt(at.modelWindow)}` : ""}`;
}

/** After a global change: the agent of this chat may be on a model with its own default (Claude Haiku), which a higher global value does not move. */
async function capNote(current: string | null): Promise<string> {
  if (!current) return "";
  const s = readSaved();
  if (s.agents[current]) return "";
  const a = await agentRecordOf(current).catch(() => undefined);
  const cap = modelCapOf(a ? handleOf(a) : null);
  if (!cap || (s.global !== null && s.global <= cap)) return "";
  return ` ${nameOf(current)} still compacts at ${fmt(cap)}: its model costs more for long requests, so it has its own default (/autocompact <size> --${current} gives it its own value).`;
}

/**
 * The answer when `text` is an /autocompact command (the change made); null when it is not one. `current`: the agent whose chat or call it
 * is typed in (null in a meeting). Answered by the hub, never by the agent.
 */
export async function runAutoCompactCommand(text: string, current: string | null): Promise<string | null> {
  const ask = readCommand(text, agentKeyOf);
  if (!ask) return null;
  try {
    const s = readSaved();
    const had = current && s.agents[current] !== undefined ? current : null; // a global value typed in its chat: it follows the global one too
    switch (ask.do) {
      case "help": return HELP;
      case "unknown-agent": return `There is no agent "${ask.word}". The agents are: ${listAgentDefs().filter((d) => !d.dormant).map((d) => d.displayName).join(", ")}.`;
      case "show": {
        const global = `Global: ${s.global ? `${fmt(s.global)}${s.stored ? "" : " (the default)"}` : "off (the model's full window)"}`;
        const who = ask.agent ?? current;
        const others = Object.entries(s.agents).filter(([k]) => k !== who).map(([k, v]) => `${nameOf(k)} ${fmt(v)}`);
        return [global, ...(who ? [await line(who)] : []), ...(!ask.agent && others.length ? [`Own values: ${others.join(", ")}`] : [])].join("\n");
      }
      case "off": case "reset":
        if (ask.agent) { await setOwn([ask.agent], null); return `${nameOf(ask.agent)} has no own value any more. ${await line(ask.agent)}.`; }
        {
          const g = await setGlobal(ask.do === "off" ? "off" : "default", had ? [had] : []);
          const also = had ? ` (${nameOf(had)}'s own value is removed too)` : "";
          return g ? `Auto Compact is back at the default ${fmt(g)} for all agents${also}.${await capNote(current)}`
            : `Auto Compact is off for all agents: they compact only at their model's full window${also}.${Object.keys(readSaved().agents).length ? " Agents with their own value keep it." : ""}${await capNote(current)}`;
        }
      case "set":
        if (ask.agent) { await setOwn([ask.agent], ask.size); return `${nameOf(ask.agent)} compacts at ${fmt(readSaved().agents[ask.agent])} now (its own value).`; }
        {
          const n = checkSize(ask.size);
          if (typeof n === "string") return `${n} (/autocompact help)`;
          const g = await setGlobal(ask.size, had ? [had] : []);
          return `Auto Compact is at ${fmt(g ?? n)} for all agents now${had ? ` (${nameOf(had)}'s own value is removed: it follows the global one)` : ""}.${await capNote(current)}`;
        }
    }
  } catch (e: any) {
    return `Auto Compact was not changed: ${e?.message || e}`;
  }
  return null;
}

// ---------------------------------------------------------------- compacting in the quiet time

const IDLE_AT = 0.9; // of the agent's point
const IDLE_COOLDOWN_MS = 5 * 60_000; // not again within five minutes: an agent whose fixed prompt is big would compact after every turn
const QUIET_MS = 8000; // nothing written to the conversation for this long: no run is starting or ending on it
const G = globalThis as any;
const lastIdle: Map<string, number> = (G.__autoCompactIdle ??= new Map());
/** Changed only by tests. */
export const IDLE = { waitMs: 5000, tries: 6 };

/** The agent's context (its last model call) and its point now, or null when not known. */
async function fullness(key: string): Promise<{ used: number; point: number } | null> {
  const a = await agentRecordOf(key).catch(() => undefined);
  const point = a ? (await autoCompactOf(key, a)).point : null;
  const used = (await transcriptFacts(key).catch(() => null))?.last?.used ?? 0;
  return a && point && used ? { used, point } : null;
}

/** After a turn (its queue released): when the context is at 90 % of the point or more, the conversation is compacted now, in the agent's queue. */
export async function compactWhenIdle(known: KnownAgent): Promise<void> {
  const key = known.def.key;
  try {
    const f = await fullness(key);
    if (!f || f.used < f.point * IDLE_AT || Date.now() - (lastIdle.get(key) ?? 0) < IDLE_COOLDOWN_MS) return;
    for (let i = 0; i < IDLE.tries && Date.now() - (await touchedAt(key)) < QUIET_MS; i++) await new Promise((r) => setTimeout(r, IDLE.waitMs));
    if (Date.now() - (await touchedAt(key)) < QUIET_MS) return;
    lastIdle.set(key, Date.now());
    await withAgentTurn(key, "system", async () => {
      const now = await fullness(key); // a turn that ran meanwhile may have compacted already
      if (!now || now.used < now.point * IDLE_AT) return;
      console.log(`[auto-compact] ${key}: compacting in the quiet time (${now.used} of ${now.point})`);
      const conv = await lifelongConversationId(known.id);
      const r: any = await withClient((c) => c.request("conversation_compact", { conversation_id: conv, body: { agent_id: known.id } }, { timeoutMs: 300_000 }));
      if (!r?.success) throw new Error(r?.error || "The agents' server refused the compaction");
      console.log(`[auto-compact] ${key}: compacted`);
    }, { label: "compacting its conversation" });
  } catch (e: any) {
    console.log(`[auto-compact] ${key}: the compaction in the quiet time did not run (${e?.message || e})`);
  }
}
