/**
 * The columns of a table, as Tabulator takes them: the ones its author listed, or one for each field of the rows, in the
 * order they said and without the ones they hid. Each is headed for a reader, its cells are written as its settings say and,
 * for all they leave out, as what the column holds (cell-format.ts), its numbers are highlighted and its total stands under it.
 *
 * Tabulator never sees the words of a column that are not its own (`format`, `highlight`, `total`, ...): they are turned into
 * Tabulator here, for the Canvas and for the published page.
 */
import { cellFormatOf, evenDecimals, hasTotal, inCurrency, isWrittenAsNumber, writeCell, type CellFormat } from './cell-format.ts';
import { nameForReader } from './column-titles.ts';
import { inDashboard, numberIn, type DashboardNumbers } from './number-format.ts';

type Row = Record<string, unknown>;
export type Column = Record<string, any>;

/** What is said of the columns of a table. */
export interface SaidOfColumns {
  /** The columns, one by one; without them there is one for each field of the rows. */
  columns?: Column[];
  /** Tabulator's `autoColumnsDefinitions`: what is said of a few of those, listed, keyed by field, or a function that makes them. */
  definitions?: unknown;
  hiddenColumns?: string[];
  /** The columns that come first, in this order; the others follow in their own. */
  columnOrder?: string[];
  /** A row under the others with the total of each column that adds up. */
  totals?: boolean;
  /** The currency of its money that names none. */
  currency?: string;
  /** What the dashboard says for all its numbers. */
  dashboard?: DashboardNumbers;
}

export type HighlightKind = 'scale' | 'bars' | 'above' | 'below';
/** A color scale, a bar in each cell, or a color for the numbers above or below `value`, their average when it is not said. */
export interface Highlight { kind: HighlightKind; value?: number; color?: string }

export interface TableColumns {
  columns: Column[];
  /** The highlighted columns, by field. */
  highlights: Map<string, Highlight>;
}

/** Tabulator's three ways to say what a list holds. */
const LISTED_BY = ['values', 'valuesURL', 'valuesLookup'];
const CELL_SETTINGS = ['format', 'currency', 'decimals', 'compact', 'prefix', 'suffix', 'dateUnit'] as const;

// ── Which columns, and in which order ───────────────────────────────────────

function columnsSaid({ columns, definitions }: SaidOfColumns, first: Row | undefined): Column[] {
  if (columns?.length) return columns;
  const made: Column[] = Object.keys(first ?? {}).map((field) => ({ field, title: nameForReader(field) }));
  if (typeof definitions === 'function') return definitions(made) ?? made;
  const said: Record<string, Column> = Array.isArray(definitions)
    ? Object.fromEntries(definitions.map((d: Column) => [d?.field, d])) : (definitions as Record<string, Column> | undefined) ?? {};
  return made.map((column) => ({ ...column, ...said[column.field] }));
}

function shown(columns: Column[], hidden: Set<string>): Column[] {
  return columns
    .filter((c) => !hidden.has(c.field))
    .map((c) => (Array.isArray(c.columns) ? { ...c, columns: shown(c.columns, hidden) } : c))
    .filter((c) => !Array.isArray(c.columns) || c.columns.length > 0);
}

function inOrder(columns: Column[], order: string[]): Column[] {
  const place = (c: Column) => (order.includes(c.field) ? order.indexOf(c.field) : order.length);
  return columns.slice().sort((a, b) => place(a) - place(b));
}

// ── One column ──────────────────────────────────────────────────────────────

/** The rows are asked for when a cell is drawn, as a table outlives the rows it was made with. */
function tabulatorColumn(column: Column, rows: () => Row[], { totals, currency, dashboard = {} }: SaidOfColumns, highlights: Map<string, Highlight>): Column {
  if (Array.isArray(column.columns)) {
    return { ...column, columns: column.columns.map((c: Column) => tabulatorColumn(c, rows, { totals, currency, dashboard }, highlights)) };
  }
  const { highlight, total, ...out } = column;
  const said: CellFormat = {};
  for (const key of CELL_SETTINGS) {
    if (out[key] !== undefined) (said as Column)[key] = out[key];
    delete out[key];
  }
  const { field } = out;
  if (typeof field !== 'string' || !field) return out;
  out.title ??= nameForReader(field);
  if (isHighlight(highlight)) highlights.set(field, highlight);

  const formatOf = (values: unknown[]) => evenDecimals(inDashboard(inCurrency(cellFormatOf(field, values, said, out.title), currency), field, values, dashboard), values);
  let read: Row[] | undefined;
  let how: CellFormat = {};
  const formatIn = (all: Row[]): CellFormat => {
    if (all !== read) [read, how] = [all, formatOf(all.map((row) => row?.[field]))];
    return how;
  };
  // A table that asks for its rows page by page has none to read a format off but the cell itself.
  const write = (cell: { getValue: () => unknown }) =>
    writeCell(cell.getValue(), rows().length > 0 ? formatIn(rows()) : formatOf([cell.getValue()]), field);

  const held = rows().map((row) => row?.[field]).filter((v) => v !== null && v !== undefined && v !== '');
  if (out.sorter === undefined && held.length > 0) {
    out.sorter = sorterOf(held);
    out.sorterParams ??= { alignEmptyValues: 'bottom' };
    if (out.sorter === 'number') out.headerSortStartingDir ??= 'desc'; // the largest is what a first click looks for
  }
  if (out.formatter === undefined) {
    out.formatter = write;
    // Tabulator finds the editor of a column by the name of its formatter, and this one has none.
    if (out.editor === true) out.editor = 'input';
    if (isWrittenAsNumber(formatIn(rows()), held[0])) {
      out.hozAlign ??= 'right';
      out.headerHozAlign ??= out.hozAlign;
    }
  }
  if (totals && out.bottomCalc === undefined && total !== 'none' && (total || hasTotal(field, formatIn(rows())))) {
    out.bottomCalc = total === 'avg' ? averageOf : sumOf;
  }
  if (out.bottomCalc) out.bottomCalcFormatter ??= write;
  // A list to filter by that is not told its values has the column's own.
  if (out.headerFilter === 'list' && !LISTED_BY.some((word) => word in (out.headerFilterParams ?? {}))) {
    out.headerFilterParams = { valuesLookup: true, clearable: true, ...out.headerFilterParams };
  }
  return out;
}

/** Empty cells stand last, whichever way a column is sorted: Tabulator, left to itself, reads the kind off the first row. */
function sorterOf(held: unknown[]): string {
  if (held.every((v) => typeof v === 'boolean')) return 'boolean';
  if (held.every((v) => numberIn(v) !== null)) return 'number';
  return held.every((v) => /^([a-z]+[0-9]+|[0-9]+[a-z]+)$/i.test(String(v))) ? 'alphanum' : 'string';
}

// ── Its total ───────────────────────────────────────────────────────────────

function numbersIn(values: unknown[]): number[] {
  return values.map(numberIn).filter((n): n is number => n !== null);
}

export function sumOf(values: unknown[]): number | '' {
  const all = numbersIn(values);
  return all.length > 0 ? Math.round(all.reduce((a, b) => a + b, 0) * 1e6) / 1e6 : '';
}

export function averageOf(values: unknown[]): number | '' {
  const sum = sumOf(values);
  return sum === '' ? '' : Math.round((sum / numbersIn(values).length) * 1e6) / 1e6;
}

/** The word in front of the totals, in the first column, when that has none of its own. */
function withTotalNamed(columns: Column[]): Column[] {
  const at = columns.findIndex((c) => c.visible !== false);
  const sums = columns.flatMap((c) => c.columns ?? [c]).filter((c) => c.bottomCalc);
  if (at < 0 || sums.length === 0 || columns[at].columns || columns[at].bottomCalc) return columns;
  const word = sums.every((c) => c.bottomCalc === averageOf) ? 'Average' : 'Total';
  return columns.map((c, i) => (i === at ? { ...c, bottomCalc: () => word, bottomCalcFormatter: 'plaintext' } : c));
}

// ── Its highlight ───────────────────────────────────────────────────────────

export const HIGHLIGHT_COLORS: Record<string, [number, number, number]> = {
  red: [220, 38, 38],
  green: [22, 163, 74],
  amber: [217, 119, 6],
  blue: [80, 158, 227],
};

function isHighlight(h: Highlight | undefined): h is Highlight {
  if (h?.kind === 'scale' || h?.kind === 'bars') return true;
  return (h?.kind === 'above' || h?.kind === 'below') && Number.isFinite(h.value ?? 0);
}

/** The numbers of a column a highlight compares a cell with. */
interface Range { min: number; max: number; average: number }

/** The background of one cell. */
export function highlightStyle(h: Highlight, value: number, range: Range): string {
  const isLimit = h.kind === 'above' || h.kind === 'below';
  const rgb = (HIGHLIGHT_COLORS[h.color ?? ''] ?? HIGHLIGHT_COLORS[isLimit ? 'red' : 'blue']).join(', ');
  const limit = h.value ?? range.average;
  if (isLimit) return (h.kind === 'above' ? value > limit : value < limit) ? `rgba(${rgb}, 0.25)` : '';
  if (h.kind === 'scale') {
    const share = range.max > range.min ? (value - range.min) / (range.max - range.min) : 1;
    return `rgba(${rgb}, ${(0.08 + 0.57 * share).toFixed(2)})`;
  }
  // Bars grow from zero, or from the smallest value when every value is below it.
  const from = Math.min(0, range.min);
  const span = range.max - from;
  const percent = span > 0 ? Math.round(((value - from) / span) * 100) : 100;
  return `linear-gradient(90deg, rgba(${rgb}, 0.35) ${percent}%, transparent ${percent}%)`;
}

/** Colors the highlighted cells of a row, beside what the author's own row formatter does. */
export function highlighter(highlights: () => Map<string, Highlight>, rows: () => Row[], own?: (row: any) => void): (row: any) => void {
  let [read, of]: [Row[] | undefined, Map<string, Highlight> | undefined] = [undefined, undefined];
  const ranges = new Map<string, Range>();
  return (row) => {
    own?.(row);
    // The totals are drawn through the same formatter: a sum is no value to color.
    if (row.getElement().classList.contains('tabulator-calcs')) return;
    if (read !== rows() || of !== highlights()) {
      [read, of] = [rows(), highlights()];
      ranges.clear();
      for (const field of of.keys()) {
        const all = numbersIn(read.map((r) => r?.[field]));
        const ends = all.reduce(({ min, max }, n) => ({ min: Math.min(min, n), max: Math.max(max, n) }), { min: Infinity, max: -Infinity });
        ranges.set(field, { ...ends, average: Number(averageOf(all)) });
      }
    }
    for (const [field, highlight] of of!) {
      const cell = row.getCell(field);
      const el = cell && cell.getElement();
      if (!el) continue;
      const n = numberIn(cell.getValue());
      el.style.background = n === null ? '' : highlightStyle(highlight, n, ranges.get(field)!);
      if (el.style.background) el.setAttribute('data-rb-highlight', highlight.kind);
      else el.removeAttribute('data-rb-highlight');
    }
  };
}

// ── All of them ─────────────────────────────────────────────────────────────

export function tableColumns(said: SaidOfColumns, rows: () => Row[]): TableColumns {
  const highlights = new Map<string, Highlight>();
  const columns = inOrder(shown(columnsSaid(said, rows()[0]), new Set(said.hiddenColumns ?? [])), said.columnOrder ?? [])
    .map((column) => tabulatorColumn(column, rows, said, highlights));
  return { columns: said.totals ? withTotalNamed(columns) : columns, highlights };
}
