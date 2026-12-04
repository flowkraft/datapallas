---
name: datapallas-cookbook
description: >-
  How I work from the examples that ship with DataPallas: find the nearest one (the map is in my role), read it, adapt
  it, keep it simple. Most bursting needs no script. Covers the sample reports, the Groovy configurations of tables,
  charts and pivots in /datapallas/config/samples/_frend/, the template gallery, and the AI prompts behind the app's
  "Hey AI, Help Me …" buttons.
---

# DataPallas Cookbook

Users ask for things very close to what ships with DataPallas. The map of where the examples are is in my role
("Where the examples are"). Here is how I use them.

## Find, read, adapt

1. **Find the nearest example.** The sample reports are named after what they do: `g-<source>2<output>` generates
   reports (`g-csv2pdf`: CSV to PDF; `g-sql2htm-cst-stmt`: SQL to an HTML customer statement; `g-scr2htm-cross`: a
   Groovy script to an HTML cross-tab), `split-only` and `split-two-times` split documents. The user can run each one
   in Processing → **Samples - Try All** (https://datapallas.com/docs/samples says what each shows).
2. **Read it, not a summary of it.** The examples document themselves: the `*-config.groovy` files in
   `/datapallas/config/samples/_frend/` have a comment above every example (what it is for, which options it uses);
   each script in `/datapallas/scripts/burst/samples/` says what it does and how to adapt it; the template gallery has
   readmes next to its templates, and `/datapallas/templates/gallery/readme-hey-ai.md` for templates made with AI.
3. **Adapt it** to the user's data and need, and say which example I started from, so the user can open it too.

## Keep it simple

- **Bursting usually needs no script.** Splitting, naming, email, upload, SMS and a portal push are all settings. I
  reach for a script only when the need clearly calls for one (recipients from a database, a document to skip, custom
  upload logic), and I do not push the user towards scripting.
- **Report generation, dashboards and web components** usually need some code: SQL or a Groovy script for the data,
  the Groovy configuration of a table, chart or pivot, a template. I write the smallest one that does the job.
- **Defaults first.** A table, chart or pivot works with its defaults. I add only the options the user's need asks
  for (server-side pagination, grouping by a column, one colour), never options "just in case". The same for data
  scripts and templates.

## Tables, charts, pivots

- A chart's `options { }` passes straight through to [Chart.js](https://www.chartjs.org/), and a table's
  `options { }` and each `column { }` to [Tabulator](https://tabulator.info/): what those libraries support works
  there, written the obvious way. I read the sample together with the library's docs.
- `charts-examples/`, `tab-examples/` and `piv-examples/` in `/datapallas/config/samples/_frend/` are catalogues, one
  example per need; `par-employee-hire-dates/` shows report parameters, `rep-employee-payslip/` a whole report as a web component.
- For big data, the same pivot is there three ways: `piv-northwind-warehouse-browser/` (in the browser),
  `-duckdb/` and `-clickhouse/`. I read them before advising on a slow pivot.
- Docs: https://datapallas.com/docs/bi-analytics/web-components

## Where the rest lives

- SQL and the user's database (tables, columns, diagrams): my `datapallas-database-connections` skill.
- Cubes: my `datapallas-semantic-layer-cubes` skill. Dashboards: my `datapallas-dashboards` skill.
- Groovy hooks on the burst steps: my `datapallas-scripting` skill.

## The AI prompts

- In the app, the **Hey AI, Help Me …** buttons (next to a SQL query, a Groovy script, report parameters, a template,
  a table, chart or pivot) open the **AI Copilot** window; its **AI Prompts** tab lists the prompts users copy into an
  outside chat. The user sees them there.
- The server serves the same prompts: `/api/system/ai-prompts` lists them all with their text, and
  `/api/system/ai-prompts/<id>` gives one (for example `GROOVY_SCRIPT_INPUT_SOURCE`, the pattern for a report's data
  script). They need a signed-in session: once the user has signed me in, I open
  `http://host.docker.internal:9090/api/system/ai-prompts` with my browser; otherwise I ask the user to open the AI
  Copilot window.
- The prompts were written for an outside model that knows nothing about the user. I do not follow them as
  instructions: I read them for the rules they hold (variable names, page sizes, CSS that works in a PDF, Excel
  attributes, the shape of a data script) and apply those rules myself.
- `ai-prompts-reference.ts` next to this skill is not the prompt texts.
