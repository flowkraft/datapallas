import { useEffect, useRef } from "react";

/** What Escape closes, the one opened last on top. */
const openNow: Array<() => void> = [];

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  // Whoever has the key after this one sees that it was used.
  e.preventDefault();
  openNow[openNow.length - 1]?.();
}

/** Escape closes this while it is open, and nothing else that is open behind it. */
export function useEscape(isOpen: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    if (!isOpen) return;
    const mine = () => close.current();
    openNow.push(mine);
    if (openNow.length === 1) window.addEventListener("keydown", onKey);
    return () => {
      openNow.splice(openNow.indexOf(mine), 1);
      if (openNow.length === 0) window.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);
}
