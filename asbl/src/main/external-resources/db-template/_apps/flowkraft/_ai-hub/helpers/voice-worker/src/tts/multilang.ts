import { tts, type APIConnectOptions } from '@livekit/agents';
import { LangState, type Lang } from '../spoken/lang.ts';

export type Pair = Record<Lang, tts.TTS>;

/**
 * One voice, two languages: each sentence goes to the English or the Romanian instance by the sentence's own language (letters and
 * common words), a short phrase with no clear signal takes the call's current language (decision 7). The voice can be swapped during
 * the call (an agent switch): the next sentence is synthesised with the new agent's voice.
 */
export class MultiLangTts extends tts.TTS {
  label = 'multilang.TTS';
  private pair: Pair;
  private make: (voiceId: string | undefined) => Pair;
  private state: LangState;
  voiceId: string | undefined;

  constructor(make: (voiceId: string | undefined) => Pair, voiceId: string | undefined, state: LangState) {
    const pair = make(voiceId);
    super(pair.en.sampleRate, 1, { streaming: false });
    this.make = make; this.pair = pair; this.voiceId = voiceId; this.state = state;
  }

  setVoice(voiceId: string | undefined) { if (voiceId === this.voiceId) return; this.voiceId = voiceId; this.pair = this.make(voiceId); }

  synthesize(text: string, connOptions?: APIConnectOptions, abortSignal?: AbortSignal): tts.ChunkedStream {
    return this.pair[this.state.resolve(text)].synthesize(text, connOptions, abortSignal);
  }
  stream(): tts.SynthesizeStream { throw new Error('MultiLangTts is not streaming: the session wraps it'); }
}
