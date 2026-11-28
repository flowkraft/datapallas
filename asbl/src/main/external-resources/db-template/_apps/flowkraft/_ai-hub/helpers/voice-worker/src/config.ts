// All worker settings come from the environment (the compose gives them) and from the AI Hub at each call's start (voices, hints, the
// speech to text model); nothing else is read from a file but the key-proxy token below.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const env = process.env;
/** The worker's token for the key-proxy (keys.json callers.voice-worker), written by the AI Hub when an account that serves speech is connected
 * (AI Providers). Read at each use: connected after the worker started, it works from the next utterance on. '' while there is none. */
export const keyProxyToken = (): string => { try { return readFileSync(env.VOICE_KEY_PROXY_TOKEN_FILE || '/run/key-proxy/voice-worker.token', 'utf8').trim(); } catch { return ''; } };
export const config = {
  agentName: env.VOICE_AGENT_NAME || 'ai-hub-voice',
  /** Speech to text: the key-proxy's `stt` service (an OpenAI-compatible `/audio/transcriptions`, OpenRouter by default), the model the AI Hub
   * names at each call's start (hints). No local Whisper. */
  stt: {
    url: env.VOICE_STT_URL || 'http://flowkraft-ai-hub-letta-code:8080/stt',
    model: env.VOICE_STT_MODEL || 'deepgram/nova-3',
    /** After a failed request the URL is not tried again for this long (a dead server must not cost a timeout per turn). */
    downMs: Number(env.VOICE_STT_DOWN_MS || 30000),
  },
  /** Cloud voices: the key-proxy's `tts` service (an OpenAI-compatible `/audio/speech`), used when the voice settings choose the cloud engine. */
  tts: { url: env.VOICE_TTS_URL || 'http://flowkraft-ai-hub-letta-code:8080/tts' },
  /** The AI Hub: the agent list, the voice settings, the hints, and the call's brain (/api/voice/worker/*). Its key is a hash of the LiveKit
   * secret both already share (the secret itself never travels). */
  app: { url: env.VOICE_APP_URL || 'http://flowkraft-ai-hub-frend:3000', apiKey: env.LIVEKIT_API_SECRET ? createHash('sha256').update(`voice-worker:${env.LIVEKIT_API_SECRET}`).digest('hex') : '' },
  /** Barge-in: how long the user must speak to pause the agent, the VAD's speech threshold, and how long the paused agent and the lines
   * after it wait for the speech to text's verdict on that sound at most (words cut the agent off, none and it goes on: main.ts).
   * turnDownInsteadOfPause (VOICE_BARGE_TURN_DOWN=off for the pause): the agent goes on at turnedDownVolume until the verdict
   * (worker/agentVoiceVolume.ts). wordsSoFarEveryMs: how often the sound over the agents goes to the GPU Whisper while it lasts, so that the
   * user's words stop them before the utterance ends (0: only the utterance's own verdict). */
  barge: { minMs: Number(env.VOICE_BARGE_MIN_MS || 500), vadThreshold: Number(env.VOICE_VAD_THRESHOLD || 0.5), holdMs: Number(env.VOICE_BARGE_HOLD_MS || 6000),
    turnDownInsteadOfPause: env.VOICE_BARGE_TURN_DOWN !== 'off', turnedDownVolume: Number(env.VOICE_BARGE_TURNED_DOWN_VOLUME || 0.33),
    wordsSoFarEveryMs: Number(env.VOICE_BARGE_WORDS_SO_FAR_EVERY_MS ?? 750) },
  /** The echo gate (stt/echoGate.ts): the agents' voice, come back through the microphone, is silence for the VAD and the speech to text.
   * minCorr: how closely the microphone must follow the agent's sound; talkOverDb: how far above the echo's level the user talking over it is. */
  echo: { on: env.VOICE_ECHO_GATE !== 'off', minCorr: Number(env.VOICE_ECHO_MIN_CORR || 0.7), talkOverDb: Number(env.VOICE_ECHO_TALK_OVER_DB || 8) },
  /** How often, at most, the speech input is restarted in a quiet moment (see the input reset in the worker). */
  inputResetMs: Number(env.VOICE_INPUT_RESET_MS || 20000),
  defaultAgent: env.VOICE_DEFAULT_AGENT || 'athena',
};

/** Every configured secret, so that an error text that carries one (a URL with a key, a header) never reaches a log or the page. */
export function redact(text: string): string {
  const secrets = [env.LIVEKIT_API_SECRET, env.LIVEKIT_API_KEY, config.app.apiKey, keyProxyToken()]
    .filter((v): v is string => !!v && v.length >= 6 && v !== 'none');
  let out = text;
  for (const v of secrets) out = out.split(v).join('***');
  return out.replace(/(Bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/g, '$1***').replace(/([?&](?:key|api_key|token|access_token)=)[^&\s"']+/gi, '$1***');
}
