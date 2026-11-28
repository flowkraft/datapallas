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
  dataSource?: { mode?: string; visualQuery?: { kind?: string; table?: string; tableSchema?: string; cubeId?: string } } | null;
};
export type CanvasView = { id: string; name: string; connectionId: string | null; widgets: WidgetLike[]; selectedWidgetId: string | null };

/** Where a widget's data comes from: its cube or table (Visual tab), else its tab's mode (SQL, script). */
const sourceOf = (w: WidgetLike) => {
  const d = w.dataSource, q = d?.visualQuery;
  if (!d) return "";
  if (q?.kind === "cube" && q.cubeId) return `cube ${q.cubeId}`;
  if ((d.mode ?? "visual") === "visual" && q?.table) return `table ${q.tableSchema ? `${q.tableSchema}.` : ""}${q.table}`;
  return d.mode ? `${d.mode} data source` : "";
};

/** The canvas for the "looking at" block: its id, name and connection, how many widgets, the selected widget. */
export function canvasAbout(c: CanvasView): string {
  const n = c.widgets.length;
  const lines = [`The canvas: "${c.name || "Untitled Canvas"}" (id ${c.id}), connection ${c.connectionId || "none"}, ${n} widget${n === 1 ? "" : "s"}`];
  const w = c.selectedWidgetId ? c.widgets.find((x) => x.id === c.selectedWidgetId) : undefined;
  if (w) { const src = sourceOf(w); lines.push(`The selected widget: ${w.id} (${w.type}${src ? `, ${src}` : ""})`); }
  return lines.join("\n");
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
