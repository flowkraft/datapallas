import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

/*
 * The audio of an utterance is a 16 kHz mono WAV: 32 KB for every second, 380 KB for a sentence of twelve seconds. To the local Whisper that is nothing (same machine network), but to a
 * rented GPU far away it is the whole delay: measured 2026-10-12, a machine whose upload ran at 16 to 60 KB/s took 15.7 s to receive the WAV of one sentence and 1.2 to 4 s for the
 * same speech as Opus (23 KB), with the same words back. So what goes to the cloud GPU is Opus in an Ogg file, made with the ffmpeg that comes with the LiveKit agents package
 * (it has the Opus encoder). The bitrate is a trade between speed and words, measured on 11 of the user's real clips (131 words, Whisper large-v3-turbo on the GPU, the words that
 * differ from what the lossless WAV gives; Whisper is deterministic, the same file always gives the same words): 12 kbit/s 15%, 16: 11%, 24: 7.6%, 32: 7.6%, 48: 6.9%, 64: 3.8%,
 * 96: 1.5% (63 KB a clip). 64 is the default (37 KB for a sentence, nearly the whole gain in accuracy); the Team page setting (GPU Whisper, Opus compression) decides, sent with every refresh; VOICE_OPUS_KBPS is only the fallback when the app does not say. When that is not possible (another platform, an error, a time out) the caller sends the WAV as before: slower, never broken.
 */
const ffmpegPath = (): string | undefined => { try { return (createRequire(import.meta.url)('@livekit/av') as { getFfmpegPath(): string | undefined }).getFfmpegPath(); } catch { return undefined; } };

const kbps = (want?: number) => { const n = Math.round(Number(want ?? process.env.VOICE_OPUS_KBPS)); return n >= 8 && n <= 256 ? n : 64; };

/** The WAV as Opus in Ogg (64 kbit/s by default, tuned for speech), or undefined when it could not be made. */
export function encodeOpus(wav: Buffer, timeoutMs = 5000, bitrateKbps?: number): Promise<Buffer | undefined> {
  const bin = process.env.VOICE_FFMPEG || ffmpegPath();
  if (!bin) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: Buffer | undefined) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    let p: ReturnType<typeof spawn>;
    try { p = spawn(bin, ['-hide_banner', '-loglevel', 'error', '-f', 'wav', '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', `${kbps(bitrateKbps)}k`, '-application', 'voip', '-f', 'ogg', 'pipe:1'], { stdio: ['pipe', 'pipe', 'ignore'] }); }
    catch { return resolve(undefined); }
    const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* gone */ } finish(undefined); }, timeoutMs);
    const out: Buffer[] = [];
    p.stdout!.on('data', (c: Buffer) => out.push(c));
    p.on('error', () => finish(undefined));
    p.on('close', (code) => { const b = Buffer.concat(out as unknown as Uint8Array[]); finish(code === 0 && b.length > 0 && b.subarray(0, 4).toString() === 'OggS' ? b : undefined); });
    p.stdin!.on('error', () => { /* ffmpeg ended early: close decides */ });
    p.stdin!.end(wav);
  });
}
