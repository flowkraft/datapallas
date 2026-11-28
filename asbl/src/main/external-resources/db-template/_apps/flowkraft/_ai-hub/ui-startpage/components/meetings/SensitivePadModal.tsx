"use client";

import { useState } from "react";
import { Modal } from "@/components/agents-debug/common";
import type { Pad } from "@/src/services/sensitive/pad";

/*
 * The sensitive-data pad of a call or meeting (src/services/sensitive/pad.ts): the rows of a private query (the db-query skill's --private),
 * which the agent never sees. "🔒 <title>" in the call's bar opens it, Alt+4 too; Esc closes. One answer at a time: a new one replaces it.
 * A table is shown as a table (Copy copies it tab separated, ready for a spreadsheet); a choice (the query gave several rows and asked for
 * one) has Pick on each row: its values become the private values the agent asked for, which it uses without seeing them. The SQL tab has
 * the query as it ran. It is fetched from the user's route only (/api/sensitive/pad): the call's channel says only that it changed.
 */
export type PadView = { pad: Pad | null; values: Record<string, string> };

/** The pad of `room` (null: not loaded, or the pad is off). */
export const fetchPad = (room: string): Promise<PadView | null> =>
  fetch(`/api/sensitive/pad?room=${encodeURIComponent(room)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j ? { pad: j.pad ?? null, values: j.values ?? {} } : null), () => null);

const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const cell = (v: string | null) => (v === null ? "NULL" : v.replace(/\t/g, " ").replace(/\r?\n/g, " "));
const size = (p: Pad) => (p.kind === "table" ? `${p.rows?.length ?? 0} row${p.rows?.length === 1 ? "" : "s"}${p.more ? " (more not shown)" : ""}` : `${(p.text ?? "").split("\n").length} lines`);
/** What Copy copies: a table tab separated with its header, else the text. */
export function textOf(p: Pad): string {
  if (p.kind !== "table") return p.text ?? "";
  return [(p.columns ?? []).join("\t"), ...(p.rows ?? []).map((r) => r.map(cell).join("\t"))].join("\n");
}

/** "🔒 Customers in Paris · Hermes 14:32": the pad's title line; a click opens it. */
export const PadChip = ({ pad, nameOf, onOpen }: { pad: Pad; nameOf: (k: string) => string; onOpen: () => void }) => (
  <button type="button" className="btn btn-outline btn-xs font-semibold truncate max-w-xs" data-testid="sensitive-pad-chip" aria-keyshortcuts="Alt+4"
    title={`Sensitive-data pad: "${pad.title}", written for ${nameOf(pad.agent)} at ${hm(pad.at)} (${size(pad)}). Only you see it, the agents never do. Alt+4`} onClick={onOpen}>
    🔒 {pad.title} <span className="font-normal opacity-60">· {nameOf(pad.agent)} {hm(pad.at)}</span>
  </button>
);

export function SensitivePadModal({ room, view, nameOf, onClose, onPicked }: { room: string; view: PadView; nameOf: (k: string) => string; onClose: () => void; onPicked: (v: PadView) => void }) {
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"result" | "sql">("result");
  const [note, setNote] = useState("");
  const p = view.pad;
  const [atSeen, setAtSeen] = useState(p?.at);
  if (p?.at !== atSeen) { setAtSeen(p?.at); setTab("result"); setNote(""); }
  const pick = async (row: number) => {
    setBusy(true);
    try {
      const r = await fetch("/api/sensitive/pad", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room, pick: row }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `the AI Hub answered ${r.status}`);
      onPicked({ pad: j.pad, values: j.values ?? {} });
      setNote(`Picked row ${row + 1}: ${Object.keys(p?.keep ?? {}).map((n) => `$${n}`).join(", ")} set for the agent, which never sees the values.`);
    } catch (e) { setNote(`Not picked: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const copy = (t: string, what: string) => { void navigator.clipboard?.writeText(t).then(() => setNote(`${what} copied.`), () => setNote("Could not copy.")); };
  return (
    <Modal testId="sensitive-pad" wide onClose={onClose} title={<span className="truncate">🔒 {p ? p.title : "Sensitive-data pad"}</span>}>
      {!p ? <p className="opacity-60" data-testid="sensitive-pad-empty">Nothing yet. When an agent runs a private query in this call or meeting, its rows come here, and only here: the agent gets only how many rows there are and their columns.</p> : (
        <div data-testid="sensitive-pad-body">
          <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
            <span className="badge badge-success badge-sm" data-testid="sensitive-pad-source">{p.source}</span>
            <span className="opacity-70">for {nameOf(p.agent)} at {hm(p.at)} · {size(p)}</span>
            {p.sql && <span className="join ml-2">
              <button type="button" className={`btn btn-xs join-item ${tab === "result" ? "btn-active" : ""}`} data-testid="sensitive-pad-tab-result" onClick={() => setTab("result")}>Result</button>
              <button type="button" className={`btn btn-xs join-item ${tab === "sql" ? "btn-active" : ""}`} data-testid="sensitive-pad-tab-sql" onClick={() => setTab("sql")}>SQL</button>
            </span>}
            <button type="button" className="btn btn-outline btn-xs ml-auto" data-testid="sensitive-pad-copy" onClick={() => (tab === "sql" && p.sql ? copy(p.sql, "The query") : copy(textOf(p), p.kind === "table" ? "The table (tab separated)" : "The text"))}>Copy</button>
          </div>
          {p.keep && <div className="text-xs mb-2" data-testid="sensitive-pad-choice">The agent asked for one row: Pick it, and {Object.keys(p.keep).map((n) => `$${n}`).join(", ")} {Object.keys(p.keep).length === 1 ? "is" : "are"} set for it, without it seeing the values.{p.picked !== undefined ? ` Row ${p.picked + 1} is picked.` : ""}</div>}
          {tab === "sql" && p.sql ? <pre className="text-xs bg-base-200 rounded p-3 whitespace-pre-wrap" data-testid="sensitive-pad-sql">{p.sql}</pre>
            : p.kind === "text" ? <pre className="text-xs bg-base-200 rounded p-3 whitespace-pre-wrap" data-testid="sensitive-pad-text">{p.text}</pre>
            : (
              <div className="overflow-auto max-h-[60vh]">
                <table className="table table-xs table-pin-rows" data-testid="sensitive-pad-table">
                  <thead><tr>{p.keep && <th />}{(p.columns ?? []).map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                  <tbody>{(p.rows ?? []).map((r, i) => (
                    <tr key={i} className={p.picked === i ? "bg-success/15" : ""}>
                      {p.keep && <td><button type="button" className="btn btn-xs" data-testid="sensitive-pad-pick" disabled={busy} onClick={() => void pick(i)}>Pick</button></td>}
                      {r.map((v, j) => <td key={j} className={v === null ? "opacity-40" : ""}>{v === null ? "NULL" : v}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          {Object.keys(view.values).length > 0 && <div className="text-xs mt-3 opacity-70" data-testid="sensitive-pad-values">Private values of this call: {Object.keys(view.values).sort().map((n) => `$${n}`).join(", ")}</div>}
        </div>
      )}
      {note && <div className="text-xs mt-2" data-testid="sensitive-pad-note">{note}</div>}
    </Modal>
  );
}
