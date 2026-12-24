/**
 * A time line read off the rows of a report: its numbers from the oldest to the newest, what each date is called, and whether
 * the last one is over yet. The rows come in any order, and nothing says whether they are months or days: their dates do.
 *
 * Pure, so `npm test` asks it directly - see time-line.test.ts.
 */
import { dateIn, writeDate } from './cell-format.ts';
import { numberIn, wordsOf } from './number-format.ts';

type Row = Record<string, unknown>;
export type Step = 'year' | 'quarter' | 'month' | 'week' | 'day' | 'hour' | 'minute';

export interface TimeLine {
  /** Oldest first. Rows without a number are left out: nothing is no zero. */
  values: number[];
  /** What the date of a number is called: "Nov 2026". None when the rows have no dates. */
  nameAt?: (index: number) => string;
  /** Now is still in the last period: its number has not all of it yet. */
  isUnfinished: boolean;
}

/** The texts that say themselves how much time they stand for. */
const SHAPES: [RegExp, Step][] = [
  [/^\d{4}$/, 'year'], [/^\d{4}-\d{2}$/, 'month'], [/^\d{4}-Q\d$/, 'quarter'], [/^\d{4}-W\d{2}$/, 'week'],
];
const daysLater = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes());

/** How far apart the dates of a time line are, by what they all have in common. */
export function stepOf(values: unknown[]): Step {
  const shape = SHAPES.find(([is]) => values.every((v) => is.test(String(v))));
  if (shape) return shape[1];
  const dates = values.map(dateIn);
  const all = (is: (date: Date) => boolean) => dates.every(is);
  const several = dates.length > 1;
  const clock = (date: Date) => date.getHours() * 60 + date.getMinutes();
  if (!all((d) => clock(d) === (several ? clock(dates[0]) : 0) && d.getSeconds() === 0)) return all((d) => d.getMinutes() + d.getSeconds() === 0) ? 'hour' : 'minute';
  // The first days of the months, or the last ones: both turn the month.
  const isLast = all((d) => daysLater(d, 1).getDate() === 1);
  if (isLast || all((d) => d.getDate() === 1)) {
    const months = dates.map((d) => (isLast ? daysLater(d, 1) : d).getMonth());
    if (several && months.every((m) => m === 0)) return 'year';
    return several && months.every((m) => m % 3 === 0) ? 'quarter' : 'month';
  }
  return dates.length > 2 && all((d) => d.getDay() === dates[0].getDay()) ? 'week' : 'day';
}

/** Is the moment in the period of this date? A last day of the month stands for its whole month. */
function isIn(moment: Date, date: Date, step: Step): boolean {
  const [year, month] = [date.getFullYear(), date.getMonth()];
  const quarter = Math.floor(month / 3) * 3;
  const [from, until] = {
    year: () => [new Date(year, 0, 1), new Date(year + 1, 0, 1)],
    quarter: () => [new Date(year, quarter, 1), new Date(year, quarter + 3, 1)],
    month: () => [new Date(year, month, 1), new Date(year, month + 1, 1)],
    week: () => [date, daysLater(date, 7)],
    day: () => [new Date(year, month, date.getDate()), new Date(year, month, date.getDate() + 1)],
    hour: () => [date, new Date(date.getTime() + 3_600_000)],
    minute: () => [date, date],
  }[step]();
  return from <= moment && moment < until;
}

const nameOf = (date: Date, step: Step) => (step === 'week' ? `week of ${writeDate(date)}` : writeDate(date, step));

const isDate = (value: unknown) => (value instanceof Date || /^\d{4}(-|$)/.test(String(value))) && Number.isFinite(dateIn(value).getTime());

/** The column with the dates when nobody said which: the first with nothing but dates in it. A number is a year where its name
 *  says so. */
function dateColumn(rows: Row[]): string | undefined {
  return Object.keys(rows[0] ?? {}).find((key) => {
    const held = rows.map((row) => row[key]).filter((v) => v !== null && v !== undefined && v !== '');
    return held.length > 0 && held.every((v) => isDate(v) && (typeof v !== 'number' || wordsOf(key).includes('year')));
  });
}

/** The two columns of a time line: those the author names, else the first with dates and the first with numbers. */
export function columnsOf(rows: Row[], told: { dateField?: string; field?: string }): { dateField?: string; field: string } {
  const dateField = told.dateField || dateColumn(rows);
  const field = told.field || Object.keys(rows[0] ?? {}).find((key) => key !== dateField && rows.some((row) => numberIn(row[key]) !== null));
  return { dateField, field: field ?? '' };
}

/** The time line in the rows. Without dates the rows keep their order. */
export function timeLine(rows: Row[], { dateField, field }: { dateField?: string; field: string }, now = new Date()): TimeLine {
  const read = rows.map((row) => ({ value: numberIn(row[field]), date: dateField ? row[dateField] : undefined }))
    .filter((point): point is { value: number; date: unknown } => point.value !== null);
  if (!dateField || read.length === 0) return { values: read.map((point) => point.value), isUnfinished: false };

  const dated = read.filter((point) => isDate(point.date)).map((point) => ({ ...point, at: dateIn(point.date) }));
  if (dated.length === 0) throw new Error(`A trend needs dates, and ${dateField} has none: "${read[0].date}".`);
  dated.sort((a, b) => a.at.getTime() - b.at.getTime());
  const step = stepOf(dated.map((point) => point.date));
  const nameAt = (index: number) => nameOf(dated[index].at, step);
  const twice = dated.findIndex((point, i) => i > 0 && point.at.getTime() === dated[i - 1].at.getTime());
  if (twice > 0) throw new Error(`A trend needs one row per date, and there are several for ${nameAt(twice)}.`);
  return { values: dated.map((point) => point.value), nameAt, isUnfinished: isIn(now, dated[dated.length - 1].at, step) };
}
