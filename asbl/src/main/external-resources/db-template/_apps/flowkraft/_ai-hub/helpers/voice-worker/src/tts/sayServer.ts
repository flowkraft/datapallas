import { createServer, type IncomingMessage, type Server } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { initializeLogger, loggerOptions } from '@livekit/agents';
import { config } from '../config.ts';
import { AppClient } from '../agent/turnClient.ts';
import { LangState, detectLang } from '../spoken/lang.ts';
import { createTts, prepareVoice, type LocalVoices } from './index.ts';
import type { VoiceSettings } from './settings.ts';

/**
 * "Read it aloud" (R in the AI Hub window: a plan's slide, a board's card): a piece of text spoken in an agent's voice, as a WAV, with no call
 * and without the agent (no turn, no tokens). The same engine and voice as in a call (the voice settings). Only the AI Hub asks, with the key
 * it shares with the worker:
 *   POST /say { agent, text } -> 200 audio/wav
 */
export const SAY_PORT = Number(process.env.VOICE_SAY_PORT || 8082);
export const SAY_MAX_CHARS = 4000;
/** A few at once at most: each one runs an espeak or piper process. */
const MAX_BUSY = 3;

class SayError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** 16-bit PCM in a plain 44-byte WAV header: what a browser's <audio> plays. */
export function wavOf(samples: Int16Array, rate: number, channels = 1): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** `text` in `agent`'s voice, as a WAV. English unless the text itself is clearly Romanian. */
export async function say(app: AppClient, agent: string, text: string): Promise<Buffer> {
  const [agents, settings] = await Promise.all([app.agents(), app.settings() as Promise<VoiceSettings | undefined>]);
  const info = agents.find((a) => a.key === agent);
  if (!info) throw new SayError(404, `There is no agent "${agent}".`);
  const local: LocalVoices = { settings, agentOf: (voiceId) => (voiceId ? agents.find((a) => a.voiceId === voiceId)?.key : agent) };
  const voiceId = info.voiceId ?? agent;
  await prepareVoice(local, voiceId).catch(() => {});
  if (!loggerOptions()) initializeLogger({ pretty: false, level: 'info' }); // the engines log through it; set by cli.runApp, but a say may come first
  const tts = await createTts({ voiceId, state: new LangState(detectLang(text) ?? 'en'), local });
  const frame = await tts.synthesize(text).collect();
  return wavOf(frame.data, frame.sampleRate, frame.channels);
}

const keyOk = (given: string) => {
  const a = Buffer.from(given), b = Buffer.from(config.app.apiKey);
  return !!config.app.apiKey && a.length === b.length && timingSafeEqual(Uint8Array.from(a), Uint8Array.from(b));
};
const bodyOf = (req: IncomingMessage, max: number) => new Promise<string>((resolve, reject) => {
  let s = '';
  req.on('data', (c) => { s += c; if (s.length > max) { reject(new SayError(413, 'too long')); req.destroy(); } });
  req.on('end', () => resolve(s));
  req.on('error', reject);
});

export function startSayServer(port = SAY_PORT): Server {
  const app = new AppClient(config.app.url, config.app.apiKey);
  let busy = 0;
  const server = createServer(async (req, res) => {
    const fail = (status: number, error: string) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error })); };
    if (req.method !== 'POST' || req.url !== '/say') return fail(404, 'POST /say only');
    if (!keyOk(String(req.headers['x-api-key'] || ''))) return fail(401, 'wrong key');
    if (busy >= MAX_BUSY) return fail(429, 'Too many at once: try again in a moment.');
    busy++;
    try {
      let body: { agent?: unknown; text?: unknown };
      try { body = JSON.parse(await bodyOf(req, SAY_MAX_CHARS * 4 + 200)); } catch (e) { throw e instanceof SayError ? e : new SayError(400, 'a JSON body { agent, text }'); }
      const agent = typeof body.agent === 'string' ? body.agent : '', text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!/^[a-z0-9-]{1,40}$/.test(agent) || !text) throw new SayError(400, 'agent and text are needed');
      if (text.length > SAY_MAX_CHARS) throw new SayError(413, `At most ${SAY_MAX_CHARS} characters at once.`);
      const audio = await say(app, agent, text);
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': audio.length, 'cache-control': 'no-store' });
      res.end(audio);
    } catch (e) {
      fail(e instanceof SayError ? e.status : 502, String((e as Error)?.message || e));
    } finally { busy--; }
  });
  server.on('error', (e) => console.warn(`say server: ${String(e)}`)); // a call never depends on it
  server.listen(port, '0.0.0.0');
  return server;
}
