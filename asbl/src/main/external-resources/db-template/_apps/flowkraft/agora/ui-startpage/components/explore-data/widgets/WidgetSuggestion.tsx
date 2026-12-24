"use client";

import { useState, type ReactNode } from "react";
import { IconSparkles as Sparkles } from "@/components/shared/Icons";

/** What a widget offers to do by itself when nobody said yet what it should show: one sentence and one button. */
export function WidgetSuggestion({ title, button, buttonId, onAccept, children, below }: {
  title: string; button: string; buttonId: string;
  /** What the button does. What it throws is said under it. */
  onAccept: () => void | Promise<void>;
  children: ReactNode;
  /** Something smaller to do instead. */
  below?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const accept = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onAccept();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="h-full flex items-center justify-center p-3">
      <div className="text-center max-w-xs">
        <div className="w-9 h-9 mx-auto mb-2 rounded-full bg-primary/10 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-primary" />
        </div>
        <p className="text-sm font-medium text-base-content mb-1">{title}</p>
        <p className="text-xs text-base-content/60 mb-3">{children}</p>
        <button
          id={buttonId} type="button" onClick={accept} disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-content text-xs font-medium hover:bg-primary/90 disabled:opacity-60"
        >
          <Sparkles className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
          {busy ? "One moment…" : button}
        </button>
        {problem && <p role="status" className="mt-2 text-[11px] text-error">{problem}</p>}
        {below}
      </div>
    </div>
  );
}
