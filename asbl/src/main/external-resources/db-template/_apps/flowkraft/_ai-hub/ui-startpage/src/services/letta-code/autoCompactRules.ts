/*
 * Auto Compact, the rules (no I/O: autoCompact.ts reads the settings and applies them to the agents).
 *
 * Letta Code compacts an agent's conversation before a model call once the context passes its compaction point: the context window minus
 * a reserve of min(16,384 tokens, 20 % of the window) (contextCompactionThreshold in Letta Code 0.34). The window it uses is the agent's
 * model_settings.context_window_limit (a conversation's, when a call or meeting gives it a model of its own). So the point an agent
 * compacts at (its threshold T) is set by giving it the window whose point is T, never more than the model's own window.
 *
 * The threshold of an agent: its own value, else its model's default (a model that costs more for a long request), else the global value.
 * Until the global value is changed it is DEFAULT_THRESHOLD; "off" is kept as no threshold: the model's full window.
 */
export const RESERVE = 16_384;
const SMALL_RATIO = 0.2;
/** Every agent compacts at 160K until the global value is changed (a newborn agent is already ~38K: lower compacts every few minutes). */
export const DEFAULT_THRESHOLD = 160_000;
/** The smallest threshold: an agent's fixed prompt (system, memory, skills, tools) is ~25-40K, below this it would compact on every turn. */
export const MIN_THRESHOLD = 50_000;

export type Source = "own" | "model" | "global" | "off";
export type AutoCompactSettings = { global: number | null; agents: Record<string, number> };

/**
 * A model that costs more for a long request has its own default, below the size where its higher price starts: Claude Haiku 5.5 costs
 * 5x per token for a request above 100K tokens of prompt, so an agent on it compacts at 95K, whatever the global value is (a lower
 * global value still wins; an agent's own value wins over it).
 */
export const MODEL_CAPS: { test: RegExp; tokens: number; above: number }[] = [{ test: /(^|\/)claude-haiku-/i, tokens: 95_000, above: 100_000 }];
const capOf = (handle?: string | null) => (handle ? MODEL_CAPS.find((c) => c.test.test(handle)) ?? null : null);
/** The Auto Compact default of a model (its handle), or null when it has none. */
export const modelCapOf = (handle?: string | null): number | null => capOf(handle)?.tokens ?? null;
/** The request size above which the model costs more (the reason of its default), or null. */
export const priceStepOf = (handle?: string | null): number | null => capOf(handle)?.above ?? null;

/** Where Letta Code compacts with this window (tokens). */
export function compactPointOfWindow(window: number): number {
  return Math.max(0, window - Math.min(RESERVE, Math.max(1, Math.floor(window * SMALL_RATIO))));
}

/** The smallest window whose compaction point is the threshold `t` (the point grows by 0 or 1 a token of window: found from just below). */
export function windowForThreshold(t: number): number {
  let w = Math.max(1, Math.min(t + RESERVE, Math.floor(t / (1 - SMALL_RATIO))) - 2);
  while (compactPointOfWindow(w) < t) w++;
  return w;
}

/** Letta Code takes an agent window of exactly 128,000 for the window of its older versions and gives the agent its model's bigger one instead. */
const LEGACY_WINDOW = 128_000;
/** The window an agent runs with: its threshold's, at most the model's own; the model's own when it has no threshold. */
export function windowOf(threshold: number | null, modelWindow: number): number {
  if (!threshold) return modelWindow;
  const w = Math.min(windowForThreshold(threshold), modelWindow);
  return w === LEGACY_WINDOW && modelWindow > LEGACY_WINDOW ? w - 1 : w;
}

/** The agent's own value, else its model's default (when the global value is above it, or off), else the global value. */
export function pick(s: AutoCompactSettings, key: string | null, handle: string | null): { threshold: number | null; source: Source } {
  const own = key ? s.agents[key] : undefined;
  if (own) return { threshold: own, source: "own" };
  const cap = modelCapOf(handle);
  if (cap && (s.global === null || s.global > cap)) return { threshold: cap, source: "model" };
  return s.global ? { threshold: s.global, source: "global" } : { threshold: null, source: "off" };
}

/**
 * The settings as stored (any JSON): what is not a size of at least MIN_THRESHOLD is left out. No global value stored: the default (so a
 * later version's default reaches an install that never chose one); stored but not a size: off.
 */
export function settingsOf(j: unknown): AutoCompactSettings & { stored: boolean } {
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= MIN_THRESHOLD;
  const o = (j && typeof j === "object" ? j : {}) as { global?: unknown; agents?: unknown };
  const agents: Record<string, number> = {};
  if (o.agents && typeof o.agents === "object") for (const [k, v] of Object.entries(o.agents)) if (ok(v)) agents[k] = Math.round(v);
  if (!("global" in o)) return { global: DEFAULT_THRESHOLD, agents, stored: false };
  return { global: ok(o.global) ? Math.round(o.global) : null, agents, stored: true };
}

/** "150k", "150000", "1.5m", "160 K" -> tokens; null when it is not a size. */
export function parseTokens(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*([km])?$/i.exec(String(s).trim());
  if (!m) return null;
  const unit = m[2]?.toLowerCase();
  const n = Math.round(Number(m[1]) * (unit === "k" ? 1e3 : unit === "m" ? 1e6 : 1));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 160000 -> "160K", 1500000 -> "1.5M". */
export function fmt(n: number): string {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(2)}M`;
  return n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n);
}

/** A size typed for Auto Compact, checked: the tokens, or why it is refused (`modelWindow`: the largest window it may need). */
export function checkSize(typed: string, modelWindow: number | null = null): number | string {
  const n = parseTokens(typed);
  if (n === null) return `"${typed}" is not a size. Try 150k, 150000 or 1m.`;
  if (n < MIN_THRESHOLD) return `That is too small: the smallest value is ${fmt(MIN_THRESHOLD)}.`;
  if (modelWindow && windowForThreshold(n) > modelWindow) return `That is above what the model holds: the largest value is ${fmt(compactPointOfWindow(modelWindow))} (its window is ${fmt(modelWindow)}).`;
  return n;
}

/** What an /autocompact line asks (autoCompact.ts runs it); null when the line is not the command. `agentOf` finds an agent by a word. */
export type AutoCompactAsk =
  | { do: "help" } | { do: "show"; agent: string | null } | { do: "unknown-agent"; word: string }
  | { do: "set"; agent: string | null; size: string } | { do: "off"; agent: string | null } | { do: "reset"; agent: string | null };
export function readCommand(text: string, agentOf: (word: string) => string | null): AutoCompactAsk | null {
  const m = /^\/autocompact(?:\s+([\s\S]*))?$/i.exec(String(text).trim());
  if (!m) return null;
  const words = (m[1] ?? "").trim().split(/\s+/).filter(Boolean);
  const flags = words.filter((w) => w.startsWith("--")).map((w) => w.slice(2));
  const rest = words.filter((w) => !w.startsWith("--"));
  if (flags.some((f) => f.toLowerCase() === "help") || rest[0]?.toLowerCase() === "help") return { do: "help" };
  let agent: string | null = null;
  if (flags.length) {
    agent = agentOf(flags[0]);
    if (!agent) return { do: "unknown-agent", word: flags[0] };
  }
  const value = rest.join("").toLowerCase();
  if (!value) return { do: "show", agent };
  if (value === "off") return { do: "off", agent };
  if (value === "reset" || value === "default") return { do: "reset", agent };
  return { do: "set", agent, size: rest.join("") };
}
