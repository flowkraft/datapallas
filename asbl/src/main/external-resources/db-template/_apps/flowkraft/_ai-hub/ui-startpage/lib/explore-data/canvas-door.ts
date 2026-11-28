import type { TurnHooks } from "../hub-window/chatSessions";

/*
 * A canvas of /explore-data as a door to Athena: the AI Hub window's chat box on a canvas page. What the "looking at" block says of the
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
/** A widget's query answer as the canvas store keeps it (queryResults): what the widget shows now. */
export type ResultLike = { result: { data: Record<string, unknown>[]; rowCount?: number } | null; error: string | null; loading: boolean };
export type CanvasView = {
  id: string; name: string; connectionId: string | null; widgets: WidgetLike[]; selectedWidgetId: string | null;
  /** Each widget's query answer (none: the widget has not asked yet). */
  results?: Record<string, ResultLike | undefined>;
  /** The filter bar's values. */
  filterValues?: Record<string, string>;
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

const MAX_ROWS = 10, MAX_COLUMNS = 12, MAX_CELL = 40, MAX_ERROR = 300, MAX_ABOUT = 6000;
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** A widget as the block names it: id, type, its title (Display tab, widgetHeadingOf), where its data comes from. */
const label = (w: WidgetLike) => {
  const title = typeof w.displayConfig?.widgetTitle === "string" ? w.displayConfig.widgetTitle.trim() : "", src = sourceOf(w);
  return `${w.id} (${w.type}${title ? ` "${title}"` : ""}${src ? `, ${src}` : ""})`;
};
/** What a widget with data shows now: loading, its error, how many rows; "" when it has no data or has not asked yet. */
const shownBy = (w: WidgetLike, r?: ResultLike) => {
  if (!w.dataSource || !r) return "";
  if (r.loading) return "loading";
  if (r.error) return `error: ${clip(r.error.replace(/\s+/g, " ").trim(), MAX_ERROR)}`;
  return r.result ? plural(r.result.rowCount ?? r.result.data.length, "row") : "";
};
const cell = (v: unknown) => clip(v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v), MAX_CELL).replace(/\s+/g, " ");
/** The first rows a widget got, as a small table (its first columns, its cells cut short). */
const firstRows = (r?: ResultLike) => {
  const data = r && !r.loading && !r.error ? r.result?.data ?? [] : [];
  if (!data.length) return [];
  const all = Object.keys(data[0]), cols = all.slice(0, MAX_COLUMNS), shown = data.slice(0, MAX_ROWS);
  const n = r?.result?.rowCount ?? data.length;
  return [
    `${shown.length < n ? `Its first ${shown.length} of ${n} rows` : `Its ${plural(n, "row")}`}${cols.length < all.length ? `, the first ${cols.length} of ${all.length} columns` : ""}:`,
    cols.join(" | "), ...shown.map((row) => cols.map((k) => cell(row[k])).join(" | ")),
  ];
};

/**
 * The canvas for the "looking at" block, as the screen shows it: its id, name and connection; whether the web components loaded; the
 * filter values; each widget, top to bottom, with what it shows now (loading, its error, how many rows); the selected widget and its
 * first rows. What the canvas is made of (queries, settings) Athena reads herself (her explore-data-canvases skill).
 */
export function canvasAbout(c: CanvasView): string {
  const lines = [`The canvas: "${c.name || "Untitled Canvas"}" (id ${c.id}), connection ${c.connectionId || "none"}, ${plural(c.widgets.length, "widget")}`];
  if (c.componentsReady === false && c.widgets.length) lines.push(`The DataPallas web components have not loaded (yet): the widgets show "Loading components..." instead of their data.`);
  const filters = Object.entries(c.filterValues ?? {}).filter(([, v]) => v !== "");
  if (filters.length) lines.push(`Filter values: ${filters.map(([k, v]) => `${k} = ${v}`).join("; ")}`);
  const at = (w: WidgetLike) => [w.gridPosition?.y ?? 0, w.gridPosition?.x ?? 0];
  const ordered = [...c.widgets].sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]);
  if (ordered.length) lines.push("The widgets, top to bottom, and what each shows now:");
  for (const w of ordered) { const now = shownBy(w, c.results?.[w.id]); lines.push(`- ${label(w)}${now ? `: ${now}` : ""}`); }
  const w = c.selectedWidgetId ? c.widgets.find((x) => x.id === c.selectedWidgetId) : undefined;
  if (w) lines.push(`The selected widget: ${label(w)}`, ...firstRows(c.results?.[w.id]));
  return clip(lines.join("\n"), MAX_ABOUT);
}

/** A canvas as the backend keeps it (GET /api/explorations/<id>; `state` is the JSON text of widgets, parametersConfig, dashboardSettings). */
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
