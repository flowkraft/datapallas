"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";

/* The small pieces every part of Agents Events & Debug uses: the agent's face and name, times and sizes, the Yes / No question and the modal. */

export const nameOf = (key: string) => CHAT_AGENTS[key]?.name ?? key.charAt(0).toUpperCase() + key.slice(1);

/** The agent's avatar and name (all six, Pythia too). */
export function AgentFace({ agent, size = 28, withName = true }: { agent: string; size?: number; withName?: boolean }) {
  const cfg = CHAT_AGENTS[agent];
  const Avatar = cfg?.Avatar;
  return (
    <span className="inline-flex items-center gap-2" data-agent={agent}>
      {Avatar ? <Avatar size={size} /> : <span className="avatar placeholder"><span className="bg-base-300 rounded-full text-xs" style={{ width: size, height: size }}>{agent.slice(0, 2)}</span></span>}
      {withName && <span className={`font-semibold ${cfg?.accentClass ?? ""}`}>{nameOf(agent)}</span>}
    </span>
  );
}

export const when = (t: number | string | null | undefined) => (t ? new Date(t).toLocaleString() : "-");
export const ago = (t: number | string | null | undefined) => {
  if (!t) return "-";
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;
};
export const dur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`; };
/** 21255 -> "21.3K" */
export const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));
export const clip = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n)}…` : s);

export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j as T;
}
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j?.error || `HTTP ${r.status}`), { status: r.status, body: j });
  return j as T;
}

/** Y answers Yes, Esc answers No, for the question shown last (and only while no text field has the focus for Y). */
function useYesNo(onYes: () => void, onNo: () => void, enabled = true) {
  const yes = useRef(onYes), no = useRef(onNo);
  useEffect(() => { yes.current = onYes; no.current = onNo; });
  useEffect(() => {
    if (!enabled) return;
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === "Escape") { e.preventDefault(); no.current(); }
      else if ((e.key === "y" || e.key === "Y") && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); yes.current(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [enabled]);
}

/** "Sure? Yes No" inline. */
export function Sure({ text = "Sure?", onYes, onNo, danger = true, testId = "sure" }: { text?: ReactNode; onYes: () => void; onNo: () => void; danger?: boolean; testId?: string }) {
  useYesNo(onYes, onNo);
  return (
    <span className="inline-flex items-center gap-2" data-testid={testId}>
      <span className="font-semibold text-sm">{text}</span>
      <button type="button" className={`btn btn-xs ${danger ? "btn-error" : "btn-primary"}`} data-testid={`${testId}-yes`} onClick={onYes}>Yes <kbd className="kbd kbd-xs">Y</kbd></button>
      <button type="button" className="btn btn-xs btn-ghost" data-testid={`${testId}-no`} onClick={onNo}>No <kbd className="kbd kbd-xs">Esc</kbd></button>
    </span>
  );
}

/** A modal with a title, a body and a footer; Esc closes it unless `busy`. */
export function Modal({ title, children, footer, onClose, busy = false, wide = false, testId }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean; testId?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" data-testid={testId} onClick={() => { if (!busy) onClose(); }}>
      <div className={`bg-base-100 rounded-box shadow-xl w-full ${wide ? "max-w-6xl" : "max-w-2xl"} max-h-[92vh] flex flex-col`} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-base-300 font-semibold flex items-center gap-2">{title}<button type="button" className="btn btn-sm btn-ghost btn-circle ml-auto" aria-label="Close" disabled={busy} data-testid={testId ? `${testId}-close` : undefined} onClick={onClose}>✕</button></div>
        <div className="px-5 py-4 overflow-y-auto text-sm">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-base-300 flex justify-end gap-2" data-testid={testId ? `${testId}-footer` : undefined}>{footer}</div>}
      </div>
    </div>
  );
}

/** A Yes / No footer for a modal: Y and Esc too. */
export function YesNoFooter({ onYes, onNo, yesDisabled, busy, yesText = "Yes", testId }: { onYes: () => void; onNo: () => void; yesDisabled?: boolean; busy?: boolean; yesText?: string; testId: string }) {
  useYesNo(() => { if (!yesDisabled && !busy) onYes(); }, () => { if (!busy) onNo(); });
  return (
    <>
      <button type="button" className="btn btn-sm btn-error" disabled={yesDisabled || busy} data-testid={`${testId}-yes`} onClick={onYes}>{busy ? <><span className="loading loading-spinner loading-xs" />Working…</> : <>{yesText} <kbd className="kbd kbd-xs">Y</kbd></>}</button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} data-testid={`${testId}-no`} onClick={onNo}>No <kbd className="kbd kbd-xs">Esc</kbd></button>
    </>
  );
}

/** A labelled block with a Copy button. */
export function CopyBlock({ label, text, children }: { label: string; text: string; children?: ReactNode }) {
  const [done, setDone] = useState<null | boolean>(null);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); } catch { setDone(false); } setTimeout(() => setDone(null), 1800); };
  return (
    <div className="mb-3" data-testid="copy-block" data-label={label}>
      <div className="flex items-center mb-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-base-content/60">{label}</span>
        <button type="button" className="btn btn-xs btn-ghost ml-auto" data-testid="copy-block-copy" disabled={!text} onClick={copy}>{done === null ? "Copy" : done ? "✓ Copied" : "Could not copy"}</button>
      </div>
      {children ?? <pre className="bg-base-200 rounded p-2 text-xs whitespace-pre-wrap break-words max-h-96 overflow-auto">{text || "(empty)"}</pre>}
    </div>
  );
}
