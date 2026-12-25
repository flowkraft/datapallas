/*
 * Runs what a person typed in the Finetune tab. Run is the test: only a text that works becomes the widget's question, and until then the
 * widget goes on showing the last one that did. So half a query never empties a widget, and what is wrong is said beside the text.
 */
import { asEndOfTyping, useCanvasStore, type DataSource, type OwnText, type Widget } from "@/lib/stores/canvas-store";
import { ensureConnectionsLoaded, ensureDataTodayLoaded } from "@/lib/rb-api";
import { editorText, runsByItself, toRun, typed, withText, type Language } from "./question-sides";
import { whatIsWrong } from "./question-error";
import { readTablesAgain } from "./use-connection-schema";
import { extractParamIds } from "./sql-builder";
import { readWidgetData } from "./widget-data";
import { forgetWidgetExec, LAST_EXEC } from "./widget-exec-cache";
import { columnListedBy, howToRead, requestOf } from "./widget-request";
import { sqlOfScript } from "./question-script";
import { listing, slicerFieldOf } from "./slicer-filters";

const widgetOf = (id: string): Widget | undefined => useCanvasStore.getState().widgets.find((w) => w.id === id);

/** The widget as it would be with this text, and without any slicer: which columns it answers is not known yet. */
const trying = (widget: Widget, { language, text }: OwnText): Widget =>
  ({ ...widget, columns: null, dataSource: { mode: language, [language]: text } as DataSource });

/** The runs still waited for: who runs the same text twice waits for the one that is on its way. */
const RUNNING = new Map<string, { text: string; done: Promise<string | null> }>();

/** Runs a text and makes it the widget's question when it works. Answers null, or what is wrong with it. */
export function runText(widgetId: string, own: OwnText): Promise<string | null> {
  const same = RUNNING.get(widgetId);
  if (same?.text === own.text) return same.done;
  const done = tryText(widgetId, own).finally(() => { if (RUNNING.get(widgetId)?.done === done) RUNNING.delete(widgetId); });
  RUNNING.set(widgetId, { text: own.text, done });
  return done;
}

async function tryText(widgetId: string, own: OwnText): Promise<string | null> {
  const { setTrial, connectionId } = useCanvasStore.getState();
  await Promise.all([ensureConnectionsLoaded(), ensureDataTodayLoaded(connectionId)]);
  const widget = widgetOf(widgetId);
  const asked = widget && requestOf(useCanvasStore.getState(), trying(widget, own));
  if (!asked) return null;
  setTrial(widgetId, { ...own, isRunning: true, error: null });
  const isStillTyped = () => { const now = widgetOf(widgetId); return now !== undefined && editorText(now.dataSource, own.language) === own.text; };
  try {
    const result = await asked.send();
    const now = widgetOf(widgetId);
    // More was typed meanwhile, or it was undone: the answer is to a text nobody has any more.
    if (!now || !isStillTyped()) { setTrial(widgetId, null); return null; }
    const canvas = useCanvasStore.getState();
    const answered = readWidgetData(result, undefined, null)?.columns.map((c) => c.columnName);
    // A slicer's own words about another column of its table: that is the column it lists.
    const sql = own.language === "sql" ? own.text : sqlOfScript(own.text);
    const listed = now.type === "slicer" && sql ? columnListedBy(canvas, now, sql) : null;
    const dataSource = withText(listed ? { ...now.dataSource!, generatedSql: sql! } : now.dataSource, own.language, own.text, howToRead(canvas, now), answered);
    asEndOfTyping(() => {
      setTrial(widgetId, null);
      canvas.updateWidgetDataSource(widgetId, dataSource);
      if (listed && listed !== slicerFieldOf(now)) canvas.updateWidgetDisplayConfig(widgetId, listing(now.displayConfig, listed));
      canvas.setWidgetQueryResult(widgetId, result, true);
      // The widget has the rows of its question, and asks nothing again, unless a slicer narrows them.
      const next = requestOf(useCanvasStore.getState(), widgetOf(widgetId)!);
      const isAnswered = next?.exec.sql === asked.exec.sql && next.exec.filterSnapshot === asked.exec.filterSnapshot;
      if (next && isAnswered) LAST_EXEC.set(widgetId, next.exec); else forgetWidgetExec(widgetId);
    });
    return null;
  } catch (e) {
    const error = whatIsWrong(e instanceof Error ? e.message : String(e), own, extractParamIds(useCanvasStore.getState().parametersConfig?.parameters));
    setTrial(widgetId, isStillTyped() ? { ...own, isRunning: false, error } : null);
    return error;
  }
}

/** The Run button: tries what is new in the editor, or asks the same again. */
export function runEditor(widgetId: string, language: Language): void {
  const widget = widgetOf(widgetId);
  if (!widget) return;
  const text = toRun(widget.dataSource, language);
  if (text !== null) { void runText(widgetId, { language, text }); return; }
  askAgain(widgetId);
}

/** Asks the question of a widget again as it stands: nothing a person could undo. */
export function askAgain(widgetId: string): void {
  const ds = widgetOf(widgetId)?.dataSource;
  if (ds) asEndOfTyping(() => useCanvasStore.getState().updateWidgetDataSource(widgetId, { ...ds, executeVersion: (ds.executeVersion ?? 0) + 1 }));
}

/** "Try again" of a widget that failed: the tables may have changed meanwhile, so they are read anew first. */
export async function tryAgain(widgetId: string): Promise<void> {
  const { connectionId } = useCanvasStore.getState();
  if (connectionId) await readTablesAgain(connectionId);
  askAgain(widgetId);
}

/** The person leaves the editor: what they typed and never ran is run for them, once. An editor left empty has its question again. */
export function runWhatWasTyped(widgetId: string): Promise<string | null> {
  const { trials, updateWidgetDataSource } = useCanvasStore.getState();
  const { draft, ...asked } = widgetOf(widgetId)?.dataSource ?? { mode: "visual" as const };
  if (draft && !draft.text.trim()) asEndOfTyping(() => updateWidgetDataSource(widgetId, asked));
  if (!draft?.text.trim() || !runsByItself(draft.language, draft.text)) return Promise.resolve(null);
  const last = trials[widgetId];
  if (last && last.text === draft.text && last.language === draft.language && !last.isRunning) return Promise.resolve(last.error);
  return runText(widgetId, draft);
}

/** What the person wrote before they went on by clicks is the question again. */
export function bringBack(widgetId: string): void {
  const ds = widgetOf(widgetId)?.dataSource;
  if (!ds?.kept) return;
  const { kept, ...rest } = ds;
  const store = useCanvasStore.getState();
  store.updateWidgetDataSource(widgetId, typed(rest, kept.language, kept.text));
  store.openSide(widgetId, kept.language);
  void runText(widgetId, kept);
}
