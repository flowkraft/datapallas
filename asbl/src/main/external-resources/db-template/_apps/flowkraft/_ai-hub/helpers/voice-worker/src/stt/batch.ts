import { stt, VADEventType, type APIConnectOptions, type AudioBuffer, type VAD, type VADStream } from '@livekit/agents';
import { AudioFrame } from '@livekit/rtc-node';
import type { WhisperHttpSTT } from './whisperHttp.ts';

/** What the worker does with the utterances and their words (main.ts). */
export type BatchHooks = {
  /** The user began (true) or stopped (false) speaking, by the VAD: the app holds everything back from the agents meanwhile. Stopped comes after onSpeechEnd. */
  onSpeaking?: (on: boolean) => void;
  /** The user stopped speaking: the number the app knows ttheir utterance by (it fixes its recipient now); undefined = it is not transcribed (text mode). */
  onSpeechEnd: () => number | undefined;
  /** The words of one Whisper call: one line per utterance that said something, in the order they were spoken. */
  onLines: (lines: { text: string; ticket: number }[]) => void;
  /** The utterances that gave no words (silence, noise, a failed call, or thrown away by stop): the app keeps no place for them any more (it holds a
   * typed line behind an utterance still in Whisper, so that the agents get the lines in the order they were said). Each ticket is reported once:
   * in onLines or here. */
  onUnheard?: (tickets: number[]) => void;
  /** true when a Whisper call starts, with how many utterances it takes (each call says it again); false when nothing is left for Whisper. The page shows "whispering (3 messages, Ns) ..." meanwhile. */
  onWorking?: (on: boolean, n: number) => void;
  /** The sound of the utterance still being made (its last SOUND_SO_FAR_MAX_SECONDS at most, and how long that is), every
   * soundSoFarEverySeconds of it: the worker asks Whisper about it before the utterance ends (main.ts). Absent or 0: never. */
  onSoundSoFar?: (sound: AudioFrame[], seconds: number) => void;
  soundSoFarEverySeconds?: number;
};

/** The sound so far handed over is its last seconds only: what the user says now decides, not an echo or a noise before it. With 6 s, the user's
 * first words over an agent's echo weighed too little against it: the agent was stopped 9 s after the user began (b19, 2026-10-28). */
const SOUND_SO_FAR_MAX_SECONDS = 3;

type Clip = { frames: AudioFrame[]; ticket: number; speechEndTime: number; seconds: number };
const secondsOf = (frames: AudioFrame[]) => frames.reduce((n, f) => n + f.samplesPerChannel / f.sampleRate, 0);
/** The VAD's frames are views of its own buffers, which the next audio writes over: what is kept must be copied at once. */
const copyOf = (f: AudioFrame) => new AudioFrame(f.data.slice(), f.sampleRate, f.channels, f.samplesPerChannel);

/**
 * Whisper's own queue, apart from the agents. The VAD cuts the microphone into utterances; each waits here, and Whisper always gets ALL the
 * ones that waited, in one call (WhisperHttpSTT.transcribeAll), the moment its previous call is back: 1, 2, 20 or 200, never one by one, and
 * whatever the agents are doing (nothing here waits for them). The words go to the app at once (onLines), and to the session as before (its
 * interruption logic reads them).
 *
 * It replaces the framework's StreamAdapter, which awaited Whisper inside its VAD loop: one utterance per call, each one waiting for the one
 * before. The queue lives here, not in the stream: the session restarts its stream (clearUserTurn) and the utterances waiting must not go with it.
 */
export class BatchingSTT extends stt.STT {
  label = 'whisper.batch';
  private whisper: WhisperHttpSTT;
  private vad: VAD;
  private hooks: BatchHooks;
  private pending: Clip[] = [];
  private busy = false;
  private streams: BatchStream[] = [];

  constructor(whisper: WhisperHttpSTT, vad: VAD, hooks: BatchHooks) {
    super({ streaming: true, interimResults: false });
    this.whisper = whisper;
    this.vad = vad;
    this.hooks = hooks;
  }

  /** An utterance waits for Whisper or is in it. */
  get working(): boolean { return this.busy || this.pending.length > 0; }

  stream(options?: { connOptions?: APIConnectOptions }): stt.SpeechStream {
    const s = new BatchStream(this, this.vad, options?.connOptions);
    this.streams.push(s);
    return s;
  }

  /** Not used by the session (it streams); one clip alone. */
  protected async _recognize(buffer: AudioBuffer): Promise<stt.SpeechEvent> { return this.whisper.recognize(buffer); }

  /** The user pressed stop: what waits for Whisper and what it is working on are thrown away; they become no words at all. */
  discard() {
    const gone = this.pending.map((c) => c.ticket);
    this.pending = [];
    this.whisper.cut(); // the call in Whisper ends with no words: its tickets are reported by pump()
    if (gone.length) try { this.hooks.onUnheard?.(gone); } catch { /* the app is told by its own client, which never throws */ }
  }

  /** @internal BatchStream: the user began to speak; the settings for the next call are read meanwhile. */
  speechStarted() {
    this.whisper.prefetch();
    try { this.hooks.onSpeaking?.(true); } catch { /* the app is told by its own client, which never throws */ }
  }
  /** @internal BatchStream: the user stopped speaking (after their utterance got its number), or the stream closed while they spoke. */
  speechStopped() { try { this.hooks.onSpeaking?.(false); } catch { /* the app is told by its own client, which never throws */ } }

  /** @internal BatchStream: an utterance ended; it joins the queue, and Whisper gets it now if it is free. */
  speechEnded(frames: AudioFrame[], speechEndTime: number) {
    if (!frames.length) return; // no sound: no ticket either (the app would keep a place for words that never come)
    const ticket = this.hooks.onSpeechEnd();
    if (ticket === undefined) return;
    this.pending.push({ frames, ticket, speechEndTime, seconds: secondsOf(frames) });
    void this.pump();
  }

  /** @internal BatchStream: how often the sound of an utterance still being made is handed over (0: never). */
  get soundSoFarEverySeconds(): number { return this.hooks.onSoundSoFar ? this.hooks.soundSoFarEverySeconds ?? 0 : 0; }
  /** @internal BatchStream: the sound of the utterance still being made. */
  soundSoFar(sound: AudioFrame[], seconds: number) { try { this.hooks.onSoundSoFar?.(sound, seconds); } catch { /* a check ahead of the utterance's own: never stops the stream */ } }

  /** @internal BatchStream: closed (the session restarted its input, or the call ended). */
  forget(s: BatchStream) { this.streams = this.streams.filter((x) => x !== s); }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.pending.length) {
        const batch = this.take();
        try { this.hooks.onWorking?.(true, batch.length); } catch { /* a display hint only */ }
        let texts: string[] = [];
        try { texts = await this.whisper.transcribeAll(batch.map((c) => c.frames), batch.map((c) => ({ fromMs: c.speechEndTime - c.seconds * 1000, toMs: c.speechEndTime }))); }
        catch { /* every Whisper failed: the user has been told (its onError); these utterances are lost, the next ones are tried again */ }
        const all = batch.map((c, i) => ({ ...c, text: (texts[i] ?? '').trim() }));
        const unheard = all.filter((l) => !l.text).map((l) => l.ticket);
        if (unheard.length) try { this.hooks.onUnheard?.(unheard); } catch { /* the app is told by its own client, which never throws */ }
        const lines = all.filter((l) => l.text);
        if (!lines.length) continue;
        try { this.hooks.onLines(lines.map(({ text, ticket }) => ({ text, ticket }))); } catch { /* the app is told by its own client, which never throws */ }
        const to = this.streams[this.streams.length - 1];
        for (const l of lines) to?.final(l.text, this.whisper.options.language, l.seconds, l.speechEndTime);
      }
    } finally {
      this.busy = false;
      try { this.hooks.onWorking?.(false, 0); } catch { /* a display hint only */ }
    }
  }

  /** Everything waiting, in order; clips are joined in one sound, so a clip of another rate (never seen: one microphone track) waits for the next call. */
  private take(): Clip[] {
    const kind = (c: Clip) => `${c.frames[0].sampleRate}/${c.frames[0].channels}`;
    const first = kind(this.pending[0]);
    const other = this.pending.findIndex((c) => kind(c) !== first);
    return this.pending.splice(0, other < 0 ? this.pending.length : other);
  }
}

/** The session's stream: the VAD over the microphone (as the framework's StreamAdapterWrapper), handing each utterance to BatchingSTT without waiting for Whisper. */
class BatchStream extends stt.SpeechStream {
  label = 'whisper.batch.stream';
  private user: BatchingSTT;
  private vadStream: VADStream;
  /** Between the VAD's start and end of speech: a stream closed meanwhile still says the user stopped. */
  private inSpeech = false;
  /** The utterance being made (copies, its last SOUND_SO_FAR_MAX_SECONDS), all its seconds, and at how many of them it is handed over next. */
  private soundSoFar: AudioFrame[] = [];
  private soundSoFarSeconds = 0;
  private nextSoundSoFarAt = Infinity;

  constructor(user: BatchingSTT, vad: VAD, connOptions?: APIConnectOptions) {
    super(user, undefined, connOptions);
    this.user = user;
    this.vadStream = vad.stream();
  }

  /** The words of one utterance, for the session. */
  final(text: string, language: string, seconds: number, speechEndTime: number) {
    this.put({ type: stt.SpeechEventType.FINAL_TRANSCRIPT, alternatives: [{ text, language: language as never, startTime: 0, endTime: seconds, confidence: 1 }], speechEndTime });
  }

  private put(ev: stt.SpeechEvent) { if (!this.output.closed) this.output.put(ev); }

  close() {
    super.close();
    this.endSoundSoFar();
    this.vadStream.close();
    this.user.forget(this);
    if (this.inSpeech) { this.inSpeech = false; this.user.speechStopped(); }
  }

  // the events go straight to the output (as in the StreamAdapterWrapper)
  protected async monitorMetrics(): Promise<void> { return; }

  protected async run(): Promise<void> {
    const forward = async () => {
      for await (const input of this.input) {
        if (input === stt.SpeechStream.FLUSH_SENTINEL) this.vadStream.flush();
        else this.vadStream.pushFrame(input as AudioFrame);
      }
      try { this.vadStream.endInput(); } catch { /* the stream was closed meanwhile */ }
    };
    const listen = async () => {
      for await (const ev of this.vadStream) {
        if (ev.type === VADEventType.START_OF_SPEECH) {
          this.put({ type: stt.SpeechEventType.START_OF_SPEECH });
          this.inSpeech = true;
          this.startSoundSoFar(ev.frames);
          this.user.speechStarted();
        } else if (ev.type === VADEventType.INFERENCE_DONE) {
          if (this.inSpeech) this.addToSoundSoFar(ev.frames);
        } else if (ev.type === VADEventType.END_OF_SPEECH) {
          this.endSoundSoFar();
          const speechEndTime = Date.now() - ev.silenceDuration - ev.inferenceDuration;
          // copied NOW: the VAD's frames are a view of its own buffer, which the next 32 ms of audio and the next utterance write over. Until
          // 2026-10-22 an utterance that waited while the user spoke again was sent with the next one's audio (the same words twice: 5 of
          // 1,225 pairs of saved clips held identical samples).
          const frames = ev.frames.map(copyOf);
          this.put({ type: stt.SpeechEventType.END_OF_SPEECH, speechEndTime } as stt.SpeechEvent);
          this.user.speechEnded(frames, speechEndTime);
          if (this.inSpeech) { this.inSpeech = false; this.user.speechStopped(); }
        }
      }
    };
    await Promise.all([forward(), listen()]);
  }

  /** The start of speech carries the sound up to now (the VAD's padding before it too); each inference after it, the next few ms. */
  private startSoundSoFar(frames: AudioFrame[]) {
    const every = this.user.soundSoFarEverySeconds;
    if (!(every > 0)) return;
    this.soundSoFar = frames.map(copyOf);
    this.soundSoFarSeconds = secondsOf(this.soundSoFar);
    this.nextSoundSoFarAt = this.soundSoFarSeconds + every;
  }
  private addToSoundSoFar(frames: AudioFrame[]) {
    if (this.nextSoundSoFarAt === Infinity) return;
    for (const f of frames) { this.soundSoFar.push(copyOf(f)); this.soundSoFarSeconds += f.samplesPerChannel / f.sampleRate; }
    let kept = secondsOf(this.soundSoFar);
    while (this.soundSoFar.length > 1 && kept > SOUND_SO_FAR_MAX_SECONDS) kept -= secondsOf([this.soundSoFar.shift()!]);
    if (this.soundSoFarSeconds < this.nextSoundSoFarAt) return;
    this.nextSoundSoFarAt = this.soundSoFarSeconds + this.user.soundSoFarEverySeconds;
    this.user.soundSoFar([...this.soundSoFar], kept);
  }
  private endSoundSoFar() { this.soundSoFar = []; this.soundSoFarSeconds = 0; this.nextSoundSoFarAt = Infinity; }
}
