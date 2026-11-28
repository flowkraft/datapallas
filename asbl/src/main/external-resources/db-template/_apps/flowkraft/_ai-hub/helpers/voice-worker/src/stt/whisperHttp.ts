import { encodeOpus } from './opus.ts';
import { stt, type AudioBuffer } from '@livekit/agents';
import { pinnedFetch } from './pinned.ts';

export type SttEndpoint = {
  baseUrl: string; model: string; apiKey?: string; timeoutMs?: number; /** the one certificate to trust for this endpoint (the cloud GPU machine's own, pinned) */ ca?: string; /** the cloud GPU only: the Opus bitrate chosen in the app, 0 = send the WAV uncompressed, absent = the default (opus.ts) */ opusKbps?: number;
  /** false: the model drops a prompt or refuses it (OpenRouter's Deepgram, ElevenLabs ...): the hints are not sent, nor used to judge its answer */ takesPrompt?: boolean;
  /** false: the model refuses `verbose_json` (OpenAI's GPT-4o transcribe models): it gets `json`, the text alone, and each clip alone */ verbose?: boolean;
  /** the own GPU's Whisper server: it cuts the non-speech out before decoding (vad_filter); other servers do not know the field */ vad?: boolean;
};
/** An answer that was not 2xx: its status and the start of its text (a 400 about the answer format is asked again in `json`). */
export class SttHttpError extends Error {
  status: number; body: string;
  constructor(status: number, body: string) { super(`speech to text answered ${status}: ${body.slice(0, 120)}`); this.status = status; this.body = body; }
}
/** How long the cloud GPU Whisper may take before the local one is tried (a machine that died must not freeze a turn). */
const GPU_TIMEOUT_MS = Number(process.env.VOICE_STT_GPU_TIMEOUT_MS || 20000);
/** How long the GPU may take on the words of a sound still being made (wordsSoFar): later than this they no longer stop the agents in time. */
const WORDS_SO_FAR_TIMEOUT_MS = Number(process.env.VOICE_STT_WORDS_SO_FAR_TIMEOUT_MS || 2500);
/** When a clip was spoken (Date.now() times): which of the agents' lines were playing meanwhile (agentLinesPlaying). */
export type SpokenSpan = { fromMs: number; toMs: number };
export type WhisperOptions = {
  baseUrl: string; model: string; apiKey?: string; language: string; prompt?: string; onError?: (e: Error) => void;
  /** What the model at baseUrl takes (the AI Hub says it with the hints): the prompt (absent = yes) and the verbose answer (absent = yes). */
  takesPrompt?: boolean; verbose?: boolean;
  /** The cloud GPU Whisper, while the app says one is ready (it comes with every refresh): tried FIRST, the endpoint above stays the one behind it. Absent = only the local one. */
  gpu?: SttEndpoint;
  /** Tried in order when the one above fails (R1); empty or absent = no fallback. */
  fallbacks?: SttEndpoint[];
  /** How long an endpoint that just failed is skipped. */
  downMs?: number;
  /** An endpoint failed and the next one is being tried. */
  onFallback?: (e: Error) => void;
  /** Which endpoint answered and how long it took (no text): for the turn log. */
  /** The audio of an utterance and what Whisper made of it (not empty): the worker keeps it for corrections. */
  /** true when an utterance goes to Whisper, false when the answer (or the failure) is back: the app shows "Whispering (Ns) ..." meanwhile. */
  onWorking?: (on: boolean) => void;
  /** Which engine gets the utterance: true = the cloud GPU Whisper (first in the chain), false = the local CPU one. Called when the utterance starts and again if the GPU failed and the local one takes over. */
  onEngine?: (gpu: boolean) => void;
  /** Asked before every utterance: false (the call is in text mode) = the audio is not sent to Whisper at all and nothing is shown. */
  enabled?: () => boolean;
  /** What the agents said lately (the worker's own lines): their words come back through the microphone are dropped (saysAgain). */
  agentWords?: () => string;
  /** The words of the agents' lines that were playing between fromMs and toMs (Date.now() times), a moment after their end included: a sound made
   * then that is mostly their words is their echo (echoesLinesPlaying). */
  agentLinesPlaying?: (fromMs: number, toMs: number) => string;
  /** Asked before every utterance: the size and hints the user has chosen right now (a slow or failed answer keeps the ones in use). */
  refresh?: () => Promise<Partial<WhisperOptions>>;
  onHeard?: (heard: { wav: Buffer; text: string; seconds: number; model: string; ms: number; onGpu: boolean; /** loudness of the clip, dBFS */ level: number; /** Whisper's own doubt: the highest no_speech_prob of its segments */ nsp: number }) => void;
  /** Whisper said something but the filters threw it away (why: doubtful, phantom, outro, echo, agent, agent-echo, user-silent): the audio and the raw text, kept apart for review. */
  onDropped?: (d: { wav: Buffer; text: string; why: string; seconds: number; model: string; onGpu: boolean; level: number; nsp: number; lp: number }) => void;
  /** One call to Whisper and what it gave (all its clips' words, not empty): the words/second stats. `seconds` is the audio sent (several clips joined: their gaps too). */
  onTimed?: (t: { text: string; ms: number; seconds: number; model: string; onGpu: boolean }) => void;
  onServed?: (served: { endpoint: string; ms: number; fallback: boolean; audioMs: number }) => void;
};

// What Whisper "hears" in silence and noise: short stock phrases from its training subtitles. Dropped when the clip is short or
// the model itself doubts there was speech.
const PHANTOMS = new Set(['thank you', 'thanks', 'thanks for watching', 'thank you for watching', 'you', 'bye', 'bye bye', 'okay', 'mulțumesc', 'multumesc', 'mulțumesc frumos', 'subtitrare', 'va multumesc']);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

type Word = { word: string; start: number; end: number };
type Segment = { text: string; no_speech_prob?: number; avg_logprob?: number; start?: number; end?: number; words?: Word[] };
type Body = { text?: string; segments?: Segment[]; words?: Word[] };
/** The key of an endpoint in the call's memory (noVerbose, noTimes): its address and model. */
const epKey = (ep: SttEndpoint) => `${ep.baseUrl.replace(/\/+$/, '')} ${ep.model}`;
/** The answer carries the time of its words or segments: a joined call can be split back into its clips (splitByClip). */
export const hasTimes = (b: Body): boolean => !!(b.words?.some((w) => typeof w.start === 'number') || b.segments?.some((s) => typeof s.start === 'number' && typeof s.end === 'number'));
/** 16-bit PCM: one clip (pcmOf) or several joined. */
type Pcm = { data: Int16Array; sampleRate: number; channels: number };
/** The audio of one call: the clips joined (or the one clip), and where each clip lies in it, in seconds. */
type Joined = { pcm: Pcm; seconds: number; parts: { from: number; to: number; pcm: Pcm }[] };
/** The silence put between two clips joined in one call: enough for Whisper to end a sentence there and for each word's time to fall clearly in its clip (measured 2026-10-22 on 7 real clips: every word back in its own clip). */
const JOIN_GAP_S = 1;

/**
 * Speech to text over an OpenAI-compatible `/audio/transcriptions` URL. Asks for `verbose_json` so that segments the model itself doubts
 * (no_speech_prob high, log-probability low) and Whisper's stock phantom phrases never become a user turn; a model that refuses it (a 400 about
 * the answer format, or known from the AI Hub) gets `json`, the text alone, and the stock-phrase filters still judge that text.
 * Several clips go joined in one call only to a model that gave the time of each word (each word goes back to its clip); one that gives no
 * times (seen once, remembered for the call) gets each clip alone, at the same time.
 *
 * The session does not call it directly: batch.ts holds the utterances the VAD cut and gives Whisper ALL those that waited while it was busy
 * in one call (transcribeAll). Each call costs a fixed part (Whisper's 30 s window: about 5 s on the local CPU, 0.85 s on the GPU, measured
 * 2026-10-22) plus a little per second of audio, so seven utterances in one call took 15.7 s where one by one took 35.7 s.
 */
export class WhisperHttpSTT extends stt.STT {
  label = 'whisper.http';
  private opts: WhisperOptions;

  constructor(opts: WhisperOptions) {
    super({ streaming: false, interimResults: false });
    this.opts = { ...opts };
  }

  get options(): Readonly<WhisperOptions> { return this.opts; }
  updateOptions(patch: Partial<WhisperOptions>) { this.opts = { ...this.opts, ...patch }; }

  stream(): stt.SpeechStream { throw new Error('WhisperHttpSTT is not streaming: batch.ts feeds it'); }

  private inflight?: { cut: () => void };
  /** When stop was pressed: the words of a call that began before it never go on. */
  cancelAt = 0;

  /** The user pressed stop: the call Whisper is working on is dropped (aborted, its words never go on). The clips still waiting are batch.ts's. */
  cut() {
    this.cancelAt = Date.now();
    this.inflight?.cut();
  }

  /** The settings read ahead (prefetch), for the next call. */
  private fresh?: Promise<Partial<WhisperOptions>>;
  /** The user began to speak: the size and hints chosen right now are read meanwhile, so the call after the utterance does not wait for them. */
  prefetch() {
    try { const p = this.opts.refresh?.(); p?.catch(() => {}); this.fresh = p; } catch { this.fresh = undefined; }
  }

  /** One clip alone (the STT interface; the session uses batch.ts). */
  protected async _recognize(buffer: AudioBuffer): Promise<stt.SpeechEvent> {
    try { this.opts.onWorking?.(true); } catch { /* a display hint only */ }
    try {
      const [text] = await this.transcribeAll([buffer]);
      return { type: stt.SpeechEventType.FINAL_TRANSCRIPT, alternatives: [{ text, language: this.opts.language as never, startTime: 0, endTime: 0, confidence: text ? 1 : 0 }] };
    } finally { try { this.opts.onWorking?.(false); } catch { /* a display hint only */ } }
  }

  /**
   * The words of each clip, from ONE call to Whisper: a single clip goes as it is; several are joined with JOIN_GAP_S of silence between
   * them, Whisper is asked for the time of each word, and each word goes back to the clip it lies in. '' for a clip with no words (nothing
   * said, or the filters threw them away); all '' in text mode or when stop was pressed meanwhile. Throws when every Whisper failed.
   * spans: when each clip was spoken (absent: not known, the lines playing then are not compared).
   */
  async transcribeAll(clips: AudioBuffer[], spans?: SpokenSpan[]): Promise<string[]> {
    const none = () => clips.map(() => '');
    if (!clips.length || (this.opts.enabled && !this.opts.enabled())) return none(); // text mode: whatever the microphone still carries is nobody's words
    const startedAt = Date.now();
    const stop = new AbortController();
    let cut = () => {};
    const dropped = new Promise<string[]>((resolve) => { cut = () => { stop.abort(); resolve(none()); }; });
    const mine = { cut: () => cut() };
    this.inflight = mine;
    try {
      const fresh = this.fresh ?? this.opts.refresh?.();
      this.fresh = undefined;
      const audio = join(clips.map(pcmOf)); // made while the settings are on their way
      try {
        const got = await Promise.race([fresh, new Promise<undefined>((r) => setTimeout(r, 1000))]);
        if (got) this.opts = { ...this.opts, ...got };
      } catch { /* the settings could not be read: the ones in use stay */ }
      try { this.opts.onEngine?.(!!this.opts.gpu); } catch { /* a display hint only */ }
      const texts = await Promise.race([this.transcribe(audio, stop.signal, spans), dropped]);
      return this.cancelAt >= startedAt ? none() : texts; // stop was pressed while Whisper worked: its words are not used
    } finally { if (this.inflight === mine) this.inflight = undefined; }
  }

  /**
   * The words of a sound the user is still making over the agents (batch.ts hands it over while it lasts), judged like an utterance's: the worker
   * stops the agents on them before the utterance ends. The cloud GPU only, with a short time limit; undefined = no GPU, or no answer in time
   * (the utterance's own call decides then). Nothing is saved and the user's silence is not ended here: the utterance's own call does both.
   */
  async wordsSoFar(sound: AudioBuffer, span: SpokenSpan): Promise<Judged | undefined> {
    const gpu = this.opts.gpu;
    if (!gpu || (this.opts.enabled && !this.opts.enabled())) return undefined;
    if ((this.downUntil.get(gpu.baseUrl.replace(/\/+$/, '')) ?? 0) > Date.now()) return undefined;
    const pcm = pcmOf(sound);
    const seconds = pcm.data.length / pcm.channels / pcm.sampleRate;
    const wavSound = wav(pcm);
    const file = await this.fileFor(wavSound, gpu);
    let got: { body: Body; sentPrompt: boolean };
    try { got = await this.ask({ ...gpu, timeoutMs: WORDS_SO_FAR_TIMEOUT_MS }, file, false); }
    catch { return undefined; } // not taken for a dead GPU: the utterance's own call tries it with its full time limit
    const userSilentSeconds = this.userLastSpokeAt ? (Date.now() - this.userLastSpokeAt) / 1000 : Infinity;
    return judge(got.body, seconds, got.sentPrompt ? this.opts.prompt : undefined, this.opts.agentWords?.(), userSilentSeconds, this.opts.agentLinesPlaying?.(span.fromMs, span.toMs), ECHO_SHARE_TO_SKIP_EARLY_STOP);
  }

  /** Endpoints (address and model) that refused `verbose_json`, and those that gave no word times: remembered for the rest of the call. */
  private noVerbose = new Set<string>();
  private noTimes = new Set<string>();
  private verboseFor(ep: SttEndpoint) { return ep.verbose !== false && !this.noVerbose.has(epKey(ep)); }

  /** What one endpoint is asked: the language, the hints where it takes them, the answer it can give, word times when clips are joined. */
  private formFor(ep: SttEndpoint, file: File, wordTimes: boolean): { form: FormData; sentPrompt: boolean } {
    const form = new FormData();
    form.set('file', file);
    form.set('model', ep.model);
    if (this.opts.language) form.set('language', this.opts.language); // none: the model listens to whatever language comes
    const sentPrompt = !!this.opts.prompt && ep.takesPrompt !== false;
    if (sentPrompt) form.set('prompt', this.opts.prompt!); // the call commands and the agents' names: a hint to the decoder, nothing more
    const verbose = this.verboseFor(ep);
    form.set('response_format', verbose ? 'verbose_json' : 'json');
    form.set('temperature', '0'); // one greedy pass, no retry at a higher temperature (the servers default to it; said here so that a new image cannot change it)
    if (ep.vad) form.set('vad_filter', 'true'); // the GPU's Whisper server cuts the non-speech out before decoding (also its default)
    if (wordTimes && verbose) { form.append('timestamp_granularities[]', 'word'); form.append('timestamp_granularities[]', 'segment'); } // the time of each word: it goes back to its clip
    return { form, sentPrompt };
  }

  /** One request; a 400 about the answer format is asked once more in `json`, and the endpoint gets `json` from then on. */
  private async ask(ep: SttEndpoint, file: File, wordTimes: boolean, abortSignal?: AbortSignal): Promise<{ body: Body; sentPrompt: boolean }> {
    const first = this.formFor(ep, file, wordTimes);
    try { return { body: await this.call(ep, first.form, abortSignal), sentPrompt: first.sentPrompt }; }
    catch (e) {
      if (!(e instanceof SttHttpError && e.status === 400 && /response_format|verbose|timestamp|granularit/i.test(e.body) && this.verboseFor(ep))) throw e;
      this.noVerbose.add(epKey(ep));
      const again = this.formFor(ep, file, false);
      return { body: await this.call(ep, again.form, abortSignal), sentPrompt: again.sentPrompt };
    }
  }

  /** The sound as it goes to an endpoint: the WAV, or for the cloud GPU the same speech as Opus, 16 times smaller (opus.ts), when that can be made. */
  private async fileFor(sound: Buffer, ep: SttEndpoint, viaGpu = true): Promise<File> {
    const opus = viaGpu && ep.opusKbps !== 0 ? await encodeOpus(sound, undefined, ep.opusKbps).catch(() => undefined) : undefined;
    return opus ? new File([new Uint8Array(opus)], 'audio.ogg', { type: 'audio/ogg' }) : new File([new Uint8Array(sound)], 'audio.wav', { type: 'audio/wav' });
  }

  private async transcribe(audio: Joined, abortSignal?: AbortSignal, spans?: SpokenSpan[]): Promise<string[]> {
    const { seconds, parts } = audio;
    const many = parts.length > 1;
    const sound = wav(audio.pcm);
    // The first URL, then each fallback; a URL that failed is skipped for downMs (unless it is the only one left). The GPU's time limit grows with
    // the audio (half a second per second: it does about a tenth), so a long batch is not taken for a dead machine.
    const chain: SttEndpoint[] = [...(this.opts.gpu ? [{ ...this.opts.gpu, timeoutMs: Math.max(this.opts.gpu.timeoutMs ?? GPU_TIMEOUT_MS, Math.round(seconds * 500)) }] : []), { baseUrl: this.opts.baseUrl, model: this.opts.model, apiKey: this.opts.apiKey, takesPrompt: this.opts.takesPrompt, verbose: this.opts.verbose }, ...(this.opts.fallbacks ?? [])];
    let last: Error | undefined;
    for (let i = 0; i < chain.length; i++) {
      const ep = chain[i];
      const id = ep.baseUrl.replace(/\/+$/, '');
      if (i < chain.length - 1 && (this.downUntil.get(id) ?? 0) > Date.now()) { if (i === 0 && this.opts.gpu) try { this.opts.onEngine?.(false); } catch { /* a display hint only */ } continue; }
      const t0 = Date.now();
      try {
        const viaGpu = i === 0 && !!this.opts.gpu;
        // several clips: joined in one call to a model that gives word times, else each clip alone (at the same time)
        const solo = many && (this.noTimes.has(epKey(ep)) || !this.verboseFor(ep));
        let each: Body[], sentPrompt: boolean;
        if (!solo) {
          const got = await this.ask(ep, await this.fileFor(sound, ep, viaGpu), many, abortSignal);
          sentPrompt = got.sentPrompt;
          if (!many) each = [got.body];
          else if (hasTimes(got.body)) each = splitByClip(got.body, parts);
          else if (!(got.body.text ?? '').trim() && !got.body.segments?.length) each = parts.map(() => ({ text: '' }));
          else { this.noTimes.add(epKey(ep)); ({ each, sentPrompt } = await this.oneByOne(ep, parts, viaGpu, abortSignal)); } // no times to split by: ask again clip by clip
        } else ({ each, sentPrompt } = await this.oneByOne(ep, parts, viaGpu, abortSignal));
        const ms = Date.now() - t0;
        const onGpu = viaGpu;
        // each clip judged on its own words: a doubtful or phantom clip is dropped, its neighbours stay
        const texts = parts.map((p, k) => {
          const clipSeconds = p.pcm.data.length / p.pcm.channels / p.pcm.sampleRate;
          const userSilentSeconds = this.userLastSpokeAt ? (Date.now() - this.userLastSpokeAt) / 1000 : Infinity;
          const span = spans?.[k];
          const info = judge(each[k], clipSeconds, sentPrompt ? this.opts.prompt : undefined, this.opts.agentWords?.(), userSilentSeconds, span && this.opts.agentLinesPlaying?.(span.fromMs, span.toMs));
          if (info.text) this.userLastSpokeAt = Date.now();
          const level = dbfs(p.pcm);
          const clipWav = many ? wav(p.pcm) : sound;
          if (info.text) try { this.opts.onHeard?.({ wav: clipWav, text: info.text, seconds: clipSeconds, model: ep.model, ms, onGpu, level, nsp: info.nsp }); } catch { /* a failed copy never stops the call */ }
          else if (info.why) try { this.opts.onDropped?.({ wav: clipWav, text: info.raw, why: info.why, seconds: clipSeconds, model: ep.model, onGpu, level, nsp: info.nsp, lp: info.lp }); } catch { /* a failed copy never stops the call */ }
          return info.text;
        });
        const all = texts.filter(Boolean).join(' ');
        if (all) try { this.opts.onTimed?.({ text: all, ms, seconds, model: ep.model, onGpu }); } catch { /* stats only */ }
        this.downUntil.delete(id);
        this.opts.onServed?.({ endpoint: new URL(id).host, ms, fallback: i > 0, audioMs: Math.round(seconds * 1000) });
        return texts;
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') throw e;
        last = e as Error;
        this.downUntil.set(id, Date.now() + (this.opts.downMs ?? 30000));
        if (i + 1 < chain.length) this.opts.onFallback?.(last);
        if (i === 0 && this.opts.gpu && i + 1 < chain.length) try { this.opts.onEngine?.(false); } catch { /* a display hint only */ } // the GPU failed: the local Whisper takes over
      }
    }
    this.opts.onError?.(last!);
    throw last!;
  }

  /** Each clip alone to one endpoint, all at once: for a model that gives no word times. */
  private async oneByOne(ep: SttEndpoint, parts: Joined['parts'], viaGpu: boolean, abortSignal?: AbortSignal): Promise<{ each: Body[]; sentPrompt: boolean }> {
    const got = await Promise.all(parts.map(async (p) => this.ask(ep, await this.fileFor(wav(p.pcm), ep, viaGpu), false, abortSignal)));
    return { each: got.map((g) => g.body), sentPrompt: got.some((g) => g.sentPrompt) };
  }

  private downUntil = new Map<string, number>();
  /** Only words that went on count as the user speaking: a sound dropped as noise, echo or a made-up phrase leaves the user silent (isOnlyThanksOrGoodbye). */
  private userLastSpokeAt = 0;

  private async call(ep: SttEndpoint, form: FormData, abortSignal?: AbortSignal): Promise<Body> {
    // an endpoint with a time limit (the cloud GPU) is cut off by its own timer, which is a failure (the next endpoint is tried), not the user's stop
    const own = new AbortController();
    let timedOut = false;
    const timer = ep.timeoutMs ? setTimeout(() => { timedOut = true; own.abort(); }, ep.timeoutMs) : undefined;
    const onStop = () => own.abort();
    abortSignal?.addEventListener('abort', onStop);
    let res: Response;
    try {
      res = await (ep.ca ? (u: string, i: RequestInit) => pinnedFetch(u, i as never, ep.ca!) : fetch)(`${ep.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
        method: 'POST',
        body: form,
        headers: ep.apiKey && ep.apiKey !== 'none' ? { authorization: `Bearer ${ep.apiKey}` } : {},
        signal: own.signal,
      });
    } catch (e) {
      if (timedOut) throw new Error(`speech to text did not answer within ${Math.round((ep.timeoutMs ?? 0) / 1000)} s`);
      throw e;
    } finally { if (timer) clearTimeout(timer); abortSignal?.removeEventListener('abort', onStop); }
    if (!res.ok) throw new SttHttpError(res.status, (await res.text().catch(() => '')).slice(0, 400));
    return (await res.json()) as Body;
  }
}

/** The frames of one clip as one block. The framework's mergeFrames does the same slowly: 20 ms for three clips of 4 s, 112 ms for 200 short ones (measured 2026-10-22); this copy takes under 1 ms. */
function pcmOf(b: AudioBuffer): Pcm {
  const fs = Array.isArray(b) ? b : [b];
  if (fs.length === 1) return fs[0];
  const data = new Int16Array(fs.reduce((n, f) => n + f.data.length, 0));
  let at = 0;
  for (const f of fs) { data.set(f.data, at); at += f.data.length; }
  return { data, sampleRate: fs[0].sampleRate, channels: fs[0].channels };
}

/** The clips as one sound, JOIN_GAP_S of silence between two, and where each lies in it. They have one rate and channel count (batch.ts sends them so). */
function join(clips: Pcm[]): Joined {
  const first = clips[0];
  const rate = first.sampleRate, ch = first.channels;
  if (clips.length === 1) return { pcm: first, seconds: first.data.length / ch / rate, parts: [{ from: 0, to: first.data.length / ch / rate, pcm: first }] };
  const gap = Math.round(JOIN_GAP_S * rate) * ch;
  const data = new Int16Array(clips.reduce((n, c) => n + c.data.length, 0) + gap * (clips.length - 1));
  const parts: Joined['parts'] = [];
  let at = 0;
  for (const c of clips) {
    data.set(c.data, at);
    parts.push({ from: at / ch / rate, to: (at + c.data.length) / ch / rate, pcm: c });
    at += c.data.length + gap;
  }
  return { pcm: { data, sampleRate: rate, channels: ch }, seconds: data.length / ch / rate, parts };
}

/**
 * The answer of a joined call, back to its clips: each word goes to the clip its middle lies in (the nearest one when it lies in a gap),
 * grouped by the segment it came from with that segment's doubt, so that each clip is judged as if it had been sent alone. A server that
 * gives no word times: whole segments go by their middle; no segments either: all the text goes to the first clip.
 */
export function splitByClip(body: Body, parts: { from: number; to: number }[]): Body[] {
  const out: Segment[][] = parts.map(() => []);
  const clipAt = (t: number) => {
    let best = 0, far = Infinity;
    parts.forEach((p, i) => { const d = t < p.from ? p.from - t : t > p.to ? t - p.to : 0; if (d < far) { far = d; best = i; } });
    return best;
  };
  const mid = (x: { start?: number; end?: number }) => ((x.start ?? 0) + (x.end ?? x.start ?? 0)) / 2;
  const segs = body.segments?.length ? body.segments : body.words?.length ? [{ text: body.text ?? '', words: body.words }] : [];
  if (!segs.length) return parts.map((_, k) => (k === 0 ? { text: body.text ?? '' } : { segments: [] }));
  const loose = body.words ?? [];
  for (const s of segs) {
    const words = s.words?.length ? s.words : loose.filter((w) => mid(w) >= (s.start ?? -Infinity) && mid(w) <= (s.end ?? Infinity));
    if (!words.length) { out[clipAt(mid(s))].push(s); continue; }
    const byClip = new Map<number, string[]>();
    for (const w of words) { const k = clipAt(mid(w)); byClip.set(k, [...(byClip.get(k) ?? []), w.word]); }
    for (const [k, ws] of byClip) out[k].push({ text: ws.join(''), no_speech_prob: s.no_speech_prob, avg_logprob: s.avg_logprob });
  }
  return out.map((segments) => ({ segments }));
}

/** Exported for the tests: the text of a Whisper answer after dropping doubtful segments and stock phantoms. */
export function cleanText(body: { text?: string; segments?: Segment[] }, audioSeconds: number, prompt?: string): string {
  return judge(body, audioSeconds, prompt).text;
}

/** What the filters decided: the text that goes on ('' = nothing), the raw text of Whisper, why it was thrown away (absent = kept or nothing said), and its own doubt (highest no_speech_prob, lowest avg_logprob). */
export type Judged = { text: string; raw: string; why?: string; nsp: number; lp: number };

/** userSilentSeconds absent: not known, nothing is dropped for it. agentLinesPlayingThen: the words of the agents' lines playing while the sound
 * was made, and the share of them that makes it their echo (echoesLinesPlaying). */
export function judge(body: { text?: string; segments?: Segment[] }, audioSeconds: number, prompt?: string, agentWords?: string, userSilentSeconds?: number, agentLinesPlayingThen?: string, echoShare = ECHO_SHARE_TO_DROP_UTTERANCE): Judged {
  const segs = body.segments ?? [];
  const raw = (segs.length ? segs.map((s) => s.text).join(' ') : body.text ?? '').replace(/\s+/g, ' ').trim();
  const nsp = segs.length ? Math.max(...segs.map((s) => s.no_speech_prob ?? 0)) : 0;
  const lp = segs.length ? Math.min(...segs.map((s) => s.avg_logprob ?? 0)) : 0;
  const kept = segs.length ? segs.filter((s) => !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.5) && !((s.avg_logprob ?? 0) < -1.2)) : [{ text: body.text ?? '' }];
  const text = kept.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim();
  const doubtful = segs.some((s) => (s.no_speech_prob ?? 0) > 0.3);
  const base = { raw, nsp, lp };
  if (!text) return { ...base, text: '', why: raw ? 'doubtful' : undefined };
  if (PHANTOMS.has(norm(text)) && (audioSeconds < 3 || doubtful)) return { ...base, text: '', why: 'phantom' };
  if (isOutro(text, audioSeconds)) return { ...base, text: '', why: 'outro' };
  const out = collapseLoops(text);
  if (prompt && echoesPrompt(out, prompt, audioSeconds, doubtful)) return { ...base, text: '', why: 'echo' };
  if (agentWords && saysAgain(out, agentWords)) return { ...base, text: '', why: 'agent' };
  if (agentLinesPlayingThen && echoesLinesPlaying(out, agentLinesPlayingThen, echoShare)) return { ...base, text: '', why: 'agent-echo' };
  if (userSilentSeconds !== undefined && userSilentSeconds > THANKS_OR_GOODBYE_MAX_USER_SILENCE_S && isOnlyThanksOrGoodbye(out)) return { ...base, text: '', why: 'user-silent' };
  return { ...base, text: out };
}

/**
 * Why: a thanks or a goodbye on its own ("La revedere!", "Vă mulțumesc frumos!", "Thank you.") coming after the user's
 * silence is what Whisper makes up on the agents' echo or a noise; the user says those for real right after talking. So it goes on only when
 * the user spoke less than THANKS_OR_GOODBYE_MAX_USER_SILENCE_S before. Any words that went on (a real thanks or goodbye too) end the
 * silence; a sound dropped as noise, echo or a made-up phrase never does (userLastSpokeAt). The user's other words always go on.
 */
const THANKS_OR_GOODBYE_MAX_USER_SILENCE_S = Number(process.env.VOICE_THANKS_OR_GOODBYE_MAX_SILENCE_S || 20);
const THANKS_AND_GOODBYES = new Set(['la revedere', 'multumesc', 'multumesc frumos', 'multumesc mult', 'va multumesc', 'va multumesc frumos', 'va multumesc mult', 'mersi', 'thank you', 'thank you very much', 'thanks', 'bye', 'bye bye', 'goodbye']);
export function isOnlyThanksOrGoodbye(text: string): boolean {
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => norm(s.normalize('NFD'))).filter(Boolean); // NFD: ț and ţ, with or without the marks, are one letter
  return sentences.length > 0 && sentences.every((s) => THANKS_AND_GOODBYES.has(s));
}

/**
 * The agents' own words, come back through the user's microphone (what the echo gate let through): three words or more, three quarters of them
 * in runs of three words the agents said lately. The user quoting a few of the agents' words in a sentence of the user's own stays.
 */
export function saysAgain(text: string, agentWords: string): boolean {
  const words = (t: string) => norm(t.normalize('NFD')).split(' ').filter(Boolean); // NFD: ş and ș, with or without the marks, are one letter
  const mine = words(text);
  if (mine.length < 3) return false;
  const theirs = words(agentWords), runs = new Set<string>();
  for (let i = 0; i + 3 <= theirs.length; i++) runs.add(theirs.slice(i, i + 3).join(' '));
  const said = new Array<boolean>(mine.length).fill(false);
  for (let i = 0; i + 3 <= mine.length; i++) if (runs.has(mine.slice(i, i + 3).join(' '))) said.fill(true, i, i + 3);
  return said.filter(Boolean).length >= 0.75 * mine.length;
}

/**
 * Why: the agent's own voice, come back through the phone, cut the agent off in mid sentence. Whisper
 * writes such an echo with other spellings and with words missing or changed, so saysAgain's exact runs of three words miss it. Here only the
 * lines playing while the sound was made count: when enough of its words of three letters or more are words of those lines, or nearly
 * (sameWordNearly), it is their echo. The user talking over the agents shared at most 30% of such words with them (the 2026-10-28 calls).
 * Enough: to throw a whole utterance away, ECHO_SHARE_TO_DROP_UTTERANCE, since the user's words over an agent come in the same utterance as its
 * echo and must never be lost (one had 72% of the agent's words, b19 2026-10-28); for a look at a sound still being made (wordsSoFar),
 * ECHO_SHARE_TO_SKIP_EARLY_STOP, since taking the user for an echo there only leaves the stop to the utterance's own verdict.
 */
export const ECHO_SHARE_TO_DROP_UTTERANCE = 0.8;
export const ECHO_SHARE_TO_SKIP_EARLY_STOP = 0.6;
export function echoesLinesPlaying(text: string, linesPlayingThen: string, shareOfTheirWords = ECHO_SHARE_TO_DROP_UTTERANCE): boolean {
  const longWords = (t: string) => norm(t.normalize('NFD')).split(' ').filter((w) => w.length >= 3); // NFD: ş and ș, with or without the marks, are one letter
  const heard = longWords(text);
  if (heard.length < 2) return false; // one word tells nothing
  const playing = [...new Set(longWords(linesPlayingThen))];
  const echoed = heard.filter((w) => playing.some((p) => sameWordNearly(w, p))).length;
  return echoed >= shareOfTheirWords * heard.length;
}

/** The same word as Whisper may write it again from an echo: another ending ("raport", "raportul"), or one letter changed in a word of five letters
 * or more (two from eight on). Shorter words must be equal: one letter makes another word of them ("care", "pare"). */
export function sameWordNearly(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.length < 4) return false;
  if (longer.startsWith(shorter)) return true;
  return shorter.length >= 5 && lettersToChange(a, b) <= (longer.length >= 8 ? 2 : 1);
}

/** How many letters must be added, removed or changed to turn a into b (Levenshtein). */
function lettersToChange(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    previous = current;
  }
  return previous[b.length];
}

/**
 * The closing lines of videos that Whisper makes up on noise ("Să vă mulțumim pentru vizionare", "Nu uitați să vă abonați la canal", "Să ne vedem la
 * următoarea mea rețetă", the French ones). Dropped only when the WHOLE text is such lines, short and on a short clip; a long text is never touched.
 * "Mulțumesc" and "la revedere" alone are not here: the user says those for real (after the user's silence they go: isOnlyThanksOrGoodbye).
 */
const OUTRO = /vizionare|abona[tțţ]i|subtitr|re[tțţ]et[ăa]|s[ăa] v[ăa] mul[tțţ]umim|merci d?avoir regard|abonnez|sous ?titr/;
// the longest one seen is 13 words ("Nu uitați să vă abonați la canal, să vă mulțumim și la revedere!"); with a cap of 12 it reached the agents 4 times (10-22..10-27)
const OUTRO_MAX_WORDS = 16;
export function isOutro(text: string, audioSeconds: number): boolean {
  if (audioSeconds >= 4 || norm(text).split(' ').length > OUTRO_MAX_WORDS) return false;
  return text.split(/(?<=[.!?])\s+/).every((s) => OUTRO.test(norm(s)));
}

/** Loudness of the whole clip in dBFS (a clip of pure silence = -100). */
function dbfs(frame: Pcm): number {
  const d = frame.data; let sum = 0;
  for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
  const rms = Math.sqrt(sum / Math.max(1, d.length)) / 32768;
  return rms > 0 ? Math.round(20 * Math.log10(rms) * 10) / 10 : -100;
}

/**
 * On noise or silence the decoder sometimes says the hint it was given ("Switch to Athena. Switch back."). That is not something the user
 * said: a text made only of sentences of the hint is dropped when it has two or more of them (nobody says that), or when it is one sentence
 * on a short or doubtful sound. One sentence from clear speech ("Switch to Athena.") is a real command and stays.
 */
export function echoesPrompt(text: string, prompt: string, audioSeconds: number, doubtful: boolean): boolean {
  const split = (t: string) => t.split(/(?<=[.!?])\s+/).map(norm).filter(Boolean);
  const mine = split(text), hint = new Set(split(prompt));
  if (!mine.length || !mine.every((s) => hint.has(s))) return false;
  return mine.length >= 2 || doubtful || audioSeconds < 1.5;
}

/** The decoder sometimes loops on a short phrase ("Switch to Hermes." twenty times): the same sentence twice or more in a row is said once. */
export function collapseLoops(text: string): string {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const last = out[out.length - 1];
    if (last && sentence.split(/\s+/).length >= 2 && norm(last) === norm(sentence)) continue;
    out.push(sentence);
  }
  return out.join(' ');
}

function wav(frame: Pcm): Buffer {
  const header = Buffer.alloc(44);
  const bytes = frame.data.byteLength;
  header.write('RIFF', 0); header.writeUInt32LE(36 + bytes, 4); header.write('WAVE', 8); header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(frame.channels, 22);
  header.writeUInt32LE(frame.sampleRate, 24); header.writeUInt32LE(frame.sampleRate * frame.channels * 2, 28);
  header.writeUInt16LE(frame.channels * 2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(bytes, 40);
  return Buffer.concat([header, Buffer.from(frame.data.buffer, frame.data.byteOffset, bytes)]);
}
