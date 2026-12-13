/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getLettaCodeClient, listAppServerAgents } from "./client";
import { withClient } from "./memoryApi";
import { hubDataDir } from "./seeds";
import { getAgentDef } from "../../agents-lc/registry";
import { DEFAULT_MODEL } from "../../agents-lc/common";
import { getConfig } from "../../../lib/db";

/*
 * AI Providers: the accounts the customer pays (a key entered once, never shown again nor sent to the browser) and the agents'
 * main model. The keys go into the key-proxy's files (helpers/key-proxy/README.md), on the datapallas-agora-kp-files volume that no agent
 * container mounts:
 *   config.json  services.llm = { upstream: the main account's OpenAI-compatible base URL, auth bearer, callers [letta-code] };
 *                services.llm-<id> = the same for every connected LLM account (the main one too)
 *   keys.json    services.llm.key = the main account's key; services.llm-<id>.key; accounts.<id>.key = every connected account's key
 *                (the proxy reads only `services` and `callers`, the hub keeps the rest)
 * What is not secret (the accounts connected, the main model) is in the hub's data folder, ai-providers.json.
 * Letta Code holds only a placeholder key and reaches the providers only through the proxy:
 * - an account Letta Code has its own provider for (OpenCode Go, OpenRouter, OpenAI, Anthropic, Gemini, Z.ai: `letta` below) is called
 *   with that provider, at the provider's own address, which leads to the proxy (compose extra_hosts; its llm-<id> service is "native").
 *   Its models are Letta Code's own (its catalog: thinking levels, context windows, pictures, caching, each model's own kind of API),
 *   named "<provider>/<model>" ("opencode-go/kimi-k2.5", "google/gemini-2.5-pro"), the same whichever account is the main one;
 * - Other (any OpenAI-compatible address) is ONE `openai-compatible` provider at http://127.0.0.1:8080/llm: the main account's model as
 *   it is ("openai-compatible/<model>"), another account's with its mark ("openai-compatible/~<id>/<model>"), which the proxy's llm
 *   service sends to that account's llm-<id> service. Agents still on such a name of an account with its own provider move to the
 *   provider's own name when Letta Code knows the model (agentSync.ts).
 * A change of key needs no change in Letta Code; a new main model is set on the agents that use the main model.
 * The Vast.ai account (the own GPUs, src/services/gpu) is no model account: while it is connected the proxy has a `vast` service
 * (https://console.vast.ai/api, the key as a bearer token) for the hub's own token only (callers.agora), which the hub also uses for
 * the proxy's usage log and its /_route (where the agents' model GPU is).
 * While the Anthropic account is connected, the proxy also has an `anthropic` service for Claude Code in code-server: code-server
 * shows its own token (keys.json callers.code-server, also written to the datapallas-agora-cs-kp volume for it) and never the key.
 * The hub reads the proxy's usage log (the Agents Events & Debug page) with its own token: keys.json callers.agora, named in
 * config.json usage.callers.
 * While the OpenRouter account is connected, the proxy also has the voice worker's two services: `stt` (speech to text, OpenRouter's
 * `/audio/transcriptions`) and `tts` (the cloud voices, `/audio/speech`); the voice worker shows its own token (keys.json
 * callers.voice-worker, also written to the datapallas-agora-vw-kp volume for it) and never the key.
 */

export type AccountId = "opencode-go" | "openrouter" | "openai" | "anthropic" | "gemini" | "zai" | "other" | "vast";
/** kind: "llm" = a model account; "gpu" = Vast.ai, where the own GPUs are rented. baseUrl: the account's OpenAI-compatible address (the
 *  Test, the llm service); its host is also where Letta Code's own provider calls it. letta: that provider's prefix in Letta Code's
 *  model names (helpers/letta-code/start.sh connects it), absent for Other. */
export type AccountDef = { id: AccountId; label: string; baseUrl: string; keyUrl?: string; editableBaseUrl?: boolean; kind?: "llm" | "gpu"; letta?: string };

/** OpenCode Go first (the favourite), then Letta Code's providers, then any OpenAI-compatible address; Vast.ai last. */
export const ACCOUNTS: AccountDef[] = [
  { id: "opencode-go", label: "OpenCode Go", baseUrl: "https://opencode.ai/zen/go/v1", keyUrl: "https://opencode.ai/auth", letta: "opencode-go" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys", letta: "openrouter" },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys", letta: "openai" },
  { id: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", keyUrl: "https://console.anthropic.com/settings/keys", letta: "anthropic" },
  { id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey", letta: "google" },
  { id: "zai", label: "Z.ai", baseUrl: "https://api.z.ai/api/paas/v4", keyUrl: "https://z.ai/manage-apikey/apikey-list", letta: "zai" },
  { id: "other", label: "Other (OpenAI-compatible)", baseUrl: "", editableBaseUrl: true },
  { id: "vast", label: "Vast.ai", baseUrl: "https://console.vast.ai/api", keyUrl: "https://cloud.vast.ai/manage-keys/", kind: "gpu" },
];
export const isLlmAccount = (id: string) => ACCOUNTS.some((a) => a.id === id && (a.kind ?? "llm") === "llm");
/** Marks a model of another account than the main one (the key-proxy's llm service reads it). */
export const accountModel = (account: string, model: string) => `~${account}/${model}`;

/** How Letta Code is connected (helpers/letta-code/start.sh does the same at every start). */
export const LETTA_PROVIDER = "openai-compatible";
const LETTA_LLM_BASE_URL = () => process.env.LETTA_LLM_BASE_URL || "http://127.0.0.1:8080/llm";
const PLACEHOLDER_KEY = "sk-key-proxy-adds-the-real-key"; // the key Letta Code holds (helpers/letta-code/start.sh): the key-proxy puts the real one

type Settings = { accounts: Partial<Record<AccountId, { baseUrl?: string; savedAt: number }>>; main: { account: AccountId; model: string; effort?: string | null } | null };
type Json = Record<string, any>;

export const keyProxyDir = () => process.env.KEY_PROXY_DIR || "/key-proxy";
const settingsFile = () => join(hubDataDir(), "ai-providers.json");
const readJson = (f: string): Json => {
  if (!existsSync(f)) return {};
  try { const j = JSON.parse(readFileSync(f, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; }
  catch { throw new Error(`${f} is not valid JSON`); }
};
/** Written whole and then renamed, so the proxy never reads half a file; mode 600 (the proxy runs as the hub's user). */
function writeText(f: string, text: string, mode = 0o600) {
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode });
  renameSync(tmp, f);
}
const writeJson = (f: string, data: unknown, mode = 0o600) => writeText(f, JSON.stringify(data, null, 2) + "\n", mode);

function readSettings(): Settings {
  const j = readJson(settingsFile());
  return { accounts: j.accounts && typeof j.accounts === "object" ? j.accounts : {}, main: j.main?.account && j.main?.model ? j.main : null };
}
const writeSettings = (s: Settings) => writeJson(settingsFile(), s, 0o644);
const keysFile = () => join(keyProxyDir(), "keys.json");
const configFile = () => join(keyProxyDir(), "config.json");
export const codeServerTokenFile = () => join(process.env.CODE_SERVER_KEY_PROXY_DIR || "/code-server-key-proxy", "code-server.token");
export const voiceWorkerTokenFile = () => join(process.env.VOICE_WORKER_KEY_PROXY_DIR || "/voice-worker-key-proxy", "voice-worker.token");
/** The account that serves the voice worker's speech to text and cloud voices (OpenRouter by default; the Speech to Text tab may change it). */
export const VOICE_ACCOUNT: AccountId = "openrouter";
const VOICE_CALLER = "voice-worker";
/** Anthropic's own API, as Claude Code calls it (`<base>/v1/messages`, the key in x-api-key). */
const ANTHROPIC_SERVICE = { upstream: "https://api.anthropic.com", auth: { type: "header", name: "x-api-key" }, callers: ["code-server"] };

export function accountDef(id: string): AccountDef {
  const a = ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`unknown account '${id}'`);
  return a;
}

function baseUrlOf(id: AccountId, s: Settings = readSettings()): string {
  const a = accountDef(id);
  return (a.editableBaseUrl ? s.accounts[id]?.baseUrl : a.baseUrl) || "";
}

/** An address the proxy takes as upstream: http(s), no login, no query. */
export function checkBaseUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new Error("The address is not a URL."); }
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("The address starts with http:// or https://.");
  if (u.username || u.password || u.search || u.hash) throw new Error("The address holds no login and no query: the key goes in its own field.");
  return u.toString().replace(/\/$/, "");
}

const keyOf = (id: AccountId): string => {
  const k = readJson(keysFile()).accounts?.[id]?.key;
  return typeof k === "string" ? k : "";
};

/** What the browser may see: which accounts are connected, never a key. */
export function providersView() {
  const s = readSettings();
  const keys = readJson(keysFile());
  return {
    accounts: ACCOUNTS.map((a) => ({
      ...a,
      baseUrl: baseUrlOf(a.id, s),
      connected: typeof keys.accounts?.[a.id]?.key === "string" && keys.accounts[a.id].key.length > 0,
      savedAt: s.accounts[a.id]?.savedAt ?? null,
    })),
    main: s.main,
    mainHandle: mainModelHandle(),
  };
}

/** The Letta Code name of an account's model: "<provider>/<model>" with the account's own provider; for Other the openai-compatible
 *  provider's (the main account's model as it is, else with the account's mark). */
export function modelHandle(account: string, model: string, main: string | null): string {
  const p = accountDef(account).letta;
  if (p) return `${p}/${model}`;
  return `${LETTA_PROVIDER}/${account === main ? model : accountModel(account, model)}`;
}

/** The agents' main model as a Letta Code handle, or null when none is chosen yet. */
export function mainModelHandle(): string | null {
  try { const m = readSettings().main; return m ? modelHandle(m.account, m.model, m.account) : null; } catch { return null; }
}

/** The account of the agents' main model, or null when none is chosen yet. */
export function mainAccount(): AccountId | null {
  try { return readSettings().main?.account ?? null; } catch { return null; }
}

/** The default thinking effort (with the main model), or null: none chosen, or the model offers no levels. */
export function mainEffort(): string | null {
  try { return readSettings().main?.effort ?? null; } catch { return null; }
}

/** The agents' main model as the account names it, or null when none is chosen yet. */
export function mainModelName(): string | null {
  try { return readSettings().main?.model ?? null; } catch { return null; }
}

/** The agents can answer: an AI account is connected and the agents' main model chosen on it (AI Providers). An agent's own model is
 *  only offered once the main one is chosen (saveAgentModel), and the main account cannot be forgotten while it runs the main model. */
export function agentsHaveAiAccount(): boolean {
  return !!(mainAccount() && mainModelName());
}

/** Saves the default thinking effort alone (the model stays, Letta Code is not connected again): modelChoice.ts setDefaultEffort checks it. */
export function saveMainEffort(effort: string | null): void {
  const s = readSettings();
  if (!s.main) throw new Error("No default model is chosen yet.");
  s.main = { ...s.main, effort };
  writeSettings(s);
}

const HUB_CALLER = "agora";
/** The hub's own token in keys.json (made once): the key-proxy's usage log, its /_route and its `vast` service. */
function withHubCaller(keys: Json): Json {
  const callers: Json = { ...(keys.callers || {}) };
  if (typeof callers[HUB_CALLER] !== "string" || callers[HUB_CALLER].length < 24) callers[HUB_CALLER] = randomBytes(24).toString("hex");
  return callers;
}
const VAST_SERVICE = { upstream: "https://console.vast.ai/api", auth: { type: "bearer" }, callers: [HUB_CALLER] };

/**
 * The services every connected account gives the proxy: llm-<id> for each LLM account (Letta Code reaches it through the llm service, by the
 * model's account mark; "native" for an account with Letta Code's own provider: Letta Code calls it at its own address too) and `vast`
 * while Vast.ai is connected (the hub's token only). The keys first when a service comes (and kept until the config no longer names it), so
 * the proxy never reads a service without its key; the hub's token is made with the first of them.
 */
const llmServiceOf = (a: AccountDef, upstream: string): Json => ({ upstream, auth: { type: "bearer" }, callers: ["letta-code"], ...(a.letta ? { native: true } : {}) });
function writeAccountServices() {
  const keys = readJson(keysFile()), config = readJson(configFile());
  const want: Record<string, { config: Json; key: string }> = {};
  for (const a of ACCOUNTS) {
    const key = typeof keys.accounts?.[a.id]?.key === "string" ? keys.accounts[a.id].key : "";
    const upstream = key ? baseUrlOf(a.id) : "";
    if (!key || !upstream) continue;
    if ((a.kind ?? "llm") === "llm") want[`llm-${a.id}`] = { config: llmServiceOf(a, upstream), key };
    else if (a.id === "vast") want.vast = { config: VAST_SERVICE, key };
  }
  const ours = (name: string) => name === "vast" || (name.startsWith("llm-") && ACCOUNTS.some((a) => `llm-${a.id}` === name));
  const keyServices: Json = { ...(keys.services || {}) }, services: Json = { ...(config.services || {}) };
  for (const [name, w] of Object.entries(want)) keyServices[name] = { key: w.key };
  const callers = Object.keys(want).length ? withHubCaller(keys) : { ...(keys.callers || {}) };
  writeJson(keysFile(), { ...keys, services: keyServices, callers });
  for (const name of Object.keys(services)) if (ours(name) && !want[name]) delete services[name];
  for (const [name, w] of Object.entries(want)) services[name] = w.config;
  const usage = Object.keys(want).length || config.usage ? { callers: [HUB_CALLER] } : undefined;
  writeJson(configFile(), { ...config, services, ...(usage ? { usage } : {}) });
  for (const name of Object.keys(keyServices)) if (ours(name) && !want[name]) delete keyServices[name];
  writeJson(keysFile(), { ...keys, services: keyServices, callers });
}

/** An installation whose accounts were connected before their services came (or before Letta Code called them at their own addresses)
 *  gets them now (the hub's start). */
export function ensureAccountServices(): void {
  try {
    const keys = readJson(keysFile()), services = readJson(configFile()).services || {};
    const missing = ACCOUNTS.some((a) => {
      if (typeof keys.accounts?.[a.id]?.key !== "string" || !keys.accounts[a.id].key || !baseUrlOf(a.id)) return false;
      const s = services[(a.kind ?? "llm") === "llm" ? `llm-${a.id}` : a.id];
      return !s || (!!a.letta && s.native !== true);
    });
    if (missing) writeAccountServices();
  } catch (e) { console.warn(`[ai-providers] the key-proxy's account services could not be written: ${(e as Error).message}`); }
}

/** Whether the Vast.ai account is connected (the own GPUs can be rented). */
/**
 * The key-proxy's private query (the sensitive-data pad, src/services/sensitive/pad.ts): where it asks the hub and Chat2DB (config.json
 * privateQuery) and the tools key it shows the hub (keys.json privateQuery.key); null takes both out (the pad is off: the proxy refuses).
 * Written only when something changed.
 */
export function writePrivateQuery(want: { hub: string; chat2db: string; key: string } | null): void {
  const config = readJson(configFile()), keys = readJson(keysFile());
  const now = { config: JSON.stringify(config.privateQuery ?? null), key: String(keys.privateQuery?.key ?? "") };
  const next = { config: JSON.stringify(want ? { hub: want.hub, chat2db: want.chat2db } : null), key: want?.key ?? "" };
  if (now.config === next.config && now.key === next.key) return;
  const restConfig = { ...config }, restKeys = { ...keys };
  delete restConfig.privateQuery; delete restKeys.privateQuery;
  writeJson(keysFile(), want ? { ...restKeys, privateQuery: { key: want.key } } : restKeys);
  writeJson(configFile(), want ? { ...restConfig, privateQuery: { hub: want.hub, chat2db: want.chat2db } } : restConfig);
}

/**
 * The key-proxy's /_a2a (the agents' messages to each other, src/services/a2a/a2a.ts): where it asks the hub (config.json a2a.hub) and the
 * key it shows the hub (keys.json a2a.key, made once). The key first, so the proxy never asks the hub without it; written only when
 * something changed.
 */
export function writeA2aProxy(hub: string): void {
  const keys = readJson(keysFile());
  if (!(typeof keys.a2a?.key === "string" && keys.a2a.key.length >= 32)) writeJson(keysFile(), { ...keys, a2a: { key: randomBytes(32).toString("hex") } });
  const config = readJson(configFile());
  if (config.a2a?.hub !== hub) writeJson(configFile(), { ...config, a2a: { hub } });
}
/** The key the key-proxy shows with an agent's message (keys.json a2a.key); "" while there is none. */
export function a2aKey(): string {
  try { const k = readJson(keysFile()).a2a?.key; return typeof k === "string" && k.length >= 32 ? k : ""; } catch { return ""; }
}

export function vastConnected(): boolean {
  try { return keyOf("vast").length > 0; } catch { return false; }
}

/**
 * The main account's upstream and key into the proxy's `llm` service (other services and callers kept), and the hub's own token for
 * the proxy's usage log (made once). The keys first, so the proxy never reads a caller it has no token for.
 */
function writeLlmService(s: Settings) {
  if (!s.main) return;
  const upstream = baseUrlOf(s.main.account, s);
  const key = keyOf(s.main.account);
  if (!upstream || !key) throw new Error(`${accountDef(s.main.account).label} is not connected.`);
  const keys = readJson(keysFile());
  const callers = withHubCaller(keys);
  writeJson(keysFile(), { ...keys, services: { ...(keys.services || {}), llm: { key } }, callers });
  const config = readJson(configFile());
  writeJson(configFile(), { ...config, services: { ...(config.services || {}), llm: { upstream, auth: { type: "bearer" }, callers: ["letta-code"] } }, usage: { callers: [HUB_CALLER] } });
}

/** Where the hub reads the proxy's usage log and with which token; null before a main model is set (no token yet). */
export function usageLogAccess(): { url: string; token: string } | null {
  // an installation whose main model was set before the usage log came: its token is made now
  try { const s = readSettings(); if (s.main && typeof readJson(keysFile()).callers?.[HUB_CALLER] !== "string") writeLlmService(s); } catch { /* not connected */ }
  let token: unknown;
  try { token = readJson(keysFile()).callers?.[HUB_CALLER]; } catch { return null; }
  if (typeof token !== "string" || token.length < 24) return null;
  return { url: (process.env.KEY_PROXY_URL || "http://datapallas-agora-lc:8080").replace(/\/+$/, ""), token };
}

/** Where the hub reaches the key-proxy with its own token (the `vast` service, /_route); null before any account made the token. */
export function hubProxyAccess(): { url: string; token: string } | null {
  let token: unknown;
  try { token = readJson(keysFile()).callers?.[HUB_CALLER]; } catch { return null; }
  if (typeof token !== "string" || token.length < 24) return null;
  return { url: (process.env.KEY_PROXY_URL || "http://datapallas-agora-lc:8080").replace(/\/+$/, ""), token };
}

/**
 * The proxy's `anthropic` service for Claude Code in code-server, on while the Anthropic account is connected: the account's key,
 * code-server's token (made once, kept while any service names code-server) and the token's copy for code-server. Off: all gone,
 * and Claude Code in code-server goes back to a Claude login. The keys first when on and last when off, so the proxy never reads a
 * service without what it needs.
 */
function writeAnthropicService(on: boolean) {
  const config = readJson(configFile());
  const keys = readJson(keysFile());
  const services: Json = { ...(config.services || {}) };
  const keyServices: Json = { ...(keys.services || {}) };
  const callers: Json = { ...(keys.callers || {}) };
  if (on) {
    services.anthropic = ANTHROPIC_SERVICE;
    keyServices.anthropic = { key: keyOf("anthropic") };
    if (typeof callers["code-server"] !== "string" || callers["code-server"].length < 24) callers["code-server"] = randomBytes(24).toString("hex");
    writeJson(keysFile(), { ...keys, services: keyServices, callers });
    writeJson(configFile(), { ...config, services });
  } else {
    delete services.anthropic;
    delete keyServices.anthropic;
    if (!Object.values(services).some((x: any) => Array.isArray(x?.callers) && x.callers.includes("code-server"))) delete callers["code-server"];
    writeJson(configFile(), { ...config, services });
    writeJson(keysFile(), { ...keys, services: keyServices, callers });
  }
  // code-server's copy of its token; an Agora without code-server's volume (local development) has no code-server to tell
  try {
    if (on) writeText(codeServerTokenFile(), callers["code-server"]);
    else rmSync(codeServerTokenFile(), { force: true });
  } catch { /* no code-server volume here */ }
}

/**
 * The proxy's `stt` and `tts` services for the voice worker, on while the voice account (OpenRouter) is connected: its OpenAI-compatible base
 * URL and key, the voice worker's token (made once, kept while any service names it) and the token's copy for the worker. Off: all gone,
 * and a call hears nothing until an account is connected (the call screen says so). The keys first when on and last when off.
 */
export function writeVoiceServices(on: boolean) {
  const config = readJson(configFile());
  const keys = readJson(keysFile());
  const services: Json = { ...(config.services || {}) };
  const keyServices: Json = { ...(keys.services || {}) };
  const callers: Json = { ...(keys.callers || {}) };
  const upstream = on ? baseUrlOf(VOICE_ACCOUNT) : "", key = on ? keyOf(VOICE_ACCOUNT) : "";
  if (on && upstream && key) {
    for (const name of ["stt", "tts"]) {
      services[name] = { upstream, auth: { type: "bearer" }, callers: [VOICE_CALLER] };
      keyServices[name] = { key };
    }
    if (typeof callers[VOICE_CALLER] !== "string" || callers[VOICE_CALLER].length < 24) callers[VOICE_CALLER] = randomBytes(24).toString("hex");
    writeJson(keysFile(), { ...keys, services: keyServices, callers });
    writeJson(configFile(), { ...config, services });
  } else {
    delete services.stt; delete services.tts;
    delete keyServices.stt; delete keyServices.tts;
    if (!Object.values(services).some((x: any) => Array.isArray(x?.callers) && x.callers.includes(VOICE_CALLER))) delete callers[VOICE_CALLER];
    writeJson(configFile(), { ...config, services });
    writeJson(keysFile(), { ...keys, services: keyServices, callers });
  }
  // the voice worker's copy of its token; an Agora without the worker's volume (local development) has no worker to tell
  try {
    if (typeof callers[VOICE_CALLER] === "string") writeText(voiceWorkerTokenFile(), callers[VOICE_CALLER]);
    else rmSync(voiceWorkerTokenFile(), { force: true });
  } catch { /* no voice worker volume here */ }
}

/**
 * The voice account's address and key, for the hub's own calls to it (the Speech to Text tab: its model list and "Try them"), as Test does with
 * the stored key; null while it is not connected. The key stays on the server.
 */
export function voiceAccountAccess(): { base: string; key: string; label: string } | null {
  try {
    const base = baseUrlOf(VOICE_ACCOUNT).replace(/\/+$/, ""), key = keyOf(VOICE_ACCOUNT);
    return base && key ? { base, key, label: accountDef(VOICE_ACCOUNT).label } : null;
  } catch { return null; }
}

/** An installation whose voice account was connected before the voice came gets its `stt` and `tts` services now; true when they are there. */
export function ensureVoiceServices(): boolean {
  try {
    if (!keyOf(VOICE_ACCOUNT)) return false;
    const services = readJson(configFile()).services || {};
    if (!services.stt || !services.tts || !existsSync(voiceWorkerTokenFile())) writeVoiceServices(true);
    return true;
  } catch { return false; }
}

/** Connects an account: its key (when given) into keys.json, its address (Other only) into the settings. */
export function saveAccount(id: string, input: { key?: string; baseUrl?: string }) {
  const a = accountDef(id);
  const s = readSettings();
  const entry = { ...(s.accounts[a.id] || {}), savedAt: Date.now() };
  if (a.editableBaseUrl) {
    const given = input.baseUrl ?? s.accounts[a.id]?.baseUrl;
    if (!given) throw new Error("Other needs the provider's address (its OpenAI-compatible base URL).");
    entry.baseUrl = checkBaseUrl(given);
  }
  const key = (input.key ?? "").trim();
  if (/\s/.test(key)) throw new Error("A key has no spaces or line breaks.");
  if (!key && !keyOf(a.id)) throw new Error("Enter the account's API key.");
  if (key) {
    const keys = readJson(keysFile());
    writeJson(keysFile(), { ...keys, accounts: { ...(keys.accounts || {}), [a.id]: { key } } });
  }
  s.accounts[a.id] = entry;
  writeSettings(s);
  writeAccountServices();
  if (s.main?.account === a.id) writeLlmService(s);
  if (a.id === "anthropic") writeAnthropicService(true);
  if (a.id === VOICE_ACCOUNT) writeVoiceServices(true);
  return providersView();
}

/** Removes an account (AI Providers, Remove): its key and its services. The main model's account cannot go: another main model first. */
export function forgetAccount(id: string) {
  const a = accountDef(id);
  const s = readSettings();
  if (s.main?.account === a.id) throw new Error(`${a.label} runs the agents' main model: choose another main model first.`);
  if (a.id === "vast" && gpuRented()) throw new Error("A GPU machine is rented on Vast.ai: destroy it first (Own GPUs), or it keeps billing with no way to stop it from here.");
  const keys = readJson(keysFile());
  if (keys.accounts?.[a.id]) { delete keys.accounts[a.id]; writeJson(keysFile(), keys); }
  if (a.id === "anthropic") writeAnthropicService(false);
  if (a.id === VOICE_ACCOUNT) writeVoiceServices(false);
  delete s.accounts[a.id];
  writeSettings(s);
  writeAccountServices();
  return providersView();
}

/** A machine of the own GPUs is rented (running or stopped): its state in the hub's config (src/services/gpu, gpu.<job>.state). */
function gpuRented(): boolean {
  for (const job of ["llm", "whisper"]) {
    try { const st = JSON.parse(getConfig(`gpu.${job}.state`) || "{}"); if (st && st.instanceId && st.phase !== "off") return true; } catch { /* not JSON: none */ }
  }
  return false;
}

/** The models of a connected account (the Test): its OpenAI-compatible `/models`, called by the hub with the stored key. */
export async function listAccountModels(id: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const a = accountDef(id);
  if (!isLlmAccount(a.id)) throw new Error(`${a.label} has no models: it rents the own GPUs.`);
  const base = baseUrlOf(a.id), key = keyOf(a.id);
  if (!base || !key) throw new Error(`${a.label} is not connected.`);
  let r: Response;
  try { r = await fetchImpl(`${base}/models`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) }); }
  catch (e: any) { throw new Error(`${a.label} did not answer: ${e?.message || e}`); }
  if (!r.ok) throw new Error(`${a.label} answered HTTP ${r.status}${r.status === 401 || r.status === 403 ? ": the key was refused" : ""}.`);
  const j: any = await r.json().catch(() => ({}));
  const list: any[] = Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : [];
  return [...new Set(list.map((m) => String(m?.id ?? m?.name ?? "")).filter(Boolean))].sort();
}

/** Letta Code connected again through the proxy (the App Server's connect_provider): it checks the key with a models call through the proxy and drops its model cache. */
export async function reconnectLettaCode(): Promise<{ ok: boolean; error?: string }> {
  try {
    const r: any = await withClient((c) => c.request("connect_provider", {
      target: "local", provider_id: LETTA_PROVIDER, fields: { apiKey: PLACEHOLDER_KEY, baseUrl: LETTA_LLM_BASE_URL() },
    }));
    return r?.success === false ? { ok: false, error: String(r.error || "connect_provider failed") } : { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/**
 * Sets the agents' main model: the settings, the proxy's `llm` service, then every registry agent that runs the main model (the
 * previous main, or none chosen yet) gets the new one. An agent given its own model (its page) keeps it, and so does one in `keep`
 * (not ticked in AI Providers): on the previous main model it stays on it, under its account's own name when the main account changes.
 * `effort`: the default thinking effort, saved with it (modelChoice.ts setDefaultModel gives it to the agents ticked).
 */
export async function setMainModel(account: string, model: string, effort: string | null = null, keep: string[] = []): Promise<{ handle: string; updated: string[]; reconnected: { ok: boolean; error?: string } }> {
  const a = accountDef(account);
  if (!isLlmAccount(a.id)) throw new Error(`${a.label} has no models: choose a model account.`);
  const m = model.trim();
  if (!m || /\s/.test(m)) throw new Error("Choose a model.");
  if (!keyOf(a.id)) throw new Error(`${a.label} is not connected.`);
  const s = readSettings();
  const before = s.main ? modelHandle(s.main.account, s.main.model, s.main.account) : null;
  // the previous main model under the name it has once the main account changed, for the ones kept (the same with Letta Code's own provider)
  const stays = s.main && s.main.account !== a.id ? modelHandle(s.main.account, s.main.model, a.id) : null;
  // the previous main model as it was named before Letta Code called the accounts with their own providers (agents not moved yet)
  const beforeOld = s.main ? `${LETTA_PROVIDER}/${s.main.model}` : null;
  s.main = { account: a.id, model: m, effort };
  writeLlmService(s);
  writeSettings(s);
  writeAccountServices();
  const handle = modelHandle(a.id, m, a.id);
  const reconnected = await reconnectLettaCode();
  const updated: string[] = [];
  if (reconnected.ok) {
    const follows = new Set([before, beforeOld, DEFAULT_MODEL, `${LETTA_PROVIDER}/unset`, "", undefined, null]);
    for (const agent of await listAppServerAgents()) {
      if (!getAgentDef(agent.name) || !follows.has(agent.model) || agent.model === handle) continue;
      if (keep.includes(agent.name) && (agent.model === before || agent.model === beforeOld)) {
        if (stays && stays !== agent.model) await getLettaCodeClient().agents.update(agent.id, { model: stays } as any);
        continue;
      }
      await getLettaCodeClient().agents.update(agent.id, { model: handle } as any);
      updated.push(agent.name);
    }
  }
  return { handle, updated, reconnected };
}
