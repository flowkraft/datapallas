/*
 * "Your own HTML" while somebody writes it: the server fills it with the rows and the filters the widget has now, and the locked frame draws
 * what comes back. The drawing follows the typing after a short pause, and new rows at once. What was asked last counts: an older answer
 * never takes the place of a newer one. Of HTML with a mistake nothing is drawn: the last drawing stays while it shows these very rows.
 */
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { lineAsWritten, type FrameNews } from "@/lib/locked-frame";
import { renderHtml, type CodeProblem } from "@/lib/rb-api";
import { answers } from "./widget-data";

type Rows = Record<string, unknown>[];

/** How the HTML of one widget stands. Per session, like the rows. */
export interface HtmlDrawing {
  /** What was asked last: the HTML of the person, the rows, and what the filters say. */
  asked: { html: string; rows: Rows; filters: string };
  isAsking: boolean;
  /** Why the server could not fill it. */
  mistake: CodeProblem | null;
  /** The last one it filled for these rows and filters, and what the frame said of it: nothing until it drew it, or could not. */
  filled: { html: string; rows: Rows; filters: string; text: string; params: Record<string, unknown>; said?: FrameNews } | null;
}

/** So long a hand rests between two words. */
const PAUSE_MS = 400;
/** A frame that has drawn nothing by then keeps nobody waiting any longer. */
const FRAME_MS = 5000;

/** What is on its way for a widget. `hurry`: sends it without waiting for the pause. */
const ON_ITS_WAY = new Map<string, { hurry: () => void; stop: () => void }>();

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const drawingOf = (widgetId: string) => useCanvasStore.getState().htmlDrawings[widgetId];

/** The server says "Line 3: ...", as it does of every text it reads. */
function asProblem(error: unknown): CodeProblem {
  if (error instanceof TypeError) return { line: 0, word: "", message: "DataPallas did not answer. The next change asks again." };
  const says = error instanceof Error ? error.message : String(error), [, line, message] = /^Line (\d+): ([\s\S]*)$/.exec(says) ?? [];
  return { line: Number(line ?? 0), word: "", message: message ?? says };
}

/** Asks the server to fill the HTML of a widget as it stands now, unless that is drawn or on its way already. */
export function fillHtml(widgetId: string): void {
  const { connectionId, widgets, queryResults, filterValues, parametersConfig, setHtmlDrawing } = useCanvasStore.getState();
  const widget = widgets.find((w) => w.id === widgetId), result = queryResults[widgetId]?.result, before = drawingOf(widgetId);
  const html = widget?.type === "html" ? String(widget.displayConfig.html ?? "") : "";
  if (!connectionId || !html.trim()) {
    ON_ITS_WAY.get(widgetId)?.stop();
    if (before) setHtmlDrawing(widgetId, null);
    return;
  }
  // While other rows are on their way the drawing stays as it is.
  if (!result?.data.length || !answers(result, widget!)) return;
  const rows = result.data, parameters = (parametersConfig?.parameters ?? []).map(({ id, type, control }) => ({ id, type, control }));
  const asked = { html, rows, filters: JSON.stringify([filterValues, parameters]) };
  const isTyping = before !== undefined && before.asked.rows === rows && before.asked.filters === asked.filters;
  if (isTyping && before.asked.html === html) return;

  const tell = (answer: Pick<HtmlDrawing, "mistake" | "filled">) => {
    if (drawingOf(widgetId)?.asked !== asked) return;
    ON_ITS_WAY.delete(widgetId);
    setHtmlDrawing(widgetId, { asked, isAsking: false, ...answer });
  };
  const [connection, last] = [new AbortController(), () => drawingOf(widgetId)?.filled ?? null];
  let timer: ReturnType<typeof setTimeout> | undefined = undefined;
  const send = () => {
    clearTimeout(timer);
    ON_ITS_WAY.set(widgetId, { hurry: () => {}, stop });
    renderHtml(connectionId, { html, data: rows, params: filterValues, parameters }, connection.signal).then(({ renderedHtml: text, params }) => {
      const now = { ...asked, text, params }, before = last();
      // The frame does not draw the same once more, and says nothing new of it.
      tell({ mistake: null, filled: before?.text === text && same(before.params, params) && same(before.rows, rows) ? { ...now, said: before.said } : now });
    }).catch((error) => {
      // A drawing of other rows, or for other filters, would show what is not true any more.
      const before = last();
      tell({ mistake: asProblem(error), filled: before?.filters === asked.filters && same(before.rows, rows) ? before : null });
    });
  };
  const stop = () => { clearTimeout(timer); connection.abort(); ON_ITS_WAY.delete(widgetId); };

  ON_ITS_WAY.get(widgetId)?.stop();
  setHtmlDrawing(widgetId, { mistake: null, filled: null, ...before, asked, isAsking: true });
  if (!isTyping) return send();
  timer = setTimeout(send, PAUSE_MS);
  ON_ITS_WAY.set(widgetId, { hurry: send, stop });
}

/** The frame of a widget says what became of the HTML it was given. */
export function frameSaid(widgetId: string, text: string | null, said: FrameNews): void {
  const drawing = drawingOf(widgetId);
  if (drawing?.filled && drawing.filled.text === text) useCanvasStore.getState().setHtmlDrawing(widgetId, { ...drawing, filled: { ...drawing.filled, said } });
}

/** What does not work in the HTML of a widget, with its line in the text of the person; null when it is drawn, and while nobody knows. */
export function problemIn(drawing: HtmlDrawing | undefined): CodeProblem | null {
  const { mistake, filled } = drawing ?? {}, wrong = filled?.said?.mistake;
  return mistake ?? (wrong ? { line: lineAsWritten(filled!.html, filled!.text, wrong.line) ?? 0, word: "", message: wrong.says } : null);
}

/** Waits until it is known whether the HTML of a widget works, and says what does not. */
export async function whatIsWrongInHtml(widgetId: string): Promise<CodeProblem | null> {
  fillHtml(widgetId);
  ON_ITS_WAY.get(widgetId)?.hurry();
  await until(() => !drawingOf(widgetId)?.isAsking);
  await until(() => { const { mistake, filled } = drawingOf(widgetId) ?? {}; return Boolean(mistake || !filled || filled.said); }, FRAME_MS);
  return problemIn(drawingOf(widgetId));
}

function until(isSo: () => boolean, atMost?: number): Promise<void> {
  if (isSo()) return Promise.resolve();
  return new Promise((done) => {
    const end = () => { leave(); clearTimeout(timer); done(); };
    const leave = useCanvasStore.subscribe(() => { if (isSo()) end(); });
    const timer = atMost === undefined ? undefined : setTimeout(end, atMost);
  });
}
