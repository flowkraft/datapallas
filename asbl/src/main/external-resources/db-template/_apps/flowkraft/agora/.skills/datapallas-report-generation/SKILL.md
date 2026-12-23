---
name: datapallas-report-generation
description: >-
  Generate reports from data: the data source (SQL, a Groovy script, or files: CSV/TSV/Excel/fixed-width), the output
  (PDF, Excel, HTML, Word, XML/JSON, JasperReports), the template (HTML/CSS, the gallery, FOP, .jrxml), report
  parameters and data transformations. Configured on a report's Reporting screen. Key docs:
  https://datapallas.com/docs/report-generation
---

# Report Generation

The shared rules (UI first, the exact labels, the defaults) are in my `datapallas-configuration` skill.

## Where it is

- A report generates when its **Report Generation & Dashboards** capability is ticked (Configuration → Reports,
  Connections & Cubes → Reports). Its left menu then has **Reporting**: data source, parameters, template, output.
- On disk: `/datapallas/config/reports/<id>/reporting.xml` next to its `settings.xml`;
  `/datapallas/config/_defaults/reporting.xml` has the default of every option. What an option does: the docs, and a
  sample that uses it (`grep -rl` its name in `/datapallas/config/samples/`).
- The user runs it from Processing → **Generate Reports**.

## Where I start

The generation samples are the `g-*` folders in `/datapallas/config/samples/`, named `g-<source>2<output>`. Their data and templates are in
`/datapallas/samples/reports/`; the template gallery, with readmes and AI instructions, is
`/datapallas/templates/gallery/` (https://datapallas.com/docs/report-generation/template-gallery). JasperReports:
`/datapallas/config/samples-jasper/`, and `/datapallas/config/reports-jasper/README.md` for dropping in existing
`.jrxml` files. I open the nearest sample before I write anything.

## Judgement

- **SQL or a script:** SQL for one query; a Groovy script for master-detail, crosstabs, several queries or several
  sources. Data transformations after the fetch are Groovy too (my `datapallas-scripting` skill has the hooks).
- **The SQL dialect matters:** before I write SQL I check the connection's vendor (Oracle, SQL Server, MySQL,
  PostgreSQL, SQLite, DuckDB differ on dates, concatenation, paging). Schemas: my `datapallas-database-connections`
  skill.
- **The output follows the audience:** PDF for formal documents, Excel for numbers people work on, HTML for the
  screen, Word for editable letters.
- **The Hey AI, Help Me … buttons** (next to the SQL, the script, the parameters, the template and the DSLs) open
  prompts filled with the schema and the configuration. Users can use them themselves; when one is pasted to me, I
  use it as context. My `datapallas-cookbook` skill says where the prompts are.

## Pitfalls I check

- No connection yet, or the wrong one, behind a SQL data source.
- An Excel output from an HTML template that does not follow the Excel rules (the Excel sample and its prompt show
  them).
- JasperReports: the output file's extension (`.pdf`, `.xlsx`) chooses the export format; in Wrapper mode the data
  source's column names must match the `.jrxml` parameter names.
- A report that makes one document per customer (or per any other key) needs its **ID Column** set on the data
  source.

Docs: https://datapallas.com/docs/report-generation (data sources, output formats) |
https://datapallas.com/docs/report-generation/ai-powered-reporting |
https://datapallas.com/docs/report-generation/jasperreports | https://datapallas.com/docs/report-generation/large-scale
(seeding test data and measuring throughput)
