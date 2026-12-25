"use client";

import { useState } from "react";
import { fetchDslExample } from "@/lib/explore-data/ai-prompt-builder";
import { DslExampleDialog } from "./DslExampleDialog";

/** Opens the dialog that writes a prompt for an AI. */
export function HeyAiButton({ id, onClick }: { id: string; onClick: () => void }) {
  return (
    <button id={id} type="button" onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-2 py-1.5 text-xs font-medium text-base-content transition-colors hover:bg-base-200">
      {/* Heroicon: sparkles */}
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="w-3.5 h-3.5 text-violet-500"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 1 2.455 2.456ZM16.5 20.25l-.259 1.035a3.375 3.375 0 0 1-2.455 2.456L12.75 24l1.036-.259a3.375 3.375 0 0 0 2.455-2.456l.259-1.035Z" /></svg>
      Hey AI, Help Me…
    </button>
  );
}

/** "Show Example": the one that stands in the prompt for the AI, read when somebody asks for it. */
export function ShowExample({ id, componentType }: { id: string; componentType: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [example, setExample] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const show = async () => {
    if (example === null) {
      setIsLoading(true);
      try {
        setExample(await fetchDslExample(componentType) || "// No example available");
      } catch (err) {
        setExample(`// Failed to load example: ${err instanceof Error ? err.message : String(err)}`);
      }
      setIsLoading(false);
    }
    setIsOpen(true);
  };

  return (
    <>
      <button id={id} type="button" onClick={show} disabled={isLoading} className="text-[10px] text-primary hover:underline disabled:opacity-50">
        {isLoading ? "Loading…" : "Show Example"}
      </button>
      <DslExampleDialog open={isOpen} onClose={() => setIsOpen(false)} componentType={componentType} example={example ?? ""} />
    </>
  );
}
