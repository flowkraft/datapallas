import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tts, shortuuid, AudioByteStream, type APIConnectOptions } from '@livekit/agents';

/**
 * Piper (https://github.com/rhasspy/piper): a small neural voice that runs on the CPU, one .onnx model per voice. The binary is in the
 * image (/opt/piper); the models are downloaded once, on first use, from the rhasspy/piper-voices repository into PIPER_DIR (a mounted folder),
 * so a voice chosen on the settings page works at the next call without a rebuild. Names look like en_US-amy-medium.
 */
const HOME = process.env.VOICE_PIPER_BIN || '/opt/piper/piper';
export const piperDir = () => process.env.VOICE_PIPER_DIR || '/models/piper';
const BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0';
export const PIPER_NAME = /^([a-z]{2})_([A-Z]{2})-([a-z0-9_]+)-(medium|high)$/; // "low" voices run at 16 kHz: not mixed with the 22.05 kHz of the others

const urlOf = (name: string) => {
  const m = PIPER_NAME.exec(name);
  if (!m) throw new Error(`not a usable Piper voice name: ${name}`);
  return `${BASE}/${m[1]}/${m[1]}_${m[2]}/${m[3]}/${m[4]}/${name}`;
};
export const modelPath = (name: string) => path.join(piperDir(), `${name}.onnx`);

const downloads = new Map<string, Promise<void>>();
async function fetchTo(url: string, file: string) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10 * 60_000) });
  if (!res.ok) throw new Error(`Piper voice download answered ${res.status}: ${url}`);
  const tmp = `${file}.part`;
  await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
  await rename(tmp, file);
}

/** The model and its config are on disk (downloaded now when they are not); one download per voice at a time. */
export function ensurePiperVoice(name: string): Promise<void> {
  const have = stat(modelPath(name)).then(() => stat(`${modelPath(name)}.json`)).then(() => true, () => false);
  const job = async () => {
    if (await have) return;
    await mkdir(piperDir(), { recursive: true });
    await fetchTo(`${urlOf(name)}.onnx.json`, `${modelPath(name)}.json`);
    await fetchTo(`${urlOf(name)}.onnx`, modelPath(name));
  };
  let p = downloads.get(name);
  if (!p) { p = job().finally(() => downloads.delete(name)); downloads.set(name, p); }
  return p;
}

/** The settings page's Piper excludes, as [what, said instead] pairs (settings.ts excludesOf). */
export type Exclude = [string, string];
export type PiperOptions = { model: string; sampleRate: number; excludes?: Exclude[]; onSynthesized?: (text: string, audioMs: number) => void };

/** The text as Piper gets it, on one line. Piper's pronunciation step (eSpeak's, inside Piper) reads a full stop as "dot" when the next word
 * starts with a small letter after a closing bracket, a quote, a file name or a web address, and runs the two sentences together, rushed:
 * "…as you asked for). done, Athena." was said "asked for dot done Athena" in half its time (2026-10-23). A capital after ". ", and a space after
 * ")." with none, as in written text, make it a full stop again; not after "e.g." or "i.e." (with a capital, Piper spells them).
 * A full stop inside a word (README.md, example.com, stats.py) becomes a space: one voice (en_US-ryan-medium) says a whole sentence
 * with "dot" in it in about 60% of its time, garbled (5.4 s instead of 8.5 s, 2026-10-23); not when a single letter follows (e.g., ș.a.).
 * First, the excludes of the settings page: each one taken out (or said another way), capitals or not, so a new case needs no rebuild. */
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const piperText = (text: string, excludes: Exclude[] = []) => excludes.reduce((t, [what, said]) => t.replace(new RegExp(literal(what), 'giu'), () => said), text)
  .replace(/\s+/g, ' ')
  .replace(/([)\]"'”’])\.(?=\p{L})/gu, '$1. ')
  .replace(/(?<=[\p{L}\p{N}])\.(?=\p{L}{2})/gu, ' ')
  .replace(/(?<!(?:^|\P{L})\p{L}\.\p{L})\.( +)(\p{Ll})/gu, (_, gap: string, c: string) => `.${gap}${c.toUpperCase()}`);

export async function sampleRateOf(name: string): Promise<number> {
  const j = JSON.parse(await readFile(`${modelPath(name)}.json`, 'utf8')) as { audio?: { sample_rate?: number } };
  return j.audio?.sample_rate ?? 22050;
}

export class PiperTTS extends tts.TTS {
  label = 'piper.TTS';
  opts: PiperOptions;
  constructor(opts: PiperOptions) {
    super(opts.sampleRate, 1, { streaming: false });
    this.opts = opts;
  }
  synthesize(text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal): tts.ChunkedStream {
    return new PiperChunkedStream(this, text, connOptions, abortSignal);
  }
  stream(): tts.SynthesizeStream { throw new Error('piper is not streaming: the session wraps it'); }
}

class PiperChunkedStream extends tts.ChunkedStream {
  label = 'piper.ChunkedStream';
  private user: PiperTTS;
  constructor(user: PiperTTS, text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal) {
    super(text, user, connOptions, abortSignal);
    this.user = user;
  }
  protected async run() {
    try {
      const { model, sampleRate, onSynthesized } = this.user.opts;
      const pcm = await new Promise<Buffer>((resolve, reject) => {
        const p = spawn(HOME, ['--model', modelPath(model), '--output_raw'], { cwd: path.dirname(HOME) });
        const parts: Buffer[] = [];
        p.stdout.on('data', (d) => parts.push(d));
        p.on('error', reject);
        p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(parts)) : reject(new Error(`piper exited with ${code}`))));
        this.abortSignal.addEventListener('abort', () => p.kill(), { once: true });
        p.stdin.end(piperText(this.inputText, this.user.opts.excludes) + '\n');
      });
      onSynthesized?.(this.inputText, Math.round((pcm.length / 2 / sampleRate) * 1000));
      const requestId = shortuuid();
      const stream = new AudioByteStream(sampleRate, 1);
      const frames = [...stream.write(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length) as ArrayBuffer), ...stream.flush()];
      frames.forEach((frame, i) => this.queue.put({ requestId, segmentId: requestId, frame, final: i === frames.length - 1 }));
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      throw e;
    } finally {
      this.queue.close();
    }
  }
}
