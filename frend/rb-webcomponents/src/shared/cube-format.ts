/**
 * How a cube's numbers and dates are written, in one place (design W4.2).
 *
 * A cube declares what a measure is - a `format` of number-format.ts - and the cube declares which
 * currency once. Every host that shows a cube's answer reads those declarations
 * through this file: the table's columns, the single value, the chart's ticks and tooltips, the
 * drill modal. That is what makes the same measure read the same everywhere, instead of each
 * component guessing from the column's name.
 */
import { writeNumber } from './number-format.ts';

/**
 * The format a measure is written in: the one its cube declares, and `number` for a measure that
 * declares none. Shown as it came back, an average or a ratio read 70.55555555555556 (Win Rate),
 * 4.8609 days or 958147.19 kg; a number is grouped and keeps two decimals at most.
 */
export function measureFormatOf(declared: unknown): string {
  const format = declared === null || declared === undefined ? '' : String(declared);
  return format || 'number';
}

/** The grains a time dimension can be asked for; `''` is "as is". */
export type CubeGranularity = 'day' | 'week' | 'month' | 'quarter' | 'year' | '';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The first ten characters of a date, however the driver spelt the rest of it. */
function dayOf(value: unknown): string {
  const text = String(value ?? '');
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? match[0] : '';
}

/**
 * A date column's label at the grain it was asked for: `2024`, `Q1 2024`, `Mar 2024`,
 * `Week of Mar 11, 2024`, `Mar 14, 2024`. "As is" is the value the database returned.
 *
 * The date is read as text and never through `new Date`, which would move a day's worth of it
 * into whatever time zone the browser happens to be in.
 */
export function formatTime(value: unknown, granularity: string): string {
  if (value === null || value === undefined || value === '') return '';
  const day = dayOf(value);
  if (!day) return String(value);

  const year = day.slice(0, 4);
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));

  switch (granularity) {
    case 'year': return year;
    case 'quarter': return 'Q' + String(Math.floor((month - 1) / 3) + 1) + ' ' + year;
    case 'month': return MONTHS[month - 1] + ' ' + year;
    case 'week': return 'Week of ' + MONTHS[month - 1] + ' ' + date + ', ' + year;
    case 'day': return MONTHS[month - 1] + ' ' + date + ', ' + year;
    default: return String(value);
  }
}

/** What one column is: a measure with a format, a date at a grain, or anything else. */
export interface CubeColumnFormat {
  /** The measure's declared `format`, or `''`. */
  format?: string;
  /** The grain a time dimension was asked for, or `''`; `undefined` for a column that is not one. */
  granularity?: string;
  /** The cube's currency, for a `currency` format. */
  currency?: string;
}

/**
 * One cell, by what its column is. This is the whole rule the table, the chart and the drill modal
 * share: a column is either a measure with a declared format, a date at a grain, or plain.
 */
export function formatCell(value: unknown, column: CubeColumnFormat | undefined): string {
  if (!column) return value === null || value === undefined ? '' : String(value);
  if (column.granularity !== undefined) return formatTime(value, column.granularity);
  if (column.format) return writeNumber(value, column);
  return value === null || value === undefined ? '' : String(value);
}

/** What a dimension's cell says for a row that has no value in it. */
export const NO_DIMENSION_VALUE = '(none)';

/**
 * The narrowest a measure's column can be and still show its total whole. The total is written bold
 * and is often the longest number of its column, and a column as wide as its values cut it
 * ("€16,314,81..." under "€9,517,674.41"): about 9 px a character at the table's size, plus the
 * cell's padding.
 */
export function totalColumnWidth(total: string): number {
  return Math.ceil(String(total ?? '').length * 9) + 20;
}

/**
 * A dimension's cell: its value written as its column writes it, or `(none)` for a row with no value
 * (Online Sales had a row of 240 orders under an empty country cell, which read as a missing label).
 */
export function dimensionText(value: unknown, written: (value: unknown) => string): string {
  if (value === null || value === undefined || value === '') return NO_DIMENSION_VALUE;
  return written(value);
}
