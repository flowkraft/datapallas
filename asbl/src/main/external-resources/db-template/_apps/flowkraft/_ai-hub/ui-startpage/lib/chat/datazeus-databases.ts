import type { DbConnection } from "./types";

/**
 * The DataZeus datasets DataPallas ships in db/datazeus, as Mnemosyne's database bar lists them (/chat2mnemo): always and first,
 * whatever "Show sample connections" says; no other page lists them. DuckDB, which the backend serves under these codes
 * (bkend/common/.../common/db/DatazeusDatasets.java) from a working copy of each shipped file, so what the SQL panel
 * creates or changes stays: Connect, her review and the SQL panel work on them as on any database.
 */
export const DATAZEUS_DATABASES: DbConnection[] = [
  { code: "rbt-datazeus-northwind-tiny-duckdb", name: "DataZeus Northwind, Tiny (79 orders)", db_type: "duckdb", is_default: false },
  { code: "rbt-datazeus-northwind-co-small-duckdb", name: "DataZeus Northwind Co, Small (10,000 orders)", db_type: "duckdb", is_default: false },
];

/** The databases a page lists: the ones it always shows, first, then the backend's, never the same code twice. */
export function listedConnections(always: DbConnection[], fetched: DbConnection[]): DbConnection[] {
  return [...always, ...fetched.filter((c) => !always.some((a) => a.code === c.code))];
}
