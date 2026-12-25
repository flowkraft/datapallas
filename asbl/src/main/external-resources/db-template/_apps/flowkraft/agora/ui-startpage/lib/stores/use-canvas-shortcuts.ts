import { useEffect } from "react";
import { useCanvasStore } from "./canvas-store";

interface ShortcutHandlers {
  onUndo: () => void;
  onRedo: () => void;
}

/** Where a key is meant for what is there, and not for the widget behind it. */
const NOT_THE_CANVAS = '#configPanel, [role="dialog"]';

/** Inputs nothing is typed into: they have no undo of their own, so the key takes back what the click did. */
const CLICKED = ["checkbox", "radio", "range", "color", "button"];

export function useCanvasShortcuts({ onUndo, onRedo }: ShortcutHandlers) {
  const { editMode, selectedWidgetId, removeWidget, selectWidget } = useCanvasStore();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't intercept when typing in inputs or rich-text editors (CodeMirror, etc.).
      // A key typed inside a web component's shadow DOM (the slicer's search box) reaches the
      // window with the component itself as its target: the element typed in is the path's first.
      const el = ((e.composedPath?.()[0] ?? e.target) as HTMLElement);
      const tag = el?.tagName;
      const isUndo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z";
      const isClicked = tag === "SELECT" || (tag === "INPUT" && CLICKED.includes((el as HTMLInputElement).type));
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) && !(isUndo && isClicked)) return;
      // CodeMirror renders as <div> elements — detect via .cm-editor wrapper
      // or contenteditable on the inner content area.
      if (el?.closest?.(".cm-editor")) return;
      if (el?.isContentEditable) return;
      const isElsewhere = !!el?.closest?.(NOT_THE_CANVAS) || !!document.querySelector('[aria-modal="true"]');

      // Delete — remove selected widget
      if ((e.key === "Delete" || e.key === "Backspace") && editMode && selectedWidgetId && !isElsewhere) {
        e.preventDefault();
        removeWidget(selectedWidgetId);
      }

      // Escape — deselect widget. First it closes what is open, a list of the panel or the rows behind a number, and
      // whoever used it for that says so: hence after everybody had the key.
      if (e.key === "Escape" && selectedWidgetId && !isElsewhere) {
        setTimeout(() => { if (!e.defaultPrevented) selectWidget(null); });
      }

      // Ctrl+Z — undo
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        onUndo();
      }

      // Ctrl+Shift+Z — redo. With Shift held the browser reports the key as "Z",
      // so this branch has to compare without case; the undo branch above never
      // sees Shift and is left exactly as it is.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && e.shiftKey) {
        e.preventDefault();
        onRedo();
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editMode, selectedWidgetId, removeWidget, selectWidget, onUndo, onRedo]);
}
