"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { short } from "@/components/agents-debug/common";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { TEAM } from "@/src/agents-lc/team";

/*
 * AI Providers, Auto Compact (src/services/letta-code/autoCompact.ts): where the agents compact their conversation. The global value (Save,
 * Default, Off), then each agent: where it compacts, why (its own value, its model's default, the global value) and its model's window;
 * the agents ticked get an own value (Apply), Remove takes one back. /autocompact in any chat, call or meeting does the same.
 * The panel starts folded: its heading shows and hides it.
 */
type Source = "own" | "model" | "global" | "off";
type Agent = { key: string; name: string; created: boolean; model: string | null; own: number | null; threshold: number | null; source: Source; modelWindow: number | null; point: number | null; priceStep: number | null };
type View = { global: number | null; stored: boolean; default: number; min: number; agents: Agent[] };

const sizeOf = (n: number) => `${+(n / 1000).toFixed(1)}k`;
const why = (a: Agent) =>
  a.source === "own" ? "its own value" : a.source === "model" ? `its model's default: it costs more above ${short(a.priceStep ?? 100_000)} tokens` : a.source === "global" ? "the global value" : "off: the model's full window";

async function post(body: unknown): Promise<View> {
  const r = await fetch("/api/llm-lc/auto-compact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
}

export function AutoCompact() {
  const [v, setV] = useState<View | null>(null);
  const [typed, setTyped] = useState<string | null>(null); // the global value while it is typed
  const [own, setOwn] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/llm-lc/auto-compact", { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) setV(j); else toast.error(j?.error || "Auto Compact could not be read.");
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const run = async (body: unknown, done: string) => {
    setBusy(true);
    try { setV(await post(body)); toast.success(done); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const heading = (
    <h3 className="font-semibold">
      <button type="button" id="ai-auto-compact-toggle" className="hover:underline" aria-expanded={open} aria-controls="ai-auto-compact-body"
        title={open ? "Hide" : "Show"} onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} Auto Compact (Context)
      </button>
    </h3>
  );
  if (!v) return <section id="ai-auto-compact" className="flex flex-col gap-2">{heading}{open && <span className="loading loading-spinner loading-sm" />}</section>;

  const shown = typed ?? (v.global ? sizeOf(v.global) : "");
  const nameOf = (k: string) => v.agents.find((a) => a.key === k)?.name ?? k;
  const saveGlobal = async () => { if (await run({ action: "global", value: shown }, `The agents compact at ${shown.toUpperCase()} now.`)) setTyped(null); };
  const giveOwn = async () => {
    if (await run({ action: "own", value: own, agents: ticked }, `${ticked.map(nameOf).join(", ")}: own value ${own.toUpperCase()}.`)) { setTicked([]); setOwn(""); }
  };
  return (
    <section id="ai-auto-compact" className="flex flex-col gap-2">
      {heading}
      {open && <div id="ai-auto-compact-body" className="rounded-lg border border-base-300 px-3 py-2 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="ai-autocompact-global">The agents compact their conversation at</label>
          <input id="ai-autocompact-global" className="input input-bordered input-sm w-24" value={shown} placeholder="off" disabled={busy}
            onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && typed !== null) void saveGlobal(); }} aria-label="The global Auto Compact value, for example 160k" />
          <span>tokens</span>
          <button type="button" id="ai-autocompact-save" className="btn btn-sm btn-primary" disabled={busy || typed === null || !typed.trim()} onClick={saveGlobal}>Save</button>
          <button type="button" id="ai-autocompact-default" className="btn btn-sm btn-ghost" disabled={busy || (v.global === v.default && typed === null)}
            title={`Back to the default, ${short(v.default)}`} onClick={() => void run({ action: "global", value: "default" }, `Back to the default, ${short(v.default)}.`).then((ok) => ok && setTyped(null))}>Default ({short(v.default)})</button>
          <button type="button" id="ai-autocompact-off" className="btn btn-sm btn-ghost" disabled={busy || v.global === null}
            title="No global value: the agents compact only at their model's full window" onClick={() => void run({ action: "global", value: "off" }, "Auto Compact is off: the model's full window.").then((ok) => ok && setTyped(null))}>Off</button>
          <span id="ai-autocompact-state" className="text-xs text-base-content/60">{v.global === null ? "off: the model's full window" : !v.stored ? "the default" : ""}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="table table-sm" id="ai-autocompact-agents">
            <thead><tr><th /><th>Agent</th><th>Compacts at</th><th>Why</th><th className="text-right">Model window</th><th /></tr></thead>
            <tbody>
              {v.agents.map((a) => {
                const A = CHAT_AGENTS[a.key]?.Avatar;
                const role = TEAM.find((m) => m.key === a.key)?.title;
                return (
                  <tr key={a.key} id={`ai-autocompact-row-${a.key}`} data-source={a.source}>
                    <td><input type="checkbox" className="checkbox checkbox-sm" id={`ai-autocompact-tick-${a.key}`} aria-label={`Tick ${a.name}`} checked={ticked.includes(a.key)}
                      onChange={(e) => setTicked((x) => (e.target.checked ? [...x, a.key] : x.filter((k) => k !== a.key)))} /></td>
                    <td><span className="flex items-center gap-2">{A && <A size={24} />}<span className="font-semibold text-sm">{a.name}</span>{role && <span className="text-xs text-base-content/60">{role}</span>}</span></td>
                    <td className="text-sm whitespace-nowrap" data-testid="ai-autocompact-at">{a.point ? short(a.point) : a.threshold ? short(a.threshold) : "the full window"}</td>
                    <td className="text-xs text-base-content/70">{why(a)}{a.threshold && a.point && a.point < a.threshold ? " (its model holds less)" : ""}{!a.created ? " · not set up yet" : ""}</td>
                    <td className="text-right text-xs whitespace-nowrap">{a.modelWindow ? short(a.modelWindow) : "–"}</td>
                    <td className="text-right">{a.own && <button type="button" className="btn btn-xs btn-ghost" id={`ai-autocompact-remove-${a.key}`} disabled={busy}
                      title={`${a.name} follows the global value again (or its model's default)`} onClick={() => void run({ action: "remove", agents: [a.key] }, `${a.name} has no own value any more.`)}>Remove</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="ai-autocompact-own">Own value for the agents ticked</label>
          <input id="ai-autocompact-own" className="input input-bordered input-sm w-24" placeholder="300k" value={own} disabled={busy} onChange={(e) => setOwn(e.target.value)} />
          <button type="button" id="ai-autocompact-own-apply" className="btn btn-sm btn-primary" disabled={busy || !own.trim() || !ticked.length} onClick={giveOwn}>
            {ticked.length ? `Apply to ${ticked.length} agent${ticked.length === 1 ? "" : "s"}` : "Apply"}
          </button>
        </div>
        <p className="text-xs text-base-content/60">
          Once an agent&apos;s context passes this size, Letta Code summarizes the older part of its conversation (the model&apos;s own window does not change); when an agent
          is nearly there, it is done while the agent is idle, so the next answer does not wait. A model that costs more for long requests has its own default:
          Claude Haiku costs 5× above 100K tokens, so an agent on it compacts at 95K unless the global value is lower or it has its own value. Sizes: 150k, 150000,
          1m (at least {short(v.min)}). <code>/autocompact</code> in any chat, call or meeting does the same (<code>/autocompact help</code>).
        </p>
      </div>}
    </section>
  );
}
