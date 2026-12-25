/*
 * The code view of a chart, a table, a pivot and a slicer: its settings as text. What a person types is read as soon as they pause, and
 * becomes the settings when nothing in it is wrong. Until then the widget stays as it was, each mistake is said beside the text, and
 * nobody publishes it.
 */
import { asEndOfTyping, useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { parseDsl, serializeDsl, type CodeProblem } from "@/lib/rb-api";

/** Who stops typing for this long wants to know what became of it, and not while half a word stands there. */
const PAUSE = 750;

export const hasCode = (type: Widget["type"]): boolean => type === "chart" || type === "tabulator" || type === "pivot" || type === "slicer";

const widgetOf = (id: string): Widget | undefined => useCanvasStore.getState().widgets.find((w) => w.id === id);
const namesOf = ({ columns }: Widget): string[] | undefined => (columns?.length ? columns.map((c) => c.columnName) : undefined);

/** What the settings of a widget say in code. A column that is gone is left out where it changes nothing: nobody has to clean up after it. */
export function settingsInCode({ type, displayConfig, columns }: Pick<Widget, "type" | "displayConfig" | "columns">): Record<string, unknown> {
  const settings = { ...(displayConfig.dslConfig as Record<string, unknown> | undefined) };
  if (type !== "tabulator" || !columns?.length) return settings;
  const names = new Set(columns.map((c) => c.columnName));
  for (const word of ["hiddenColumns", "columnOrder"]) {
    const listed = settings[word];
    if (!Array.isArray(listed)) continue;
    const left = listed.filter((name) => names.has(name));
    if (left.length > 0) settings[word] = left; else delete settings[word];
  }
  return settings;
}

const keyOf = (settings: unknown) => JSON.stringify(settings ?? {});

/** The text of the code view while nobody changes it: as the person typed it, or written from the settings; null while that is on its way. */
export function codeText(widget: Widget): string | null {
  const read = useCanvasStore.getState().codeReads[widget.id];
  return widget.code?.draft ?? (read?.settings === keyOf(settingsInCode(widget)) ? read.text : null);
}

/** Writes the settings of a widget as text, and reads them: what somebody else set wrong is said here too. */
export async function writeCode(widgetId: string): Promise<void> {
  const widget = widgetOf(widgetId);
  if (!widget || codeText(widget) !== null) return;
  const settings = keyOf(settingsInCode(widget));
  const isStillAsked = () => { const now = widgetOf(widgetId); return now !== undefined && codeText(now) === null && keyOf(settingsInCode(now)) === settings; };
  const { setCodeRead } = useCanvasStore.getState();
  try {
    const text = await serializeDsl(widget.type, JSON.parse(settings));
    const { problems } = await parseDsl(widget.type, text, { columns: namesOf(widget) });
    if (isStillAsked()) setCodeRead(widgetId, { text, problems, settings });
  } catch (e) {
    if (isStillAsked()) setCodeRead(widgetId, { text: "", problems: [{ line: 0, word: "", message: `The code cannot be shown: ${e instanceof Error ? e.message : String(e)}` }] });
  }
}

const TIMERS = new Map<string, ReturnType<typeof setTimeout>>();

/** Every key in the editor. The text is kept with the canvas, wrong or not. */
export function typeCode(widgetId: string, text: string): void {
  const widget = widgetOf(widgetId);
  if (!widget) return;
  const { setWidgetCode, codeReads } = useCanvasStore.getState();
  const read = codeReads[widgetId];
  const isBack = read?.settings === keyOf(settingsInCode(widget)) && read.text === text;
  setWidgetCode(widgetId, { ...widget.code, draft: isBack ? undefined : text });
}

/** There is another text to read, a typed one or one that Undo brought back: it is read once nothing more comes. */
export function readSoon(widgetId: string): void {
  clearTimeout(TIMERS.get(widgetId));
  TIMERS.set(widgetId, setTimeout(() => void readCode(widgetId), PAUSE));
}

/** The texts being read: who asks for the same twice waits for the one that is on its way. */
const READING = new Map<string, { key: string; done: Promise<CodeProblem[]> }>();

/** Reads what was typed, and makes it the settings of the widget when it is right. Answers what is wrong with it. */
export function readCode(widgetId: string): Promise<CodeProblem[]> {
  clearTimeout(TIMERS.get(widgetId));
  const widget = widgetOf(widgetId), text = widget?.code?.draft;
  if (!widget || !text?.trim()) return Promise.resolve([]);
  const key = JSON.stringify([widget.type, text, namesOf(widget)]);
  const same = READING.get(widgetId);
  if (same?.key === key) return same.done;
  const done = tryCode(widget, text).finally(() => { if (READING.get(widgetId)?.done === done) READING.delete(widgetId); });
  READING.set(widgetId, { key, done });
  return done;
}

async function tryCode(widget: Widget, text: string): Promise<CodeProblem[]> {
  const { id, type } = widget;
  const { options, problems } = await parseDsl(type, text, { columns: namesOf(widget) });
  const now = widgetOf(id);
  // More was typed meanwhile, or it was undone: this is about a text nobody has any more.
  if (!now || now.type !== type || now.code?.draft !== text) return problems;
  const { setCodeRead, setWidgetCode, updateWidgetDisplayConfig } = useCanvasStore.getState();
  if (problems.length > 0) { setCodeRead(id, { text, problems }); return problems; }
  asEndOfTyping(() => {
    setWidgetCode(id, undefined);
    updateWidgetDisplayConfig(id, { ...now.displayConfig, dslConfig: options ?? {} });
  });
  // The text stays as it was typed, until the settings change.
  setCodeRead(id, { text, problems: [], settings: keyOf(settingsInCode(widgetOf(id)!)) });
  return [];
}

/** The person leaves the editor: what they typed is read at once. An editor left empty has its code again. */
export function leaveCode(widgetId: string): Promise<CodeProblem[]> {
  const code = widgetOf(widgetId)?.code;
  if (code?.draft !== undefined && !code.draft.trim()) asEndOfTyping(() => useCanvasStore.getState().setWidgetCode(widgetId, { ...code, draft: undefined }));
  return readCode(widgetId);
}

/** What the person wrote before they changed a setting by a click stands in the editor again. */
export function bringCodeBack(widgetId: string): void {
  const kept = widgetOf(widgetId)?.code?.kept;
  if (kept === undefined) return;
  useCanvasStore.getState().setWidgetCode(widgetId, { draft: kept });
  void readCode(widgetId);
}

/** One mistake as a person reads it. */
export const saidOf = ({ line, message }: CodeProblem): string => (line > 0 ? `Line ${line}: ${message}` : message);
