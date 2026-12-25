/**
 * How one value of a row is written: in a table, in a detail, on the Canvas and on the published page. Numbers are written
 * by `number-format.ts`; here is everything else a column can hold, and what a column is when nobody said.
 *
 * This file stands in two places, as `number-format.ts` does, and for the same reason: change both.
 */
import { NUMBER_FORMATS, addsUp, countsToHundred, currencyOfName, formatOfColumn, keptWriter, namesCount, numberIn, wordsOf, writeNumber, type NumberFormat } from './number-format.ts';

/** The names `format` takes for a column: `country` writes `DE` as Germany. */
export const CELL_FORMATS = [...NUMBER_FORMATS, 'date', 'duration', 'coordinate', 'boolean', 'url', 'email', 'image', 'country'];

/** The settings of a column. */
export interface CellFormat extends NumberFormat {
  /** How fine a date is written, or which part of it its number stands for. */
  dateUnit?: DateUnit;
}

/** The dates of a time line, and the parts of a date that come round again. */
export type DateUnit =
  | 'year' | 'quarter' | 'month' | 'week' | 'day' | 'hour' | 'minute'
  | 'day-of-week' | 'hour-of-day' | 'month-of-year' | 'quarter-of-year';

// ── What a column holds ─────────────────────────────────────────────────────

/** What the server writes for a day and for a moment: `2026-05-15`, `2026-05-15T12:00:00.000+00:00`, or with a space. */
const A_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])($|[T ]\d{2}:\d{2})/;
const WEB_ADDRESS = /^https?:\/\/\S+$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMAGE_NAME = /(image|photo|picture|avatar|logo|thumbnail)(_?url)?$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|svg|webp)(\?\S*)?$/i;
const YES = new Set(['true', 'yes', 'y']);
const NO = new Set(['false', 'no', 'n']);

/** A name begins or ends with the place it holds: `ship_country`, `ShipCountry`, and `shipcountry` as some databases write it. */
function namesPlace(name: string, places: string[]): boolean {
  const all = wordsOf(name);
  return places.some((place) => place === all[0] || place === all[all.length - 1] || (place.length > 4 && name.toLowerCase().endsWith(place)));
}

/** `OrderDate`, `created_at`, `orderdate`: a name that says it is a day or a moment. */
const namesMoment = (name: string): boolean =>
  /(date|time|stamp)$/i.test(name) || wordsOf(name).some((word) => ['date', 'datetime', 'timestamp', 'ts', 'at', 'on'].includes(word));
/** Milliseconds or seconds since 1970, from 1986 to 2099: how some databases keep a date. */
const sinceEpoch = (n: number): number | undefined =>
  (!Number.isInteger(n) || n < 5e8 ? undefined : n < 4.1e9 ? n * 1000 : n >= 5e11 && n < 4.1e12 ? n : undefined);

/** Text that is looked up as it stands: a code, a login, the name of a table. */
const LOOKED_UP = new Set([
  'id', 'ids', 'key', 'keys', 'code', 'codes', 'sku', 'slug', 'tag', 'token', 'user', 'username', 'login', 'by', 'file', 'filename', 'path',
  'domain', 'host', 'table', 'column', 'field', 'schema', 'currency', 'unit', 'uom',
]);
/** A name as a database keeps it: one word in lower case, or several joined by `_`. */
const KEPT_NAME = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$|^[a-z]{3,}$/;

/** `mobile_app` and `web` for a reader: Mobile app and Web. Any other text is already as somebody wrote it. */
export function readableName(value: unknown): string {
  const text = String(value ?? '');
  if (!KEPT_NAME.test(text)) return text;
  const words = text.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A name in the column `column`, for a reader: on an axis, in a list, in a cell. What is clicked and asked for stays as the data has it. */
export function writeName(column: string | undefined, value: unknown): string {
  const words = wordsOf(column ?? '').filter((word, i, all) => i !== all.length - 1 || word !== 'name');
  return LOOKED_UP.has(words[words.length - 1]) ? String(value ?? '') : readableName(value);
}

/** What a column holds, read off its name and its values. A name the database keeps its way is written for a reader (`words`), any other
 *  text as the data has it (`raw`). */
export function formatOfCells(name: string, values: unknown[], label?: unknown): CellFormat {
  const held = values.filter((v) => v !== null && v !== undefined && v !== '');
  if (held.length === 0) return { format: 'raw' };
  if (held.every((v) => typeof v === 'number' || typeof v === 'bigint')) {
    if (countsToHundred(name)) return { format: 'percent100' };
    if (namesPlace(name, ['lat', 'latitude', 'lon', 'lng', 'longitude'])) return { format: 'coordinate' };
    if (namesMoment(name) && held.every((v) => sinceEpoch(Number(v)) !== undefined)) return { format: 'date' };
    const how = formatOfColumn(name, held, label);
    // Some databases keep yes and no as 1 and 0.
    const isFlag = how.format === 'number' && !namesCount(name) && held.every((v) => v === 0 || v === 1) && new Set(held).size === 2;
    return isFlag ? { format: 'boolean' } : how;
  }
  if (held.every((v) => typeof v === 'boolean' || YES.has(String(v).toLowerCase()) || NO.has(String(v).toLowerCase()))) return { format: 'boolean' };
  if (held.every((v) => v instanceof Date || A_DATE.test(String(v)))) return { format: 'date' };
  const bucket = BUCKETS.find(([written]) => held.every((v) => written.test(String(v))));
  if (bucket) return { format: 'date', dateUnit: bucket[1] };
  if (!held.every((v) => typeof v === 'string')) return { format: 'raw' };
  if (IMAGE_NAME.test(name) || held.every((v) => WEB_ADDRESS.test(v as string) && IMAGE_FILE.test(v as string))) return { format: 'image' };
  if (held.every((v) => WEB_ADDRESS.test(v as string))) return { format: 'url' };
  if (held.every((v) => EMAIL.test(v as string))) return { format: 'email' };
  return { format: held.some((v) => writeName(name, v) !== v) ? 'words' : 'raw' };
}

/** The units a query counts a part of a date in: such a column is a number that stands for a day, an hour or a month. */
const PARTS = new Set<string>(['day-of-week', 'hour-of-day', 'month-of-year', 'quarter-of-year']);

/** How a column is written: what its settings say, and for all they leave out what it holds. */
export function cellFormatOf(name: string, values: unknown[], said: CellFormat = {}, label?: unknown): CellFormat {
  const guess = formatOfCells(name, values, label);
  const own = Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined && v !== '' && v !== null)) as CellFormat;
  if (!own.format && own.dateUnit && PARTS.has(own.dateUnit)) return { ...own, format: 'date' };
  if (!own.format || own.format === guess.format) return { ...guess, ...own };
  return { currency: currencyOfName(name), ...own };
}

/** Money that names no currency is in the one of its table or record. */
export const inCurrency = (how: CellFormat, currency: string | undefined): CellFormat =>
  (how.format === 'currency' && !how.currency && currency ? { ...how, currency } : how);

const NUMBERS = new Set(['number', 'currency', 'percent', 'percent100', 'coordinate', 'duration']);

/** A number lines up on the right, whatever it is written as; `raw` is one when its values are. */
export function isWrittenAsNumber(how: CellFormat, value?: unknown): boolean {
  return NUMBERS.has(how.format ?? '') || (how.format === 'raw' && typeof value === 'number');
}

/** Does a column have a total? One of numbers that add up: no average, year, order number or place on the map does. */
export const hasTotal = (name: string, how: CellFormat): boolean =>
  addsUp(name) && ['number', 'currency', 'duration', 'percent', 'percent100'].includes(how.format ?? '');

/** The numbers of a column stand under each other, each with as many decimals as the one that needs most, two at most. */
export function evenDecimals(how: CellFormat, values: unknown[]): CellFormat {
  if (how.decimals !== undefined || how.compact || !['number', 'percent', 'percent100'].includes(how.format ?? '')) return how;
  let decimals = 0;
  for (const value of values) {
    const n = (numberIn(value) ?? 0) * (how.format === 'percent' ? 100 : 1);
    if (n !== 0 && Math.abs(n) < 0.005) return how; // so small a number keeps its own digits
    const hundredths = Math.round(Math.abs(n) * 100);
    decimals = Math.max(decimals, hundredths % 10 !== 0 ? 2 : hundredths % 100 !== 0 ? 1 : 0);
  }
  return decimals > 0 ? { ...how, decimals } : how;
}

// ── Dates and durations ─────────────────────────────────────────────────────

const dateWriter = keptWriter((like, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(like, how));

/** The name of a day of the week, Sunday first, and of a month, as the page is written. The first of October 2023 was a Sunday. */
const dayName = (n: number) => dateWriter({ weekday: 'long' }).format(new Date(2023, 9, 1 + n));
const monthName = (n: number) => dateWriter({ month: 'long' }).format(new Date(2023, n - 1, 1));

/** The number of a part of a date, in words, or undefined when it is none. Some databases count the days from 1 to 7. */
const PART_NAMES: Record<string, (n: number) => string | undefined> = {
  'day-of-week': (n) => (n >= 0 && n <= 7 ? dayName(n % 7) : undefined),
  'hour-of-day': (n) => (n >= 0 && n <= 23 ? `${String(n).padStart(2, '0')}:00` : undefined),
  'month-of-year': (n) => (n >= 1 && n <= 12 ? monthName(n) : undefined),
  'quarter-of-year': (n) => (n >= 1 && n <= 4 ? `Q${n}` : undefined),
};

/** A year, a month or a day: `2026`, `2026-11`, `2026-11-30`, and the day with the midnight a database puts behind it. */
const DAY = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01])(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?)?)?$/;
const QUARTER = /^(\d{4})-Q([1-4])$/;
const WEEK = /^(\d{4})-W(\d{2})$/;
/** What a question grouped by a date answers, and a chart writes the same way: `2026-05` is May 2026. */
const BUCKETS: Array<[RegExp, DateUnit]> = [[/^\d{4}-(0[1-9]|1[0-2])$/, 'month'], [QUARTER, 'quarter'], [WEEK, 'week']];

/** The moment a date begins. A day without a time is that day everywhere: read as a moment in Greenwich it is the day before
 *  in New York. */
export function dateIn(value: unknown): Date {
  if (value instanceof Date) return value;
  const moment = typeof value === 'number' ? sinceEpoch(value) : undefined;
  if (moment !== undefined) {
    const at = new Date(moment);
    return moment % 86_400_000 === 0 ? new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) : at;
  }
  const text = String(value).trim();
  const day = DAY.exec(text);
  if (day) return new Date(Number(day[1]), Number(day[2] ?? 1) - 1, Number(day[3] ?? 1));
  const quarter = QUARTER.exec(text);
  if (quarter) return new Date(Number(quarter[1]), (Number(quarter[2]) - 1) * 3, 1);
  const week = WEEK.exec(text);
  if (!week) return new Date(text);
  // The first week of a year is the one with its fourth of January, and a week begins on Monday.
  const daysIntoWeek = (new Date(Number(week[1]), 0, 4).getDay() + 6) % 7;
  return new Date(Number(week[1]), 0, 4 - daysIntoWeek + (Number(week[2]) - 1) * 7);
}

/** A date as fine as `unit` says; without one, its day. */
export function writeDate(value: unknown, unit?: DateUnit): string {
  if (value === null || value === undefined || value === '') return '';
  if (unit && PART_NAMES[unit]) {
    const n = Number(value);
    return (Number.isInteger(n) ? PART_NAMES[unit](n) : undefined) ?? String(value);
  }
  const date = dateIn(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  if (unit === 'year') return dateWriter({ year: 'numeric' }).format(date);
  if (unit === 'quarter') return `Q${Math.floor(date.getMonth() / 3) + 1} ${date.getFullYear()}`;
  if (unit === 'month') return dateWriter({ year: 'numeric', month: 'short' }).format(date);
  const day = { year: 'numeric', month: 'short', day: 'numeric' } as const;
  if (unit === 'hour' || unit === 'minute') return dateWriter({ ...day, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  return dateWriter(day).format(date);
}

/** The words that say what a number of time counts, with its seconds and how it is written. */
const TIMES: Array<[string[], number, string]> = [
  [['ms', 'millis', 'milliseconds'], 0.001, ' ms'],
  [['s', 'sec', 'secs', 'seconds'], 1, 's'],
  [['mins', 'minutes'], 60, 'm'],
  [['h', 'hrs', 'hours'], 3600, 'h'],
  [['days'], 86400, 'd'],
];
const timeIn = (name: string) => TIMES.find(([names]) => wordsOf(name).some((word) => names.includes(word)));

/** Does the name of a column say what its numbers count: seconds, hours, days? Only then can they be written as a time. */
export const namesTime = (name: string): boolean => timeIn(name) !== undefined;

/**
 * A number of the days, hours, minutes or seconds its column names, as its two largest parts: `2d 12h`, `1h 30m`, `45s`,
 * `250 ms`. One whose column names no unit stays a number: 5 days must not read `5s`.
 */
export function writeDuration(value: unknown, name: string): string {
  const n = Number(value);
  const unit = timeIn(name);
  if (value === '' || !Number.isFinite(n) || !unit) return writeNumber(value);
  const sign = n < 0 ? '-' : '';
  const total = Math.abs(n) * unit[1];
  // Nothing at all reads in the column's own unit: no time is "0d" in a column of days.
  if (total === 0) return `0${unit[2]}`;
  // Each step compares what it would write: 999.6 ms is 1s, and 59.97s is 1m.
  const millis = Math.round(total * 1000);
  if (millis < 1000) return `${sign}${millis} ms`;
  const tenths = Math.round(total * 10) / 10;
  if (tenths < 60) return `${sign}${tenths}s`;
  const steps: Array<[number, string]> = [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']];
  const largest = (seconds: number) => steps.findIndex(([size]) => seconds >= size);
  // Rounded to the smaller of its two parts, then its parts picked again: 59m 59.8s is 1h.
  const smaller = steps[largest(tenths) + 1][0];
  const rounded = Math.round(tenths / smaller) * smaller;
  const big = largest(rounded);
  const [bigSize, bigName] = steps[big];
  const [smallSize, smallName] = steps[big + 1];
  const smalls = Math.round(rounded / smallSize);
  const perBig = bigSize / smallSize;
  const rest = smalls % perBig;
  return `${sign}${Math.floor(smalls / perBig)}${bigName}${rest ? ` ${rest}${smallName}` : ''}`;
}

// ── Written ─────────────────────────────────────────────────────────────────

function writeBoolean(value: unknown): string {
  const said = String(value).toLowerCase();
  if (YES.has(said) || said === '1') return 'Yes';
  return NO.has(said) || said === '0' ? 'No' : String(value);
}

const countryWriter = keptWriter((like, type: 'region') => new Intl.DisplayNames(like, { type }));

/** Germany for `DE`; what is no code of a country stays as it is. */
function countryOf(text: string): string {
  if (!/^[a-z]{2}$/i.test(text)) return text;
  const code = text.toUpperCase();
  try {
    return countryWriter('region').of(code === 'UK' ? 'GB' : code) ?? text;
  } catch {
    return text;
  }
}

/** One value of the column `name`, as text. */
export function writeCellText(value: unknown, how: CellFormat, name = ''): string {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value);
  switch (how.format) {
    case 'date': return writeDate(value, how.dateUnit);
    case 'duration': return writeDuration(value, name);
    case 'coordinate': return Number.isFinite(Number(value)) ? `${Number(value).toFixed(5)}°` : text;
    case 'boolean': return writeBoolean(value);
    case 'country': return countryOf(text);
    case 'words': return writeName(name, value);
    case 'url': case 'email': case 'image': return text;
    default: return typeof value === 'object' ? JSON.stringify(value) : writeNumber(value, how);
  }
}

/** How the values of a column are written in a list to pick from: a day as a day, a yes or no in words, a name for a reader. */
export function writerOfPicks(name: string, values: unknown[]): (value: unknown) => string {
  const how = formatOfCells(name, values);
  if (how.format === 'boolean') return writeBoolean;
  if (how.format !== 'date') return (value) => writeName(name, value);
  const isDays = values.every((value) => { const at = dateIn(value); return at.getHours() + at.getMinutes() + at.getSeconds() === 0; });
  return (value) => writeDate(value, how.dateUnit ?? (isDays ? 'day' : 'minute'));
}

const escaped = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const LINK = 'style="color:var(--rb-accent, var(--color-primary, #2171b5));text-decoration:underline"';

/** One value of the column `name`, as the HTML of its cell: a link can be clicked and an image is seen. */
export function writeCell(value: unknown, how: CellFormat, name = ''): string {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value);
  switch (how.format) {
    case 'url': {
      const address = /^www\./i.test(text) ? `https://${text}` : text;
      if (!/^(https?:\/\/|\/)/i.test(address)) return escaped(text); // nothing a click can open
      const shown = text.length > 50 ? `${text.slice(0, 47)}…` : text;
      return `<a href="${escaped(address)}" target="_blank" rel="noopener noreferrer" ${LINK}>${escaped(shown)}</a>`;
    }
    case 'email': return EMAIL.test(text) ? `<a href="mailto:${escaped(text)}" ${LINK}>${escaped(text)}</a>` : escaped(text);
    case 'image':
      return `<img src="${escaped(text)}" alt="" style="max-height:40px;max-width:100%;vertical-align:middle;object-fit:contain" loading="lazy" />`;
    default: return escaped(writeCellText(value, how, name));
  }
}
