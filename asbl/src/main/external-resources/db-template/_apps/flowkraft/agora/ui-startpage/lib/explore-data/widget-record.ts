// What becomes of a widget when its data arrives, when a person picks another type, asks another question or changes a setting:
// its columns, its type and the settings in force (`widget-settings.ts`), always together. The canvas store writes the widget
// these functions return, and nothing else decides any of it.
import type { DataSource, VisualQuery, Widget, WidgetDisplayConfig, WidgetType } from "@/lib/stores/canvas-store";
import type { DashboardNumbers } from "./number-format";
import { tableKey } from "./table-ref";
import type { QueryResult, TableSchema } from "./types";
import { bestType } from "./smart-defaults";
import { placeInRow, placeOfNew } from "./tile-places";
import { factsOf, isAggregated, questionOf, readTable, readWidgetData, visualQueryOf } from "./widget-data";
import {
  changesOwnSettings, chosen, columnsNotInData, drawsData, isPickedFromData, isTile, ownSettings, settingsForType, settle, withoutColumns, withoutPicks, withPersonsChanges,
} from "./widget-settings";

const TYPE = "type";
/** The settings of a new widget nobody said the type of: it becomes the one that suits its data best with every answer, until a
 *  person picks one. A widget without this mark is what it was made as, whoever made it. */
export const TYPE_FROM_DATA: WidgetDisplayConfig = { [`_auto_${TYPE}`]: true };

const GRID_COLUMNS = 12;

/** The size each type starts with, in the cells of the canvas. */
export const WIDGET_SIZES: Record<WidgetType, { w: number; h: number }> = {
  chart: { w: 6, h: 4 },
  tabulator: { w: 12, h: 4 },
  pivot: { w: 12, h: 5 },
  value: { w: 3, h: 2 },
  map: { w: 6, h: 4 },
  sankey: { w: 8, h: 5 },
  gauge: { w: 3, h: 3 },
  trend: { w: 3, h: 2 },
  progress: { w: 4, h: 2 },
  detail: { w: 4, h: 4 },
  // A heading over what follows it, or a line of explanation.
  text: { w: 12, h: 1 },
  divider: { w: 12, h: 1 },
  iframe: { w: 6, h: 4 },
  html: { w: 6, h: 4 },
  "slicer": { w: 3, h: 4 },
};

/** Where a new widget of this type stands: beside the widget made before it while there is room, else below the others. A chart does not
 *  squeeze in next to a single number; a heading, a slicer or a web page stands for itself. */
export function placeFor(type: WidgetType, others: readonly Widget[]): Widget["gridPosition"] {
  const last = others[others.length - 1];
  const isPair = last && drawsData(type) && drawsData(last.type) && (isTile(type) || !isTile(last.type));
  return placeOfNew(WIDGET_SIZES[type], others.map((w) => w.gridPosition), GRID_COLUMNS, isPair ? last.gridPosition : undefined);
}

/** The widgets of a saved canvas as the Canvas can open them. An agent, or somebody who writes a canvas by hand, may name a type that does
 *  not exist, or leave a part out: its data says then how it is drawn, and a person can pick another type. One such widget must not keep
 *  a whole canvas from opening. */
export function opened(saved: readonly (Partial<Widget> & Pick<Widget, "id">)[]): Widget[] {
  const widgets: Widget[] = [];
  for (const one of saved) {
    const isKnown = one.type !== undefined && WIDGET_SIZES[one.type] !== undefined;
    const type = isKnown ? one.type! : "tabulator";
    widgets.push(isKnown && one.gridPosition && one.displayConfig ? one as Widget : {
      dataSource: null, columns: null, shape: null, ...one, type,
      gridPosition: one.gridPosition ?? placeFor(type, widgets), displayConfig: { ...one.displayConfig, ...(isKnown ? {} : TYPE_FROM_DATA) },
    });
  }
  return widgets;
}

/** A widget that became another type. The one made last takes the place a new one of that type has, for as long as nobody gave it a place
 *  or a size of its own. Any other stays in its row. */
export function inItsPlace(widgets: readonly Widget[], before: Widget, after: Widget): Widget {
  if (before.type === after.type) return after;
  const others = widgets.filter((other) => other.id !== before.id), put = placeFor(before.type, others), { x, y, w, h } = before.gridPosition;
  const isWherePut = widgets[widgets.length - 1]?.id === before.id && x === put.x && y === put.y && w === put.w && h === put.h;
  if (isWherePut) return { ...after, gridPosition: placeFor(after.type, others) };
  const { w: wide, h: high } = after.gridPosition;
  return wide === w && high === h ? after : { ...after, gridPosition: placeInRow(before.gridPosition, { w: wide, h: high }, others.map((other) => other.gridPosition), GRID_COLUMNS) };
}

/** What a widget had as another type, for the day a person goes back to it. */
const FORMER = new Map<string, Partial<Record<WidgetType, WidgetDisplayConfig>>>();

/** The widget as another type. One that has the size its type starts with takes the size the new one starts with; a size a
 *  person chose stays. */
function ofType(widget: Widget, type: WidgetType): Widget {
  if (widget.type === type) return widget;
  const former = FORMER.get(widget.id) ?? {};
  FORMER.set(widget.id, { ...former, [widget.type]: ownSettings(widget.type, widget.displayConfig) });
  const had = former[type] ?? {};
  const stillFits = columnsNotInData(type, had, widget.columns).length === 0;
  const { w, h } = WIDGET_SIZES[widget.type];
  const { gridPosition } = widget;
  const size = WIDGET_SIZES[type];
  const { code: _ofTheOther, ...bare } = widget;
  return {
    ...bare,
    type,
    gridPosition: gridPosition.w === w && gridPosition.h === h
      ? { ...gridPosition, ...size, x: Math.min(gridPosition.x, GRID_COLUMNS - size.w) } : gridPosition,
    displayConfig: settingsForType(type, widget.displayConfig, stillFits ? had : withoutColumns(had)),
  };
}

/** What stood in the code view and was not right yet makes room for what the person does by a click, and can be brought back. */
const withCodeAside = (widget: Widget): Widget => (widget.code?.draft?.trim() ? { ...widget, code: { kept: widget.code.draft } } : widget);

const unlessSame = <T,>(before: T, now: T): T => (JSON.stringify(before) === JSON.stringify(now) ? before : now);

/** The widget as its data makes it: its columns, the type that suits them best while the data picks it, and the settings
 *  in force (`widget-settings.ts`). `dashboard`: how the whole dashboard writes its numbers. */
export function settled(widget: Widget, result: QueryResult | null, table: TableSchema | null, dashboard?: DashboardNumbers): Widget {
  // A slicer offers the columns of its table; the other types draw the answer to a question, and so does a slicer with its own SQL.
  const data = widget.type === "slicer" && table ? readTable(table) : readWidgetData(result, questionOf(widget), table);
  let next: Widget = data
    ? { ...widget, columns: unlessSame(widget.columns, data.columns), shape: unlessSame(widget.shape, data.shape) }
    : widget;
  const facts = factsOf(next, result);
  if (!facts) return next;
  if (result?.data?.length && isPickedFromData(next.displayConfig, TYPE) && drawsData(next.type)) {
    next = ofType(next, bestType(facts));
  }
  return { ...next, displayConfig: settle(next.type, next.displayConfig, facts, widget.columns, dashboard) };
}

/** The widget with the first answer to a text a person wrote. No row says which columns that text has: the ones of the answer before it are
 *  not its columns. A slicer lists those of its table. */
export function answered(widget: Widget, result: QueryResult): Widget {
  if (result.data.length > 0 || widget.type === "slicer") return widget;
  return { ...widget, columns: null, shape: null, displayConfig: withoutPicks(widget.displayConfig) };
}

/** True when a widget asks another table or cube than before, or its first one. A person's own SQL about the same table, and clicks on
 *  the answer of that SQL, are the same data asked otherwise. */
function asksAnother(before: DataSource | null, after: DataSource): boolean {
  const now = visualQueryOf(after);
  if (!now) return false;
  if (!before) return true;
  const source = (q: VisualQuery) => [q.kind ?? "table", q.table, q.tableSchema, q.cubeId, q.cubeName].join("\u0000");
  // Beside SQL or a script: the last question by clicks.
  if (before.visualQuery && source(before.visualQuery) === source(now)) return false;
  return before.mode === "visual" || !(now.from || before.tables?.includes(tableKey(now.table, now.tableSchema)));
}

/** A person picks how the widget shows its data: it is that type from now on, whatever the data does. */
export function pickedType(widget: Widget, type: WidgetType, result: QueryResult | null, table: TableSchema | null, dashboard?: DashboardNumbers): Widget {
  const picked = ofType(widget, type);
  return settled({ ...picked, displayConfig: chosen(picked.displayConfig, TYPE) }, result, table, dashboard);
}

/** The widget with another question. One that asks another table takes the column picks away with it, and nothing is known of
 *  its data until its rows arrive (`isAnother`). */
export function asked(widget: Widget, dataSource: DataSource, tableOf: (ds: DataSource) => TableSchema | null): { widget: Widget; isAnother: boolean } {
  if (!asksAnother(widget.dataSource, dataSource)) {
    // The columns of a slicer are known without asking.
    const same = { ...widget, dataSource };
    return { widget: widget.type === "slicer" && dataSource.mode === "visual" ? settled(same, null, tableOf(dataSource)) : same, isAnother: false };
  }
  forgetFormer(widget.id);
  const bare = { ...withCodeAside(widget), dataSource, columns: null, shape: null, displayConfig: withoutColumns(widget.displayConfig) };
  return { widget: settled(bare, null, tableOf(dataSource)), isAnother: true };
}

/** The widget with the settings as a person changed them: what changed is theirs from now on, the rest follows the data. */
export function setByPerson(widget: Widget, config: WidgetDisplayConfig, result: QueryResult | null, dashboard?: DashboardNumbers): Widget {
  const own = withPersonsChanges(widget.displayConfig, config);
  const isInCode = JSON.stringify(widget.displayConfig.dslConfig) !== JSON.stringify(config.dslConfig);
  // Who sets up how something is drawn has chosen what it is drawn as. The rows of a table, before any question is
  // asked of them, are only being looked at.
  const isTypeTheirs = changesOwnSettings(widget.type, widget.displayConfig, config) && isAggregated(visualQueryOf(widget.dataSource)) !== false;
  return { ...(isInCode ? withCodeAside(widget) : widget), displayConfig: settle(widget.type, isTypeTheirs ? chosen(own, TYPE) : own, factsOf(widget, result), null, dashboard) };
}

/** What a widget had as another type is not kept: of this widget, or of all. */
export function forgetFormer(id?: string): void {
  if (id === undefined) FORMER.clear();
  else FORMER.delete(id);
}
