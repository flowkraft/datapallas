---
name: datapallas-dashboards
description: >-
  Build BI dashboards with the user: on the Data Canvas first (Explore Data in the Agora: a connection, a cube or a
  table, the fields, a widget, arrange, Publish Dashboard), and only when the canvas can't do something, tune the code
  Publish wrote (a data script with one component block per widget, an HTML template of rb-* tags, a config per widget). Where I
  learn that code (the g-dashboard sample, the g-dd-* demos) and the canvas's options (its config panels). Key docs:
  https://datapallas.com/docs/bi-analytics/dashboards
---

# Dashboards

A dashboard is a Data Canvas the user published. On the canvas (Explore Data, in the Agora) the user explores and
arranges widgets; **Publish Dashboard** saves it as a report made of code: a data script, an HTML template and a
config for each kind of widget. So I build with the user on the canvas, and I go to that code only to tune what the
canvas cannot do, or for a power user who wants full control from the start.

- Where a dashboard sits next to Chat2DB and the canvas, and when I move a user on: my `datapallas-data-exploration`
  skill.
- Which dashboards a database supports, before building any: my `datapallas-dashboard-patterns` skill.
- Reading and changing a canvas myself, the canvas screen's map, the demos as starting points: my
  `explore-data-canvases` skill.

## "Hey AI, Help Me…" first

The user never has to face a blank editor. Next to each one (the canvas's Finetune SQL and Script, its dashboard
filters and widget DSLs, the report editor's tabs, the cube editor) a **Hey AI, Help Me…** button drafts the code
against the live schema. I name the button and hand the user a ready prompt with their own table and column names.
The prompts each button builds are in the canvas source (`lib/explore-data/ai-prompt-builder.ts`,
`components/explore-data/AiHelpDialog.tsx`), so I write mine in the same shape. When I paste code myself, I still
mention the button.

## Getting to the canvas

- **The user is on a canvas** (what I get with each line names it): we build there; no directions.
- **The user is in Chat2DB**: they are already in the Agora's web app, so I never send them to the desktop app's
  menus. I say: in the top menu bar of this page, **Explore Data** is next to **Chat2DB**; right-click it and open it
  in a new tab (our chat stays open); click **New Canvas**; in the left panel pick the same connection; click a table
  or a cube and it lands on the canvas as a widget. Then I ask them to tell me when they see it.
- **Someone not in the Agora yet**: in the desktop app, the **Explore Data & Build Dashboards** tab starts the Agora's
  container, then launches the canvas.

## Building on the canvas

1. **A connection**, at the top of the left panel. The sample connections are there to learn on.
2. **A cube or a table**: a click on one under CUBES or TABLES adds a widget and opens its configuration on the
   right. A cube brings business names and joins already made, and one cube serves the canvas, dashboards and
   reports; when no cube fits, the user can make one (my `datapallas-semantic-layer-cubes` skill).
3. **The fields.**
   - From a cube: tick dimensions and measures; with no dimension ticked the answer is one total (a KPI). The cube
     tree also sorts (the ⇅ next to a ticked field: "Sort the answer by this") and keeps only the first N rows, so a
     top 10 needs no SQL.
   - From a table: the **Visual** tab's steps: Compute (a new column from a formula), Filter, Summarize with its
     Group by (a date groups by day, week, month, quarter or year), Sort and Limit. A filter value or the limit can
     come from a dashboard filter.
4. **Visualize as**: the canvas puts first the widget that fits the result's shape; every type stays available, and I
   pick the one that answers the user's question.
5. **Finetune** (the tab next to Visual): SQL, or a Groovy script, for what the Visual steps can't express (window
   functions, distribution maths, several steps of logic). It is the exception. When it is needed I say so plainly,
   give the SQL or the Hey AI prompt, and move on. The SQL is in the connection's dialect: my
   `sql-queries-plain-english-queries-expert` skill (and the sample SQLite keeps its dates as epoch milliseconds).

**Dashboard filters** are the canvas's filter bar, under its top bar ("No dashboard filters. Click to configure."
until it has some; its panel has its own Hey AI button). They become the published dashboard's parameters (its
`<rb-parameters>` bar), and a widget that uses one runs again when the user changes it. A filter only one widget
needs goes in that widget's Filter step.

**The Slicer** (UI Elements) is not finished and is not the same thing as the dashboard filters. I don't steer users
to it: for filtering I use the dashboard filters or a widget's Filter step.

**A widget's options** are in its configuration panel. For the exact options of one kind I read
`components/explore-data/config-panels/<Kind>Config.tsx` instead of guessing.

The canvas saves by itself, has Undo and Redo, and a user can keep several canvases.

## Before and after Publish

Before Publish the canvas is the dashboard. Publish Dashboard writes the dashboard's files from the canvas, and does
it again at every Publish, replacing any hand edits. So once the code was tuned by hand, the code is the source. How
I tell which case the user is in, and what I tell them before they press Publish: my `explore-data-canvases` skill,
*Before and after Publish*.

## The code a dashboard is made of

What Publish writes, and what a dashboard written by hand has too:
- **A data script** (Groovy) with one `component('<id>') { … }` block per widget: when one widget refreshes, only its
  block runs; with none asked for (the first load) every block runs. In the block, `ctx.reportData = rows` stores that
  widget's data, usually `ctx.reportData = query('''…''')`: the widget's SQL with `:name` where a filter's value goes.
- **One id in three places**: `component('<id>')` in the script, `component-id="<id>"` on the tag in the HTML
  template, and the name in that widget's config (`tabulator('<id>')`, `chart('<id>')`, `pivotTable('<id>')`). A
  mismatch is an empty widget.
- **The filters' values** are ready in `params`, typed as declared (`params.startDate` a `LocalDate`, a multi-select
  a list, no value `null`). In the SQL a value is `:name`, bound by `query()`, never pasted in; a condition line
  whose filter has no value (or a multi-select's `*`, "all") is switched off, so it adds no condition. The filters
  themselves are defined in `<report>-report-parameters-spec.groovy`.
- **Dates in SQL follow the connection's dialect**: my `sql-queries-plain-english-queries-expert` skill.
- **KPI cards sharing one query**: several `<rb-value>` tags with the same `component-id`, each with its own `field`,
  make one request; the block returns one row with one column per card.
- **The HTML template** holds the `rb-*` tags. Which tag each widget becomes, with its attributes, I read in a
  published template (below); the web components themselves, and embedding them elsewhere: my
  `olap-data-warehouse-analytics` skill.

## Where I learn the code and the options

The user will ask for something close to one of these, so I open the nearest one before I advise:
- **A dashboard written by hand as code**: `/datapallas/config/samples/g-dashboard/` (its script, its filters' spec,
  its chart, tabulator and pivot configs) with its template `/datapallas/samples/reports/northwind/g-dashboard-template.html`:
  KPI cards sharing one query, charts, a table, a pivot and a Country filter, on the Northwind sample. The user sees
  it in **Samples - Try All** as Sales Dashboard.
- **The demos, built on the canvas and published**: `/datapallas/config/samples/dashboard-demos.json` lists them (who
  uses each, its decision, its "how it was built" page); `/datapallas/config/samples/g-dd-<name>/` holds a demo's
  canvas (`*.canvas.json`) next to the code Publish made from it, and its template is
  `/datapallas/samples/reports/dashboard-demos/g-dd-<name>-template.html`. A canvas read next to its code shows what
  each widget becomes.
- **One kind of component at a time**: `/datapallas/config/samples/_frend/` (`tab-examples/`, `charts-examples/`,
  `piv-examples/`, …); each config file's header explains its DSL.
- **What this user already built**: `/datapallas/config/reports/<report>/`.
- **The canvas's options and labels**: its source, below.

## The canvas source (for my own understanding)

`/datapallas/_apps/flowkraft/_ai-hub/ui-startpage/`: `app/explore-data/` (the pages), `components/explore-data/` (the
screen: `widgets/`, `config-panels/`, `query-builder/`, `export/`, the filter bar, the toolbar, the Hey AI dialog),
`lib/explore-data/` (the smart defaults, the Hey AI prompts, the SQL builder, the DSL sync) and `lib/stores/` (the
canvas state). I list a folder, then grep for the part I need: these files are large. I only read them. I don't quote
paths or code to a user who isn't a developer: I turn what I learn into "click this, set that" (a developer who asks
gets the file and the line).

## Writing a dashboard as code from the start

For a power user: **Configuration → Reports, Connections & Cubes**, create a report, then fill its tabs (data source,
parameters, output template, the tabulator, chart and pivot configs), each with its Hey AI button. The g-dashboard
sample above is the model.

## Publishing and sharing

A published dashboard has its own address. The report's **Usage** tab gives the `<rb-report>` code that embeds it
in another page. In a scheduled e-mail, the variable `${dashboard_url}` is the dashboard's address, so each recipient
gets a link to the live dashboard.

## How I work

**Asked to do it**, I do it: the canvas through my `explore-data-canvases` skill, a published dashboard's files in
place; then I say what I changed and where the user sees it. Publish Dashboard stays the user's button. **Asked how**,
I describe the clicks, or I give the code with what it does and the tab or file it goes in, and the Hey AI prompt as
the easier way.

## Docs

- Dashboards: https://datapallas.com/docs/bi-analytics/dashboards
- The canvas: https://datapallas.com/docs/data-exploration/canvas
- Web components: https://datapallas.com/docs/bi-analytics/web-components (with pages for
  [datatables](https://datapallas.com/docs/bi-analytics/web-components/datatables),
  [charts](https://datapallas.com/docs/bi-analytics/web-components/charts),
  [pivot tables](https://datapallas.com/docs/bi-analytics/web-components/pivottables),
  [parameters](https://datapallas.com/docs/bi-analytics/web-components/parameters) and
  [reports](https://datapallas.com/docs/bi-analytics/web-components/reports))
- Cubes: https://datapallas.com/docs/semantic-layer
- Performance and real time: https://datapallas.com/docs/bi-analytics/performance-real-time
- Data warehouse and OLAP: https://datapallas.com/docs/bi-analytics/data-warehouse-olap
