"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sure } from "@/components/shared/Sure";

/*
 * The Minutes of Meeting of one meeting in the History (src/services/voice/meeting/minutes.ts writes them when it ends). Read only; ✎ asks
 * "Sure?" and opens the text for correction; once it differs from the saved one "Save? Yes No" shows. A correction is kept as it is: the agents
 * are not sent it again. A meeting without minutes (the writer failed, or the hub restarted) has Write minutes: only written, nobody is sent
 * anything.
 */
type Doc = { state: "writing" | "ok" | "failed"; at: number; text?: string; writer?: string; edited?: boolean; error?: string };

export function MinutesTab({ room, empty, nameOf }: { room: string; empty: boolean; nameOf: (k: string) => string }) {
  const [doc, setDoc] = useState<Doc | null | undefined>(undefined); // undefined: loading; null: none yet
  const [mode, setMode] = useState<"read" | "ask" | "edit">("read");
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/voice-lc/minutes?room=${encodeURIComponent(room)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!live.current) return;
      if (!r.ok) { setErr(j.error || `answered ${r.status}`); setDoc((d) => (d === undefined ? null : d)); return; }
      setErr(""); setDoc(j.minutes ?? null);
    } catch { if (live.current) { setErr("Could not reach the AI Hub."); setDoc((d) => (d === undefined ? null : d)); } }
  }, [room]);
  // a new room is a new MinutesTab (key={room}): nothing to reset here
  useEffect(() => { if (empty) return; const t = setTimeout(() => void load(), 0); return () => clearTimeout(t); }, [empty, load]);
  useEffect(() => { if (doc?.state !== "writing") return; const t = setInterval(() => void load(), 2000); return () => clearInterval(t); }, [doc?.state, load]);

  const call = async (method: "POST" | "PUT", body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/voice-lc/minutes", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ room, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error || `answered ${r.status}`); else { await load(); setMode("read"); }
    } catch { setErr("Could not reach the AI Hub."); }
    setBusy(false);
  };
  const copy = (t: string) => { void navigator.clipboard?.writeText(t).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };

  if (empty) return <p className="opacity-60" data-testid="minutes-empty">Nothing was recorded, so there are no minutes.</p>;
  if (doc === undefined) return <p className="opacity-60" data-testid="minutes-loading"><span className="loading loading-spinner loading-xs mr-2" />Loading the minutes…</p>;
  if (doc?.state === "writing") return <p className="opacity-60" data-testid="minutes-writing"><span className="loading loading-spinner loading-xs mr-2" />{doc.writer ? `${nameOf(doc.writer)} is writing the minutes…` : "The minutes are being written…"}</p>;
  if (!doc || doc.state === "failed") {
    return (
      <div data-testid="minutes-none">
        <p className="opacity-60 mb-2">Not written{doc?.error ? ` (${doc.error})` : ""}.</p>
        <button type="button" className="btn btn-outline btn-primary btn-sm" data-testid="minutes-write" disabled={busy} onClick={() => void call("POST", {})}>{busy && <span className="loading loading-spinner loading-xs" />}Write minutes</button>
        <span className="text-xs opacity-60 ml-2">Only writes them; the agents are not sent anything.</span>
        {err && <div className="text-xs text-error mt-2" data-testid="minutes-error">{err}</div>}
      </div>
    );
  }
  const text = doc.text ?? "", editing = mode === "edit", dirty = editing && draft !== text;
  return (
    <div data-testid="minutes">
      <div className="flex items-center gap-2 mb-2 min-h-7">
        <span className="text-xs opacity-60 flex-1">{doc.writer ? `Written by ${nameOf(doc.writer)}` : "Written"}{doc.edited ? " · corrected by hand" : ""}{editing ? " · editing" : ""}</span>
        <button type="button" className="btn btn-outline btn-xs" data-testid="minutes-copy" title="Copy the whole minutes" onClick={() => copy(editing ? draft : text)}>{copied ? "Copied" : "Copy"}</button>
        {mode === "read" && <button type="button" className="btn btn-outline btn-xs" data-testid="minutes-edit" title="Correct the minutes" aria-label="Edit the minutes" onClick={() => setMode("ask")}>✎</button>}
        {mode === "ask" && <Sure onYes={() => { setDraft(text); setMode("edit"); }} onNo={() => setMode("read")} />}
        {dirty && <Sure text="Save?" onYes={() => void call("PUT", { text: draft })} onNo={() => { setDraft(text); setMode("read"); }} />}
      </div>
      <textarea className="textarea textarea-bordered w-full font-mono text-xs" data-testid="minutes-text" rows={18} readOnly={!editing} disabled={busy} value={editing ? draft : text} onChange={(e) => setDraft(e.target.value)} aria-label="Minutes of Meeting" />
      {err && <div className="text-xs text-error mt-2" data-testid="minutes-error">{err}</div>}
    </div>
  );
}
