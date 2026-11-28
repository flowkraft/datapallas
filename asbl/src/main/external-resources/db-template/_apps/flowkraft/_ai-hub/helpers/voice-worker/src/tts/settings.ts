// The voice settings document the AI Hub keeps (ui-startpage/src/services/voice/voiceSettings.ts) and the worker reads at the start of a call.
// The worker is forgiving: anything missing or odd falls back to espeak and the default voice; the AI Hub is the one that validates.
export type VoiceSettings = {
  version?: number;
  tts?: { engine?: string; espeak?: { speed?: number }; piper?: { excludes?: unknown }; cloud?: { model?: unknown } };
  voices?: Record<string, { gender?: string; espeak?: string; piper?: { en?: string; ro?: string }; cloud?: string }>;
};

export type LocalEngine = 'espeak' | 'piper' | 'cloud';
export const engineOf = (s?: VoiceSettings): LocalEngine => (s?.tts?.engine === 'piper' ? 'piper' : s?.tts?.engine === 'cloud' ? 'cloud' : 'espeak');
export const speedOf = (s?: VoiceSettings): number => { const v = s?.tts?.espeak?.speed; return typeof v === 'number' && v >= 80 && v <= 300 ? v : 150; };
/** espeak variant letters only (f3, m1, whisper ...): they go to the command line. */
export const variantOf = (s: VoiceSettings | undefined, agent: string | undefined): string | undefined => {
  const v = agent ? s?.voices?.[agent]?.espeak : undefined;
  return typeof v === 'string' && /^[A-Za-z0-9]{1,16}$/.test(v) ? v : undefined;
};
export const piperOf = (s: VoiceSettings | undefined, agent: string | undefined, lang: 'en' | 'ro'): string | undefined => {
  const v = agent ? s?.voices?.[agent]?.piper?.[lang] : undefined;
  return typeof v === 'string' && /^[a-z]{2}_[A-Z]{2}-[a-z0-9_]+-(medium|high)$/.test(v) ? v : undefined;
};
/** The cloud engine (the key-proxy's `tts` service, OpenRouter's `/audio/speech` by default): the model and the agent's voice. */
export const CLOUD_DEFAULT = { model: 'openai/gpt-4o-mini-tts-2025-12-15', voice: 'alloy' };
export const cloudModelOf = (s?: VoiceSettings): string => { const m = s?.tts?.cloud?.model; return typeof m === 'string' && /^[\w.:/-]{1,120}$/.test(m) ? m : CLOUD_DEFAULT.model; };
export const cloudVoiceOf = (s: VoiceSettings | undefined, agent: string | undefined): string => {
  const v = agent ? s?.voices?.[agent]?.cloud : undefined;
  return typeof v === 'string' && /^[\w.-]{1,60}$/.test(v) ? v : CLOUD_DEFAULT.voice;
};
/** The Piper excludes, one per line on the settings page: "what" (taken out of what Piper says) or "what => said instead". */
export const excludesOf = (s?: VoiceSettings): [string, string][] => {
  const v = s?.tts?.piper?.excludes;
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === 'string').slice(0, 200).map((line): [string, string] => {
    const at = line.indexOf('=>');
    return at < 0 ? [line.trim(), ''] : [line.slice(0, at).trim(), line.slice(at + 2).trim()];
  }).filter(([what]) => what.length > 0);
};
