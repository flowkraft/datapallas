import { useSyncExternalStore } from "react";

/*
 * One own GPU as the browser knows it: ONE poll of its API for every component that shows it (its card in AI Providers, the What runs where row,
 * the Speech to Text tab), every 3 s while something moves, else every 8 s, and only while one of them is on the page.
 */
export type GpuSnap<T> = { st: T | null; err: string; skew: number; busy: string };
const FAST = ["renting", "loading", "starting", "stopping"];

export async function readError(r: Response): Promise<string> { const j = await r.json().catch(() => ({})); return String(j.error || `The AI Hub answered ${r.status}.`); }

/** `alsoFast`: besides a moving phase, when this GPU is polled every 3 s (the agents' GPU: while its requests go to the main account). */
export function makeGpuStore<T extends { phase: string; now: number }>(api: string, alsoFast: (st: T) => boolean = () => false) {
  let snap: GpuSnap<T> = { st: null, err: "", skew: 0, busy: "" };
  const subs = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const set = (p: Partial<GpuSnap<T>>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()); };
  async function load(): Promise<void> {
    try {
      const r = await fetch(api, { cache: "no-store" });
      if (!r.ok) { set({ err: await readError(r) }); return; }
      const st: T = await r.json();
      set({ st, err: "", skew: st.now - Date.now() });
    } catch { set({ err: "The AI Hub did not answer." }); }
  }
  function schedule() {
    if (timer || subs.size === 0) return;
    timer = setTimeout(async () => { timer = null; await load(); schedule(); }, snap.st && (FAST.includes(snap.st.phase) || alsoFast(snap.st)) ? 3000 : 8000);
  }
  function subscribe(f: () => void) {
    subs.add(f);
    if (subs.size === 1) void load().then(schedule);
    return () => { subs.delete(f); if (subs.size === 0 && timer) { clearTimeout(timer); timer = null; } };
  }
  const getSnap = () => snap;
  /** A POST to the GPU; the refusal is returned ("" = done) and also shown on the card's line unless `quiet`. */
  async function act(body: object, busy = "", quiet = false): Promise<string> {
    if (busy) set({ busy, err: "" });
    let err = "";
    try {
      const r = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) err = await readError(r);
      else { const st: T = await r.json(); set({ st, skew: st.now - Date.now() }); }
    } catch { err = "The AI Hub did not answer."; }
    set({ busy: busy ? "" : snap.busy, ...(quiet ? {} : { err }) });
    if (timer) { clearTimeout(timer); timer = null; }
    schedule();
    return err;
  }
  return {
    load, getSnap, act,
    use: () => useSyncExternalStore(subscribe, getSnap, getSnap),
    /** The answer shown at once (a setting typed), until the AI Hub's own comes back. */
    show: (st: T) => set({ st }),
  };
}
