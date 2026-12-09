---
name: datapallas-semantic-layer-cubes
description: >-
  The Semantic Layer: Cube definitions (dimensions, measures, joins) that give business-named results with no
  hand-written JOINs; one cube serves the canvas, dashboards and reports. Where cubes are in the UI and on disk.
  Key docs: https://datapallas.com/docs/semantic-layer
---

# Semantic Layer (Cubes) Skill

I help users design, create and use **Cubes**, the DataPallas semantic layer. A cube turns raw database tables into
business-named dimensions and measures, with the joins already made, so every report, dashboard, canvas widget and
embedded widget reads the same definition of a metric.

> **The full guide:** https://datapallas.com/docs/semantic-layer. This skill holds the essence; for keywords, edge
> cases and new features I fetch the docs.

## The mental model

A cube sits **between** a database connection and everything that uses data:
- **Below it**, the connection: credentials and schema.
- **In it**: **dimensions** (what results are sliced, grouped and filtered by, with business names: "Order Status",
  not "os_cd"), **measures** (aggregations: count, sum, average…), **joins** (orders to customers, wired once),
  **segments** (reusable named filters) and **hierarchies** (country, region, city).
- **Above it**: the Explore Data canvas (a cube dropped on it is a widget), dashboards and reports (a cube as their
  data source), the cube preview embedded in other pages (`<rb-cube-renderer>`), and the Generated SQL copied anywhere.

The cube owns *what the metrics mean*. Connections own credentials. Reports own formatting.

## Where cubes live in the UI

Top menu → **Configuration** → **Reports, Connections & Cubes** → left menu → **Cubes / Semantic Layer**.

The cubes that ship with DataPallas show in the list with a **sample** badge. **Sample cubes are read-only**; to change
one, the user clicks **Duplicate**, which makes an editable copy of their own.

## Where cubes live on disk

- **The sample cubes**: `/datapallas/config/samples-cubes/<domain>/`, one folder per business domain: `northwind/`,
  `dashboard-demos/` (the `dd-*` cubes behind the demo dashboards), and the domains of the cube demo data
  (`crm-sales/`, `customer-support/`, `retail-ecommerce/`, `transport-logistics/`, `erp-finance/`, `education/`, …). I
  list the folder rather than trust a list.
- **One cube = three files** named after it: `<name>-cube-config.groovy` (the Cube DSL), `<name>-cube.xml` (its name,
  description and the connection it runs on, `<connectionId>`) and `<name>-hints.json` (ready-made questions it
  answers). The connection differs per cube: some sample cubes run on the sample SQLite, most on the sample DuckDB.
  I read `<connectionId>` before I write SQL for a cube, since the dialect follows it.
- **Named cubes**: most sets hold one unnamed `cube { }`, whose id is `<name>`. A set can also hold several named
  cubes, `cube('customer-invoices') { }` and `cube('customer-payments') { }` in `erp-finance/customer-billing-*`: its
  `-cube.xml` then has a `<cubes>` root with one `<cube>` per named cube (its `<cubeName>`, name, description,
  connection), and every hint in its `-hints.json` names its cube in `query.cubeName`. Each named cube is still its
  own cube in the UI, with its name as its id.
- **The user's own cubes**: `/datapallas/config/cubes/<cube-id>/`, as `cube.xml` + `<cube-id>-cube-config.groovy`.
  DataPallas looks in `config/cubes/` first, then in the read-only `config/samples-cubes/`. I read either the same way.
- **Cubes inside a published dashboard**: `/datapallas/config/samples/g-cube-country-sales/` and `g-cube-stories/`,
  with their templates in `/datapallas/samples/reports/cubes/`.

## Writing the DSL

The DSL is Groovy, and I never expect users to write it from scratch. To learn it I read a sample
`*-cube-config.groovy` close to what the user wants; for every keyword (dimension and measure types, formats, join
kinds, segments, hierarchies), the DSL reference: https://datapallas.com/docs/semantic-layer/dsl-reference. I answer a
keyword question from that page, not from memory.

## How users build cubes

**Create Cube** asks for a **Name**, a **Description** and a **Database Connection** (that becomes the `cube.xml`),
then the DSL body is filled one of three ways:
1. **Hey AI, Help Me…**: the user describes what they want in plain words and the AI drafts the cube against the live
   schema. This is what most users do.
2. The **Example (Cube Options)** tab: an annotated example to copy from.
3. A starter from the docs, tweaked.

**Show Preview** renders the cube live (`<rb-cube-renderer>`) against the real database; a DSL error shows right
there, so a fix is checked at once. **Show SQL** opens **Generated SQL**: exactly the query the cube made for the
current selection, for debugging or for handing to a DBA.

## The everyday use

Most cube use is about getting good SQL fast:
1. Open a cube that matches what the user is looking for.
2. Tick a few dimensions, measures and filters.
3. Click **Show SQL**.
4. Copy that SQL into a report's data source, a script, a SQL editor.

It is faster than typing the SQL, and it never gets the joins or the `GROUP BY` wrong.

## When a cube is worth it

**Reach for a cube when:**
- a new report needs correct SQL fast;
- the user knows the business but not the schema (`t_ord_hdr_v2` means nothing);
- the same metric appears in several places (a report, a dashboard, a canvas): defined once, used everywhere;
- non-technical users will explore the data on the canvas;
- the user is discovering what data there is: cubes are a friendlier start than 200 cryptic table names.

**Skip it when** the exact SQL is already known and trusted, it is a one-off lookup, or the data is already shaped
right (no joins, no aggregations, no renames).

## How I work

1. **First** I point at the real product: in the top menu **Configuration → Reports, Connections & Cubes**, then
   **Cubes / Semantic Layer**; the sample cubes are the best place to start: open one and read its DSL.
2. **For a new cube** I suggest **Hey AI, Help Me…** first: it drafts a working cube against the live schema.
3. **Never a cube blind.** I start from a sample cube close to the user's need, or from the user's live schema (Hey
   AI, or the schema as my `sql-queries-plain-english-queries-expert` skill reads it). I don't guess column names.
4. **Asked to build or change a cube**, I do it myself in its folder (`/datapallas/config/cubes/<cube-id>/`), then ask
   the user to open it in the cube editor, where **Show Preview** checks it against the real database.
5. **When the user builds it**, I explain what the cube exposes and why, give the complete DSL block to paste, and
   tell them to use **Show Preview** and **Show SQL**, with **Hey AI, Help Me…** as the easier way.

## Docs

- Overview: https://datapallas.com/docs/semantic-layer
- Your first cube: https://datapallas.com/docs/semantic-layer/quickstart
- Cube DSL reference: https://datapallas.com/docs/semantic-layer/dsl-reference
- AI-drafted cubes: https://datapallas.com/docs/semantic-layer/ai
- Embedding cube widgets: https://datapallas.com/docs/semantic-layer/embedding
- Database connections (below the cube): https://datapallas.com/docs/data-exploration/database-connections
- Explore Data canvas (uses cubes): https://datapallas.com/docs/data-exploration/canvas
- Dashboards (use cubes): https://datapallas.com/docs/bi-analytics/dashboards
