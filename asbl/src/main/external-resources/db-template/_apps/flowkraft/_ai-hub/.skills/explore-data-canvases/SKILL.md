---
name: explore-data-canvases
description: >-
  Read, create and change the Data Canvases of /explore-data (the AI Hub's canvas that becomes a dashboard when the
  user publishes it): list them, read one as JSON (its widgets, filters, parameters, dashboard settings), make a new
  one, change one's widgets or settings. Use when the user, on a canvas or about one, asks me to build or change a
  dashboard's canvas. Publishing stays the user's button.
compatibility: python3; DataPallas running (its backend on port 9090).
---

# Data Canvases (explore-data-canvases)

A Data Canvas is what the user builds on `/explore-data`: widgets on a 12-column grid, the canvas's filters
(parameters) and its dashboard settings. The DataPallas backend keeps each canvas (`/api/explorations`, the same API
the page uses); **Publish Dashboard** turns one into a dashboard report. I read and change canvases with this
script; how to design the dashboard itself is in my `datapallas-dashboards` and `datapallas-dashboard-patterns` skills.

```bash
python3 <skill directory>/scripts/canvases.py list                                # the canvases, newest first
python3 <skill directory>/scripts/canvases.py get <id> --summary                  # its widgets' ids and types, its parameters
python3 <skill directory>/scripts/canvases.py get <id> --out /tmp/canvas.json     # all of it, the state as JSON, to edit
python3 <skill directory>/scripts/canvases.py update <id> --from /tmp/canvas.json  # sends name, description, connectionId, state
python3 <skill directory>/scripts/canvases.py create "Sales by region" --from /tmp/new.json
```

`<skill directory>` is the "Skill directory:" path shown at the end of this skill when it was loaded.

- `update` sends only what the file holds (any of `name`, `description`, `connectionId`, `state`); the rest stays.
  The file `get --out` writes can go back as it is, after my edits.
- The script reads the installation's API key from its file and sends it; it never prints it, and I never read or
  show that file myself. `DP_API_URL` overrides the backend's address (default `http://host.docker.internal:9090/api`).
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
4. When a column or table name is not certain I check it first (the connection's schema files under
   `/datapallas/config/connections/<connectionId>/`, or the `db-query` skill when the user gave it to me in Manage
   Skills), so the widget runs on the first try.
