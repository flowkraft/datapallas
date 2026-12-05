/*
 * The keys of the rename field of a call or meeting in the History list (components/meetings/HistoryTitle.tsx), decided apart from the screen.
 * The field sits inside its History row, whose Enter opens the transcript: a key the field answers is its own and goes no further.
 */
export type TitleMode = "show" | "edit" | "sure" | "saving";

/** What a key pressed in the rename field does: `own` (the field answers it, so the row around it must not get it too), `to` the field's next
 * mode, or "ask" (Enter on the name being edited: "Save the new name?", or back to showing it when it did not change). A key that composes a
 * character (an input method) is the browser's. */
export function titleKey(key: string, mode: TitleMode, composing = false): { own: boolean; to: TitleMode | "ask" } {
  if (composing) return { own: false, to: mode };
  if (key === "Enter") return { own: true, to: mode === "edit" ? "ask" : mode };
  if (key === "Escape") return { own: true, to: mode === "sure" ? "edit" : mode === "edit" ? "show" : mode };
  return { own: false, to: mode };
}
