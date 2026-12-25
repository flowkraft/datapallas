// The SQL panel's pure half (sql-panel.ts). No database, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/chat/sql-panel.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PANE, askAboutSql, completionNames, failureText, holdsSql, paneWidth, resultTable, statementToRun } from "./sql-panel";
import type { SchemaInfo } from "../explore-data/types";

const at = (text: string, marker = "|") => {
  const cursor = text.indexOf(marker);
  return { text: text.replace(marker, ""), cursor };
};
const run = (withCursor: string) => {
  const { text, cursor } = at(withCursor);
  return statementToRun(text, cursor);
};

test("one statement: the whole text, wherever the cursor is, without its ;", () => {
  assert.deepEqual(run("SELECT * FROM orders|"), { sql: "SELECT * FROM orders", index: 1, count: 1 });
  assert.deepEqual(run("|SELECT 1;"), { sql: "SELECT 1", index: 1, count: 1 });
  assert.deepEqual(run("SELECT 1;\n\n|"), { sql: "SELECT 1", index: 1, count: 1 }, "past the last ; : the one before");
});

test("several statements: the one the cursor is in", () => {
  const three = "SELECT 1;\nSELECT 2 FROM t WHERE x = 1;\nSELECT 3";
  assert.deepEqual(run(three.replace("2 FROM", "2 |FROM")), { sql: "SELECT 2 FROM t WHERE x = 1", index: 2, count: 3 });
  assert.deepEqual(run(three.replace("SELECT 3", "SELECT| 3")), { sql: "SELECT 3", index: 3, count: 3 });
  assert.deepEqual(run(three.replace("SELECT 1;", "SELECT 1;|")), { sql: "SELECT 1", index: 1, count: 3 },
    "a click at the end of a line, just past its ;, means that line's statement");
  assert.deepEqual(run(three.replace("\nSELECT 2", "\n|SELECT 2")), { sql: "SELECT 2 FROM t WHERE x = 1", index: 2, count: 3 },
    "the start of the next line means the next statement");
});

test("a ; inside a string, a quoted name or a comment does not cut", () => {
  const text = "SELECT 'a;b' AS \"x;y\", `p;q` -- not; a cut\nFROM t /* nor; this */;\nSELECT 2";
  const first = statementToRun(text, 3)!;
  assert.equal(first.count, 2);
  assert.equal(first.sql, "SELECT 'a;b' AS \"x;y\", `p;q` -- not; a cut\nFROM t /* nor; this */");
  assert.equal(statementToRun(text, text.length)!.sql, "SELECT 2");
  assert.equal(run("SELECT 'it''s; fine' AS q|")?.sql, "SELECT 'it''s; fine' AS q", "a doubled quote stays inside");
});

test("empty pieces and comments alone are not statements", () => {
  assert.equal(statementToRun("", 0), null);
  assert.equal(statementToRun("  -- just a note\n/* and this */ ;; ", 3), null);
  assert.deepEqual(run("SELECT 1;;|;\nSELECT 2"), { sql: "SELECT 1", index: 1, count: 2 });
  assert.deepEqual(run("-- the totals\n|\nSELECT 2;"), { sql: "-- the totals\n\nSELECT 2", index: 1, count: 1 },
    "a comment above a statement goes with it (the server reads past comments)");
  assert.equal(holdsSql("/* x */ -- y\n  "), false);
  assert.equal(holdsSql("/* x */ 1"), true);
});

test("a selection wins over the cursor", () => {
  const text = "SELECT a, b FROM t;\nSELECT c FROM u";
  const from = text.indexOf("c FROM");
  assert.deepEqual(statementToRun(text, from, text.length), { sql: "c FROM u", index: 2, count: 2 });
  assert.deepEqual(statementToRun(text, text.length, from), { sql: "c FROM u", index: 2, count: 2 }, "selected backwards");
  assert.equal(statementToRun(text, 18, 20)!.sql, "SELECT a, b FROM t", "a selection of blanks only: the statement at the cursor");
});

test("completion names: default-schema tables bare, others under their schema", () => {
  const schema = {
    notes: null,
    defaultSchema: "main",
    tables: [
      { tableName: "Orders", schemaName: "main", tableType: "TABLE", primaryKeyColumns: [], columns: [{ columnName: "OrderID", typeName: "INT", isNullable: false }] },
      { tableName: "deals", schemaName: "cube_demo", tableType: "TABLE", primaryKeyColumns: [], columns: [{ columnName: "id", typeName: "INT", isNullable: false }] },
      { tableName: "people", schemaName: "cube_demo", tableType: "VIEW", primaryKeyColumns: [], columns: [] },
    ],
  } as SchemaInfo;
  assert.deepEqual(completionNames(schema), { Orders: ["OrderID"], cube_demo: { deals: ["id"], people: [] } });
  assert.deepEqual(completionNames(null), {});
});

test("result table: the database's own column names, a dot is part of a name", () => {
  const t = resultTable([{ "COUNT(o.id)": 3, city: "Paris" }]);
  assert.deepEqual(t.columns, [{ title: "COUNT(o.id)", field: "COUNT(o.id)" }, { title: "city", field: "city" }]);
  assert.equal(t.options.nestedFieldSeparator, false);
  assert.deepEqual(resultTable([{ channel: "mobile_app" }]).columns, [{ title: "channel", field: "channel", format: "raw" }], "a value to copy into the next query");
  assert.deepEqual(resultTable([]).columns, []);
});

test("failure text: the server's reason, plainly", () => {
  assert.equal(failureText("Only a single SELECT/WITH query is allowed in run-sql (found DELETE)."),
    "Only a single SELECT/WITH query is allowed in run-sql (found DELETE).");
  assert.equal(failureText(JSON.stringify({ status: 403, error: "Forbidden", message: "This plan allows 2 connections." })),
    "Not allowed: This plan allows 2 connections.");
  assert.match(failureText(JSON.stringify({ status: 403, error: "Forbidden" })), /^Not allowed: running SQL needs the report author role/);
  assert.equal(failureText(JSON.stringify({ status: 500, error: "Internal Server Error", message: "no such table: x" })), "no such table: x");
  assert.equal(failureText("  "), "The query ended in an error, and the server gave no reason.");
});

test("ask about the SQL: the SQL and the error, never a row", () => {
  assert.equal(askAboutSql(" SELECT 1 "), "```sql\nSELECT 1\n```");
  assert.equal(askAboutSql("SELECT x FROM t", "no such column: x"), "```sql\nSELECT x FROM t\n```\nIt gave this error: no such column: x");
});

test("paneWidth: the pointer's place, kept between the least and the most; the least wins with no room for both", () => {
  assert.equal(paneWidth(600.4, PANE.sqlMin, 1000), 600);
  assert.equal(paneWidth(100, PANE.sqlMin, 1000), PANE.sqlMin);
  assert.equal(paneWidth(5000, PANE.sqlMin, 1000), 1000);
  assert.equal(paneWidth(500, PANE.sqlMin, 300), PANE.sqlMin); // a window too narrow for both panes
  assert.equal(paneWidth(-20, PANE.tablesMin, 400), PANE.tablesMin);
});
