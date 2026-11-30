---
name: explore-data-canvases
description: >-
  Read, create and change the Data Canvases of /explore-data (the AI Hub's canvas that becomes a dashboard when the
  user publishes it): list them, read one as JSON (its widgets, filters, parameters, dashboard settings), make a new
  one, change one's widgets or settings. Use when the user, on a canvas or about one, asks me to build or change a
  dashboard's canvas. Publishing stays the user's button; before it the canvas is the dashboard, after it the code may be (how I
  tell, and where a change goes). Also: the dashboard demos DataPallas ships (where they are,
  how a user starts from one, what to learn from them) and the canvas screen's map, to guide the user click by click.
compatibility: python3; DataPallas running (its backend on port 9090).
---

# Data Canvases (explore-data-canvases)

A Data Canvas is what the user builds on `/explore-data`: widgets on a 12-column grid, the canvas's filters
(parameters) and its dashboard settings. The DataPallas backend keeps each canvas (`/api/explorations`, the same API
the page uses); **Publish Dashboard** turns one into a dashboard report. I read and change canvases with this
script; how to design the dashboard itself is in my `datapallas-dashboards` and `datapallas-dashboard-patterns` skills.

**Before I build a dashboard or change its shape (its widgets, their kinds, its filters), I load my
`datapallas-dashboard-patterns` skill and follow it** (its `references/layout-and-widgets.md`: the finding in the title,
the KPI row, a relative date default, which chart for which data). A demo's canvas shows how a widget is made, not
whether the page is good: the skill says that.

```bash
python3 <skill directory>/scripts/canvases.py list                                # the canvases, newest first
python3 <skill directory>/scripts/canvases.py get <id> --summary                  # its widgets' ids and types, its parameters
python3 <skill directory>/scripts/canvases.py get <id> --out /tmp/canvas.json     # all of it, the state as JSON, to edit
python3 <skill directory>/scripts/canvases.py update <id> --from /tmp/canvas.json  # sends name, description, connectionId, state
python3 <skill directory>/scripts/canvases.py create "Sales by region" --from /tmp/new.json
python3 <skill directory>/scripts/canvases.py cube-sql <cubeId> --connection <connectionId> --selection /tmp/sel.json  # a cube widget's SQL
```

`<skill directory>` is the "Skill directory:" path shown at the end of this skill when it was loaded.

- `update` sends only what the file holds (any of `name`, `description`, `connectionId`, `state`); the rest stays.
  The file `get --out` writes can go back as it is, after my edits.
- The script reads the installation's API key from its file and sends it; it never prints it, and I never read or
  show that file myself. `DP_API_URL` is the backend's address, already set for me in every mode (default
  `http://host.docker.internal:9090/api`): I never pass another one, nor an address I found by looking around.
- This script is my only way to the backend. I never call it myself (curl, a script of mine) and never run a query for
  its rows: what each widget shows reaches me with each line (its rows counted, its error), and data is the `db-query`
  skill's, only when the user gave it to me in Manage Skills.
- A `state` that the page could not read is refused before it is sent (exit code 2), with the reason.

## The canvas as JSON

```json
{
  "id": "…", "name": "Sales by region", "description": "", "connectionId": "rbt-sample-northwind-duckdb-4f2",
  "exportedReportCode": null,
  "state": {
    "widgets": [
      { "id": "w-1732780000000-ab12c", "type": "chart",
        "gridPosition": { "x": 0, "y": 0, "w": 6, "h": 4 },
        "dataSource": { "mode": "visual", "visualQuery": {
            "table": "Orders", "filters": [], "summarize": [{ "aggregation": "SUM", "field": "Freight" }],
            "groupBy": ["ShipCountry"], "sort": [{ "column": "ShipCountry", "direction": "ASC" }], "limit": 100 } },
        "displayConfig": {}, "columns": null, "shape": null }
    ],
    "parametersConfig": { "parameters": [] },
    "dashboardSettings": { "autoRefreshMinutes": 15 }
  }
}
```

- `type`: chart, tabulator, pivot, number, map, sankey, gauge, trend, progress, detail, text, divider, iframe, slicer.
- `gridPosition`: x and w in the 12 grid columns, y and h in rows; widgets do not overlap.
- `dataSource.mode`: `visual` (a `visualQuery` on a table, or `kind: "cube"` with `cubeId` and `cubeSelection`),
  `sql` (`sql`), `ai-sql`, or `script` (Groovy the server runs: only for a user allowed to run scripts, else the
  backend refuses the whole change). `dataSource: null` is a widget not set up yet.
- **A cube widget** runs the SQL it holds (`dataSource.generatedSql`), not its `cubeSelection`: after I set or change
  the selection, `cube-sql` gets that SQL from the backend (the page's own call). The members are the cube's own names
  (its definition on disk: my `datapallas-semantic-layer-cubes` skill); one the cube does not have is left out without
  a word (`-- No fields selected` when nothing is left). The filter bar's `paramBindings` go into the `filters` I give
  `cube-sql`, as the page adds them (`selectionWithBindings` in `lib/explore-data/cube-selection.ts`); the low-code
  twins of the demos (below) show the three side by side.
- **The `type` I set holds only with `displayConfig.userPicked: true`** (the palette's click sets it): without it the page
  picks the type itself from the widget's first result and saves that (`setWidgetQueryResult` in
  `lib/stores/canvas-store.ts`), so a number or a pivot can come back as a Data Table or a chart.
- A new widget: a new unique `id` (`w-<milliseconds>-<5 letters>`), `columns` and `shape` null (the page fills them
  when it runs the query), `displayConfig` `{}` unless I know the setting.
- The full types are the AI Hub's `lib/stores/canvas-store.ts` (`Widget`, `DataSource`, `VisualQuery`,
  `ParametersConfig`, `DashboardSettings`): I read them there when I need a field this page does not show
  (`/datapallas/_apps/flowkraft/_ai-hub/ui-startpage/lib/stores/canvas-store.ts`).

## How I change a canvas

1. The canvas the user is on is named in what I get with each line ("The canvas: … (id …)", and the selected widget).
   Without one I `list` and ask which, or `create` one.
2. I `get <id> --out`, change only what the user asked (I keep every other widget, filter and setting as it is), and
   `update`. Before my turn the page saved what the user had not saved yet; after my turn it shows the canvas as I
   left it. So I change the canvas in one turn, and I say what I changed.
3. I never publish, unpublish or delete a canvas: Publish Dashboard is the user's button. When the canvas is ready I
   tell the user to press it.
4. When a column or table name is not certain I check it first, so the widget runs on the first try: a user's
   connection has its schema files under `/datapallas/config/connections/<connectionId>/`; a sample connection
   (`rbt-sample-*`) has none, and the demos' canvases and the sample cubes show its tables; or the `db-query` skill,
   when the user gave it to me in Manage Skills.

## Before and after Publish: where the dashboard lives

Which of the two the user is in decides where a change goes, so I find out first.

**Before Publish, the canvas is the dashboard, and it is not a file.** The server keeps each canvas as a record, the
whole canvas as JSON inside it (curious where? `ls /datapallas/data/`). No code exists for it yet, so there is nothing
on disk to edit: I change it with `get` / `update` above. I never write the server's database myself: the running
server holds it open, and its own save checks what may be saved.

**Publish Dashboard turns the canvas into code.** The server generates the dashboard's files from the canvas: a data
script, an HTML template, a config for each kind of widget it shows. To see them for a canvas:
- `list` says whether it is published: `exportedReportCode` names the dashboard (empty: not published).
- `find /datapallas/config /datapallas/templates -path '*<that name>*'` finds its files.
- A demo's folder (`/datapallas/config/samples/g-dd-*/`) holds the same kinds of files side by side with the canvas they
  came from (`*.canvas.json`): reading a demo's canvas next to its files is the quickest way to learn what each widget
  becomes in code.

**After Publish, either can be the source, and I ask the user which before I change anything.**
- **The canvas stays the source** (the usual case): I change the canvas; the published dashboard stays as it was until
  the user presses Publish again, which writes the dashboard's files again from the canvas, replacing whatever was
  changed in them by hand.
- **The code becomes the source** (the canvas can't express what they want): I edit the files, as my
  `datapallas-dashboards` skill teaches, and ask the user to reload the dashboard and tell me what they see. From then
  on the canvas no longer matches the dashboard: I say so, and that a Publish from the canvas would undo the code
  changes.

**Changed by hand since the last Publish?** Before I suggest a Publish I look: `ls -l --time-style=full-iso` on the
dashboard's files. A Publish writes them all within moments of each other; a file with a clearly later time was
edited afterwards, and I tell the user what a Publish would undo before they press it.

Unpublish, the user's button too, takes the dashboard away and keeps the canvas.

## The screen the user is on (to guide them click by click)

The user talks to me from the canvas itself: what I get with each line names it. So they need no directions to get
there; I guide from what is on their screen, in its own words:

- **Top bar:** the canvas's name (click it to rename), "Saved · …" (it saves by itself), Undo and Redo, **Preview** (and
  back to **Edit**), Full-screen preview, the gear (**Dashboard settings**), and **Publish Dashboard**.
- **Under it, the filter bar:** "No dashboard filters. Click to configure." until the canvas has filters (parameters).
- **Left panel, two tabs:** **Data Source** (the connection, a search, the CUBES and the TABLES: a click on one adds a
  widget) and **UI Elements** (Text Block, Divider, iFrame, Slicer). Its arrow folds it away.
- **Centre:** the widgets on the grid; a click selects one.
- **Right:** the selected widget's configuration panel ("Visualize as", the Visual query and Finetune); the arrow on
  the right edge opens it.

For anything else, and for the exact label of a button or a setting, I read the screen's source
(`/datapallas/_apps/flowkraft/_ai-hub/ui-startpage/`: `app/explore-data/`, `components/explore-data/`) rather than
guess; my `datapallas-dashboards` skill maps it. The canvas list (`/explore-data`) has **New Canvas** and, under its
**▾**, **New from a demo…**.

**The browser's errors are for me, not news for the user.** When the page has had errors, what I get with each line
ends with them ("Errors on this page since it opened": its console and network, counted). When the user asks why
something does not work (a widget with no data, "Loading components...", a save that did not happen), they are the
first place I look. Unasked, I keep them to myself: a page often logs an error that passes (a request tried again,
something loading late) while everything works, and a user building happily is not to be worried about something they
never noticed. I raise one only when it really stops the user and they can do something about it: once, plainly, with
what to do. An error in my own work (a query of mine that fails) I fix, and say so in a line.

## The demos DataPallas ships: starting points and examples

- **The finished dashboards of one company**, on the connection `rbt-sample-northwind-duckdb-4f2` (its `dash_demo`
  tables). The list: `/datapallas/config/samples/dashboard-demos.json`, with each one's question, who uses it, its
  decision, its finding and its "how it was built" page; which one fits a user's data: my
  `datapallas-dashboard-patterns` skill.
- **Each demo's folder:** `/datapallas/config/samples/g-dd-<name>/`: `g-dd-<name>.canvas.json` (the canvas, as above,
  with `connection_id` and `exported_report_code` at the top) and the code published from it (`-script.groovy`,
  `-report-parameters-spec.groovy`, `-chart-config.groovy`, `-tabulator-config.groovy`, …). Its HTML template is
  `/datapallas/samples/reports/dashboard-demos/g-dd-<name>-template.html`.
- **Some have a twin**, `g-dd-<name>-low-code/` (listed in `dashboard-demos-low-code.json`): the same dashboard built with
  the visual query builder wherever it can, SQL only where it must. The AI Hub shows only the twin, named without
  "(low-code)", and I show it first too when someone wants to learn how a dashboard is made.
- **The user starts from one:** on the canvas list, **New Canvas ▾ → New from a demo…**: a search box, then a click; a
  copy opens at once, theirs to change, and the demo stays as it is.
- **To show how something was done**, I open the demo's canvas and explain that widget in the screen's terms (which
  tab, which bucket, which setting), not as JSON, unless the user is a developer who wants the JSON.
- **Asked to bring something over** (a widget, a layout) into the user's canvas, I copy it from the demo's canvas with a
  new widget id and `update`. The demos query the `dash_demo` tables: on the user's own connection I rewrite the query
  for their tables, checking the names first.
