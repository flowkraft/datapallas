/**
 * Builds a fully-prepared AI prompt for the explore-data "Hey AI, Help Me..." button.
 *
 * Fetches the right prompt template from the Spring Boot REST API
 * (GET /api/ai/prompts/{id}), fills in all placeholders with real
 * context (DB vendor, table schema JSON or cube DSL), and returns
 * the ready-to-copy string.
 *
 * The user pastes this into ChatGPT / Claude / any AI → gets back
 * SQL or Groovy script → pastes it into the editor.
 *
 * No LLM calls are made here — this is purely a prompt builder.
 */

import { fetchAiPromptText, fetchCube } from "@/lib/rb-api";
import { refForTable, tableKey } from "./table-ref";
import type { SchemaInfo, ColumnSchema } from "./types";

export type AiMode = "sql" | "script";
export type AiKind = "table" | "cube";

// ── Prompt ID selection ───────────────────────────────────────────────────────

const PROMPT_IDS: Record<AiMode, Record<AiKind, string>> = {
  sql:    { table: "SQL_FROM_NATURAL_LANGUAGE", cube: "SQL_FROM_CUBE_DSL" },
  script: { table: "GROOVY_SCRIPT_INPUT_SOURCE", cube: "GROOVY_SCRIPT_FROM_CUBE_DSL" },
};

// ── Template fetching ─────────────────────────────────────────────────────────

function fetchTemplate(promptId: string): Promise<string> {
  return fetchAiPromptText(promptId);
}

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
}

// ── DSL builder ───────────────────────────────────────────────────────────────

const DSL_PROMPT_IDS: Record<string, string> = {
  tabulator:     "TABULATOR_DSL_CONFIGURE",
  chart:         "CHART_DSL_CONFIGURE",
  pivot:         "PIVOT_TABLE_DSL_CONFIGURE",
  "slicer": "SLICER_DSL_CONFIGURE",
  "filter-bar":  "REPORT_PARAMS_DSL_CONFIGURE",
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
 * All *DslConfigure.java files wrap their example in <EXAMPLE_DSL>...</EXAMPLE_DSL>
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

  template = template.replace(
    /\[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE (?:TABLE|CHART|PIVOT TABLE|SLICER|REPORT) HERE\]/g,
    requirement
  );
  template = template.replace(
    /\[INSERT COLUMN NAMES HERE\]/g,
    columns.length ? columns.map((c) => c.columnName).join(", ") : "INFORMATION_NOT_AVAILABLE"
  );
  template = template.replace(
    /\[INSERT SAMPLE DATA HERE\]/g,
    sampleData.length ? JSON.stringify(sampleData.slice(0, 5), null, 2) : "INFORMATION_NOT_AVAILABLE"
  );
  template = template.replace(
    /\[INSERT SCRIPT HERE\]/g,
    currentDsl.trim() || "NO DSL CONFIGURED YET"
  );

  return template;
}

// ── SQL/Script builder ────────────────────────────────────────────────────────

export async function buildAiPrompt(opts: BuildPromptOptions): Promise<string> {
  const { mode, kind, requirement, connectionType, schema, tableNames = [], cubeId } = opts;

  const promptId = PROMPT_IDS[mode][kind];
  let template = await fetchTemplate(promptId);

  // 1. Fill in the user's requirement (inside <REQUIREMENT>...</REQUIREMENT>)
  template = template.replace(
    /\[INSERT USER'S NATURAL LANGUAGE QUESTION OR INSTRUCTION FOR THE SQL QUERY HERE\]/g,
    () => requirement
  );

  // 2. Fill in DB vendor
  template = template.replace(/\[DATABASE_VENDOR\]/g, vendorNameFor(connectionType));

  // 3. Fill in schema or cube DSL
  if (kind === "table") {
    template = template.replace(/\[INSERT THE RELEVANT DATABASE SCHEMA HERE\]/g, () => describeTables(schema, tableNames));
  } else if (kind === "cube" && cubeId) {
    const cube = await fetchCube(cubeId);
    template = template.replace(/\[INSERT THE RELEVANT CUBE DSL HERE\]/g, () => cube.dslCode);
  }

  return template;
}
