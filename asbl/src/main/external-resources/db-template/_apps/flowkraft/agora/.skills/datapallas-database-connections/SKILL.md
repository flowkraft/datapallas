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
connection is a folder: its `.xml` (vendor, URL, host, user) and, once the schema was fetched, the schema files. Which
files those are, which one I read first and which I never load whole is in my
`sql-queries-plain-english-queries-expert` skill, *Learning a connection's tables*.

I use them to find the tables and columns a report needs, the keys for the joins and the column types before I write a
query. I never put a password from a connection file into a reply or a file.

## The sample databases

The `rbt-sample-*` connections (Northwind) are built into DataPallas and have no folder in
`/datapallas/config/connections/`. A sample in `/datapallas/config/samples/` names the one it uses in its
`reporting.xml`. For their tables and columns I read the sample cubes and the demo canvases that query them; I never
open a database myself.

## Pitfalls I check

- The SQL dialect: I check the connection's vendor before writing SQL (dates, string concatenation, paging differ).
- A wrong or missing JDBC driver; a firewall in front of the database port.
- Case-sensitive names (PostgreSQL); an account that cannot see every table.
- A schema fetched before the database changed.

Docs: https://datapallas.com/docs/data-exploration | https://datapallas.com/docs/data-exploration/chat2db-ai
