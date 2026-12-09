// The speech to text's own queue (src/stt/batch.ts) and one request for many utterances (whisperHttp.ts transcribeAll), against a stub
// transcription server that counts its requests and gives the time of each word: one utterance alone goes at once, alone; 2, 20 and 200 that end
// while the server is busy go in ONE request the moment it is free, each line back to its own utterance and ticket, in order; a GPU that fails
// gives the same batch to the next endpoint; stop drops what waits and what is in the request; text mode sends nothing; every utterance is
// reported once, with its words or as unheard (silence, stop), so the hub never keeps a place for words that never come.
// Fast, a local stub only:  node tests/batch.test.ts
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AudioFrame } from '@livekit/rtc-node';
import { initializeLogger, stt, type VAD } from '@livekit/agents';
import { WhisperHttpSTT } from '../src/stt/whisperHttp.ts';
import { BatchingSTT } from '../src/stt/batch.ts';

initializeLogger({ pretty: false, level: 'warn' }); // the session's stream logs through it (the worker's CLI sets it up)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: boolean[] = [];
const check = (n: string, ok: boolean, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ': ' + d : ''}`); };
const until = async (ok: () => boolean, ms: number) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await sleep(10); return ok(); };

// ---- A: the stub Whisper. Each utterance is a steady tone whose height names it (100 + 150 n): the stub finds the runs of sound and answers one
// word "w<n>." per run, with its time in the audio it got.
type Call = { runs: number[]; seconds: number; words: boolean; at: number; done?: number }; // at: when the request reached the stub (its headers)
async function stub(o: { delayMs: number; fail?: boolean }) {
  const calls: Call[] = [];
  const srv = createServer(async (req, res) => {
    const arrived = Date.now();
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const form = await new Response(Buffer.concat(chunks as unknown as Uint8Array[]), { headers: { 'content-type': String(req.headers['content-type']) } }).formData();
    const b = Buffer.from(await (form.get('file') as File).arrayBuffer());
    const rate = b.readUInt32LE(24), at = b.indexOf('data') + 8;
    const pcm = new Int16Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + b.length));
    const found: { from: number; to: number; n: number }[] = [];
    let start = -1;
    for (let i = 0; i <= pcm.length; i++) {
      const on = i < pcm.length && pcm[i] !== 0;
      if (on && start < 0) start = i;
      if (!on && start >= 0) { found.push({ from: start / rate, to: i / rate, n: Math.round((pcm[start] - 100) / 150) }); start = -1; }
    }
    const call: Call = { runs: found.map((f) => f.n), seconds: pcm.length / rate, words: form.getAll('timestamp_granularities[]').includes('word'), at: arrived };
    calls.push(call);
    await sleep(o.delayMs);
    call.done = Date.now();
    if (o.fail) { res.writeHead(500); return void res.end('down'); }
    const segments = found.map((f) => ({ text: ` w${f.n}.`, start: f.from, end: f.to, no_speech_prob: 0.01, avg_logprob: -0.1, words: [{ word: ` w${f.n}.`, start: f.from, end: f.to }] }));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ text: segments.map((s) => s.text).join(''), segments }));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`, calls, close: () => srv.close() };
}
const tone = (n: number, seconds = 0.8) => { const d = new Int16Array(Math.round(16000 * seconds)).fill(100 + 150 * n); return [new AudioFrame(d, 16000, 1, d.length)]; };

function rig(local: string, o: { gpu?: string; downMs?: number } = {}) {
  let ticket = 0, textMode = false;
  const lines: { text: string; ticket: number; at: number }[] = [];
  const working: boolean[] = [], sizes: number[] = [], unheard: number[] = [];
  const whisper = new WhisperHttpSTT({ baseUrl: local, model: 'stub', language: 'en', downMs: o.downMs ?? 30000, enabled: () => !textMode, ...(o.gpu ? { gpu: { baseUrl: o.gpu, model: 'stub-gpu', opusKbps: 0 } } : {}) });
  const batching = new BatchingSTT(whisper, {} as VAD, {
    onSpeechEnd: () => (textMode ? undefined : ++ticket),
    onLines: (ls) => { for (const l of ls) lines.push({ ...l, at: Date.now() }); },
    onWorking: (on, n) => { working.push(on); if (on) sizes.push(n); },
    onUnheard: (ts) => { unheard.push(...ts); },
  });
  const say = (n: number, seconds?: number) => batching.speechEnded(tone(n, seconds), Date.now());
  const hush = () => batching.speechEnded([new AudioFrame(new Int16Array(8000), 16000, 1, 8000)], Date.now()); // an utterance with no words in it
  return { whisper, batching, lines, working, sizes, unheard, say, hush, idle: (ms = 20000) => until(() => !batching.working, ms), text: (on: boolean) => { textMode = on; } };
}

{
  console.log('--- the queue, against a stub transcription server');
  {
    const w = await stub({ delayMs: 50 });
    const r = rig(w.url);
    const t0 = Date.now();
    r.say(0);
    await until(() => w.calls.length > 0, 2000);
    check('A1 one utterance goes to Whisper at once', w.calls.length === 1 && w.calls[0].at - t0 < 100, `${w.calls[0]?.at - t0} ms after it ended`);
    await r.idle();
    check('A1 alone, as before (no word times asked)', w.calls.length === 1 && w.calls[0].runs.length === 1 && !w.calls[0].words);
    check('A1 its words go on with its ticket', JSON.stringify(r.lines.map(({ text, ticket }) => ({ text, ticket }))) === JSON.stringify([{ text: 'w0.', ticket: 1 }]), JSON.stringify(r.lines));
    check('A1 "Whispering" on, then off', JSON.stringify(r.working) === '[true,false]', JSON.stringify(r.working));
    w.close();
  }
  for (const n of [2, 20, 200]) {
    const w = await stub({ delayMs: 400 });
    const r = rig(w.url);
    r.say(0); // goes alone
    await sleep(50);
    for (let i = 1; i <= n; i++) r.say(i, 0.3); // all end while Whisper is busy with the first
    await r.idle(60000);
    const second = w.calls[1];
    check(`A2 ${n} waiting: ONE call when Whisper is free`, w.calls.length === 2 && second?.runs.length === n, `calls ${w.calls.map((c) => c.runs.length).join(' + ')}`);
    check(`A2 ${n} waiting: sent the moment the first call was back`, !!second && second.at - w.calls[0].done! < 60, `${second ? second.at - w.calls[0].done! : '-'} ms later`);
    check(`A2 ${n} waiting: word times asked`, !!second?.words);
    const want = Array.from({ length: n + 1 }, (_, i) => ({ text: `w${i}.`, ticket: i + 1 }));
    check(`A2 ${n} waiting: every line back to its own utterance and ticket, in order`, JSON.stringify(r.lines.map(({ text, ticket }) => ({ text, ticket }))) === JSON.stringify(want), r.lines.slice(0, 4).map((l) => `${l.ticket}:${l.text}`).join(' '));
    check(`A2 ${n} waiting: the waiting lines reach the app together`, new Set(r.lines.slice(1).map((l) => l.at)).size === 1);
    check(`A2 ${n} waiting: "Whispering" on for each call, off once at the end`, JSON.stringify(r.working) === '[true,true,false]', JSON.stringify(r.working));
    check(`A2 ${n} waiting: the page is told how many each call takes`, JSON.stringify(r.sizes) === JSON.stringify([1, n]), JSON.stringify(r.sizes));
    w.close();
  }
  {
    // utterances keep coming while Whisper works: each call takes all that waited, never one by one
    const w = await stub({ delayMs: 300 });
    const r = rig(w.url);
    const t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < 1500) { r.say(i++, 0.2); await sleep(70); }
    await r.idle();
    check('A3 a steady stream: each call takes everything that waited', w.calls.length <= 8 && w.calls.slice(1, -1).every((c) => c.runs.length > 1) && r.lines.length === i, `${i} utterances in ${w.calls.length} calls: ${w.calls.map((c) => c.runs.length).join(' + ')}`);
    check('A3 a steady stream: nothing lost, nothing doubled, in order', r.lines.map((l) => l.text).join(' ') === Array.from({ length: i }, (_, k) => `w${k}.`).join(' '));
    w.close();
  }
  {
    // the cloud GPU fails: the same batch goes to the local Whisper, once
    const gpu = await stub({ delayMs: 50, fail: true }), local = await stub({ delayMs: 200 });
    const r = rig(local.url, { gpu: gpu.url, downMs: 0 });
    r.say(0);
    await sleep(20);
    for (let k = 1; k <= 5; k++) r.say(k, 0.3);
    await r.idle();
    check('A4 GPU down: the batch goes to the GPU once, then to the local Whisper once', gpu.calls.length === 2 && gpu.calls[1].runs.length === 5 && local.calls.length === 2 && local.calls[1].runs.length === 5, `gpu ${gpu.calls.map((c) => c.runs.length)} local ${local.calls.map((c) => c.runs.length)}`);
    check('A4 GPU down: all six lines arrive', r.lines.map((l) => l.text).join(' ') === 'w0. w1. w2. w3. w4. w5.');
    gpu.close(); local.close();
  }
  {
    // stop: what is in Whisper and what waits become no words; what is said after the stop is heard
    const w = await stub({ delayMs: 500 });
    const r = rig(w.url);
    r.say(0);
    await sleep(50);
    r.say(1); r.say(2);
    const t0 = Date.now();
    r.batching.discard();
    await r.idle();
    check('A5 stop: Whisper is free at once (its call is dropped, not awaited)', Date.now() - t0 < 200, `${Date.now() - t0} ms`);
    check('A5 stop: no words from before the stop', r.lines.length === 0, JSON.stringify(r.lines));
    check('A5 stop: the one in Whisper and the two waiting are reported unheard', JSON.stringify([...r.unheard].sort()) === '[1,2,3]', JSON.stringify(r.unheard));
    r.say(3);
    await r.idle();
    check('A5 stop: what is said after it is heard', r.lines.map((l) => l.text).join(' ') === 'w3.' && w.calls.length === 2 && w.calls[1].runs.length === 1, `calls ${w.calls.map((c) => c.runs.length)}`);
    w.close();
  }
  {
    // text mode: nothing goes to Whisper, nothing to the app
    const w = await stub({ delayMs: 50 });
    const r = rig(w.url);
    r.text(true);
    r.say(0); r.say(1);
    await r.idle();
    check('A6 text mode: no Whisper call, no line', w.calls.length === 0 && r.lines.length === 0);
    w.close();
  }
  {
    // an utterance with no words among others: the others come with their words, it is reported unheard (its ticket only)
    const w = await stub({ delayMs: 300 });
    const r = rig(w.url);
    r.say(0);
    await sleep(30);
    r.say(1, 0.3); r.hush(); r.say(3, 0.3);
    r.batching.speechEnded([], Date.now()); // no sound at all: no ticket
    await r.idle();
    check('A7 no words: the others arrive with their own tickets', r.lines.map((l) => `${l.ticket}:${l.text}`).join(' ') === '1:w0. 2:w1. 4:w3.', r.lines.map((l) => `${l.ticket}:${l.text}`).join(' '));
    check('A7 no words: reported unheard, once', JSON.stringify(r.unheard) === '[3]', JSON.stringify(r.unheard));
    w.close();
  }
}

const failed = results.filter((x) => !x).length;
console.log(failed ? `FAIL: ${failed} of ${results.length}` : `PASS: all ${results.length} checks`);
process.exit(failed ? 1 : 0);
