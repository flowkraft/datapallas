import type { CubeParamBinding, CubeSelection, WidgetType } from "@/lib/stores/canvas-store";
import { isDayParam, nextDayRef } from "./date-parameters";
import { bindingTakesTwoEnds, cubeBindableOpsFor, cubeQueryOperator } from "./filter-operators";
import { thatFit, type Bindable, type Kind } from "./question-steps";
import { paramRefOf } from "./sql-builder";
import type { ColumnSettings, ColumnSettingsMap } from "./column-settings";
import { nameForReader } from "./column-titles";

/**
 * What a cube's field tree says, in the canvas's own words.
 *
 * Both hosts of `<rb-cube-renderer>` read one tree the same way: the right panel's picker
 * (`VisualQueryBuilder`) and, for a widget with `showInDashboard`, the cube on the canvas
 * (`CubeRendererWidget`). What differs is where each writes the answer — the data source it is
 * editing, or the widget it is — never how the answer is read.
 */

/** The detail of the component's `selectionChanged`. */
export interface CubeSelectionDetail {
  selectedDimensions?: string[];
  selectedMeasures?: string[];
  selectedSegments?: string[];
  selectedFilters?: CubeSelection["filters"];
  granularities?: Record<string, string>;
  selectedOrder?: CubeSelection["order"];
  selectedLimit?: number | null;
  cubeName?: string;
}

/**
 * The whole question the tree is asking, in one place: it is saved on the widget, it is what
 * `/api/cubes/{id}/sql` is asked with, and for a shown cube it is the selection the dashboard
 * opens with. Anything the tree does not say is empty here rather than absent, so a saved canvas and a fresh
 * one have the same shape. An empty tree is not a question, and answers `null`.
 */
export function selectionOfEvent(event: Event): { selection: CubeSelection; cubeName: string } | null {
  const detail = (event as CustomEvent<CubeSelectionDetail>).detail || {};
  const selection: CubeSelection = {
    dimensions: detail.selectedDimensions || [],
    measures: detail.selectedMeasures || [],
    segments: detail.selectedSegments || [],
    filters: detail.selectedFilters || [],
    granularities: detail.granularities || {},
    order: detail.selectedOrder || [],
    limit: detail.selectedLimit ?? null,
  };
  if (!selection.dimensions.length && !selection.measures.length) return null;
  return { selection, cubeName: detail.cubeName || "" };
}

/** The shape a widget type asks a shown cube to draw its answer in (W3, and the exporter's own
 *  rule for `display` in `<reportId>-cube-widgets.json`). */
export function cubeDisplayOf(type: WidgetType | undefined): string {
  if (type === "value") return "value";
  if (type === "chart") return "chart";
  return "table";
}

/** The dimensions of a cube, in the order its file writes them: what the bind chip offers as
 *  the member a dashboard parameter can narrow. A cube with none offers none. */
export function cubeDimensionNames(config: unknown, cubeName: string): string[] {
  const cube = cubeInFile(config, cubeName);
  const declared = (cube?.dimensions as { name?: string }[] | undefined) ?? [];
  return declared.map((dimension) => String(dimension?.name ?? "")).filter((name) => name !== "");
}

/** A member a dashboard parameter can narrow: what it is called, what it is, and whether it is
 *  a measure - which makes its filter a HAVING rather than a WHERE. */
export interface CubeBindableMember {
  name: string;
  /** What the cube calls it on the screen, where that is another word. */
  label?: string;
  /** The cube's own type word (`string`, `number`, `time`, `boolean`, `geo`); '' when it says none. */
  type: string;
  measure: boolean;
  /** The column a field shows as it is, and its table as the cube names it. None for one that is worked out. */
  column?: { table: string; column: string };
}

const NAME = /"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_]\w*/.source;
const COLUMN = new RegExp(`^(\\$\\{table\\}\\.)?(${NAME})(\\.(${NAME}))*$`);
const namesIn = (sql: string) => (sql.match(new RegExp(NAME, "g")) ?? []).map((name) => name.replace(/^["`[]|["`\]]$/g, ""));

/** The column behind a field that is nothing but a column: `${table}.channel`, `sales.orders.order_ts`, `"Country"`. */
function columnOfField(sql: unknown, table: unknown): CubeBindableMember["column"] {
  const text = String(sql ?? "").trim();
  if (!COLUMN.test(text)) return undefined;
  const names = namesIn(text.replace("${table}.", "")), column = names.pop()!;
  const of = names.length > 0 ? names : namesIn(String(table ?? ""));
  return of.length > 0 ? { table: of.join("."), column } : undefined;
}

/**
 * Everything of a cube a dashboard filter can narrow: its dimensions and its measures, each in
 * the order the file writes them (owner, 2026-09-28).
 *
 * A measure is bindable because "only the categories above what the viewer typed" is the same
 * question as "only Germany", asked of the total instead of the row - the generator already
 * writes a measure filter as a HAVING, frozen and live.
 */
export function cubeBindableMembers(config: unknown, cubeName: string): CubeBindableMember[] {
  const cube = cubeInFile(config, cubeName);
  const read = (declared: unknown, measure: boolean): CubeBindableMember[] =>
    ((declared as { name?: string; label?: string; type?: string; sql?: string }[] | undefined) ?? [])
      .map((member) => {
        const column = measure ? undefined : columnOfField(member?.sql, cube?.table);
        const name = String(member?.name ?? ""), label = String(member?.label ?? "").trim();
        return { name, ...(label && label !== name ? { label } : {}), type: String(member?.type ?? ""), measure, ...(column ? { column } : {}) };
      })
      .filter((member) => member.name !== "");
  return [...read(cube?.dimensions, false), ...read(cube?.measures, true)];
}

/** The operator a binding that names none is read with: a list, because that is the form a
 *  dashboard's own "All" travels in - `IN (${country})` with `*` in it is every row, and with
 *  nothing in it the line is left out altogether (SqlParameterLines). */
export const DEFAULT_BINDING_OPERATOR = "in";

const memberOf = (binding: Pick<CubeParamBinding, "member">, members: CubeBindableMember[]) => members.find((m) => m.name === binding.member);

function kindOfMember(member: CubeBindableMember | undefined): Kind {
  const type = member?.type.toLowerCase();
  return member?.measure || type === "number" ? "number" : type === "time" ? "date" : type === "boolean" ? "boolean" : "text";
}

const lastDays = (filters: Bindable[]) => new Set(filters.map((f) => f.to));
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const isAbout = (filter: Bindable, member: CubeBindableMember) =>
  [plain(filter.label), plain(filter.to ? filter.value.replace(/_from$/, "") : filter.value)].some((word) => word === plain(member.name) || word === plain(member.label ?? member.name));

/** The fields that can narrow this question: every dimension, and of the measures the ones it asks for (their filter is a HAVING). */
export const narrowedBy = (members: CubeBindableMember[], asked: Pick<CubeSelection, "measures"> | undefined) =>
  members.filter((m) => !m.measure || Boolean(asked?.measures.includes(m.name)));

/** The filters this field can be compared with. A total is never more than a name or a key. */
export const filtersFor = <B extends Pick<Bindable, "kinds">>(member: CubeBindableMember | undefined, filters: readonly B[]): B[] =>
  thatFit(filters, kindOfMember(member)).filter((f) => !member?.measure || !f.kinds.includes("text"));

/** The binding as far as its parts go together: a date is not one of a list, a text is not more than another, and a period has two ends. */
export function fittingBinding(binding: CubeParamBinding, members: CubeBindableMember[], filters: Bindable[]): CubeParamBinding {
  const member = memberOf(binding, members), fit = filtersFor(member, filters);
  // Another field: a filter that means nothing for it makes room for one that does. One the dashboard does not have (any more) is a person's to change.
  const now = fit.find((f) => f.value === binding.param) ?? (filters.some((f) => f.value === binding.param) || !binding.param ? undefined : { value: binding.param, to: undefined });
  const filter = now ?? (member && fit.find((f) => isAbout(f, member))) ?? fit.find((f) => !lastDays(filters).has(f.value));
  const offered = cubeBindableOpsFor(member?.type, Boolean(member?.measure)).map((o) => o.value);
  const natural = kindOfMember(member) === "date" && filter?.to ? "between" : member?.measure ? "greater_than" : offered.includes(DEFAULT_BINDING_OPERATOR) ? DEFAULT_BINDING_OPERATOR : offered[0];
  const operator = binding.operator && offered.includes(binding.operator) ? binding.operator : natural;
  const upper = fit.some((f) => f.value === binding.paramTo) ? binding.paramTo : filter?.to ?? fit.find((f) => f.value !== filter?.value)?.value ?? filter?.value ?? "";
  return { ...binding, param: filter?.value ?? "", operator, paramTo: bindingTakesTwoEnds(operator) ? upper : undefined };
}

/** The binding with another filter: a period picked for a date brings its last day along. */
export function bindingWithFilter(binding: CubeParamBinding, param: string, members: CubeBindableMember[], filters: Bindable[]): CubeParamBinding {
  const lastDay = filters.find((f) => f.value === param)?.to;
  const isPeriod = lastDay && ["between", "equals", undefined].includes(binding.operator);
  return fittingBinding({ ...binding, param, ...(isPeriod ? { operator: "between", paramTo: lastDay } : {}) }, members, filters);
}

/** The fields a filter can narrow: each has one it can be compared with. */
export const membersThatFit = (members: CubeBindableMember[], filters: Bindable[]) => members.filter((m) => filtersFor(m, filters).length > 0);

/** What the next binding starts with: the first filter that narrows nothing yet, and the field it is about; a number is about a total before a key. */
export function nextBinding(bound: CubeParamBinding[], members: CubeBindableMember[], filters: Bindable[]): CubeParamBinding {
  const taken = new Set([...bound.flatMap((b) => [b.param, b.paramTo]), ...lastDays(filters)]);
  const free = filters.filter((f) => !taken.has(f.value)), fields = (filter: Bindable) => members.filter((m) => filtersFor(m, [filter]).length > 0);
  const filter = [...free, ...filters].find((f) => fields(f).length > 0);
  const member = filter && (fields(filter).find((m) => isAbout(filter, m)) ?? fields(filter).find((m) => m.measure) ?? fields(filter)[0]);
  return fittingBinding({ member: member?.name ?? "", param: filter?.value ?? "" }, members, filters);
}

/**
 * The author's bindings as the filters the generator writes `${country}` from.
 *
 * The value is the parameter's name, not a value: nobody has answered anything on the canvas, and
 * `CubeSqlGenerator` leaves such a name standing exactly as it leaves a cube's own `${dp_...}`
 * standing. So the SQL the canvas freezes is already the export form the published dashboard
 * binds at run time.
 *
 * A half-written binding is not a filter: one with no parameter, no member, or an operator that
 * has no cube form contributes nothing rather than a filter the cube would refuse.
 *
 * A parameter declared as a `date` is the whole day it names, as it is for a table
 * (`dayParamCondition` in `sql-builder.ts`): "up to 31 January" includes that afternoon.
 */
export function bindingsAsFilters(bindings: CubeParamBinding[] | undefined, paramTypes?: Record<string, string>): CubeSelection["filters"] {
  const filters: CubeSelection["filters"] = [];
  for (const binding of bindings ?? []) {
    const param = String(binding?.param ?? "").trim();
    const member = String(binding?.member ?? "").trim();
    if (!param || !member) continue;
    const chip = String(binding?.operator ?? DEFAULT_BINDING_OPERATOR);
    const operator = cubeQueryOperator(chip);
    if (!operator) continue;
    if (bindingTakesTwoEnds(chip)) {
      // Two parameters, one per end, as the table chip binds a date range (F8). One end missing
      // is a half-written binding, and a half-written binding is not a filter.
      const paramTo = String(binding?.paramTo ?? "").trim();
      if (!paramTo) continue;
      const to = paramRefOf(paramTo);
      if (isDayParam(to, paramTypes)) {
        filters.push({ member, operator: "gte", values: [paramRefOf(param)] }, { member, operator: "lt", values: [nextDayRef(to)] });
      } else filters.push({ member, operator, values: [paramRefOf(param), to] });
      continue;
    }
    const value = paramRefOf(param);
    const isDay = isDayParam(value, paramTypes);
    if (isDay && operator === "equals") filters.push({ member, operator: "gte", values: [value] }, { member, operator: "lt", values: [nextDayRef(value)] });
    else if (isDay && operator === "gt") filters.push({ member, operator: "gte", values: [nextDayRef(value)] });
    else if (isDay && operator === "lte") filters.push({ member, operator: "lt", values: [nextDayRef(value)] });
    else filters.push({ member, operator, values: [value] });
  }
  return filters;
}

/**
 * The selection the cube SQL endpoint is asked with: the question the tree asks, and the author's bindings
 * after it. The bindings are kept apart on the widget (`paramBindings`) and only joined here, so
 * reopening the widget puts the author's own chips back into the tree and no parameter name ever
 * appears there as if a viewer had typed it.
 *
 * Returns the selection itself when there is nothing to add, so the ordinary widget generates the
 * SQL it always did.
 */
export function selectionWithBindings(
  selection: CubeSelection,
  bindings?: CubeParamBinding[],
  paramTypes?: Record<string, string>,
): CubeSelection {
  const asFilters = bindingsAsFilters(bindings ?? selection.paramBindings, paramTypes);
  if (!asFilters.length) return selection;
  return { ...selection, filters: [...(selection.filters ?? []), ...asFilters] };
}

/** Whether the SQL of a cube still reads its dates as the dashboard's filters are declared now: a Date is a whole day, a Date and time a moment. */
export function readsDaysAsDeclared(sql: string, bindings: CubeParamBinding[] | undefined, paramTypes: Record<string, string>): boolean {
  const asked = JSON.stringify(bindingsAsFilters(bindings, paramTypes));
  const names = (bindings ?? []).flatMap((b) => [b.param, b.paramTo]).filter((name): name is string => Boolean(name));
  return names.every((name) => { const day = nextDayRef(paramRefOf(name)); return sql.includes(day) === asked.includes(day); });
}

/** The cube of a parsed file: the unnamed one is the file itself, a named one sits under
 *  `namedOptions`. The same rule `<rb-cube-renderer>` reads a file by, so a widget and the tree
 *  beside it never disagree about which cube they are looking at. */
export function cubeInFile(config: unknown, cubeName: string): Record<string, unknown> | null {
  const file = config as Record<string, unknown> | null;
  if (!file) return null;
  if (!cubeName) return file;
  const named = file.namedOptions as Record<string, Record<string, unknown>> | undefined;
  return named?.[cubeName] ?? file;
}

/** What a measure's declared `format` means to the widget that shows it: the same word, and for money the cube's currency, if it says one. */
function settingsOfFormat(format: string, currency: string | undefined): ColumnSettings | null {
  if (format === "currency") return { format, ...(currency ? { currency } : {}) };
  return format === "percent" || format === "number" ? { format } : null;
}

/** The name of the column a dimension is answered in: `OrderDate.month` is asked for and `OrderDate` comes back. */
const columnOf = (dimension: string) => dimension.split(".")[0];

/**
 * What the cube says of the fields that are picked, as the widget's own column settings (W4.2): the label a person
 * ticked in the tree is what the column is called, and a measure the model says is money is written as money,
 * without the author setting anything.
 *
 * It only ever seeds — a column the author has already settled keeps their setting, and one
 * the cube says nothing about is left to the auto-picker. Returns the new map, or `null` when
 * there is nothing to add, so a caller writes to the store only when something changed.
 */
export function seedCubeColumnSettings(
  config: unknown,
  cubeName: string,
  selection: Pick<CubeSelection, "dimensions" | "measures">,
  existing: ColumnSettingsMap | undefined,
): ColumnSettingsMap | null {
  const cube = cubeInFile(config, cubeName);
  if (!cube) return null;
  type Member = { name?: string; label?: string; format?: string };
  const said = (members: unknown, name: string) => ((members as Member[] | undefined) ?? []).find((m) => m?.name === name);
  const currency = (cube.currency as string | undefined) || undefined;
  const out: ColumnSettingsMap = { ...(existing ?? {}) };
  let added = false;
  const seed = (name: string, member: Member | undefined, how: ColumnSettings | null) => {
    if (out[name]) return;
    const label = String(member?.label ?? "").trim();
    const settings: ColumnSettings = { ...(label && label !== nameForReader(name) ? { columnTitle: label } : {}), ...how };
    if (Object.keys(settings).length === 0) return;
    out[name] = settings;
    added = true;
  };
  for (const name of selection.dimensions.map(columnOf)) seed(name, said(cube.dimensions, name), null);
  for (const name of selection.measures) {
    const measure = said(cube.measures, name);
    seed(name, measure, settingsOfFormat(String(measure?.format ?? ""), currency));
  }
  return added ? out : null;
}
