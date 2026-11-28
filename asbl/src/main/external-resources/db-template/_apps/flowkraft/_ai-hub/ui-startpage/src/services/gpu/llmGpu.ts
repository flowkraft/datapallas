import { randomBytes } from "node:crypto";
import { getConfig, setConfig } from "../../../lib/db";
import { accountDef, mainAccount, mainModelName } from "../letta-code/aiProviders";
import { AUTO_REPLACE_MAX, destroy, findInstance, nextOffer, offerPlace, rentScript, searchOffers, setState, triedKey, vastConfigured, VastError, PROFILES, type Offer } from "./vast";
import { gpuFetch, makeCert } from "./tls";
import { aggregate, loadMachines, machineKey, record, saveMachine, type ModelStat } from "./stats";
import { pushRoute, type ProxyStatus } from "./route";
import { canonical, parseVllm, serveArgs, shq, type VllmConfig } from "./vllm";

/*
 * The agents' model GPU (Own GPUs in AI Providers): one machine rented on Vast.ai (the person chooses it) that serves an open model with vLLM. While it
 * is READY (and "Use it automatically" is on) the key-proxy's llm service sends the agents' chat requests on the main account to it; otherwise, and
 * whenever it does not answer, they go to the main account as before (helpers/key-proxy/server.js, "the agents' own GPU").
 *
 *   off -> renting -> loading (the machine starts, the vLLM image downloads) -> starting (vLLM downloads the model and loads it into the cards, a test request) -> ready
 *   ready -> stopping -> stopped (disk kept with the model on it, its storage still billed) -> loading -> ... ;  anything -> off by destroy (no charges)
 *
 * The model is chosen before renting (it decides the machine: Qwen3.8 27B needs one card of 80 GB, DeepSeek V4.1 Flash eight) and stays the machine's;
 * the context size, the precision (which download), the precision of the context memory and the "Advanced vLLM settings" (vllm.ts) are part of vLLM's
 * start command, also fixed per rental: a changed setting applies to the next new machine, and the card says so.
 * The state and the settings live in the hub's SQLite (config: gpu.llm.state, gpu.llm.settings); ONE loop in the hub server moves the state forward
 * and tells the key-proxy where to send (syncProxy). Every Vast.ai call goes through the key-proxy's `vast` service (vast.ts). Encryption: vLLM serves
 * HTTPS with a certificate the hub made for this rental; the hub and the key-proxy trust only that certificate (tls.ts).
 */
export type Phase = "off" | "renting" | "loading" | "starting" | "ready" | "stopping" | "stopped" | "error";
export type LlmModel = "qwen3.8-27b" | "deepseek-v4.1-flash";
/** The precision of the model's weights = which download vLLM serves ("native" = the model's only release). */
export type Precision = "bf16" | "fp8" | "nvfp4" | "int4" | "native";
/** The precision of the context memory (vLLM's --kv-cache-dtype): "fp8" = 8-bit, "auto" = the model's own (16-bit). */
export type KvCache = "fp8" | "auto";
/**
 * One download of the model: `profile` = the machines it fits (vast.ts PROFILES), `cards` says them in words, `blackwell` = only Blackwell cards can run it,
 * `hover` = what the choice on the GPU card says when hovered (pros and cons; for the default: why it is the default).
 */
export type PrecisionSpec = { id: Precision; label: string; repo: string; weightsGb: number; profile: string; cards: string; blackwell?: boolean; note: string; hoverTitle: string; hover: string[] };
type ModelSpec = {
  label: string; served: string; gpus: number; imageGb: number; image: () => string; contexts: number[]; defaultContextK: number;
  /** the downloads, from the most bits to the fewest, and the default one */
  precisions: PrecisionSpec[]; defaultPrecision: Precision;
  /** the default "Advanced vLLM settings" (vllm.ts): the options after `vllm serve`, and the machine's environment */
  vllm: VllmConfig; recipe: string; giveUpMin: number; warn?: string; note: string;
};
/*
 * The vLLM commands come from the vLLM recipes (recipes.vllm.ai, read 2026-10-13). Qwen3.8 27B: the FP8 weights (31 GB), the FP8 KV cache, the Qwen3 reasoning and tool-call
 * parsers and its built-in MTP head for speculative decoding. Its other downloads (Hugging Face, checked 2026-10-13: sizes of the .safetensors files; all four keep the MTP
 * weights, so the same speculative decoding works on each; vLLM reads the format from the download's own config, no flag needed): Qwen/Qwen3.8-27B (BF16, 55.6 GB),
 * nvidia/Qwen3.8-27B-NVFP4 (ModelOpt NVFP4, 21.9 GB), RedHatAI/Qwen3.8-27B-INT4 (compressed-tensors INT4, 19.5 GB). DeepSeek V4.1 Flash: in stable vLLM since v0.30.0, faster in v0.31.0; eight cards; the recipe gives its
 * flags for B200 / MI355X machines only, so this command is put together from them and has NOT been tried on a Vast machine yet (the card says so).
 * Left to vLLM's own defaults (not written in the settings, so a better default of a newer vLLM reaches us): the share of the card's memory (0.9), the requests at once,
 * the batch size, prefix caching (on). The GPU card lists them under "Often tuned".
 * The image is PINNED to the latest stable vLLM (VLLM_IMAGE; checked 2026-10-13: v0.31.0 of 2026-10-05, 9 GB, built with CUDA 13.0, so the machines must offer CUDA 13.0:
 * vast.ts PROFILES llm-*), not "latest": a machine rented next month runs what was tested. To move on: change VLLM_IMAGE and the CUDA of the profiles together.
 */
export const VLLM_IMAGE = "vllm/vllm-openai:v0.31.0";
export const MODELS: Record<LlmModel, ModelSpec> = {
  "qwen3.8-27b": {
    label: "Qwen3.8 27B", served: "qwen3.8-27b", gpus: 1, imageGb: 9,
    image: () => process.env.AI_HUB_GPU_LLM_IMAGE || VLLM_IMAGE, contexts: [32, 64, 128, 256], defaultContextK: 128, giveUpMin: 60,
    defaultPrecision: "fp8",
    precisions: [
      {
        id: "bf16", label: "16-bit (BF16)", repo: "Qwen/Qwen3.8-27B", weightsGb: 56, profile: "llm-qwen3.8-27b", cards: "one card of 80 GB or more",
        note: "Qwen's original weights: nothing lost, but about half the speed of 8-bit and little room left for the context.",
        hoverTitle: "16-bit: the original weights",
        hover: [
          "Nothing lost: the weights exactly as Qwen trained them.",
          "About half the speed of 8-bit on the same card: every answer token reads all the weights from the card's memory, 56 GB instead of 31 GB.",
          "Little room left: an 80 GB card keeps about 15 GB for the context, so fewer agents at once, and a long context may not fit (vLLM then refuses to start; choose 64K or less).",
          "The biggest download (56 GB).",
        ],
      },
      {
        id: "fp8", label: "8-bit (FP8)", repo: "Qwen/Qwen3.8-27B-FP8", weightsGb: 31, profile: "llm-qwen3.8-27b", cards: "one card of 80 GB or more",
        note: "Qwen's own 8-bit release: the quality of 16-bit for practical purposes, at nearly twice its speed, with room for a long context and several agents.",
        hoverTitle: "Why 8-bit is the default (stay on it)",
        hover: [
          "Made by Qwen itself, the team that trained the model, and released next to the 16-bit one. The 4-bit versions are made by others.",
          "Quality: fine-grained FP8 (one scale for every block of 128 weights). Such FP8 versions usually score within about one point of 16-bit in published tests: not something you notice in agent work.",
          "Speed: every answer token reads all the weights from the card's memory, 31 GB instead of 56 GB, so about 1.7 times faster than 16-bit on the same card. H100, H200, RTX PRO 6000 and B200 compute FP8 natively.",
          "Room: on an 80 to 96 GB card about 40 to 55 GB stay free for the context: the 128K context and several agents at once. 16-bit leaves about 15 GB.",
          "Tool calls: agents live on exact JSON tool calls, and that is where 4-bit versions slip first (a wrong name or bracket breaks the call; the agent retries or stops). 8-bit keeps them reliable.",
          "Money: 4-bit fits a cheaper 32 to 48 GB card and saves about $0.50 to $1 an hour; one agent task gone wrong costs more than that in your time.",
        ],
      },
      {
        id: "nvfp4", label: "4-bit (NVFP4)", repo: "nvidia/Qwen3.8-27B-NVFP4", weightsGb: 22, profile: "llm-qwen3.8-27b-4bit", cards: "one Blackwell card of 32 GB or more (RTX 5090, RTX PRO, B200)", blackwell: true,
        note: "Made by NVIDIA, Blackwell cards only (the list shows only those). On a 32 GB RTX 5090 choose 32K or 64K context.",
        hoverTitle: "4-bit NVFP4: NVIDIA's version, Blackwell only",
        hover: [
          "Made by NVIDIA with its own tool (ModelOpt), not by Qwen. 4-bit floating point with fine scales: the best of the 4-bit formats.",
          "Only Blackwell cards compute it (RTX 50, RTX PRO, B200): the list of machines shows only those.",
          "22 GB: fits an RTX 5090 (32 GB), but with room for a short context only (choose 32K or 64K there).",
          "Below 8-bit in quality; the agents' tool calls slip more often.",
        ],
      },
      {
        id: "int4", label: "4-bit (INT4)", repo: "RedHatAI/Qwen3.8-27B-INT4", weightsGb: 20, profile: "llm-qwen3.8-27b-4bit", cards: "one card of 32 GB or more",
        note: "Made by Red Hat, not by Qwen; runs on any recent card, also 32 to 48 GB ones. The largest quality loss of the four.",
        hoverTitle: "4-bit INT4: the smallest, on any card",
        hover: [
          "Made by Red Hat (who maintain much of vLLM), not by Qwen.",
          "4-bit integers: runs on any card from Ampere on (A100, A6000, L40S, RTX 5090, ...), so also on cheaper 32 to 48 GB cards.",
          "20 GB: a 48 GB card has good room for the context; the 32 GB RTX 5090 a short context only (32K or 64K).",
          "The largest quality loss of the four; the agents' tool calls slip first.",
        ],
      },
    ],
    vllm: { "reasoning-parser": "qwen3", "enable-auto-tool-choice": true, "tool-call-parser": "qwen3_coder", "speculative-config": { method: "mtp", num_speculative_tokens: 3 } },
    recipe: "https://recipes.vllm.ai",
    note: "One card (80 GB or more for 8-bit: H100, A100 80 GB, RTX PRO 6000 96 GB, H200), about $1 to $3 an hour.",
  },
  "deepseek-v4.1-flash": {
    label: "DeepSeek V4.1 Flash", served: "deepseek-v4.1-flash", gpus: 8, imageGb: 9,
    image: () => process.env.AI_HUB_GPU_LLM_IMAGE || VLLM_IMAGE, contexts: [64, 128, 256, 1024], defaultContextK: 128, giveUpMin: 240,
    defaultPrecision: "native",
    precisions: [{
      id: "native", label: "8-bit, experts 4-bit (official)", repo: "deepseek-ai/DeepSeek-V4.1-Flash", weightsGb: 510, profile: "llm-deepseek-v4.1-flash", cards: "eight cards of 80 GB or more",
      note: "DeepSeek's only release: there is nothing to choose.",
      hoverTitle: "DeepSeek's only release",
      hover: [
        "Most layers in 8-bit (FP8), the experts (most of the weights) in 4-bit, as DeepSeek trained and tested it: 510 GB.",
        "There is no 16-bit release, and NVIDIA's NVFP4 version is 527 GB, not smaller.",
      ],
    }],
    vllm: {
      "tensor-parallel-size": 8, "enable-expert-parallel": true, "tokenizer-mode": "deepseek_v41", "reasoning-parser": "deepseek_v41", "enable-auto-tool-choice": true,
      "tool-call-parser": "deepseek_v41", "max-num-seqs": 128, env: { VLLM_ENGINE_READY_TIMEOUT_S: "3600" },
    },
    recipe: "https://recipes.vllm.ai",
    warn: "For testing only: 8 GPUs at about $11 to $30 an hour, a 510 GB download (an hour or more before the first answer), and a start command not yet tried on a Vast machine.",
    note: "Eight cards of 80 GB or more (8x RTX PRO 6000 from about $11/h, 8x H200 about $30/h). The same model OpenCode Go serves.",
  },
};
const DEFAULT_MODEL: LlmModel = "qwen3.8-27b";
/** One download of the model (the default one for a precision it does not have). */
export const precOf = (model: LlmModel, p?: string): PrecisionSpec => {
  const m = MODELS[model] ?? MODELS[DEFAULT_MODEL];
  return m.precisions.find((x) => x.id === p) ?? m.precisions.find((x) => x.id === m.defaultPrecision)!;
};
export const KV_CACHES: { id: KvCache; label: string; hoverTitle: string; hover: string[] }[] = [
  { id: "fp8", label: "8-bit (FP8)", hoverTitle: "Why 8-bit context memory is the default", hover: [
    "Half the memory for every token of context: twice the context, or twice the agents at once, in the same room.",
    "The vLLM recipes for Qwen3.8 and DeepSeek V4.1 use it.",
    "The quality cost is small; if anywhere, it shows on very long contexts.",
  ] },
  { id: "auto", label: "16-bit (the model's own)", hoverTitle: "16-bit context memory", hover: [
    "The context kept exactly as the model computes it.",
    "Half the room: with 16-bit weights or on a 32 GB card a long context may not fit, and vLLM then refuses to start.",
  ] },
];
/** The default vLLM settings of a model, the docker image first (it can be changed in the box too). */
export const vllmDefault = (model: LlmModel): VllmConfig => ({ image: MODELS[model].image(), ...MODELS[model].vllm });

/**
 * idleMin: stop after this many minutes without an agent request (0 = never). destroyMin: destroy a STOPPED machine after this many minutes (0 = never; its reserved disk
 * bills until then). vllm: the person's own "Advanced vLLM settings" per model (only the changed ones; a model without an entry uses its default).
 */
export type LlmGpuSettings = {
  autoUse: boolean; gatherStats: boolean; idleMin: number; destroyMin: number; model: LlmModel; contextK: number; vllm?: Partial<Record<LlmModel, VllmConfig>>;
  /** the download of the chosen model (its precision) and the precision of the context memory */
  precision: Precision; kvCache: KvCache;
};
const DEFAULTS: LlmGpuSettings = { autoUse: true, gatherStats: false, idleMin: 60, destroyMin: 720, model: DEFAULT_MODEL, contextK: MODELS[DEFAULT_MODEL].defaultContextK, precision: MODELS[DEFAULT_MODEL].defaultPrecision, kvCache: "fp8" };

type OfferInfo = { id: number; country: string; geolocation: string; dph: number; reliability: number; down?: number; up?: number; gpu?: string; gpuRamGb?: number; machineId?: number };
export type LlmGpuState = {
  phase: Phase; instanceId?: number; apiKey?: string; offer?: OfferInfo; model?: LlmModel; contextK?: number; rentedAt?: number; runningSince?: number; resumeAt?: number;
  baseUrl?: string; tlsCert?: string; stoppedAt?: number; down?: number; gpu?: string; gpuRamGb?: number; storageDph?: number; diskGb?: number; lastUsedAt?: number; message?: string;
  dph?: number; lastCost?: number; polledAt?: number; probedAt?: number; healthFails?: number; machineId?: number; changedAt?: number;
  /** the vLLM settings, the download and the context memory precision the machine was rented with (its start script runs them at every start) */
  vllm?: VllmConfig; precision?: Precision; kvCache?: KvCache;
  waitGpu?: { since: number; tries: number; lastTry: number; msg: string };
  /** this rental replaced, by itself, machines Vast could not start (replaceStuck): how many, which (vast.ts triedKey), and what the card says */
  auto?: { tries: number; tried: string[]; note: string };
};

const STATE_KEY = "gpu.llm.state", SETTINGS_KEY = "gpu.llm.settings";
const OFF: LlmGpuState = { phase: "off" };
const readJson = <T,>(key: string): Partial<T> => { try { const raw = getConfig(key); const j = raw ? JSON.parse(raw) : {}; return j && typeof j === "object" ? j : {}; } catch { return {}; } };

export async function loadState(): Promise<LlmGpuState> { return { ...OFF, ...readJson<LlmGpuState>(STATE_KEY) }; }
async function save(s: LlmGpuState): Promise<void> { s.changedAt = Date.now(); setConfig(STATE_KEY, JSON.stringify(s), "The agents' model GPU on Vast.ai: its state (Own GPUs)"); }
async function clear(): Promise<void> { setConfig(STATE_KEY, "{}", "The agents' model GPU on Vast.ai: its state (Own GPUs)"); }

export async function loadSettings(): Promise<LlmGpuSettings> {
  const s: LlmGpuSettings = { ...DEFAULTS, ...readJson<LlmGpuSettings>(SETTINGS_KEY) };
  if (!(s.model in MODELS)) s.model = DEFAULT_MODEL;
  s.precision = precOf(s.model, s.precision).id; // settings saved before there was a choice, or of another model
  return s;
}
const writeSettings = (s: LlmGpuSettings) => setConfig(SETTINGS_KEY, JSON.stringify(s), "The agents' model GPU on Vast.ai: its settings (Own GPUs)");
export async function saveSettings(patch: Partial<LlmGpuSettings>): Promise<LlmGpuSettings> {
  const cur = await loadSettings(), next = { ...cur };
  if (typeof patch.autoUse === "boolean") next.autoUse = patch.autoUse;
  if (typeof patch.gatherStats === "boolean") next.gatherStats = patch.gatherStats;
  if (patch.idleMin !== undefined) { const n = Math.floor(Number(patch.idleMin)); if (!Number.isFinite(n) || n < 0 || n > 720) throw new GpuError(400, "The idle minutes must be a number from 0 to 720."); next.idleMin = n; }
  if (patch.destroyMin !== undefined) { const n = Math.floor(Number(patch.destroyMin)); if (!Number.isFinite(n) || n < 0 || n > 43200) throw new GpuError(400, "The minutes before destroying must be a number from 0 to 43200 (30 days)."); next.destroyMin = n; }
  if (patch.model !== undefined) {
    if (!(patch.model in MODELS)) throw new GpuError(400, "Unknown model.");
    if (next.model !== patch.model) next.precision = MODELS[patch.model].defaultPrecision; // each model has its own downloads
    next.model = patch.model;
    if (!MODELS[next.model].contexts.includes(next.contextK)) next.contextK = MODELS[next.model].defaultContextK; // each model has its own context sizes
  }
  if (patch.precision !== undefined) {
    if (!MODELS[next.model].precisions.some((p) => p.id === patch.precision)) throw new GpuError(400, `${MODELS[next.model].label} comes as ${MODELS[next.model].precisions.map((p) => p.label).join(", ")}.`);
    next.precision = patch.precision;
  }
  if (patch.kvCache !== undefined) { if (!KV_CACHES.some((k) => k.id === patch.kvCache)) throw new GpuError(400, "The context memory precision is 8-bit (fp8) or 16-bit (auto)."); next.kvCache = patch.kvCache; }
  if (patch.contextK !== undefined) { const n = Number(patch.contextK); if (!MODELS[next.model].contexts.includes(n)) throw new GpuError(400, `The context size must be one of ${MODELS[next.model].contexts.join(", ")} thousand tokens.`); next.contextK = n; }
  writeSettings(next);
  return next;
}

/** The vLLM settings a new machine of this model gets: the person's own, or the default. */
export const vllmFor = (settings: LlmGpuSettings, model: LlmModel): VllmConfig => settings.vllm?.[model] ?? vllmDefault(model);
/**
 * Saves the "Advanced vLLM settings" of one model from the text of the box (null = back to the default). Refused with every problem, one per line;
 * the same as the default is kept as "no own settings", so a later change of the default reaches it. Applies to the next new machine.
 */
export async function saveVllm(model: string, text: string | null): Promise<LlmGpuSettings> {
  if (!(model in MODELS)) throw new GpuError(400, "Unknown model.");
  const m = model as LlmModel, cur = await loadSettings();
  const own = { ...(cur.vllm ?? {}) };
  if (text === null) delete own[m];
  else {
    const r = parseVllm(text, MODELS[m].gpus);
    if (!r.config) throw new GpuError(400, `Not saved:\n${r.errors.map((e) => "• " + e).join("\n")}`);
    const start = onstartFor(m, { contextK: MODELS[m].contexts[MODELS[m].contexts.length - 1], precision: MODELS[m].precisions.reduce((a, b) => (b.repo.length > a.repo.length ? b : a)).id, kvCache: "auto", vllm: r.config });
    if (start.length > 4000) throw new GpuError(400, `Not saved:\n• The start command would be ${start.length} characters; Vast.ai takes 4000 at most.`);
    if (canonical(r.config) === canonical(vllmDefault(m))) delete own[m]; else own[m] = r.config;
  }
  const next = { ...cur, vllm: own };
  writeSettings(next);
  return next;
}

export const modelLabel = (m?: string) => (m && m in MODELS ? MODELS[m as LlmModel].label : m ?? "");
/** The agents' main model and its account (AI Providers): what answers while the GPU does not. */
export function cloudOf(): { account: string; model: string; label: string } {
  const a = mainAccount(), m = mainModelName();
  let account = "";
  try { account = a ? accountDef(a).label : ""; } catch { /* an account no longer known */ }
  return { account, model: m ?? "", label: m ? (m in MODELS ? MODELS[m as LlmModel].label : m) : "" };
}
/** "DeepSeek V4.1 Flash on OpenCode Go" (or "the main account" before a main model is chosen) */
const cloudText = (model?: string) => { const c = cloudOf(); return c.model ? `${model ? modelLabel(model) : c.label} on ${c.account || "the main account"}` : "the main account (no main model chosen yet)"; };

/** Where the agents' requests go, as the key-proxy says: the GPU bar and the card. */
export type RouteView = {
  /** the GPU is wanted (started, automatic use on) but the requests go to the main account: the GPU bar shows it */
  onCloud: boolean; since?: number; reason?: string; answering: string; target: "gpu" | "cloud"; proxyOk: boolean; gpuLabel?: string; nextToGpu: boolean; lastAt?: number;
};
export type LlmGpuStatus = {
  configured: boolean; phase: Phase; message?: string; /** the machine rented by itself in place of one Vast could not start */ replaced?: string; stuck: boolean; resumed: boolean; waitGpu?: { since: number; tries: number; msg: string }; offer?: OfferInfo; dph?: number; since?: number;
  costSoFar?: number; lastCost?: number; host?: string; plugged: boolean; why?: string; destroyInMin?: number; gpu?: string; gpuRamGb?: number; numGpus?: number; down?: number;
  downloadSec?: number | null; storageMonth?: number; storageDph?: number; diskGb?: number; model?: LlmModel; modelLabel: string; contextK?: number; settings: LlmGpuSettings; idleLeftMin?: number; now: number;
  stats?: ModelStat[]; cloudStats?: ModelStat[]; route: RouteView; cloud: { account: string; model: string; label: string };
  models: { id: LlmModel; label: string; gpus: number; weightsGb: number; contexts: number[]; warn?: string; note: string; repo: string; recipe: string;
    precisions: PrecisionSpec[]; defaultPrecision: Precision; profile: string; cards: string;
    vllm: VllmConfig; vllmDefault: VllmConfig; vllmOwn: boolean; command: string }[];
  kvCaches: typeof KV_CACHES;
  precisionLabel?: string;
  machineCommand?: string; machineVllmDiffers: boolean; machineDiffers: boolean;
  /** billing now: per hour while it runs, its disk while it is stopped (the GPU bar) */
  bills: boolean;
};
const RUNNING_PHASES: Phase[] = ["starting", "ready", "stopping"];
/** The phases in which the person asked for the GPU: the agents are meant to be on it (or about to be). */
const WANT_PHASES: Phase[] = ["renting", "loading", "starting", "ready", "error"];

/** From scratch: the vLLM image and the model's weights, divided by the download speed Vast advertises for the machine. Nothing else; a real machine can be slower. */
export function downloadSec(downMbps: number, model: LlmModel, precision?: string): number | null {
  if (!(downMbps > 0)) return null;
  const m = MODELS[model] ?? MODELS[DEFAULT_MODEL];
  return Math.round(((m.imageGb + precOf(model, precision).weightsGb) * 8000) / downMbps);
}

// ------------------------------------------------------------------ what the key-proxy says (kept from the last sync)

type Seen = { at: number; tried?: number; st: ProxyStatus | null; statsSeq?: string; pushedWant?: boolean };
const g = globalThis as unknown as { __llmGpuLoop?: ReturnType<typeof setInterval>; __llmGpuSeen?: Seen; __llmGpuBusy?: boolean };
const seen = (): Seen => (g.__llmGpuSeen ??= { at: 0, st: null });

function routeView(s: LlmGpuState, settings: LlmGpuSettings): RouteView {
  const p = seen().st;
  const proxyOk = !!p && Date.now() - seen().at < 30000;
  const gpuLabel = s.model ? modelLabel(s.model) : modelLabel(settings.model);
  const wanted = settings.autoUse && WANT_PHASES.includes(s.phase);
  if (!proxyOk || !p) return { onCloud: wanted && !!seen().tried, reason: wanted ? "the AI Hub cannot reach the key-proxy, so the agents' requests cannot be sent to the GPU" : undefined, answering: cloudText(), target: "cloud", proxyOk: false, gpuLabel, nextToGpu: false };
  const onCloud = !!p.want && p.cloudSince != null;
  const target = p.last?.target ?? p.route;
  return {
    onCloud, since: p.cloudSince ?? undefined, reason: p.reason ?? undefined, target, proxyOk, gpuLabel, nextToGpu: p.route === "gpu", lastAt: p.last?.at,
    answering: target === "gpu" ? `${gpuLabel} on your GPU` : cloudText(),
  };
}

export async function status(): Promise<LlmGpuStatus> {
  ensureLoop();
  const [s, settings] = await Promise.all([loadState(), loadSettings()]);
  const now = Date.now();
  let measured: ReturnType<typeof aggregate> = {}; try { measured = aggregate(); } catch { /* no stats yet */ }
  const dph = s.dph ?? s.offer?.dph;
  const ready = s.phase === "ready";
  const plugged = ready && settings.autoUse && !!s.tlsCert;
  const model = s.model ?? settings.model;
  const idleLeft = ready && settings.idleMin > 0 ? Math.max(0, Math.ceil((settings.idleMin * 60000 - (now - (s.lastUsedAt ?? s.runningSince ?? now))) / 60000)) : undefined;
  return {
    configured: vastConfigured(), phase: s.phase, message: s.message, replaced: s.auto && ["loading", "starting", "ready"].includes(s.phase) && !s.waitGpu ? s.auto.note : undefined, stuck: s.phase === "loading" && !!s.resumeAt && !s.waitGpu && now - s.resumeAt > 120000, resumed: s.phase === "loading" && !!s.resumeAt,
    waitGpu: s.phase === "loading" && s.waitGpu ? { since: s.waitGpu.since, tries: s.waitGpu.tries, msg: s.waitGpu.msg } : undefined, offer: s.offer, dph,
    since: s.runningSince, costSoFar: s.runningSince && dph && RUNNING_PHASES.includes(s.phase) ? (dph * (now - s.runningSince)) / 3600000 : undefined, lastCost: s.lastCost,
    host: s.baseUrl ? new URL(s.baseUrl).host : undefined, plugged, why: ready && !plugged ? `Automatic use is switched off: the agents use ${cloudText()}.` : undefined,
    destroyInMin: s.phase === "stopped" && s.stoppedAt && settings.destroyMin > 0 ? Math.max(0, Math.ceil((settings.destroyMin * 60000 - (now - s.stoppedAt)) / 60000)) : undefined,
    gpu: s.gpu ?? s.offer?.gpu, gpuRamGb: s.gpuRamGb ?? s.offer?.gpuRamGb, numGpus: s.model ? MODELS[s.model].gpus : undefined, down: s.down ?? s.offer?.down,
    downloadSec: downloadSec(s.down ?? s.offer?.down ?? 0, model, s.model ? s.precision : settings.precision), storageMonth: s.storageDph ? s.storageDph * 720 : undefined, storageDph: s.storageDph, diskGb: s.diskGb,
    model: s.model, modelLabel: modelLabel(model), contextK: s.contextK, settings, idleLeftMin: idleLeft, now,
    stats: s.machineId ? measured[machineKey(s.machineId)] : undefined, cloudStats: measured.cloud,
    route: routeView(s, settings), cloud: cloudOf(),
    models: (Object.keys(MODELS) as LlmModel[]).map((id) => {
      const v = vllmFor(settings, id), chosen = id === settings.model, p = precOf(id, chosen ? settings.precision : undefined);
      return {
        id, label: MODELS[id].label, gpus: MODELS[id].gpus, weightsGb: p.weightsGb, contexts: MODELS[id].contexts, warn: MODELS[id].warn, note: MODELS[id].note, repo: p.repo,
        recipe: MODELS[id].recipe, precisions: MODELS[id].precisions, defaultPrecision: MODELS[id].defaultPrecision, profile: p.profile, cards: p.cards,
        vllm: v, vllmDefault: vllmDefault(id), vllmOwn: !!settings.vllm?.[id],
        command: commandText(id, { contextK: chosen ? settings.contextK : MODELS[id].defaultContextK, precision: p.id, kvCache: settings.kvCache, vllm: v }),
      };
    }),
    kvCaches: KV_CACHES,
    precisionLabel: s.model ? precOf(s.model, s.precision).label : undefined,
    machineCommand: s.vllm && s.model && s.phase !== "off" ? commandText(s.model, runOf(s)) : undefined,
    machineVllmDiffers: !!s.vllm && !!s.model && s.phase !== "off" && canonical(s.vllm) !== canonical(vllmFor(settings, s.model)),
    machineDiffers: !!s.model && s.phase !== "off" && (s.model !== settings.model || (s.contextK !== undefined && s.contextK !== settings.contextK) || precOf(s.model, s.precision).id !== settings.precision
      || (s.kvCache ?? "fp8") !== settings.kvCache || (!!s.vllm && canonical(s.vllm) !== canonical(vllmFor(settings, s.model)))),
    bills: !!s.instanceId && s.phase !== "off",
  };
}

// ------------------------------------------------------------------ actions

export class GpuError extends Error { constructor(public status: number, message: string) { super(message); } }
const fail = (e: unknown, what: string): never => { throw new GpuError(e instanceof VastError && e.status === 429 ? 429 : 502, `${what}: ${(e as Error).message}`); };
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const PORT = 8000;

/** What a machine is started with: the context size, the download (precision), the context memory precision, and the "Advanced vLLM settings". */
export type Run = { contextK: number; precision: Precision; kvCache: KvCache; vllm: VllmConfig };
const runOf = (s: LlmGpuState): Run => ({ contextK: s.contextK ?? MODELS[s.model ?? DEFAULT_MODEL].defaultContextK, precision: precOf(s.model ?? DEFAULT_MODEL, s.precision).id, kvCache: s.kvCache ?? "fp8", vllm: s.vllm ?? vllmDefault(s.model ?? DEFAULT_MODEL) });
/** What the hub itself puts after `vllm serve`: the model's name for the agents, where it listens, the key and the certificate (the key comes from the machine's env), and the two precision choices. */
const fixedArgs = (model: LlmModel, r: Run) =>
  [`--served-model-name ${MODELS[model].served}`, `--host 0.0.0.0`, `--port ${PORT}`, `--api-key "$API_KEY"`, `--ssl-certfile /tmp/tls/c.pem`, `--ssl-keyfile /tmp/tls/k.pem`, `--max-model-len ${r.contextK * 1024}`, `--kv-cache-dtype ${r.kvCache}`];

/** The start script on the machine (Vast's onstart, run at every start): the certificate to files, then vLLM in the background, its log in /var/log/vllm.log. */
export function onstartFor(model: LlmModel, r: Run): string {
  return [
    `umask 077; mkdir -p /tmp/tls; printf %s "$TLS_CERT" | base64 -d > /tmp/tls/c.pem; printf %s "$TLS_KEY" | base64 -d > /tmp/tls/k.pem; umask 022`,
    `nohup vllm serve ${shq(precOf(model, r.precision).repo)} ${[...fixedArgs(model, r), ...serveArgs(r.vllm)].join(" ")} > /var/log/vllm.log 2>&1 &`,
  ].join("; ");
}
/** The same for the person to read: the image, the environment (not the hub's key and certificate), and the command one option per line. */
export function commandText(model: LlmModel, r: Run): string {
  const env = Object.entries(r.vllm.env ?? {}).map(([k, v]) => `${k}=${v}`);
  return [
    `# docker image: ${r.vllm.image ?? MODELS[model].image()}`,
    ...(env.length ? [`# environment: ${env.join(" ")}`] : []),
    `vllm serve ${shq(precOf(model, r.precision).repo)} \\`,
    ...[...fixedArgs(model, r), ...serveArgs(r.vllm)].map((a, i, all) => `  ${a}${i < all.length - 1 ? " \\" : ""}`),
  ].join("\n");
}

/** Rents the chosen offer for the model of the settings (a stopped machine of an earlier rental is destroyed first, so that it stops costing storage). */
export async function startWith(offer: OfferInfo, auto?: LlmGpuState["auto"]): Promise<void> {
  if (!vastConfigured()) throw new GpuError(409, "The Vast.ai account is not connected (AI Providers, Accounts).");
  const s = await loadState();
  if (!["off", "stopped", "error"].includes(s.phase)) throw new GpuError(409, "A GPU machine is already in use.");
  if (!(Number(offer?.id) > 0) || !(Number(offer?.dph) > 0)) throw new GpuError(400, "Pick a machine from the list.");
  if (s.instanceId) await destroy(s.instanceId).catch((e) => { if (!(e instanceof VastError && e.status === 404)) fail(e, "The old machine could not be removed"); });
  const settings = await loadSettings();
  const model = settings.model, m = MODELS[model], cfg = vllmFor(settings, model), prec = precOf(model, settings.precision);
  const run: Run = { contextK: settings.contextK, precision: prec.id, kvCache: settings.kvCache, vllm: cfg };
  const apiKey = randomBytes(24).toString("hex");
  const tls = makeCert();
  const next: LlmGpuState = { phase: "renting", apiKey, offer, machineId: offer.machineId, model, contextK: settings.contextK, rentedAt: Date.now(), dph: offer.dph, tlsCert: tls.cert, vllm: cfg, precision: prec.id, kvCache: settings.kvCache, auto };
  await save(next);
  try {
    next.instanceId = await rentScript(offer.id, { image: cfg.image ?? m.image(), onstart: onstartFor(model, run), env: { ...(cfg.env ?? {}), API_KEY: apiKey, TLS_CERT: b64(tls.cert), TLS_KEY: b64(tls.key) }, diskGb: PROFILES[prec.profile].diskGb ?? 100, label: `ai-hub-llm-${m.served}` });
  } catch (e) { await save({ phase: "error", message: `The machine could not be rented: ${(e as Error).message}`, offer }); return fail(e, "The machine could not be rented"); }
  if (offer.machineId) { try { saveMachine({ id: offer.machineId, gpu: offer.gpu, numGpus: m.gpus, claimedLocation: offer.geolocation, claimedCountry: offer.country, rentedAt: Date.now(), model }); } catch { /* not writable: the machine is just not remembered */ } }
  next.phase = "loading"; next.message = undefined;
  await save(next);
  ensureLoop();
}
export async function resume(): Promise<void> {
  const s = await loadState();
  if (s.phase !== "stopped" || !s.instanceId) throw new GpuError(409, "There is no stopped machine to start.");
  let waitGpu: LlmGpuState["waitGpu"];
  try { await setState(s.instanceId, "running"); }
  catch (e) { // its GPU is rented by someone else: wait for it (the loop asks Vast again every minute) and say so
    if (!(e instanceof VastError && e.code === GPU_TAKEN)) return fail(e, "The machine could not be started");
    const now = Date.now(); waitGpu = { since: now, tries: 1, lastTry: now, msg: e.message };
  }
  await save({ ...s, phase: "loading", stoppedAt: undefined, resumeAt: Date.now(), runningSince: undefined, baseUrl: undefined, message: undefined, probedAt: undefined, healthFails: undefined, waitGpu });
  ensureLoop();
}
export async function stop(): Promise<void> {
  const s = await loadState();
  if (!s.instanceId || !["loading", "starting", "ready"].includes(s.phase)) throw new GpuError(409, "There is nothing to stop.");
  if (s.waitGpu) {
    await setState(s.instanceId, "stopped").catch(() => {});
    await save({ ...s, phase: "stopped", stoppedAt: Date.now(), resumeAt: undefined, waitGpu: undefined, message: undefined });
    return;
  }
  try { await setState(s.instanceId, "stopped"); } catch (e) { return fail(e, "The machine could not be stopped"); }
  const cost = s.runningSince && (s.dph ?? s.offer?.dph) ? ((s.dph ?? s.offer!.dph) * (Date.now() - s.runningSince)) / 3600000 : undefined;
  await save({ ...s, phase: "stopping", message: undefined, lastCost: cost });
  ensureLoop();
}
/** A new rental Vast gave up on: destroyed, then the next best machine (vast.ts nextOffer) is rented by itself while the tries last; else the error says what to do. */
async function replaceStuck(s: LlmGpuState, reason: string): Promise<void> {
  try { await destroy(s.instanceId!); }
  catch (e) { if (!(e instanceof VastError && e.status === 404)) { await save({ ...s, phase: "error", message: `${reason} It could not be destroyed (${(e as Error).message}): destroy it and pick another.` }); return; } }
  if (s.machineId) { try { saveMachine({ id: s.machineId, failed: { at: Date.now(), why: reason } }); } catch { /* not writable */ } }
  const was = s.offer, tried = [...(s.auto?.tried ?? []), triedKey(was ?? { machineId: s.machineId })];
  let tries = s.auto?.tries ?? 0;
  const giveUp = (why: string) => save({ phase: "error", message: `${reason} The machine was destroyed; ${why}` });
  if (!was) return giveUp("pick another.");
  const settings = await loadSettings(), pr = PROFILES[precOf(settings.model, settings.precision).profile];
  while (tries < AUTO_REPLACE_MAX) {
    let offers: Offer[];
    try { offers = await searchOffers({ profile: pr, precision: settings.precision === MODELS[settings.model].defaultPrecision ? undefined : settings.precision }); } catch (e) { return giveUp(`the next machine could not be looked for (${(e as Error).message}): pick another.`); }
    const o = nextOffer(offers, was, pr, tried);
    if (!o) return giveUp("no similar machine is on offer now: pick another.");
    tries++; tried.push(triedKey(o));
    await save({ phase: "error", message: `${reason} Renting the next best machine ...` }); // no instance left: startWith may rent
    const note = `Vast.ai could not start ${offerPlace(was)}, so it was destroyed and the next best machine was rented: ${offerPlace(o)} (replacement ${tries} of ${AUTO_REPLACE_MAX}).`;
    try { await startWith({ id: o.id, country: o.country, geolocation: o.geolocation, dph: o.dph, reliability: o.reliability, down: o.down, up: o.up, gpu: o.gpu, gpuRamGb: o.gpuRamGb, machineId: o.machineId }, { tries, tried, note }); return; }
    catch { /* rented by someone else meanwhile: the next one */ }
  }
  return giveUp(`${AUTO_REPLACE_MAX} machines in a row could not be started: pick another.`);
}
export async function destroyAll(): Promise<void> {
  const s = await loadState();
  if (s.instanceId) { try { await destroy(s.instanceId); } catch (e) { if (!(e instanceof VastError && e.status === 404)) return fail(e, "The machine could not be destroyed"); } }
  await clear();
}

// ------------------------------------------------------------------ the loop

/**
 * Is vLLM up and does the model answer? First /health (no key; refused while vLLM still downloads the weights or loads them into the cards), then one
 * short chat request with the key: the answer is what the agents will get. `waiting` = not up yet (normal for many minutes).
 */
async function probe(baseUrl: string, apiKey: string, model: LlmModel, ca?: string, precision?: Precision): Promise<{ ok: boolean; waiting?: boolean; message?: string }> {
  const root = baseUrl.replace(/\/v1\/?$/, "");
  try {
    const h = await gpuFetch(`${root}/health`, { timeoutMs: 10000 }, ca);
    if (!h.ok) return { ok: false, waiting: true, message: `vLLM is loading the model into the card${MODELS[model].gpus > 1 ? "s" : ""} ...` };
  } catch { return { ok: false, waiting: true, message: `vLLM is downloading ${MODELS[model].label} (${precOf(model, precision).weightsGb} GB) onto the machine and loading it ...` }; }
  try {
    const res = await gpuFetch(`${baseUrl}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify({ model: MODELS[model].served, messages: [{ role: "user", content: "Say OK." }], max_tokens: 16 }), timeoutMs: 120000 }, ca);
    if (res.ok) return { ok: true };
    const why = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    return { ok: false, message: `vLLM answered ${res.status}${res.status === 401 ? " (it refused the key)" : ""}${why ? ": " + why : ""}.` };
  } catch (e) { return { ok: false, waiting: true, message: `The test request did not come back (${(e as { name?: string }).name || "no answer"}).` }; }
}

const GPU_TAKEN = "resources_unavailable", GPU_RETRY_MS = 60000;
const STEADY_POLL_MS = 30000, PROBE_EVERY_MS = 10000, LOADING_GIVE_UP_MS = 90 * 60000, HEALTH_FAILS = 3;
/** Moves the state one step forward. Exported for the tests; the loop calls it every few seconds. */
export async function tick(now = Date.now()): Promise<void> {
  if (g.__llmGpuBusy) return;
  g.__llmGpuBusy = true;
  try {
    const s = await loadState();
    if (s.phase === "stopped" && s.instanceId) { // a stopped machine still bills its disk: destroyed by itself after the chosen time
      const st0 = await loadSettings();
      if (!s.stoppedAt) { await save({ ...s, stoppedAt: now }); return; }
      if (st0.destroyMin > 0 && now - s.stoppedAt > st0.destroyMin * 60000) { try { await destroyAll(); } catch (e) { await save({ ...s, message: (e as Error).message }); } }
      return;
    }
    if (!s.instanceId || ["off", "error", "stopped", "renting"].includes(s.phase)) {
      if (s.phase === "renting" && now - (s.rentedAt ?? now) > 120000) await save({ ...s, phase: "error", message: "Renting took too long." });
      return;
    }
    const settings = await loadSettings();
    const model = s.model ?? DEFAULT_MODEL;
    const inst = async () => { try { return { ok: true as const, i: await findInstance(s.instanceId!) }; } catch (e) { return { ok: false as const, e: e as Error }; } };
    if (s.phase === "loading" || s.phase === "stopping") {
      const r = await inst();
      if (!r.ok) { if (s.message !== r.e.message) await save({ ...s, message: r.e.message }); return; }
      const i = r.i;
      if (!i) { await clear(); return; } // Vast no longer knows it (destroyed elsewhere)
      if ((!s.down && i.down) || (!s.gpu && i.gpu) || (!s.machineId && i.machineId)) { s.machineId ||= i.machineId; s.down ||= i.down || undefined; s.gpu ||= i.gpu || undefined; s.gpuRamGb ||= i.gpuRamGb || undefined; await save(s); }
      if (s.phase === "loading" && s.resumeAt && !s.waitGpu && i.intended === "stopped" && now - s.resumeAt > GPU_RETRY_MS) s.waitGpu = { since: s.resumeAt, tries: 1, lastTry: 0, msg: "Vast.ai has not started it." };
      if (s.phase === "loading" && s.waitGpu) {
        if (i.actual === "running" || i.intended === "running") { await save({ ...s, waitGpu: undefined, resumeAt: now }); return; }
        if (now - s.waitGpu.lastTry < GPU_RETRY_MS) { await save(s); return; }
        try { await setState(s.instanceId!, "running"); await save({ ...s, waitGpu: undefined, resumeAt: now }); }
        catch (e) { await save({ ...s, waitGpu: { ...s.waitGpu, tries: s.waitGpu.tries + 1, lastTry: now, msg: e instanceof VastError && e.code === GPU_TAKEN ? e.message : `${s.waitGpu.msg} (last try: ${(e as Error).message})` } }); }
        return;
      }
      if (s.phase === "stopping") {
        if (i.cur === "stopped" || i.actual === "exited" || i.actual === "stopped") await save({ ...s, phase: "stopped", stoppedAt: now, storageDph: i.storageDph || s.storageDph, diskGb: i.diskGb || s.diskGb, runningSince: undefined, baseUrl: undefined, message: undefined });
        return;
      }
      if (i.actual === "running" && i.ip && i.port) await save({ ...s, phase: "starting", runningSince: i.startedAt || now, dph: i.dph || s.dph, storageDph: i.storageDph || s.storageDph, diskGb: i.diskGb || s.diskGb, baseUrl: `https://${i.ip}:${i.port}/v1`, message: undefined, probedAt: undefined });
      else if (["exited", "unknown", "offline"].includes(i.actual) && !s.resumeAt) await save({ ...s, phase: "error", message: `The machine could not start (${i.actual}${i.message ? ": " + i.message : ""}). Destroy it and pick another.` });
      // a new rental that Vast itself gave up on: its host could not start the container (e.g. "address already in use"); Vast never retries
      else if (i.intended === "stopped" && !s.resumeAt && now - (s.rentedAt ?? now) > GPU_RETRY_MS) await replaceStuck(s, `Vast.ai could not start the machine${i.message ? ": " + i.message : ""}.`);
      else if (now - (s.rentedAt ?? now) > LOADING_GIVE_UP_MS && !s.resumeAt) await save({ ...s, phase: "error", message: "The machine took too long to start. Destroy it and pick another." });
      else if ((i.message || undefined) !== (s.message || undefined)) await save({ ...s, message: i.message || undefined });
      return;
    }
    if (s.phase === "starting") {
      if (now - (s.probedAt ?? 0) < PROBE_EVERY_MS) return;
      s.probedAt = now;
      const p = await probe(s.baseUrl!, s.apiKey!, model, s.tlsCert, s.precision);
      const cur = await loadState();
      if (cur.phase !== "starting" || cur.instanceId !== s.instanceId) return; // stopped or replaced meanwhile
      if (p.ok) {
        if (s.machineId && s.rentedAt && !s.resumeAt) { try { saveMachine({ id: s.machineId, readySec: Math.round((now - s.rentedAt) / 1000) }); } catch { /* not writable */ } }
        await save({ ...cur, probedAt: now, phase: "ready", lastUsedAt: now, message: undefined, healthFails: undefined });
      } else if (now - (s.runningSince ?? now) > MODELS[model].giveUpMin * 60000) await save({ ...cur, phase: "error", message: `${MODELS[model].label} did not come up on the machine in ${MODELS[model].giveUpMin} minutes. ${p.message ?? ""} Destroy it and pick another.` });
      else await save({ ...cur, probedAt: now, message: p.message });
      return;
    }
    if (s.phase === "ready") {
      if (settings.idleMin > 0 && now - (s.lastUsedAt ?? s.runningSince ?? now) > settings.idleMin * 60000) {
        await stop().catch(() => {});
        const cur = await loadState();
        if (cur.phase === "stopping") await save({ ...cur, message: `Stopped after ${settings.idleMin} minutes without an agent request.` });
        return;
      }
      if (now - (s.polledAt ?? 0) < STEADY_POLL_MS) return;
      s.polledAt = now;
      const r = await inst();
      if (!r.ok) { await save(s); return; }
      if (!r.i) { await clear(); return; }
      if (r.i.actual !== "running") { await save({ ...s, phase: r.i.cur === "stopped" ? "stopped" : "error", stoppedAt: r.i.cur === "stopped" ? now : undefined, baseUrl: undefined, message: "The machine is no longer running." }); return; }
      s.dph = r.i.dph || s.dph; s.gpu ||= r.i.gpu || undefined; s.gpuRamGb ||= r.i.gpuRamGb || undefined; s.down ||= r.i.down || undefined; s.storageDph = r.i.storageDph || s.storageDph;
      // vLLM itself: a machine that runs but whose vLLM died answers nothing; the key-proxy already falls back per request, the card says why
      let healthy = false;
      try { healthy = (await gpuFetch(`${s.baseUrl!.replace(/\/v1\/?$/, "")}/health`, { timeoutMs: 10000 }, s.tlsCert)).ok; } catch { /* not healthy */ }
      s.healthFails = healthy ? undefined : (s.healthFails ?? 0) + 1;
      s.message = (s.healthFails ?? 0) >= HEALTH_FAILS ? `vLLM on the machine does not answer: the agents use ${cloudText()} until it does. Stop and start the GPU, or destroy it and pick another.` : undefined;
      await save(s);
    }
  } finally { g.__llmGpuBusy = false; }
}

// ------------------------------------------------------------------ the key-proxy

const SOURCE = `${process.env.HOSTNAME || "ai-hub"}:${process.pid}`;
/** Why the GPU is wanted but not used, in words for the bar. */
function whyNot(s: LlmGpuState): string {
  switch (s.phase) {
    case "renting": return "the GPU machine is being rented";
    case "loading": return s.waitGpu ? "the GPU of the stopped machine is rented by someone else (asking again every minute)" : s.resumeAt ? "the GPU machine is starting again" : "the GPU machine is starting and downloading vLLM";
    case "starting": return s.message ? s.message.replace(/\.\.\.$/, "").replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) : "the model is loading on the GPU";
    case "error": return `the GPU failed: ${s.message ?? "unknown error"}`;
    default: return "the GPU is not ready";
  }
}
/** The route the key-proxy is told: wanted while the GPU is started and automatic use is on; the GPU itself only while it is ready and healthy. */
export function routeFor(s: LlmGpuState, settings: LlmGpuSettings): { want: boolean; gpu: { baseUrl: string; apiKey: string; ca: string; model: string; machine?: number; card?: string } | null; why?: string; label: string } {
  const want = settings.autoUse && WANT_PHASES.includes(s.phase);
  const ready = want && s.phase === "ready" && !!s.baseUrl && !!s.apiKey && !!s.tlsCert && (s.healthFails ?? 0) < HEALTH_FAILS;
  const model = s.model ?? settings.model;
  return {
    want, label: modelLabel(model),
    gpu: ready ? { baseUrl: s.baseUrl!, apiKey: s.apiKey!, ca: s.tlsCert!, model: MODELS[model].served, machine: s.machineId, card: s.gpu } : null,
    why: want && !ready ? (s.phase === "ready" ? "vLLM on the GPU machine does not answer" : whyNot(s)) : undefined,
  };
}
/**
 * Tells the key-proxy where to send (every loop turn while the GPU is wanted, also when nothing changed: the proxy forgets a route that is not repeated;
 * once more when it no longer is) and takes back what it did: the idle clock (the last request the GPU answered) and the tokens/second lines (while gathering).
 */
export async function syncProxy(): Promise<void> {
  const [s, settings] = await Promise.all([loadState(), loadSettings()]);
  const r = routeFor(s, settings);
  const v = seen();
  if (!r.want && !v.pushedWant && Date.now() - v.at < 60000) return; // nothing wanted, nothing to take back: once a minute is enough
  v.tried = Date.now();
  const st = await pushRoute({ ...r, from: SOURCE, after: v.statsSeq ?? "" });
  if (!st) { v.st = null; return; }
  v.at = Date.now(); v.st = st; v.pushedWant = r.want;
  // the idle clock: the last request the GPU answered (saved at most every 30 s)
  if (s.phase === "ready" && st.lastGpuAt > (s.lastUsedAt ?? 0) + 30000) { const cur = await loadState(); if (cur.phase === "ready") { cur.lastUsedAt = st.lastGpuAt; await save(cur); } }
  // tokens/second: every timed request once (the proxy's boot id and the last sequence number seen; a restarted proxy starts again at 1)
  const mark = v.statsSeq?.split(":") ?? [];
  const from = mark[0] === st.boot ? Number(mark[1]) || 0 : 0;
  if (settings.gatherStats) {
    for (const c of st.calls) {
      if (c.seq <= from || !c.ok || !(c.completion > 0) || !(c.genMs > 0)) continue;
      try { record({ t: c.t, target: c.target, machine: c.machine, gpu: c.card, model: c.model, completion: c.completion, prompt: c.prompt, ttftMs: c.ttftMs, ms: c.ms, genMs: c.genMs }); } catch { /* not writable */ }
    }
  }
  v.statsSeq = `${st.boot}:${st.seq}`;
}

/** The loop of the hub server (started by instrumentation.ts, and by any status read): one step, then the key-proxy, every few seconds. */
export function ensureLoop(): void {
  if (g.__llmGpuLoop || process.env.AI_HUB_GPU_NO_LOOP) return;
  g.__llmGpuLoop = setInterval(() => { void tick().catch(() => {}).then(() => syncProxy()).catch(() => {}); }, Number(process.env.AI_HUB_GPU_TICK_MS || 4000));
  g.__llmGpuLoop.unref?.();
}

/** The machines used before for the agents: for the chooser (what they really took to get ready, or that they failed). */
export const usedMachines = () => { try { return loadMachines(); } catch { return {}; } };
