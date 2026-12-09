import { tts, shortuuid, AudioByteStream, type APIConnectOptions } from '@livekit/agents';
import { config, keyProxyToken } from '../config.ts';
import { piperText, type Exclude } from './piper.ts';

/**
 * Cloud voices: an OpenAI-compatible `/audio/speech` (OpenRouter's by default) through the key-proxy's `tts` service, which holds the account's
 * key; the worker shows its own token only. Asked for raw PCM (16-bit, mono, 24 kHz, as OpenAI's speech API gives it). The Piper excludes are
 * applied to the text too (the same settings page). Not streaming: the framework wraps it.
 */
export const CLOUD_RATE = 24000;
export type CloudOptions = { model: string; voice: string; excludes?: Exclude[]; onSynthesized?: (text: string, audioMs: number) => void; fetcher?: typeof fetch };

/** The speech of `text` as 16-bit PCM at CLOUD_RATE. */
export async function cloudSpeech(o: CloudOptions, text: string, signal?: AbortSignal): Promise<Buffer> {
  const token = keyProxyToken();
  if (!token) throw new Error('cloud voices: no account is connected for them yet (AI Providers)');
  const res = await (o.fetcher ?? fetch)(`${config.tts.url.replace(/\/+$/, '')}/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ model: o.model, voice: o.voice, input: piperText(text, o.excludes), response_format: 'pcm' }),
    signal: signal ?? AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`cloud voices answered ${res.status}: ${(await res.text()).slice(0, 120)}`);
  return Buffer.from(await res.arrayBuffer());
}

export class CloudTTS extends tts.TTS {
  label = 'cloud.TTS';
  opts: CloudOptions;
  constructor(opts: CloudOptions) {
    super(CLOUD_RATE, 1, { streaming: false });
    this.opts = opts;
  }
  synthesize(text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal): tts.ChunkedStream {
    return new CloudChunkedStream(this, text, connOptions, abortSignal);
  }
  stream(): tts.SynthesizeStream { throw new Error('the cloud voice is not streaming: the session wraps it'); }
}

class CloudChunkedStream extends tts.ChunkedStream {
  label = 'cloud.ChunkedStream';
  private tts: CloudTTS;
  constructor(tts: CloudTTS, text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal) {
    super(text, tts, connOptions, abortSignal);
    this.tts = tts;
  }
  protected async run() {
    try {
      const pcm = await cloudSpeech(this.tts.opts, this.inputText, this.abortSignal);
      const even = pcm.subarray(0, pcm.length - (pcm.length % 2));
      this.tts.opts.onSynthesized?.(this.inputText, Math.round((even.length / 2 / CLOUD_RATE) * 1000));
      const requestId = shortuuid();
      const stream = new AudioByteStream(CLOUD_RATE, 1);
      const frames = [...stream.write(even.buffer.slice(even.byteOffset, even.byteOffset + even.length) as ArrayBuffer), ...stream.flush()];
      frames.forEach((frame, i) => this.queue.put({ requestId, segmentId: requestId, frame, final: i === frames.length - 1 }));
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      throw e;
    } finally {
      this.queue.close();
    }
  }
}
