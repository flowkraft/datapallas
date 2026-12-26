// ═══════════════════════════════════════════════════════════════════════════════
// recipe.ts
// What a person does in the Canvas to build one of the Dashboard Demos: the words of it.
//
// A RECIPE IS DATA
//
// `{id, steps}` and nothing else: no Playwright call, no selector. Each step is one thing a person means to do ("the orders table",
// "the sum of the totals per month", "a line, in euros"), and `recipe-runner.ts` is the only place that knows which controls do it. So the
// same recipe is run by `canvas-dashboard-demos.spec.ts`, photographed step by step for the "How it was built" pages (`step-words.ts`,
// `build-shots.ts`), and compared with the canvas that ships (`canvas-parity.ts`).
//
// A WIDGET IS A RUN OF STEPS, IN THE ORDER A PERSON TAKES THEM
//
// 1. Something is put on the canvas: a table, a cube, a query of one's own, a text (`pickTable`, `pickCube`, `startQuery`, `addElement`), or a tile
//    that is there already once more (`duplicate`), where the new one asks nearly the same.
// 2. It is asked: by clicks, or in SQL or a script where the question is more than clicks can say.
// 3. It gets its look, on the Display tab. What the Canvas has picked well from the data by itself is not said again.
// 4. It gets its place, before the next one is added.
//
// Every step after the first is about the widget the last one put there, as the panel on the right is.
//
// WHAT COMES BY ITSELF IS NOT SAID
//
// A widget follows the filters of the dashboard made from the columns it reads, on a table and on a cube, and writes its amounts in the dashboard's currency: a
// recipe names a condition or a currency only where a person has to do something about it.
// ═══════════════════════════════════════════════════════════════════════════════

import type { DashboardFilter } from '../dashboard-filters-helper';
import type { CubeQuestion, DatePart, Reading } from '../explore-data-test-helper';
import type { GridPos } from '../widget-place-helper';
import type {
  ChartSettings, DashboardValues, GaugeSettings, MapSettings, NumberFormat, PivotSettings, ProgressSettings, SankeySettings, TableSettings, TrendSettings, ValueSettings,
} from '../widget-settings-helper';

/** One filter of a question, in the words of the Filter step. */
export interface VisualFilter {
  /** A column of the table, or one of a table it is linked with: `customer.segment`. So wherever a question picks a column. */
  column: string;
  operator: string;
  /** A value, or `${name}` for the one a filter of the dashboard has. */
  value?: string;
  /** The upper end of a `between`. */
  valueTo?: string;
  /** Another column of the same row, instead of a value: the stock below the level it is ordered again at. */
  than?: string;
  /** It counts only while this switch of the dashboard is on, or while it is off. */
  onlyWhile?: { filter: string; is: 'on' | 'off' };
}

/** One number that is asked for: of a column (`*` counts the rows), or how many rows in a hundred meet a condition. */
export type VisualAggregate = {
  /** Shown as its share of the whole, a running total, … instead of itself. */
  as?: Exclude<Reading, 'plain'>;
  /** Which groups stay: those where this number is over 150, say. */
  only?: { is: '>' | '>=' | '<' | '<=' | '='; than: string };
} & (
  | { aggregation: 'COUNT' | 'COUNT DISTINCT' | 'SUM' | 'AVG' | 'MIN' | 'MAX'; field: string }
  | { aggregation: 'PERCENT'; where: Pick<VisualFilter, 'column' | 'operator' | 'value' | 'than'> }
);

export interface VisualSort { column: string; direction: 'ASC' | 'DESC' }

/**
 * A column that is worked out from the others: with a formula, `IF(purchased, 1, 0)`, or as one step picked from lists, a price times a quantity. In a
 * formula a column of a linked table stands in braces, `qty * {product.unit_cost}`: it is picked, not typed.
 */
export type VisualComputed = { name: string } & ({ formula: string } | { left: string; by: '+' | '-' | '*' | '/'; right: string });

/** A question made by clicks on a table, or what is changed of the one a duplicated tile asks. */
export interface VisualQuestion {
  computed?: VisualComputed[];
  /** The conditions a person adds. Those on the dashboard's filters made from a column of the table are there already. */
  filters?: VisualFilter[];
  /** The columns whose condition is taken away again: what is overdue is overdue, whatever status the dashboard shows. */
  without?: string[];
  /** A row has to pass any one of the filters, not every one. */
  matchAny?: boolean;
  summarize?: VisualAggregate[];
  /** Columns, and dates by one of their parts; the same date may stand there twice, by two of them. */
  groupBy?: Array<string | { column: string; by: DatePart }>;
  sort?: VisualSort[];
  /** So many rows, or as many as a filter of the dashboard says: `${topN}`. */
  limit?: number | string;
  /** The only columns a list of rows shows, in their order. */
  columns?: string[];
}

/** A question asked of a cube. */
export interface CubeAsk extends CubeQuestion {
  /** The fields that follow a filter of the dashboard no field of the cube is the column of: a person says which. */
  follows?: Array<{ member: string; operator: string; filter: string; filterTo?: string }>;
  /** The fields that no longer follow the filter made from their column. */
  without?: string[];
}

/** The words over a widget. */
interface Heading { title?: string; subtitle?: string }

/** What a table or a record says about one of its columns. */
export type ColumnLook = { title?: string } & NumberFormat;

/** How a widget looks, in the words of its Display tab. */
export type Look =
  | { widget: 'value'; config: Heading & ValueSettings }
  | { widget: 'trend'; config: Heading & TrendSettings }
  | { widget: 'gauge'; config: Heading & GaugeSettings }
  | { widget: 'progress'; config: Heading & ProgressSettings }
  | { widget: 'chart'; config: Heading & ChartSettings }
  | { widget: 'pivot'; config: Heading & PivotSettings }
  | { widget: 'map'; config: Heading & MapSettings }
  | { widget: 'sankey'; config: Heading & SankeySettings }
  | { widget: 'tabulator'; config: Heading & TableSettings & { hide?: string[]; columns?: Record<string, ColumnLook> } }
  | { widget: 'detail'; config: Heading & { columns?: Record<string, ColumnLook> } };

export type Step =
  /** Behind the gear: what is said once for all widgets, as the currency. */
  | { kind: 'settings'; settings: DashboardValues }
  /** The filters of the dashboard, each made from a column. */
  | { kind: 'filters'; filters: DashboardFilter[] }
  /** A text or a line that separates, from the UI Elements. */
  | { kind: 'addElement'; element: 'text' | 'divider'; key: string; text?: string }
  /** A table from the list on the left: a new widget with its rows. */
  | { kind: 'pickTable'; key: string; table: string }
  /** A cube from the same list. */
  | { kind: 'pickCube'; key: string; cubeId: string }
  /** "Custom widget": a new widget without a table, for a question no table alone can answer. */
  | { kind: 'startQuery'; key: string }
  /** The tile with this title once more, to change what is different in the new one. */
  | { kind: 'duplicate'; key: string; of: string }
  /** The question by clicks, on the Data tab. */
  | { kind: 'visualQuery'; query: VisualQuestion }
  | { kind: 'cubeFields'; cube: CubeAsk }
  /** "Viewers pick the fields": the cube itself stands on the dashboard, and opens with what is ticked now. */
  | { kind: 'viewersPick' }
  /** The question in one's own words, in Finetune. */
  | { kind: 'sql'; sql: string }
  | { kind: 'script'; script: string }
  /**
   * A short look at the other side, where nothing is changed: at the SQL the clicks have become, or at what the clicks make of the SQL.
   * `sees` is what stands there.
   */
  | { kind: 'look'; at: 'finetune' | 'visual'; sees: string[] }
  /** Another way to show it than the one the Canvas picked. */
  | { kind: 'visualizeAs'; widget: Look['widget'] }
  | ({ kind: 'displayConfig'; code?: string } & Look)
  | { kind: 'place'; grid: GridPos }
  /** Publish, and read the report id back. */
  | { kind: 'publish' };

export interface Recipe {
  /** The demo's id, `dd-sales-overview`. */
  id: string;
  /** Its number in the Gallery, where it has a card there. */
  nn?: number;
  /** The canvas' name. */
  title: string;
  steps: Step[];
}
