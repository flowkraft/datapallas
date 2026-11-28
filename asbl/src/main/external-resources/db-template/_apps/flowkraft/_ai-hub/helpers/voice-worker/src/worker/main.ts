import { fileURLToPath } from 'node:url';
import { type JobContext, type JobProcess, Agent, AgentSession, AgentSessionEventTypes, ServerOptions, cli, defineAgent, log } from '@livekit/agents';
import { RoomEvent } from '@livekit/rtc-node';
import * as silero from '@livekit/agents-plugin-silero';
import { config, keyProxyToken, redact } from '../config.ts';
import { WhisperHttpSTT } from '../stt/whisperHttp.ts';
import { BatchingSTT } from '../stt/batch.ts';
import { EchoGate, EchoGatedVAD, tapAgentVoice } from '../stt/echoGate.ts';
import { AgentVoiceVolume, sendAgentVoiceThrough } from './agentVoiceVolume.ts';
import { prepareVoice, type LocalVoices } from '../tts/index.ts';
import type { VoiceSettings } from '../tts/settings.ts';
import { createTts } from '../tts/index.ts';
import { AppClient, type AgentInfo } from '../agent/turnClient.ts';
import { LangState } from '../spoken/lang.ts';
import { CallDiagnostics } from './diag.ts';
import { startSayServer } from '../tts/sayServer.ts';

/**
 * KEEP THIS AS A MINIMUM LAYER in front of the AI Hub and the agents: voice in, voice out, nothing more.
 *
 * The worker is audio only: it hears (VAD + speech to text, batch.ts) and forwards every utterance to the app, it speaks what the app tells it to (in the
 * voice of the agent it names), it stops at once when the user cuts in, and it reports what it really played. Everything else (who is
 * answered, the agents' queues, history, what the page shows) is the AI Hub's: /api/voice/worker/room.
 */

/** What the page puts into the dispatch of its room token (JSON): which agent the call is with and from which device. */
export type CallMeta = { agent: string; device: 'phone' | 'laptop' };
export function parseMeta(raw: string | undefined): CallMeta {
  let m: Partial<CallMeta> = {};
  try { m = JSON.parse(raw || '{}'); } catch { /* defaults */ }
  return { agent: typeof m.agent === 'string' && m.agent ? m.agent : config.defaultAgent, device: m.device === 'phone' ? 'phone' : 'laptop' };
}

type Speak = { id: number; turn: number; text: string; voiceId: string | null; lang?: 'en' | 'ro' };
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The words so far of a sound over the agents stop them from two words on: one word alone may be what Whisper made of an echo or a noise. */
const WORDS_SO_FAR_TO_CUT_IN = 2;
/** A look takes the GPU about 1.1 s (measured 2026-10-28, mostly the way there and back): one at a time, a look came only every ~1.5 s and the
 * two that cut came 6.5 s after the user began; two at a time they come every wordsSoFarEveryMs. */
const WORDS_SO_FAR_LOOKS_AT_ONCE = 2;
/** The user's words of one look at a sound are heard again in the next look (at least half of them, two at least): Whisper's words made up on
 * an echo or a noise change as more of the sound is heard, the user's stay. */
const heardAgain = (earlier: string[], now: string[]) => earlier.filter((w) => now.includes(w)).length >= Math.max(WORDS_SO_FAR_TO_CUT_IN, Math.ceil(earlier.length / 2));
/** The language the speech to text is told (the user's choice), its address (the key-proxy's `stt` service) and the worker's token for it
 * (read again each time: an account connected during the call counts from the next utterance). */
const whisperLanguage = (lang: 'ro' | 'en' | 'fr') => ({ language: lang, baseUrl: config.stt.url, apiKey: keyProxyToken() || 'none' });
/** A line's echo comes back through the user's phone up to this long after the line ended (the phone's and the network's delay). */
const ECHO_TAIL_MS = 1500;

export default defineAgent({
  // The Silero VAD model loads once per job process, before a call is given to it.
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load({ minSpeechDuration: 250, minSilenceDuration: 600, activationThreshold: config.barge.vadThreshold });
  },
  entry: async (ctx: JobContext) => {
    const logger = log();
    const meta = parseMeta(ctx.job.metadata);
    const room = ctx.job.room?.name ?? 'unknown-room';
    const app = new AppClient(config.app.url, config.app.apiKey);
    const diag = new CallDiagnostics(logger, { room, agent: meta.agent });
    diag.start();
    const agents = await app.agents().catch((e) => { logger.warn({ message: String(e) }, 'agent list unavailable'); return [] as AgentInfo[]; });
    const info = agents.find((a) => a.key === meta.agent);
    const publishUi = (m: Record<string, unknown>) => { void ctx.room.localParticipant?.publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: true, topic: 'voice-ui' }).catch(() => {}); };

    // every finished utterance gets a number the moment the user stops speaking (the app fixes its recipient then); the number follows it through Whisper
    let endSeq = 0;
    // what the app is told about the user's words goes in order: an utterance's speech-end (its recipient) always before its words
    let told: Promise<void> = Promise.resolve();
    const tell = (body: Record<string, unknown>) => { told = told.then(() => app.tell(body)); };
    // Whisper is told the language the user speaks (their choice on the page, English until they say otherwise): it never guesses. The size and hints are the ones chosen right now.
    let listen: 'ro' | 'en' | 'fr' = 'en';
    // The text mode: no voice in. The app says it (mode); it may say it before the session runs, so the answer is kept and applied again when the session has started.
    let textMode = false;
    const fromApp = await app.hints(listen);
    let sttStatsOn = !!fromApp.stats;
    // what the agents said in the last two minutes, and when each line was handed to the session and ended: their words come back through the
    // microphone are not the user's (whisperHttp.ts saysAgain, echoesLinesPlaying)
    const said: { id: number; text: string; at: number; endedAt?: number }[] = [];
    const whisper = new WhisperHttpSTT({
      // the user's language from the start, not only from the first utterance on: told Romanian while the agent spoke English, Whisper translated
      // the agent's echo, and the translation passed for the user's words (b19, 2026-10-28)
      ...whisperLanguage(listen), model: fromApp.model ?? config.stt.model, prompt: fromApp.prompt, gpu: fromApp.gpu, takesPrompt: fromApp.takesPrompt, verbose: fromApp.verbose,
      fallbacks: [],
      downMs: config.stt.downMs,
      enabled: () => !textMode,
      onHeard: () => diag.note('heard'), // the AI Hub keeps no clips of the user's voice
      onDropped: (d) => diag.note(`dropped-${d.why}`),
      onEngine: (gpu) => publishUi({ t: 'stt', on: true, gpu }),
      refresh: () => app.hints(listen).then((h) => { sttStatsOn = !!h.stats; return { gpu: h.gpu, takesPrompt: h.takesPrompt, verbose: h.verbose, ...whisperLanguage(listen), ...(h.model ? { model: h.model } : {}), ...(h.prompt !== undefined ? { prompt: h.prompt } : {}) }; }),
      // the Whisper GPU's words/second stats, while the AI Hub gathers them (Own GPUs): how long each call took and how many words came back, no text
      onTimed: (t) => { if (sttStatsOn) void app.sttStats({ onGpu: t.onGpu, model: t.model, words: t.text.split(/\s+/).filter(Boolean).length, ms: t.ms, seconds: Math.round(t.seconds * 10) / 10 }); },
      onFallback: (e) => logger.warn({ message: redact(e.message) }, 'speech to text: the first URL failed, trying the fallback'),
      agentWords: () => { while (said.length && said[0].at < Date.now() - 120000) said.shift(); return said.map((l) => l.text).join(' '); },
      agentLinesPlaying: (fromMs, toMs) => said.filter((l) => l.at <= toMs && (l.endedAt ?? Date.now()) + ECHO_TAIL_MS >= fromMs).map((l) => l.text).join(' '),
    });
    // the echo gate (stt/echoGate.ts): the agents' voice, come back through the user's microphone, is silence for the VAD and Whisper
    const gate = config.echo.on ? new EchoGate({ minCorr: config.echo.minCorr, talkOverDb: config.echo.talkOverDb, onEcho: (e) => diag.note('echo', `${e.corr.toFixed(2)} at ${e.lagMs} ms`) }) : undefined;
    const vad = gate ? new EchoGatedVAD(ctx.proc.userData.vad as silero.VAD, gate) : (ctx.proc.userData.vad as silero.VAD);
    // a sound over the agents turns them down until Whisper's verdict instead of pausing them (worker/agentVoiceVolume.ts says why)
    const agentVoiceVolume = config.barge.turnDownInsteadOfPause ? new AgentVoiceVolume(config.barge.turnedDownVolume) : undefined;

    // the voice of each agent comes from the settings page; the language of each sentence is picked by the speech itself
    const langState = new LangState('en');
    const voiceSettings = (await app.settings()) as VoiceSettings | undefined;
    const local: LocalVoices = { settings: voiceSettings, agentOf: (voiceId) => (voiceId ? agents.find((a) => a.voiceId === voiceId)?.key : meta.agent) };
    const firstVoice = info?.voiceId ?? meta.agent; // the AI Hub names each agent's voice by the agent's key
    await prepareVoice(local, firstVoice).catch((e) => logger.warn({ message: String(e) }, 'voice models unavailable'));
    const speaker = await createTts({ voiceId: firstVoice, state: langState, local, onSynthesized: (text, ms) => publishUi({ t: 'tts', text, ms }) }); // the real length of each sentence's audio: the page times its karaoke by it

    // ---- what the user says: Whisper's own queue (batch.ts), never waiting for the agents. Each call to Whisper takes every utterance that
    // waited, and its words go to the app at once, all of them in one message (the app gives an agent everything that waits for it, in one go).
    const batching = new BatchingSTT(whisper, vad, {
      // the app holds everything back from the agents while the user speaks, the moments the VAD silences their voice too (text mode: no voice in)
      onSpeaking: (on) => {
        if (textMode) return;
        if (on && (agentSpeaking || queued > 0 || pending.length > 0)) { overNow = maxTurn; soundsOverAgents++; hold(maxTurn); if (agentVoiceVolume) { agentVoiceVolume.turnDown(); diag.note('turned-down'); } } // a sound over the agents: Whisper decides
        if (!on && overNow !== undefined) { const upTo = overNow; overNow = undefined; verdict(upTo, false); } // ended with no utterance (the stream closed)
        tell({ room, action: 'speaking', on });
      },
      onSpeechEnd: () => {
        if (textMode) return undefined; // text mode: nothing the microphone carries is the user's
        const id = ++endSeq;
        if (overNow !== undefined) { over.set(id, overNow); overNow = undefined; }
        tell({ room, action: 'speech-end', id });
        return id;
      },
      onLines: (lines) => {
        verdict(overOf(lines.map((l) => l.ticket)), !textMode);
        if (textMode) return void tell({ room, action: 'unheard', tickets: lines.map((l) => l.ticket) }); // switched to text while Whisper worked: none of it is the user's
        diag.note('utterances', `${lines.length} line${lines.length === 1 ? '' : 's'}, ${lines.reduce((n, l) => n + l.text.length, 0)} ch`);
        tell({ room, action: 'utterances', lines, agent: meta.agent, device: meta.device });
      },
      onUnheard: (tickets) => {
        verdict(overOf(tickets), false);
        diag.note('unheard', `${tickets.length}`);
        tell({ room, action: 'unheard', tickets }); // the app stops holding typed lines behind them
      },
      onWorking: (on, n) => { diag.note(on ? 'stt-start' : 'stt-end', on ? `${n}` : ''); publishUi({ t: 'stt', on, ...(on ? { n } : {}) }); }, // the page shows how many messages this Whisper call has
      // Why: turned down, the agents spoke on over the user until the whole utterance had been heard, and they must stop when
      // the user speaks, never on their own echo or a noise. So a sound over them goes to the GPU Whisper every 0.75 s while it lasts, one call at
      // a time: the user's words in it (WORDS_SO_FAR_TO_CUT_IN, past every filter, the agents' echo too), heard again by the next look, stop
      // them. Heard again: on the first 1.5 s of an agent's echo Whisper once made up three words that passed every filter, and the next look
      // heard the echo right (b19, the echo gate off, 2026-10-28). Nothing of the user's: the agents are heard in full again. The utterance's
      // own verdict still comes (its words go to the app then).
      soundSoFarEverySeconds: config.barge.wordsSoFarEveryMs / 1000,
      onSoundSoFar: (sound, seconds) => {
        const upTo = overNow, thisSound = soundsOverAgents;
        if (textMode || upTo === undefined || upTo <= droppedUpTo || looksInFlight >= WORDS_SO_FAR_LOOKS_AT_ONCE) return;
        looksInFlight++;
        const thisLook = ++looksAsked;
        const toMs = Date.now();
        void whisper.wordsSoFar(sound, { fromMs: toMs - seconds * 1000, toMs }).then((judged) => {
          if (!judged) return; // no GPU, or no answer in time: the utterance's own verdict decides
          if (thisLook < newestLookAnswered) return; // a newer look has already answered: it heard more of the sound
          newestLookAnswered = thisLook;
          const words = key(judged.text).split(' ').filter(Boolean);
          const earlier = userWordsToHearAgain?.sound === thisSound ? userWordsToHearAgain.words : undefined;
          userWordsToHearAgain = undefined;
          if (words.length >= WORDS_SO_FAR_TO_CUT_IN) {
            if (earlier && heardAgain(earlier, words)) cutAgentsOff(upTo, 'barge-early');
            else { userWordsToHearAgain = { sound: thisSound, words }; diag.note('early-words', `${words.length} at ${seconds.toFixed(1)} s`); }
          } else if (!judged.text && thisSound === soundsOverAgents) { agentVoiceVolume?.restoreFull(); diag.note('early-none', judged.why ?? 'no words'); }
        }).catch(() => {}).finally(() => { looksInFlight--; });
      },
    });
    const session = new AgentSession({
      vad,
      stt: batching,
      tts: speaker,
      // turned down: only the verdict below stops the agent, on the user's words (session.interrupt); the session's own triggers, a sound or
      // words, are out of reach (not `enabled: false`: session.interrupt would then need force). Paused: a sound over the agent pauses it; it
      // goes on when no words came of it (verdict below), or after holdMs if Whisper never answers
      turnHandling: { turnDetection: 'vad', interruption: agentVoiceVolume
        ? { minDuration: Number.MAX_SAFE_INTEGER, minWords: Number.MAX_SAFE_INTEGER, resumeFalseInterruption: false }
        : { minDuration: config.barge.minMs, resumeFalseInterruption: true, falseInterruptionTimeout: config.barge.holdMs } },
      connOptions: { sttConnOptions: { maxRetry: 0, retryIntervalMs: 500, timeoutMs: 600000 }, ttsConnOptions: { maxRetry: 1, retryIntervalMs: 500, timeoutMs: 20000 } },
    });
    let lastApology = 0;
    const apologise = (message: string, where: string) => {
      logger.warn({ message: redact(message), where }, 'voice error');
      if (Date.now() - lastApology > 30000) { lastApology = Date.now(); publishUi({ t: 'notice', text: "Sorry, I couldn't hear that." }); }
    };
    whisper.updateOptions({ onError: (e) => apologise(e.message, 'stt') });
    session.on(AgentSessionEventTypes.Error, (ev) => apologise(String((ev.error as { error?: Error } | undefined)?.error?.message ?? ev.error ?? 'unknown'), 'session'));

    // ---- what the app tells to say: one line after another, in the voice it names; each is reported when it has been played (or dropped)
    let chain: Promise<void> = Promise.resolve();
    let voice: string | null | undefined;
    let last: { waitForPlayout?: () => Promise<void> } | undefined;
    let maxTurn = 0, droppedUpTo = 0, queued = 0, agentSpeaking = false;
    const pending: { id: number; key: string }[] = [];
    // The voice out queue: the replies (not their sentences) waiting behind the one being spoken; the page shows "Voice Out (n queued)".
    const lines: { id: number; turn: number }[] = [];
    let outShown = 0;
    const showOut = () => {
      const n = Math.max(0, new Set(lines.map((l) => l.turn)).size - 1);
      if (n !== outShown) { outShown = n; publishUi({ t: 'voice-out-queue', n }); }
    };
    const report = (id: number, text: string, interrupted: boolean, dropped: boolean) => {
      const saidLine = said.find((l) => l.id === id);
      if (saidLine && saidLine.endedAt === undefined) saidLine.endedAt = Date.now();
      const li = lines.findIndex((l) => l.id === id);
      if (li >= 0) { lines.splice(0, li + 1); showOut(); }
      const at = pending.findIndex((p) => p.id === id);
      if (at < 0) return;
      pending.splice(0, at + 1);
      diag.note(dropped ? 'dropped' : 'played', `#${id}${interrupted ? ' cut' : ''}`);
      void app.tell({ room, action: 'played', id, text, interrupted, dropped });
    };
    const speak = (m: Speak) => {
      diag.note('speak', `#${m.id} turn ${m.turn} ${m.text.length} ch`);
      maxTurn = Math.max(maxTurn, m.turn);
      lines.push({ id: m.id, turn: m.turn }); showOut();
      queued++;
      chain = chain.then(async () => {
        try {
          // a sound over the agents waits for Whisper: if it was the user's words, the lines it cut are not started. Turned down, the turn it was
          // made over goes on meanwhile, quieter; a later turn waits
          const goesOnTurnedDown = !!agentVoiceVolume && !!held && m.turn <= held.upTo;
          if (held && !goesOnTurnedDown) await held.done;
          if (m.turn <= droppedUpTo) { pending.push({ id: m.id, key: key(m.text) }); report(m.id, '', false, true); return; }
          const lang = m.lang === 'ro' ? 'ro' : 'en';
          if ((voice !== undefined && voice !== m.voiceId) || lang !== langState.current) await last?.waitForPlayout?.().catch(() => {}); // the earlier lines end in their own voice and language
          langState.current = lang; // the user's choice, never guessed from the words
          if (voice !== m.voiceId) { const v = m.voiceId ?? undefined; await prepareVoice(local, v).catch(() => {}); speaker.setVoice(v); voice = m.voiceId; }
          pending.push({ id: m.id, key: key(m.text) });
          said.push({ id: m.id, text: m.text, at: Date.now() });
          const h = session.say(m.text);
          last = h as typeof last;
          void (h.waitForPlayout?.() ?? Promise.resolve()).catch(() => {}).then(() => setTimeout(() => report(m.id, '', false, true), 800)); // still waiting then: it never played
        } catch (e) { report(m.id, '', false, true); logger.warn({ message: redact(String((e as Error).message ?? e)) }, 'speak failed'); }
        finally { queued--; }
      });
    };
    session.on(AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      const item = ev.item as { type?: string; role?: string; textContent?: string; interrupted?: boolean };
      if (item.type !== 'message' || item.role !== 'assistant') return;
      const k = key(item.textContent ?? '');
      if (!k) return;
      const at = pending.findIndex((p) => p.key.startsWith(k));
      if (at < 0) return;
      const target = pending[at];
      for (const skipped of pending.slice(0, at)) report(skipped.id, '', false, true); // lines the session dropped without playing them
      report(target.id, (item.textContent ?? '').trim(), item.interrupted === true, false);
    });
    session.on(AgentSessionEventTypes.AgentStateChanged, (ev) => { agentSpeaking = ev.newState === 'speaking'; });
    session.on(AgentSessionEventTypes.UserStateChanged, (ev) => { if (ev.oldState === 'speaking' && ev.newState !== 'speaking') userStopped = Date.now(); });

    // ---- the user cutting in (W3). A sound made over the agents turns them down at once (VOICE_BARGE_TURN_DOWN=off: pauses them, the session's
    // interruption) and holds back the lines of later turns; Whisper's verdict on it decides. Words: the user cut in, the agent stops, what is
    // queued is dropped and the app is told which turns are cut. No words (a noise, the agents' own echo, a phantom the filters dropped): the agent
    // is back at full volume (paused: goes on where it paused), and the lines after it go on.
    const over = new Map<number, number>(); // the utterances made over the agents (ticket) -> the last turn they would cut
    let overNow: number | undefined; // such a sound being made now (no ticket yet)
    let soundsOverAgents = 0; // how many such sounds began: a late answer about one of them leaves a later one alone
    let looksInFlight = 0, looksAsked = 0, newestLookAnswered = 0;
    let userWordsToHearAgain: { sound: number; words: string[] } | undefined; // the last look heard them: the next look of the same sound decides
    let held: { done: Promise<void>; release: () => void; upTo: number } | undefined;
    const hold = (upTo: number) => {
      if (held) { held.upTo = Math.max(held.upTo, upTo); return; }
      let open = () => {};
      const h = { done: new Promise<void>((r) => { open = r; }), release: () => { clearTimeout(timer); if (held === h) held = undefined; agentVoiceVolume?.restoreFull(); open(); }, upTo };
      const timer = setTimeout(h.release, config.barge.holdMs); // Whisper never answered: the lines go on (the session resumes after the same time)
      held = h;
    };
    /** The last turn these utterances would cut; undefined: none of them was made over the agents. */
    const overOf = (tickets: number[]) => {
      let upTo: number | undefined;
      for (const t of tickets) if (over.has(t)) { upTo = Math.max(upTo ?? 0, over.get(t) ?? 0); over.delete(t); }
      return upTo;
    };
    /** The user's words came over the agents: they stop, what is queued up to that turn is dropped, the app is told which turns are cut. Once
     * for a turn: after the words so far cut in (barge-early), the utterance's own verdict cuts nothing more (the later turns wait for it). */
    const cutAgentsOff = (upTo: number, how: 'barge' | 'barge-early') => {
      if (upTo <= droppedUpTo) return;
      droppedUpTo = upTo;
      diag.note(how, `up to turn ${upTo}`);
      tell({ room, action: 'barge', upTo }); // before the words: the app mutes those turns first
      try { session.interrupt(); } catch { /* not running */ }
    };
    const verdict = (upTo: number | undefined, heard: boolean) => {
      if (upTo !== undefined && heard) cutAgentsOff(upTo, 'barge');
      else if (upTo !== undefined) diag.note('barge-none', `turn ${upTo} goes on`);
      if (overNow !== undefined || over.size) return; // another sound over the agents still waits for its verdict
      held?.release();
      // no words: a paused agent goes on now (the session's own resume after a false interruption, without its wait), unless the user speaks
      // again; turned down, the release above gave it its full volume back
      if (!agentVoiceVolume && !heard && session.userState !== 'speaking') try { (session as unknown as { _activity?: { startFalseInterruptionTimer?: (ms: number) => void } })._activity?.startFalseInterruptionTimer?.(0); } catch { /* nothing paused */ }
    };

    // ---- the input reset: the session's speech-to-text input keeps one small promise reaction for every 10 ms audio frame, and lets them all go
    // only when that input restarts (Stop, or the end of the call). Letting go of a long call's worth blocks the job for seconds (16 min about 4 s,
    // 40 min about 45 s) and a job blocked 15 s is dropped ("voice worker crashed"). So the input is restarted in quiet moments, every 20 s at most:
    // the restart Stop makes, only when nobody speaks, nothing waits to be said, and no utterance waits for Whisper or is in it.
    let lastReset = Date.now(), userStopped = 0;
    const resetTimer = setInterval(() => {
      const now = Date.now();
      if (textMode || now - lastReset < config.inputResetMs || now - userStopped < 1500) return; // text mode: no audio reaches the input
      if (session.userState === 'speaking' || agentSpeaking || queued > 0 || batching.working) return;
      lastReset = now;
      const t0 = performance.now();
      try { session.clearUserTurn(); } catch { return; } // not running yet
      setTimeout(() => diag.note('input-reset', `${Math.round(performance.now() - t0)} ms`), 0);
    }, 1000);

    // ---- the app's commands (the call's data channel, from the server only): speak, stop, mode (the microphone on or off)
    ctx.room.on(RoomEvent.DataReceived, ((payload: Uint8Array, p: unknown, _k: unknown, topic: string) => {
      if (topic !== 'voice-ctl' || p) return; // only the server sends without a participant
      let m: { t?: string } & Partial<Speak> & { mode?: string };
      try { m = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
      if (m.t !== 'speak') diag.note(`ctl-${m.t}`, m.mode ?? '');
      if (m.t === 'speak' && typeof m.id === 'number' && typeof m.text === 'string') speak({ id: m.id, turn: Number(m.turn) || 0, text: m.text, voiceId: typeof m.voiceId === 'string' ? m.voiceId : null, lang: (m as { lang?: string }).lang === 'ro' ? 'ro' : 'en' });
      else if (m.t === 'listen' && ['ro', 'en', 'fr'].includes((m as { lang?: string }).lang as string)) { listen = (m as { lang: 'ro' | 'en' | 'fr' }).lang; whisper.updateOptions(whisperLanguage(listen)); whisper.prefetch(); }
      else if (m.t === 'stop') { try { session.interrupt(); } catch { /* not running */ } }
      else if (m.t === 'drop-voice') { batching.discard(); try { session.clearUserTurn(); } catch { /* not running */ } } // the user pressed stop: what Whisper has and what waits for it is thrown away
      else if (m.t === 'mode' && (m.mode === 'voice' || m.mode === 'text')) {
        textMode = m.mode === 'text';
        if (textMode) { droppedUpTo = maxTurn; overNow = undefined; over.clear(); held?.release(); try { session.interrupt(); } catch { /* not running */ } }
        try { session.input.setAudioEnabled(!textMode); } catch { /* not running: applied again after start */ }
      }
    }) as never);

    ctx.addShutdownCallback(async () => { clearInterval(resetTimer); diag.note('shutdown'); diag.stop(); await app.tell({ room, action: 'left' }); });
    // closeOnDisconnect off: a page that lost the call (a dead zone, a reload) joins it again as the same participant and is heard again (Rejoin);
    // the call ends when the app closes the room (leaving on purpose, or the user away for too long), which ends this job
    // the session's own user turns come from the same words (batch.ts) but nothing is done with them: the app has had the words already (onLines)
    await session.start({ agent: new Agent({ instructions: 'Voice front.' }), room: ctx.room, inputOptions: { closeOnDisconnect: false } });
    diag.watchSessionHost((session as unknown as { sessionHost?: unknown }).sessionHost);
    if (gate && !tapAgentVoice(session, gate)) logger.warn({ room }, 'echo gate: the agents\' audio output was not found, the microphone is not gated');
    if (agentVoiceVolume && !sendAgentVoiceThrough(session, agentVoiceVolume)) logger.warn({ room }, 'the agents\' audio output was not found: a sound over them cannot turn them down');
    if (textMode) { try { session.input.setAudioEnabled(false); } catch { /* the gates above still hold */ } } // text mode was asked for before the session ran
    await app.tell({ room, action: 'hello', agent: meta.agent, device: meta.device });
    logger.info({ room, agent: meta.agent }, 'call started');
  },
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startSayServer(); // "Read it aloud" in the plan window: the main process only, not each job process
  cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: config.agentName }));
}
