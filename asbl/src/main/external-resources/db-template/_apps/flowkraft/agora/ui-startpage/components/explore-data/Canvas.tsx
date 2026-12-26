"use client";

import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import { type Compactor, GridLayout, type Layout, type LayoutItem, verticalCompactor } from "react-grid-layout";
import { placesAround, ROW_GAP, ROW_HEIGHT } from "@/lib/explore-data/tile-places";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { useCubes } from "@/lib/explore-data/use-cubes";
import { useLasting } from "@/lib/explore-data/use-lasting";
import { asDerivedWrite, useCanvasStore, type WidgetType } from "@/lib/stores/canvas-store";
import { isTile } from "@/lib/explore-data/widget-settings";
import { WidgetErrorBoundary } from "./widgets/WidgetErrorBoundary";
import { WidgetShell } from "./widgets/WidgetShell";

import "react-grid-layout/css/styles.css";

const GRID_COLS = 12;
const GRID_MARGIN: readonly [number, number] = [ROW_GAP, ROW_GAP];
/** How long a tile is on its way to another place (the style sheet of the grid), and a little more. */
const TILE_MOVES_MS = 250;

/** What there is on the left to start from: only what is really there. It speaks once that is known, and says the same until something else is. */
function FirstStep() {
  const connectionId = useCanvasStore((s) => s.connectionId);
  const { isRead } = useConnectionType(connectionId);
  const schema = useConnectionSchema();
  const cubes = useCubes(connectionId);
  const [said, setSaid] = useState("");
  // A canvas that opens has none for a moment, until it takes the default one.
  const hasNone = useLasting(!connectionId, isRead ? 600 : 3000);
  const isKnown = connectionId ? schema !== undefined && cubes !== undefined : hasNone;
  const [hasTables, hasCubes] = [!!schema?.tables.length, !!cubes?.length];
  const now = !isKnown ? said
    : !connectionId ? "Pick a connection on the left"
      : hasTables || hasCubes ? `Pick ${[hasTables && "a table", hasCubes && "a cube"].filter(Boolean).join(" or ")} on the left`
        : "Start with a custom widget on the left";
  if (now !== said) setSaid(now);
  return <>{now || "\u00a0"}</>;
}

export function Canvas() {
  const { widgets, editMode, selectedWidgetId, selectWidget, updateLayout, dashboardSettings: said } = useCanvasStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const pressedOnRef = useRef<Element | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width); // without the area's padding
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // A new widget may stand below all the others, and one that becomes another type takes the place of that type: the canvas goes there. So it
  // does for one that is selected from elsewhere, like the one that keeps the canvas from being published. A widget in sight stays where it is.
  const knownRef = useRef<Map<string, WidgetType> | null>(null);
  const selectedType = widgets.find((w) => w.id === selectedWidgetId)?.type;
  useEffect(() => {
    if (!selectedWidgetId) return;
    const isAdded = knownRef.current !== null && !knownRef.current.has(selectedWidgetId);
    const isOther = !isAdded && knownRef.current !== null && knownRef.current.get(selectedWidgetId) !== selectedType;
    // The grid gives a new widget its place a moment after it is in the canvas, and moves one that is there already.
    const timer = setTimeout(() => {
      const area = containerRef.current?.getBoundingClientRect();
      const tile = document.getElementById(`widgetDragHandle-${selectedWidgetId}`);
      if (!area || !tile) return;
      const { top, bottom } = tile.getBoundingClientRect();
      if (isAdded || isOther || bottom < area.top || top > area.bottom) tile.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, isOther ? TILE_MOVES_MS : 16);
    return () => clearTimeout(timer);
  }, [selectedWidgetId, selectedType]);
  useEffect(() => { knownRef.current = new Map(widgets.map((w) => [w.id, w.type])); }, [widgets]);

  const layout: Layout = useMemo(
    () =>
      widgets.map((w) => ({
        i: w.id,
        x: w.gridPosition.x,
        y: w.gridPosition.y,
        w: w.gridPosition.w,
        h: w.gridPosition.h,
        minW: 2,
        minH: isTile(w.type) ? 2 : 1, // in one row its number would hide its title
        static: !editMode,
      })),
    [widgets, editMode]
  );

  // The tile a person holds, and how all of them stood when it was taken: the grid itself only knows the last step of the way.
  const heldRef = useRef<{ id: string; before: Layout } | null>(null);
  const byHandRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const hold = (before: Layout, tile: LayoutItem | null) => {
    heldRef.current = tile && { id: tile.i, before };
    byHandRef.current = true;
    // The last tile made smaller makes the canvas shorter: scrolled to its end, it would slide away under the hand.
    if (gridRef.current) gridRef.current.style.minHeight = `${gridRef.current.offsetHeight}px`;
  };
  // Held at the edge, a tile makes the canvas scroll. The canvas ends below its last row, not below the tile: it would run away for ever.
  const lift = (before: Layout, tile: LayoutItem | null) => {
    hold(before, tile);
    if (gridRef.current) gridRef.current.style.overflowY = "clip";
  };
  const letGo = () => {
    heldRef.current = null;
    if (gridRef.current) gridRef.current.style.minHeight = gridRef.current.style.overflowY = "";
  };
  const compactor: Compactor = useMemo(() => ({
    ...verticalCompactor,
    compact: (now, cols) => {
      const held = heldRef.current && now.find((tile) => tile.i === heldRef.current!.id);
      return held ? placesAround(heldRef.current!.before, held) : verticalCompactor.compact(now, cols);
    },
  }), []);

  const handleLayoutChange = useCallback(
    (newLayout: Layout) => {
      if (!editMode) return;
      const write = () => updateLayout(
        newLayout.map((l) => ({ i: l.i, x: l.x, y: l.y, w: l.w, h: l.h }))
      );
      // A drag or a resize is a step of its own. When a widget has come, gone, or become wider because it shows something
      // else now, the grid only makes room for that: the same step completing. As a second one it would hide the first from
      // Ctrl+Z and clear Redo.
      if (byHandRef.current) write();
      else asDerivedWrite(write);
      byHandRef.current = false;
    },
    [editMode, updateLayout]
  );

  return (
    <div
      id="canvasGridArea"
      ref={containerRef}
      // What the dashboard says for all its widgets, where each of them looks for it, as on its published page (`dashboard-values.ts`).
      data-dashboard=""
      data-currency={said.currency} data-decimals={said.decimals} data-compact={said.compact} data-locale={said.locale} data-palette={said.palette}
      className="flex-1 overflow-auto bg-base-100 p-4"
      onMouseDownCapture={(e) => { pressedOnRef.current = e.target as Element; }}
      // A click beside the widgets selects none of them. A press that began in one and ended outside, like text that was marked, is no such click.
      onClick={() => { if (!pressedOnRef.current?.closest(".react-grid-item")) selectWidget(null); }}
    >
      {widgets.length === 0 ? (
        <div className="flex items-center justify-center h-full min-h-[400px]">
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-base-200/50 flex items-center justify-center">
              <svg className="w-8 h-8 text-base-content/60/50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
            </div>
            <h3 className="font-sans! tracking-normal! text-lg font-medium text-base-content mb-1">Empty canvas</h3>
            <p className="text-sm text-base-content/60 max-w-xs"><FirstStep /></p>
          </div>
        </div>
      ) : (
        // The grid's own box, for anything that measures its columns: inside the area's padding it
        // is exactly as wide and as tall as the grid (react-grid-layout keeps no id of its own).
        // It names the widget added last, which need not be the one selected.
        <div id="canvasGrid" ref={gridRef} data-newest-widget-id={widgets[widgets.length - 1].id}>
        <GridLayout
          className="layout"
          layout={layout}
          width={containerWidth}
          gridConfig={{
            cols: GRID_COLS,
            rowHeight: ROW_HEIGHT,
            margin: GRID_MARGIN,
            containerPadding: null,
            maxRows: Infinity,
          }}
          dragConfig={{
            enabled: editMode,
            handle: ".react-grid-drag-handle",
            // A button or a link in a widget is pressed, not dragged.
            cancel: "button, a, input, select",
          }}
          resizeConfig={{
            enabled: editMode,
          }}
          compactor={compactor}
          onDragStart={lift}
          onDragStop={letGo}
          onResizeStart={hold}
          onResizeStop={letGo}
          onLayoutChange={handleLayoutChange}
        >
          {widgets.map((widget) => (
            <div key={widget.id} id={`widgetDragHandle-${widget.id}`}>
              <WidgetErrorBoundary resetKey={`widget:${widget.id}:${widget.type}`} widgetId={widget.id}>
                <WidgetShell widgetId={widget.id} type={widget.type} />
              </WidgetErrorBoundary>
              {editMode && (
                <>
                  {/* L-bracket resize hint: two short bars at the bottom-right corner,
                      rendered as siblings of WidgetShell so no widget content (tabulator,
                      chart, etc.) can cover them. */}
                  <div
                    id={`widgetResizeGrip-${widget.id}`}
                    aria-hidden="true"
                    style={{ position: "absolute", right: 0, bottom: 0, width: 15, height: 4, background: "var(--color-base-content)", zIndex: 30, pointerEvents: "none" }}
                  />
                  <div
                    aria-hidden="true"
                    style={{ position: "absolute", right: 0, bottom: 0, width: 4, height: 15, background: "var(--color-base-content)", zIndex: 30, pointerEvents: "none" }}
                  />
                </>
              )}
            </div>
          ))}
        </GridLayout>
        </div>
      )}
    </div>
  );
}
