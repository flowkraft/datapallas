// What one column is: a date, a country, a key, a number, a name.
//
// Every question of the form "is this column X?" is answered HERE and nowhere else: `widget-data.ts` reads the columns of a
// widget with it, and the pickers, the panels and the widgets ask the same functions. A second pattern or type check written
// beside its caller has broken the canvas several times: the panel offered no date where the widget had picked one. When an
// answer is wrong, change it here; when a question is missing, add it here.
//
// Four signals, because a JDBC schema says nothing about meaning and none of them is enough alone:
//   1. the type of the column (`normalizeType`, then the `*_TYPES` sets below);
//   2. its name (`order_month` from a query is text, and still a month);
//   3. how many different values it has (`CardinalityMap`): a list to pick from, or a list of everything;
//   4. what its first values look like (`semanticHint`, set by `probes.hintOf`): the values win over the name.
//
// Two questions about dates, not one: `isTemporal` is about the type (may it be formatted as a date?), `isTemporalLike` about
// the use (can it be a time line?).

import type { ColumnSchema, TableSchema } from "../types";
import { namesTime } from "../cell-format";
import { countsToHundred, kindOfName } from "../number-format";

export type ColumnKind =
  | "id"
  | "temporal"
  | "measure"
  | "category-low"
  | "category-high"
  | "boolean"
  | "text-free";

/** Distinct-value threshold above which a string column is "category-high". */
export const CATEGORY_LOW_MAX = 50;

/** Distinct-count map: column name → count. Filled by `probeCardinality`. */
export type CardinalityMap = Record<string, number>;

export const NUMERIC_TYPES = new Set([
  // ── SQLite ──
  "INTEGER", "REAL",
  // ── MySQL / MariaDB ──
  "INT", "TINYINT", "SMALLINT", "MEDIUMINT", "BIGINT",
  "FLOAT", "DOUBLE", "DECIMAL", "NUMERIC", "YEAR",
  // ── SQL Server ──
  "MONEY", "SMALLMONEY",
  // ── PostgreSQL / Supabase ──
  "INT2", "INT4", "INT8", "FLOAT4", "FLOAT8",
  "SERIAL", "BIGSERIAL", "SMALLSERIAL",
  // ── Oracle ──
  "NUMBER", "BINARY_DOUBLE", "BINARY_FLOAT",
  // ── IBM Db2 ──
  "DECFLOAT",
  // ── DuckDB ──
  "HUGEINT", "UINTEGER", "UBIGINT", "UHUGEINT", "USMALLINT", "UTINYINT",
  // ── ClickHouse ──
  "UINT8", "UINT16", "UINT32", "UINT64", "UINT128", "UINT256",
  "INT8", "INT16", "INT32", "INT64", "INT128", "INT256",
  "FLOAT32", "FLOAT64",
  "DECIMAL32", "DECIMAL64", "DECIMAL128", "DECIMAL256",
]);

export const TEMPORAL_TYPES = new Set([
  // ── SQLite ──
  "DATE", "DATETIME", "TIMESTAMP", "TIME",
  // ── MySQL / MariaDB ──
  // (DATE, DATETIME, TIMESTAMP, TIME already listed above)
  // ── SQL Server ──
  "DATETIME2", "DATETIMEOFFSET", "SMALLDATETIME",
  // ── PostgreSQL / Supabase ──
  "TIMESTAMPTZ", "TIMETZ",
  // ── Oracle ──
  // (DATE, TIMESTAMP already listed above)
  // ── IBM Db2 ──
  // (DATE, TIME, TIMESTAMP already listed above)
  // ── DuckDB ──
  // (DATE, TIME, TIMESTAMP, TIMESTAMPTZ already listed above)
  // ── ClickHouse ──
  "DATE32", "DATETIME32", "DATETIME64",
]);

export const BOOLEAN_TYPES = new Set([
  // ── Cross-vendor ──
  "BOOLEAN", "BOOL",
  // ── SQL Server ──
  "BIT",
]);

export const TEXT_FREE_TYPES = new Set([
  // ── Cross-vendor ──
  "CLOB", "TEXT", "BLOB",
  // ── MySQL / MariaDB ──
  "LONGTEXT", "MEDIUMTEXT", "TINYTEXT",
]);

export function normalizeType(typeName: string): string {
  let t = (typeName || "").toUpperCase().trim();
  // Unwrap ClickHouse wrappers: Nullable(Type), LowCardinality(Nullable(Type))
  const wrapperMatch = t.match(/^(?:LOWCARDINALITY\()?NULLABLE\((.+?)\)(\))?$/);
  if (wrapperMatch) t = wrapperMatch[1].trim();
  return t.split("(")[0].trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// ID / PK / FK detection
// ─────────────────────────────────────────────────────────────────────────────

export function isIdColumn(columnName: string, table?: TableSchema): boolean {
  // The percentage of the orders with a promotion code is no code.
  if (countsToHundred(columnName)) return false;
  if (["id", "code", "key"].includes(wordsOf(columnName).pop() ?? "")) return true;
  // One column of a key of several says which row only with the others beside it: the region of a target is a name like any other. A
  // number there, `line_no`, still counts nothing. A date is a date, also as a key.
  const key = table?.primaryKeyColumns ?? [], own = table?.columns.find((c) => c.columnName === columnName);
  if (key.includes(columnName) && own && !isTemporal(own) && (key.length === 1 || isNumeric(own))) return true;
  // FK hint from the JDBC `getImportedKeys` DTO — catches cases where the FK
  // name doesn't match the `/id|code|key$/i` pattern (e.g., `ShipVia` in Orders
  // is an int FK to Shippers but has no `*_id` suffix).
  const fks = table?.foreignKeys;
  if (fks && fks.some((fk) => fk.fkColumnName === columnName)) return true;
  return false;
}

/** `CompanyName`, `job_title`: whether the words of a column end in the name of something. */
export const saysName = (columnName: string): boolean => ["name", "title"].includes(wordsOf(columnName).pop() ?? "");

/** "cities" → "city", `cust_orders` → "order": what one row of a table is called. */
export const oneRowOf = (table: TableSchema): string => (wordsOf(table.tableName).pop() ?? "").replace(/ies$/, "y").replace(/s$/, "");

/** The column a person reads instead of the number of a row: the name of a customer, the title of a book. The plain name first, then the one
 *  that is called like the table (`city_name`, or `city` alone), then the family name of a person (their "title" is a job), then the first one that
 *  says a name. ShipName is none: beside ShipCity and ShipAddress it says where an order goes, and not what the order is called. */
export function nameOfRow(table: TableSchema): ColumnSchema | undefined {
  const texts = table.columns.filter((c) => !c.linked && !isNumeric(c) && !table.primaryKeyColumns?.includes(c.columnName)), names = texts.filter((c) => saysName(c.columnName));
  const isOfAPart = (column: ColumnSchema) => {
    const [part] = wordsOf(column.columnName);
    return part !== one && table.columns.some((c) => c !== column && wordsOf(c.columnName)[0] === part);
  };
  const called = (...words: string[]) => names.find((c) => wordsOf(c.columnName).join(" ") === words.join(" "));
  const one = oneRowOf(table);
  return called("name") ?? called("full", "name") ?? called("display", "name") ?? called(one, "name") ?? texts.find((c) => wordsOf(c.columnName).join(" ") === one)
    ?? called("last", "name") ?? called("title") ?? called(one, "title") ?? names.find((c) => !isOfAPart(c));
}

export function isPK(col: ColumnSchema, table?: TableSchema): boolean {
  return !!table?.primaryKeyColumns?.includes(col.columnName);
}

export function isFK(col: ColumnSchema, table?: TableSchema): boolean {
  return !!table?.foreignKeys?.some((fk) => fk.fkColumnName === col.columnName);
}

// ─────────────────────────────────────────────────────────────────────────────
// Semantic-type predicates — name-regex + type-name heuristics.
// JDBC schemas don't carry user-tagged semantic types, so each predicate
// fires off (a) the semanticHint of the values when present, (b) a name
// regex, (c) a type-family guard that blocks obvious false positives.
// ─────────────────────────────────────────────────────────────────────────────

// ── Geographic name patterns ────────────────────────────────────────────────
// LOGIC-MIRROR of frend/rb-webcomponents/src/shared/map-column-names.ts —
// keyword lists + tokenizer + matcher must stay behavior-identical to the
// web-component copy so the Next.js classifier and the RbMap Svelte component
// agree on what looks like a geographic column. Both sides need these as
// build-time constants; the rsync-to-3-locations deploy pattern makes a single
// source file non-trivial to share, so we mirror the logic here. Diff the two
// files to detect drift.
//
// Why not strict-exact regex? CRM schemas routinely prefix geo columns
// (Orders.ShipCountry, Customers.BillingState, etc.). Strict /^country$/i
// misses all of them. Tokenize camelCase+snake_case and match if the FIRST
// or LAST token is a geo keyword — catches prefix AND suffix forms without
// the over-matching of "any token" (which would e.g. flag
// `contact_country_name` as a country column).
// Not "region": a region column is a sales or world region far more often than a US state
// (EMEA / NA / APAC, Nordics / DACH), and read as a state it drew an empty US map (D11, 2026-10-17).
const STATE_KEYWORDS     = ["state", "province", "us_state"];
const COUNTRY_KEYWORDS   = ["country", "nation", "iso_country", "iso2", "iso3"];
const LATITUDE_KEYWORDS  = ["lat", "latitude"];
const LONGITUDE_KEYWORDS = ["lon", "lng", "long", "longitude"];

/** The words of a name, in lower case: `ShipCountry` and `ship_country` are the same two. */
function wordsOf(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[_\s]+/)
    .map((s) => s.toLowerCase())
    .filter(Boolean);
}

function geoHeadOrTail(name: string, keywords: string[]): boolean {
  const toks = wordsOf(name);
  if (toks.length === 0) return false;
  if (keywords.includes(toks[0]) || keywords.includes(toks[toks.length - 1])) return true;
  // Fallback: some JDBC drivers (SQLite, MySQL with lower_case_table_names)
  // return column names lowercased — `ShipCountry` → `shipcountry` — which
  // destroys the camelCase boundary wordsOf relies on.  Single-token result
  // `shipcountry` won't match the keyword list at head/tail even though the
  // name unambiguously means "country".  Substring anchor on full lowercased
  // name recovers these cases.  Still safe against `contact_country_name`
  // (the classic over-match): that tokenizes to ["contact","country","name"]
  // with ends-with("name"), not "country" — excluded, unchanged behaviour.
  const lower = name.toLowerCase();
  for (const kw of keywords) {
    if (lower.endsWith(kw) || lower.startsWith(kw)) return true;
  }
  return false;
}

const ADDRESS_RX        = /\b(address|street|address_line)\b/i;

// ── Web / contact ───────────────────────────────────────────────────────────
const EMAIL_RX      = /^(email|e_?mail|email_address|user_email)$/i;
const URL_RX        = /^(url|link|website|homepage)$/i;
const IMAGE_URL_RX  = /(image|photo|picture|avatar|logo|thumbnail).*url$|^image$|^photo$/i;
const AVATAR_URL_RX = /^(avatar|profile_pic|profile_picture|avatar_url)$/i;

// ── Text roles ──────────────────────────────────────────────────────────────
const NAME_RX        = /^(name|full_name|first_name|last_name|contact_name|customer_name|product_name|display_name)$/i;
const TITLE_RX       = /^(title|heading|subject)$/i;
const DESCRIPTION_RX = /^(description|details|summary|notes|note|about)$/i;
const COMMENT_RX     = /^(comment|comments|remarks|feedback)$/i;

// ── Numeric roles ───────────────────────────────────────────────────────────
const QUANTITY_RX = /\b(quantity|qty|count|num_|number_of|units)\b|_count$/i;
const SCORE_RX    = /\b(score|rating|rank|grade)\b/i;
const DURATION_RX = /(^|_)(duration|elapsed|time_taken)(_|$)/i;

// ─────────────────────────────────────────────────────────────────────────────
// Predicate bodies. Pattern is the same for every one: check the
// `semanticHint` (what the values say) first, then fall back
// to a name regex. Type filters (numeric vs text) prevent false positives
// like `isLatitude` firing on a TEXT column called "lat".
// ─────────────────────────────────────────────────────────────────────────────

// Geographic — name regex imported from the shared map-column-names module
// (same source of truth as rb-webcomponents/RbMap). The type-family guards
// here prevent false positives like `isLatitude` firing on a TEXT column
// called "lat".
export function isState(col: ColumnSchema): boolean {
  // The state of an order ("open", "paid") is no place on a map, and its values say so.
  if (col.semanticHint) return col.semanticHint === "state";
  return geoHeadOrTail(col.columnName, STATE_KEYWORDS) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isCountry(col: ColumnSchema): boolean {
  if (col.semanticHint) return col.semanticHint === "country";
  return geoHeadOrTail(col.columnName, COUNTRY_KEYWORDS) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isLatitude(col: ColumnSchema): boolean {
  if (col.semanticHint === "latitude") return true;
  return geoHeadOrTail(col.columnName, LATITUDE_KEYWORDS) && NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isLongitude(col: ColumnSchema): boolean {
  if (col.semanticHint === "longitude") return true;
  return geoHeadOrTail(col.columnName, LONGITUDE_KEYWORDS) && NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isCoordinate(col: ColumnSchema): boolean {
  return isLatitude(col) || isLongitude(col);
}
export function hasLatLonColumns(cols: ColumnSchema[]): boolean {
  return cols.some(isLatitude) && cols.some(isLongitude);
}
export function isAddress(col: ColumnSchema): boolean {
  return ADDRESS_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isLocation(col: ColumnSchema): boolean {
  return isState(col) || isCountry(col)
    || isLatitude(col) || isLongitude(col) || isAddress(col);
}

/** A date by its name, for what a query hands over as text or as a plain number (`order_month`, `created_year`, a date
 *  SQLite keeps as text). It matches loosely; where the values are at hand they decide (`isTemporalLike`, `isDatePart`). */
const TEMPORAL_NAME_PATTERN = /date|time|month|year|week|day|quarter|hour/i;

export function isTemporalByName(columnName: string): boolean {
  return TEMPORAL_NAME_PATTERN.test(columnName);
}

/** Can this column be a time line? By its type, or by its name where the values do not say otherwise: `updated_by` and
 *  `candidate` have a "date" in them and hold names. */
export function isTemporalLike(col: ColumnSchema): boolean {
  // The day of the week and the month of the year come round again: names, not a time line.
  if (/_of_/i.test(col.columnName)) return false;
  return TEMPORAL_TYPES.has(normalizeType(col.typeName))
      || (isTemporalByName(col.columnName) && !col.semanticHint);
}

/** The parts of a date a query gives as a plain number, and what they can be. */
const DATE_PARTS: Record<string, [number, number]> = {
  year: [1900, 2200], quarter: [1, 4], month: [1, 12], week: [0, 53], day: [0, 366], hour: [0, 24],
};

/** True for the year, the month or another part of a date, kept as a number: it says when, and is no amount. */
export function isDatePart(columnName: string, values: number[]): boolean {
  const range = DATE_PARTS[wordsOf(columnName).pop() ?? ""];
  return !!range && values.every((v) => Number.isInteger(v) && v >= range[0] && v <= range[1]);
}

const FLOW_START = ["source", "from", "origin", "start"];
const FLOW_END = ["target", "to", "destination", "dest", "end"];

/** The two columns that say where something starts and where it goes, when their names say so. */
export function flowEnds(cols: ColumnSchema[]): [ColumnSchema, ColumnSchema] | null {
  const named = (words: string[]) => cols.find((c) => {
    const own = wordsOf(c.columnName);
    return words.includes(own[0]) || words.includes(own[own.length - 1]);
  });
  const [start, end] = [named(FLOW_START), named(FLOW_END)];
  return start && end && start !== end ? [start, end] : null;
}

// Web / contact
export function isEmail(col: ColumnSchema): boolean {
  if (col.semanticHint === "email") return true;
  return EMAIL_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isURL(col: ColumnSchema): boolean {
  if (col.semanticHint === "url" || col.semanticHint === "image_url" || col.semanticHint === "avatar_url") return true;
  return URL_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isImageURL(col: ColumnSchema): boolean {
  if (col.semanticHint === "image_url") return true;
  return IMAGE_URL_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isAvatarURL(col: ColumnSchema): boolean {
  if (col.semanticHint === "avatar_url") return true;
  return AVATAR_URL_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}

// Text roles
export function isName(col: ColumnSchema): boolean {
  return NAME_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isTitle(col: ColumnSchema): boolean {
  return TITLE_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isDescription(col: ColumnSchema): boolean {
  return DESCRIPTION_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isComment(col: ColumnSchema): boolean {
  return COMMENT_RX.test(col.columnName) && !NUMERIC_TYPES.has(normalizeType(col.typeName));
}

// Money and shares: by the same words that decide how the column is written (`number-format.ts`).
export function isCurrency(col: ColumnSchema): boolean {
  if (col.semanticHint === "currency") return true;
  const type = normalizeType(col.typeName);
  if (type === "MONEY") return true;
  if (!NUMERIC_TYPES.has(type)) return false;
  return kindOfName(col.columnName) === "currency";
}

export function isPercentage(col: ColumnSchema): boolean {
  if (col.semanticHint === "percentage") return true;
  const type = normalizeType(col.typeName);
  if (!NUMERIC_TYPES.has(type)) return false;
  return kindOfName(col.columnName) === "share";
}

// Numeric roles
export function isQuantity(col: ColumnSchema): boolean {
  const type = normalizeType(col.typeName);
  if (!NUMERIC_TYPES.has(type)) return false;
  return QUANTITY_RX.test(col.columnName);
}
export function isScore(col: ColumnSchema): boolean {
  const type = normalizeType(col.typeName);
  if (!NUMERIC_TYPES.has(type)) return false;
  return SCORE_RX.test(col.columnName);
}
export function isDuration(col: ColumnSchema): boolean {
  const type = normalizeType(col.typeName);
  if (!NUMERIC_TYPES.has(type)) return false;
  return namesTime(col.columnName) || DURATION_RX.test(col.columnName);
}

// Generic shape checks — useful for formatter/icon dispatch.
export function isNumeric(col: ColumnSchema): boolean {
  return NUMERIC_TYPES.has(normalizeType(col.typeName));
}
export function isTemporal(col: ColumnSchema): boolean {
  return TEMPORAL_TYPES.has(normalizeType(col.typeName));
}
export function isBooleanCol(col: ColumnSchema): boolean {
  return BOOLEAN_TYPES.has(normalizeType(col.typeName));
}
export function isText(col: ColumnSchema): boolean {
  const t = normalizeType(col.typeName);
  return !NUMERIC_TYPES.has(t) && !TEMPORAL_TYPES.has(t) && !BOOLEAN_TYPES.has(t);
}

// ─────────────────────────────────────────────────────────────────────────────
// Coarse classification (cardinality-aware)
// ─────────────────────────────────────────────────────────────────────────────

/** The last word of a name whose rows each have their own: `invoice_no`, `phone_number`, `email`. Nobody groups by one. */
const OWN_OF_A_ROW = new Set(["no", "nr", "num", "number", "ref", "reference", "sku", "ean", "barcode", "iban", "uuid", "guid", "hash", "email", "mail", "phone", "fax", "url", "website", "street", "address"]);

/**
 * Classify one column. When `cardinality` is provided, it's used to split
 * category-low (< CATEGORY_LOW_MAX) from category-high. Exactly-2-distinct
 * string columns are promoted to boolean (covers "Y"/"N", "active"/"inactive",
 * etc. that aren't declared as BOOLEAN in the schema).
 */
export function classifyColumn(
  col: ColumnSchema,
  table?: TableSchema,
  cardinality?: CardinalityMap,
): ColumnKind {
  const type = normalizeType(col.typeName);
  if (isIdColumn(col.columnName, table)) return "id";
  if (isTemporalLike(col)) return "temporal";
  if (BOOLEAN_TYPES.has(type)) return "boolean";
  if (NUMERIC_TYPES.has(type)) return "measure";
  // One database keeps a description as CLOB, the next as VARCHAR: it is the same free text.
  if (TEXT_FREE_TYPES.has(type) || isDescription(col) || isComment(col)) return "text-free";

  // String-like column. If we have a distinct count, use it to pick kind:
  if (cardinality && typeof cardinality[col.columnName] === "number") {
    const n = cardinality[col.columnName];
    if (n === 2) return "boolean";
    if (n < CATEGORY_LOW_MAX) return "category-low";
    return "category-high";
  }

  if (OWN_OF_A_ROW.has(wordsOf(col.columnName).pop() ?? "")) return "category-high";

  // No cardinality yet → optimistic default (category-low).
  // Top-N bar clipping in ChartWidget prevents the worst outcomes.
  return "category-low";
}

export function classifyTable(
  table: TableSchema,
  cardinality?: CardinalityMap,
): Record<string, ColumnKind> {
  const out: Record<string, ColumnKind> = {};
  for (const col of table.columns) out[col.columnName] = classifyColumn(col, table, cardinality);
  return out;
}

/** The columns that name things and the ones that are numbers. A number whose name says it is an id (`order_id`, `zip_code`) is
 *  neither: nobody adds it up. */
export function splitDimsAndMeasures(columns: ColumnSchema[]): {
  dims: ColumnSchema[];
  measures: ColumnSchema[];
} {
  return { dims: columns.filter((c) => !isNumeric(c)), measures: columns.filter((c) => isNumeric(c) && !isIdColumn(c.columnName)) };
}
