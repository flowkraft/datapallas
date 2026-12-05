"use client";

import { useEffect, useState } from "react";
import { HubModal } from "@/components/shared/HubModal";
import { Sure } from "@/components/shared/Sure";
import type { Offer } from "@/src/services/gpu/vast";
import type { OffersPage } from "@/src/services/gpu/offers";

/*
 * The pieces every own GPU card shares (Own GPUs in AI Providers: the agents' model GPU, the Whisper GPU): the money and time words, the minutes box,
 * and the offers chooser (one for every kind of machine: `profile` says what the machine is for, the server knows its price cap and memory).
 */
export const money = (n: number) => `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;
export const rate = (n?: number) => (n && n > 0 ? `$${n.toFixed(2)}/h` : "?");
export const mins = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
/** "8 min", "45 s", "1 h 5 min": an estimated time in seconds. */
export const span = (s?: number | null) => {
  if (s == null) return "?";
  if (s < 90) return `${Math.max(1, Math.round(s))} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
};
export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** 720 -> "12 h", 90 -> "1 h 30 min", 0 -> "never" */
export function humanMin(n: number): string {
  const t = Math.round(n);
  if (!(t > 0)) return "never";
  const d = Math.floor(t / 1440), h = Math.floor((t % 1440) / 60), m = t % 60;
  return [d ? `${d} day${d === 1 ? "" : "s"}` : "", h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}
/** Re-renders every second while `on`, so the "since" and the cost keep counting between two polls. */
export function useNow(on: boolean, skew: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [on]);
  return now + skew;
}
export const Spin = () => <span className="loading loading-spinner loading-xs" aria-hidden="true" />;

/** A number of minutes, saved when the box is left; what it means beside it. Give it key={value}, so a value saved elsewhere shows. */
export function MinutesField({ id, value, max, onSave }: { id: string; value: number; max: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  const n = Number(v);
  return (
    <div className="flex items-center gap-2">
      <input id={id} type="number" min={0} max={max} className="input input-bordered input-sm w-28" data-testid={id} value={v} onChange={(e) => setV(e.target.value)}
        onBlur={() => { const x = Number(v); if (v !== "" && Number.isFinite(x) && x !== value) onSave(x); else setV(String(value)); }} />
      <span className="text-xs text-base-content/60" aria-live="polite">{v !== "" && Number.isFinite(n) ? `= ${humanMin(n)}` : ""}</span>
    </div>
  );
}

const FIT: Record<string, { label: string; cls: string }> = {
  fast: { label: "Fast", cls: "badge-success" }, good: { label: "Good", cls: "badge-success badge-outline" }, ok: { label: "OK", cls: "badge-warning" }, poor: { label: "Doubtful", cls: "badge-ghost" },
};
const FIT_ORDER = ["poor", "ok", "good", "fast"] as const;
export const FitBadge = ({ fit, tip }: { fit: string; tip?: string }) => (fit && FIT[fit] ? <span className={`badge badge-sm ${FIT[fit].cls}`} title={tip}>{FIT[fit].label}</span> : <span className="text-base-content/40">-</span>);

/** What a chooser is for: its kind of machine, what the Fit badges mean, the speeds' unit, the cards per machine, how it rents one. */
export type ChooserSource = {
  profile: string; precision?: string; /** the Whisper model of the settings: its download decides the estimate */ model?: string; title: string; subtitle: string; fitTips: Partial<Record<string, string>>; unit: string; numGpus: number; dlTip: string;
  rent: (offer: Record<string, unknown>) => Promise<string>;
};

/** The offers chooser: the machines Vast.ai offers for this kind, cheapest first (or fastest download), Europe first, rated; pick one, Rent, Sure. */
export function OffersChooser({ source, onClose }: { source: ChooserSource; onClose: () => void }) {
  const [data, setData] = useState<OffersPage | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [europe, setEurope] = useState(true);
  const [gpu, setGpu] = useState("");
  const [page, setPage] = useState(1);
  const [fresh, setFresh] = useState(0);
  const [fits, setFits] = useState<string[]>(["ok", "good", "fast"]);
  const [byDl, setByDl] = useState(false);
  const [pick, setPick] = useState<Offer | null>(null);
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState(false);
  const [rentErr, setRentErr] = useState("");
  const nG = source.numGpus, times = nG > 1 ? `${nG}x ` : "";
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ profile: source.profile, page: String(page), pageSize: "10", fit: fits.join(",") });
    if (source.precision) q.set("precision", source.precision);
    if (source.model) q.set("model", source.model);
    if (gpu) q.set("gpu", gpu);
    if (europe) q.set("europe", "1");
    if (fresh) q.set("fresh", "1");
    if (byDl) q.set("sort", "download");
    fetch(`/api/gpu-lc/offers?${q}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `The Agora answered ${r.status}.`); return j as OffersPage; })
      .then((j) => { if (live) { setData(j); setErr(""); } }).catch((e) => { if (live) setErr(String((e as Error).message || e)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [source.profile, source.precision, source.model, page, gpu, europe, fresh, byDl, fits]);
  const filter = (f: () => void) => { f(); setPage(1); setLoading(true); };
  const rows = data?.offers ?? [];
  const rent = async () => {
    if (!pick) return;
    setWorking(true); setRentErr("");
    const e = await source.rent({ id: pick.id, country: pick.country, geolocation: pick.geolocation, dph: pick.dph, reliability: pick.reliability, down: pick.down, up: pick.up, machineId: pick.machineId, gpu: pick.gpu, gpuRamGb: pick.gpuRamGb });
    setWorking(false);
    if (!e) onClose(); else { setAsking(false); setRentErr(e); }
  };
  const disk = (o: Offer) => (o.storageCost > 0 ? `${money(o.storageCost * (data?.reserveGb ?? 20))}/mo` : "?");
  const measured = (o: Offer) => (o.stats?.length ? o.stats.map((s) => `${s.wps < 10 ? s.wps.toFixed(1) : Math.round(s.wps)} ${source.unit} (${s.n})`).join(", ") : "");
  const ready = (o: Offer) => (o.used?.failed ? "did not start" : o.used?.readySec ? `took ${span(o.used.readySec)}` : "");
  return (
    <HubModal title={source.title} onClose={onClose} testId="gpu-offers" z={95}>
      <p className="text-xs text-base-content/60 mb-2">{source.subtitle}</p>
      {data && data.gpus.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2 max-h-24 overflow-auto" role="radiogroup" aria-label="Card type" data-testid="gpu-kinds">
          <button type="button" data-testid="gpu-kind-all" data-on={gpu === ""} className={`btn btn-xs ${gpu === "" ? "btn-primary" : "btn-outline"}`} onClick={() => filter(() => setGpu(""))}>All ({data.gpus.reduce((n, k) => n + k.count, 0)})</button>
          {data.gpus.map((k) => <button key={k.name} type="button" data-testid="gpu-kind" data-gpu={k.name} data-on={gpu === k.name} className={`btn btn-xs ${gpu === k.name ? "btn-primary" : "btn-outline"}`} title={k.fit ? `${FIT[k.fit]?.label}: ${source.fitTips[k.fit] ?? ""}` : undefined} onClick={() => filter(() => setGpu(k.name))}>{k.name} {rate(k.from)}</button>)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 mb-2 text-sm">
        <label className="label cursor-pointer gap-1"><input type="checkbox" className="checkbox checkbox-xs" data-testid="gpu-eu-only" checked={europe} onChange={(e) => filter(() => setEurope(e.target.checked))} />Europe only</label>
        <span className="flex items-center gap-2" role="group" aria-label="Fit">
          {FIT_ORDER.map((f) => (
            <label key={f} className="label cursor-pointer gap-1" title={source.fitTips[f]}>
              <input type="checkbox" className="checkbox checkbox-xs" data-testid={`gpu-fit-${f}`} checked={fits.includes(f)} onChange={(e) => filter(() => setFits((c) => (e.target.checked ? FIT_ORDER.filter((x) => x === f || c.includes(x)) : c.filter((x) => x !== f))))} />
              <span className={`badge badge-sm ${FIT[f].cls}`}>{FIT[f].label}</span>
            </label>
          ))}
        </span>
        <button type="button" data-testid="gpu-sort" className={`btn btn-xs ${byDl ? "btn-primary" : "btn-outline"}`} aria-pressed={byDl} title={source.dlTip} onClick={() => filter(() => setByDl((v) => !v))}>{byDl ? "Fastest download first" : "Cheapest first"}</button>
        <button type="button" className="btn btn-xs btn-outline" data-testid="gpu-refresh" onClick={() => filter(() => setFresh((n) => n + 1))}>Refresh</button>
        {loading && <span className="text-xs text-base-content/60" data-testid="gpu-offers-loading"><Spin /> Asking Vast.ai ...</span>}
      </div>
      {err && <div role="alert" className="alert alert-error py-2 text-sm" data-testid="gpu-offers-error">{err}</div>}
      {data?.stale && <div className="alert alert-warning py-2 text-xs" data-testid="gpu-offers-stale">{data.stale.why} This is the list from {clock(data.stale.at)}: machines may have been rented since.</div>}
      {data && !loading && !err && rows.length === 0 && <div className="text-sm text-base-content/60" data-testid="gpu-offers-empty">No machine matches right now.{europe ? " Try without Europe only," : ""} tick more of Doubtful / OK / Good / Fast, or Refresh in a moment.</div>}
      {rows.length > 0 && (
        <div className={`overflow-x-auto ${loading ? "opacity-50" : ""}`}>
          <table className="table table-sm">
            <thead><tr><th>Price</th><th>GPU</th><th>Memory</th><th>Fit</th><th>Location</th><th>Reliability</th><th>Net down / up</th><th title={source.dlTip}>Download</th><th title="The disk reserved on the machine, per month: it bills while the machine runs and while it is stopped, until it is destroyed.">Disk</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} data-testid={`gpu-offer-${o.id}`} className={`cursor-pointer ${pick?.id === o.id ? "bg-primary/15" : "hover"}`} aria-selected={pick?.id === o.id} onClick={() => { setPick(o); setAsking(false); }}>
                  <td className="whitespace-nowrap">{rate(o.dph)}</td>
                  <td className="whitespace-nowrap">{o.gpu || "?"}{o.power ? <span className="text-xs text-base-content/50" title="Raw compute power as a factor of a GTX 1660 (FP32 spec sheets): a rough guide only."> {o.power}x</span> : null}
                    {measured(o) && <div className="text-xs text-success" title="Measured in your own use of this very machine.">{measured(o)}</div>}{o.used && <div className="badge badge-xs badge-info">used by me</div>}</td>
                  <td className="whitespace-nowrap">{o.gpuRamGb ? `${times}${o.gpuRamGb} GB` : "?"}</td>
                  <td><FitBadge fit={o.fit} tip={source.fitTips[o.fit]} /></td>
                  <td className={o.europe ? "font-semibold" : ""}>{o.geolocation || o.country || "?"}</td>
                  <td>{o.reliability ? `${Math.round(o.reliability * 1000) / 10}%` : "?"}</td>
                  <td className="whitespace-nowrap">{o.down || "?"} / {o.up || "?"} Mbps</td>
                  <td className="whitespace-nowrap" title={source.dlTip}>{span(o.dlSec)}{ready(o) && <div className="text-xs font-semibold">{ready(o)}</div>}</td>
                  <td className="whitespace-nowrap">{disk(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.total > 0 && (
        <div className="flex items-center gap-2 mt-2 text-sm">
          <button type="button" className="btn btn-xs btn-outline" data-testid="gpu-offers-prev" disabled={loading || data.page <= 1} onClick={() => { setLoading(true); setPage(data.page - 1); }}>Previous</button>
          <span data-testid="gpu-offers-page">Page {data.page} of {data.pages} <span className="text-base-content/60">({data.total} machines)</span></span>
          <button type="button" className="btn btn-xs btn-outline" data-testid="gpu-offers-next" disabled={loading || data.page >= data.pages} onClick={() => { setLoading(true); setPage(data.page + 1); }}>Next</button>
        </div>
      )}
      {rentErr && <div role="alert" className="alert alert-error py-2 mt-2 text-sm" data-testid="gpu-rent-error">{rentErr}</div>}
      <div className="flex items-center justify-end gap-2 mt-3 pt-3 border-t border-base-300">
        {working ? <span className="text-sm" data-testid="gpu-renting"><Spin /> Renting ...</span>
          : asking && pick ? <Sure text={`Rent this ${times}${pick.gpu} at ${rate(pick.dph)}?`} onYes={() => void rent()} onNo={() => setAsking(false)} />
            : <>
              <button type="button" className="btn btn-sm btn-ghost" data-testid="gpu-offers-footer-close" onClick={onClose}>Close</button>
              <button type="button" className="btn btn-sm btn-primary" data-testid="gpu-rent" disabled={!pick} onClick={() => setAsking(true)}>{pick ? `Rent: ${times}${pick.gpu}, ${pick.geolocation || pick.country}, ${rate(pick.dph)}` : "Pick a machine"}</button>
            </>}
      </div>
    </HubModal>
  );
}
