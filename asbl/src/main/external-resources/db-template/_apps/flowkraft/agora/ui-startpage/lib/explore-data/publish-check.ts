/*
 * What keeps a canvas from being published. The published dashboard asks the very questions of the canvas, so one that does not work here
 * is an empty tile there, in front of people who cannot do anything about it.
 */
import { linksFor, useCanvasStore, type CanvasState, type PanelTab, type Widget } from "@/lib/stores/canvas-store";
import { leaveCode, saidOf } from "./code-view";
import { isProven, whyNot } from "./link-proof";
import { unpromised } from "./linked-tables";
import { whatIsWrongInHtml } from "./own-html";
import { goneOf } from "./question-clicks";
import { ANSWER_TABLE, type Side } from "./question-sides";
import { runWhatWasTyped } from "./question-run";
import { saysGone } from "./question-steps";
import { factsOf, visualQueryOf } from "./widget-data";
import { requestOf } from "./widget-request";
import { drawsData, problemOf, tileTitle } from "./widget-settings";

export interface PublishStop {
  widgetId: string;
  /** Where it is put right: a side of its question, a half of its panel, or its code. */
  at: Side | PanelTab | "code";
  says: string;
}

const CALLED: Partial<Record<Widget["type"], string>> = { tabulator: "table", text: "text block", iframe: "web page", html: "HTML widget" };

/** What a person knows a widget by: its title, else what it is and what it is about. */
export function nameOfWidget({ type, displayConfig, dataSource }: Pick<Widget, "type" | "displayConfig" | "dataSource">): string {
  const title = tileTitle(displayConfig);
  if (title) return `"${title}"`;
  const query = visualQueryOf(dataSource);
  const about = query ? (query.table === ANSWER_TABLE ? "" : query.table) : dataSource?.tables?.[0];
  return `the ${CALLED[type] ?? type}${about ? ` about ${about}` : ""}`;
}

const WHAT: Record<Side, string> = { visual: "The question", sql: "The SQL", script: "The script" };
/** What a widget that nobody finished still waits for: published, it is an empty tile. */
function whatIsUnfinished(canvas: CanvasState, widget: Widget): Pick<PublishStop, "at" | "says"> | null {
  const { type, displayConfig, dataSource } = widget;
  const name = nameOfWidget(widget), Name = name[0].toUpperCase() + name.slice(1);
  if (type === "text") return String(displayConfig.textContent ?? "").trim() ? null : { at: "display", says: "A text block is still empty. Write its text, or delete it." };
  if (type === "iframe") return displayConfig.iframeUrl ? null : { at: "display", says: `${Name} has no address yet. Give it one, or delete it.` };
  if (!drawsData(type) && type !== "slicer") return null;
  // The fields of a cube on the dashboard are for its reader to pick.
  const query = visualQueryOf(dataSource);
  if (query?.kind === "cube" && query.showInDashboard) return null;
  if (!requestOf(canvas, widget)) return { at: "data", says: type === "slicer" ? "A slicer lists no column yet. Pick one, or delete it." : `${Name} has no data yet. Pick its data, or delete it.` };
  const result = canvas.queryResults[widget.id]?.result ?? null;
  // Without a row there is nothing to say about it: another day there may be some. HTML that is not written is missing on that day, too.
  const problem = result?.data.length || type === "html" ? problemOf(type, displayConfig, factsOf(widget, result)) : null;
  return problem && { at: problem.asks ? "data" : "display", says: `${Name} shows nothing yet. ${problem.says}` };
}

const firstLine = (error: string) => error.split("\n")[0].trim();

/** Why a question would count rows twice: a linked table has a key by now that was there only once when its column was picked. Asked only where no
 *  key of the database promises it. */
async function whatCountsTwice(canvas: CanvasState, { dataSource }: Widget): Promise<string | null> {
  const { connectionId } = canvas, links = linksFor(canvas), query = visualQueryOf(dataSource);
  const ways = [...(query?.linked ?? []), ...Object.values(query?.slicedBy ?? {})].flatMap((one) => one?.way ?? []);
  if (!connectionId || !links || ways.length === 0) return null;
  const toAsk = unpromised(ways, links.schema, links.rules), why = await whyNot(connectionId, { toAsk }, query!.table);
  return isProven(connectionId, { toAsk }) === false ? why : null;
}

/** Runs what was typed and never run, reads the code nobody has read, and says what does not work; null when nothing keeps the canvas from being published. */
export async function whatKeepsFromPublishing(): Promise<PublishStop | null> {
  const ids = useCanvasStore.getState().widgets.map((w) => w.id);
  const wrongCode = await Promise.all(ids.map(async (id) => { await runWhatWasTyped(id); return (await leaveCode(id))[0]; }));
  const canvas = useCanvasStore.getState(), { widgets, queryResults, trials } = canvas;
  const twice = await Promise.all(widgets.map((widget) => whatCountsTwice(canvas, widget)));
  const wrongHtml = await Promise.all(widgets.map(({ id, type }) => (type === "html" ? whatIsWrongInHtml(id) : null)));
  for (const widget of widgets) {
    const { id: widgetId, dataSource } = widget;
    const draft = dataSource?.draft;
    const at = draft?.language ?? dataSource?.mode ?? "visual";
    const trial = trials[widgetId];
    const error = draft ? (trial?.text === draft.text ? trial.error : null) : queryResults[widgetId]?.error;
    const gone = error && !draft ? goneOf(canvas, widget) : null;
    if (error) return { widgetId, at, says: `${WHAT[at]} of ${nameOfWidget(widget)} does not work: ${gone ? saysGone(gone) : firstLine(error)}` };
    const why = twice[widgets.indexOf(widget)];
    if (why) return { widgetId, at, says: `The numbers of ${nameOfWidget(widget)} would be wrong. ${why}` };
    if (draft?.text.trim()) return { widgetId, at, says: `${WHAT[at]} of ${nameOfWidget(widget)} was changed and has not run yet. Run it first, then publish.` };
    const wrong = wrongCode[ids.indexOf(widgetId)];
    if (wrong) return { widgetId, at: "code", says: `The code of ${nameOfWidget(widget)} does not work: ${saidOf(wrong).replace(/^L/, "l")}` };
    const unfinished = whatIsUnfinished(canvas, widget);
    if (unfinished) return { widgetId, ...unfinished };
    const inHtml = wrongHtml[widgets.indexOf(widget)];
    if (inHtml) return { widgetId, at: "display", says: `The HTML of ${nameOfWidget(widget)} does not work: ${saidOf(inHtml).replace(/^L/, "l")}` };
  }
  return null;
}
