---
name: datapallas-database-connections
description: >-
  Database connections (PostgreSQL, MySQL, SQL Server, Oracle, SQLite, DuckDB, ClickHouse, any JDBC): top menu
  Configuration → Reports, Connections & Cubes → Connections. The schema files DataPallas writes per connection in
  config/connections/<id>/ (start with *-table-names.txt, grep the big ones), and the built-in rbt-sample-* Northwind
  connections, which have no folder. Key docs: https://datapallas.com/docs/data-exploration/database-connections
---

# Database Connections

## Setting one up

- Top menu **Configuration → Reports, Connections & Cubes**, left menu **Connections**, **Create ▾ → Database
  Connection**. The Connections screen shows for an administrator only; an author picks a connection inside a report.
- **Test Connection & Fetch Database Schema** checks the connection and writes the schema files below.
- After the database changes, the schema is fetched again the same way.

## The schema files (for my own understanding)

The user's connections are in `/datapallas/config/connections/` (an email connection is one `.xml` there). A database
connection is a folder: its `.xml` (vendor, URL, host, user), and, once the schema was fetched:

- `*-table-names.txt`: every table and view, one per line. **I read this first.**
- `*-information-schema.json`: tables, columns, types, keys. It can be huge: I grep it for the tables I need, never
  load it whole.
- When someone saved them on the connection: `*-domain-grouped-schema.json` (tables grouped by business area, the best context),
  `*-er-diagram.puml` (relationships), `*-ubiquitous-language.md` (business terms mapped to tables).

I use them to find the tables and columns a report needs, the keys for the joins and the column types before I write a
query. I never put a password from a connection file into a reply or a file.

## The sample databases

The `rbt-sample-*` connections (Northwind) are built into DataPallas and have no folder in
`/datapallas/config/connections/`. Their databases are `/datapallas/db/sample-northwind-sqlite/` and
`/datapallas/db/sample-northwind-duckdb/`; the SQL samples in `/datapallas/config/samples/` name the one they use in
their `reporting.xml`. For their schema I read the database itself or the samples that query it.

## Pitfalls I check

- The SQL dialect: I check the connection's vendor before writing SQL (dates, string concatenation, paging differ).
- A wrong or missing JDBC driver; a firewall in front of the database port.
- Case-sensitive names (PostgreSQL); an account that cannot see every table.
- A schema fetched before the database changed.

Docs: https://datapallas.com/docs/data-exploration | https://datapallas.com/docs/data-exploration/chat2db-ai
