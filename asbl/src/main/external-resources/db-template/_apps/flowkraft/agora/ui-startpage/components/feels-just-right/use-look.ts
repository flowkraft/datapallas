// When a frame looks at its own screen.
import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";

/**
 * Looks at the screen each time it has stood still for a moment, to tell the page what is on it. `look` answers whether something is still on
 * its way, and is called again then. `isTouched`: by a person; what the Canvas does by itself brings nothing to another state.
 */
export function useLook(look: (isTouched: boolean) => boolean) {
  const now = useRef(look);
  useEffect(() => { now.current = look; });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isTouched = false;
    const touch = (e: Event) => { isTouched ||= e.isTrusted; };
    const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (now.current(isTouched)) later(); }, 600); };
    const watch = new MutationObserver(later);
    watch.observe(document.getElementById("canvasWorkArea")!, { subtree: true, childList: true, attributes: true, characterData: true });
    const stop = useCanvasStore.subscribe(later);
    window.addEventListener("pointerdown", touch, true);
    window.addEventListener("keydown", touch, true);
    later();
    return () => {
      clearTimeout(timer);
      watch.disconnect();
      stop();
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("keydown", touch, true);
    };
  }, []);
}

/** How much higher its closed part makes a panel while a person has it open. */
export function opened(panel: Element, moreOptionsId: string): number {
  const more = panel.querySelector<HTMLDetailsElement>(`#${moreOptionsId}[open]`);
  return more ? more.offsetHeight - (more.querySelector<HTMLElement>("summary")?.offsetHeight ?? 0) : 0;
}
