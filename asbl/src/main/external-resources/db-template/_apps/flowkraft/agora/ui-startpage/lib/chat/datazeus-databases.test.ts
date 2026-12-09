// The DataZeus datasets Mnemosyne's page always lists (datazeus-databases.ts). No backend, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/chat/datazeus-databases.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DATAZEUS_DATABASES, isDatazeusDataset, listedConnections } from "./datazeus-databases";
import type { DbConnection } from "./types";

const db = (code: string): DbConnection => ({ code, name: code, db_type: "sqlite", is_default: false });

test("Tiny and Small, DuckDB, under the codes the backend serves (DatazeusDatasets.java)", () => {
  assert.deepEqual(DATAZEUS_DATABASES.map((c) => [c.code, c.db_type]), [
    ["rbt-datazeus-northwind-tiny-duckdb", "duckdb"],
    ["rbt-datazeus-northwind-co-small-duckdb", "duckdb"],
  ]);
});

test("listed first, whatever the backend lists (samples hidden: nothing)", () => {
  assert.deepEqual(listedConnections(DATAZEUS_DATABASES, []), DATAZEUS_DATABASES);
  assert.deepEqual(listedConnections(DATAZEUS_DATABASES, [db("rbt-sample-northwind-sqlite-4f2"), db("db-sales")]).map((c) => c.code), [
    "rbt-datazeus-northwind-tiny-duckdb",
    "rbt-datazeus-northwind-co-small-duckdb",
    "rbt-sample-northwind-sqlite-4f2",
    "db-sales",
  ]);
});

test("never the same code twice", () => {
  const listed = listedConnections(DATAZEUS_DATABASES, [db("rbt-datazeus-northwind-tiny-duckdb"), db("db-sales")]);
  assert.deepEqual(listed.map((c) => c.code), ["rbt-datazeus-northwind-tiny-duckdb", "rbt-datazeus-northwind-co-small-duckdb", "db-sales"]);
  assert.equal(listed[0].db_type, "duckdb");
});

test("a page with nothing always listed shows the backend's list as it is", () => {
  assert.deepEqual(listedConnections([], [db("db-sales")]).map((c) => c.code), ["db-sales"]);
});

test("only the DataZeus datasets have the reset", () => {
  assert.equal(isDatazeusDataset("rbt-datazeus-northwind-co-small-duckdb"), true);
  assert.equal(isDatazeusDataset("rbt-datazeus-northwind-tiny-duckdb"), true);
  assert.equal(isDatazeusDataset("db-sales"), false);
  assert.equal(isDatazeusDataset(""), false);
  assert.equal(isDatazeusDataset(undefined), false);
});
