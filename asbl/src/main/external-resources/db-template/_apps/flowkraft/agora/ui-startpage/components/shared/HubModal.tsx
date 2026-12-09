"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A window over everything (the Agora window and its chat box too): the Team & AI Settings window and the Prompts window (Alt+P). Esc or ✕
 * closes it; Esc goes to the one on top only, and a "Sure? Yes No" in it takes Esc first (Sure.tsx). Full screen on a phone.
 */
export function HubModal({ title, onClose, testId, z = 80, children }: { title: ReactNode; onClose: () => void; testId: string; z?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const modals = document.querySelectorAll("[aria-modal='true']");
      if (modals[modals.length - 1] !== box.current) return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="fixed inset-0 flex items-center justify-center md:p-6" style={{ zIndex: z }}>
      <div className="absolute inset-0 bg-black/50" data-testid={`${testId}-backdrop`} onClick={onClose} />
      <div ref={box} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} data-testid={testId}
        className="relative bg-base-100 text-base-content shadow-2xl flex flex-col w-full h-full md:h-auto md:max-h-[90vh] md:max-w-6xl md:rounded-lg border border-base-300">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-base-300">
          <h2 className="text-lg font-semibold flex-1 min-w-0 truncate">{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-square" aria-label="Close" data-testid={`${testId}-close`} onClick={onClose}>✕</button>
        </div>
        <div className="flex-1 min-h-0 overflow-auto p-4 flex flex-col">{children}</div>
      </div>
    </div>
  );
}
