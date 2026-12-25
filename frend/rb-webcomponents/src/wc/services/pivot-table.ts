/**
 * The table of a pivot: which values stand in it, how each is written, where a total is true, and its HTML.
 *
 * A pivot has rows, columns and values. Every value is computed by a `PivotData` of its own over the same rows, so each has
 * its own aggregation, its own format and its own colours; the first one says in which order the rows and columns stand.
 */

import { PivotData, aggregators as knownAggregators, aggregationLabel } from './pivot-data.ts';
import type { HeatmapMode, PivotDataProps } from './pivot-types.ts';
import { cellFormatOf, evenDecimals, formatOfCells, inCurrency, writeCell, writeCellText, writeName, type CellFormat } from '../../shared/cell-format.ts';
import { inDashboard, writeNumber, type DashboardNumbers } from '../../shared/number-format.ts';
import { dateLabelWriter } from '../../shared/chart-axes.ts';
import { nameForReader, titleOfSummary } from '../../shared/column-titles.ts';
import { NO_NAME, hasTrueTotal, isOnePerCell, keysOf, summaryOf, tooMuch } from '../../shared/pivot-fields.ts';
import { paintedCellStyle } from '../../shared/readable-text.ts';

export interface PivotTableAsk extends PivotDataProps {
  data: Record<string, unknown>[];
  /** How a field is written and what it is called, by its name; what is left out is read off its name and values. */
  columnFormats?: Record<string, CellFormat>;
  columnTitles?: Record<string, string>;
  /** The currency of money that names none. */
  currency?: string;
  /** What the dashboard says for all its numbers. */
  dashboard?: DashboardNumbers;
  /** The server worked the cells out: one row per cell, a count in `aggregated_value` or in the value's own column. */
  isWorkedOut?: boolean;
}

/** One value of the pivot, in every cell. */
export interface PivotValue {
  title: string;
  pivot: PivotData;
  write: (value: unknown) => string;
  hasTotal: boolean;
}

export interface PivotTable {
  rows: string[];
  cols: string[];
  rowKeys: unknown[][];
  colKeys: unknown[][];
  values: PivotValue[];
  /** The names of a row and of a column as HTML, by the level of their field. */
  rowNames: Array<(key: unknown) => string>;
  colNames: Array<(key: unknown) => string>;
  titleOf: (field: string) => string;
}

// ============================================================================
// What stands in it
// ============================================================================

/** These count or compare: what they come to is no amount of the field, and they write it their own way. */
const IN_THE_FIELDS_OWN_UNIT = new Set(['sum', 'average', 'median', 'minimum', 'maximum', 'first', 'last']);

/** The words a query has for the same, so that a value is called alike whoever summarized it. */
const SUMMARY_OF: Record<string, string> = { average: 'avg', median: 'median', minimum: 'min', maximum: 'max', countUnique: 'count distinct' };

export function pivotTableOf(ask: PivotTableAsk): PivotTable {
  const { data, rows = [], cols = [], columnTitles = {}, columnFormats = {} } = ask;
  const titleOf = (field: string) => columnTitles[field] || nameForReader(field);
  const values = valuesOf(ask, titleOf);
  const first = values[0].pivot;
  const [rowKeys, colKeys] = [first.getRowKeys(), first.getColKeys()];
  const namesOf = (fields: string[], keys: unknown[][]) =>
    fields.map((field, level) => nameWriter(field, keys.map((key) => key[level]), columnFormats[field], columnTitles[field]));
  return { rows, cols, rowKeys, colKeys, values, rowNames: namesOf(rows, rowKeys), colNames: namesOf(cols, colKeys), titleOf };
}

function valuesOf(ask: PivotTableAsk, titleOf: (field: string) => string): PivotValue[] {
  const { data, rows = [], cols = [], values = [], aggregation, isWorkedOut = false } = ask;
  const aggregators = ask.aggregators ?? knownAggregators;
  const isOne = isOnePerCell(data, [...rows, ...cols]);

  /** One value: the fields it is made of, and the word that makes it. */
  const value = (word: string, fields: string[], title: string, hasTotal: boolean): PivotValue => {
    // The server counted: what is left is to add its counts up.
    const isCounted = isWorkedOut && (word === 'count' || word === 'countUnique');
    const pivot = new PivotData({
      ...ask, aggregators,
      aggregation: isCounted ? 'integerSum' : word,
      values: isCounted ? [fields[0] ?? 'aggregated_value'] : fields,
    });
    return { title, pivot, hasTotal, write: numberWriter(ask, pivot, word, fields[0]) };
  };

  const asked = aggregation ? aggregators[aggregation]?.([])?.()?.numInputs ?? 0 : 1;
  // Nothing to add up, or a word that needs more than is there: the rows are counted, which is always true.
  if (values.length < asked) return [value('count', [], aggregationLabel('count'), true)];
  // A word that takes no field, or two of them, makes one number of all it is given.
  if (aggregation && asked !== 1) return [value(aggregation, values, aggregationLabel(aggregation), true)];
  return values.map((field) => {
    const held = data.map((record) => record[field]);
    const word = aggregation || summaryOf(field, held, isOne);
    // A cell of one row shows what that row says, and an amount is called after what it adds up.
    const isPlain = word === 'sum' || (isOne && !aggregation);
    const title = isPlain ? titleOf(field)
      : SUMMARY_OF[word] ? titleOfSummary(titleOf(field), SUMMARY_OF[word]) : `${aggregationLabel(word)} of ${titleOf(field)}`;
    return value(word, [field], title, aggregation ? true : hasTrueTotal(field, held, isOne));
  });
}

/** How the numbers of one value are written: all alike, as its field is written in a table. */
function numberWriter(ask: PivotTableAsk, pivot: PivotData, word: string, field: string | undefined): (value: unknown) => string {
  const own = pivot.getAggregator([], []);
  if (!field || !IN_THE_FIELDS_OWN_UNIT.has(word)) {
    return (value) => (value === null || value === undefined ? '' : own.format(value));
  }
  const each = (keys: string[][]) => (keys.length > 0 ? keys : [[]]);
  // In any order: only the first value says in which one they stand.
  const cells = each(pivot.rowKeys).flatMap((row) => each(pivot.colKeys).map((col) => pivot.getAggregator(row, col).value()));
  const said = ask.columnFormats?.[field];
  let how = inCurrency(cellFormatOf(field, cells, said, ask.columnTitles?.[field]), ask.currency);
  // Cells that happen to hold a 0 and a 1 are amounts here and no yes and no, and the average of years is no year.
  const isAmount = how.format === 'boolean' || (how.format === 'raw' && cells.some((cell) => typeof cell === 'number' && !Number.isInteger(cell)));
  if (isAmount && !said?.format) how = { ...how, format: 'number' };
  const even = evenDecimals(inDashboard(how, field, cells, ask.dashboard ?? {}), cells);
  return (value) => (typeof value === 'number' && !Number.isFinite(value) ? '' : writeCellText(value, even, field));
}

/** How the names of one field are written: as somebody said, a date as fine as the dates are, and any other for a reader. */
function nameWriter(field: string, keys: unknown[], said: CellFormat | undefined, title: string | undefined): (key: unknown) => string {
  const held = keys.filter((key) => key !== null);
  const none = escapeHtml(NO_NAME);
  if (said?.format || said?.dateUnit) {
    const how = cellFormatOf(field, held, said, title);
    return (key) => (key === null ? none : writeCell(key, how, field) || none);
  }
  const guess = formatOfCells(field, held, title);
  const written = dateLabelWriter(held)
    ?? (guess.format === 'date' ? (key: unknown) => writeCellText(key, { format: 'date', dateUnit: 'minute' }, field) : null)
    ?? (guess.format === 'boolean' ? (key: unknown) => writeCellText(key, guess, field) : null)
    ?? ((key: unknown) => writeName(field, key));
  return (key) => (key === null ? none : escapeHtml(written(key)));
}

// ============================================================================
// The table
// ============================================================================

export interface TableRenderOptions {
  heatmapMode?: HeatmapMode;
  /** The totals of each row, on the right. */
  showRowTotals?: boolean;
  /** The totals of each column, at the bottom. */
  showColTotals?: boolean;
  /** What each group of rows comes to, when rows stand inside each other. */
  showSubtotals?: boolean;
}

/** How many rows, or columns, a name stands for: 0 when the one before it has the same. */
export function spanSize(keys: unknown[][], index: number, level: number): number {
  const isSame = (a: unknown[], b: unknown[]) => a.slice(0, level + 1).every((name, i) => name === b[i]);
  if (index > 0 && isSame(keys[index - 1], keys[index])) return 0;
  let size = 1;
  while (index + size < keys.length && isSame(keys[index + size], keys[index])) size++;
  return size;
}

export function pivotTableHTML(table: PivotTable, options: TableRenderOptions = {}): string {
  const { rowKeys, colKeys, values } = table;
  if (rowKeys.length === 0 && colKeys.length === 0 && table.rows.length + table.cols.length > 0) return note('No rows to show.');
  const much = tooMuch(rowKeys.length, colKeys, values.length);
  if (much) return note(tooMuchSaid(table, much));

  const { showRowTotals = true, showColTotals = true, showSubtotals = false } = options;
  const totals = showRowTotals && colKeys.length > 0 ? values.filter((value) => value.hasTotal) : [];
  const paint = values.map((value) => heatOf(table, value, options.heatmapMode));
  // Without a field for the rows the values stand under each other, and otherwise side by side under each name.
  const isUpright = table.rows.length === 0 && colKeys.length > 0;
  const groups: unknown[][] = colKeys.length > 0 ? colKeys : [[]];

  const cell = (value: PivotValue, row: unknown[], col: unknown[]) => {
    const number = value.pivot.getAggregator(row as string[], col as string[]).value();
    return `<td class="pvtVal"${paint[values.indexOf(value)](row, col, number)}>${escapeHtml(value.write(number))}</td>`;
  };
  const total = (value: PivotValue, pivot: PivotData, row: unknown[], col: unknown[], kind = 'pvtTotal') =>
    `<td class="${kind}">${value.hasTotal ? escapeHtml(value.write(pivot.getAggregator(row as string[], col as string[]).value())) : ''}</td>`;

  const lines = isUpright
    ? values.map((value) => `<tr><th class="pvtRowLabel">${escapeHtml(value.title)}</th>${groups.map((col) => cell(value, [], col)).join('')}`
      + `${totals.length > 0 ? total(value, value.pivot, [], []) : ''}</tr>`)
    : (rowKeys.length > 0 ? rowKeys : [[]]).map((row, i) => `<tr>${rowLabels(table, row, i)}`
      + `${groups.map((col) => values.map((value) => cell(value, row, col)).join('')).join('')}`
      + `${totals.map((value) => total(value, value.pivot, row, [])).join('')}</tr>${showSubtotals ? subtotalAfter(i) : ''}`);

  /** What a group of rows comes to, behind its last row; a group of one says it already. */
  function subtotalAfter(i: number): string {
    const [group] = rowKeys[i] ?? [];
    if (table.rows.length < 2 || rowKeys[i + 1]?.[0] === group || rowKeys[i - 1]?.[0] !== group) return '';
    const within = new Map(values.map((value) => [value, value.pivot.within(1)]));
    return `<tr class="pvtSubtotal"><th class="pvtTotalLabel" colspan="${table.rows.length}">${table.rowNames[0](group)} total</th>`
      + `${groups.map((col) => values.map((value) => total(value, within.get(value)!, [group], col)).join('')).join('')}`
      + `${totals.map((value) => total(value, within.get(value)!, [group], [])).join('')}</tr>`;
  }

  // A line of totals stands under the rows while at least one value has a true one; the others leave their place empty.
  const isSummed = !isUpright && showColTotals && rowKeys.length > 0 && values.some((value) => value.hasTotal);
  const sum = isSummed
    ? `<tr><th class="pvtTotalLabel" colspan="${table.rows.length}">Totals</th>`
      + `${groups.map((col) => values.map((value) => total(value, value.pivot, [], col, colKeys.length > 0 ? 'pvtTotal' : 'pvtGrandTotal')).join('')).join('')}`
      + `${totals.map((value) => total(value, value.pivot, [], [], 'pvtGrandTotal')).join('')}</tr>`
    : '';

  return `<table class="pvtTable${table.rows.length > 1 ? '' : ' pvtOneName'}"><thead>${headerLines(table, isUpright, totals)}</thead><tbody>${lines.join('')}${sum}</tbody></table>`;
}

/** The names of one row; one that stands for the rows under it too is written once. */
function rowLabels(table: PivotTable, row: unknown[], i: number): string {
  return row.map((name, level) => {
    const size = spanSize(table.rowKeys, i, level);
    return size === 0 ? '' : `<th class="pvtRowLabel"${span('rowspan', size)}>${table.rowNames[level](name)}</th>`;
  }).join('');
}

/**
 * The head of the table. Its corner says what the numbers are, beside it stands what the columns are, and under these the names
 * themselves: every number can be read without the panel that made it. Several values have a line of their own.
 */
function headerLines(table: PivotTable, isUpright: boolean, totals: PivotValue[]): string {
  const { rows, cols, colKeys, values, titleOf } = table;
  const label = (className: string, text: string, spans = '') => `<th class="${className}"${spans}>${escapeHtml(text)}</th>`;
  const rowTitles = rows.map((field) => label('pvtAxisLabel', titleOf(field))).join('');
  const valueTitles = (of: PivotValue[]) => of.map((value) => label('pvtValueLabel', value.title)).join('');
  if (colKeys.length === 0) return `<tr>${rowTitles}${valueTitles(values)}</tr>`;

  const isMany = !isUpright && values.length > 1;
  const each = isMany ? values.length : 1;
  const depth = cols.length + (isMany ? 1 : 0); // the lines under the first one
  const corner = isUpright
    ? label('pvtAxisLabel', '', span('rowspan', depth + 1))
    : label('pvtValueLabel', isMany ? '' : values[0].title, span('colspan', rows.length) + span('rowspan', depth));
  const first = `<tr>${corner}${label('pvtAxisLabel', cols.map(titleOf).join(' / '), span('colspan', colKeys.length * each))}`
    + `${totals.length > 0 ? label('pvtTotalLabel', 'Totals', span('colspan', isUpright ? 1 : totals.length) + span('rowspan', isMany ? depth : depth + 1)) : ''}</tr>`;
  const names = cols.map((_, level) => {
    const line = colKeys.map((key, i) => {
      const size = spanSize(colKeys, i, level);
      return size === 0 ? '' : `<th class="pvtColLabel"${span('colspan', size * each)}>${table.colNames[level](key[level])}</th>`;
    }).join('');
    const isLast = !isMany && !isUpright && level === cols.length - 1;
    return `<tr>${isLast ? rowTitles : ''}${line}</tr>`;
  }).join('');
  return first + names + (isMany ? `<tr>${rowTitles}${colKeys.map(() => valueTitles(values)).join('')}${valueTitles(totals)}</tr>` : '');
}

const span = (attribute: 'colspan' | 'rowspan', size: number) => (size > 1 ? ` ${attribute}="${size}"` : '');

/** Too wide to be read, in words: which field stands on top with too many names, or that there is too much of everything. */
function tooMuchSaid(table: PivotTable, { columns, rows, widest }: { columns: number; rows: number; widest: number }): string {
  const field = table.cols[widest];
  if (!field) return `This pivot has ${writeNumber(rows)} rows, more than can be read here. Filter the data, or take a field out of the rows.`;
  const names = keysOf(table.colKeys.map((key) => ({ [field]: key[widest] })), [field]).length;
  return `${table.titleOf(field)} has ${writeNumber(names)} values, and side by side they make ${writeNumber(columns)} columns: too many to read. `
    + `Put ${table.titleOf(field)} in the rows, or filter the data.`;
}

const note = (text: string) => `<div class="pvtNote">${escapeHtml(text)}</div>`;

// ============================================================================
// Heat
// ============================================================================

/** The colour of a heatmap's highest value: the house blue. Its lowest is white. */
const HEAT_DEEPEST = [0x50, 0x9e, 0xe3];

/**
 * A heatmap's colour scale: white for the lowest value up to the house blue for the highest. It was
 * white to red, and red read as bad on every pivot whose high values are good (the best margin,
 * DD16; a month above its target, DD08). A cell's text takes the colour that reads on it
 * (shared/readable-text). Every value the same, every cell is the deepest: there is no low one.
 */
export function heatColorScaleGenerator(values: number[]): (x: number) => string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return (x: number) => {
    const t = max > min ? (x - min) / (max - min) : 1;
    const [r, g, b] = HEAT_DEEPEST.map((c) => Math.round(255 - (255 - c) * t));
    return `rgb(${r},${g},${b})`;
  };
}

/** The colours of one value: among all its cells, or within each row or column. An empty cell has none, and no total has. */
function heatOf(table: PivotTable, value: PivotValue, mode: HeatmapMode | undefined): (row: unknown[], col: unknown[], number: unknown) => string {
  if (!mode) return () => '';
  const each = (keys: unknown[][]) => (keys.length > 0 ? keys : [[]]);
  const isAlone = table.rowKeys.length === 0 || table.colKeys.length === 0; // a line of cells has nothing else to be compared with
  const scaleOf = (row: unknown[], col: unknown[]) => (isAlone || mode === 'full' ? '' : JSON.stringify(mode === 'row' ? row : col));
  const numbers = new Map<string, number[]>();
  const addTo = (scale: string, number: number) => { const held = numbers.get(scale); if (held) held.push(number); else numbers.set(scale, [number]); };
  each(table.rowKeys).forEach((row) => each(table.colKeys).forEach((col) => {
    const number = value.pivot.getAggregator(row as string[], col as string[]).value();
    if (typeof number !== 'number' || !Number.isFinite(number)) return;
    addTo(scaleOf(row, col), number);
  }));
  const colours = new Map(Array.from(numbers, ([scale, held]) => [scale, heatColorScaleGenerator(held)]));
  return (row, col, number) =>
    (typeof number === 'number' && Number.isFinite(number) ? paintedCellStyle(colours.get(scaleOf(row, col))?.(number)) : '');
}

// ============================================================================
// As text
// ============================================================================

/** The pivot as tab-separated text, with its keys and numbers as they are. */
export function pivotTableTSV({ rows, rowKeys, colKeys, values }: PivotTable): string {
  const each = (keys: unknown[][]) => (keys.length > 0 ? keys : [[]]);
  const head = each(colKeys).flatMap((col) => values.map(({ title }) =>
    [...col.map((name) => name ?? NO_NAME), ...(values.length > 1 || col.length === 0 ? [title] : [])].join('-')));
  const lines = each(rowKeys).map((row) => [
    ...row.map((name) => name ?? NO_NAME),
    ...each(colKeys).flatMap((col) => values.map(({ pivot }) => pivot.getAggregator(row as string[], col as string[]).value() ?? '')),
  ]);
  return [[...rows, ...head], ...lines].map((line) => line.join('\t')).join('\n');
}

const escapeHtml = (text: unknown): string =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]!);
