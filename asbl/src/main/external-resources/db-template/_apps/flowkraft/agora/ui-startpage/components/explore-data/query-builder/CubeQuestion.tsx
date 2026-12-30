"use client";

import { useEffect, useRef, useState } from "react";
import { asDerivedWrite, useCanvasStore, type CubeParamBinding, type VisualQuery } from "@/lib/stores/canvas-store";
import { fetchCubeFilterOptions } from "@/lib/rb-api";
import { cubeBindableMembers, narrowedBy } from "@/lib/explore-data/cube-selection";
import { askOfCube, NO_FIELDS } from "@/lib/explore-data/question-clicks";
import type { DashboardBindings } from "@/lib/explore-data/use-bindings";
import { useCubeTree } from "@/lib/explore-data/use-cube-tree";
import { readCubeFile } from "@/lib/explore-data/use-cubes";
import { SwitchSetting } from "../config-panels/parts";
import { useRbElementReady } from "../widgets/useRbElementReady";
import { CubeBindStep } from "./CubeBindStep";

/** Room on the canvas for the field tree and a result under it, given once: a size the person chose afterwards stays. */
const CUBE_WIDGET_MIN_ROWS = 8;

type FieldTree = HTMLElement & {
  cubeConfig?: unknown; cubeName?: string; connectionId?: string; apiBaseUrl?: string;
  fetchFilterOptions?: (dimension: string, search: string) => Promise<unknown>;
};

/** Written down with the cube it was read from: another cube has no answer yet. */
interface Read { cubeId: string; config: unknown; name: string; error: string | null }

/** The question to a cube: its field tree, or the cube on the canvas for those who show it there. */
export function CubeQuestion({ widgetId, query, connectionId, bindings: offers }: { widgetId: string; query: VisualQuery; connectionId: string | null; bindings: DashboardBindings }) {
  const cubeId = query.cubeId ?? "";
  const isReady = useRbElementReady("rb-cube-renderer");
  const [read, setRead] = useState<Read | null>(null);
  const cube = read?.cubeId === cubeId && !read.error ? read : null;
  const tree = useRef<HTMLElement>(null);
  const isTreeHere = isReady && cube !== null && !query.showInDashboard;
  const cubeName = query.cubeName || cube?.name || "";

  useEffect(() => {
    let isHere = true;
    (async () => {
      try {
        // The whole file: the tree's own list shows its cubes, and the name says which one it starts on.
        const file = await readCubeFile(cubeId);
        if (isHere) setRead({ cubeId, ...file, error: null });
      } catch (e) {
        if (isHere) setRead({ cubeId, config: null, name: "", error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { isHere = false; };
  }, [cubeId]);

  useEffect(() => {
    const el = tree.current as FieldTree | null;
    if (!isTreeHere || !el || !cube) return;
    el.cubeConfig = cube.config;
    el.cubeName = cubeName;
    el.connectionId = connectionId ?? "";
    el.apiBaseUrl = (window as unknown as { rbConfig?: { apiBaseUrl: string } }).rbConfig?.apiBaseUrl ?? "";
    // The one call the tree may make: without it a field has no filter to click.
    el.fetchFilterOptions = (dimension, search) => fetchCubeFilterOptions(cubeId, dimension, connectionId ?? "", search, cubeName);
  }, [isTreeHere, cube, connectionId, cubeId, cubeName]);

  const refusedTicks = useCubeTree(widgetId, tree, isTreeHere, cube ?? undefined);

  // A binding shows at once; the question has it when the server has written its SQL.
  const [bound, setBound] = useState<CubeParamBinding[] | null>(null);
  const [refusedBinding, setRefusedBinding] = useState<string | null>(null);
  const bindings = bound ?? query.cubeSelection?.paramBindings ?? [];
  const latest = useRef(bindings);
  latest.current = bindings;
  const bind = (edit: (now: CubeParamBinding[]) => CubeParamBinding[]) => {
    const paramBindings = edit(latest.current);
    latest.current = paramBindings;
    setBound(paramBindings);
    void askOfCube(widgetId, (now) => ({ ...now, cubeSelection: { ...(now.cubeSelection ?? NO_FIELDS), paramBindings: paramBindings.length > 0 ? paramBindings : undefined } }), cube?.config)
      .then((why) => { setBound((b) => (b === paramBindings ? null : b)); setRefusedBinding(why); });
  };

  const show = (showInDashboard: boolean) => {
    const { widgets, updateWidgetDataSource, updateWidgetPosition, updateWidgetDisplayConfig } = useCanvasStore.getState();
    const widget = widgets.find((w) => w.id === widgetId);
    if (!widget?.dataSource) return;
    updateWidgetDataSource(widgetId, { ...widget.dataSource, visualQuery: { ...query, showInDashboard: showInDashboard || undefined, showHints: showInDashboard || undefined } });
    const isGrowing = showInDashboard && !widget.displayConfig.cubeGrown;
    asDerivedWrite(() => {
      // Also when nothing in them changes: the settings that follow the data are worked out again, the title among them.
      updateWidgetDisplayConfig(widgetId, isGrowing ? { ...widget.displayConfig, cubeGrown: true } : widget.displayConfig);
      if (isGrowing && widget.gridPosition.h < CUBE_WIDGET_MIN_ROWS) updateWidgetPosition(widgetId, { ...widget.gridPosition, h: CUBE_WIDGET_MIN_ROWS });
    });
  };

  const refused = refusedTicks ?? refusedBinding;
  return (
    <div className="space-y-2">
      {read?.cubeId === cubeId && read.error ? <Problem>This cube cannot be read: {read.error}</Problem>
        : query.showInDashboard ? <p id="cubeOnCanvasNote" className="text-xs text-base-content/60">Pick its fields in the cube on the canvas.</p>
          : !isTreeHere ? <p role="status" className="text-xs text-base-content/60">Reading the cube…</p> : (
            // As tall as its folders: the panel scrolls, and nothing in it scrolls by itself.
            <div className="rounded-md border border-base-300 p-1">
              {/* @ts-expect-error — Web component custom element */}
              <rb-cube-renderer id="cubeQueryBuilderRenderer" ref={tree} style={{ display: "block" }} />
            </div>
          )}
      {refused && <Problem id="cubeSqlError">{refused}</Problem>}
      <div>
        <SwitchSetting id="chkCubeShowInDashboard" label="Viewers pick the fields" value={Boolean(query.showInDashboard)} onChange={show} />
        <p className="text-[11px] text-base-content/60">The cube itself stands on the dashboard, with its list of fields and filters.</p>
      </div>
      <CubeBindStep members={narrowedBy(cubeBindableMembers(cube?.config ?? null, cubeName), query.cubeSelection)} bindings={bindings} offers={offers} onChange={bind} />
    </div>
  );
}

function Problem({ id, children }: { id?: string; children: React.ReactNode }) {
  return <p id={id} role="alert" className="max-h-32 overflow-auto rounded-md border border-error/20 bg-error/10 p-2 text-xs text-error">{children}</p>;
}
