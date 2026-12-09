"use client";

import { useEffect, useState } from "react";
import { pauseOrResume, preload, startReading, stopReading, type ReadState } from "@/lib/voice/readAloud";
import type { TimedWord } from "@/lib/voice/karaoke";
import { Key } from "./Key";

/*
 * "Read it aloud" over a slide (R; decision 35): the slide's words in the agent's voice (lib/voice/readAloud.ts, the voice worker's `say`), the
 * sentence being said in a strip with its words lit as they are said; R again pauses and goes on, Stop beside it. Moving to another slide
 * stops the reading. The slide shown and the next one are made beforehand, so a press plays at once.
 */
const CSS = `
.hub-k span{opacity:.38;transition:opacity .18s,color .18s,background-color .18s;border-radius:4px;padding:0 1px}
.hub-k span.on{opacity:1}
.hub-k span.now{opacity:1;color:#fff;background:#2563eb;box-shadow:0 0 8px #2563eb}
`;

function Words({ words, el }: { words: TimedWord[]; el: number }) {
  return <>{words.map((w, i) => <span key={i} className={el >= w.to ? "on" : el >= w.from ? "now" : ""}>{w.text}{" "}</span>)}</>;
}

/** The reader of one slide: `id` the slide (another id stops the reading), `spoken` what is read, `next` the next slide's (made beforehand). */
export function useReadAloud(id: string, agent: string | undefined, spoken: string, next?: string) {
  const [read, setRead] = useState<ReadState | undefined>(undefined);
  const [err, setErr] = useState("");
  useEffect(() => () => stopReading(), [id]);
  useEffect(() => {
    if (!agent || !spoken) return;
    const t = setTimeout(() => { preload(agent, spoken); if (next) preload(agent, next, 1); }, 400); // not for a slide only passed through
    return () => clearTimeout(t);
  }, [agent, spoken, next]);
  const toggle = () => {
    if (!agent || !spoken) return;
    if (read?.id === id) { pauseOrResume(); return; }
    setErr("");
    startReading(id, agent, spoken, setRead, setErr);
  };
  return { read: read?.id === id ? read : undefined, err, toggle, stop: stopReading, can: !!agent && !!spoken };
}

export function ReadAloudBar({ r, name }: { r: ReturnType<typeof useReadAloud>; name: string }) {
  const { read, err } = r;
  return (
    <div className="flex items-center gap-2 min-h-[1.75rem]" data-testid="read-aloud" data-state={read?.state ?? "off"}>
      <style>{CSS}</style>
      <button type="button" className="btn btn-outline btn-xs" data-testid="read-aloud-toggle" aria-keyshortcuts="R" disabled={!r.can}
        title={!read ? `Read this slide aloud in ${name}'s voice (R)` : read.state === "paused" ? "Go on (R)" : "Pause (R)"} onClick={r.toggle}>
        {!read ? "🔊 Read it aloud" : read.state === "paused" ? "▶ Go on" : "⏸ Pause"}<Key k="R" />
      </button>
      {read && <button type="button" className="btn btn-outline btn-xs" data-testid="read-aloud-stop" title="Stop reading" onClick={r.stop}>■ Stop</button>}
      {read && (
        <div className="hub-k flex-1 min-w-0 text-sm truncate" data-testid="read-aloud-words" title={read.chunks[read.at]}>
          {read.state === "loading" && !read.words.length ? <span className="opacity-60">{read.chunks[read.at]}</span> : <Words words={read.words} el={read.el} />}
        </div>
      )}
      {err && <span className="text-xs text-error" data-testid="read-aloud-error" title={err}>Could not read it aloud: {err}</span>}
    </div>
  );
}
