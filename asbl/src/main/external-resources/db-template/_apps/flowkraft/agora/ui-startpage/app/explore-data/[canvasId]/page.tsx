"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
// heroicons replace lucide ChevronRight / ChevronLeft
import { persistedStateOf, useCanvasStore, type DashboardSettings, type ParametersConfig } from "@/lib/stores/canvas-store";
import { useSaveStatusStore } from "@/lib/stores/save-status-store";
import { usePublishStatusStore, publishSignature, isAsPublished } from "@/lib/stores/publish-status-store";
import { usePublishDirty } from "@/lib/stores/use-publish-dirty";
import { fetchCanvas } from "@/lib/rb-api";
import { useCanvasAutosave } from "@/lib/stores/use-canvas-autosave";
import { useCanvasHistory } from "@/lib/stores/use-canvas-history";
import { useCanvasShortcuts } from "@/lib/stores/use-canvas-shortcuts";
import { Canvas } from "@/components/explore-data/Canvas";
import { SchemaBrowser } from "@/components/explore-data/SchemaBrowser";
import { ConfigPanel } from "@/components/explore-data/ConfigPanel";
import { CanvasToolbar } from "@/components/explore-data/CanvasToolbar";
import { FilterBar } from "@/components/explore-data/FilterBar";
import { SelectionBar } from "@/components/explore-data/SelectionBar";
import { toast } from "sonner";
import { setPageContext } from "@/lib/hub-window/lookingAt";
import { offerPageShot } from "@/lib/hub-window/tabShot";
import { setTurnHooks } from "@/lib/hub-window/chatSessions";
import { canvasAbout, canvasTurnHooks, type CanvasRecord } from "@/lib/explore-data/canvas-door";
import { useRbElementReady } from "@/components/explore-data/widgets/useRbElementReady";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { valuesFor } from "@/lib/explore-data/filter-values";

/** A canvas as the backend answers it, into the store: on load, and again after an agent's turn changed it. Then the selected widget stays
 * selected while it is still there, and the filters keep what was picked in them. */
function canvasIntoStore(canvasId: string, canvas: Record<string, unknown>, isAgain = false) {
  const keepSelected = isAgain ? useCanvasStore.getState().selectedWidgetId : null;
  const state = JSON.parse((canvas.state as string) || "{}");
  const parametersConfig: ParametersConfig = { parameters: [], ...(state.parametersConfig as ParametersConfig | undefined) };
  const widgets = state.widgets || [];
  const { filterValues, parametersConfig: before, loadCanvas } = useCanvasStore.getState();
  loadCanvas({
    id: canvas.id as string,
    name: canvas.name as string,
    description: (canvas.description as string) || "",
    connectionId: (canvas.connectionId as string) || null,
    widgets,
    parametersConfig,
    dashboardSettings: (state.dashboardSettings as DashboardSettings | undefined) ?? {},
    ...(isAgain ? { filterValues: valuesFor(parametersConfig.parameters, before?.parameters ?? [], filterValues) } : {}),
    selectedWidgetId: keepSelected && widgets.some((w: { id?: string }) => w.id === keepSelected) ? keepSelected : null,
    exportedReportCode: (canvas.exportedReportCode as string) || null,
  });
  const signature = publishSignature(canvas.name as string, (canvas.connectionId as string) || null, (canvas.state as string) || "{}");
  usePublishStatusStore.getState().reset(!!canvas.exportedReportCode && isAsPublished(canvasId, signature));
}

interface PageProps {
  params: Promise<{ canvasId: string }>;
}

export default function CanvasEditorPage({ params }: PageProps) {
  const { canvasId } = use(params);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  /** Set when the canvas could not be read although it may be there; `asked` counts the tries. */
  const [unread, setUnread] = useState("");
  const [asked, setAsked] = useState(0);
  const store = useCanvasStore();
  const history = useCanvasHistory();

  // Sidebar collapse state
  const [leftOpen, setLeftOpen] = useState(true);
  const { selectedWidgetId } = store;

  useCanvasShortcuts({ onUndo: history.undo, onRedo: history.redo });

  const { flushSave } = useCanvasAutosave(canvasId, !loading);
  usePublishDirty(!loading);

  useEffect(() => {
    let isHere = true; // a canvas that answers after the person went to another one is not shown over it
    const load = async () => {
      useSaveStatusStore.getState().reset();
      usePublishStatusStore.getState().reset(false);
      let canvas: Record<string, unknown>;
      try {
        canvas = await fetchCanvas(canvasId) as Record<string, unknown>;
      } catch (e) {
        if (!isHere) return;
        if (!/\b404\b/.test(String(e))) { setUnread("DataPallas did not answer, so this canvas could not be opened."); return; }
        toast.error("There is no such canvas any more");
        router.push("/explore-data");
        return;
      }
      if (!isHere) return;
      canvasIntoStore(canvasId, canvas);
      history.startOver();
      setLoading(false);
    };
    load();
    return () => { isHere = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasId, asked]);

  const handleSave = useCallback(() => { void flushSave(); }, [flushSave]);

  // The Agora window on this canvas (canvas-door.ts): the "looking at" block says what only the running page knows (each widget's
  // rows or error and how long it took, the filters set or not, the selected widget); Athena's turn finds the pending autosave saved, and the canvas
  // she changed is shown as she left it.
  const { name, connectionId, widgets, queryResults, htmlDrawings, filterValues, parametersConfig } = store;
  const componentsReady = useRbElementReady("rb-chart"); // one bundle defines them all
  useEffect(() => {
    if (!loading) setPageContext(canvasAbout({ id: canvasId, name, connectionId, widgets, selectedWidgetId, results: queryResults, htmlDrawings, filterValues, filters: parametersConfig.parameters, componentsReady }));
  }, [loading, canvasId, name, connectionId, widgets, selectedWidgetId, queryResults, htmlDrawings, filterValues, parametersConfig, componentsReady]);
  useEffect(() => () => setPageContext(""), []);
  // the chat box's camera: the canvas as the user sees it (its toolbar, filters, widgets and panels)
  useEffect(() => {
    if (loading) return;
    offerPageShot({ what: "the canvas", el: () => document.getElementById("canvasBuilderRoot") });
    return () => offerPageShot(null);
  }, [loading]);
  useEffect(() => {
    if (loading) return;
    setTurnHooks(canvasTurnHooks({
      flush: flushSave,
      fetch: async () => (await fetchCanvas(canvasId)) as CanvasRecord,
      local: () => {
        const s = useCanvasStore.getState();
        return { name: s.name, description: s.description, connectionId: s.connectionId, state: persistedStateOf(s.widgets, s.parametersConfig, s.dashboardSettings) };
      },
      reload: (c) => {
        canvasIntoStore(canvasId, c as Record<string, unknown>, true);
        toast.info(`${CHAT_AGENTS.athena?.name ?? "Athena"} changed this canvas: it is shown as she left it.`);
      },
    }));
    return () => setTurnHooks(null);
  }, [loading, canvasId, flushSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flushSave]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = useSaveStatusStore.getState().status;
      if (s === "dirty" || s === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        {unread ? (
          <div id="canvasUnread" role="alert" className="space-y-3 text-center text-sm text-base-content/70">
            <p>{unread}</p>
            <button type="button" id="btnOpenAgain" onClick={() => { setUnread(""); setAsked((n) => n + 1); }} className="btn btn-sm">Try again</button>
          </div>
        ) : <div className="text-base-content/60 text-sm">Loading canvas…</div>}
      </div>
    );
  }

  return (
    <div id="canvasBuilderRoot" className="flex flex-col h-[calc(100vh-4rem)]">
      <CanvasToolbar
        canvasId={canvasId}
        onSave={handleSave}
        onUndo={history.undo}
        onRedo={history.redo}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
      />
      <FilterBar />
      <SelectionBar />
      <div className="flex flex-1 overflow-hidden">
        {store.editMode && (
          leftOpen ? (
            <SchemaBrowser onCollapse={() => setLeftOpen(false)} />
          ) : (
            <button
              id="btnExpandLeftPanel"
              onClick={() => setLeftOpen(true)}
              className="w-6 shrink-0 border-r border-base-300 bg-base-200/30 flex items-center justify-center hover:bg-base-200 transition-colors"
              title="Show sidebar"
            >
              {/* Heroicon: chevron-right */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-base-content font-bold"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
            </button>
          )
        )}
        {/* canvasWorkArea wraps the canvas grid + right config panel so a single
            screenshot can capture them together without the left tables panel
            or its expand chevron leaking in — see captureWidgetZoom. */}
        <div id="canvasWorkArea" className="flex flex-1 overflow-hidden">
          <Canvas />
          {store.editMode && (
            store.isPanelOpen ? (
              <ConfigPanel />
            ) : (
              <button
                id="btnExpandRightPanel"
                onClick={() => store.openPanel()}
                className="w-6 shrink-0 border-l border-base-300 bg-base-200/30 flex items-center justify-center hover:bg-base-200 transition-colors"
                title="Show config panel"
              >
                {/* Heroicon: chevron-left */}
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5 text-base-content font-bold"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
