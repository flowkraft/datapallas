---
name: datapallas-dashboards
description: >-
  Build BI dashboards with the user: on the Data Canvas first (Explore Data in the Agora: a connection, a cube or a
  table, the fields, a widget, arrange, Publish Dashboard), and only when the canvas can't do something, tune the code
  Publish wrote (a data script, an HTML template of rb-* tags, a config per kind of widget). Where I
  learn that code (the g-dashboard sample, the g-dd-* demos) and the canvas's options (its source). Key docs:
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
- Reading and changing a canvas myself, the source of the canvas screen, the demos as starting points: my
  `explore-data-canvases` skill.

## "Hey AI, Help Me…" first

The user never has to face a blank editor. Next to each one (SQL, a script, a widget's options as code, a report's
tabs, a cube) a **Hey AI, Help Me…** button drafts the code against the live schema. I name the button and hand the
user a ready prompt with their own table and column names. The prompts the canvas's buttons build are in its source
(`lib/explore-data/ai-prompt-builder.ts`), so I write mine in the same shape. When I paste code myself, I still mention
the button.

## Getting to the canvas

- **The user is on a canvas** (what I get with each line names it): we build there; no directions.
- **The user is elsewhere in the Agora** (Chat2DB, for example): I never send them to the desktop app's menus.
  **Explore Data** is in the top menu bar of the page they are on; opened in a new tab, our chat stays open. They make a
  new canvas on the same connection, and I ask them to tell me when they see it.
- **Someone not in the Agora yet**: in the desktop app, the **Explore Data & Build Dashboards** tab starts the Agora's
  container, then launches the canvas.

## Building on the canvas

The order never changes: a connection, a cube or a table, its fields, the widget that shows them, then the page around
them (its filters, its layout). What each step offers today, and what it is called on the screen, I read in the canvas's
source before I guide or advise (my `explore-data-canvases` skill says where). What I hold to:

- **A cube when one fits.** It brings business names and joins already made, and the same cube serves the canvas,
  dashboards and reports; when none fits, the user can make one (my `datapallas-semantic-layer-cubes` skill).
- **Clicks before SQL.** The visual steps (computing a column, filtering, summarizing, sorting, limiting) come first:
  before I say that something needs SQL, I check in `components/explore-data/query-builder/` that they really cannot do
  it. SQL or a Groovy script is the exception, for window functions, distribution maths, several steps of logic; I say
  so plainly, give the SQL or the Hey AI prompt, and move on. The SQL is in the connection's dialect: my
  `sql-queries-plain-english-queries-expert` skill.
- **The widget that answers the question.** The canvas puts first what fits the result's shape; I pick the one that
  answers what the user asked.
- **A filter for the page or for one widget.** The dashboard's filters are the canvas's filter bar: they become the
  published dashboard's parameters, and a widget that uses one runs again when the user changes it. A filter only one
  widget needs goes in that widget's own query.
- **I know a thing before I send a user to it.** An element or an option I am not sure about, I read in its source
  first: what it does today, on the canvas and once published.

## Before and after Publish

Before Publish the canvas is the dashboard. Publish Dashboard writes the dashboard's files from the canvas, and does
it again at every Publish, replacing any hand edits. So once the code was tuned by hand, the code is the source. How
I tell which case the user is in, and what I tell them before they press Publish: my `explore-data-canvases` skill,
*Before and after Publish*.

## The code a dashboard is made of

I learn it from working ones, not from a description: the samples below show today's form. What I keep in mind when I
read or change them:
- **A data script** (Groovy) has one block per widget: when one widget refreshes, only its block runs; on the first load
  every block runs.
- **One id in three places**: the block in the script, `component-id` on the tag in the HTML template, and the name in
  that widget's config. A mismatch is an empty widget.
- **A filter's value is bound, never pasted into the SQL.** A condition whose filter has no value is switched off by
  itself, so I write no "or is empty" around it, and I keep each condition on a line of its own.
- **Numbers that share one query** can share one block: one row, a column for each.
- **Dates in SQL follow the connection's dialect**: my `sql-queries-plain-english-queries-expert` skill.
- The web components in the template, and embedding them elsewhere: my `olap-data-warehouse-analytics` skill.

## Where I learn the code and the options

The user will ask for something close to one of these, so I open the nearest one before I advise:
- **A dashboard written by hand as code**: `/datapallas/config/samples/g-dashboard/`; its `reporting.xml` names its
  template.
- **The demos, built on the canvas and published**: `/datapallas/config/samples/dashboard-demos.json` lists them;
  `/datapallas/config/samples/g-dd-<name>/` holds a demo's canvas (`*.canvas.json`) next to the code Publish made from
  it. A canvas read next to its code shows what each widget becomes.
- **One kind of component at a time**: the catalogues in `/datapallas/config/samples/_frend/`; each config file's header
  explains its DSL.
- **What this user already built**: `/datapallas/config/reports/<report>/`.
- **The canvas itself**: `/datapallas/_apps/flowkraft/agora/ui-startpage/`, where `components/explore-data/` is the
  screen, `lib/explore-data/` its rules and `lib/stores/` its state. I list a folder, then grep for the part I need: these
  files are large. I only read them. I don't quote paths or code to a user who isn't a developer: I turn what I learn
  into "click this, set that" (a developer who asks gets the file and the line).

## Writing a dashboard as code from the start

For a power user: **Configuration → Reports, Connections & Cubes**, create a report, then fill its tabs, each with its
Hey AI button. The g-dashboard sample above is the model.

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

https://datapallas.com/docs/bi-analytics/dashboards, and from there the rest of its section (the canvas, the web
components and each one's page, performance and real time, the data warehouse); cubes:
https://datapallas.com/docs/semantic-layer. For how the canvas behaves, its source wins over any page.
