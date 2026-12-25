/**
 * How a number is written, everywhere: the same number with the same settings reads the same on a tile, on a chart, in a
 * table, on the Canvas and on the published page.
 *
 * This file stands in two places, word for word, because the Canvas (`ui-startpage/lib/explore-data/number-format.ts`) and
 * the web components (`rb-webcomponents/src/shared/number-format.ts`) are built apart. `number-format.tests.ts` fails when
 * the two differ: change both.
 *
 * Numbers are written the way the reader's browser writes them, or as `writeLike` says for the whole page.
 */

/** The settings of a number, by the names every widget has for them. None of them is needed. */
export interface NumberFormat {
  /**
   * `number`: 1,234.5 · `currency`: €1,234.50 · `percent`: 0.34 is 34% · `percent100`: 34 is 34% · `raw`: as the data has it.
   * Anything else, and nothing at all, is a `number`.
   */
  format?: string;
  /** The currency of `currency`, as its ISO code (`EUR`). Money nobody named one for is written without a sign: 1,234.50. */
  currency?: string;
  /** How many decimals. Without it: the cents of a currency, and at most two for anything else. */
  decimals?: number;
  /** A thousand and more in short: 1.2K, 3.4M. A percentage has no short form. */
  compact?: boolean;
  /** Written right before and right after, as typed. */
  prefix?: string;
  suffix?: string;
}

/** The names `format` takes. */
export const NUMBER_FORMATS = ['number', 'currency', 'percent', 'percent100', 'raw'];

/** What a dashboard says once for all its numbers. */
export type DashboardNumbers = Pick<NumberFormat, 'currency' | 'decimals' | 'compact'>;

/** The language everything on this page is written like: `de-DE` writes 1.234,56. Nothing: as the reader's browser does. */
let language: string | undefined;

/** Writes the numbers, the dates and the names of countries of this page like a language, from now on. One nobody knows is none. */
export function writeLike(tag: string | undefined): void {
  try {
    language = tag ? Intl.NumberFormat.supportedLocalesOf(tag)[0] : undefined;
  } catch {
    language = undefined;
  }
}

export const writtenLike = (): string | undefined => language;

/** Making one of the browser's own writers takes far longer than writing with it, and a table writes thousands of cells: each is made
 *  once, for its settings and the language of the page. */
export function keptWriter<How, Writer>(make: (language: string | undefined, how: How) => Writer): (how: How) => Writer {
  const kept = new Map<string, Writer>();
  return (how) => {
    const key = JSON.stringify([language, how]);
    const writer = kept.get(key) ?? make(language, how);
    kept.set(key, writer);
    return writer;
  };
}
const numberWriter = keptWriter((like, how: Intl.NumberFormatOptions) => new Intl.NumberFormat(like, how));

const WRAPPED_NUMBER = /^(-?)\s*(?:[A-Z]{3}\s|[^\w\s.+-])?\s*([-+]?(?:\d[\d,]*)?\.?\d+(?:[eE][+-]?\d+)?)\s*(?:[A-Z]{3}|[^\w\s.+-])?$/;

/** The number in a cell, whatever box the driver put it in (`"1234.50"`, `"$1,234.50"`), or null when it is something else. */
export function numberIn(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'string') return null;
  const found = WRAPPED_NUMBER.exec(value.trim());
  const n = found ? Number(found[1] + found[2].replace(/,/g, '')) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** One value in its format. Nothing stays nothing, and what is no number is shown as it came. */
export function writeNumber(value: unknown, how: NumberFormat = {}): string {
  if (value === null || value === undefined || value === '') return '';
  const n = how.format === 'raw' ? null : numberIn(value);
  return (how.prefix ?? '') + (n === null ? asItIs(value) : written(n, how, false)) + (how.suffix ?? '');
}

/** A number added up in binary has digits its parts did not have, as 0.1 + 0.2 = 0.30000000000000004: these are left out. */
const asItIs = (value: unknown): string =>
  typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value) ? String(Number(value.toPrecision(15))) : String(value);

/** The same at the end of a scale or on an axis: with the decimals the number has and no more, €20,000 and not €20,000.00. */
export function writeTick(value: unknown, how: NumberFormat = {}): string {
  const n = numberIn(value);
  if (n === null) return writeNumber(value, how);
  return (how.prefix ?? '') + (how.format === 'raw' ? String(Number(n.toFixed(6))) : written(n, how, true)) + (how.suffix ?? '');
}

function written(value: number, how: NumberFormat, isTick: boolean): string {
  const isShare = how.format === 'percent' || how.format === 'percent100';
  const shown = how.format === 'percent' ? value * 100 : value;
  const isShort = how.compact === true && !isShare && Math.abs(value) >= 1000;
  const isMoney = how.format === 'currency';

  let [least, most] = [0, isShort ? 1 : 2];
  if (isTick) most = isShort ? 2 : decimalsIn(shown);
  else if (isWhole(how.decimals)) least = most = Math.min(how.decimals, 10);
  else if (isMoney && !isShort) least = most = centsOf(how.currency);

  // 0.0004 is not nothing: a small number keeps its first two digits when nobody said how many decimals.
  const isTiny = !isTick && !isWhole(how.decimals) && !isMoney && shown !== 0 && Math.abs(shown) < 0.005;
  const digits: Intl.NumberFormatOptions = isTiny
    ? { maximumSignificantDigits: 2 }
    : { minimumFractionDigits: least, maximumFractionDigits: most };
  // What rounds to nothing has no sign.
  const n = !isTiny && Number(shown.toFixed(most)) === 0 ? 0 : value;
  const options: Intl.NumberFormatOptions = { ...digits, ...(isShort ? { notation: 'compact' } : {}) };

  if (isShare) return numberWriter({ ...options, style: 'percent' }).format(how.format === 'percent100' ? n / 100 : n);
  if (!isMoney || !how.currency) return numberWriter(options).format(n);
  try {
    return numberWriter({ ...options, style: 'currency', currency: how.currency }).format(n);
  } catch {
    return `${how.currency} ${numberWriter(options).format(n)}`; // not a code anybody knows
  }
}

const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Two for most, none for the yen. */
const centsOf = keptWriter((_, currency: string | undefined): number => {
  if (!currency) return 2;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
});

/** The decimals a number has, six at most: a computer's 0.30000000000000004 has one. */
function decimalsIn(n: number): number {
  const [, decimals = ''] = String(Number(n.toFixed(6))).split('.');
  return Math.min(decimals.length, 6);
}

/**
 * How the numbers of a column are written on a dashboard: as its widget says, and for what that leaves out, as the dashboard says
 * for all of them. A name that says its currency (`price_usd`) is right before the dashboard is. Orders and customers are whole,
 * whatever decimals the amounts beside them have; an id is no number to shorten.
 */
export function inDashboard<T extends NumberFormat>(how: T, name: string, values: unknown[], dashboard: DashboardNumbers): T {
  const format = how.format || 'number';
  if (!['number', 'currency', 'percent', 'percent100'].includes(format)) return how;
  const isShare = format === 'percent' || format === 'percent100';
  const isCounted = format === 'number' && values.every((v) => Number.isInteger(numberIn(v) ?? 0));
  const currency = format === 'currency' ? currencyOfName(name) ?? dashboard.currency : undefined;
  const all: DashboardNumbers = {
    ...(currency ? { currency } : {}),
    ...(!isShare && dashboard.compact ? { compact: true } : {}),
    ...(!isCounted && dashboard.decimals !== undefined ? { decimals: dashboard.decimals } : {}),
  };
  const own = Object.fromEntries(Object.entries(how).filter(([, v]) => v !== undefined && v !== ''));
  return { ...how, ...all, ...own };
}

// ── What a column's name and values say ─────────────────────────────────────

/** What a name says its numbers are: money, a share of something, a name in digits (an id, a year), or nothing. */
export type NamedKind = 'currency' | 'share' | 'raw' | '';

/** The words of a name, in lower case: `ShipCountry` and `ship_country` are the same two. */
export const wordsOf = (name: string): string[] =>
  String(name ?? '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9%€£¥$]+/).filter(Boolean);

const MONEY = new Set([
  'price', 'amount', 'cost', 'revenue', 'salary', 'wage', 'fee', 'charge', 'payable', 'payment', 'income', 'expense', 'balance',
  'sales', 'profit', 'earnings', 'discount', 'tax', 'taxes', 'spend', 'owed', 'billed', 'invoiced', 'margin', 'mrr', 'arr', 'aov',
  'gmv', 'cogs', 'budget', 'freight', 'turnover', 'subtotal',
]);
const SHARE = new Set(['pct', 'percent', 'percentage', 'rate', 'share', '%']);
/** A share as well, where the number is a fraction: 0.93 of the quota, a churn of 0.02, 0.12 more than last year. */
const FRACTION = new Set([
  'ratio', 'attainment', 'achievement', 'churn', 'retention', 'conversion', 'utilization', 'utilisation', 'occupancy', 'uptime', 'growth', 'vs',
]);
const COUNT = new Set([
  'count', 'number', 'qty', 'quantity', 'units', 'orders', 'tickets', 'deals', 'customers', 'sessions', 'days', 'hours', 'minutes',
]);
/** A rate that is no share: what an hour costs, and what one currency is worth in another. */
const PAID_BY = new Set(['hourly', 'daily', 'hour', 'day', 'pay']);
const MEASURED_BY = new Set(['exchange', 'fx', 'heart', 'frame', 'bit']);
/** The last word of a number that is a name: nobody adds up years or writes an order 10,248. */
const NAMES = new Set(['id', 'key', 'code', 'zip', 'zipcode', 'postcode', 'postal', 'year', 'phone', 'no', 'nr', 'number', 'lat', 'latitude', 'lng', 'lon', 'longitude']);
/** `revenue_this_year` holds revenue: these words before `year` say when. */
const WHEN = new Set(['this', 'last', 'next', 'previous', 'prior', 'current', 'per']);
const AGGREGATES = new Set(['sum', 'avg', 'average', 'min', 'max', 'median', 'mean', 'grand', 'sub', 'the', 'of']);
const SIGNS: Record<string, string> = { '€': 'EUR', euro: 'EUR', euros: 'EUR', '£': 'GBP', '¥': 'JPY', $: 'USD' };

/**
 * Two names say for certain that their numbers are counted to a hundred, because the Canvas gave them: the percentage of the rows
 * that meet a condition (`pct_of_rows_returned`), and a sum or a count read as its part of all of them (`amount_sum_pct`).
 */
export const countsToHundred = (name: string): boolean =>
  /^pct_of_rows(_|$)|(^count|_(sum|avg|min|max|median|count|count distinct))(_where_\w+)?_pct$/i.test(name);

/** What a column of this name holds, read word by word: `total_amount_sum` is total, amount and sum. */
export function kindOfName(name: string): NamedKind {
  if (countsToHundred(name)) return 'share';
  const words = wordsOf(name);
  const all = words.length > 2 && words[words.length - 1] === 'year' && WHEN.has(words[words.length - 2]) ? words.slice(0, -2) : words;
  const has = (set: Set<string>) => all.some((w) => set.has(w) || (w.length > 3 && w.endsWith('s') && set.has(w.slice(0, -1))));
  if (all.length > 1 && NAMES.has(all[all.length - 1])) return 'raw';
  if (all.length === 1 && all[0] !== 'number' && NAMES.has(all[0])) return 'raw';
  const rate = all.indexOf('rate');
  if (rate > 0 && PAID_BY.has(all[rate - 1])) return 'currency';
  if (rate > 0 && MEASURED_BY.has(all[rate - 1])) return '';
  if (all.some((w) => SHARE.has(w)) || /%/.test(name)) return 'share';
  if (namesCount(name)) return '';
  if (has(MONEY) || all.some((w) => SIGNS[w] !== undefined || /[€£¥$]/.test(w))) return 'currency';
  // A value, a total or a pay of something is money; one that stands alone says nothing.
  const said = all.filter((w) => !AGGREGATES.has(w));
  return said.length > 1 && ['value', 'total', 'pay'].includes(said[said.length - 1]) ? 'currency' : '';
}

/** A number of these is worked out from many, and their sum says nothing: an average, a price, a share, a rank. */
const NO_PART = new Set([
  'avg', 'average', 'mean', 'median', 'min', 'minimum', 'max', 'maximum', 'distinct', 'unique', 'aov', 'arpu', 'asp', 'price', 'score',
  'rating', 'ratio', 'age', 'rank', 'running', 'cumulative', 'change', 'moving', 'per', 'temperature', 'discount', 'dso',
]);
/** The parts of a whole: `share_pct`, and a sum or a count read as a percent of all. */
const isPartOfWhole = (name: string) => wordsOf(name).includes('share') || /_(sum|count)_pct$/i.test(name);

/** Do the numbers of a column add up to something, as amounts, counts and the parts of a whole do? */
export function addsUp(name: string): boolean {
  const words = wordsOf(name);
  if (words.some((w) => NO_PART.has(w)) || /\bunit (cost|value|margin)/.test(words.join(' '))) return false;
  const kind = kindOfName(name);
  return kind === 'share' ? isPartOfWhole(name) : kind !== 'raw';
}

const GOALS = new Set(['goal', 'target', 'quota', 'plan', 'budget', 'objective']);
const LIMITS = new Set(['capacity', 'limit', 'maximum']);
/** `pct_of_target`, `over_budget` and `goal_attainment` measure against a goal, and are none. */
const AGAINST = new Set([
  'of', 'vs', 'versus', 'to', 'from', 'over', 'under', 'above', 'below', 'minus', 'per', 'pct', 'percent', 'rate', 'share', 'gap', 'variance',
  'difference', 'diff', 'delta', 'remaining', 'left', 'used', 'reached', 'achieved', 'achievement', 'attained', 'attainment', 'progress',
]);

function namesOne(name: string, of: Set<string>): boolean {
  const words = wordsOf(name);
  while (words.length > 1 && AGGREGATES.has(words[words.length - 1])) words.pop();
  const isFirst = of === GOALS && ['goal', 'target'].includes(words[0]); // `target_revenue`, and not `plan_price`
  return (isFirst || of.has(words[words.length - 1])) && !words.some((w) => AGAINST.has(w));
}

/** Is it how much there should be: `target`, `revenue_goal`, `budget_sum`? */
export const namesGoal = (name: string): boolean => namesOne(name, GOALS);

/** Is it how much there can be: `capacity`, `credit_limit`? */
export const namesLimit = (name: string): boolean => namesOne(name, LIMITS);

const BAD_NEWS = new Set([
  'cost', 'cogs', 'expense', 'refund', 'refunded', 'churn', 'churned', 'complaint', 'defect', 'error', 'failure', 'failed', 'overdue',
  'late', 'delay', 'delayed', 'debt', 'cancelled', 'canceled', 'cancellation', 'loss', 'losses', 'outage', 'incident', 'downtime', 'scrap', 'bounce',
  'dso',
]);
/** `cost_savings`, `errors_fixed`, `not_overdue`: less of the bad. */
const LESS_OF_IT = new Set(['not', 'no', 'without', 'saving', 'savings', 'saved', 'avoided', 'recovered', 'resolved', 'fixed', 'prevented', 'reduction']);

/** Is more of it worse: `shipping_cost`, `late_orders`, `error_rate`? */
export function namesBadNews(name: string): boolean {
  const words = wordsOf(name);
  return words.some((w) => BAD_NEWS.has(w) || (w.endsWith('s') && BAD_NEWS.has(w.slice(0, -1)))) && !words.some((w) => LESS_OF_IT.has(w));
}

const CURRENCY_CODES = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'INR', 'AUD', 'CAD', 'CHF', 'SEK', 'NOK', 'DKK', 'BRL', 'RUB', 'KRW', 'SGD', 'HKD', 'MXN', 'ZAR',
  'TRY', 'PLN', 'THB', 'NZD', 'TWD', 'ILS', 'AED', 'SAR', 'CZK', 'HUF', 'RON', 'BGN', 'HRK', 'ISK', 'IDR', 'PHP', 'MYR', 'VND', 'UAH',
  'BTC', 'ETH',
]);

/** Does a name count something: orders, units, days? */
export const namesCount = (name: string): boolean => wordsOf(name).some((w) => COUNT.has(w));

/** The currency a name gives: `price_eur`, `Amount (€)`, `revenue_usd_2024`. */
export function currencyOfName(name: string): string | undefined {
  for (const word of wordsOf(name).reverse()) {
    if (CURRENCY_CODES.has(word.toUpperCase())) return word.toUpperCase();
    const sign = SIGNS[word] ?? SIGNS[/[€£¥$]/.exec(word)?.[0] ?? ''];
    if (sign) return sign;
  }
  return undefined;
}

/** Is it measured against a goal: `pct_of_target`, `quota_attainment`? Then it can well be more than all of it. */
const isAgainstGoal = (words: string[]): boolean =>
  words.some((w) => w === 'attainment' || w === 'achievement') || (words.some((w) => SHARE.has(w)) && words.some((w) => GOALS.has(w)));

/**
 * The format a column of numbers is written in when nobody chose one: what its name says, and what its values make of it. A
 * share between -1 and 1 is a fraction (0.34 is 34%), up to 2 where it is measured against a goal; any other is already counted to
 * a hundred, as is one whose name says so. A discount or a margin that never leaves that range is a share too. `label` is what the author calls it: `Profit margin (%)` is no money.
 */
export function formatOfColumn(name: string, values: unknown[], label?: unknown): NumberFormat {
  if (countsToHundred(name)) return { format: 'percent100' };
  const numbers = values.map(numberIn).filter((n): n is number => n !== null);
  const all = wordsOf(name);
  const most = isAgainstGoal(all) ? 2 : 1;
  const isFraction = numbers.length > 0 && numbers.every((n) => Math.abs(n) <= most);
  const hasDecimals = numbers.some((n) => !Number.isInteger(n));
  const kind = typeof label === 'string' && kindOfName(label) === 'share' ? 'share' : kindOfName(name);
  const isShare = kind === 'share'
    || (kind === 'currency' && isFraction && hasDecimals && all.some((w) => ['discount', 'margin', 'markup', 'tax'].includes(w)))
    || (kind === '' && isFraction && hasDecimals && all.some((w) => FRACTION.has(w)));
  if (isShare) return { format: isFraction ? 'percent' : 'percent100' };
  // `last_year` with cents in it is no year.
  if (kind === 'raw' && !(hasDecimals && all[all.length - 1] === 'year')) return { format: 'raw' };
  // How much is in all is money when it has cents, and a count when it has not.
  const isMoney = kind === 'currency' || (kind === '' && hasDecimals && all.filter((w) => !AGGREGATES.has(w)).join() === 'total');
  if (!isMoney) return { format: 'number' };
  const currency = currencyOfName(name) ?? (typeof label === 'string' ? currencyOfName(label) : undefined);
  return currency ? { format: 'currency', currency } : { format: 'currency' };
}
