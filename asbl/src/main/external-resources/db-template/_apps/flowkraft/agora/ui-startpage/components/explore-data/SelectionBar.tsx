"use client";

// lucide-react removed
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { writerOfPicks } from "@/lib/explore-data/cell-format";
import { nameForReader } from "@/lib/explore-data/column-titles";

export function SelectionBar() {
  const selections = useCanvasStore((s) => s.exploreSelections);
  const toggleSelection = useCanvasStore((s) => s.toggleExploreSelection);
  const clearSelections = useCanvasStore((s) => s.clearExploreSelections);
  // A day that is picked is written as the dashboard writes its days.
  useCanvasStore((s) => s.dashboardSettings.locale);

  // Whenever something is picked, whatever picked it: a slicer, or a click on a widget whose
  // author ticked "Clicks filter the dashboard". The same bar says the same thing on the
  // published dashboard (`RbReport`), with the same ids.
  if (selections.length === 0) return null;

  return (
    <div id="selectionBar" className="shrink-0 border-b border-base-300 bg-primary/5 px-4 py-1.5 flex items-center gap-2 flex-wrap">
      <span className="text-[10px] text-base-content/60 uppercase tracking-wider font-medium">Selections</span>
      {selections.map((s, i) => (
        <span
          key={`${s.field}-${s.value}-${i}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-primary/10 text-primary border border-primary/20"
        >
          <span className="font-medium">{nameForReader(s.field)}:</span> {writerOfPicks(s.field, selections.filter((o) => o.field === s.field).map((o) => o.value))(s.value)}
          <button
            id={`btnRemoveSelection-${s.field}-${s.value}`}
            type="button"
            title="Take it out"
            aria-label={`Take ${s.value} out`}
            onClick={() => toggleSelection(s.field, s.value)}
            className="p-0.5 rounded-full hover:bg-primary/20 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-2.5 h-2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </span>
      ))}
      <button
        id="btnClearSelections"
        onClick={clearSelections}
        className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] text-base-content/60 hover:bg-base-200 transition-colors"
      >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-2.5 h-2.5"><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
        Clear all
      </button>
    </div>
  );
}
