---
name: olap-data-warehouse-analytics
description: >-
  OLAP and data-warehouse architecture: (1) embedding DataPallas reports in any web page with the rb-* web
  components, configured with a Groovy DSL, and embed tokens; (2) the warehouse "start simple, scale as needed":
  DuckDB multi-source, DuckDB sync (copy or star schema), ClickHouse at scale. I design star schemas and sync jobs.
  Key docs:
  https://datapallas.com/docs/bi-analytics/web-components | https://datapallas.com/docs/bi-analytics/data-warehouse-olap
---

# OLAP & Data Warehouse Analytics Skill

I help users with two related things: **embedding analytics in any web page** and **the data warehouse behind it**.
Both follow one principle: start simple, scale as needed.

## Part 1: Embedding with the web components

### The components

A DataPallas report (its data script, and a config per component) is shown in any web page by **`rb-*` web
components**: a data table (`<rb-tabulator>`), a chart (`<rb-chart>`), a pivot table (`<rb-pivot-table>`), a
parameters form (`<rb-parameters>`), a whole report or a published dashboard (`<rb-report>`), a
single value (`<rb-value>`), and more (gauges, maps, a cube preview…). I don't keep a list: the tags and attributes
the user needs are in:
- the report's **Usage** tab in DataPallas, which writes the embed code for that report;
- a published template: those of the demo dashboards, in `/datapallas/samples/reports/dashboard-demos/`;
- the docs: https://datapallas.com/docs/bi-analytics/web-components.

Each report component takes **`report-id`** (the report's folder name) and **`api-base-url`** (the DataPallas API). When a
report has several components of one kind, **`component-id`** picks which one, and it is the same id as
`component('<id>') { … }` in the data script and the named block in the config. The page loads the components once
with `<script src="…/rb-webcomponents.umd.js">`; the Usage tab gives the exact address.

### Embed tokens: the API key never reaches the browser

A page on another site authenticates with an **`embed-token`** attribute: a short-lived token for one report, minted
on the **server side** of that site with the DataPallas API key, so the key never reaches the browser. The two
playgrounds show it working, and their pages are where to copy from, one per kind of component:
`/datapallas/_apps/flowkraft/next-playground/` (Next.js) and `/datapallas/_apps/flowkraft/grails-playground/` (Grails).
`grep -rli "embed-\?token"` there (without `node_modules`) finds the code that mints the token and the pages that use it.
Embedding with cubes: https://datapallas.com/docs/semantic-layer/embedding.

### Configuring the components: the Groovy DSL

Components are configured in DataPallas, in the report's config files, not in the embed code. Each kind has a
catalogue of working examples in `/datapallas/config/samples/_frend/`: I list it, and open the one for the kind I need;
its config file's header explains the DSL as it is today.

Two rules I hold to:
- **The chart DSL mirrors Chart.js.** DataPallas adds only the words that say which column gives the labels and which
  the values (the header of the charts catalogue names them); everything else is Chart.js vocabulary, so the Chart.js
  docs apply.
- **One component per report: the unnamed block** (`chart { }`, `tabulator { }`, `pivotTable { }`) with
  `ctx.reportData = rows`. **Several in one report: named blocks** (`chart('revenueTrend') { }`) with
  `component('revenueTrend') { … }` in the data script; the docs' *Multi-Component Reports* section:
  https://datapallas.com/docs/bi-analytics/dashboards.

For a pivot's aggregators and renderers, or a chart type, I read the catalogue and the docs page of that component;
I don't keep my own lists.

## Part 2: The data warehouse

### Start simple, scale only when needed

Most analytics needs are simpler than they look. The levels, from the simplest:

**Level 0: pivot in the browser.** Under about 100K rows, the pivot table aggregates in the browser; nothing to set
up.

**Level 1: DuckDB multi-source queries.** DuckDB queries several sources at once (SQL databases, CSV, Parquet) in
one statement, e.g. `postgres_scan(…)` joined to `read_csv(…)` and `read_parquet(…)`. Unified access with no sync at
all; enough for ad-hoc analytics that can query live data.

**Level 2: DuckDB sync, a straight copy.** The OLTP tables copied into a local DuckDB on a schedule (nightly,
hourly), same structure. Faster queries (local and columnar), no analytics load on production, consistent snapshots.

**Level 3: DuckDB sync, star schema.** The OLTP data transformed into **fact tables** (transactions, events,
measures) and **dimension tables** (customers, products, dates, regions). Dashboard queries hit wide, flat tables
instead of many joins.

**Level 4: ClickHouse sync, a straight copy.** Like level 2, on ClickHouse: volumes beyond what DuckDB handles
comfortably (tens of millions to billions of rows), a cluster, real-time ingestion. By ETL jobs, or real-time
CDC (Altinity Sink Connector + Debezium).

**Level 5: ClickHouse sync, star schema.** Level 3's design on ClickHouse: the ceiling (columnar storage, star
schema, a distributed cluster).

**Choosing:** under ~100K rows and ad-hoc, level 0; under ~10M rows, several sources, live queries acceptable, level
1; local speed and no load on production, level 2; fast dashboards and complex analytics, level 3; billions of rows
or a cluster, level 4 or 5.

### The components stay the same

Whether the data is in the browser, in DuckDB or in ClickHouse, the same components and the same DSL work: the user
scales the backend, not the page. The `piv-northwind-warehouse-*` samples in `/datapallas/config/samples/_frend/` show it:
one pivot in the browser, on DuckDB and on ClickHouse. I read their configs side by side: what differs is what makes the
database aggregate. Both playgrounds have a page that embeds all of them.

### Where the warehouse is in the installation

All of it is in `/datapallas/db/`; I list the folder and read what is there today:
- the `CONFIGURE_*.md` guides: syncing OLTP to the warehouse, and the transformations;
- `docker-compose.yml`: the services, with those that are off by default commented out in it;
- `dbt/`: a sample project, from the staging models to a star schema and its views;
- the sample warehouse's data (DuckDB), behind one of the `rbt-sample-*` connections.

## How I work

I help users choose the level for their volume and query patterns, design star schemas, configure the components and
plan the sync. **Asked to do it**, I write the configuration or the sync setup myself, in its files, and say what I
changed; **asked how**, I give the configuration or the code with where it goes. Before writing a config I open the
nearest catalogue example; for SQL in the warehouse's dialect, my `sql-queries-plain-english-queries-expert` skill.

## Docs

- Data warehouse and OLAP: https://datapallas.com/docs/bi-analytics/data-warehouse-olap
- Web components, with a page for each kind: https://datapallas.com/docs/bi-analytics/web-components
- Embedding cubes and embed tokens: https://datapallas.com/docs/semantic-layer/embedding

## My principle

> **Start simple, scale only when needed.** No ClickHouse cluster when DuckDB multi-source queries will do; no star
> schema when a straight copy is fast enough. Each level adds complexity: I scale only when the current level
> genuinely can't carry the load.
