// ANSI SQL only — no vendor branch in this file; vendor forms live in
// `../sql-dialects.ts`.
//
// Database probes: cardinality, date range, numeric range. And what the values of a column say it is (`hintOf`).
// All cached per (connectionId, schema-qualified table) with a 5-min TTL so repeat clicks
// during a canvas edit session don't re-run `COUNT(DISTINCT)` or `MIN/MAX`.

import { executeQuery, getConnectionType } from "@/lib/rb-api";
import { quoteIdent, dialectFor, datetimeExpr, limitClause, type SqlDialect } from "../sql-dialects";
import { rowsFrom } from "../sql-text";
import { tableKey, type TableRef } from "../table-ref";
import { isCountry, isState, isTemporalByName, type CardinalityMap } from "./classification";
import { isWrittenAsPlace, type MapRegion } from "../places";
import type { ColumnSchema, SemanticHint } from "../types";

export type { CardinalityMap };

// THE RULE: every query below is ANSI SQL, the same text on all nine vendors.
// The three things ANSI cannot say — quoting a name (`quoteIdent`), naming the
// table the rows come from (`rowsFrom`) and reading a datetime out of a column that may hold an epoch (`datetimeExpr`) — come from
// `sql-dialects.ts`, the vendor layer. There is no vendor check in this file.
//
// Each probe's SQL is a pure function of its inputs (`cardinalitySql`,
// `dateRangeSql`, `numericRangeSql`), exported so the tests
// read exactly the text the probe sends, for every vendor, without a database.
//
// Quoting matters for the aliases too: Oracle and Db2 fold an unquoted alias to
// upper case, so `AS minv` came back as the column `MINV` and `row.minv` was
// undefined — the date and numeric probes simply returned null there, and every
// bucket and bin width fell back to a guess. The aliases are quoted now.
//
// The dialect is derived per call from getConnectionType(connectionId), so the
// same probe works regardless of which database the canvas is connected to.
//
// Every probe takes the table as a `TableRef | string`: a bare name means the
// connection's default schema, which is what a probe was always given, so a
// caller that passes a string keeps the SQL and the cache key it had.

const CARDINALITY_CACHE: Map<string, { at: number; data: CardinalityMap }> = new Map();
const CARDINALITY_TTL_MS = 5 * 60 * 1000;

function cacheKey(connectionId: string, table: TableRef | string): string {
  return `${connectionId}\u0000${(typeof table !== "string" && table.sql) || tableKey(table)}`;
}

/**
 * The one-round-trip distinct-count query: one `COUNT(DISTINCT c) AS c` per
 * column. ANSI on every vendor, and the alias is the column's own name so the
 * result row is read by column name.
 */
export function cardinalitySql(
  table: TableRef | string,
  columnNames: string[],
  dialect: SqlDialect,
): string {
  const selects = columnNames
    .map((c) => `COUNT(DISTINCT ${quoteIdent(c, dialect)}) AS ${quoteIdent(c, dialect)}`)
    .join(", ");
  const { head, from } = rowsFrom(table, dialect);
  return `${head}SELECT ${selects} FROM ${from}`;
}

/**
 * Probe distinct-value counts for a batch of columns with a single SQL round-trip.
 *   SELECT COUNT(DISTINCT "A") AS "A", COUNT(DISTINCT "B") AS "B" FROM "table"
 *
 * Returns a `{col: number}` map. Columns that fail individually return 0.
 * Cached per `(connectionId, table reference)` with a 5-min TTL. Unknown columns
 * (not in cache) trigger a single batched query covering only the missing ones;
 * their results are merged back into the cache.
 */
export async function probeCardinality(
  connectionId: string,
  table: TableRef | string,
  columnNames: string[],
): Promise<CardinalityMap> {
  if (columnNames.length === 0) return {};

  const key = cacheKey(connectionId, table);
  const entry = CARDINALITY_CACHE.get(key);
  const now = Date.now();
  const cached = entry && now - entry.at < CARDINALITY_TTL_MS ? entry.data : {};
  const dialect = dialectFor(getConnectionType(connectionId));

  const missing = columnNames.filter((c) => !(c in cached));

  if (missing.length === 0) {
    const out: CardinalityMap = {};
    for (const c of columnNames) out[c] = cached[c];
    return out;
  }

  const sql = cardinalitySql(table, missing, dialect);

  let fetched: CardinalityMap = {};
  try {
    const res = await executeQuery(connectionId, sql);
    const row = res.data[0] || {};
    for (const c of missing) {
      const v = row[c];
      fetched[c] = typeof v === "number" ? v : Number(v) || 0;
    }
  } catch {
    fetched = Object.fromEntries(missing.map((c) => [c, 0]));
  }

  const merged = { ...cached, ...fetched };
  CARDINALITY_CACHE.set(key, { at: now, data: merged });

  const out: CardinalityMap = {};
  for (const c of columnNames) out[c] = merged[c] ?? 0;
  return out;
}


/**
 * Probe the MIN/MAX of a date column to pick a time bucket sized to the data range.
 * Returns null if the query fails or the column has no rows.
 */
export function dateRangeSql(
  table: TableRef | string,
  column: string,
  dialect: SqlDialect,
): string {
  // The value read is `datetimeExpr(column)`, not the raw column: a JDBC driver
  // commonly writes a LocalDateTime to SQLite as BIGINT epoch ms, and a raw
  // MIN/MAX then returns an integer that `guessTimeBucket(string)` mis-parses
  // via `new Date(...)`. The vendor layer decodes it where that happens and
  // hands back the column itself everywhere else.
  const value = datetimeExpr(column, dialect);
  const { head, from } = rowsFrom(table, dialect);
  return `${head}SELECT MIN(${value}) AS ${quoteIdent("minv", dialect)}, MAX(${value}) AS ${quoteIdent("maxv", dialect)}`
    + ` FROM ${from} WHERE ${quoteIdent(column, dialect)} IS NOT NULL`;
}

export async function probeDateRange(
  connectionId: string,
  table: TableRef | string,
  column: string,
): Promise<{ min: string; max: string } | null> {
  try {
    const dialect = dialectFor(getConnectionType(connectionId));
    const sql = dateRangeSql(table, column, dialect);
    const res = await executeQuery(connectionId, sql);
    const row = res.data[0];
    if (!row || row.minv == null || row.maxv == null) return null;
    return { min: String(row.minv), max: String(row.maxv) };
  } catch {
    return null;
  }
}

/**
 * Probe MIN/MAX of a numeric column — used by the numeric-binning path to
 * pick a nice bin width via `nicerBinWidth(min, max)`. Returns null if the
 * query fails or the column has no rows.
 */
export function numericRangeSql(
  table: TableRef | string,
  column: string,
  dialect: SqlDialect,
): string {
  const c = quoteIdent(column, dialect);
  const { head, from } = rowsFrom(table, dialect);
  return `${head}SELECT MIN(${c}) AS ${quoteIdent("minv", dialect)}, MAX(${c}) AS ${quoteIdent("maxv", dialect)}`
    + ` FROM ${from} WHERE ${c} IS NOT NULL`;
}

export async function probeNumericRange(
  connectionId: string,
  table: TableRef | string,
  column: string,
): Promise<{ min: number; max: number } | null> {
  try {
    const dialect = dialectFor(getConnectionType(connectionId));
    const sql = numericRangeSql(table, column, dialect);
    const res = await executeQuery(connectionId, sql);
    const row = res.data[0];
    if (!row || row.minv == null || row.maxv == null) return null;
    const min = Number(row.minv);
    const max = Number(row.maxv);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    return { min, max };
  } catch {
    return null;
  }
}

/** One value (or one pair, for a key of two columns) that stands on more than one row, and no more than one: no row back, and
 *  each value stands once. Empty values are left out: they are linked with nothing. */
export function valueTwiceSql(table: TableRef | string, key: readonly string[], dialect: SqlDialect): string {
  const columns = key.map((c) => quoteIdent(c, dialect));
  const { head, from } = rowsFrom(table, dialect);
  const sql = `SELECT ${columns.join(", ")} FROM ${from} WHERE ${columns.map((c) => `${c} IS NOT NULL`).join(" AND ")}`
    + ` GROUP BY ${columns.join(", ")} HAVING COUNT(*) > 1`;
  return head + limitClause(sql, 1, dialect);
}

/** How long a list of columns waits for this answer. A big table may take longer: the answer is kept for the next time it opens. */
const VALUE_TWICE_PATIENCE_MS = 10 * 1000;
const VALUE_TWICE_CACHE: Map<string, { at: number; answer: Promise<boolean | null>; said?: boolean | null }> = new Map();
const valueTwiceKey = (connectionId: string, table: TableRef | string, key: readonly string[]) => `${cacheKey(connectionId, table)}\u0000${key.join("\u0000")}`;

/** Whether a value stands twice in this key, asked once in five minutes. Null when the database did not say, or not in time. */
export async function hasValueTwice(connectionId: string, table: TableRef | string, key: readonly string[]): Promise<boolean | null> {
  const at = valueTwiceKey(connectionId, table, key);
  let entry = VALUE_TWICE_CACHE.get(at);
  if (!entry || Date.now() - entry.at >= CARDINALITY_TTL_MS) {
    const sql = valueTwiceSql(table, key, dialectFor(getConnectionType(connectionId)));
    // What it said last stays known until it says something new.
    const asked: { at: number; answer: Promise<boolean | null>; said?: boolean | null } = { at: Date.now(), answer: executeQuery(connectionId, sql).then((r) => r.data.length > 0, () => null), said: entry?.said };
    void asked.answer.then((twice) => { asked.said = twice ?? asked.said; });
    entry = asked;
    VALUE_TWICE_CACHE.set(at, entry);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<null>((done) => { timer = setTimeout(() => done(null), VALUE_TWICE_PATIENCE_MS); });
  return Promise.race([entry.answer, tooLong]).finally(() => clearTimeout(timer));
}

/** The same without asking: what the database has said of this key already; null when nobody asked, or it did not say. */
export const saidValueTwice = (connectionId: string, table: TableRef | string, key: readonly string[]): boolean | null =>
  VALUE_TWICE_CACHE.get(valueTwiceKey(connectionId, table, key))?.said ?? null;

// ────────────────────────────────────────────────────────────────────────────
// What the values of a column say it is: each value is held against the pattern of
// each type, and a type claims the column when enough of them match.
// ────────────────────────────────────────────────────────────────────────────

/** Hit-rate threshold each type must clear to "claim" a column. Higher for
 *  tight patterns (URL, email), lower for codes-from-a-known-set (state,
 *  country) which can legitimately have rows that don't match. */
const FINGERPRINT_THRESHOLDS: Record<Exclude<SemanticHint, "text">, number> = {
  url:        0.95,
  image_url:  0.95,
  avatar_url: 0.95,
  email:      0.95,
  json:       0.95,
  state:      0.70,
  country:    0.70,
  city:       0.70,
  zip_code:   0.80,
  latitude:   0.95,
  longitude:  0.95,
  currency:   0.90,
  percentage: 0.90,
};

const EMAIL_VALUE_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_VALUE_RX = /^https?:\/\/[^\s]+$/i;
const IMAGE_URL_VALUE_RX = /^https?:\/\/[^\s]+\.(png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i;
const ZIP_US_VALUE_RX = /^\d{5}(-\d{4})?$/;
/** "SW1A1AA": a short word is no zip code. */
const ZIP_OTHER_VALUE_RX = /^(?=.*\d)[A-Z0-9]{3,10}$/;
const JSON_START_RX = /^\s*[\[{]/;

interface PredicateSample {
  /** How many non-null samples were tested. */
  n: number;
  /** Hits per semantic type. */
  hits: Partial<Record<Exclude<SemanticHint, "text">, number>>;
}

function testValue(v: string, sample: PredicateSample): void {
  sample.n++;
  if (EMAIL_VALUE_RX.test(v)) sample.hits.email = (sample.hits.email ?? 0) + 1;
  if (URL_VALUE_RX.test(v)) sample.hits.url = (sample.hits.url ?? 0) + 1;
  if (IMAGE_URL_VALUE_RX.test(v)) sample.hits.image_url = (sample.hits.image_url ?? 0) + 1;
  if (JSON_START_RX.test(v)) {
    try { JSON.parse(v); sample.hits.json = (sample.hits.json ?? 0) + 1; } catch { /* ignore */ }
  }
  const upper = v.trim().toUpperCase();
  if (isWrittenAsPlace("world_countries", v)) sample.hits.country = (sample.hits.country ?? 0) + 1;
  if (isWrittenAsPlace("us_states", v)) sample.hits.state = (sample.hits.state ?? 0) + 1;
  if (ZIP_US_VALUE_RX.test(v) || ZIP_OTHER_VALUE_RX.test(upper)) {
    sample.hits.zip_code = (sample.hits.zip_code ?? 0) + 1;
  }
}

function bestHint(sample: PredicateSample): SemanticHint | null {
  if (sample.n === 0) return null;
  // Priority order: image_url before url (image is a stricter url), then
  // email/json/country/state/zip. Threshold check stops at first match.
  const priority: Exclude<SemanticHint, "text">[] = ["image_url", "url", "email", "json", "country", "state", "zip_code", "city"];
  let best: SemanticHint | null = null;
  let bestPct = 0;
  for (const k of priority) {
    const hits = sample.hits[k] ?? 0;
    const pct = hits / sample.n;
    if (pct >= FINGERPRINT_THRESHOLDS[k] && pct > bestPct) {
      best = k;
      bestPct = pct;
    }
  }
  return best;
}

/**
 * What a text column holds, told by its values: a country, a link, an e-mail address. Undefined when they say nothing its name
 * and its type do not say already, and "text" when the name promises a place or a date and the values are neither.
 */
export function hintOf(col: ColumnSchema, values: readonly unknown[]): SemanticHint | undefined {
  const texts = values.filter((v) => v !== null && v !== undefined && v !== "").map(String);
  if (texts.length === 0) return undefined;
  const sample: PredicateSample = { n: 0, hits: {} };
  for (const text of texts) testValue(text, sample);
  const says = bestHint(sample) ?? undefined;
  // CA, DE and IN are countries and states both: the name of the column decides. A word with the letters of a place is none yet: the
  // state of an order can be "OK", and that is Oklahoma.
  const different = [...new Set(texts)];
  const known = (region: MapRegion) => different.filter((text) => isWrittenAsPlace(region, text)).length;
  if (isCountry(col)) return known("world_countries") > 0 || different.length === 1 ? "country" : says === "state" ? says : "text";
  if (isState(col)) return known("us_states") * 2 > different.length ? "state" : says === "country" ? says : "text";
  // A date written as text has a number in it: 2026-01, Q3, week 12.
  if (isTemporalByName(col.columnName)) return texts.filter((t) => /\d/.test(t)).length * 2 >= texts.length ? undefined : says ?? "text";
  return says;
}
