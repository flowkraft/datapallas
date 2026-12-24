/**
 * What a column is called when nobody gave it a name for the reader: the header of a table, the title of a tile.
 *
 * A name written the way a query writes one - lower case, words joined by `_` - is written the way a reader writes it
 * (`revenue_this_year` is "Revenue this year", `growth_pct` is "Growth %"). What a query puts behind a column it summarizes is
 * said in words, and a sum is called after what it adds up: `total_amount_sum` is "Total amount", `UnitPrice_avg` "Average
 * UnitPrice", `amount_sum_running` "Amount running total", `order_ts_max` "Latest order time". Who counts ids counts what they
 * stand for: `order_id_count` is "Order count". Any other name was written for the reader already and is kept.
 *
 * This file stands in two places, word for word, as `number-format.ts` does: change both. `ReaderNames.java` says the same
 * for the words the exporter writes into a page.
 *
 * Pure: `npm test` asks it directly, see column-titles.test.ts.
 */

/** Lower case, digits and `_`: the way a query names a column. */
const QUERY_NAME_RX = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/** Words a reader writes otherwise. */
const WORDS: Record<string, string> = { pct: '%', id: 'ID', sku: 'SKU', csat: 'CSAT', sla: 'SLA', kpi: 'KPI', ts: 'time' };

/** A column a query summarized: `<column>_<summary>`, and how the summary is read (`sql-builder.ts`). */
const SUMMARIZED_RX = /^(.+)_(sum|avg|min|max|median|count|count distinct)(?:_(pct|running|change|rank|moving))?$/;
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

/** @returns the reader's header for a column named `field`, or null when the name is one already */
export function readerTitle(field: string): string | null {
  const [, column, summary, reading] = SUMMARIZED_RX.exec(field) ?? [];
  const name = column ?? field;
  const isQueryName = QUERY_NAME_RX.test(name);
  if (!isQueryName && !summary) return null;
  const counted = summary?.startsWith('count') ? name.replace(/_id$/, '') : name;
  const words = isQueryName ? counted.split('_').map((word) => WORDS[word] ?? word).join(' ') : name;
  const isTime = TIME_RX.test(name) && (summary === 'min' || summary === 'max');
  const title = (isTime ? `${summary === 'max' ? 'latest' : 'first'} ${words}` : summary ? SUMMARIES[summary](words) : words) + (reading ? READINGS[reading] : '');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** What to call a column in front of a reader. */
export const nameForReader = (field: string): string => readerTitle(field) ?? field;

/**
 * The column definitions of a table made from `rows`, with a reader's title on each column named the
 * way a query names one. Takes and returns `autoColumnsDefinitions` in the shape it came in (a list,
 * an object by field, or nothing); a definition written as a function makes its own columns and is
 * returned as it is.
 */
export function withReaderTitles(definitions: unknown, rows: any[]): unknown {
  if (typeof definitions === 'function') return definitions;
  if (!Array.isArray(rows) || rows.length === 0 || rows[0] == null || typeof rows[0] !== 'object') return definitions;
  const keyed = definitions != null && typeof definitions === 'object' && !Array.isArray(definitions);
  const listed: any[] = Array.isArray(definitions) ? definitions.map((d) => ({ ...d }))
    : keyed ? Object.entries(definitions as Record<string, any>).map(([field, d]) => ({ field, ...d })) : [];
  let changed = false;
  for (const field of Object.keys(rows[0])) {
    const title = readerTitle(field);
    if (!title) continue;
    let def = listed.find((d) => d?.field === field);
    if (def?.title) continue;
    if (!def) { def = { field }; listed.push(def); }
    def.title = title;
    changed = true;
  }
  if (!changed) return definitions;
  if (!keyed) return listed;
  return Object.fromEntries(listed.map(({ field, ...d }) => [field, d]));
}
