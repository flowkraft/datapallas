/*
 * The clicks of the Data tab. Each one changes the question as the widget asks it at that moment, not as a screen drew it: an answer that
 * comes late (the SQL of a cube, what the dates of a column span) finds what the person did meanwhile, and keeps it.
 */
import { asDerivedWrite, followed, linksFor, tableOf, useCanvasStore, type CanvasState, type CubeSelection, type DataSource, type VisualQuery, type Widget } from "@/lib/stores/canvas-store";
import { generateCubeSql, getConnectionType } from "@/lib/rb-api";
import type { ColumnSettingsMap } from "./column-settings";
import { seedCubeColumnSettings, selectionWithBindings } from "./cube-selection";
import { paramNameOf } from "./date-parameters";
import { entriesOf } from "./filter-kinds";
import { isSameReach } from "./filter-reach";
import { columnOf, following, widgetsToFilter, type Follows } from "./filter-uses";
import { isProven, whyNot } from "./link-proof";
import type { Gone } from "./linked-columns";
import { changedByClicks, tablesInUse, visualSideOf } from "./question-sides";
import { goneBehind, goneFrom, withChange, withLinkedInUse, withoutGone } from "./question-steps";
import { slicerFieldOf } from "./slicer-filters";
import { buildSql, extractParamTypes } from "./sql-builder";
import { dialectFor } from "./sql-dialects";
import { findTable, refForQuery, refForTable, tableKey } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";
import { readCubeFile } from "./use-cubes";
import { visualQueryOf } from "./widget-data";
import { howToRead, howToWrite, slicerPlanOf } from "./widget-request";

export type Change = Partial<VisualQuery> | ((now: VisualQuery) => Partial<VisualQuery> | null);

const NOTHING: VisualQuery = { table: "", filters: [], summarize: [], groupBy: [], sort: [] };

const widgetOf = (id: string): Widget | undefined => useCanvasStore.getState().widgets.find((w) => w.id === id);

function write(widget: Widget, query: VisualQuery, sql: string): void {
  useCanvasStore.getState().updateWidgetDataSource(widget.id, changedByClicks(widget.dataSource, query, sql));
}

/** A step of the question was changed. The widget asks by clicks from now on, also when it was written by hand before. */
export function ask(widgetId: string, change: Change): void {
  const canvas = useCanvasStore.getState(), widget = widgetOf(widgetId);
  if (!widget) return;
  const side = visualSideOf(widget.dataSource, widget.columns, howToRead(canvas, widget));
  const now = "query" in side ? side.query : NOTHING;
  const patch = typeof change === "function" ? change(now) : change;
  if (!patch) return;
  const asClicks = (visualQuery: VisualQuery): DataSource => ({ mode: "visual", visualQuery });
  const query = withLinkedInUse(withChange(now, patch, tableOf(canvas, asClicks({ ...now, ...patch }))?.columns ?? []));
  write(widget, query, buildSql(query, howToWrite(canvas, widget, asClicks(query))));
}

/** What the data says of a click that is made already, as the step that suits its dates: no step of its own for undo. */
export const guess = (widgetId: string, change: Change): void => asDerivedWrite(() => ask(widgetId, change));

/**
 * What the question by clicks names and the database does not have: its table, or only some of its columns, those of linked tables among them
 * (`linked`: what is missing there). null when all of it is there, or nobody knows what is there.
 */
export function goneOf(canvas: Pick<CanvasState, "connectionId" | "schema">, widget: Widget): { table: string; columns: string[]; canGo: boolean; linked?: Record<string, Gone> } | null {
  const query = visualQueryOf(widget.dataSource);
  if (!query?.table || query.kind === "cube" || query.from || !canvas.schema?.info || canvas.schema.connectionId !== canvas.connectionId) return null;
  const table = tableOf(canvas, widget.dataSource)?.columns;
  if (!table) return { table: query.table, columns: [], canGo: false };
  // A slicer lists one column: without it there is nothing left to ask.
  const listed = widget.type === "slicer" ? slicerFieldOf(widget) : "";
  if (listed && !table.some((c) => c.columnName.toLowerCase() === listed.toLowerCase())) return { table: query.table, columns: [listed], canGo: false };
  const own = findTable(canvas.schema.info, refForQuery(query)), linked = query.linked && own ? goneBehind(query, own, canvas.schema.info) : {};
  const columns = [...new Set([...goneFrom(query, table), ...Object.keys(linked)])];
  return columns.length > 0 ? { table: query.table, columns, canGo: true, ...(Object.keys(linked).length > 0 ? { linked } : {}) } : null;
}

/** Takes what the table does not have any more out of the question. */
export const takeOut = (widgetId: string, gone: string[]): void => ask(widgetId, (now) => withoutGone(now, gone));

/** Another table: its rows, as the dashboard's filters want them, and nothing of the question to the one before. */
export function askTable(widgetId: string, table: TableSchema, schema: SchemaInfo): void {
  const ref = refForTable(table, schema), { name, schema: tableSchema } = ref;
  const canvas = useCanvasStore.getState(), widget = widgetOf(widgetId);
  if (!widget) return;
  const query: VisualQuery = { ...NOTHING, kind: "table", table: name, ...(tableSchema ? { tableSchema } : {}), ...followed(canvas, ref) };
  write(widget, query, buildSql(query, howToWrite(canvas, widget, { mode: "visual", visualQuery: query })));
  followLater(widgetId);
}

/** A new widget on this table. */
export function addTable(name: string, tableSchema?: string): string {
  const id = useCanvasStore.getState().addWidgetFromTable(name, tableSchema);
  followLater(id);
  return id;
}

/* ---- the filters of the dashboard, on this table or on one that is linked with it ---- */

/** A question asks for what a filter says from now on, as part of what the person did. Where nobody promises that the link leads to one row, the
 *  database is asked first, and a question that is about something else by then is left alone. */
export function follow({ widgetId, condition, reach }: Extract<Follows, { condition: unknown }>): void {
  const canvas = useCanvasStore.getState(), { connectionId } = canvas, about = widgetOf(widgetId)?.dataSource?.visualQuery;
  if (!about) return;
  const on = tableKey(refForQuery(about));
  const add = () => guess(widgetId, (now) => {
    if (!now.table || tableKey(refForQuery(now)) !== on || now.filters.some((f) => f.value === condition.value)) return null;
    return following(now, condition, reach, tableOf(useCanvasStore.getState(), { mode: "visual", visualQuery: now }) ?? undefined);
  });
  const isSure = reach ? isProven(connectionId, reach) : true;
  if (isSure) add();
  else if (isSure === null && connectionId) {
    void whyNot(connectionId, reach!, about.table).then((why) => {
      // The filter may be gone by now, as after an undo.
      if (!why && useCanvasStore.getState().parametersConfig.parameters.some((p) => p.id === paramNameOf(condition.value))) add();
    });
  }
}

/** What the filters say of a new question by a link that nobody promises: `followed` has the others. */
function followLater(widgetId: string): void {
  const canvas = useCanvasStore.getState(), widget = widgetOf(widgetId), links = linksFor(canvas), { parameters, columns } = canvas.parametersConfig;
  if (!widget || !links) return;
  for (const entry of entriesOf(parameters)) {
    const on = columnOf(entry, columns, links.schema, dialectFor(getConnectionType(canvas.connectionId)));
    for (const next of on ? widgetsToFilter(entry, on, [widget], undefined, links.schema.defaultSchema, links) : []) if ("condition" in next) follow(next);
  }
}

/** By which link a slicer on another table narrows this widget is known where a key promises it. Where nobody does, the database is asked once, and
 *  what it allows is kept in the question: the published dashboard asks by it too. */
export async function settlePicks(widgetId: string): Promise<void> {
  const canvas = useCanvasStore.getState(), { connectionId } = canvas, widget = widgetOf(widgetId);
  if (!widget || !connectionId) return;
  for (const { field, toSettle } of slicerPlanOf(canvas, widget).far) {
    if (!toSettle || await whyNot(connectionId, toSettle, "")) continue;
    // The widget, or the slicer, may be about something else by now.
    const now = useCanvasStore.getState(), asking = widgetOf(widgetId), query = visualQueryOf(asking?.dataSource);
    if (!asking || !query || now.connectionId !== connectionId || !slicerPlanOf(now, asking).far.some((pick) => pick.field === field && pick.toSettle && isSameReach(pick.toSettle, toSettle))) continue;
    const slicedBy = { ...query.slicedBy, [field]: { column: toSettle.column, way: toSettle.way } };
    asDerivedWrite(() => now.updateWidgetDataSource(widgetId, { ...asking.dataSource!, visualQuery: { ...query, slicedBy } }));
  }
}

/** A new slicer. It filters the widgets that read its table, so it starts with the table most of them read. */
export function addSlicer(): void {
  const canvas = useCanvasStore.getState(), schema = canvas.schema?.connectionId === canvas.connectionId ? canvas.schema?.info : null;
  const [most] = tablesInUse(canvas.widgets, schema, getConnectionType(canvas.connectionId));
  const table = schema?.tables.find((t) => tableKey(refForTable(t, schema)) === most);
  const id = canvas.addWidget("slicer");
  if (schema && table) asDerivedWrite(() => askTable(id, table, schema));
}

/** Another cube: its fields are to be picked. */
export function askCube(widgetId: string, cubeId: string): void {
  const widget = widgetOf(widgetId);
  if (widget) write(widget, { ...NOTHING, kind: "cube", cubeId }, "");
}

/** The question before the person wrote their own: back to its table or cube. */
export function askAsBefore(widgetId: string): void {
  const widget = widgetOf(widgetId), before = widget?.dataSource?.visualQuery;
  if (widget && before) write(widget, before, widget.dataSource?.generatedSql ?? "");
}

/* ---- a cube: the server writes its SQL, so the question is there a moment after the click ---- */

/** The cube question of a widget as it is now; nothing when it asks something else. */
function cubeQuestionOf(widgetId: string): VisualQuery | undefined {
  const ds = widgetOf(widgetId)?.dataSource;
  return ds?.mode === "visual" && ds.visualQuery?.kind === "cube" ? ds.visualQuery : undefined;
}

/** What was picked last and waits for its SQL, with the question it was picked on. The next pick goes on from it, and the answer to an
 *  older one, or to a pick on a question that was undone meanwhile, is nobody's any more. */
const WAITING = new Map<string, { next: VisualQuery; on: string }>();

export const NO_FIELDS: CubeSelection = { dimensions: [], measures: [], segments: [], filters: [], granularities: {}, order: [], limit: null };

/** The ticks of a selection as one text, without the filters of the dashboard it is bound to. */
export const ticksOf = (s: CubeSelection | undefined): string =>
  (s ? JSON.stringify([s.dimensions, s.measures, s.segments ?? [], s.filters ?? [], s.granularities ?? {}, s.order ?? [], s.limit ?? null]) : "");

/** The whole question to a cube as one text: two that say the same are the same, however they are written down. */
const asText = (query: VisualQuery | undefined) => JSON.stringify([query?.cubeId, ticksOf(query?.cubeSelection), query?.cubeSelection?.paramBindings ?? []]);

/**
 * Other fields, filters or an order of the cube. The widget has the new question once the server has written its SQL, and keeps the one
 * before when the cube cannot answer: then what the server said comes back. `cubeConfig`: the cube as it is read, for the names and
 * formats of its fields. `isStep`: false when it follows from something else the person did, and is undone with that.
 */
export async function askOfCube(widgetId: string, edit: (now: VisualQuery) => VisualQuery, cubeConfig?: unknown, isStep = true): Promise<string | null> {
  const stored = cubeQuestionOf(widgetId);
  if (!stored) return null;
  const waiting = WAITING.get(widgetId), on = asText(stored);
  const next = edit(waiting?.on === on ? waiting.next : stored);
  const { cubeId, cubeName = "", cubeSelection: selection } = next;
  const isNewest = () => WAITING.get(widgetId)?.next === next && asText(cubeQuestionOf(widgetId)) === on;
  WAITING.set(widgetId, { next, on });
  try {
    // Nothing ticked is no question yet: what is bound to it is kept for the first tick.
    if (!selection || (selection.dimensions.length === 0 && selection.measures.length === 0)) { storeCube(widgetId, next, null); return null; }
    const { connectionId, parametersConfig } = useCanvasStore.getState();
    const asked = selectionWithBindings(selection, selection.paramBindings, extractParamTypes(parametersConfig?.parameters));
    const sql = await generateCubeSql(cubeId!, connectionId ?? "", asked, cubeName);
    if (!isNewest()) return null;
    // Reading a saved selection back into the tree asks the same again: the cube may have changed, the person has not.
    if (!isStep || asText(next) === on) asDerivedWrite(() => storeCube(widgetId, next, sql)); else storeCube(widgetId, next, sql);
    seedNames(widgetId, next, cubeConfig);
    return null;
  } catch (e) {
    return isNewest() ? (e instanceof Error ? e.message : String(e)) : null;
  } finally {
    if (WAITING.get(widgetId)?.next === next) WAITING.delete(widgetId);
  }
}

/** Nothing is ticked any more: the widget keeps the question it has, and the answer to the tick before would only tick its fields again. */
export const askNothing = (widgetId: string): void => { WAITING.delete(widgetId); };

/** `sql` null: the SQL as it is. What else was set on the cube meanwhile stays. */
function storeCube(widgetId: string, { cubeId, cubeName, cubeSelection }: VisualQuery, sql: string | null): void {
  const widget = widgetOf(widgetId), live = cubeQuestionOf(widgetId);
  if (!widget || !live || live.cubeId !== cubeId) return;
  write(widget, { ...live, cubeName: cubeName || undefined, cubeSelection }, sql ?? widget.dataSource?.generatedSql ?? "");
}

/** What the cube says of its fields becomes the widget's column settings: a field is called what the tree calls it, and money is money.
 *  A column a person has settled stays theirs. */
function seedNames(widgetId: string, { cubeName = "", cubeSelection }: VisualQuery, cubeConfig: unknown): void {
  const config = widgetOf(widgetId)?.displayConfig;
  if (!cubeConfig || !config || !cubeSelection) return;
  const columnSettings = seedCubeColumnSettings(cubeConfig, cubeName, cubeSelection, config.columnSettings as ColumnSettingsMap | undefined);
  if (columnSettings) asDerivedWrite(() => useCanvasStore.getState().updateWidgetDisplayConfig(widgetId, { ...config, columnSettings }));
}

/** A cube widget that was not made here, but by an agent or a script, is named as one made by clicks is: at once, and not at the first
 *  click on it, which would change what it shows. */
export async function nameFieldsOf(widgetId: string): Promise<void> {
  const cubeId = cubeQuestionOf(widgetId)?.cubeId;
  if (!cubeId) return;
  const file = await readCubeFile(cubeId);
  const now = cubeQuestionOf(widgetId);
  if (now?.cubeId === cubeId) seedNames(widgetId, { ...now, cubeName: now.cubeName || file.name }, file.config);
}
