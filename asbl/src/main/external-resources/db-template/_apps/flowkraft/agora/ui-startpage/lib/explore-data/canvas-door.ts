import type { DataSource, VisualQuery, WidgetType } from "@/lib/stores/canvas-store";
import type { TurnHooks } from "../hub-window/chatSessions";
import type { ColumnSchema, QueryResult } from "./types";
import { saidOf } from "./code-view";
import { startText } from "./filter-values";
import { problemIn, type HtmlDrawing } from "./own-html";
import { factsOf, visualQueryOf, type DataShape } from "./widget-data";
import { problemOf } from "./widget-settings";

/*
 * A canvas of /explore-data as a door to Athena: the Agora window's chat box on a canvas page. What the "looking at" block says of the
 * canvas, and what the page does around her turn: it saves its pending autosave before (she reads the canvas from the server), and after a
 * turn that changed the canvas on the server (her explore-data-canvases skill) it shows the canvas as she left it, so neither side
 * overwrites the other. Publishing stays the user's button.
 */

/** The agent that changes canvases (the explore-data-canvases skill). */
export const CANVAS_AGENT = "athena";

type WidgetLike = {
  id: string; type: string;
  gridPosition?: { x: number; y: number };
  displayConfig?: Record<string, unknown> | null;
  /** The columns of its result, and what each one is. */
  columns?: ColumnSchema[] | null;
  shape?: DataShape | null;
  asks?: VisualQuery;
  dataSource?: Pick<DataSource, "mode" | "visualQuery" | "draft"> | null;
};
/** A widget's query answer as the canvas store keeps it (queryResults): what the widget shows now; `ms`, how long the answer took. */
export type ResultLike = { result: { data: Record<string, unknown>[]; totalRows?: number } | null; error: string | null; loading: boolean; ms?: number };
export type CanvasView = {
  id: string; name: string; connectionId: string | null; widgets: WidgetLike[]; selectedWidgetId: string | null;
  /** Each widget's query answer (none: the widget has not asked yet). */
  results?: Record<string, ResultLike | undefined>;
  /** How the HTML of each widget with its own stands. */
  htmlDrawings?: Record<string, HtmlDrawing | undefined>;
  /** The filter bar's values: compared with the saved defaults, never said. */
  filterValues?: Record<string, string>;
  /** The canvas's filters (parametersConfig.parameters): their ids and saved defaults. */
  filters?: { id: string; type?: string; defaultValue?: unknown }[];
  /** false: the DataPallas web components are not there, the widgets show "Loading components..." instead of their data. */
  componentsReady?: boolean;
};

/** Where a widget's data comes from: its cube or table while it asks by clicks, else that it asks SQL or a script. */
const sourceOf = (w: WidgetLike) => {
  const d = w.dataSource, q = visualQueryOf(d);
  if (q?.kind === "cube") return q.cubeId ? `cube ${q.cubeId}` : "";
  if (q) return q.from ? "clicks on the answer of SQL" : q.table ? `table ${q.tableSchema ? `${q.tableSchema}.` : ""}${q.table}` : "";
  return !d || d.mode === "visual" ? "" : d.mode === "sql" ? "its own SQL" : "a script";
};
/** What was typed in the Data tab and is not the widget's question yet: the widget shows the question before it. */
const typedIn = ({ dataSource }: WidgetLike) => (dataSource?.draft?.text.trim() ? `; ${dataSource.draft.language === "sql" ? "SQL" : "a script"} was typed that has not worked yet (dataSource.draft)` : "");

const MAX_ERROR = 300, MAX_ABOUT = 6000;
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** A widget as the block names it: id, type, its title (Display tab, widgetHeadingOf), where its data comes from. */
const label = (w: WidgetLike) => {
  const title = typeof w.displayConfig?.widgetTitle === "string" ? w.displayConfig.widgetTitle.trim() : "", src = sourceOf(w);
  return `${w.id} (${w.type}${title ? ` "${title}"` : ""}${src ? `, ${src}` : ""})`;
};
/** How long the query a widget was loading took, now that it answered (the canvas store times it: setWidgetQueryLoading notes when it
 *  was sent); undefined when it was not loading or not timed. */
export const queryTookMs = (prev: { loading: boolean; startedAt?: number } | undefined, now = Date.now()) =>
  prev?.loading && typeof prev.startedAt === "number" ? now - prev.startedAt : undefined;
/** How long a query took to answer, as the browser timed it (the backend and the way there and back). */
const took = (ms?: number) => (typeof ms !== "number" || ms < 0 ? "" : ms < 100 ? "under 0.1 s" : ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);
/** What a widget with data shows now: loading, its error, how many rows, how long the answer took, and why it cannot be
 *  drawn, in the words the person reads on it; "" when it has no data or has not asked yet. Never a value of the data. */
const shownBy = (w: WidgetLike, r?: ResultLike, drawing?: HtmlDrawing) => {
  if (!w.dataSource || !r) return "";
  if (r.loading) return "loading";
  const t = took(r.ms);
  if (r.error) return `error${t ? ` after ${t}` : ""}: ${clip(r.error.replace(/\s+/g, " ").trim(), MAX_ERROR)}`;
  if (!r.result) return "";
  const facts = factsOf({ columns: w.columns ?? null, shape: w.shape ?? null, dataSource: w.dataSource as DataSource, asks: w.asks }, r.result as QueryResult);
  const whyNot = r.result.data.length > 0 ? problemOf(w.type as WidgetType, w.displayConfig ?? {}, facts)?.says : undefined;
  const wrong = w.type === "html" ? problemIn(drawing) : null;
  return `${plural(r.result.totalRows ?? r.result.data?.length ?? 0, "row")}${t ? ` in ${t}` : ""}${whyNot ? `; it draws nothing and says: ${clip(whyNot, MAX_ERROR)}` : ""}${wrong ? `; its HTML does not work: ${clip(saidOf(wrong), MAX_ERROR)}` : ""}`;
};
/** The filters as the bar holds them now, without their values: at the saved default, changed on screen, or empty. */
const filtersSaid = (c: CanvasView) => (c.filters ?? []).map((p) => {
  const now = c.filterValues?.[p.id] ?? "", saved = startText(p);
  return `${p.id} ${now === "" ? "empty" : now === saved ? "at its saved default" : saved === "" ? "set on screen" : "changed on screen (not its saved default)"}`;
});

/**
 * The canvas for the "looking at" block: what only the running page knows. Its id, name and connection; whether the web components
 * loaded; each filter at its saved default, changed or empty (never its value); each widget, top to bottom, with what it shows now
 * (loading, its error, how many rows, how long the answer took, why it cannot be drawn); the selected
 * widget. No value of the data, and nothing the canvas is made of: its queries, titles and settings Athena reads herself, as saved
 * (her explore-data-canvases skill; the pending autosave is saved before her turn, canvasTurnHooks).
 */
export function canvasAbout(c: CanvasView): string {
  const lines = [`The canvas: "${c.name || "Untitled Canvas"}" (id ${c.id}), connection ${c.connectionId || "none"}, ${plural(c.widgets.length, "widget")}`];
  if (c.componentsReady === false && c.widgets.length) lines.push(`The DataPallas web components have not loaded (yet): the widgets show "Loading components..." instead of their data.`);
  const filters = filtersSaid(c);
  if (filters.length) lines.push(`Filters (their values are not said): ${filters.join("; ")}`);
  const at = (w: WidgetLike) => [w.gridPosition?.y ?? 0, w.gridPosition?.x ?? 0];
  const ordered = [...c.widgets].sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]);
  if (ordered.length) lines.push("The widgets, top to bottom, and what each shows now:");
  for (const w of ordered) { const now = shownBy(w, c.results?.[w.id], c.htmlDrawings?.[w.id]); lines.push(`- ${label(w)}${now ? `: ${now}` : ""}${typedIn(w)}`); }
  const w = c.selectedWidgetId ? c.widgets.find((x) => x.id === c.selectedWidgetId) : undefined;
  if (w) lines.push(`The selected widget: ${label(w)}`);
  return clip(lines.join("\n"), MAX_ABOUT);
}

/** A canvas as the backend keeps it (GET /api/canvases/<canvasId>; `state` is the JSON text of widgets, parametersConfig, dashboardSettings). */
export type CanvasRecord = { name?: string | null; description?: string | null; connectionId?: string | null; state?: string | null };
/** What a change of the canvas changes: two records with the same signature are the same canvas. */
export const canvasSignature = (c: CanvasRecord) => JSON.stringify([c.name ?? "", c.description ?? "", c.connectionId ?? null, c.state || "{}"]);

/**
 * The page's hooks around a turn of `agent` (Athena's only): before it, the pending autosave saved and the canvas as the server has it
 * noted; after it, the server's canvas read again: changed by the turn (not by the page's own autosave meanwhile), it is shown again.
 */
export function canvasTurnHooks(o: {
  /** Saves now what the page has not saved yet. */
  flush: () => Promise<void>;
  /** The canvas as the server has it. */
  fetch: () => Promise<CanvasRecord>;
  /** The canvas as the page has it now. */
  local: () => CanvasRecord;
  /** Shows the server's canvas on the page. */
  reload: (c: CanvasRecord) => void;
  agent?: string;
}): TurnHooks {
  const agent = o.agent ?? CANVAS_AGENT;
  return {
    before: async (a) => {
      if (a !== agent) return null;
      await o.flush();
      return canvasSignature(await o.fetch());
    },
    after: async (a, mark) => {
      if (a !== agent || typeof mark !== "string") return;
      const now = await o.fetch(), sig = canvasSignature(now);
      if (sig !== mark && sig !== canvasSignature(o.local())) o.reload(now);
    },
  };
}
