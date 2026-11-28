"use client";

import { useEffect } from "react";
import { HubModal } from "@/components/shared/HubModal";
import { closePrompts, promptsContext, togglePrompts, usePromptsOpen } from "@/lib/prompts/promptsOpener";
import { PromptsTab } from "./PromptsTab";

/**
 * The Prompts window, on every page: Alt+P opens and closes it. It opens on the agent the page is with (the AI Hub window's chat box, a chat
 * page) and, there, Insert puts a prompt into that chat box (fill a [PLACEHOLDER], then send). For administrators only, as the AI is.
 */
export function PromptsModal({ enabled }: { enabled: boolean }) {
  const open = usePromptsOpen();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyP" || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return; // AltGr (Ctrl+Alt) types letters on some keyboards: left alone
      e.preventDefault();
      if (!e.repeat) togglePrompts();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
  if (!open || !enabled) return null;
  const insert = promptsContext().insert;
  return (
    <HubModal title={<>Prompts <span className="text-sm opacity-60 font-normal hidden md:inline">(Alt+P)</span></>} onClose={closePrompts} testId="prompts-modal" z={90}>
      <PromptsTab inWindow initialAgent={open.agent} onInsert={insert ? (t) => { insert(t); closePrompts(); } : undefined} />
    </HubModal>
  );
}
