// What a database tutor is told with each question (db-context.ts). No database, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/chat/db-context.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tableIndex, tutorTurn } from "./db-context";
import type { SchemaInfo } from "../explore-data/types";

const northwind = {
  notes: null,
  defaultSchema: "main",
  tables: [
    { tableName: "Categories", schemaName: "main", tableType: "TABLE", primaryKeyColumns: [], columns: [
      { columnName: "CategoryID", typeName: "INTEGER", isNullable: false },
      { columnName: "CategoryName", typeName: "TEXT", isNullable: true },
    ] },
    { tableName: "deals", schemaName: "cube_demo", tableType: "TABLE", primaryKeyColumns: [], columns: [
      { columnName: "id", typeName: "INTEGER", isNullable: false },
    ] },
  ],
} as SchemaInfo;

test("no database connected: the question alone, as before", () => {
  assert.equal(tutorTurn("What is a LEFT JOIN?", null), "What is a LEFT JOIN?");
});

test("a database connected: the question first, then the connection, its type and the SQL panel", () => {
  const sent = tutorTurn("Which table holds the categories?", { code: "RBT-Sample-Northwind-SQLite-4f2", dbType: "sqlite", schema: null });
  assert.ok(sent.startsWith("Which table holds the categories?\n\n--- A DATABASE IS CONNECTED ---"));
  assert.match(sent, /^CONNECTION CODE: rbt-sample-northwind-sqlite-4f2$/m);
  assert.match(sent, /^DATABASE TYPE: SQLITE \(write SQL in this dialect\)$/m);
  assert.match(sent, /^--- SQL PANEL ---\nNothing you write runs by itself here\./m);
  assert.doesNotMatch(sent, /DATABASE CONTEXT/, "Send Tables off: no table list");
});

test("Send Tables on, a sample connection: the tables with their columns", () => {
  const sent = tutorTurn("q", { code: "rbt-sample-northwind-sqlite-4f2", dbType: "sqlite", schema: northwind });
  assert.match(sent, /--- DATABASE CONTEXT ---\nSCHEMA: sample database — table names WITH their columns:\nCategories\(CategoryID, CategoryName\)\ncube_demo\.deals\(id\)\n/);
});

test("Send Tables on, a real connection: the table names alone, and where the columns are", () => {
  const lines = tableIndex("crm-postgres", northwind);
  assert.match(lines[0], /^TABLE INDEX: table names only/);
  assert.match(lines[0], /config\/connections\/<CONNECTION CODE>\//);
  assert.deepEqual(lines.slice(1), ["Categories", "cube_demo.deals"]);
});

test("only names reach the tutor, not the column types", () => {
  const sent = tutorTurn("q", { code: "rbt-sample-northwind-sqlite-4f2", dbType: "sqlite", schema: northwind });
  for (const word of [/\bINTEGER\b/, /\bTEXT\b/]) assert.doesNotMatch(sent, word);
});
