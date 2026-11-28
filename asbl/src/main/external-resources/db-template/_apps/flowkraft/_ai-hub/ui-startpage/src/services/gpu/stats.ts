import fs from "node:fs";
import path from "node:path";
import { hubDataDir } from "../letta-code/seeds";

/*
 * The own GPUs' statistics, in the hub's data folder (gpu-stats/), gathered only while the person has ticked "Gather stats" on a card (off by default).
 * The agents' model GPU: the key-proxy times every chat request of the llm service (to the GPU or to the account): the time to the first token, the
 * time the answer took and the tokens it produced (no text). One JSON line per request in gpu-stats/llm/<model>.jsonl; the speed is the answer's
 * tokens divided by the seconds from its first token to its end. One machine (Vast's machine id) is not another: the offers chooser shows the
 * numbers beside that very machine only; "cloud" holds what the account measured, to compare. What was found out about a machine when it was used
 * (how long it took to get ready, that it failed) is kept in gpu-stats/llm/machines.json.
 * The Whisper GPU: the voice worker reports every utterance it had written down (the words, the seconds the call took, the audio's seconds; no text)
 * to /api/voice/worker/stt-stats, on the GPU or on the speech to text account ("cloud"); one JSON line each in gpu-stats/whisper/<model>.jsonl, its
 * machines in gpu-stats/whisper/machines.json. The speed is the words divided by the seconds the calls took.
 */
export const statsDir = () => process.env.AI_HUB_GPU_STATS_DIR || path.join(hubDataDir(), "gpu-stats");
export const llmStatsDir = () => path.join(statsDir(), "llm");
export const whisperStatsDir = () => path.join(statsDir(), "whisper");
export type Job = "llm" | "whisper";
const jobDir = (job: Job) => (job === "whisper" ? whisperStatsDir() : llmStatsDir());

export type LlmStatLine = { t: number; target: "gpu" | "cloud"; machine?: number; gpu?: string; model: string; completion: number; prompt: number; ttftMs: number; ms: number; genMs: number };
/** One utterance (or a batch of them) the voice worker had written down: words, how long the call took, the audio's length. */
export type WhisperStatLine = { t: number; target: "gpu" | "cloud"; machine?: number; gpu?: string; model: string; words: number; ms: number; seconds: number };
/** The key of a machine in aggregate(): "m149975"; the account is "cloud". */
export const machineKey = (id: number | undefined) => (id ? `m${id}` : "");
/** `wps` is tokens per second for the agents' model, words per second for Whisper. */
export type ModelStat = { model: string; wps: number; n: number; ttftMs: number };

const safe = (m: string) => String(m).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 60) || "unknown";
export function record(line: LlmStatLine): void {
  fs.mkdirSync(llmStatsDir(), { recursive: true });
  fs.appendFileSync(path.join(llmStatsDir(), `${safe(line.model)}.jsonl`), JSON.stringify(line) + "\n");
  cache = undefined;
}

export function recordWhisper(line: WhisperStatLine): void {
  fs.mkdirSync(whisperStatsDir(), { recursive: true });
  fs.appendFileSync(path.join(whisperStatsDir(), `${safe(line.model)}.jsonl`), JSON.stringify(line) + "\n");
  wcache = undefined;
}

const MAX_LINES = 20000; // per log: the newest ones
let cache: { at: number; value: Record<string, ModelStat[]> } | undefined;
let wcache: { at: number; value: Record<string, ModelStat[]> } | undefined;

/** Whisper: per machine (machineKey) and for "cloud", per model: words per second of the calls, calls, median seconds of a call (ttftMs holds it in ms). Cached 15 s. */
export function aggregateWhisper(): Record<string, ModelStat[]> {
  if (wcache && Date.now() - wcache.at < 15000) return wcache.value;
  const sums = new Map<string, Map<string, { words: number; ms: number; n: number; each: number[] }>>();
  let files: string[] = [];
  try { files = fs.readdirSync(whisperStatsDir()).filter((f) => f.endsWith(".jsonl")); } catch { /* nothing measured */ }
  for (const f of files) {
    let lines: string[] = [];
    try { lines = fs.readFileSync(path.join(whisperStatsDir(), f), "utf8").split("\n").filter(Boolean).slice(-MAX_LINES); } catch { continue; }
    for (const l of lines) {
      let x: WhisperStatLine;
      try { x = JSON.parse(l); } catch { continue; }
      if (!x || typeof x.model !== "string" || !(x.words > 0) || !(x.ms > 0)) continue;
      const who = x.target === "cloud" ? "cloud" : machineKey(x.machine);
      if (!who) continue;
      const per = sums.get(who) ?? new Map();
      const s = per.get(x.model) ?? { words: 0, ms: 0, n: 0, each: [] };
      s.words += x.words; s.ms += x.ms; s.n++; s.each.push(x.ms);
      per.set(x.model, s); sums.set(who, per);
    }
  }
  const value: Record<string, ModelStat[]> = {};
  for (const [who, per] of Array.from(sums)) {
    value[who] = Array.from(per).map(([model, s]) => {
      const t = s.each.slice().sort((a, b) => a - b);
      return { model, wps: Math.round((s.words / (s.ms / 1000)) * 10) / 10, n: s.n, ttftMs: t[Math.floor(t.length / 2)] ?? 0 };
    }).sort((a, b) => a.model.localeCompare(b.model));
  }
  wcache = { at: Date.now(), value };
  return value;
}

/** Per machine (machineKey) and for "cloud": per model, tokens per second (all tokens / all the seconds of generation), requests, median time to the first token. Cached 15 s. */
export function aggregate(): Record<string, ModelStat[]> {
  if (cache && Date.now() - cache.at < 15000) return cache.value;
  const sums = new Map<string, Map<string, { tokens: number; ms: number; n: number; ttft: number[] }>>();
  let files: string[] = [];
  try { files = fs.readdirSync(llmStatsDir()).filter((f) => f.endsWith(".jsonl")); } catch { /* no folder yet: nothing measured */ }
  for (const f of files) {
    let lines: string[] = [];
    try { lines = fs.readFileSync(path.join(llmStatsDir(), f), "utf8").split("\n").filter(Boolean).slice(-MAX_LINES); } catch { continue; }
    for (const l of lines) {
      let x: LlmStatLine;
      try { x = JSON.parse(l); } catch { continue; }
      if (!x || typeof x.model !== "string" || !(x.completion > 0) || !(x.genMs > 0)) continue;
      const who = x.target === "cloud" ? "cloud" : machineKey(x.machine);
      if (!who) continue;
      const per = sums.get(who) ?? new Map();
      const s = per.get(x.model) ?? { tokens: 0, ms: 0, n: 0, ttft: [] };
      s.tokens += x.completion; s.ms += x.genMs; s.n++; s.ttft.push(x.ttftMs);
      per.set(x.model, s); sums.set(who, per);
    }
  }
  const value: Record<string, ModelStat[]> = {};
  for (const [who, per] of Array.from(sums)) {
    value[who] = Array.from(per).map(([model, s]) => {
      const t = s.ttft.slice().sort((a, b) => a - b);
      return { model, wps: Math.round((s.tokens / (s.ms / 1000)) * 10) / 10, n: s.n, ttftMs: t[Math.floor(t.length / 2)] ?? 0 };
    }).sort((a, b) => a.model.localeCompare(b.model));
  }
  cache = { at: Date.now(), value };
  return value;
}

/** What is known about one machine from using it for the agents. */
export type LlmMachineRecord = { id: number; gpu?: string; numGpus?: number; claimedLocation?: string; claimedCountry?: string; /** seconds from renting to ready on the last fresh rental */ readySec?: number; model?: string; rentedAt?: number; failed?: { at: number; why: string } };
const machinesFile = (job: Job) => path.join(jobDir(job), "machines.json");
const machinesCache = new Map<Job, { at: number; value: Record<string, LlmMachineRecord> }>();
/** The machines used before for a job (the agents' model by default, or Whisper). */
export function loadMachines(job: Job = "llm"): Record<string, LlmMachineRecord> {
  const hit = machinesCache.get(job);
  if (hit && Date.now() - hit.at < 5000) return hit.value;
  let value: Record<string, LlmMachineRecord> = {};
  try { const j = JSON.parse(fs.readFileSync(machinesFile(job), "utf8")); if (j && typeof j === "object") value = j; } catch { /* none yet */ }
  machinesCache.set(job, { at: Date.now(), value });
  return value;
}
/** Adds what was found (fields left out stay as they were). */
export function saveMachine(rec: LlmMachineRecord, job: Job = "llm"): void {
  const all = { ...loadMachines(job) };
  const next: LlmMachineRecord = { ...(all[String(rec.id)] ?? { id: rec.id }) };
  for (const [k, v] of Object.entries(rec)) if (v !== undefined) (next as Record<string, unknown>)[k] = v;
  all[String(rec.id)] = next;
  fs.mkdirSync(jobDir(job), { recursive: true });
  const tmp = machinesFile(job) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(all, null, 1));
  fs.renameSync(tmp, machinesFile(job));
  machinesCache.delete(job);
}
