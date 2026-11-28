"use client";

import { useEffect, useRef } from "react";
import type { SlashCommand } from "./slashCommands";

/** The list of commands above the box: the one chosen is highlighted; a click or a tap takes it. Keys are handled by the box (useSlashBox). */
export function SlashMenu({ items, at, onPick, onHover }: { items: SlashCommand[]; at: number; onPick: (c: SlashCommand) => void; onHover: (i: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { (list.current?.children[at] as HTMLElement | undefined)?.scrollIntoView?.({ block: "nearest" }); }, [at]);
  return (
    <div className="absolute left-0 right-0 bottom-full mb-1 z-40 bg-base-100 border border-base-300 rounded-box shadow overflow-hidden" data-testid="slash-menu" role="listbox" aria-label="Commands">
      <div ref={list} className="max-h-60 overflow-y-auto">
        {items.map((c, i) => (
          <div key={c.name} role="option" aria-selected={i === at} data-testid="slash-item" data-command={c.name}
            className={`px-3 py-1.5 cursor-pointer ${i === at ? "bg-primary/10" : ""}`}
            onMouseDown={(e) => { e.preventDefault(); onPick(c); }} onMouseMove={() => onHover(i)}>
            <div className="flex items-baseline gap-2"><span className="font-semibold">{c.name}</span>{c.args && <span className="text-xs opacity-60">{c.args}</span>}</div>
            <div className="text-xs opacity-70">{c.help}</div>
          </div>
        ))}
      </div>
      <div className="text-[11px] opacity-60 px-3 py-1 border-t border-base-300">↑ ↓ choose · Tab or Enter completes · Esc closes</div>
    </div>
  );
}
