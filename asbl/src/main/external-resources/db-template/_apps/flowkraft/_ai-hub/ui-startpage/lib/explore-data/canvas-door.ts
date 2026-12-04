import type { TurnHooks } from "../hub-window/chatSessions";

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
  dataSource?: { mode?: string; visualQuery?: { kind?: string; table?: string; tableSchema?: string; cubeId?: string } } | null;
};
/** A widget's query answer as the canvas store keeps it (queryResults): what the widget shows now; `ms`, how long the answer took. */
export type ResultLike = { result: { data: Record<string, unknown>[]; totalRows?: number } | null; error: string | null; loading: boolean; ms?: number };
export type CanvasView = {
  id: string; name: string; connectionId: string | null; widgets: WidgetLike[]; selectedWidgetId: string | null;
  /** Each widget's query answer (none: the widget has not asked yet). */
  results?: Record<string, ResultLike | undefined>;
  /** The filter bar's values: compared with the saved defaults, never said. */
  filterValues?: Record<string, string>;
  /** The canvas's filters (parametersConfig.parameters): their ids and saved defaults. */
  filters?: { id: string; defaultValue?: unknown }[];
  /** false: the DataPallas web components are not there, the widgets show "Loading components..." instead of their data. */
  componentsReady?: boolean;
};

/** Where a widget's data comes from: its cube or table (Visual tab), else its tab's mode (SQL, script). */
const sourceOf = (w: WidgetLike) => {
  const d = w.dataSource, q = d?.visualQuery;
  if (!d) return "";
  if (q?.kind === "cube" && q.cubeId) return `cube ${q.cubeId}`;
  if ((d.mode ?? "visual") === "visual" && q?.table) return `table ${q.tableSchema ? `${q.tableSchema}.` : ""}${q.table}`;
  return d.mode ? `${d.mode} data source` : "";
};

const MAX_ERROR = 300, MAX_ABOUT = 6000, MAX_MISSING = 5;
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
const strings = (v: unknown) => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && x !== "");
const dig = (o: unknown, ...path: string[]) => path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);
/** The columns a widget's settings name for it to show (Display tab), by its kind; the widget checks them against its result itself and,
 *  for one that is not there, quietly shows a column it picks or leaves it out (lib/hooks/use-effective-field.ts, ChartWidget). */
const setToShow = (w: WidgetLike): string[] => {
  const d = w.displayConfig ?? {}, dsl = d.dslConfig;
  switch (w.type) {
    case "number": return strings(d.numberField);
    case "gauge": case "progress": return strings(d.field);
    case "trend": return strings([d.dateField, d.valueField]);
    case "sankey": return strings([d.sourceField, d.targetField, d.valueField]);
    case "chart": {
      const sets = dig(dsl, "data", "datasets");
      return strings([dig(dsl, "data", "labelField"), dig(dsl, "data", "seriesField"), ...(Array.isArray(sets) ? sets.map((x) => dig(x, "field")) : [])]);
    }
    case "pivot": return strings([...strings(dig(dsl, "rows")), ...strings(dig(dsl, "cols")), ...strings(dig(dsl, "values"))]);
    default: return [];
  }
};
/** The columns a widget is set to show that its rows do not have (known only when a row came back): the names only, never a value. */
const missingOf = (w: WidgetLike, r: ResultLike) => {
  const row = r.result?.data?.[0];
  if (!row) return "";
  const gone = [...new Set(setToShow(w))].filter((k) => !(k in row));
  if (!gone.length) return "";
  const said = gone.slice(0, MAX_MISSING).join(", ") + (gone.length > MAX_MISSING ? ` … and ${gone.length - MAX_MISSING} more` : "");
  return `; set to show ${said}, which its result does not have (the widget shows another column or leaves it out)`;
};
/** What a widget with data shows now: loading, its error, how many rows, how long the answer took, and the columns it is set to show that
 *  its result does not have; "" when it has no data or has not asked yet. Never a value of the data. */
const shownBy = (w: WidgetLike, r?: ResultLike) => {
  if (!w.dataSource || !r) return "";
  if (r.loading) return "loading";
  const t = took(r.ms);
  if (r.error) return `error${t ? ` after ${t}` : ""}: ${clip(r.error.replace(/\s+/g, " ").trim(), MAX_ERROR)}`;
  if (!r.result) return "";
  return `${plural(r.result.totalRows ?? r.result.data?.length ?? 0, "row")}${t ? ` in ${t}` : ""}${missingOf(w, r)}`;
};
/** The filters as the bar holds them now, without their values: at the saved default, changed on screen, or empty. */
const filtersSaid = (c: CanvasView) => (c.filters ?? []).map((p) => {
  const now = c.filterValues?.[p.id] ?? "", saved = p.defaultValue == null ? "" : String(p.defaultValue);
  return `${p.id} ${now === "" ? "empty" : now === saved ? "at its saved default" : saved === "" ? "set on screen" : "changed on screen (not its saved default)"}`;
});

/**
 * The canvas for the "looking at" block: what only the running page knows. Its id, name and connection; whether the web components
 * loaded; each filter at its saved default, changed or empty (never its value); each widget, top to bottom, with what it shows now
 * (loading, its error, how many rows, how long the answer took, a column it is set to show that its result does not have); the selected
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
  for (const w of ordered) { const now = shownBy(w, c.results?.[w.id]); lines.push(`- ${label(w)}${now ? `: ${now}` : ""}`); }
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
