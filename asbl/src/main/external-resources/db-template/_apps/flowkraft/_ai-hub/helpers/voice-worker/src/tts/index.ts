import { LangState, type Lang } from '../spoken/lang.ts';
import { EspeakTTS } from './espeak.ts';
import { MultiLangTts, type Pair } from './multilang.ts';
import { existsSync, readFileSync } from 'node:fs';
import { PiperTTS, ensurePiperVoice, modelPath } from './piper.ts';
import { CloudTTS } from './cloud.ts';
import { cloudModelOf, cloudVoiceOf, engineOf, excludesOf, piperOf, speedOf, variantOf, type VoiceSettings } from './settings.ts';

export type VoiceTts = MultiLangTts;
export type SynthLog = (text: string, audioMs: number, lang: Lang, voiceId: string | undefined) => void;

/** The voices of a call: the settings document from the AI Hub (engine, a voice per agent) and which agent a voice id is. */
export type LocalVoices = {
  settings?: VoiceSettings;
  /** The agent whose voice this id is (the settings are kept per agent). */
  agentOf: (voiceId: string | undefined) => string | undefined;
};

/** Piper: the models of that agent's voice are on disk (downloaded now if they are not). Nothing to do for espeak or the cloud. */
export async function prepareVoice(local: LocalVoices, voiceId: string | undefined): Promise<void> {
  if (engineOf(local.settings) !== 'piper') return;
  const agent = local.agentOf(voiceId);
  for (const lang of ['en', 'ro'] as const) { const name = piperOf(local.settings, agent, lang); if (name) await ensurePiperVoice(name); }
}

/** The TTS of a call or of a `say`: the engine of the settings (espeak, Piper or the cloud) in the agent's voice; both languages. */
export async function createTts(opts: { voiceId?: string; state: LangState; onSynthesized?: SynthLog; local?: LocalVoices }): Promise<VoiceTts> {
  const settings = opts.local?.settings;
  const espeak = (voiceId: string | undefined, language: Lang) => new EspeakTTS({ language, speed: speedOf(settings), variant: variantOf(settings, opts.local?.agentOf(voiceId)), onSynthesized: (t, ms) => opts.onSynthesized?.(t, ms, language, voiceId) });
  const make = (voiceId: string | undefined): Pair => {
    const agent = opts.local?.agentOf(voiceId);
    const engine = engineOf(settings);
    if (engine === 'cloud') {
      // one cloud voice speaks both languages
      const cloud = (language: Lang) => new CloudTTS({ model: cloudModelOf(settings), voice: cloudVoiceOf(settings, agent), excludes: excludesOf(settings), onSynthesized: (t, ms) => opts.onSynthesized?.(t, ms, language, voiceId) });
      return { en: cloud('en'), ro: cloud('ro') };
    }
    if (engine === 'piper') {
      const pair = {} as Pair;
      for (const language of ['en', 'ro'] as const) {
        const model = piperOf(settings, agent, language);
        // a voice that is not on disk (a failed download) falls back to espeak: the call goes on
        pair[language] = model && existsSync(modelPath(model)) ? new PiperTTS({ model, sampleRate: readRate(model), excludes: excludesOf(settings), onSynthesized: (t, ms) => opts.onSynthesized?.(t, ms, language, voiceId) }) : espeak(voiceId, language);
      }
      return pair;
    }
    return { en: espeak(voiceId, 'en'), ro: espeak(voiceId, 'ro') };
  };
  return new MultiLangTts(make, opts.voiceId, opts.state);
}
/** The model's sample rate, read from its config next to it (22050 for medium and high voices). */
function readRate(model: string): number {
  try { return (JSON.parse(readFileSync(`${modelPath(model)}.json`, 'utf8')) as { audio?: { sample_rate?: number } }).audio?.sample_rate ?? 22050; } catch { return 22050; }
}
export { EspeakTTS };
