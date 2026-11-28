import { voiceAccountAccess } from "../letta-code/aiProviders";

/*
 * The speech to text models of the voice account (OpenRouter): its list, loaded live (GET /models?output_modalities=transcription, kept 10 minutes),
 * what each one takes, and "Try them" (the Speech to Text tab: one recorded clip sent to the models ticked, side by side). Called by the hub with
 * the account's stored key, as AI Providers' Test is (aiProviders.ts listAccountModels); the key never reaches the browser.
 *
 * What a model takes, from OpenRouter's speech to text guide (2026-11-28):
 *   - `prompt` is passed on by OpenAI (also its Whisper models), Azure, Groq and Together, and Alibaba (Qwen) makes it the system message;
 *     AssemblyAI uses it only on endpoints with prompted pricing, the other providers drop it. The hints go to the first group only.
 *   - `response_format=verbose_json` (segments with their doubt, word times) is refused with a 400 by OpenAI's GPT-4o transcribe models and
 *     Microsoft's MAI-Transcribe: they get `json` (the text alone). Word times come only when asked for, and not from every provider: the
 *     voice worker works without them (it sends each clip alone then), and "Try them" shows which model gave them.
 *   - The price is `pricing.prompt` per second of audio when `pricing.completion` is "0"; token-priced models have a completion price.
 */
export const DEFAULT_STT_MODEL = "deepgram/nova-3";
const PROMPT_TAKERS = /^(openai|qwen)\//;
const NO_VERBOSE = /^(openai\/gpt-4o(-mini)?-transcribe|microsoft\/mai-transcribe)/;

/** What a model takes (by its name; the list does not say): the hints as `prompt`, and the verbose answer (segments, word times). */
export function modelTraits(id: string): { takesPrompt: boolean; verbose: boolean } {
  return { takesPrompt: PROMPT_TAKERS.test(id), verbose: !NO_VERBOSE.test(id) };
}

export type SttModelInfo = { id: string; name: string; description: string; price: string; perSecond?: number; takesPrompt: boolean; verbose: boolean };

const money = (n: number) => (n >= 0.1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(3) : n.toPrecision(2));
/** The price in words: per hour of audio (and per second underneath), per million tokens, or as given when its unit is not clear. */
export function priceOf(pricing: unknown): { text: string; perSecond?: number } {
  const p = (pricing ?? {}) as { prompt?: unknown; completion?: unknown };
  const prompt = Number(p.prompt), completion = Number(p.completion ?? 0);
  if (!(prompt > 0)) return { text: "price not given" };
  if (completion > 0) return { text: `$${money(prompt * 1e6)} per million audio tokens, $${money(completion * 1e6)} per million text tokens` };
  if (prompt < 0.01) return { text: `$${money(prompt * 3600)} per hour of audio`, perSecond: prompt };
  return { text: `${prompt} (OpenRouter does not say per what)` }; // listed as 0.1 or 0.36: not a price per second
}

/** The transcription models of an OpenRouter /models answer, by name; the default first. */
export function parseSttModels(json: unknown): SttModelInfo[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: SttModelInfo[] = [];
  for (const m of data as Record<string, unknown>[]) {
    const id = typeof m?.id === "string" ? m.id : "";
    const outs = (m?.architecture as { output_modalities?: unknown })?.output_modalities;
    const ends = m?.endpoints;
    const stt = (Array.isArray(outs) && outs.includes("transcription")) || (Array.isArray(ends) && ends.some((e) => String(e).endsWith("/audio/transcriptions")));
    if (!id || !stt) continue;
    const price = priceOf(m.pricing);
    out.push({ id, name: typeof m.name === "string" && m.name ? m.name : id, description: typeof m.description === "string" ? m.description.slice(0, 300) : "", price: price.text, perSecond: price.perSecond, ...modelTraits(id) });
  }
  return out.sort((a, b) => Number(b.id === DEFAULT_STT_MODEL) - Number(a.id === DEFAULT_STT_MODEL) || a.name.localeCompare(b.name));
}

export class SttError extends Error { constructor(public status: number, message: string) { super(message); } }
const KEEP_MS = 10 * 60000;
const g = globalThis as unknown as { __sttModels?: { at: number; models: SttModelInfo[] } };

/** The list, live (kept 10 minutes; `fresh` asks again). When the account cannot be asked, the last list with a warning, or an error. */
export async function loadSttModels(fresh = false, fetchImpl: typeof fetch = fetch): Promise<{ models: SttModelInfo[]; at: number; stale?: string }> {
  const a = voiceAccountAccess();
  if (!a) throw new SttError(409, "The OpenRouter account is not connected: connect it in AI Providers (Accounts).");
  const hit = g.__sttModels;
  if (hit && !fresh && Date.now() - hit.at < KEEP_MS) return hit;
  try {
    const r = await fetchImpl(`${a.base}/models?output_modalities=transcription`, { headers: { authorization: `Bearer ${a.key}`, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`OpenRouter answered ${r.status}${r.status === 401 || r.status === 403 ? ": the key was refused" : ""}`);
    const models = parseSttModels(await r.json());
    if (!models.length) throw new Error("OpenRouter listed no speech to text model");
    g.__sttModels = { at: Date.now(), models };
    return g.__sttModels;
  } catch (e) {
    const why = (e as Error).message || String(e);
    if (hit) return { ...hit, stale: `${why}. This is the list from before.` };
    throw new SttError(502, `${why}.`);
  }
}

// ------------------------------------------------------------------ Try them

export type Clip = { data: Uint8Array; type: string; name: string; seconds?: number };
/** One model's answer to the clip: its text, how long it took, what it cost (OpenRouter's own figure, else the price per second times the clip), and whether it gave word times. */
export type TryResult = { model: string; text: string; ms: number; cost?: number; times: boolean; error?: string; gpu?: boolean };
/** The own GPU Whisper while it is ready: one more column. `send` is the pinned HTTPS call (whisperGpu's certificate). */
export type GpuTry = { model: string; send: (fields: Record<string, string | string[]>, clip: Clip) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }> };
export const TRY_MAX_MODELS = 8, TRY_MAX_BYTES = 3 * 1024 * 1024;

type Answer = { text?: string; words?: unknown[]; segments?: { start?: number }[]; usage?: { cost?: number; seconds?: number } };
const hasTimes = (j: Answer) => (Array.isArray(j.words) && j.words.length > 0) || (Array.isArray(j.segments) && j.segments.some((s) => typeof s?.start === "number"));
/** The fields one model gets: the language, the hints where it takes them, the answer it can give (word times asked for, to see who gives them). */
export function fieldsFor(model: string, o: { language?: string; prompt?: string }): Record<string, string | string[]> {
  const t = modelTraits(model);
  return {
    model, ...(o.language ? { language: o.language } : {}), ...(o.prompt && t.takesPrompt ? { prompt: o.prompt } : {}), temperature: "0",
    response_format: t.verbose ? "verbose_json" : "json", ...(t.verbose ? { "timestamp_granularities[]": ["word", "segment"] } : {}),
  };
}

/** The clip to each model at once (and to the GPU when given). A model that fails says why in its column; the others are not held up. */
export async function tryModels(clip: Clip, models: string[], o: { language?: string; prompt?: string; perSecond?: Record<string, number | undefined>; gpu?: GpuTry }, fetchImpl: typeof fetch = fetch): Promise<TryResult[]> {
  const list = Array.from(new Set(models.filter((m) => /^[\w.:/-]{1,120}$/.test(m)))).slice(0, TRY_MAX_MODELS);
  if (!list.length && !o.gpu) throw new SttError(400, "Tick at least one model.");
  if (clip.data.byteLength > TRY_MAX_BYTES) throw new SttError(413, "The recording is too long: a few seconds are enough.");
  const a = list.length ? voiceAccountAccess() : null;
  if (list.length && !a) throw new SttError(409, "The OpenRouter account is not connected: connect it in AI Providers (Accounts).");
  const read = async (model: string, t0: number, r: { ok: boolean; status: number; text: () => Promise<string> }, gpu: boolean): Promise<TryResult> => {
    const ms = Date.now() - t0, body = await r.text().catch(() => "");
    if (!r.ok) return { model, text: "", ms, times: false, gpu, error: `answered ${r.status}${body ? `: ${body.replace(/\s+/g, " ").slice(0, 160)}` : ""}` };
    let j: Answer = {};
    try { j = JSON.parse(body); } catch { return { model, text: "", ms, times: false, gpu, error: "the answer is not JSON" }; }
    const per = o.perSecond?.[model], secs = j.usage?.seconds ?? clip.seconds;
    const cost = typeof j.usage?.cost === "number" ? j.usage.cost : per && secs ? per * secs : undefined;
    return { model, text: String(j.text ?? "").trim(), ms, cost: gpu ? undefined : cost, times: hasTimes(j), gpu };
  };
  const one = async (model: string): Promise<TryResult> => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fieldsFor(model, o))) for (const x of Array.isArray(v) ? v : [v]) form.append(k, x);
    form.set("file", new File([clip.data as Uint8Array<ArrayBuffer>], clip.name, { type: clip.type }));
    const t0 = Date.now();
    try {
      const r = await fetchImpl(`${a!.base}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${a!.key}` }, body: form, signal: AbortSignal.timeout(60000) });
      return await read(model, t0, r, false);
    } catch (e) { return { model, text: "", ms: Date.now() - t0, times: false, error: `no answer (${(e as Error).name === "TimeoutError" ? "60 s" : (e as Error).message})` }; }
  };
  const onGpu = async (gpu: GpuTry): Promise<TryResult> => {
    const t0 = Date.now();
    try { return await read(gpu.model, t0, await gpu.send({ model: gpu.model, ...(o.language ? { language: o.language } : {}), ...(o.prompt ? { prompt: o.prompt } : {}), response_format: "verbose_json", temperature: "0", "timestamp_granularities[]": ["word", "segment"] }, clip), true); }
    catch (e) { return { model: gpu.model, text: "", ms: Date.now() - t0, times: false, gpu: true, error: `no answer (${(e as Error).message})` }; }
  };
  return Promise.all([...list.map(one), ...(o.gpu ? [onGpu(o.gpu)] : [])]);
}
