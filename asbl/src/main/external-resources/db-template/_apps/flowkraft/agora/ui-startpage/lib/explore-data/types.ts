// Java backend response types

export interface SchemaInfo {
  notes: string | null;
  /** The schema an unqualified table name resolves to on this connection, from
   *  the Java `SchemaInfo.defaultSchema`. A table reference is qualified only
   *  when the table's own `schemaName` differs from this, so `main`, `public`
   *  and `dbo` tables keep exactly the SQL and the element ids they had before
   *  schemas were reported. Absent on a backend that predates that field. */
  defaultSchema?: string | null;
  tables: TableSchema[];
}

/** Mirrors Java `ForeignKeySchema` DTO. */
export interface ForeignKeySchema {
  fkName?: string;
  fkColumnName: string;
  /** The schema of the table it points to, where the database has schemas. */
  pkTableSchema?: string | null;
  pkTableName?: string;
  pkColumnName?: string;
  /** Its place in a key of several columns, from 1: each column of the key is one entry. */
  keySeq?: number;
}

export interface TableSchema {
  tableName: string;
  /** The schema the table lives in, from the Java `TableSchema.schemaName`
   *  (TABLE_SCHEM in the JDBC catalog) — "main" or "cube_demo" on DuckDB,
   *  "public" on PostgreSQL, "dbo" on SQL Server, absent where the vendor has
   *  no schema concept. Two tables of the same name in two schemas are told
   *  apart by this; see `findTable` in `table-ref.ts`. */
  schemaName?: string | null;
  tableType: "TABLE" | "VIEW";
  columns: ColumnSchema[];
  primaryKeyColumns: string[];
  /** Foreign-key metadata from the backend DTO — when present, `isIdColumn`
   *  uses `fkColumnName` entries as authoritative FK hints, catching cases
   *  where the name doesn't match the `/id|code|key$/i` pattern (e.g.,
   *  `ShipVia` in Orders → FK to `Shippers`). */
  foreignKeys?: ForeignKeySchema[];
}

export interface ColumnSchema {
  columnName: string;
  typeName: string;
  isNullable: boolean;
  /** What the values of a column say it is (`hintOf`): a `contact` column that holds e-mail addresses.
   *  `isEmail`, `isURL`, `isState` and the others ask it before the name. */
  semanticHint?: SemanticHint;
  /** A column of a linked table in a question (`linked-columns.ts`): whose it is, "Customer", and what it is called there. */
  linked?: { title: string; column: string };
  /** A number of a linked table, or one calculated from it, that several rows of the question share: adding it up is wrong (`repeated-numbers.ts`). */
  repeated?: "all" | "part";
}

export type SemanticHint =
  | "email" | "url" | "image_url" | "avatar_url"
  | "state" | "country" | "city" | "zip_code"
  | "latitude" | "longitude"
  | "currency" | "percentage"
  | "json"
  /** The name promises a place or a date, and the values are neither: the `state` of an order. */
  | "text";

export interface ConnectionInfo {
  connectionCode: string;
  connectionName: string;
  defaultConnection?: boolean;
  dbserver: { type: string; database: string };
}

export interface QueryResult {
  data: Record<string, unknown>[];
  totalRows: number;
  executionTimeMs?: number;
}
