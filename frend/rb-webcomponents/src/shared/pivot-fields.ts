/**
 * What a pivot makes of its fields: asked by `<rb-pivot-table>`, which draws them, and by the Canvas, whose panel offers only
 * what the drawn pivot has.
 *
 * This file stands in two places, word for word, as `number-format.ts` does, and for the same reason: change both.
 */
import { addsUp, kindOfName, numberIn, wordsOf } from './number-format.ts';

/** What stands for a name that is missing, as on a chart. */
export const NO_NAME = '(none)';

const LARGEST = ['max', 'maximum', 'latest'];
const SMALLEST = ['min', 'minimum', 'earliest'];
/** These are worked out already: an average of averages, or of counts of people, is a number nobody asked for. */
const WORKED_OUT = ['avg', 'average', 'mean', 'median', 'distinct', 'unique', ...LARGEST, ...SMALLEST];

const says = (field: string, words: string[]): boolean => wordsOf(field).some((word) => words.includes(word));
const isHeld = (value: unknown): boolean => value !== null && value !== undefined && value !== '';
const areNumbers = (values: unknown[]): boolean => values.filter(isHeld).every((value) => numberIn(value) !== null);

/**
 * How the rows of one cell become one number when nobody said, as a word of `aggregation`: amounts and counts add up, of the
 * largest the largest counts, prices, rates and ages are averaged, and of the keys of customers it is how many there are. A cell of
 * one row shows what that row says.
 */
export function summaryOf(field: string, values: unknown[], isOnePerCell: boolean): string {
  if (!areNumbers(values)) return says(field, LARGEST) ? 'last' : isOnePerCell || says(field, SMALLEST) ? 'first' : 'count';
  if (says(field, LARGEST)) return 'maximum';
  if (says(field, SMALLEST)) return 'minimum';
  if (kindOfName(field) === 'raw') return isOnePerCell ? 'first' : 'countUnique';
  return addsUp(field) ? 'sum' : 'average';
}

/**
 * Is a total of this field true? Sums, counts and the largest of the largest are. An average has one only over the rows it is
 * an average of: over cells that are averages already it would weigh a day of two orders as much as one of two thousand.
 */
export function hasTrueTotal(field: string, values: unknown[], isOnePerCell: boolean): boolean {
  const summary = summaryOf(field, values, isOnePerCell);
  if (summary === 'average') return !isOnePerCell && !says(field, WORKED_OUT);
  return summary === 'first' || summary === 'last' ? says(field, [...LARGEST, ...SMALLEST]) : true;
}

/** Does each cell stand for one row at most, as in the answer of a question grouped by these fields? */
export function isOnePerCell(records: Array<Record<string, unknown>>, fields: string[]): boolean {
  return keysOf(records, fields).length === records.length;
}

/** The different names, or pairs of names, these fields have together. */
export function keysOf(records: Array<Record<string, unknown>>, fields: string[]): unknown[][] {
  if (fields.length === 0) return [];
  const seen = new Map<string, unknown[]>();
  for (const record of records) {
    const key = fields.map((field) => (isHeld(record[field]) ? record[field] : null));
    const id = JSON.stringify(key);
    if (!seen.has(id)) seen.set(id, key);
  }
  return Array.from(seen.values());
}

/** A pivot is read, not searched: wider than this nobody finds a column, and with more cells the browser takes its time. */
export const MOST_COLUMNS = 100;
export const MOST_CELLS = 20_000;

/**
 * Is it more than a person can read? Null when it is not. `widest` is the place of the field on top with the most names, when
 * it is the columns that are too many; when it is the rows there is none, and it is -1.
 */
export function tooMuch(rows: number, colKeys: unknown[][], values: number): { columns: number; rows: number; widest: number } | null {
  const columns = colKeys.length * Math.max(1, values);
  if (columns <= MOST_COLUMNS && Math.max(1, columns) * Math.max(1, rows) <= MOST_CELLS) return null;
  const names = columns > MOST_COLUMNS ? colKeys[0].map((_, level) => new Set(colKeys.map((key) => key[level])).size) : [];
  return { columns, rows, widest: names.indexOf(Math.max(...names)) };
}
