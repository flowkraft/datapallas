import { useSyncExternalStore } from "react";
import type { LlmGpuStatus } from "@/src/services/gpu/llmGpu";

/*
 * The agents' model GPU as the browser knows it: ONE poll of /api/gpu-lc/llm for every component that shows it (the card in AI Providers, the What
 * runs where row), every 3 s while something moves, else every 8 s, and only while one of them is on the page.
 */
type Snap = { st: LlmGpuStatus | null; err: string; skew: number; busy: string };
let snap: Snap = { st: null, err: "", skew: 0, busy: "" };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const set = (p: Partial<Snap>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()); };
const FAST = ["renting", "loading", "starting", "stopping"];
const API = "/api/gpu-lc/llm";

export async function readError(r: Response): Promise<string> { const j = await r.json().catch(() => ({})); return String(j.error || `The AI Hub answered ${r.status}.`); }
export async function loadLlmGpu(): Promise<void> {
  try {
    const r = await fetch(API, { cache: "no-store" });
    if (!r.ok) { set({ err: await readError(r) }); return; }
    const st: LlmGpuStatus = await r.json();
    set({ st, err: "", skew: st.now - Date.now() });
  } catch { set({ err: "The AI Hub did not answer." }); }
}
function schedule() {
  if (timer || subs.size === 0) return;
  timer = setTimeout(async () => { timer = null; await loadLlmGpu(); schedule(); }, snap.st && (FAST.includes(snap.st.phase) || snap.st.route.onCloud) ? 3000 : 8000);
}
function subscribe(f: () => void) {
  subs.add(f);
  if (subs.size === 1) void loadLlmGpu().then(schedule);
  return () => { subs.delete(f); if (subs.size === 0 && timer) { clearTimeout(timer); timer = null; } };
}
export const getLlmGpuSnap = () => snap;
export const useLlmGpu = () => useSyncExternalStore(subscribe, getLlmGpuSnap, getLlmGpuSnap);
/** The answer shown at once (a setting typed), until the AI Hub's own comes back. */
export const showLlmGpu = (st: LlmGpuStatus) => set({ st });

/** A POST to the GPU; the refusal is returned ("" = done) and also shown on the card's line unless `quiet`. */
export async function llmGpuAct(body: object, busy = "", quiet = false): Promise<string> {
  if (busy) set({ busy, err: "" });
  let err = "";
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) err = await readError(r);
    else { const st: LlmGpuStatus = await r.json(); set({ st, skew: st.now - Date.now() }); }
  } catch { err = "The AI Hub did not answer."; }
  set({ busy: busy ? "" : snap.busy, ...(quiet ? {} : { err }) });
  if (timer) { clearTimeout(timer); timer = null; }
  schedule();
  return err;
}
