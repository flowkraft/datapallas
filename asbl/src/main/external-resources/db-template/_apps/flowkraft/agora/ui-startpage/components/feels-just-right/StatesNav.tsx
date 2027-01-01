"use client";

// What the page shows: all, none, whole widgets, or some of their states.
import { useState } from "react";
import { WIDGET_NAMES } from "@/components/explore-data/widget-names";
import { WIDGET_STATES, type WidgetState } from "@/lib/explore-data/widget-contracts";
import { PARTS, show, showNamed, type Part } from "./shown-states";

export const partName = (part: Part) => (part === "any" ? "Every widget" : part === "filter" ? "Dashboard Filter" : WIDGET_NAMES[part]);

const idsOf = (states: WidgetState[]) => states.map((s) => s.id);

/** "Map: no internet" stands under Map: "No internet". */
function shortName({ name }: WidgetState): string {
  const short = name.slice(name.indexOf(": ") + 1).trim();
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function StatesNav({ shown }: { shown: Set<string> }) {
  const [open, setOpen] = useState<Part[]>([]);
  const openPart = (part: Part, isOpen: boolean) => setOpen((all) => (isOpen ? [...all.filter((p) => p !== part), part] : all.filter((p) => p !== part)));
  const button = "text-base-content/70 underline-offset-4 hover:text-base-content hover:underline";
  return (
    <nav aria-label="Widgets" className="w-full shrink-0 self-start text-sm xl:sticky xl:top-24 xl:max-h-[calc(100vh-7rem)] xl:w-64 xl:overflow-y-auto">
      <div className="mb-2 flex items-baseline gap-3 px-2 text-xs">
        <button id="btnShowAllStates" type="button" className={button} onClick={() => show(idsOf(WIDGET_STATES))}>Select all</button>
        <button id="btnShowNoStates" type="button" className={button} onClick={() => show(idsOf(WIDGET_STATES), false)}>None</button>
        <span id="shownStatesCount" className="ml-auto tabular-nums text-base-content/40">{shown.size} of {WIDGET_STATES.length}</span>
      </div>
      <ul>
        {PARTS.map(([part, states]) => {
          const ticked = states.filter((s) => shown.has(s.id)).length;
          const isAll = ticked === states.length;
          const isOpen = open.includes(part);
          return (
            <li key={part}>
              <div className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-base-200">
                <Tick id={`chkPart-${part}`} label={partName(part)} isOn={isAll} isPartly={ticked > 0 && !isAll}
                  onChange={() => { show(idsOf(states), !isAll); if (!isAll) openPart(part, true); }} />
                <a href={`#${part}`} onClick={() => { showNamed(part); openPart(part, true); }} className="min-w-0 flex-1 text-base-content/70 hover:text-base-content">
                  {partName(part)}
                </a>
                <button id={`btnOpenPart-${part}`} type="button" aria-expanded={isOpen} aria-label={`The states of ${partName(part)}`} onClick={() => openPart(part, !isOpen)}
                  className="flex items-center gap-1 text-base-content/40 hover:text-base-content">
                  <span className="tabular-nums">{ticked === 0 || isAll ? states.length : `${ticked}/${states.length}`}</span>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true" className={`h-3 w-3 transition-transform ${isOpen ? "rotate-90" : ""}`}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                  </svg>
                </button>
              </div>
              {isOpen && (
                <ul className="mb-1 ml-4">
                  {states.map((state) => (
                    <li key={state.id} className="flex items-start gap-2 rounded-md px-2 py-0.5 text-xs hover:bg-base-200">
                      <Tick id={`chkState-${state.id}`} label={state.name} isOn={shown.has(state.id)} onChange={() => show([state.id], !shown.has(state.id))} />
                      <a href={`#${state.id}`} onClick={() => showNamed(state.id)} className="min-w-0 pt-px text-base-content/60 hover:text-base-content">{shortName(state)}</a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Tick({ id, label, isOn, isPartly = false, onChange }: { id: string; label: string; isOn: boolean; isPartly?: boolean; onChange: () => void }) {
  return (
    <input id={id} type="checkbox" aria-label={label} checked={isOn} onChange={onChange} className="checkbox checkbox-xs shrink-0"
      ref={(box) => { if (box) box.indeterminate = isPartly; }} />
  );
}
