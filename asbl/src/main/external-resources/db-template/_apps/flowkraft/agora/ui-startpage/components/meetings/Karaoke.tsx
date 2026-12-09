"use client";

import { useEffect, useState } from "react";
import type { TimedWord } from "@/lib/voice/karaoke";

/**
 * Read-along: the sentence an agent is saying in a meeting, word by word. The words not said yet are dim, the said ones full, the word being
 * said on the speaker's colour. The timing is a guess from the sentence's length (lib/voice/karaoke.ts), from the moment its voice is heard.
 */
export function KaraokeWords({ words, el }: { words: TimedWord[]; el: number }) {
  return <>{words.map((w, i) => <span key={i} className={`transition-opacity rounded px-[1px] ${el >= w.to ? "opacity-100" : el >= w.from ? "opacity-100 bg-primary text-primary-content" : "opacity-40"}`}>{w.text}{" "}</span>)}</>;
}

/** The sentence being said, lit as far as the time since `since`. */
export function ReadAlong({ words, since }: { words: TimedWord[]; since: number }) {
  const [now, setNow] = useState(() => Date.now());
  const last = words[words.length - 1]?.to ?? 0;
  useEffect(() => {
    let raf = 0;
    const tick = () => { setNow(Date.now()); if (Date.now() - since < last + 500) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [since, last]);
  return <span data-testid="meeting-read-along"><KaraokeWords words={words} el={now - since} /></span>;
}
