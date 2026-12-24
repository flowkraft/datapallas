"use client";

import { useEffect, useRef } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { cubeDisplayOf } from "@/lib/explore-data/cube-selection";
import { useCubeTree } from "@/lib/explore-data/use-cube-tree";
import { useRbElementReady } from "./useRbElementReady";

interface CubeRendererWidgetProps {
  widgetId: string;
}

/**
 * The cube itself on the canvas: the widget of a data source whose `visualQuery.showInDashboard`
 * is set (W3). Inside it is `<rb-cube-renderer>` in author mode (W4.8) — the same field tree, the
 * same filters and the same result area a viewer will get in the published dashboard, asked with
 * the author's own credential and of the cube the widget names.
 *
 * Everything ticked here is written back to `visualQuery.cubeSelection` and regenerates
 * `generatedSql`, so unchecking Show In Dashboard later leaves current frozen SQL behind. The
 * result under the tree follows the widget type: number → value, chart → chart, else table.
 *
 * The bundle is loaded globally by RbWebComponentsLoader in app/layout.tsx.
 */
export function CubeRendererWidget({ widgetId }: CubeRendererWidgetProps) {
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);

  const query = widget?.dataSource?.visualQuery;
  const cubeId = query?.cubeId || "";
  /** Which cube of the file the widget was built on: the renderer starts on that one. */
  const savedCubeName = query?.cubeName || "";
  const display = cubeDisplayOf(widget?.type);

  const ref = useRef<HTMLElement>(null);
  const ready = useRbElementReady("rb-cube-renderer");

  // Author mode reads the cube by itself (`/api/cubes/{id}` and parse-dsl), so all this widget
  // hands over is which cube, which connection and what the answer should look like.
  useEffect(() => {
    if (!ready || !ref.current || !cubeId) return;
    const el = ref.current as HTMLElement & {
      cubeId?: string;
      cubeName?: string;
      connectionId?: string;
      apiBaseUrl?: string;
      display?: string;
    };
    const rbConfig = (typeof window !== "undefined"
      ? (window as unknown as { rbConfig?: { apiBaseUrl: string } }).rbConfig
      : undefined);
    el.cubeName = savedCubeName;
    el.connectionId = connectionId || "";
    el.apiBaseUrl = rbConfig?.apiBaseUrl || "";
    el.display = display;
    // Last: author mode starts as soon as it has a cube id, and it starts with the rest set.
    el.cubeId = cubeId;
  }, [ready, cubeId, savedCubeName, connectionId, display]);

  // A tick here is the widget's question, as one in the panel is, and its SQL is there for the day the cube is not shown any more.
  const refused = useCubeTree(widgetId, ref, ready);

  if (!cubeId) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-base-content/60">
        Pick a cube in the Data tab
      </div>
    );
  }
  if (!ready) return <div className="flex items-center justify-center h-full text-xs text-base-content/60">Loading components...</div>;

  return (
    <div className="h-full flex flex-col">
      {/* @ts-expect-error - Web component custom element */}
      <rb-cube-renderer
        ref={ref}
        id={`widgetViz-${widgetId}`}
        component-id={widgetId}
        style={{ display: "block", width: "100%", flex: 1, overflow: "auto" }}
      />
      {refused && <p id={`widgetSqlError-${widgetId}`} role="alert" className="max-h-16 shrink-0 overflow-auto px-2 py-0.5 text-[11px] text-error">{refused}</p>}
    </div>
  );
}
