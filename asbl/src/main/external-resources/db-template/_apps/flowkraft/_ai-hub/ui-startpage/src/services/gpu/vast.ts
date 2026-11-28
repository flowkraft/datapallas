/* eslint-disable @typescript-eslint/no-explicit-any -- Vast.ai's API answers untyped JSON */
import { hubProxyAccess, vastConnected } from "../letta-code/aiProviders";

/*
 * The Vast.ai REST API (https://docs.vast.ai/api-reference/introduction), the few calls the own GPUs need (Own GPUs in AI Providers: the agents'
 * model GPU, llmGpu.ts, and the Whisper GPU, whisperGpu.ts): search offers, rent one, read instances, stop / start / destroy one. Server side only, and
 * never with the Vast.ai key: every call goes through the key-proxy's `vast` service with the hub's own token, and the proxy puts the key on
 * (aiProviders.ts writeVastService). KEY_PROXY_URL points the calls somewhere else (the tests use a stub).
 */
export const vastConfigured = () => vastConnected();

export class VastError extends Error {
  /** `code`: Vast's own error word when it gives one (e.g. "resources_unavailable") */
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function call<T = any>(method: string, path: string, body?: unknown, ver = "v0"): Promise<T> {
  const p = vastConfigured() ? hubProxyAccess() : null;
  if (!p) throw new VastError(0, "The Vast.ai account is not connected (AI Providers, Accounts).");
  let res: Response;
  try {
    res = await fetch(`${p.url}/vast/${ver}${path}`, { method, headers: { authorization: `Bearer ${p.token}`, "content-type": "application/json", accept: "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  } catch (e) { throw new VastError(0, `Vast.ai did not answer (${String((e as Error).message || e).slice(0, 80)}).`); }
  const text = await res.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON: the text is used in the message */ }
  // Vast retires its v0 routes one by one and says so (GET /instances/ answers 410 since 2026-10)
  if (res.status === 410 && ver === "v0" && /\/api\/v1\//.test(String(json.msg || json.error || text))) return call<T>(method, path, body, "v1");
  if (!res.ok) {
    const why = String(json.msg || json.error?.message || json.error || json.detail || text || res.statusText).slice(0, 160);
    if (res.headers.get("x-refused-by") === "key-proxy") throw new VastError(res.status, `The key-proxy refused the call: ${why}`);
    if (res.status === 429 && json.error === "search_quota_exceeded") { // not "wait a few seconds": the day's search rows are used up
      const h = Number(json.retry_after) / 3600;
      throw new VastError(429, `Vast.ai's daily search limit is used up${h > 0 ? `; searching works again in about ${h < 1.5 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.round(h)} h`}` : ""}. A stopped machine can still be started and a running one is not affected.`);
    }
    throw new VastError(res.status, res.status === 429 ? "Vast.ai says: too many requests, wait a few seconds." : `Vast.ai answered ${res.status}: ${why}`);
  }
  // Vast refuses some actions with HTTP 200 and { success: false } (starting a stopped machine whose GPU someone else rents: "resources_unavailable",
  // the machine stays stopped). That is a refusal, never a success.
  if (json && json.success === false) throw new VastError(200, `Vast.ai says: ${String(json.msg || json.error || "refused").slice(0, 160)}`, typeof json.error === "string" ? json.error : undefined);
  return json as T;
}

/** The account behind the key (AI Providers' Test): its credit. */
export async function vastAccount(): Promise<{ credit: number | null }> {
  const j = await call<any>("GET", "/users/current/");
  const c = Number(j?.credit ?? j?.balance);
  return { credit: Number.isFinite(c) ? c : null };
}

/** "secure" = a datacenter Vast vetted (hosting_type 1), "community" = a verified private host (hosting_type 0). */
export type Hosting = "secure" | "community";
/** How well a machine suits the job: an ESTIMATE from the card's generation and memory, not a measurement ("" = not rated). */
export type Fit = "fast" | "good" | "ok" | "poor" | "";
export type Offer = {
  id: number; dph: number; geolocation: string; country: string; europe: boolean; reliability: number; down: number; up: number;
  storageCost: number; power?: number; durationDays: number; gpuRamGb: number; diskGb: number; gpu: string; fit: Fit; machineId?: number; hosting?: Hosting;
  /** speeds measured on this very machine (llm: tokens per second), from the stats */
  stats?: { model: string; wps: number; n: number }[];
  /** a machine used before: how long its last fresh rental took to get ready, or that it failed */
  used?: { readySec?: number; failed?: { at: number; why: string } };
  /** from scratch: the image and the model divided by the download speed Vast advertises */
  dlSec?: number | null;
};

/** Whisper (the Whisper GPU): the card's generation and memory. */
const FIT: [RegExp, Fit][] = [
  [/laptop/i, "ok"],
  [/^(GTX 10|GTX TITAN|Titan Xp|Quadro P|Tesla P40|CMP)/i, "poor"],
  [/^(RTX (5090|5080|5070 Ti|4090|4080|4070S Ti|4070 Ti|3090|3080|A5000|A6000|6000Ada|5000Ada|5880Ada|4500Ada|PRO)|L40|A100|H100|H200)/i, "fast"],
  [/^(RTX (3060|3070|4060|4070|5060|5070|A4000|4000Ada|2080 Ti)|Tesla (V100|P100)|Titan (V|RTX)|L4$)/i, "good"],
  [/^(GTX 16|Q RTX|RTX (2060|2070|2080)|RTX A2000)/i, "ok"],
];
export function fitOf(name: string, ramGb: number): Fit {
  let f: Fit = "";
  for (const [re, t] of FIT) if (re.test(name)) { f = t; break; }
  if (f && ramGb < 6) return "poor";
  if ((f === "fast" || f === "good") && ramGb < 8) return "ok";
  return f;
}
/**
 * One of the agents' models (llmGpu.ts MODELS): answering is limited by how fast the card reads its memory (every token reads all the weights), and FP8
 * runs natively only on Hopper (H100, H200) and Blackwell cards. "<model>:<precision>" for a precision other than the model's default.
 */
const BLACKWELL = /RTX 50[5-9]0\b|RTX PRO|B200|B300|GB200|GB300|6000D/i; // RTX 5050 to 5090, not the older "RTX 5000Ada"
const LLM_FIT: Record<string, [RegExp, Fit][]> = {
  "qwen3.8-27b": [[/Max-Q|6000D|A100|A800/i, "ok"], [/H100 SXM|H200|B200|B300|GH200/i, "fast"], [/RTX PRO 6000|H100/i, "good"]],
  "qwen3.8-27b:bf16": [[/H200|B200|B300|GH200/i, "fast"], [/H100 SXM/i, "good"], [/RTX PRO 6000|H100|A100|A800|6000D/i, "ok"]],
  "qwen3.8-27b:nvfp4": [[/B200|B300|GB200/i, "fast"], [/Max-Q/i, "ok"], [/RTX PRO 6000|RTX 5090/i, "good"], [BLACKWELL, "ok"]],
  "qwen3.8-27b:int4": [[/H100 SXM|H200|B200|B300|GH200/i, "fast"], [/Max-Q|6000D|A100|A800/i, "ok"], [/RTX PRO 6000|H100|RTX 5090/i, "good"], [/L40|A6000|A40|Ada|RTX PRO|RTX 40\d0|RTX 50[5-9]0\b/i, "ok"]],
  "deepseek-v4.1-flash": [[/B200|B300|H200/i, "fast"], [/H100 SXM/i, "good"], [/RTX PRO 6000|H100/i, "ok"]],
};
export function fitLlm(model: string, name: string, precision?: string): Fit {
  for (const [re, f] of LLM_FIT[`${model}:${precision}`] ?? LLM_FIT[model] ?? []) if (re.test(name)) return f;
  return "poor";
}
export const isBlackwell = (name: string) => BLACKWELL.test(name);

/** Raw compute power of a card as a factor of a GTX 1660 (FP32 TFLOPS from the makers' sheets, rounded): a rough guide only. */
const TFLOPS: Record<string, number> = {
  "GTX 1660": 5.0, "RTX 2080 Ti": 13.4, "Tesla V100": 14.1, "RTX 3060": 12.7, "RTX 3070": 20.3, "RTX 3080": 29.8, "RTX 3090": 35.6, "RTX 4060 Ti": 22.1, "RTX 4070": 29.1,
  "RTX 4080": 48.7, "RTX 4090": 82.6, "RTX 5070": 30.9, "RTX 5080": 56.3, "RTX 5090": 104.8, "RTX A4000": 19.2, "RTX A5000": 27.8, "RTX A6000": 38.7, "RTX 4000Ada": 26.7,
  "RTX 6000Ada": 91.1, "L4": 30.3, "L40": 90.5, "L40S": 91.6, "A10": 31.2, "A40": 37.4, "A100 PCIE": 19.5, "A100 SXM4": 19.5, "H100 PCIE": 51.2, "H100 SXM": 66.9, "H100 NVL": 60,
  "H200": 66.9, "B200": 80, "RTX PRO 6000": 125, "Tesla T4": 8.1,
};
export function powerOf(name: string): number | undefined {
  const t = TFLOPS[name];
  return t ? Math.round((t / 5.0) * 10) / 10 : undefined;
}

const EUROPE = new Set("AL AD AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA".split(" "));
export const isEurope = (country: string) => EUROPE.has(country.toUpperCase());
/** "Estonia, EE" -> "EE" ("" when the text has no two-letter country at its end). */
export const countryOf = (geolocation: string): string => { const m = /([A-Za-z]{2})\s*$/.exec(String(geolocation || "").trim()); return m ? m[1].toUpperCase() : ""; };

export function toOffer(o: any): Offer {
  const country = countryOf(o.geolocation), ram = Math.round(Number(o.gpu_ram ?? 0) / 1024), gpu = String(o.gpu_name ?? "");
  return {
    id: Number(o.id), dph: Number(o.dph_total), geolocation: String(o.geolocation ?? ""), country, europe: EUROPE.has(country),
    reliability: Number(o.reliability ?? o.reliability2 ?? 0), down: Math.round(Number(o.inet_down ?? 0)), up: Math.round(Number(o.inet_up ?? 0)),
    storageCost: Number(o.storage_cost ?? 0), power: powerOf(gpu), durationDays: Math.round((Number(o.duration ?? 0) / 86400) * 10) / 10, gpuRamGb: ram,
    diskGb: Math.round(Number(o.disk_space ?? 0)), gpu, fit: fitOf(gpu, ram), machineId: o.machine_id === undefined ? undefined : Number(o.machine_id),
    hosting: Number(o.hosting_type) === 1 ? "secure" : "community",
  };
}

/**
 * What a rental is for decides which machines are offered: one entry per purpose (price cap, memory, number of cards), shared by the search, the
 * chooser and the routes.
 *   whisper: one card of 6 GB or more, at most 50 cents an hour.
 *   llm-qwen3.8-27b: one card of 80 GB or more (8-bit weights 31 GB + the context of a long prompt), at most $3 an hour.
 *   llm-qwen3.8-27b-4bit: the same model in 4 bits (about 20 GB): one card of 32 GB or more, at most $3 an hour.
 *   llm-deepseek-v4.1-flash: eight cards of 80 GB or more (the weights alone are about 510 GB), at most $40 an hour.
 * The vLLM image (llmGpu.ts VLLM_IMAGE) is built with CUDA 13.0: only hosts whose driver offers it.
 */
export type Profile = { maxDph: number; minRamGb: number; numGpus: number; rated: boolean; llm?: string; diskGb?: number; minCuda?: number };
export const PROFILES: Record<string, Profile> = {
  whisper: { maxDph: 0.5, minRamGb: 6, numGpus: 1, rated: true },
  "llm-qwen3.8-27b": { maxDph: 3, minRamGb: 80, numGpus: 1, rated: true, llm: "qwen3.8-27b", diskGb: 100, minCuda: 13.0 },
  "llm-qwen3.8-27b-4bit": { maxDph: 3, minRamGb: 32, numGpus: 1, rated: true, llm: "qwen3.8-27b", diskGb: 100, minCuda: 13.0 },
  "llm-deepseek-v4.1-flash": { maxDph: 40, minRamGb: 80, numGpus: 8, rated: true, llm: "deepseek-v4.1-flash", diskGb: 800, minCuda: 13.0 },
};
export const profileOf = (name: unknown): Profile => PROFILES[String(name ?? "")] ?? PROFILES.whisper;

/*
 * A new rental Vast could not start (its host failed the container and Vast never tries again) is destroyed and replaced by itself, at most
 * AUTO_REPLACE_MAX times for one start: the next best machine of a fresh search, never one tried for this start, in the same part of the world
 * (Europe or not), at most half again its price and rated no lower; the same card first, then the cheapest.
 */
export const AUTO_REPLACE_MAX = 3;
const FIT_RANK: Record<Fit, number> = { "": 0, poor: 1, ok: 2, good: 3, fast: 4 };
export const fitFor = (pr: Profile, gpu: string, ramGb: number, precision?: string): Fit => (!pr.rated || !gpu ? "" : pr.llm ? fitLlm(pr.llm, gpu, precision) : fitOf(gpu, ramGb));
/** what says "this machine was tried": its machine id, else the offer id */
export const triedKey = (o: { id?: number; machineId?: number } | undefined): string => (o?.machineId ? `m${o.machineId}` : `o${o?.id ?? 0}`);
export function nextOffer(offers: Offer[], was: { gpu?: string; gpuRamGb?: number; country?: string; dph: number }, pr: Profile, tried: string[], precision?: string): Offer | undefined {
  const eu = isEurope(was.country || ""), floor = FIT_RANK[fitFor(pr, was.gpu || "", was.gpuRamGb || 0, precision)];
  const ok = offers.filter((o) => o.id > 0 && !tried.includes(triedKey(o)) && o.europe === eu && o.dph <= was.dph * 1.5 && FIT_RANK[o.fit] >= floor);
  return ok.find((o) => o.gpu === was.gpu) ?? ok[0]; // the search is cheapest first
}
/** "RTX 3090 in Poland, PL at $0.21/h" */
export const offerPlace = (o: { gpu?: string; geolocation?: string; country?: string; dph?: number }): string =>
  `${o.gpu || "the machine"}${o.geolocation || o.country ? ` in ${o.geolocation || o.country}` : ""}${o.dph ? ` at $${o.dph.toFixed(2)}/h` : ""}`;

/** The CUDA a Whisper image needs at least (a host whose driver offers less leaves the card unusable). */
export const MIN_CUDA = 12.6;
/**
 * The disk reserved on a Whisper machine, GB (Vast bills the reserved size, also while the machine is stopped): the unpacked server image is
 * 5.6 GB, the two models 4.7 GB, a download needs room for its temporary files.
 */
export const DISK_GB = 20;

/** The Whisper server (Speaches: faster-whisper behind an OpenAI-compatible /v1/audio/transcriptions); VAST_WHISPER_IMAGE points elsewhere. */
export const WHISPER_IMAGE = process.env.VAST_WHISPER_IMAGE || "ghcr.io/speaches-ai/speaches:latest-cuda";
/** The download of a new Whisper machine, GB: the image, then the chosen model (whisperGpu.ts MODELS). */
export const WHISPER_IMAGE_GB = 2.9;
export const WHISPER_MODEL_GB: Record<string, number> = { turbo: 1.6, "large-v3": 3.1 };
/** From scratch: the image and the model divided by the download speed Vast advertises for the machine (null when it is not known). */
export function whisperDownloadSec(downMbps: number, model: string): number | null {
  if (!(downMbps > 0)) return null;
  return Math.round(((WHISPER_IMAGE_GB + (WHISPER_MODEL_GB[model] ?? WHISPER_MODEL_GB.turbo)) * 8000) / downMbps);
}

/** Every machine of the profile that can be rented now, all card types mixed, cheapest first. */
export async function searchOffers(o: { minReliability?: number; diskGb?: number; profile?: Profile; precision?: string } = {}): Promise<Offer[]> {
  const pr = o.profile ?? PROFILES.whisper;
  const body = (type: string) => ({
    limit: 1000, type, verified: { eq: true }, rentable: { eq: true }, rented: { eq: false }, num_gpus: { eq: pr.numGpus }, gpu_ram: { gte: pr.minRamGb * 1024 - 244 },
    dph_total: { lte: pr.maxDph }, reliability: { gte: o.minReliability ?? 0.97 }, order: [["dph_total", "asc"]], allocated_storage: o.diskGb ?? pr.diskGb ?? DISK_GB,
  });
  let out: any;
  try { out = await call("POST", "/bundles/", body("ondemand")); }
  catch (e) { if (e instanceof VastError && e.status === 400) out = await call("POST", "/bundles/", body("on-demand")); else throw e; } // the docs spell the type both ways
  // the CUDA is checked here: Vast's own cuda_max_good filter drops machines that report enough
  const offers: any[] = (Array.isArray(out?.offers) ? out.offers : []).filter((x: any) => Number(x.cuda_max_good) >= (pr.minCuda ?? MIN_CUDA));
  return offers.map(toOffer).filter((x) => x.id && x.dph > 0 && x.dph <= pr.maxDph)
    .map((x) => (!pr.rated ? { ...x, fit: "" as const } : pr.llm ? { ...x, fit: fitLlm(pr.llm, x.gpu, o.precision) } : x)).sort((a, b) => a.dph - b.dph);
}

const PORT = 8000;
/**
 * Rents one offer for an image whose own entrypoint must not run our command (vLLM's image starts `vllm serve` itself): Vast's ssh launch mode
 * replaces the entrypoint with its own start-up, which runs `onstart` at every start (also after a stop). `env` reaches the onstart script; port
 * 8000 is published.
 */
export async function rentScript(offerId: number, o: { image: string; onstart: string; env: Record<string, string>; diskGb: number; label: string }): Promise<number> {
  if (o.onstart.length > 4000) throw new VastError(0, "The start script is too long for Vast.ai (4000 characters at most).");
  const flags = [`-p ${PORT}:${PORT}`, ...Object.entries(o.env).map(([k, v]) => `-e ${k}=${v}`)].join(" ");
  const body = (env: unknown) => ({ image: o.image, disk: o.diskGb, runtype: "ssh", onstart: o.onstart, label: o.label, cancel_unavail: true, target_state: "running", env });
  let out: any;
  try { out = await call("PUT", `/asks/${offerId}/`, body(flags)); }
  catch (e) { if (e instanceof VastError && e.status === 400) out = await call("PUT", `/asks/${offerId}/`, body({ [`-p ${PORT}:${PORT}`]: "1", ...o.env })); else throw e; } // the env may be a string or an object
  const id = Number(out?.new_contract ?? out?.id);
  if (!id) throw new VastError(0, "Vast.ai did not say which instance it made.");
  return id;
}

/**
 * Rents one offer for the Whisper server, served over HTTPS with `tls` (made by the hub for this rental): the image's own command is replaced by
 * one that writes the certificate from the environment to files and starts the server with it. `apiKey` is the key the server asks for.
 * WHISPER__INFERENCE_DEVICE=cuda: with "auto" the server falls back to the CPU without a word when the card cannot be used, and a CPU machine
 * is useless (about 50 s per second of audio); with "cuda" a broken host fails at once and says why.
 */
export async function rentWhisper(offerId: number, o: { apiKey: string; tls: { cert: string; key: string }; diskGb?: number }): Promise<number> {
  const b64 = (x: string) => Buffer.from(x, "utf8").toString("base64");
  const env: Record<string, string> = { API_KEY: o.apiKey, TLS_CERT: b64(o.tls.cert), TLS_KEY: b64(o.tls.key), WHISPER__INFERENCE_DEVICE: "cuda" };
  const args = ["bash", "-c", `umask 077; mkdir -p /tmp/tls; printf %s "$TLS_CERT" | base64 -d > /tmp/tls/c.pem; printf %s "$TLS_KEY" | base64 -d > /tmp/tls/k.pem; `
    + `exec uvicorn --factory speaches.main:create_app --host 0.0.0.0 --port ${PORT} --ssl-certfile /tmp/tls/c.pem --ssl-keyfile /tmp/tls/k.pem`];
  const flags = [`-p ${PORT}:${PORT}`, ...Object.entries(env).map(([k, v]) => `-e ${k}=${v}`)].join(" ");
  const body = (e: unknown) => ({ image: WHISPER_IMAGE, disk: o.diskGb ?? DISK_GB, runtype: "args", args, label: "ai-hub-whisper", cancel_unavail: true, target_state: "running", env: e });
  let out: any;
  try { out = await call("PUT", `/asks/${offerId}/`, body(flags)); }
  catch (e) { if (e instanceof VastError && e.status === 400) out = await call("PUT", `/asks/${offerId}/`, body({ [`-p ${PORT}:${PORT}`]: "1", ...env })); else throw e; } // the env may be a string or an object
  const id = Number(out?.new_contract ?? out?.id);
  if (!id) throw new VastError(0, "Vast.ai did not say which instance it made.");
  return id;
}

/** Vast's status line while the image is pulled is Docker's progress, one line per layer: dropped; real messages (errors) stay. */
export const vastMessage = (raw: unknown): string =>
  String(raw ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !/^[0-9a-f]{12}: (Pulling fs layer|Waiting|Downloading|Verifying Checksum|Download complete|Extracting|Pull complete|Already exists)/.test(l)).join(" ").replace(/\s*\([0-9a-f]{64}\)/g, "").slice(0, 300);

export type Instance = {
  id: number; actual: string; intended: string; cur: string; ip: string; port: number; dph: number; startedAt: number; message: string; label: string;
  down: number; machineId?: number; gpu: string; gpuRamGb: number;
  /** Vast's status as it is, every line (a layer's progress too): what tells a stuck download from a slow one (whisperGpu.ts stallMs) */
  raw: string;
  /** what the reserved disk costs per hour (it bills while the machine is stopped too) and how big it is */
  storageDph: number; diskGb: number;
};
export function toInstance(i: any): Instance {
  const map = i.ports?.[`${PORT}/tcp`]?.[0];
  return {
    id: Number(i.id), actual: String(i.actual_status ?? ""), intended: String(i.intended_status ?? ""), cur: String(i.cur_state ?? ""),
    ip: String(i.public_ipaddr ?? "").trim(), port: map ? Number(map.HostPort) : 0, dph: Number(i.dph_total ?? 0), startedAt: Number(i.start_date ?? 0) * 1000,
    message: vastMessage(i.status_msg), raw: String(i.status_msg ?? "").replace(/\s*\([0-9a-f]{64}\)/g, "").trim().slice(-2000), label: String(i.label ?? ""), machineId: Number(i.machine_id) || undefined,
    down: Math.round(Number(i.inet_down ?? 0)), gpu: String(i.gpu_name ?? ""), gpuRamGb: Math.round(Number(i.gpu_ram ?? 0) / 1024), storageDph: Number(i.storage_total_cost ?? 0), diskGb: Number(i.disk_space ?? 0),
  };
}
/** The instance with this id, or undefined when Vast does not know it (any more). */
export async function findInstance(id: number): Promise<Instance | undefined> {
  const out = await call<any>("GET", "/instances/", undefined, "v1");
  const list: any[] = Array.isArray(out?.instances) ? out.instances : out?.instances ? [out.instances] : [];
  const hit = list.find((i) => Number(i.id) === id);
  return hit ? toInstance(hit) : undefined;
}
export async function setState(id: number, state: "running" | "stopped"): Promise<void> { await call("PUT", `/instances/${id}/`, { state }); }
export async function destroy(id: number): Promise<void> { await call("DELETE", `/instances/${id}/`); }
export const instancePort = PORT;
