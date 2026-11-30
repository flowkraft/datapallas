"use client";

import { useCallback, useRef, type KeyboardEvent } from "react";
import { NOT_BROWSING, browseSent, readSent, withSent, writeSent, type Browse } from "./sent-history";

/*
 * Up / Down in a chat box brings back the lines sent from it before (sent-history.ts says how). The lines are kept in this
 * browser per `scope`, so they are there again after a reload: "agent:<slug>" for an agent (its chat page and the Agora
 * window's chat box share them), "meeting" for the meetings' box. A browser that keeps nothing (a private window, storage
 * blocked) still has them until the page is left.
 */
const unsaved = new Map<string, string[]>();

function storage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

function load(scope: string): string[] {
  const s = storage();
  return unsaved.get(scope) ?? (s ? readSent(s, scope) : []);
}

function save(scope: string, sent: string[]) {
  const s = storage();
  if (s && writeSent(s, scope, sent)) unsaved.delete(scope);
  else unsaved.set(scope, sent);
}

/**
 * `keys` goes first in the box's onKeyDown and says whether it took the key (then the box does nothing else with it);
 * `remember` is called with each line sent. `setText` puts a line in the box.
 */
export function useSentHistory(scope: string, setText: (text: string) => void) {
  const browse = useRef<Browse>(NOT_BROWSING);
  const remember = useCallback((text: string) => {
    save(scope, withSent(load(scope), text));
    browse.current = NOT_BROWSING;
  }, [scope]);
  const keys = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return false;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return false;
    const el = e.currentTarget;
    const r = browseSent(load(scope), browse.current, e.key, { value: el.value, selectionStart: el.selectionStart, selectionEnd: el.selectionEnd });
    if (!r) return false;
    e.preventDefault();
    browse.current = r.browse;
    setText(r.text);
    return true;
  }, [scope, setText]);
  return { keys, remember };
}
