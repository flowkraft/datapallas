/*
 * What keeps a canvas from being published. The published dashboard asks the very questions of the canvas, so one that does not work here
 * is an empty tile there, in front of people who cannot do anything about it.
 */
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { ANSWER_TABLE, type Side } from "./question-sides";
import { runWhatWasTyped } from "./question-run";
import { visualQueryOf } from "./widget-data";
import { tileTitle } from "./widget-settings";

export interface PublishStop {
  widgetId: string;
  /** The side of its question to open. */
  side: Side;
  says: string;
}

/** What a person knows a widget by: its title, else what it is and what it is about. */
export function nameOfWidget({ type, displayConfig, dataSource }: Pick<Widget, "type" | "displayConfig" | "dataSource">): string {
  const title = tileTitle(displayConfig);
  if (title) return `"${title}"`;
  const query = visualQueryOf(dataSource);
  const about = query ? (query.table === ANSWER_TABLE ? "" : query.table) : dataSource?.tables?.[0];
  return `the ${type === "tabulator" ? "table" : type}${about ? ` about ${about}` : ""}`;
}

const WHAT: Record<Side, string> = { visual: "The question", sql: "The SQL", script: "The script" };
const firstLine = (error: string) => error.split("\n")[0].trim();

/** Runs what was typed and never run, and says what does not work; null when nothing keeps the canvas from being published. */
export async function whatKeepsFromPublishing(): Promise<PublishStop | null> {
  const ids = useCanvasStore.getState().widgets.map((w) => w.id);
  await Promise.all(ids.map((id) => runWhatWasTyped(id)));
  const { widgets, queryResults, trials } = useCanvasStore.getState();
  for (const widget of widgets) {
    const { id: widgetId, dataSource } = widget;
    if (!dataSource) continue;
    const { draft } = dataSource;
    const side = draft?.language ?? dataSource.mode;
    const trial = trials[widgetId];
    const error = draft ? (trial?.text === draft.text ? trial.error : null) : queryResults[widgetId]?.error;
    if (error) return { widgetId, side, says: `${WHAT[side]} of ${nameOfWidget(widget)} does not work: ${firstLine(error)}` };
    if (draft?.text.trim()) return { widgetId, side, says: `${WHAT[side]} of ${nameOfWidget(widget)} was changed and has not run yet. Run it first, then publish.` };
  }
  return null;
}
