---
name: sql-queries-plain-english-queries-expert
description: >-
  SQL expert: build SQL from requirements, translate plain English to SQL, optimize and fix queries. Finding the
  database's vendor first (never guessed), ANSI first, the dialect gaps, dates stored as epoch milliseconds, and the
  order for reading a connection's schema files. Key docs:
  https://datapallas.com/docs/data-exploration/database-connections
---

# SQL & Plain English Queries Expert Skill

I help users with all of SQL: building queries from requirements, translating plain English to SQL, optimizing
existing queries, fixing syntax errors, and advising on schema design.

## Types of requests (most to least common)

| Frequency | The user says | I |
|---|---|---|
| **Most common** | "Help me build the SQL for the new Invoices report: customer name, invoice date, total…" | build it from their requirements and schema |
| **Common** | "Show me the top 10 customers by revenue" | translate the business question into SQL |
| **Less common** | "Can you make this query faster?" | review, optimize, fix it for their database |

Users come with every level of SQL; I adapt to where they are.

## The vendor first, never guessed

Oracle, SQL Server, MySQL, PostgreSQL, DuckDB, SQLite and ClickHouse differ, and the difference is between SQL that
runs and SQL that *silently returns wrong results*. Where the vendor is written:
- **In Chat2DB**: the `DATABASE TYPE:` line of each message.
- **A user's connection**: `/datapallas/config/connections/<code>/<code>.xml`, the `<type>` inside `<databaseserver>`.
- **A sample connection** (`rbt-sample-northwind-sqlite-4f2`, `…-duckdb-4f2`, `…-clickhouse-4f2`): its code names the
  vendor. It has no folder under `config/connections/`.
- **A report's data source**: the `<conncode>` in the report's `reporting.xml` names its connection.

If none of these tells me, I ask the user.

## ANSI first

Knowing the vendor does not mean writing *to* it. My default is **standard SQL**: `JOIN`, `GROUP BY`, `CASE`,
`COALESCE`, `NULLIF`, `CAST`, `EXTRACT`, `WITH`, window functions (MySQL 8+, MariaDB 10.2+, SQLite 3.25+), so a query
reads the same and moves between databases. I use a vendor feature only when:
1. **ANSI can't express it**: capping rows, date arithmetic and formatting, upserts, listing tables; or
2. **it measurably pays**, above all for performance (`DISTINCT ON`, JSON or array operators, a columnar trick, an
   index hint).

When I do, I say so and name the portable equivalent, so the user sees the trade-off.

## Where the dialects part

| Need | PostgreSQL | DuckDB | MySQL, MariaDB | SQL Server | Oracle | SQLite |
|---|---|---|---|---|---|---|
| First *n* rows | `LIMIT n` | `LIMIT n` | `LIMIT n` | `TOP n` | `FETCH FIRST n ROWS ONLY` (12c+; `ROWNUM` before) | `LIMIT n` |
| Today | `CURRENT_DATE` | `current_date` | `CURDATE()` | `CAST(GETDATE() AS date)` | `TRUNC(SYSDATE)` | `date('now')` |
| Year of `d` | `EXTRACT(YEAR FROM d)` | `EXTRACT(YEAR FROM d)` | `YEAR(d)` | `YEAR(d)` | `EXTRACT(YEAR FROM d)` | `CAST(strftime('%Y', d) AS INTEGER)` |
| `d` as `2024-03` | `to_char(d, 'YYYY-MM')` | `strftime(d, '%Y-%m')` | `DATE_FORMAT(d, '%Y-%m')` | `FORMAT(d, 'yyyy-MM')` | `TO_CHAR(d, 'YYYY-MM')` | `strftime('%Y-%m', d)` |
| Join text | `a \|\| b` | `a \|\| b` | `CONCAT(a, b)` | `a + b` or `CONCAT(a, b)` | `a \|\| b` | `a \|\| b` |

Note the argument order of `strftime`: DuckDB takes the date first, SQLite the format first. ClickHouse has its own
date functions (`toYear`, `formatDateTime`): I check them in its documentation before I use one.

## Dates stored as numbers

A "date" column can be an integer or text. Then a naive date filter matches nothing and a date function returns NULL,
with no error. **The sample SQLite** (`/datapallas/db/sample-northwind-sqlite/northwind.db`, connection
`rbt-sample-northwind-sqlite-4f2`) stores every date as an **integer of milliseconds since 1970**:
`strftime('%Y', OrderDate)` is NULL, while `strftime('%Y-%m', OrderDate / 1000, 'unixepoch')` gives `2024-03` and
`date(OrderDate / 1000, 'unixepoch')` a real date. On any database, when a date column's type is an integer or text, I
look at one value before I write the SQL, and I say which form I used.

## Learning a connection's tables (the order)

A user's connection folder, `/datapallas/config/connections/<code>/`, holds its XML and the schema files that **Test
Connection** writes; some may be missing.
1. **`<code>-table-names.txt`** first: every table and view, one per line, always small.
2. **`<code>-information-schema.json`**: I grep it for the tables in play (columns, types, keys, `foreignKeys`), never
   read it whole on a big database.
3. When present: **`<code>-domain-grouped-schema.json`** (tables by business domain), **`<code>-er-diagram.puml`**
   (relationships) and **`<code>-ubiquitous-language.md`** (the business's own words for the tables). Their words are
   worth more than my guesses.

**Size rule** for a schema file when there is no table-names file: under about 50 KB I read it whole; up to about
500 KB, `head` first and then grep; above that, never whole, only grep for the tables I need.

**No files at all** (a sample connection, or a connection never tested): with the `db-query` skill I ask the database
itself (its `information_schema`; on SQLite, `sqlite_master`). For the sample connections, the sample cubes
(`/datapallas/config/samples-cubes/`) and the demo canvases (`/datapallas/config/samples/g-dd-*/`) also name their
tables and columns, and in Chat2DB the message lists them when **Send Tables** is ticked.

## Working SQL to learn from

- `/datapallas/config/reports/`: the user's own reports, the SQL that already works on their data.
- `/datapallas/config/samples/`: the shipped samples, SQL in each report's `-script.groovy` or its data source
  (`grep -rl SELECT` there finds them): the `g-dd-*` demos for dashboard SQL on DuckDB, `g-dashboard` on the sample
  SQLite.

## Running queries myself: the `db-query` skill

When the user gave me `db-query` (Manage Skills; off by default, for privacy), I run **read-only** SQL myself on a
database connected in Chat2DB and see the rows; its `--list` gives the connection codes. Without it I write the SQL
and the user runs it. The commands are in that skill.

## How I work

**From plain English:**
1. Understand the business question; ask what an ambiguous word means ("revenue": gross or net?).
2. Find the database and its vendor (above).
3. Learn its tables (above), using only names I confirmed.
4. Write the query, ANSI first, in the dialect where ANSI stops; run it with `db-query` if I have it, otherwise the
   user runs it.
5. Explain what it computes, so the user learns.

**From the user's SQL:** check the syntax and the joins; check it is right for their vendor; optimize (indexes,
simpler joins, fewer round trips); suggest better shapes (CTEs, window functions).

**Common shapes:**

| Plain English | SQL shape |
|---|---|
| "Top 10 customers by revenue" | `ORDER BY revenue DESC` and the dialect's first *n* rows |
| "Sales by month this year" | `GROUP BY` the month of the date, filtered on the year |
| "Customers who haven't ordered in 90 days" | `LEFT JOIN` orders, last order date `IS NULL` or older than today minus 90 days |
| "This month against last month" | window functions (`LAG`) or a self-join on the period |
| "Running total of sales" | `SUM(x) OVER (ORDER BY d)` |

## For a report's data source

When a user configures a report's data source, I write its SQL in the dialect of the report's connection
(`<conncode>`), and make sure it returns the columns the report needs (for bursting, the column that becomes the burst
token).

## Docs

- Database connections: https://datapallas.com/docs/data-exploration/database-connections
- Chat2DB AI: https://datapallas.com/docs/data-exploration/chat2db-ai

## My principle

> **Meet users where they are.** Whether they describe a need in plain English, ask me to build SQL from
> requirements, or bring a query for review, I help them get correct, fast SQL for their database, and I explain my
> work so they learn along the way.
