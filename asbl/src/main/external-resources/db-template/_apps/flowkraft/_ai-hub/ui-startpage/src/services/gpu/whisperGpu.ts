import { randomBytes } from "node:crypto";
import { getConfig, setConfig } from "../../../lib/db";
import { AUTO_REPLACE_MAX, destroy, findInstance, nextOffer, offerPlace, PROFILES, rentWhisper, searchOffers, setState, triedKey, vastConfigured, VastError, whisperDownloadSec, type Offer } from "./vast";
import { gpuFetch, makeCert, multipart } from "./tls";
import { aggregateWhisper, loadMachines, machineKey, saveMachine, type ModelStat } from "./stats";

/*
 * The own GPU Whisper (Own GPUs in AI Providers, off until the person starts it): one machine rented on Vast.ai (the person chooses it) that runs
 * faster-whisper behind an OpenAI-compatible /v1/audio/transcriptions (the Speaches image). While it is READY (and "Use it automatically" is on)
 * the voice worker is told to try it first, with the hints (/api/voice/worker/hints, endpointForWorker); the speech to text model on the account
 * (OpenRouter, the Speech to Text tab) stays behind it, for every utterance the GPU does not answer. Stopped, off or broken: nothing changes.
 *
 *   off -> renting -> loading (the machine starts, the image downloads) -> starting (the model is installed on the machine, a silent test sound) -> ready
 *   ready -> stopping -> stopped (disk kept, its storage still billed) -> loading -> ... ;  anything -> off by destroy (no charges)
 *
 * The state and the settings live in the hub's SQLite (config: gpu.whisper.state, gpu.whisper.settings); ONE loop in the hub server moves the state
 * forward (instrumentation.ts), because Vast.ai limits how often it is asked. Every Vast.ai call goes through the key-proxy's `vast` service
 * (vast.ts). Encryption: the server on the machine serves HTTPS with a certificate the hub made for this rental (tls.ts); the hub and the voice
 * worker trust only that certificate.
 */
export type Phase = "off" | "renting" | "loading" | "starting" | "ready" | "stopping" | "stopped" | "error";
export type WhisperModel = "turbo" | "large-v3";
export const MODELS: Record<WhisperModel, { id: string; label: string; size: string }> = {
  turbo: { id: "deepdml/faster-whisper-large-v3-turbo-ct2", label: "large-v3 turbo", size: "1.6 GB" },
  "large-v3": { id: "Systran/faster-whisper-large-v3", label: "large-v3", size: "3.1 GB" },
};
const modelOf = (id?: string) => Object.values(MODELS).find((m) => m.id === id);
/**
 * idleMin: stop after this many minutes without a call (0 = never). destroyMin: destroy a STOPPED machine after this many minutes (0 = never; its
 * reserved disk bills until then). opusKbps: the bitrate of the Opus audio the voice worker sends to the GPU (0 = the WAV, uncompressed).
 */
export type WhisperGpuSettings = { autoUse: boolean; gatherStats: boolean; idleMin: number; destroyMin: number; model: WhisperModel; opusKbps: number };
const DEFAULTS: WhisperGpuSettings = { autoUse: true, gatherStats: false, idleMin: 30, destroyMin: 720, model: "turbo", opusKbps: 64 };

type OfferInfo = { id: number; country: string; geolocation: string; dph: number; reliability: number; down?: number; up?: number; gpu?: string; gpuRamGb?: number; machineId?: number };
export type WhisperGpuState = {
  phase: Phase; instanceId?: number; apiKey?: string; offer?: OfferInfo; model?: string; rentedAt?: number; runningSince?: number; resumeAt?: number;
  baseUrl?: string; tlsCert?: string; stoppedAt?: number; down?: number; gpu?: string; gpuRamGb?: number; storageDph?: number; diskGb?: number; modelReady?: boolean;
  lastUsedAt?: number; message?: string; dph?: number; lastCost?: number; polledAt?: number; probedAt?: number; probeFails?: number; switchTriedAt?: number; machineId?: number; changedAt?: number;
  /** Start GPU on a stopped machine whose GPU someone else rents: Vast refuses (resources_unavailable) and the loop asks again every minute until it is free. */
  waitGpu?: { since: number; tries: number; lastTry: number; msg: string };
  /** this rental replaced, by itself, machines Vast could not start (replaceStuck): how many, which (vast.ts triedKey), and what the card says */
  auto?: { tries: number; tried: string[]; note: string };
  /** while it loads: everything Vast says about it, and when that last changed (a download that stopped moving is replaced: stallMs) */
  vastSig?: string; vastSigAt?: number;
};

const STATE_KEY = "gpu.whisper.state", SETTINGS_KEY = "gpu.whisper.settings";
const OFF: WhisperGpuState = { phase: "off" };
const readJson = <T,>(key: string): Partial<T> => { try { const raw = getConfig(key); const j = raw ? JSON.parse(raw) : {}; return j && typeof j === "object" ? j : {}; } catch { return {}; } };

export async function loadState(): Promise<WhisperGpuState> { return { ...OFF, ...readJson<WhisperGpuState>(STATE_KEY) }; }
async function save(s: WhisperGpuState): Promise<void> {
  const prev = await loadState();
  if (s.phase !== "loading") s.vastSig = s.vastSigAt = undefined;
  s.changedAt = Date.now();
  setConfig(STATE_KEY, JSON.stringify(s), "The Whisper GPU on Vast.ai: its state (Own GPUs)");
  // a fresh rental that fails while it loads or starts is remembered against the machine: the chooser says so
  const machine = s.machineId ?? prev.machineId;
  if (s.phase === "error" && ["loading", "starting"].includes(prev.phase) && !prev.resumeAt && machine) { try { saveMachine({ id: machine, failed: { at: Date.now(), why: s.message ?? "GPU problem" } }, "whisper"); } catch { /* not writable */ } }
}
async function clear(): Promise<void> { setConfig(STATE_KEY, "{}", "The Whisper GPU on Vast.ai: its state (Own GPUs)"); }

export async function loadSettings(): Promise<WhisperGpuSettings> {
  const s = { ...DEFAULTS, ...readJson<WhisperGpuSettings>(SETTINGS_KEY) };
  if (!(s.model in MODELS)) s.model = DEFAULTS.model;
  return s;
}
export async function saveSettings(patch: Partial<WhisperGpuSettings>): Promise<WhisperGpuSettings> {
  const cur = await loadSettings(), next = { ...cur };
  if (typeof patch.autoUse === "boolean") next.autoUse = patch.autoUse;
  if (typeof patch.gatherStats === "boolean") next.gatherStats = patch.gatherStats;
  if (patch.idleMin !== undefined) { const n = Math.floor(Number(patch.idleMin)); if (!Number.isFinite(n) || n < 0 || n > 720) throw new GpuError(400, "The idle minutes must be a number from 0 to 720."); next.idleMin = n; }
  if (patch.destroyMin !== undefined) { const n = Math.floor(Number(patch.destroyMin)); if (!Number.isFinite(n) || n < 0 || n > 43200) throw new GpuError(400, "The minutes before destroying must be a number from 0 to 43200 (30 days)."); next.destroyMin = n; }
  if (patch.opusKbps !== undefined) { const n = Math.round(Number(patch.opusKbps)); if (!Number.isFinite(n) || (n !== 0 && (n < 8 || n > 256))) throw new GpuError(400, "The Opus bitrate must be 0 (no compression) or a number from 8 to 256 kbit/s."); next.opusKbps = n; }
  if (patch.model !== undefined) { if (!(patch.model in MODELS)) throw new GpuError(400, "Unknown Whisper model."); next.model = patch.model; }
  setConfig(SETTINGS_KEY, JSON.stringify(next), "The Whisper GPU on Vast.ai: its settings (Own GPUs)");
  return next;
}

/**
 * How long everything Vast says about a new rental may stay exactly the same before it counts as stuck and is replaced: 4x the download its
 * network speed promises, at least 5 and at most 15 min. A download that is slow but moving changes Vast's status (a line per layer), so it is
 * never cut; one that stopped (a host said "Pulling from speaches-ai/speaches" for 40 min, nothing downloaded) no longer waits for LOADING_GIVE_UP_MS.
 */
const STALL_MIN_MS = 5 * 60000, STALL_MAX_MS = 15 * 60000;
export function stallMs(downMbps: number | undefined, model: WhisperModel): number {
  const sec = whisperDownloadSec(downMbps ?? 0, model);
  return sec ? Math.min(STALL_MAX_MS, Math.max(STALL_MIN_MS, sec * 4000)) : STALL_MAX_MS;
}

export type WhisperGpuStatus = {
  configured: boolean; phase: Phase; message?: string; replaced?: string; stuck: boolean; resumed: boolean; waitGpu?: { since: number; tries: number; msg: string };
  offer?: OfferInfo; dph?: number; since?: number; costSoFar?: number; lastCost?: number; host?: string; plugged: boolean; why?: string; destroyInMin?: number;
  gpu?: string; gpuRamGb?: number; down?: number; downloadSec?: number | null; storageMonth?: number; storageDph?: number; diskGb?: number; modelLabel: string;
  settings: WhisperGpuSettings; models: { id: WhisperModel; label: string; size: string }[]; idleLeftMin?: number; now: number;
  /** words per second measured in the person's own calls on this machine, and on the account to compare (stats.ts) */
  stats?: ModelStat[]; cloudStats?: ModelStat[];
  /** billing now: per hour while it runs, its disk while it is stopped (the GPU bar) */
  bills: boolean;
  /** the GPU is wanted (started, automatic use on) but calls go to the account: the GPU bar shows it, with why */
  onFallback: boolean; fallbackWhy?: string;
};
const RUNNING_PHASES: Phase[] = ["starting", "ready", "stopping"];
const WANT_PHASES: Phase[] = ["renting", "loading", "starting", "ready", "error"];

function whyNot(s: WhisperGpuState): string {
  switch (s.phase) {
    case "renting": return "the GPU machine is being rented";
    case "loading": return s.waitGpu ? "the GPU of the stopped machine is rented by someone else (asking again every minute)" : s.resumeAt ? "the GPU machine is starting again" : "the GPU machine is starting and downloading Whisper";
    case "starting": return "Whisper is loading on the GPU";
    case "error": return `the GPU failed: ${s.message ?? "unknown error"}`;
    default: return "the GPU is not ready";
  }
}

export async function status(): Promise<WhisperGpuStatus> {
  ensureLoop();
  const [s, settings] = await Promise.all([loadState(), loadSettings()]);
  const now = Date.now();
  let measured: ReturnType<typeof aggregateWhisper> = {}; try { measured = aggregateWhisper(); } catch { /* no stats yet */ }
  const dph = s.dph ?? s.offer?.dph;
  const ready = s.phase === "ready";
  const plugged = ready && settings.autoUse && !!s.tlsCert;
  const wanted = settings.autoUse && WANT_PHASES.includes(s.phase);
  const idleLeft = ready && settings.idleMin > 0 ? Math.max(0, Math.ceil((settings.idleMin * 60000 - (now - (s.lastUsedAt ?? s.runningSince ?? now))) / 60000)) : undefined;
  return {
    configured: vastConfigured(), phase: s.phase, message: s.message, replaced: s.auto && ["loading", "starting", "ready"].includes(s.phase) && !s.waitGpu ? s.auto.note : undefined,
    stuck: s.phase === "loading" && !!s.resumeAt && !s.waitGpu && now - s.resumeAt > 60000, resumed: s.phase === "loading" && !!s.resumeAt,
    waitGpu: s.phase === "loading" && s.waitGpu ? { since: s.waitGpu.since, tries: s.waitGpu.tries, msg: s.waitGpu.msg } : undefined, offer: s.offer, dph,
    since: s.runningSince, costSoFar: s.runningSince && dph && RUNNING_PHASES.includes(s.phase) ? (dph * (now - s.runningSince)) / 3600000 : undefined, lastCost: s.lastCost,
    host: s.baseUrl ? new URL(s.baseUrl).host : undefined, plugged, why: ready && !plugged ? "Automatic use is switched off." : undefined,
    destroyInMin: s.phase === "stopped" && s.stoppedAt && settings.destroyMin > 0 ? Math.max(0, Math.ceil((settings.destroyMin * 60000 - (now - s.stoppedAt)) / 60000)) : undefined,
    gpu: s.gpu ?? s.offer?.gpu, gpuRamGb: s.gpuRamGb ?? s.offer?.gpuRamGb, down: s.down ?? s.offer?.down, downloadSec: whisperDownloadSec(s.down ?? s.offer?.down ?? 0, settings.model),
    storageMonth: s.storageDph ? s.storageDph * 720 : undefined, storageDph: s.storageDph, diskGb: s.diskGb,
    modelLabel: modelOf(s.model)?.label ?? MODELS[settings.model].label, settings, models: (Object.keys(MODELS) as WhisperModel[]).map((id) => ({ id, label: MODELS[id].label, size: MODELS[id].size })),
    idleLeftMin: idleLeft, now, stats: s.machineId ? measured[machineKey(s.machineId)] : undefined, cloudStats: measured.cloud,
    bills: !!s.instanceId && s.phase !== "off", onFallback: wanted && !plugged, fallbackWhy: wanted && !plugged ? whyNot(s) : undefined,
  };
}

/** What the voice worker is told (with the hints, at every utterance): the endpoint to try first, only while the GPU is ready and allowed. The key is the server's on the machine. */
export async function endpointForWorker(): Promise<{ baseUrl: string; model: string; apiKey: string; ca: string; opusKbps: number } | undefined> {
  ensureLoop();
  const [s, settings] = await Promise.all([loadState(), loadSettings()]);
  if (s.phase !== "ready" || !s.baseUrl || !s.apiKey || !s.model || !s.tlsCert || !settings.autoUse) return undefined;
  return { baseUrl: s.baseUrl, model: s.model, apiKey: s.apiKey, ca: s.tlsCert, opusKbps: settings.opusKbps };
}
const g = globalThis as unknown as { __whisperGpuLoop?: ReturnType<typeof setInterval>; __whisperGpuBusy?: boolean; __whisperGpuTouched?: number };
/** The worker asked for the endpoint = a call is using the GPU: the idle clock starts again (written at most every 10 s). */
export async function touch(): Promise<void> {
  const now = Date.now();
  if (now - (g.__whisperGpuTouched ?? 0) < 10000) return;
  g.__whisperGpuTouched = now;
  const s = await loadState();
  if (s.phase === "ready") setConfig(STATE_KEY, JSON.stringify({ ...s, lastUsedAt: now }), "The Whisper GPU on Vast.ai: its state (Own GPUs)");
}
/** The machine and card the GPU's answers come from now (the stats lines). */
export async function machineNow(): Promise<{ machine?: number; gpu?: string; model?: string }> {
  const s = await loadState();
  return { machine: s.machineId, gpu: s.gpu ?? s.offer?.gpu, model: s.model };
}

// ------------------------------------------------------------------ actions

export class GpuError extends Error { constructor(public status: number, message: string) { super(message); } }
const fail = (e: unknown, what: string): never => { throw new GpuError(e instanceof VastError && e.status === 429 ? 429 : 502, `${what}: ${(e as Error).message}`); };

/** Rents the chosen offer (a stopped machine of an earlier rental is destroyed first, so that it stops costing storage). */
export async function startWith(offer: OfferInfo, auto?: WhisperGpuState["auto"]): Promise<void> {
  if (!vastConfigured()) throw new GpuError(409, "The Vast.ai account is not connected (AI Providers, Accounts).");
  const s = await loadState();
  if (!["off", "stopped", "error"].includes(s.phase)) throw new GpuError(409, "A Whisper machine is already in use.");
  if (!(Number(offer?.id) > 0) || !(Number(offer?.dph) > 0)) throw new GpuError(400, "Pick a machine from the list.");
  if (s.instanceId) await destroy(s.instanceId).catch((e) => { if (!(e instanceof VastError && e.status === 404)) fail(e, "The old machine could not be removed"); });
  const settings = await loadSettings();
  const apiKey = randomBytes(24).toString("hex");
  const tls = makeCert("ai-hub-whisper");
  const next: WhisperGpuState = { phase: "renting", apiKey, offer, machineId: offer.machineId, model: MODELS[settings.model].id, rentedAt: Date.now(), dph: offer.dph, tlsCert: tls.cert, auto };
  await save(next);
  try { next.instanceId = await rentWhisper(offer.id, { apiKey, tls }); }
  catch (e) { await save({ phase: "error", message: `The machine could not be rented: ${(e as Error).message}`, offer }); return fail(e, "The machine could not be rented"); }
  if (offer.machineId) { try { saveMachine({ id: offer.machineId, gpu: offer.gpu, claimedLocation: offer.geolocation, claimedCountry: offer.country, rentedAt: Date.now(), model: settings.model }, "whisper"); } catch { /* not writable: the machine is just not remembered */ } }
  next.phase = "loading"; next.message = undefined;
  await save(next);
  ensureLoop();
}
export async function resume(): Promise<void> {
  const s = await loadState();
  if (s.phase !== "stopped" || !s.instanceId) throw new GpuError(409, "There is no stopped machine to start.");
  let waitGpu: WhisperGpuState["waitGpu"];
  try { await setState(s.instanceId, "running"); }
  catch (e) { // its GPU is rented by someone else: wait for it (the loop asks Vast again every minute) and say so
    if (!(e instanceof VastError && e.code === GPU_TAKEN)) return fail(e, "The machine could not be started");
    const now = Date.now(); waitGpu = { since: now, tries: 1, lastTry: now, msg: e.message };
  }
  // modelReady false: the model of the settings is checked (and installed when missing) before calls use the machine
  await save({ ...s, phase: "loading", stoppedAt: undefined, resumeAt: Date.now(), runningSince: undefined, baseUrl: undefined, message: undefined, probedAt: undefined, modelReady: false, waitGpu });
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
/** A new rental that does not come up: destroyed, then the next best machine (vast.ts nextOffer) is rented by itself while the tries last; else the error says what to do. */
async function replaceStuck(s: WhisperGpuState, why: string): Promise<void> {
  const was = s.offer, place = was ? offerPlace(was) : `Vast.ai instance ${s.instanceId}`;
  try { await destroy(s.instanceId!); }
  catch (e) { if (!(e instanceof VastError && e.status === 404)) { await save({ ...s, phase: "error", message: `${place} did not start: ${why}. It could not be destroyed (${(e as Error).message}): destroy it and pick another.` }); return; } }
  const tried = [...(s.auto?.tried ?? []), triedKey(was ?? { machineId: s.machineId })];
  let tries = s.auto?.tries ?? 0, refused = 0;
  const giveUp = (next: string) => save({ phase: "error", message: `${place} did not start: ${why}. It was destroyed; ${next}` });
  if (!was) return giveUp("pick another.");
  while (tries < AUTO_REPLACE_MAX && refused < AUTO_REPLACE_MAX) {
    let offers: Offer[];
    try { offers = await searchOffers({ profile: PROFILES.whisper }); } catch (e) { return giveUp(`the next machine could not be looked for (${(e as Error).message}): pick another.`); }
    const o = nextOffer(offers, was, PROFILES.whisper, tried);
    if (!o) return giveUp("no similar machine is on offer now: pick another.");
    tries++; tried.push(triedKey(o));
    await save({ phase: "error", message: `${place} did not start: ${why}. Renting the next best machine ...` }); // no instance left: startWith may rent
    const note = `${place} did not start (${why}), so it was destroyed and the next best machine was rented: ${offerPlace(o)} (replacement ${tries} of ${AUTO_REPLACE_MAX}).`;
    try { await startWith({ id: o.id, country: o.country, geolocation: o.geolocation, dph: o.dph, reliability: o.reliability, down: o.down, up: o.up, gpu: o.gpu, gpuRamGb: o.gpuRamGb, machineId: o.machineId }, { tries, tried, note }); return; }
    catch { tries--; refused++; } // the offer was taken meanwhile: a machine never rented does not count as one that did not start
  }
  return giveUp(refused >= AUTO_REPLACE_MAX ? `Vast.ai refused ${refused} offers in a row (taken meanwhile): pick another.` : `${AUTO_REPLACE_MAX} machines in a row could not be started: pick another.`);
}
export async function destroyAll(): Promise<void> {
  const s = await loadState();
  if (s.instanceId) { try { await destroy(s.instanceId); } catch (e) { if (!(e instanceof VastError && e.status === 404)) return fail(e, "The machine could not be destroyed"); } }
  await clear();
}

// ------------------------------------------------------------------ the machine's Whisper server

/** Half a second of silence as a WAV: the test sound that says the Whisper server on the machine answers. */
export function silentWav(): Buffer {
  const rate = 16000, n = rate / 2, data = Buffer.alloc(n * 2), h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
/**
 * The Whisper server does not fetch a model by itself: a request for one that is not installed answers 404. So the loop installs it (POST
 * /v1/models/<id>: the server downloads it from Hugging Face and answers when done, a few minutes; 201 at once when it is there already). The
 * list cannot tell: a model is listed as soon as its download began, so the POST is always made.
 */
type ModelAnswer = { ok: boolean; message?: string };
const installing = new Map<string, Promise<ModelAnswer>>(); // one download per machine and model, whoever asks (the loop, a model switch)
function ensureModel(baseUrl: string, apiKey: string, model: string, ca: string | undefined): Promise<ModelAnswer> {
  const key = `${baseUrl} ${model}`;
  const running = installing.get(key);
  if (running) return running;
  const p = (async (): Promise<ModelAnswer> => {
    try {
      const res = await gpuFetch(`${baseUrl}/models/${model}`, { method: "POST", headers: { authorization: `Bearer ${apiKey}` }, timeoutMs: Number(process.env.AI_HUB_WHISPER_MODEL_MS || 20 * 60000) }, ca);
      if (res.ok) return { ok: true };
      return { ok: false, message: res.status === 401 || res.status === 403 ? "The Whisper server refused the key." : `The model could not be installed on the machine (answered ${res.status}).` };
    } catch (e) {
      const err = e as { name?: string; code?: string };
      if (err?.name === "TimeoutError") return { ok: false, message: "The model download on the machine did not finish yet." };
      return { ok: false, message: `The Whisper server does not answer yet (${err?.code || err?.name || "no answer"}).` };
    }
  })().finally(() => installing.delete(key));
  installing.set(key, p);
  return p;
}
/**
 * Half a second of silence must come back in a few seconds on a graphics card (the first call also loads the model). `fatal`: this machine can
 * never work (a timeout is a machine that runs Whisper on its CPU, about 50 s per second of audio); a 5xx is counted by the caller.
 */
async function probe(baseUrl: string, apiKey: string, model: string, ca?: string): Promise<{ ok: boolean; message?: string; fatal?: boolean; serverError?: boolean }> {
  const ms = Number(process.env.AI_HUB_WHISPER_PROBE_MS || 90000);
  try {
    const m = multipart({ model }, { name: "silence.wav", type: "audio/wav", data: new Uint8Array(silentWav()) });
    const res = await gpuFetch(`${baseUrl}/audio/transcriptions`, { method: "POST", body: m.body, headers: { authorization: `Bearer ${apiKey}`, "content-type": m.contentType }, timeoutMs: ms }, ca);
    if (res.ok) return { ok: true };
    const why = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    if (res.status >= 500) return { ok: false, serverError: true, message: `The Whisper server on the machine failed (${res.status}${why ? ": " + why : ""}).` };
    return { ok: false, message: `The Whisper server answered ${res.status}${res.status === 401 || res.status === 403 ? " (it refused the key)" : ""}.` };
  } catch (e) {
    if ((e as { name?: string })?.name === "TimeoutError") return { ok: false, fatal: true, message: `This machine runs Whisper on its CPU, not on the graphics card: a half-second test sound did not finish in ${Math.round(ms / 1000)} s.` };
    return { ok: false, message: "The Whisper server does not answer yet." };
  }
}
const MAX_SERVER_ERRORS = 3;
/**
 * The Whisper model is a setting, not a property of the machine: changed while the machine is ready, the new one is installed and tried with a
 * test sound; calls keep using the old one until it works. A failure says why on the card and is tried again after two minutes.
 */
const SWITCH_RETRY_MS = 120000;
async function switchModel(s: WhisperGpuState, want: string, now: number): Promise<void> {
  const label = modelOf(want)?.label ?? want;
  await save({ ...s, switchTriedAt: now, message: `Installing ${label} on the machine ... (calls keep using ${modelOf(s.model)?.label ?? "the current model"} until it is ready)` });
  const m = await ensureModel(s.baseUrl!, s.apiKey!, want, s.tlsCert);
  const p = m.ok ? await probe(s.baseUrl!, s.apiKey!, want, s.tlsCert) : undefined;
  const cur = await loadState();
  if (cur.phase !== "ready" || cur.instanceId !== s.instanceId) return; // stopped or replaced meanwhile
  if (m.ok && p?.ok) await save({ ...cur, model: want, message: undefined, probeFails: undefined });
  else await save({ ...cur, message: `${label} could not be installed on the machine: ${(m.ok ? p?.message : m.message) ?? "no answer"} Calls keep using the current model.` });
}

// ------------------------------------------------------------------ the loop

const GPU_TAKEN = "resources_unavailable", GPU_RETRY_MS = 60000;
const STEADY_POLL_MS = 30000, PROBE_EVERY_MS = 8000, GIVE_UP_MS = 25 * 60000, LOADING_GIVE_UP_MS = 90 * 60000;
/** The stored state is still the one this tick started from: a Stop or Destroy pressed during a slow probe must not be undone by the tick saving its old copy. */
async function same(s: WhisperGpuState): Promise<boolean> { const c = await loadState(); return c.phase === s.phase && c.instanceId === s.instanceId; }

/** Moves the state one step forward. Exported for the tests; the loop calls it every few seconds. */
export async function tick(now = Date.now()): Promise<void> {
  if (g.__whisperGpuBusy) return;
  g.__whisperGpuBusy = true;
  try {
    const s = await loadState();
    if (s.phase === "stopped" && s.instanceId) { // a stopped machine still bills its disk: destroyed by itself after the chosen time
      const st0 = await loadSettings();
      if (!s.stoppedAt) { await save({ ...s, stoppedAt: now }); return; }
      if (st0.destroyMin > 0 && now - s.stoppedAt > st0.destroyMin * 60000) { try { await destroyAll(); } catch (e) { await save({ ...s, message: (e as Error).message }); } }
      return;
    }
    if (!s.instanceId || ["off", "error", "stopped", "renting"].includes(s.phase)) {
      if (s.phase === "renting" && now - (s.rentedAt ?? now) > 120000) await save({ ...s, phase: "error", message: "Vast.ai did not confirm the rental within 2 minutes." });
      return;
    }
    const settings = await loadSettings();
    const inst = async () => { try { return { ok: true as const, i: await findInstance(s.instanceId!) }; } catch (e) { return { ok: false as const, e: e as Error }; } };
    if (s.phase === "loading" || s.phase === "stopping") {
      const r = await inst();
      if (!r.ok) { if (s.message !== r.e.message) await save({ ...s, message: r.e.message }); return; }
      const i = r.i;
      if (!i) { await clear(); return; } // Vast no longer knows it (destroyed elsewhere)
      const sig = [i.actual, i.intended, i.cur, i.raw].join("|"), moved = sig !== s.vastSig;
      if (moved) { s.vastSigAt = s.vastSig === undefined ? Math.max(s.rentedAt ?? 0, s.resumeAt ?? 0) || now : now; s.vastSig = sig; }
      if ((!s.down && i.down) || (!s.gpu && i.gpu) || (!s.machineId && i.machineId)) { s.machineId ||= i.machineId; s.down ||= i.down || undefined; s.gpu ||= i.gpu || undefined; s.gpuRamGb ||= i.gpuRamGb || undefined; }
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
        else await save(s);
        return;
      }
      if (i.actual === "running" && i.ip && i.port) await save({ ...s, phase: "starting", runningSince: i.startedAt || now, dph: i.dph || s.dph, storageDph: i.storageDph || s.storageDph, diskGb: i.diskGb || s.diskGb, baseUrl: `https://${i.ip}:${i.port}/v1`, message: undefined, probedAt: undefined });
      else if (["exited", "unknown", "offline"].includes(i.actual) && !s.resumeAt) await save({ ...s, phase: "error", message: `The machine could not start (${i.actual}${i.message ? ": " + i.message : ""}). Destroy it and pick another.` });
      else if (i.intended === "stopped" && !s.resumeAt && now - (s.rentedAt ?? now) > GPU_RETRY_MS) await replaceStuck(s, `Vast.ai gave up starting it${i.message ? ` (${i.message.slice(0, 160)})` : ""}`);
      else if (!s.resumeAt && now - (s.vastSigAt ?? now) > stallMs(s.down ?? i.down, settings.model)) await replaceStuck(s, `nothing moved for ${Math.round((now - s.vastSigAt!) / 60000)} min`);
      else if (now - (s.rentedAt ?? now) > LOADING_GIVE_UP_MS && !s.resumeAt) await replaceStuck(s, `it was still not running after ${LOADING_GIVE_UP_MS / 60000} min`);
      else await save({ ...s, message: i.message || undefined });
      return;
    }
    if (s.phase === "starting") {
      if (now - (s.probedAt ?? 0) < PROBE_EVERY_MS) return;
      s.probedAt = now;
      // Vast first: a machine Vast stopped or lost while it was starting never answers the probe
      if (now - (s.polledAt ?? 0) >= STEADY_POLL_MS) {
        s.polledAt = now;
        const r = await inst();
        if (r.ok && !r.i) { if (await same(s)) await clear(); return; }
        if (r.ok && r.i && r.i.actual !== "running") { if (await same(s)) await save({ ...s, phase: r.i.cur === "stopped" ? "stopped" : "error", stoppedAt: r.i.cur === "stopped" ? now : undefined, baseUrl: undefined, message: "Vast.ai reports it is no longer running." }); return; }
      }
      if (!s.modelReady) {
        s.model = MODELS[settings.model].id; // the model of the settings now, not the one this machine was first rented with
        if (await same(s)) await save({ ...s, message: `Installing ${modelOf(s.model)?.label} (${modelOf(s.model)?.size}) on the machine ...` });
        const m = await ensureModel(s.baseUrl!, s.apiKey!, s.model, s.tlsCert);
        if (!(await same(s))) return;
        if (!m.ok) { if (now - (s.runningSince ?? now) > GIVE_UP_MS) await save({ ...s, phase: "error", message: `${m.message} Destroy it and pick another.` }); else await save({ ...s, message: m.message }); return; }
        s.modelReady = true;
      }
      const p = await probe(s.baseUrl!, s.apiKey!, s.model!, s.tlsCert);
      if (!(await same(s))) return; // stopped, destroyed or replaced while the probe waited
      if (p.ok) {
        const at = Date.now(); // the model download can take minutes inside this tick
        if (s.machineId && s.rentedAt && !s.resumeAt) { try { saveMachine({ id: s.machineId, readySec: Math.round((at - s.rentedAt) / 1000) }, "whisper"); } catch { /* not writable */ } }
        await save({ ...s, phase: "ready", lastUsedAt: at, message: undefined, probeFails: undefined });
      } else if (p.fatal) await save({ ...s, phase: "error", message: `${p.message} Destroy it and pick another.` });
      else if (p.serverError && (s.probeFails ?? 0) + 1 >= MAX_SERVER_ERRORS) await save({ ...s, phase: "error", message: `${p.message} Destroy it and pick another.` });
      else if (now - (s.runningSince ?? now) > GIVE_UP_MS) await save({ ...s, phase: "error", message: `Whisper did not come up on the machine. ${p.message ?? ""} Destroy it and pick another.` });
      else await save({ ...s, probeFails: p.serverError ? (s.probeFails ?? 0) + 1 : undefined, message: p.message, modelReady: p.message?.includes("404") ? false : s.modelReady });
      return;
    }
    if (s.phase === "ready") {
      if (settings.idleMin > 0 && now - (s.lastUsedAt ?? s.runningSince ?? now) > settings.idleMin * 60000) {
        await stop().catch(() => {});
        const cur = await loadState();
        if (cur.phase === "stopping") await save({ ...cur, message: `Stopped after ${settings.idleMin} minutes without a call.` });
        return;
      }
      const want = MODELS[settings.model].id;
      if (s.model !== want && s.baseUrl && s.apiKey && now - (s.switchTriedAt ?? 0) > SWITCH_RETRY_MS) { await switchModel(s, want, now); return; }
      if (now - (s.polledAt ?? 0) < STEADY_POLL_MS) return;
      s.polledAt = now;
      const r = await inst();
      if (!r.ok) { await save(s); return; }
      if (!r.i) { await clear(); return; }
      if (r.i.actual !== "running") await save({ ...s, phase: r.i.cur === "stopped" ? "stopped" : "error", stoppedAt: r.i.cur === "stopped" ? now : undefined, baseUrl: undefined, message: "Vast.ai reports it is no longer running." });
      else { s.dph = r.i.dph || s.dph; s.gpu ||= r.i.gpu || undefined; s.gpuRamGb ||= r.i.gpuRamGb || undefined; s.down ||= r.i.down || undefined; s.storageDph = r.i.storageDph || s.storageDph; await save(s); }
    }
  } finally { g.__whisperGpuBusy = false; }
}

/** The loop of the hub server (started by instrumentation.ts, and by any status read). */
export function ensureLoop(): void {
  if (g.__whisperGpuLoop || process.env.AI_HUB_GPU_NO_LOOP) return;
  g.__whisperGpuLoop = setInterval(() => { void tick().catch(() => {}); }, Number(process.env.AI_HUB_GPU_TICK_MS || 4000));
  g.__whisperGpuLoop.unref?.();
}

/** The machines used before for Whisper: for the chooser. */
export const usedMachines = () => { try { return loadMachines("whisper"); } catch { return {}; } };
