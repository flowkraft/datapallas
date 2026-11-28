import { spawn } from 'node:child_process';
import { tts, shortuuid, AudioByteStream, type APIConnectOptions } from '@livekit/agents';

const SAMPLE_RATE = 22050; // what espeak-ng writes

export type EspeakOptions = { language: 'en' | 'ro'; speed?: number; /** an espeak voice variant (f3, m1 ...): the same language, another voice */ variant?: string; onSynthesized?: (text: string, audioMs: number) => void };

/** The simplest voice (and the fallback when the AI Hub does not answer): espeak-ng, English and Romanian. Not streaming: the framework wraps it. */
export class EspeakTTS extends tts.TTS {
  label = 'espeak.TTS';
  opts: EspeakOptions;

  constructor(opts: EspeakOptions) {
    super(SAMPLE_RATE, 1, { streaming: false });
    this.opts = { speed: 150, ...opts };
  }

  updateOptions(patch: Partial<EspeakOptions>) { this.opts = { ...this.opts, ...patch }; }

  synthesize(text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal): tts.ChunkedStream {
    return new EspeakChunkedStream(this, text, connOptions, abortSignal);
  }
  stream(): tts.SynthesizeStream { throw new Error('espeak is not streaming: the session wraps it'); }
}

class EspeakChunkedStream extends tts.ChunkedStream {
  label = 'espeak.ChunkedStream';
  private user: EspeakTTS;

  constructor(user: EspeakTTS, text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal) {
    super(text, user, connOptions, abortSignal);
    this.user = user;
  }

  protected async run() {
    try {
      const { language, speed, variant, onSynthesized } = this.user.opts;
      const voice = `${language === 'ro' ? 'ro' : 'en-us'}${variant ? `+${variant}` : ''}`;
      const wav = await new Promise<Buffer>((resolve, reject) => {
        const p = spawn('espeak-ng', ['-v', voice, '-s', String(speed), '--stdout', this.inputText]);
        const parts: Buffer[] = [];
        p.stdout.on('data', (d) => parts.push(d));
        p.on('error', reject);
        p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(parts)) : reject(new Error(`espeak-ng exited with ${code}`))));
        this.abortSignal.addEventListener('abort', () => p.kill(), { once: true });
      });
      const pcm = wav.subarray(44); // plain 44-byte header
      onSynthesized?.(this.inputText, Math.round((pcm.length / 2 / SAMPLE_RATE) * 1000));
      const requestId = shortuuid();
      const stream = new AudioByteStream(SAMPLE_RATE, 1);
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
