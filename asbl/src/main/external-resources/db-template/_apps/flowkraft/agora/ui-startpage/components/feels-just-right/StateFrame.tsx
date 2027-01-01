"use client";

// One state of a widget: the real widget and its real panel, on the real sample data. Nothing is saved, so a reload puts it back.
import { useEffect, useState } from "react";
import { Canvas } from "@/components/explore-data/Canvas";
import { ConfigPanel } from "@/components/explore-data/ConfigPanel";
import { generateCubeSql, parseDsl } from "@/lib/rb-api";
import { useCanvasStore, type ParamMeta, type Widget } from "@/lib/stores/canvas-store";
import { useCanvasHistory } from "@/lib/stores/use-canvas-history";
import { useCanvasShortcuts } from "@/lib/stores/use-canvas-shortcuts";
import {
  controlsOnScreen, dataSourceOf, settingDifferences, stateById, wordsOf, MORE_OPTIONS, SAMPLE_CONNECTION, SETTINGS_AREA, type SampleDashboard, type WidgetState,
} from "@/lib/explore-data/widget-contracts";
import { listenToTheQuestions, LiveFilter, type Asked } from "./FilterFrame";
import { tellThePage } from "./frame-report";
import { stateNow } from "./state-now";
import { opened, useLook } from "./use-look";

/** The state as the only widget of a canvas nobody saves, wide enough to read, selected. Stops when somebody looks at another by then. */
async function putOnCanvas(state: WidgetState, isGone: () => boolean) {
  const s = useCanvasStore.getState();
  const canvas = {
    id: "", name: state.name, description: "", connectionId: SAMPLE_CONNECTION, widgets: [],
    parametersConfig: { parameters: state.filters?.parameters ?? [], columns: state.filters?.columns },
    dashboardSettings: state.dashboard ?? {}, exportedReportCode: null,
  };
  s.loadCanvas(canvas);
  const id = s.addWidget(state.widget);
  const { gridPosition } = useCanvasStore.getState().widgets[0];
  s.updateWidgetPosition(id, { ...gridPosition, w: Math.min(12, gridPosition.w * 2) }); // the frame is about half a canvas wide
  const question = dataSourceOf(state.question);
  if (question) s.updateWidgetDataSource(id, question);
  s.updateWidgetDisplayConfig(id, structuredClone(state.settings));
  // The SQL of a cube is written by the server when its fields are picked in the Data tab.
  const { cubeId, cubeSelection } = question?.visualQuery ?? {};
  if (question && cubeId && cubeSelection && cubeSelection.dimensions.length + cubeSelection.measures.length > 0) {
    const generatedSql = await generateCubeSql(cubeId, SAMPLE_CONNECTION, cubeSelection);
    if (isGone()) return;
    s.updateWidgetDataSource(id, { ...question, generatedSql });
  }
  // As it is opened the next day: a slicer has the values picked that it starts with.
  s.loadCanvas({ ...canvas, widgets: useCanvasStore.getState().widgets, selectedWidgetId: state.filters ? null : id });
}

/** The filters of a sample dashboard, with widgets of its own under each other. */
async function putSampleOnCanvas({ name, connectionId, code, parametersConfig, dashboardSettings = {}, widgets }: SampleDashboard, isGone: () => boolean) {
  const filters = parametersConfig ?? { parameters: ((await parseDsl("reportparameters", code)).parameters ?? []) as ParamMeta[] };
  const put: Widget[] = [];
  for (const { h, dataSource, ...widget } of widgets) {
    const { cubeId, cubeSelection } = dataSource.visualQuery ?? {};
    const generatedSql = dataSource.generatedSql ?? (cubeId && cubeSelection ? await generateCubeSql(cubeId, connectionId, cubeSelection) : undefined);
    put.push({ ...widget, id: `sample-${put.length}`, dataSource: { ...dataSource, generatedSql }, gridPosition: { x: 0, y: put.reduce((y, w) => y + w.gridPosition.h, 0), w: 12, h: Math.max(h, 3) }, columns: null, shape: null });
  }
  if (isGone()) return;
  useCanvasStore.getState().loadCanvas({ id: "", name, description: "", connectionId, widgets: put, parametersConfig: filters, dashboardSettings, exportedReportCode: null });
}

/** The answers the sample data cannot give. Only the widget's own question is answered here, everything else goes to the server. */
function fakeAnswer(answer: WidgetState["answer"]) {
  const real = window.fetch;
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/queries/run-sql")) return real(input, init);
    if (answer === "slow") return new Promise(() => undefined);
    if (answer === "empty") return Promise.resolve(Response.json({ data: [], columns: [], totalRows: 0, executionTimeMs: 1 }));
    return Promise.resolve(Response.json({ error: "query_failed", message: "Connection refused" }, { status: 500 }));
  };
  return () => { window.fetch = real; };
}

/** No picture from outside comes in, as without internet. It holds for as long as this frame is open. */
function cutTheInternet() {
  const rule = document.createElement("meta");
  rule.httpEquiv = "Content-Security-Policy";
  rule.content = "img-src 'self' data: blob:";
  document.head.append(rule);
}

/** The warnings and errors of the browser from now on, in `into`. */
function listenToTheBrowser(into: string[]) {
  const add = (...parts: unknown[]) => into.push(parts.map((p) => (p instanceof Error ? p.message : String(p))).join(" ").slice(0, 300));
  const { error, warn } = console;
  console.error = (...a) => { add(...a); error(...a); };
  console.warn = (...a) => { add(...a); warn(...a); };
  const onError = (e: ErrorEvent) => add(e.message);
  const onRejection = (e: PromiseRejectionEvent) => add(e.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    Object.assign(console, { error, warn });
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

export function StateFrame({ stateId }: { stateId: string }) {
  const [ready, setReady] = useState(false);
  const [messages] = useState<string[]>([]);
  const [asked] = useState<Asked>({ opened: null, last: null });

  useEffect(() => {
    const state = stateById(stateId);
    const stopListening = listenToTheBrowser(messages);
    const stopFaking = state.answer ? fakeAnswer(state.answer) : undefined;
    const stopReading = state.filters ? listenToTheQuestions(asked) : undefined;
    if (state.noInternet) cutTheInternet();
    let isGone = false;
    (state.sample ? putSampleOnCanvas(state.sample, () => isGone) : putOnCanvas(state, () => isGone)).catch((e) => messages.push(String(e))).finally(() => { if (!isGone) setReady(true); });
    return () => { isGone = true; stopFaking?.(); stopReading?.(); stopListening(); setReady(false); };
  }, [stateId, messages, asked]);

  // The theme picked on the page around it.
  useEffect(() => {
    const follow = (e: StorageEvent) => {
      if (e.key === "rb-theme" && e.newValue) document.documentElement.setAttribute("data-theme", e.newValue);
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex bg-base-100">
      {ready && (stateById(stateId).filters ? <LiveFilter stateId={stateId} messages={messages} asked={asked} /> : <LiveState stateId={stateId} messages={messages} />)}
    </div>
  );
}

function LiveState({ stateId, messages }: { stateId: string; messages: string[] }) {
  const history = useCanvasHistory();
  useCanvasShortcuts({ onUndo: history.undo, onRedo: history.redo });

  // The panel opens on its Data tab; a contract is about the other one, or about one column of a table.
  useEffect(() => {
    const { widgets, openColumnSettings, openPanel } = useCanvasStore.getState();
    openPanel("display");
    const { column } = stateById(stateId);
    if (column && widgets[0]) openColumnSettings(widgets[0].id, column);
  }, [stateId]);

  useLook((isTouched) => {
    const state = stateById(stateId);
    const { widgets, queryResults, openColumn, selectedWidgetId, isPanelOpen } = useCanvasStore.getState();
    const widget = widgets[0];
    const says = { type: widget?.type ?? "", dataSource: widget?.dataSource ?? null, displayConfig: widget?.displayConfig ?? {} };
    const answer = widget && queryResults[widget.id];
    const column = openColumn?.field ?? null;
    const isAnother = isTouched && (settingDifferences(state, says).length > 0 || column !== (state.column ?? null));
    const area = document.getElementById(SETTINGS_AREA);
    const panel = (area ?? document.getElementById("btnPickTableOrCube"))?.closest(".overflow-y-auto");
    tellThePage({
      stateId,
      // A slicer has no Display tab to open: what it shows is all there is.
      seen: isPanelOpen && widget?.id === selectedWidgetId && (area || !document.getElementById("btnDisplayTab"))
        ? controlsOnScreen([SETTINGS_AREA, MORE_OPTIONS]) : null,
      widget: says,
      now: !isAnother ? undefined : !widget ? null : answer?.loading ? "waiting" : stateNow(widget, answer, column),
      words: widget ? wordsOf(`widgetDragHandle-${widget.id}`) : "",
      // Without the empty room at its end, which is there to scroll into, and without the closed part a person opened.
      panel: { shown: panel?.clientHeight ?? 0, needed: panel ? panel.scrollHeight - parseFloat(getComputedStyle(panel).paddingBottom) - opened(panel, MORE_OPTIONS) : 0 },
      messages: [...messages],
    });
    return Boolean(answer?.loading);
  });

  return (
    <div id="canvasWorkArea" className="flex flex-1 overflow-hidden">
      <Canvas />
      <ConfigPanel />
    </div>
  );
}
