/**
 * What a column is called when nobody gave it a name for the reader: the header of a table, the title of a tile.
 *
 * A name written the way a query or a database writes one is written the way a reader writes it: `revenue_this_year` is "Revenue
 * this year", `growth_pct` "Growth %", `ShipCountry` "Ship country", `ORDER_ID` "Order ID". What a query puts behind a column it
 * summarizes is said in words, and a sum is called after what it adds up: `total_amount_sum` is "Total amount", `UnitPrice_avg`
 * "Average unit price", `amount_sum_running` "Amount running total", `order_ts_max` "Latest order date". Who counts ids counts
 * what they stand for: `order_id_count` is "Order count". A percentage of rows is named by its condition: `pct_of_rows_returned`
 * is "% returned", and a sum of some of the rows by its own: `amount_sum_where_status_paid` is "Amount where status paid". Any other
 * name, one with a blank in it or a single word, was written for the reader already and is kept.
 *
 * This file stands in two places, word for word, as `number-format.ts` does: change both. `ReaderNames.java` says the same
 * for the words the exporter writes into a page.
 *
 * Pure: `npm test` asks it directly, see column-titles.test.ts.
 */

/** Lower case, digits and `_`: the way a query names a column. */
const QUERY_NAME_RX = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
/** The other ways a database names one: `ShipCountry`, `orderDate`, `Unit_Price`, and all capitals with `_`. */
const DATABASE_NAME_RX = /^(?=.*[a-z0-9][A-Z]|.*[A-Z]{2}[a-z]{2}|.*_)[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/;

/** Words a reader writes otherwise. */
const WORDS: Record<string, string> = { pct: '%', id: 'ID', ids: 'IDs', sku: 'SKU', csat: 'CSAT', sla: 'SLA', kpi: 'KPI', ts: 'date' };

/** A column a query summarized: `<column>_<summary>`, and how the summary is read (`sql-builder.ts`). */
const SUMMARIZED_RX = /^(.+)_(sum|avg|min|max|median|count|count distinct)(?:_(pct|running|change|rank|moving))?$/;
/** The rows of a condition, of a hundred: `pct_of_rows_returned`, `pct_of_rows_total_amount_over_100` (`percent-of-rows.ts`). */
const PERCENT_RX = /^pct_of_rows(?:_(.+))?$/;
/** A summary of the rows of a condition: `count_where_status_returned`, `amount_sum_where_status_paid_running`. */
const CONDITION_RX = /^(count|.+_(?:sum|avg|min|max|median|count|count distinct))_where_(.+?)(?:_(pct|running|change|rank|moving))?$/;
/** The largest of these is the latest one. */
const TIME_RX = /(^|_)(ts|time|date|at|day|month|year)$/i;
const SUMMARIES: Record<string, (what: string) => string> = {
  sum: (what) => what,
  avg: (what) => `average ${what}`,
  min: (what) => `minimum ${what}`,
  max: (what) => `maximum ${what}`,
  median: (what) => `median ${what}`,
  count: (what) => `${what} count`,
  'count distinct': (what) => `distinct ${what} count`,
};
const READINGS: Record<string, string> = { pct: ' %', running: ' running total', change: ' change', rank: ' rank', moving: ' moving average' };

/** A name as a query writes it: `ShipCountry` is `ship_country`. null: it is one for the reader. Letters that stand for words keep
 *  their capitals: `TotalUSD` is `total_USD`. */
function asQueryName(name: string): string | null {
  if (QUERY_NAME_RX.test(name)) return name;
  if (!DATABASE_NAME_RX.test(name)) return null;
  const isAllCapitals = !/[a-z]/.test(name);
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z][a-z]{2})/g, '$1_$2').split('_')
    .map((word) => (!isAllCapitals && /^[A-Z][A-Z0-9]+$/.test(word) && !WORDS[word.toLowerCase()] ? word : word.toLowerCase())).join('_');
}

const inWords = (name: string): string => name.split('_').map((word) => WORDS[word] ?? word).join(' ');
/** A condition in a name. A name has no point and no dash in it: "over 99 5" is over 99.5, and "after 2026 01 31" is after that day. */
const conditionInWords = (name: string): string => inWords(name).replace(/\b(\d{4}) (\d\d) (\d\d)\b/g, '$1-$2-$3')
  .replace(/\b(over|under|least|up to|than|equal) (minus )?(\d+) (\d+)$/, '$1 $2$3.$4').replace(/\bminus (?=\d)/g, '-');

/** @returns the reader's header for a column named `field`, or null when the name is one already */
export function readerTitle(field: string): string | null {
  const percent = PERCENT_RX.exec(field);
  if (percent) return '% ' + conditionInWords(percent[1] ?? 'of_rows');
  const [, summed, rows, rowsReading] = CONDITION_RX.exec(field) ?? [];
  if (summed) return `${readerTitle(summed) ?? summed} where ${conditionInWords(rows)}${rowsReading ? READINGS[rowsReading] : ''}`;
  const [, column, summary, reading] = SUMMARIZED_RX.exec(field) ?? [];
  const written = column ?? field, name = asQueryName(written) ?? written;
  const isQueryName = asQueryName(written) !== null;
  if (!isQueryName && !summary) return null;
  const counted = summary?.startsWith('count') ? name.replace(/_id$/, '') : name;
  const words = isQueryName ? inWords(counted) : name;
  const isTime = TIME_RX.test(name) && (summary === 'min' || summary === 'max');
  const title = (isTime ? `${summary === 'max' ? 'latest' : 'first'} ${words}` : summary ? SUMMARIES[summary](words) : words) + (reading ? READINGS[reading] : '');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** What to call a column that is summarized on the spot, by its own name: "Total amount" is "Average total amount" then. One that says it
 *  already keeps its name: the smallest "Minimum salary" is one. */
export function titleOfSummary(title: string, summary: string): string {
  const says = SUMMARIES[summary]?.('').trim();
  if (says && title.toLowerCase().startsWith(`${says} `)) return title;
  const counted = summary.startsWith('count') ? title.replace(/ ID$/, '') : title;
  const inside = /^[A-Z][a-z]/.test(counted) ? counted.charAt(0).toLowerCase() + counted.slice(1) : counted;
  const said = SUMMARIES[summary]?.(inside) ?? title;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** What to call a column in front of a reader. */
export const nameForReader = (field: string): string => readerTitle(field) ?? field;
