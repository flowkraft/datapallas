/**
 * Builds a fully-prepared AI prompt for the explore-data "Hey AI, Help Me..." button.
 *
 * Fetches the right prompt template from the Spring Boot REST API
 * (GET /api/ai/prompts/{id}), fills in all placeholders with real
 * context (DB vendor, table schema JSON or cube DSL), and returns
 * the ready-to-copy string.
 *
 * The user pastes this into ChatGPT / Claude / any AI → gets back
 * SQL, a Groovy script or the HTML of a widget → pastes it into the editor.
 *
 * No LLM calls are made here — this is purely a prompt builder.
 */

import { fetchAiPromptText, fetchCube } from "@/lib/rb-api";
import { refForTable, tableKey } from "./table-ref";
import type { ParamMeta } from "@/lib/stores/canvas-store";
import type { SchemaInfo, ColumnSchema } from "./types";

export type AiMode = "sql" | "script" | "html";
export type AiKind = "table" | "cube";

// ── Prompt ID selection ───────────────────────────────────────────────────────

/** For a widget's own HTML. Its data is there already, whatever it comes from, or it is asked of tables. */
const OWN_HTML = "WIDGET_OWN_HTML";

const PROMPT_IDS: Record<AiMode, Record<AiKind, string>> = {
  sql:    { table: "SQL_FROM_NATURAL_LANGUAGE", cube: "SQL_FROM_CUBE_DSL" },
  script: { table: "GROOVY_SCRIPT_INPUT_SOURCE", cube: "GROOVY_SCRIPT_FROM_CUBE_DSL" },
  html:   { table: OWN_HTML, cube: OWN_HTML },
};

// ── Template fetching ─────────────────────────────────────────────────────────

function fetchTemplate(promptId: string): Promise<string> {
  return fetchAiPromptText(promptId);
}

/** Writes a text into the template, in place of `[INSERT ... HERE]`. It is written as it is: a `$&` in somebody's HTML or data means nothing. */
const fill = (template: string, place: RegExp, text: string): string => template.replace(place, () => text);

const WISH = /\[INSERT USER'S NATURAL LANGUAGE [^\]]* HERE\]/g;

/** The rows an AI sees the values of. */
const exampleRows = (rows: Record<string, unknown>[]): string => (rows.length ? JSON.stringify(rows.slice(0, 5), null, 2) : "INFORMATION_NOT_AVAILABLE");

// ── Schema formatting ─────────────────────────────────────────────────────────

/** The tables with their columns, as JSON, each named as a query has to name it: `sales.orders` outside of the default schema. An AI that
 *  gets none is told so: it should ask, and not guess. */
function describeTables(schema: SchemaInfo | undefined, tableNames: string[]): string {
  const known = new Map((schema?.tables ?? []).map((table) => [tableKey(refForTable(table, schema!)), table]));
  const tables = tableNames.flatMap((name) => (known.has(name) ? [{ name, columns: known.get(name)!.columns }] : []));
  if (tables.length === 0) return "No table was picked. Ask for the tables and their columns before you write anything.";
  return JSON.stringify(
    tables.map((table) => ({
      tableName: table.name,
      columns: table.columns.map((c) => ({ name: c.columnName, dataType: c.typeName, ...(c.isNullable === false ? { isNullable: false } : {}) })),
    })),
    null,
    2
  );
}

// ── The database the AI writes for ────────────────────────────────────────────

/**
 * The name the prompt gives the database, by connection type. The AI is told the database's own
 * name, not the product's type code: `ibmdb2` is Db2, `supabase` and `timescaledb` are PostgreSQL,
 * and `mssql` is SQL Server. The order matters the same way it does in `dialectFor`: `mariadb`
 * before `mysql`, and the PostgreSQL flavours before `postgres`.
 *
 * A type nobody here knows is passed on as the user wrote it - it still names something - and only
 * a missing type falls back to plain `SQL`. The names are not guessed from `dialectFor`, whose
 * fallback is SQLite: telling an AI "SQLite" about a database that is not SQLite would be worse
 * than telling it nothing.
 */
const VENDOR_NAMES: ReadonlyArray<readonly [string, string]> = [
  ["sqlite", "SQLite"],
  ["duckdb", "DuckDB"],
  ["supabase", "PostgreSQL (Supabase)"],
  ["timescale", "PostgreSQL (TimescaleDB)"],
  ["postgres", "PostgreSQL"],
  ["mariadb", "MariaDB"],
  ["mysql", "MySQL"],
  ["clickhouse", "ClickHouse"],
  ["sqlserver", "Microsoft SQL Server"],
  ["mssql", "Microsoft SQL Server"],
  ["sql server", "Microsoft SQL Server"],
  ["oracle", "Oracle Database"],
  ["db2", "IBM Db2 for Linux, UNIX and Windows"],
];

/** The value `[DATABASE_VENDOR]` is filled with for a connection type. */
export function vendorNameFor(connectionType?: string | null): string {
  const raw = (connectionType ?? "").trim();
  if (!raw) return "SQL";
  const t = raw.toLowerCase();
  for (const [needle, name] of VENDOR_NAMES) if (t.includes(needle)) return name;
  return raw;
}

// ── Main builder ──────────────────────────────────────────────────────────────

export interface BuildPromptOptions {
  mode: AiMode;
  kind: AiKind;
  requirement: string;       // user's natural language description
  connectionType: string;    // DB vendor, e.g. "sqlite", "postgresql"
  schema?: SchemaInfo;       // needed when kind === "table"
  tableNames?: string[];     // kind "table": the widget's own one, and those picked for the prompt, by `tableKey`
  cubeId?: string;           // needed when kind === "cube"
  ownHtml?: OwnHtmlNow;      // needed when mode === "html"
}

/** A widget with its own HTML, as it stands now. Without columns it has no data yet, and the AI is asked for the SQL too. */
export interface OwnHtmlNow {
  columns: ColumnSchema[];
  rows: Record<string, unknown>[];
  filters: ParamMeta[];
  /** The values of the filters as a script in the HTML gets them, once the HTML was filled. */
  params?: Record<string, unknown>;
  html: string;
  /** What does not work in the HTML, with its line; "" when it works. */
  mistake: string;
}

// ── DSL builder ───────────────────────────────────────────────────────────────

const DSL_PROMPT_IDS: Record<string, string> = {
  tabulator:     "TABULATOR_DSL_CONFIGURE",
  chart:         "CHART_DSL_CONFIGURE",
  pivot:         "PIVOT_TABLE_DSL_CONFIGURE",
  "slicer": "SLICER_DSL_CONFIGURE",
  "filter-bar":  "REPORT_PARAMS_DSL_CONFIGURE",
  html:          OWN_HTML,
};

export interface BuildDslPromptOptions {
  componentType: string;                    // "tabulator" | "chart" | "pivot" | "slicer"
  requirement: string;                      // user's natural language description
  columns: ColumnSchema[];
  sampleData: Record<string, unknown>[];
  currentDsl: string;
}

/**
 * Extract the Groovy DSL example from a fetched prompt template.
 * All *DslConfigure.java files, and WidgetOwnHtml.java, wrap their example in <EXAMPLE_DSL>...</EXAMPLE_DSL>
 * tags, so the "Show Example" dialog stays in lockstep with what the AI sees.
 */
export function extractExampleDsl(template: string): string {
  const m = template.match(/<EXAMPLE_DSL>\s*([\s\S]*?)\s*<\/EXAMPLE_DSL>/);
  return m ? m[1] : "";
}

export async function fetchDslExample(componentType: string): Promise<string> {
  const promptId = DSL_PROMPT_IDS[componentType];
  if (!promptId) return "";
  const template = await fetchTemplate(promptId);
  return extractExampleDsl(template);
}

export async function buildDslAiPrompt(opts: BuildDslPromptOptions): Promise<string> {
  const { componentType, requirement, columns, sampleData, currentDsl } = opts;

  const promptId = DSL_PROMPT_IDS[componentType];
  if (!promptId) throw new Error(`No DSL prompt for component type: ${componentType}`);

  let template = await fetchTemplate(promptId);

  template = fill(template, WISH, requirement);
  template = fill(template, /\[INSERT COLUMN NAMES HERE\]/g, columns.length ? columns.map((c) => c.columnName).join(", ") : "INFORMATION_NOT_AVAILABLE");
  template = fill(template, /\[INSERT SAMPLE DATA HERE\]/g, exampleRows(sampleData));
  return fill(template, /\[INSERT SCRIPT HERE\]/g, currentDsl.trim() || "NO DSL CONFIGURED YET");
}

// ── SQL/Script/HTML builder ───────────────────────────────────────────────────

/** Writes what the widget has now into the prompt for its HTML, and leaves out the parts for a widget that is not like it. */
function withOwnHtml(template: string, { columns, rows, filters, params, html, mistake }: OwnHtmlNow): string {
  const hasData = columns.length > 0;
  const part = (text: string, name: string, isKept: boolean) =>
    text.replace(new RegExp(`<${name}>\\n([\\s\\S]*?)</${name}>\\n`, "g"), (_, inside: string) => (isKept ? inside : ""));
  const named = columns.map((c) => (c.typeName ? `${c.columnName} (${c.typeName})` : c.columnName)).join(", ");
  const asked = filters.map(({ id, label, type, control }) => ({
    name: id, ...(label ? { label } : {}), type, ...(control === "multiselect" ? { severalValues: true } : {}), ...(params && id in params ? { valueNow: params[id] } : {}),
  }));

  let text = part(part(template, "WIDGET_WITH_DATA", hasData), "WIDGET_WITHOUT_DATA", !hasData);
  text = fill(text, /\[INSERT COLUMN NAMES HERE\]/g, named);
  text = fill(text, /\[INSERT THE NUMBER OF ROWS HERE\]/g, String(rows.length));
  text = fill(text, /\[INSERT SAMPLE DATA HERE\]/g, exampleRows(rows));
  text = fill(text, /\[INSERT THE FILTERS OF THE DASHBOARD HERE\]/g, asked.length ? JSON.stringify(asked, null, 2) : "The dashboard has no filters.");
  text = fill(text, /\[INSERT THE HTML OF THE WIDGET HERE\]/g, html.trim() ? html : "NO HTML YET");
  return fill(text, /\[INSERT THE LAST MISTAKE HERE\]/g, mistake || "nothing is wrong with it");
}

export async function buildAiPrompt(opts: BuildPromptOptions): Promise<string> {
  const { mode, kind, requirement, connectionType, schema, tableNames = [], cubeId, ownHtml } = opts;

  const promptId = PROMPT_IDS[mode][kind];
  let template = await fetchTemplate(promptId);

  // 1. Leave out what is not about this widget, before anybody's own text stands in it
  if (ownHtml) template = withOwnHtml(template, ownHtml);

  // 2. Fill in the user's requirement (inside <REQUIREMENT>...</REQUIREMENT>)
  template = fill(template, WISH, requirement);

  // 3. Fill in DB vendor
  template = fill(template, /\[DATABASE_VENDOR\]/g, vendorNameFor(connectionType));

  // 4. Fill in schema or cube DSL
  if (kind === "table") {
    template = fill(template, /\[INSERT THE RELEVANT DATABASE SCHEMA HERE\]/g, describeTables(schema, tableNames));
  } else if (kind === "cube" && cubeId) {
    const cube = await fetchCube(cubeId);
    template = fill(template, /\[INSERT THE RELEVANT CUBE DSL HERE\]/g, cube.dslCode);
  }

  return template;
}
