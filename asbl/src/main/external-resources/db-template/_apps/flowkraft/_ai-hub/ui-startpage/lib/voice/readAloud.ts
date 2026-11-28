import { planWords, type TimedWord } from "./karaoke";

/**
 * "Read it aloud" (R: a Plans slide, an agent tab's board card), sentence by sentence. The voice worker makes the audio of a text in one go
 * (/api/voice/say: about a second to start, then about half the audio's length), so the text is cut into sentences: the first one plays as soon
 * as it is made while the next ones are made, and each sentence is lit word by word with its real length (karaoke.ts). The sentences already
 * made are kept (a few dozen, the oldest go), and the slide shown and the next one are asked for beforehand (preload), so a press plays at
 * once. One voice at a time on the page; it pauses and goes on from where it was (pauseOrResume, the R key), the karaoke with it.
 */
export type Clip = { url: string; ms: number };
export type ReadState = { id: string; state: "loading" | "playing" | "paused"; chunks: string[]; at: number; words: TimedWord[]; el: number };

const CACHE_MAX = 40;
/** Requests to the worker at once from this page: preloads use two, a press may use a third (the worker takes three at most). */
const AT_ONCE = 2, AT_ONCE_URGENT = 3;
const FIRST_MAX = 120, CHUNK_MAX = 220, CHUNK_MIN = 30;

/** A long sentence is cut after a comma (or a ; : —) before `max` characters, else at a space. */
function cut(s: string, max: number): string[] {
  if (s.length <= max) return [s];
  const head = s.slice(0, max);
  const m = /^(.{40,}[,;:—–])\s/.exec(head) ?? /^(.{40,})\s/.exec(head);
  const at = m ? m[1].length : max;
  return [s.slice(0, at).trim(), ...cut(s.slice(at).trim(), CHUNK_MAX)];
}

/** The text (speakable: one line per heading, TODO or paragraph) as the pieces read one after the other. A line without its own end gets a full
 * stop (a pause); sentences end at . ! ? … before a capital, not after a number ("1. Build"); short pieces join the next one; the first is short. */
export function chunksOf(spoken: string): string[] {
  const sentences = spoken.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => (/[.!?…:;,]["')\]]*$/.test(l) ? l : `${l}.`))
    .flatMap((l) => l.split(/(?<=[^\d\s][.!?…]["')\]]*)\s+(?=["'(\[]?[A-Z0-9])/));
  const out: string[] = [];
  for (const s of sentences) {
    const last = out[out.length - 1], max = out.length <= 1 ? FIRST_MAX : CHUNK_MAX;
    if (last !== undefined && last.length < CHUNK_MIN && last.length + 1 + s.length <= max) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out.flatMap((c, i) => cut(c, i === 0 ? FIRST_MAX : CHUNK_MAX)).filter(Boolean);
}

// ---- the clips: made once, kept (oldest out), at most a few requests at once with a press first
const cache = new Map<string, Promise<Clip>>();
const queue: { key: string; urgent: boolean; go: () => void }[] = [];
let running = 0;
function pump() {
  for (;;) {
    const i = queue.findIndex((j) => j.urgent);
    const at = i >= 0 && running < AT_ONCE_URGENT ? i : running < AT_ONCE && queue.length ? 0 : -1;
    if (at < 0) return;
    const [job] = queue.splice(at, 1);
    running++;
    job.go();
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchClip(agent: string, text: string): Promise<Clip> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch("/api/voice/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ agent, text }) });
    if (r.status === 429 && attempt < 6) { await sleep(500 * (attempt + 1)); continue; } // the worker is busy (a call speaks too): a moment later
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `answered ${r.status}`); }
    const buf = await r.arrayBuffer();
    const v = new DataView(buf);
    const rate = buf.byteLength > 44 ? v.getUint32(24, true) || 22050 : 22050, channels = buf.byteLength > 44 ? v.getUint16(22, true) || 1 : 1;
    return { url: URL.createObjectURL(new Blob([buf], { type: "audio/wav" })), ms: ((buf.byteLength - 44) / 2 / channels / rate) * 1000 };
  }
}

/** The audio of one piece in `agent`'s voice: from the kept ones, or made now (`urgent`: before any preload that waits). */
export function clip(agent: string, text: string, urgent = false): Promise<Clip> {
  const key = `${agent}\n${text}`;
  const had = cache.get(key);
  if (had) {
    cache.delete(key); cache.set(key, had); // the most recent
    if (urgent) { const j = queue.find((x) => x.key === key); if (j) { j.urgent = true; pump(); } }
    return had;
  }
  const p = new Promise<Clip>((resolve, reject) => {
    queue.push({ key, urgent, go: () => fetchClip(agent, text).then(resolve, reject).finally(() => { running--; pump(); }) });
    pump();
  });
  p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
  cache.set(key, p);
  while (cache.size > CACHE_MAX) {
    const [oldKey, old] = cache.entries().next().value as [string, Promise<Clip>];
    cache.delete(oldKey);
    old.then((c) => URL.revokeObjectURL(c.url), () => {});
  }
  return p;
}

/** Preload: the first `n` pieces of a text, so that "Read it aloud" starts at once. */
export function preload(agent: string, spoken: string, n = 2): void {
  for (const c of chunksOf(spoken).slice(0, n)) void clip(agent, c).catch(() => {});
}

// ---- the reader: one at a time on the page
let current: { stop: () => void; pause: () => void; resume: () => void; paused: () => boolean } | undefined;
export function stopReading(): void { const s = current; current = undefined; s?.stop(); }
/** Pauses the reading, or goes on from where it was paused; false when nothing is being read. */
export function pauseOrResume(): boolean {
  if (!current) return false;
  if (current.paused()) current.resume(); else current.pause();
  return true;
}

/** Reads `spoken` in `agent`'s voice, piece after piece (the next two are made while one plays); `on` gets the state for the karaoke (undefined: done or stopped). */
export function startReading(id: string, agent: string, spoken: string, on: (s: ReadState | undefined) => void, onError: (message: string) => void): void {
  stopReading();
  const chunks = chunksOf(spoken);
  let stopped = false, paused = false, audio: HTMLAudioElement | undefined, timer: ReturnType<typeof setInterval> | undefined, wake: (() => void) | undefined, goOn: (() => void) | undefined;
  let last: ReadState = { id, state: "loading", chunks, at: 0, words: [], el: 0 };
  const report = (s: ReadState) => { last = s; on(s); };
  const stop = () => { stopped = true; audio?.pause(); if (timer) clearInterval(timer); wake?.(); goOn?.(); on(undefined); };
  const pause = () => { if (paused || stopped) return; paused = true; audio?.pause(); report({ ...last, state: "paused" }); };
  const resume = () => {
    if (!paused || stopped) return;
    paused = false;
    if (audio && !audio.ended) void audio.play().catch(() => {});
    const g = goOn; goOn = undefined; g?.();
    report({ ...last, state: audio && !audio.ended ? "playing" : "loading" });
  };
  current = { stop, pause, resume, paused: () => paused };
  if (!chunks.length) return stopReading();
  report(last);
  (async () => {
    for (let i = 0; i < chunks.length; i++) {
      for (let j = i + 1; j <= i + 2 && j < chunks.length; j++) void clip(agent, chunks[j], true).catch(() => {});
      const c = await clip(agent, chunks[i], true);
      if (stopped) return;
      if (paused) { await new Promise<void>((r) => (goOn = r)); if (stopped) return; } // paused between two pieces: on with the next when it goes on
      const a = (audio = new Audio(c.url)), words = planWords(chunks[i], c.ms);
      const ended = new Promise<void>((resolve, reject) => { wake = resolve; a.onended = () => resolve(); a.onerror = () => reject(new Error("the audio did not play")); });
      await a.play().catch((e) => { if (!paused && !stopped) throw e; }); // paused while it started: it plays on resume
      const tick = () => { if (!stopped) report({ id, state: paused ? "paused" : "playing", chunks, at: i, words, el: a.currentTime * 1000 }); };
      tick();
      timer = setInterval(tick, 80);
      await ended;
      clearInterval(timer);
      if (stopped) return;
    }
    if (current?.stop === stop) { current = undefined; on(undefined); }
  })().catch((e) => { if (stopped) return; if (current?.stop === stop) current = undefined; stopped = true; if (timer) clearInterval(timer); on(undefined); onError(String(e?.message || e)); });
}
