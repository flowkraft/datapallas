"use client";

import type { ComponentType } from "react";
import type { WidgetType } from "@/lib/stores/canvas-store";
import { bestType, DATA_TYPES, whatItLacks } from "@/lib/explore-data/smart-defaults";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { WIDGET_NAMES } from "../widget-names";
import { ChoiceGrid } from "./parts";

type Icon = ComponentType<{ className?: string }>;

const icon = (path: string): Icon => function TypeIcon({ className }) {
  return <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d={path} /></svg>;
};

const TYPES: Partial<Record<WidgetType, { label: string; Icon: Icon }>> = {
  tabulator: { label: "Table", Icon: icon("M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 0 1-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0 1 12 19.5m9.75-14.25c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h.008v.008h-.008v-.008Zm0 3.75h.008v.008h-.008v-.008Zm-3 3.75h.008v.008h-.008v-.008Z") },
  chart: { label: "Chart", Icon: icon("M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z") },
  value: { label: "Value", Icon: icon("M5.25 8.25h15m-16.5 7.5h15m-1.8-13.5-3.9 19.5m-2.1-19.5-3.9 19.5") },
  pivot: { label: "Pivot", Icon: icon("M3.75 4.5h16.5v15H3.75zM3.75 9h16.5M9 4.5v15") },
  trend: { label: "Trend", Icon: icon("M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941") },
  gauge: { label: "Gauge", Icon: icon("M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z") },
  progress: { label: "Progress", Icon: icon("M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 0 1 0 3.75H5.625a1.875 1.875 0 0 1 0-3.75Z") },
  detail: { label: "Detail", Icon: icon("M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z") },
  map: { label: "Map", Icon: icon("M9 6.75V15m6-6v8.25m.503 3.498 4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 0 0-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0Z") },
  sankey: { label: "Sankey", Icon: icon("M13.5 16.875h3.375m0 0h3.375m-3.375 0V13.5m0 3.375v3.375M6 10.5h2.25a2.25 2.25 0 0 0 0-4.5H6v4.5Zm0 0H3.75m2.25 0v4.5m0-4.5v-4.5m0 9H3.75") },
};

/** What the widget is shown as. Every type keeps its place whatever the data is; the ones it does not fit say what they need. HTML of
 *  somebody's own stands under them in a custom widget (`offersOwnHtml`), for whoever needs what none of them is. */
export function VisualizeAs({ type, facts, offersOwnHtml, onPick }: {
  type: WidgetType; facts: WidgetFacts | null; offersOwnHtml: boolean; onPick: (type: WidgetType) => void;
}) {
  const best = facts ? bestType(facts) : null;
  return (
    <div id="visualizeAsSection">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-base-content/60">Visualize as</p>
      <ChoiceGrid
        id="btnVisualizeAs" label="Visualize as" value={type} columns={5} onPick={(picked) => onPick(picked as WidgetType)}
        choices={DATA_TYPES.map((value) => ({
          value, ...TYPES[value]!, needs: (facts && whatItLacks(value, facts)) ?? undefined, best: value === best,
        }))}
      />
      {offersOwnHtml && (
        <button id="btnVisualizeAs-html" type="button" aria-pressed={type === "html"} onClick={() => onPick("html")} title="Draw these rows with HTML you write yourself"
          className={`mt-1 flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary/60 ${
            type === "html" ? "bg-primary/10 text-primary" : "text-base-content/70 hover:bg-base-200 hover:text-base-content"}`}>
          {/* Heroicon: code-bracket */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" /></svg>
          {WIDGET_NAMES.html}
        </button>
      )}
    </div>
  );
}
