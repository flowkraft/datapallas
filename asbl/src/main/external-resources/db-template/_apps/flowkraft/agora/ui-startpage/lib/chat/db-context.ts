/**
 * What a database tutor (Mnemosyne) is told with each question once a database is connected on her
 * page: the same facts Athena's chat2db engine gives Athena (helpers/chat2db/py/letta_chat2db.py
 * `_build_user_prompt`, chat2db.py `_fetch_schema`): the connection code, the database type, and,
 * with Send Tables on, the tables: names with their columns on a sample connection, names alone on a
 * real one. And how this page works for her: the person runs the SQL in the SQL panel; nothing she
 * writes runs by itself, and she never sees their rows.
 *
 * Pure (no React, no fetch): lib/chat/db-context.test.ts runs it as it is.
 */
import type { SchemaInfo } from "../explore-data/types";
import { refForTable, tableKey } from "../explore-data/table-ref";

export interface ConnectedDatabase {
  code: string;
  dbType: string;
  /** The tables, when Send Tables is on; null sends no table list. */
  schema: SchemaInfo | null;
}

/** The table list, in the shape chat2db gives Athena: a sample connection's tables with their
 *  columns; a real connection's table names alone, with where the columns are. */
export function tableIndex(code: string, schema: SchemaInfo): string[] {
  const sample = code.toLowerCase().includes("rbt-sample");
  const lines = [
    sample
      ? "SCHEMA: sample database — table names WITH their columns:"
      : "TABLE INDEX: table names only (not columns), to keep this short. The person sees each table's columns in the " +
        "SQL panel's table list; ask them, or read this connection's schema files under " +
        "config/connections/<CONNECTION CODE>/ if you can read files.",
  ];
  for (const table of schema.tables) {
    const name = tableKey(refForTable(table, schema));
    lines.push(sample ? `${name}(${table.columns.map((c) => c.columnName).join(", ")})` : name);
  }
  return lines;
}

/** The message sent for one question: the question alone with no database connected, else the
 *  question first and the database facts after it. The chat shows the question alone either way. */
export function tutorTurn(question: string, db: ConnectedDatabase | null): string {
  if (!db) return question;
  const lines = [
    question,
    "",
    "--- A DATABASE IS CONNECTED ---",
    "The person connected a database on this chat page. They may ask about it, or about anything else: read what they want.",
    `CONNECTION CODE: ${db.code.toLowerCase()}`,
    `DATABASE TYPE: ${db.dbType.toUpperCase()} (write SQL in this dialect)`,
  ];
  if (db.schema) lines.push("", "--- DATABASE CONTEXT ---", ...tableIndex(db.code, db.schema));
  lines.push(
    "",
    "--- SQL PANEL ---",
    "Nothing you write runs by itself here. The person runs SQL themselves, in the SQL panel beside this chat, on " +
      "this database, and you do not see their rows unless they paste them. So: let them write the query when that is " +
      "what they are learning, or give one for them to run; ask what they got; review what they ran. A ```sql block " +
      'followed by "It gave this error:" is a query they ran and the error it gave.',
  );
  return lines.join("\n");
}
