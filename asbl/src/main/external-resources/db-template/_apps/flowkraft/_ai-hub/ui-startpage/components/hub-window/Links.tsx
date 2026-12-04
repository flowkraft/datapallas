"use client";

import { useState } from "react";
import type { HubLink } from "@/lib/hub-window/tabs";

/** "🔗 Links": a small window of the tab's links, each opening in a new tab; Esc, ✕ or a click beside it closes it. */
export function Links({ links }: { links: HubLink[] }) {
  const [open, setOpen] = useState(false);
  if (!links.length) return null;
  return (
    <>
      <button type="button" className="btn btn-outline btn-xs whitespace-nowrap" data-testid="hub-links" aria-haspopup="dialog" aria-expanded={open}
        title={links.map((l) => `${l.label}${l.note ? ` (${l.note})` : ""}`).join("\n")} onClick={() => setOpen(true)}>🔗 Links</button>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30" data-testid="hub-links-backdrop" onClick={() => setOpen(false)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
          <div role="dialog" aria-modal="true" aria-label="Links" data-testid="hub-links-window" className="bg-base-100 text-base-content rounded-box shadow-xl p-4 w-max max-w-[min(720px,calc(100vw-1rem))]"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-4 mb-2">
              <h3 className="font-semibold text-sm">🔗 Links</h3>
              <button type="button" className="btn btn-ghost btn-xs" aria-label="Close" data-testid="hub-links-close" autoFocus onClick={() => setOpen(false)}>✕</button>
            </div>
            <ul className="space-y-1 text-sm">
              {links.map((l) => (
                <li key={l.url} className="break-all">
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="link link-primary" data-testid="hub-link">{l.label} ↗</a>
                  {l.note && <span className="opacity-60"> ({l.note})</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
