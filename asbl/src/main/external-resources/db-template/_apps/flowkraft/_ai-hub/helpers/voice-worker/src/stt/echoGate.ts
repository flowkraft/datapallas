import { AudioFrame } from '@livekit/rtc-node';
import { VAD, type VADStream } from '@livekit/agents';
import type { ReadableStream } from 'node:stream/web';

/**
 * The echo gate: the agents' own voice, come back through the user's microphone (the browser's echo cancelling lets some
 * of it through), reaches neither the VAD nor Whisper; it is silence for them. The worker knows what it plays: every frame it sends to the room
 * passes here (agentSaid), kept as the loudness of 16 bands per 20 ms block. The microphone is cut in the same blocks. Where its last 300 ms
 * follow the agent's sound of a moment before, band by band, it is the echo, and its frames go on as silence. The call teaches the gate the
 * echo's delay (40 ms to 1.5 s: the network, the page's buffer, the loudspeaker and back; taken from an echo beyond doubt) and how loud it is at
 * most, band by band; until then nothing is silenced. The user's voice does not follow the agent's, and the user talking over it is louder
 * than the echo can be: both go on as they are. Where the echo is as loud as the user, a sound that follows the agent's is silenced whoever
 * makes it (tests/b20-echo-gate.ts measures how much). One gate per call, whoever speaks (one agent, or a meeting in several voices: all of it
 * leaves through the same track), whatever the device.
 */

const HOP_MS = 20; // one block
const BANDS = 16, LO_HZ = 250, HI_HZ = 4000; // speech, above the hum and below what the codec and noise suppression reshape
const FLOOR_DB = -90; // a band with no sound
const WINDOW = 15; // blocks compared: 300 ms
const MIN_LAG = 2, MAX_LAG = 75; // 40 ms to 1.5 s, in blocks
const RING = 128; // blocks kept: 2.56 s, more than the longest delay and a window
const ACTIVE_DB = -50; // the agent's sound counts from this level
const QUIET_DB = -65; // a microphone block this quiet is nothing to gate
const ROWS = 5; // a window needs this many blocks with sound (100 ms) to be compared
const LEARN_CORR = 0.75; // where the echo sits is learned only from blocks this surely echo
const SURE_CORR = 0.9; // beyond doubt
const LOCK_CORR = 0.9; // the echo's delay is taken from a block this surely echo
const DRIFT = 2; // once the delay is known, the echo is looked for this many blocks around it (40 ms)
const LEARNED = 25; // blocks learned before the user talking over the agent can be told
const SPAN = 3; // blocks the user's voice is looked for in: 60 ms (one block's bands waver by several dB)
const TALK_HANG = 15; // after the user's voice over the agent, 300 ms go on whatever: the gaps between syllables are not cut out
const BAND_HEARD_DB = -80; // a band of the microphone this quiet says nothing
const BAND_ACTIVE_DB = -70; // a band of the agent's sound this quiet teaches nothing
const TALK_OVER_BANDS = 3; // the user talking over the agent: this many bands well above the echo

type Block = { bands: Float32Array; level: number };
export type EchoGateOptions = {
  /** a block is the echo from this correlation with the agent's sound (0..1) */
  minCorr: number;
  /** a band of the microphone this many dB above where the echo sits is the user's voice (TALK_OVER_BANDS of them: the user talking over the agent) */
  talkOverDb: number;
  /** a stretch of echo begins (the call's statistics) */
  onEcho?: (e: { corr: number; lagMs: number }) => void;
  /** the clock (the tests' own) */
  now?: () => number;
};

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const dB = (e: number) => (e > 0 ? Math.max(FLOOR_DB, 10 * Math.log10(e)) : FLOOR_DB);

/** One sound (frames of any rate) cut in 20 ms blocks, each block's band loudness handed on. */
class Blocks {
  private onBlock: (b: Block) => void;
  private rate = 0;
  private n = 0;
  private buf = new Float32Array(0);
  private win = new Float32Array(0);
  private edges: number[] = [];
  private norm = 1;
  private re = new Float64Array(0);
  private im = new Float64Array(0);
  constructor(onBlock: (b: Block) => void) { this.onBlock = onBlock; }

  push(f: AudioFrame) {
    if (f.sampleRate !== this.rate) this.setRate(f.sampleRate);
    const d = f.data, ch = f.channels;
    for (let i = 0; i < f.samplesPerChannel; i++) {
      this.buf[this.n++] = d[i * ch] / 32768;
      if (this.n === this.buf.length) { this.n = 0; this.onBlock(this.analyse()); }
    }
  }

  private setRate(rate: number) {
    const block = Math.round((rate * HOP_MS) / 1000);
    let size = 1;
    while (size < block) size <<= 1;
    this.rate = rate; this.n = 0;
    this.buf = new Float32Array(block);
    this.win = Float32Array.from({ length: block }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (block - 1)));
    this.edges = Array.from({ length: BANDS + 1 }, (_, k) => Math.round((LO_HZ * (HI_HZ / LO_HZ) ** (k / BANDS) * size) / rate));
    this.norm = size * block * 0.09375; // a full-scale sine: 0 dB, whatever the rate
    this.re = new Float64Array(size); this.im = new Float64Array(size);
  }

  private analyse(): Block {
    const { re, im, buf, win } = this;
    re.fill(0); im.fill(0);
    for (let i = 0; i < buf.length; i++) re[i] = buf[i] * win[i];
    fft(re, im);
    const bands = new Float32Array(BANDS);
    let all = 0;
    for (let k = 0; k < BANDS; k++) {
      let e = 0;
      for (let j = this.edges[k]; j < Math.max(this.edges[k + 1], this.edges[k] + 1); j++) e += re[j] * re[j] + im[j] * im[j];
      all += e;
      bands[k] = dB(e / this.norm);
    }
    return { bands, level: dB(all / this.norm) };
  }
}

/** The blocks `rows` of the window that ends at block s, band by band less each band's mean (the loudspeaker and the room change a band's level,
 * not its course), into `out`; returns their energy. */
function centred(ring: Ring, s: number, rows: number[], out: Float32Array): number {
  const mean = new Float32Array(BANDS);
  rows.forEach((i, n) => { const b = ring.bandsAt(s - WINDOW + 1 + i); out.set(b, n * BANDS); for (let k = 0; k < BANDS; k++) mean[k] += b[k] / rows.length; });
  let e = 0;
  for (let i = 0; i < rows.length * BANDS; i++) { out[i] -= mean[i % BANDS]; e += out[i] * out[i]; }
  return e;
}

/**
 * Block numbers on the wall clock, counted from the samples since the sound began (or came back after a gap): when each block is heard. The
 * agent's frames are handed over up to 200 ms before they play (the room's audio queue fills at the start of each line), and a burst of late
 * frames keeps its spacing; only a block later than its count by more than 100 ms starts the count again.
 */
class Slots {
  private now: () => number;
  private last = -1e12;
  constructor(now: () => number) { this.now = now; }
  next(): number {
    const wall = Math.round(this.now() / HOP_MS);
    this.last = wall - this.last - 1 > 5 ? wall : this.last + 1;
    return this.last;
  }
}

/** The last RING blocks of one sound, by block number; a block never heard is silence. */
class Ring {
  private at = new Float64Array(RING).fill(-1);
  private bands = Array.from({ length: RING }, () => new Float32Array(BANDS));
  private levels = new Float32Array(RING);
  private static readonly SILENT = new Float32Array(BANDS).fill(FLOOR_DB);
  put(s: number, b: Block) { const i = s % RING; this.at[i] = s; this.bands[i].set(b.bands); this.levels[i] = b.level; }
  bandsAt(s: number): Float32Array { const i = s % RING; return this.at[i] === s ? this.bands[i] : Ring.SILENT; }
  levelAt(s: number): number { const i = s % RING; return this.at[i] === s ? this.levels[i] : FLOOR_DB; }
  /** what of this sound is still heard at block s, band by band: its blocks s-1..s+1 (the delay wavers), and its 200 ms before fading 3 dB a
   * block (a room's echo goes on a little after the sound) */
  heardAt(s: number): Float32Array {
    const p = new Float32Array(BANDS).fill(FLOOR_DB);
    for (let j = -1; j <= 10; j++) { const b = this.bandsAt(s - j), fade = j > 1 ? 3 * (j - 1) : 0; for (let k = 0; k < BANDS; k++) p[k] = Math.max(p[k], b[k] - fade); }
    return p;
  }
}

export class EchoGate {
  private opts: EchoGateOptions;
  private now: () => number;
  private agent = new Ring();
  private agentBlocks: Blocks;
  /** learned as the call goes: the echo's delay (blocks), and band by band how far under the agent's sound it is at most, but for one block in
   * ten (the loudspeaker, the room, the echo cancelling, which lets more or less of it through from moment to moment) */
  private lag = 0;
  private under = new Float32Array(BANDS);
  private seen = new Uint32Array(BANDS);
  private learned = 0;

  constructor(opts: EchoGateOptions) {
    this.opts = opts;
    this.now = opts.now ?? Date.now;
    const slots = new Slots(this.now);
    this.agentBlocks = new Blocks((b) => this.agent.put(slots.next(), b));
  }

  /** A frame the call sends to the room (any agent's voice), at the moment it leaves. */
  agentSaid(f: AudioFrame) { this.agentBlocks.push(f); }

  /** A filter for one microphone stream: each frame as it came, or silence while it is the agent's echo. */
  listener(): (f: AudioFrame) => AudioFrame {
    const mic = new Ring(), slots = new Slots(this.now);
    let echo = false, hang = 0, talk = 0;
    const blocks = new Blocks((b) => {
      const s = slots.next();
      mic.put(s, b);
      const j = this.judge(mic, s);
      if (j.talkOver) { talk = TALK_HANG; hang = 0; } else if (talk > 0) talk--;
      if (j.echo && !talk) { if (!echo) this.opts.onEcho?.({ corr: j.corr, lagMs: j.lag * HOP_MS }); hang = 3; }
      else if (hang > 0) hang--; // the echo's last 40 ms, after its sound no longer matches
      echo = hang > 0 && !talk;
    });
    return (f) => { blocks.push(f); return echo ? new AudioFrame(new Int16Array(f.data.length), f.sampleRate, f.channels, f.samplesPerChannel) : f; };
  }

  /** Is block s of this microphone the agent's echo? */
  private judge(mic: Ring, s: number): { echo: boolean; talkOver: boolean; corr: number; lag: number } {
    const no = { echo: false, talkOver: false, corr: 0, lag: 0 };
    const level = mic.levelAt(s);
    if (level < QUIET_DB) return no;
    let active = false; // the agent's sound within reach of this window: else nothing here can be its echo
    for (let t = s - MAX_LAG - WINDOW; t <= s - MIN_LAG && !active; t++) active = this.agent.levelAt(t) > ACTIVE_DB;
    if (!active) return no;
    // the window's blocks with sound (the echo cancelling lets the echo through in bursts: the quiet between says nothing), compared with the
    // agent's sound at each delay
    const rows: number[] = [];
    for (let i = 0; i < WINDOW; i++) if (mic.levelAt(s - WINDOW + 1 + i) >= QUIET_DB) rows.push(i);
    if (rows.length < ROWS) return no;
    const m = new Float32Array(rows.length * BANDS), r = new Float32Array(rows.length * BANDS);
    const mm = centred(mic, s, rows, m);
    if (mm === 0) return no;
    const corrs = new Float32Array(MAX_LAG + 1);
    let best = MIN_LAG;
    for (let l = MIN_LAG; l <= MAX_LAG; l++) {
      const yy = centred(this.agent, s - l, rows, r);
      let xy = 0;
      for (let i = 0; i < r.length; i++) xy += m[i] * r[i];
      corrs[l] = yy > 0 ? xy / Math.sqrt(mm * yy) : 0;
      if (corrs[l] > corrs[best]) best = l;
    }
    // the delay is taken from a sure echo; then only a sound that follows the agent's at that delay is its echo (the best of 74 delays
    // follows anything a little, the user's voice too)
    if (corrs[best] >= LOCK_CORR) this.lag = best;
    if (!this.lag) return { ...no, corr: corrs[best], lag: best };
    let lag = this.lag;
    for (let l = Math.max(MIN_LAG, this.lag - DRIFT); l <= Math.min(MAX_LAG, this.lag + DRIFT); l++) if (corrs[l] > corrs[lag]) lag = l;
    const corr = corrs[lag];
    // over the last 60 ms, band by band: the microphone, and the agent's sound then (its echo sits `under` it)
    const heard = new Float64Array(BANDS), said = new Float64Array(BANDS);
    for (let i = 0; i < SPAN; i++) {
      const h = mic.bandsAt(s - i), a = this.agent.heardAt(s - i - lag);
      for (let k = 0; k < BANDS; k++) { heard[k] += 10 ** (h[k] / 10) / SPAN; said[k] += 10 ** (a[k] / 10) / SPAN; }
    }
    // the user talking over the agent: bands of the microphone well above where the echo sits
    let above = 0;
    for (let k = 0; k < BANDS; k++) { heard[k] = dB(heard[k]); said[k] = dB(said[k]); }
    if (this.learned >= LEARNED) for (let k = 0; k < BANDS; k++) if (heard[k] > BAND_HEARD_DB && this.seen[k] && heard[k] - said[k] - this.under[k] > this.opts.talkOverDb) above++;
    const talkOver = above >= TALK_OVER_BANDS;
    if (corr >= LEARN_CORR && (!talkOver || corr >= SURE_CORR)) { // sure echo alone teaches where the echo sits (beyond doubt even if it seems the user: a wrong start must not lock the learning)
      for (let k = 0; k < BANDS; k++) {
        if (heard[k] <= BAND_HEARD_DB || said[k] <= BAND_ACTIVE_DB) continue;
        const d = heard[k] - said[k];
        this.under[k] = this.seen[k]++ ? this.under[k] + (d > this.under[k] ? 0.9 : -0.1) : d; // its 90th percentile, 1 dB a step
      }
      this.learned++;
    }
    // nothing is taken for the echo until its level is known: before, the user talking over it could not be told
    return { echo: this.learned >= LEARNED && corr >= this.opts.minCorr && !talkOver, talkOver, corr, lag };
  }
}

/** The VAD with the gate before each of its streams (the session's, and Whisper's queue's): both hear the echo as silence. */
export class EchoGatedVAD extends VAD {
  label: string;
  private inner: VAD;
  private gate: EchoGate;
  constructor(inner: VAD, gate: EchoGate) {
    super(inner.capabilities);
    this.inner = inner; this.gate = gate; this.label = inner.label;
  }
  stream(): VADStream {
    const s = this.inner.stream(), hear = this.gate.listener();
    const push = s.pushFrame.bind(s), update = s.updateInputStream.bind(s);
    s.pushFrame = (f: AudioFrame) => push(hear(f));
    s.updateInputStream = (src: ReadableStream<AudioFrame>) => update(src.pipeThrough(new TransformStream<AudioFrame, AudioFrame>({ transform: (f, c) => c.enqueue(hear(f)) })) as ReadableStream<AudioFrame>);
    return s;
  }
}

/** Every frame the session sends to the room passes the gate on its way out (its audio source: what is really played, not what is paused). */
export function tapAgentVoice(session: unknown, gate: EchoGate): boolean {
  const src = (session as { _roomIO?: { participantAudioOutput?: { audioSource?: { captureFrame: (f: AudioFrame) => Promise<void> } } } })._roomIO?.participantAudioOutput?.audioSource;
  if (!src) return false;
  const send = src.captureFrame.bind(src);
  src.captureFrame = (f: AudioFrame) => { gate.agentSaid(f); return send(f); };
  return true;
}
