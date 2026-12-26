/**
 * What a reader's selections do to the other widgets of the canvas.
 *
 * A selection is made in one of two ways, and one rule answers both:
 *   - a slicer, which applies by itself to every widget built on its table, and the author writes
 *     nothing;
 *   - a click on a chart bar, a table cell or a map point, on a widget whose author ticked "Clicks
 *     filter the dashboard" (`clicksFilter` in the widget's own DSL). The click selects the value
 *     it points at, exactly as a slicer click does, and a second click drops it again.
 * (The filter bar is the other half and keeps its own job: a parameter the author places in their
 * own SQL as `${param}`.)
 *
 * A widget is never filtered by a field its own clicks select, the same way a slicer's own list is
 * not narrowed by its own pick: a chart that collapsed to the one bar just clicked would be a
 * chart nobody can click twice.
 *
 * The rule, in one place:
 *   - the values picked for ONE field are OR-ed together — one `IN (…)` list;
 *   - different fields are AND-ed together — one line each;
 *   - a field with no selection is no condition at all: every row.
 *
 * A widget on another table is reached by the link between the two (`filter-reach.ts`): what is picked in a slicer on the customers'
 * country narrows the orders too. The author sees it in the widget's Filter list, and changes it or takes it off there
 * (`VisualQuery.slicedBy`).
 *
 * How a value reaches the database: never pasted into the SQL text. Each slicer field owns one
 * parameter, `__slicer_<field>`, and the condition is written once — for every slicer field of the
 * widget's table, whether or not anything is selected:
 *
 *     AND "ship_country" IN (${__slicer_ship_country})
 *
 * The selected values travel as that parameter's value, comma separated. An empty value means the
 * line is not applied, and the server writes `AND 1=1` in its place
 * (`SqlParameterLines.linesThatApply`, the same rule the published dashboard's script applies through
 * its `query()`). So one SQL text answers both "nothing selected" and "these
 * three countries", in the canvas and on the published dashboard alike.
 *
 * A value holding a comma cannot be told from two values: the list is split on commas where it is
 * bound, which is what every multi-select dashboard parameter has always done.
 */

import type { ExploreSelection, VisualQuery, Widget, WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import type { SlicerDslOptions } from "./dsl-sync/slicer-mapping";
import { distinct, nearest, reachesOf, taking, type Origin, type Reach } from "./filter-reach";
import { isSameWay, type LinkedColumn } from "./linked-columns";
import type { LinkRules } from "./linked-tables";
import { columnShownAs, columnShownBy, paramRefOf } from "./sql-builder";
import { quoteIdent, type SqlDialect } from "./sql-dialects";
import { refForTable, tableKey } from "./table-ref";
import type { SchemaInfo, TableSchema } from "./types";
import { questionOf, visualQueryOf } from "./widget-data";

/**
 * The event a widget fires when a click of its own makes a selection.
 *
 * LOGIC-MIRROR of {@code CROSS_FILTER_EVENT} in
 * `frend/rb-webcomponents/src/shared/slicer-selections.ts` - the components dispatch it and both
 * hosts listen for it, so the two have to spell it the same way.
 */
export const CROSS_FILTER_EVENT = "crossFilterSelect";

/** The one prefix a slicer parameter carries, so nothing else can be taken for one. */
export const SLICER_PARAM_PREFIX = "__slicer_";

/**
 * The parameter one slicer field binds its values to.
 *
 * The name is a bind name in SQL (`:name` after conversion) and a variable name in the published
 * script, so anything that is not a word character becomes `_`. Two fields whose names differ only
 * in such characters would share a parameter; no vendor column name of the samples does.
 */
export function slicerParamName(field: string): string {
  return SLICER_PARAM_PREFIX + field.replace(/[^A-Za-z0-9_]/g, "_");
}

/** True for a parameter this file owns — not a dashboard filter the author declared. */
export function isSlicerParamName(name: string): boolean {
  return name.startsWith(SLICER_PARAM_PREFIX);
}

/** The field one slicer widget filters by, from its canonical DSL Map; "" when none yet. */
export function slicerFieldOf(widget: Widget): string {
  if (widget.type !== "slicer") return "";
  const field = (widget.displayConfig?.dslConfig as SlicerDslOptions | undefined)?.field;
  return typeof field === "string" ? field : "";
}

/** A slicer that lists this column from now on: the values it started with were of the one before. */
export function listing(config: WidgetDisplayConfig, field: string | undefined): WidgetDisplayConfig {
  const { field: _, defaultValue: _values, ...rest } = (config.dslConfig ?? {}) as SlicerDslOptions;
  return { ...config, dslConfig: field ? { ...rest, field } : rest };
}

/** The values a slicer starts with: at most one where only one can be picked. */
export function startValuesOf(widget: Widget): string[] {
  const { defaultValue, control } = (widget.displayConfig?.dslConfig ?? {}) as SlicerDslOptions;
  const values = (Array.isArray(defaultValue) ? defaultValue : defaultValue ? [defaultValue] : []).map(String);
  return control === "select" ? values.slice(0, 1) : values;
}

/** What is picked on a dashboard that was just opened: the start values of its slicers. */
export function startPicksOf(widgets: Widget[]): ExploreSelection[] {
  return allSlicerFields(widgets).flatMap((field) => {
    const slicer = widgets.find((w) => slicerFieldOf(w) === field && startValuesOf(w).length > 0);
    return slicer ? startValuesOf(slicer).map((value) => ({ field, value })) : [];
  });
}

/** The tables one widget reads, by their key: the one its question by clicks asks, or those its SQL names (`DataSource.tables`). */
export function tablesReadBy(widget: Widget): string[] {
  const query = visualQueryOf(widget.dataSource);
  if (query?.table && !query.from) return [tableKey(query.table, query.tableSchema)];
  return widget.dataSource?.tables ?? [];
}

const shareOne = (a: readonly string[], b: readonly string[]) => a.some((key) => b.includes(key));

/**
 * The fields the slicers of this canvas filter by, for these tables: in canvas order, no repeats.
 *
 * A slicer with no field yet filters nothing, and is left out.
 */
export function slicerFieldsForTables(widgets: Widget[], tables: readonly string[]): string[] {
  const fields: string[] = [];
  for (const w of widgets) {
    if (w.type !== "slicer" || !shareOne(tablesReadBy(w), tables)) continue;
    const field = slicerFieldOf(w);
    if (field && !fields.includes(field)) fields.push(field);
  }
  return fields;
}

/** Every field any slicer of this canvas filters by, in canvas order, no repeats. */
export function allSlicerFields(widgets: Widget[]): string[] {
  const fields: string[] = [];
  for (const w of widgets) {
    if (w.type !== "slicer") continue;
    const field = slicerFieldOf(w);
    if (field && !fields.includes(field)) fields.push(field);
  }
  return fields;
}

/**
 * Whether this widget's clicks make a selection: the author's tick, off everywhere until ticked.
 *
 * A chart, a table and a pivot keep it in their canonical DSL Map (Principle 4) beside every other
 * display setting, so it travels into the published config file with them. A map and a sankey have no
 * DSL of their own - their settings are display-config keys - so there it is one of those.
 */
export function clicksFilterOf(widget: Widget): boolean {
  const dsl = widget.displayConfig?.dslConfig as Record<string, unknown> | undefined;
  if (typeof dsl?.clicksFilter === "boolean") return dsl.clicksFilter;
  return widget.displayConfig?.clicksFilter === true;
}

/**
 * The fields one widget's clicks can select a value of - nothing unless its author ticked the box.
 *
 * What a click points at is a value of the widget's own grouping, so that is what it selects:
 *   - a chart: the field its labels come from, and the one its series come from;
 *   - a table: the columns it groups by, or, when it groups by nothing, its dimension columns -
 *     a click lands on one cell, and the cell's column is the field;
 *   - a map: the field its regions or points are named by;
 *   - a sankey: the fields its flows start from and go to.
 *
 * These are also the fields every OTHER widget of the table carries a condition for, so the set
 * has to be the same before and after a click: it is read from the widget's configuration, never
 * from what happens to be on screen.
 */
export function crossFilterFieldsOf(widget: Widget): string[] {
  if (!clicksFilterOf(widget)) return [];
  const dsl = (widget.displayConfig?.dslConfig ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v && !out.includes(v)) out.push(v);
  };
  if (widget.type === "chart") {
    const data = (dsl.data ?? {}) as Record<string, unknown>;
    add(data.labelField);
    add(data.seriesField);
    return out;
  }
  if (widget.type === "tabulator") {
    const query = visualQueryOf(widget.dataSource);
    if (query && query.groupBy.length > 0) {
      query.groupBy.forEach((column) => add(columnShownAs(query, column)));
      return out;
    }
    (widget.shape?.dims ?? []).forEach((d) => add(d.name));
    return out;
  }
  if (widget.type === "map") {
    add(widget.displayConfig?.regionField);
    return out;
  }
  if (widget.type === "sankey") {
    add(widget.displayConfig?.sourceField);
    add(widget.displayConfig?.targetField);
    return out;
  }
  return out;
}

/**
 * Every field a selection can be made on for these tables: their slicers' fields and the fields the
 * cross-filtering widgets of the same tables click on, in canvas order, no repeats.
 *
 * This is the set each widget of the table carries one condition for, so a click can only ever
 * narrow a query that was already written to expect it.
 */
export function selectableFieldsForTables(widgets: Widget[], tables: readonly string[]): string[] {
  const fields = slicerFieldsForTables(widgets, tables);
  for (const w of widgets) {
    if (!shareOne(tablesReadBy(w), tables)) continue;
    for (const field of crossFilterFieldsOf(w)) if (!fields.includes(field)) fields.push(field);
  }
  return fields;
}

/** Every field any selection of this canvas can be made on, in canvas order, no repeats. */
export function allSelectableFields(widgets: Widget[]): string[] {
  const fields = allSlicerFields(widgets);
  for (const w of widgets)
    for (const field of crossFilterFieldsOf(w)) if (!fields.includes(field)) fields.push(field);
  return fields;
}

/** The values picked for one field, in the order they were picked. */
export function selectedValuesOf(selections: ExploreSelection[], field: string): string[] {
  return selections.filter((s) => s.field === field).map((s) => s.value);
}

/**
 * The value of every selection parameter of this canvas: the picked values, comma separated, and
 * the empty string for a field nothing is picked in (which is what turns its line off).
 *
 * Every one is always sent, because a `${…}` the request says nothing about is not a parameter the
 * server can leave out of the SQL. A cross-filter field is one of them: it binds through the same
 * `__slicer_<field>` parameter, because it is the same kind of selection made another way.
 */
export function slicerParamValues(
  widgets: Widget[],
  selections: ExploreSelection[],
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of allSelectableFields(widgets)) {
    values[slicerParamName(field)] = selectedValuesOf(selections, field).join(",");
  }
  return values;
}

/** The widgets a value of this field can be picked in: its slicers, and those whose clicks filter by it. */
export const pickedIn = (widgets: readonly Widget[], field: string): Widget[] => widgets.filter((w) => slicerFieldOf(w) === field || crossFilterFieldsOf(w).includes(field));

/** The columns that what is picked in this field stands for. None for a part of a date or a calculated column, whose values no table has, and
 *  for SQL that clicks cannot say. */
function originsOf(widgets: readonly Widget[], field: string): Origin[] {
  return pickedIn(widgets, field).flatMap((widget): Origin[] => {
    const query = questionOf(widget);
    if (!query?.table || query.kind === "cube" || query.from) return [];
    const column = widget.type === "slicer" ? field : columnShownBy(query, field), one = query.linked?.find((l) => l.name === column);
    if (query.groupByBuckets?.[column] || query.groupByNumericBuckets?.[column] || query.computed?.some((c) => c.name === column)) return [];
    return [{ table: tableKey(query.table, query.tableSchema), way: one?.way ?? [], column: one?.column ?? column }];
  });
}

/**
 * What one widget does with the slicers of its canvas.
 *
 * `filters` are for a Visual-tab widget: they go into the visual query before the SQL is built, so
 * the condition lands in the WHERE — before the aggregation, which is the only place it can be
 * right for a KPI that has no column of its own to filter on.
 *
 * `wrapFields` are for a widget whose data is pasted SQL: its query is wrapped, and only the slicer
 * fields its result really has a column for can be asked of it.
 *
 * `notFiltered` is what the widget has to say for itself: the slicer fields it is NOT filtered by.
 *
 * `linked` are the columns of linked tables the question has with these conditions, and `far` is what is picked on another table.
 */
export interface SlicerFilterPlan {
  filters: { column: string; operator: string; value: string }[];
  wrapFields: string[];
  notFiltered: string[];
  linked: LinkedColumn[];
  far: FarPick[];
}

/** What is picked in a field of another table, for one widget. */
export interface FarPick {
  field: string;
  /** By which of its columns the widget is narrowed; null when it is not. */
  by: Reach | null;
  /** All it could be narrowed by, the near ones first. */
  could: Reach[];
  /** The one that is meant, while the database still has to say whether it leads to one row (`settlePicks`). */
  toSettle?: Reach;
}

const NO_PLAN: SlicerFilterPlan = { filters: [], wrapFields: [], notFiltered: [], linked: [], far: [] };

/** The table a question asks, as the connection describes it, and how the tables are linked. */
export interface AskedTable { table: TableSchema; schema: SchemaInfo; rules: LinkRules }

/** How what is picked there narrows this question: as its author said, else by the shortest way, where the database promises it. */
function farPickOf(field: string, origins: readonly Origin[], said: NonNullable<VisualQuery["slicedBy"]>[string] | undefined, { table, schema, rules }: AskedTable): FarPick {
  const reaches = origins.map((origin) => reachesOf(table, origin, schema, rules));
  const could = distinct(reaches.flatMap(({ all }) => all)), [one, other] = nearest(reaches.flatMap(({ meant }) => meant));
  // What was said of a slicer that lists another table by now says nothing any more.
  const picked = said && could.find((reach) => reach.column === said.column && isSameWay(reach.way, said.way));
  if (said === null || picked) return { field, by: picked ?? null, could };
  if (!one || other) return { field, by: null, could };
  return one.toAsk.length === 0 ? { field, by: one, could } : { field, by: null, could, toSettle: one };
}

/**
 * The plan for one widget.
 *
 * @param answered the columns of the widget's answer, for SQL a person wrote: only these can be asked of it.
 * @param columns  the columns of the table a question by clicks asks. A click on a widget may name one the table has not got: the
 *                 name another widget gave its group.
 *                 Neither known: no column of that name. A condition on a column that is not there would fail the whole query.
 * @param asked    that table and its links, for what is picked on another one.
 */
export function slicerFilterPlanFor(
  widget: Widget | undefined,
  widgets: Widget[],
  answered: readonly string[] | null | undefined,
  columns: readonly string[] | null | undefined,
  asked?: AskedTable | null,
): SlicerFilterPlan {
  if (!widget || widget.type === "slicer") return NO_PLAN;
  const own = crossFilterFieldsOf(widget);
  const fields = selectableFieldsForTables(widgets, tablesReadBy(widget))
    .filter((f) => !own.includes(f));
  const mode = widget.dataSource?.mode, query = visualQueryOf(widget.dataSource);
  if (query && query.kind !== "cube") return planByClicks(query, widgets, fields, allSelectableFields(widgets).filter((f) => !own.includes(f)), columns ?? [], asked);
  if (fields.length === 0) return NO_PLAN;

  // A cube answers its own questions. The renderer does take a filter from outside
  // (`initialFilters`), but a slicer names a column of a table and a cube names a member of its own
  // star: which member sits on that column is in the cube's file and is deliberately not in what
  // the canvas is told about a cube (`CubeRuntimeService.shown`: name, label, type, format). A
  // guess there would filter the tile by the wrong field and show a wrong number, so the tile says
  // it is not filtered instead.
  if (query) return { ...NO_PLAN, notFiltered: fields };

  const reached = fields.filter((f) => (answered ?? []).includes(f));

  // A Groovy script is not SQL to wrap, and its rows are whatever the script made of them: filtering
  // them afterwards would re-answer an aggregate it already computed. So a script widget says it is
  // not filtered.
  if (mode === "script") return { ...NO_PLAN, notFiltered: fields };

  return { ...NO_PLAN, wrapFields: reached, notFiltered: fields.filter((f) => !reached.includes(f)) };
}

/** The plan for a question by clicks. `near`: what is picked on a table it reads itself; `all`: on any table of the canvas. */
function planByClicks(query: VisualQuery, widgets: Widget[], near: string[], all: string[], columns: readonly string[], asked: AskedTable | null | undefined): SlicerFilterPlan {
  const plan: SlicerFilterPlan = { filters: [], wrapFields: [], notFiltered: [], linked: query.linked ?? [], far: [] };
  const table = asked && tableKey(refForTable(asked.table, asked.schema));
  for (const field of all) {
    const origins = originsOf(widgets, field), isNear = near.includes(field);
    const ask = (column: string) => plan.filters.push({ column, operator: "in", value: paramRefOf(slicerParamName(field)) });
    // A column of its own table: also one that the other widget shows under a name it gave it.
    const own = origins.find((o) => o.table === table && o.way.length === 0 && columns.includes(o.column))?.column
      ?? (isNear && columns.includes(field) && !origins.some((o) => o.way.length > 0) ? field : undefined);
    if (own !== undefined) { ask(own); continue; }
    const far = asked ? farPickOf(field, origins, query.slicedBy?.[field], asked) : null;
    if (far?.could.length) plan.far.push(far);
    if (far?.by) {
      const { column, linked } = taking({ ...query, linked: plan.linked }, asked!.table, far.by);
      plan.linked = linked;
      ask(column);
    } else if (isNear || far?.could.length) plan.notFiltered.push(field);
  }
  return plan;
}

/**
 * A pasted-SQL widget under the slicers: its own query, untouched, with the slicer conditions asked of
 * its result.
 *
 * The author's SQL is not rewritten - it is read as a derived table, so whatever it does (a CTE, a
 * UNION feed, its own GROUP BY) still answers exactly what it answered, and the slicer only takes
 * rows away from the answer. Only a field the result really has a column for is asked (the caller
 * decides that, `slicerFilterPlanFor`), and each condition is one line, so an empty parameter is a
 * line the server does not apply.
 */
export function wrapWithSlicerFilters(
  sql: string,
  fields: readonly string[],
  dialect: SqlDialect,
): string {
  if (fields.length === 0) return sql;
  const conditions = fields.map(
    (field) => `${quoteIdent(field, dialect)} IN (${paramRefOf(slicerParamName(field))})`,
  );
  return `SELECT * FROM (\n${sql}\n) slicer_src\nWHERE ${conditions.join("\n  AND ")}`;
}

/**
 * The condition lines that narrow ONE slicer's value list by the OTHER slicers' picks.
 *
 * This is how a slicer greys out, on the canvas and published alike: its own value query, with these
 * lines, comes back holding the values that still answer rows, and the values missing from the list
 * it got while nothing was picked are the greys (`slicerGreys`). The canvas runs that query itself; a
 * published slicer fetches it through its report, so the report's locks hold - a share link's locked
 * parameters narrow it like any other.
 *
 * The slicer's own field is never among `fields`: picking a value has to leave the rest of ITS list
 * clickable, which is the whole of associative exploration.
 *
 * One line each, and every line is always written: an empty parameter is a line the server does not
 * apply (`SqlParameterLines.linesThatApply`), so one SQL text answers every combination of picks.
 */
export function slicerNarrowingLines(
  fields: readonly string[],
  dialect: SqlDialect,
): string[] {
  return fields.map(
    (field) => `AND ${quoteIdent(field, dialect)} IN (${paramRefOf(slicerParamName(field))})`,
  );
}

/**
 * The greys of one slicer: the values of its whole list that its narrowed list no longer holds.
 *
 * `all` is the field's value in each row of the list fetched with nothing picked elsewhere,
 * `stillAnswering` the same from the list narrowed by the other slicers' picks
 * (`slicerNarrowingLines`). A row with no value is not a value of the list, so it greys nothing.
 * `isOpen`: the narrowed list was cut by its numbers of rows, so what is not in it may still have some.
 */
export function slicerGreys(
  all: readonly unknown[],
  stillAnswering: readonly unknown[],
  isOpen = false,
): { associated: string[]; excluded: string[] } {
  const valuesOf = (list: readonly unknown[]) =>
    [...new Set(list.filter((value) => value !== null && value !== undefined).map(String))];
  const answering = new Set(valuesOf(stillAnswering));
  const values = valuesOf(all);
  return {
    associated: values.filter((value) => answering.has(value)),
    excluded: isOpen ? [] : values.filter((value) => !answering.has(value)),
  };
}

/** How the widget says which slicer fields do not reach it. */
export function notFilteredNote(fields: readonly string[]): string {
  if (fields.length === 0) return "";
  return `not filtered by ${fields.join(", ")}`;
}
