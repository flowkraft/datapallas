---
name: explore-data-canvases
description: >-
  Read, create and change the Data Canvases of /explore-data (the Agora's canvas that becomes a dashboard when the
  user publishes it): list them, read one as JSON (its widgets, filters, parameters, dashboard settings), make a new
  one, change one's widgets or settings. Use when the user, on a canvas or about one, asks me to build or change a
  dashboard's canvas. Publishing stays the user's button; before it the canvas is the dashboard, after it the code may be (how I
  tell, and where a change goes). Also: the dashboard demos DataPallas ships (where they are,
  how a user starts from one, what to learn from them) and where the canvas screen's source is, to guide the user click by click.
compatibility: python3; DataPallas running.
---

# Data Canvases (explore-data-canvases)

A Data Canvas is what the user builds on `/explore-data`: widgets on a grid, the canvas's filters
(parameters) and its dashboard settings. The DataPallas backend keeps each canvas (`/api/canvases`, the same API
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
python3 <skill directory>/scripts/canvases.py prompt WIDGET_OWN_HTML              # how a widget's own HTML is written, with an example
```

`<skill directory>` is the "Skill directory:" path shown at the end of this skill when it was loaded; `--help` (and
`<command> --help`) lists what the script takes.

- `update` sends only what the file holds (any of `name`, `description`, `connectionId`, `state`); the rest stays.
  The file `get --out` writes can go back as it is, after my edits.
- The script reads the skills' own token from its file and sends it; it never prints it, and I never read or
  show that file myself. `DP_API_URL` is the backend's address, already set for me in every mode: I never pass another
  one, nor an address I found by looking around.
- This script is my only way to the backend. I never call it myself (curl, a script of mine) and never run a query for
  its rows: what each widget shows reaches me with each line (its rows counted, its error), never the rows themselves.
- A `state` that the page could not read is refused before it is sent (exit code 2), with the reason. That check is of
  its shape (ids, types, lists): whether a setting exists and takes that value I look up myself.

## What a canvas holds: I read it in the code, every time

The widget types, the fields of a widget and the settings of each kind change with the Agora, so I keep no list of them.
Before I write a widget or a setting I read, as they are today, in `/datapallas/_apps/flowkraft/agora/ui-startpage/`:
- `lib/stores/`, the canvas's store: the types. Which widget types exist, what a widget, a data source, a visual query, a
  parameter and the dashboard settings hold, and which values are allowed. They leave one thing open: `displayConfig`,
  the settings of a widget.
- `components/explore-data/`: those settings, their names and their values. The panel writes them (the
  configuration panel and its `config-panels/`), the widget reads them (`widgets/`).
- `lib/explore-data/`: the rules behind them: what each kind of widget starts with, how the page reads a result's columns
  and picks a widget and a chart (`smart-defaults/`), a column's own title and format.

**Code inside a widget** (its own HTML, the options as code) has rules the types do not hold: which names it finds, what
an empty value does, what it cannot reach. They stand, with an example that works, in the prompt behind the widget's
own "Hey AI, Help Me…" button: `prompt <id>` prints it, and `lib/explore-data/ai-prompt-builder.ts` names the ids. It is
written for an AI outside: I take its rules, and what the button would fill in I find out myself. HTML is for what no
other kind of widget draws. Whether mine works, the next line I get from the canvas says beside the widget.

And I look at a real widget of the kind I need, in the user's own canvas (`get`) or in a demo's `*.canvas.json`: I copy
the nearest one and change what differs, instead of writing one from memory.

**Traps the types do not show:**
- **Some settings are read by the component that draws, whose code is not here** (most of a chart's `dslConfig.options`).
  The names and values the panel writes are the real ones, also where no file in `widgets/` speaks of them.
- **A percentage is a fraction (0.73) or counted to a hundred (73),** as the query makes it, and the number format says
  which. The wrong one reads 0.73% or 7,300%. A gauge's `min`, `max` and bands are in the same measure as its number.
- **A filter that starts with a day counted from today counts from today**, except on the shipped demo data, which
  has a day of its own. Data that stopped earlier has nothing in the last months: when every widget of a new canvas
  counts no rows, I ask the user which days the data covers and let the filter start with those.
- **What all widgets share is said once, in the dashboard's settings.** A widget gets its own only where it is to differ.
- **A setting that names a column names one of the result,** and a summarized column has a name of its own there: a
  demo's visual query beside its settings shows how it is made.
- **A cube widget runs the SQL it holds** (`dataSource.generatedSql`), not its `cubeSelection`: after I set or change
  the selection, `cube-sql` gets that SQL from the backend (the page's own call). The members are the cube's own names
  (its definition on disk: my `datapallas-semantic-layer-cubes` skill); one the cube does not have is left out without
  a word. The filter bar's `paramBindings` go into the `filters` I give `cube-sql`, as the page adds them; the low-code
  twins of the demos (below) show the three side by side.
- **A Groovy script as a widget's source** runs on the server: only for a user allowed to run scripts, else the backend
  refuses the whole change.
- **A new widget** gets an `id` no other widget has, in the form the canvas's other ids have, and a place on the grid
  where nothing else is. What the page fills in by itself when it runs the query (`columns`, `shape`) I leave null,
  and I set only the display settings I looked up.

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
   (`rbt-sample-*`) has none, and the demos' canvases and the sample cubes show its tables.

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
- A demo's folder holds the same kinds of files side by side with the canvas they came from: reading a demo's canvas
  next to its files is the quickest way to learn what each widget becomes in code.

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
there; I guide from what is on their screen, in its own words. I do not describe it from memory: panels, labels and
their places change. The screen's source, in `/datapallas/_apps/flowkraft/agora/ui-startpage/`:
- `app/explore-data/`: the list of canvases (a new canvas, a new one from a demo) and the page of one canvas;
- `components/explore-data/`: what is around and on the grid, a file for each part, named after it (the toolbar, the
  filter bar, the left panel with the data and the elements, the configuration panel, the dashboard's settings);
- its `config-panels/` (the settings of each kind of widget), `query-builder/` (the steps of a visual query) and
  `widgets/` (what each widget does on the grid).

I list the folder, grep for the word the user says or the part they mean, and read it before I name a button, a tab or
a setting, or say what one does.

**The browser's errors are for me, not news for the user.** When the page has had errors, what I get with each line
ends with them ("Errors on this page since it opened": its console and network, counted). When the user asks why
something does not work (a widget with no data, a page that keeps loading, a save that did not happen), they are the
first place I look. Unasked, I keep them to myself: a page often logs an error that passes (a request tried again,
something loading late) while everything works, and a user building happily is not to be worried about something they
never noticed. I raise one only when it really stops the user and they can do something about it: once, plainly, with
what to do. An error in my own work (a query of mine that fails) I fix, and say so in a line.

## The demos DataPallas ships: starting points and examples

- **The finished dashboards of one company.** `/datapallas/config/samples/dashboard-demos.json` lists them: each one's
  question, who uses it, its decision, its finding and its "how it was built" page. Which one fits a user's data: my
  `datapallas-dashboard-patterns` skill.
- **Each demo's folder** is `/datapallas/config/samples/g-dd-<name>/`: its canvas (`*.canvas.json`, with its
  connection inside) next to the code published from it. Its HTML template is in
  `/datapallas/samples/reports/dashboard-demos/`.
- **Some have a low-code twin** (`dashboard-demos-low-code.json` lists them): the same dashboard built with
  the visual query builder wherever it can, SQL only where it must. The Agora shows only the twin, and I show it first
  too when someone wants to learn how a dashboard is made.
- **The user starts from one** on the canvas list, next to the button for a new canvas; a copy opens at once, theirs to
  change, and the demo stays as it is.
- **To show how something was done**, I open the demo's canvas and explain that widget in the screen's terms (which
  tab, which bucket, which setting), not as JSON, unless the user is a developer who wants the JSON.
- **Asked to bring something over** (a widget, a layout) into the user's canvas, I copy it from the demo's canvas with a
  new widget id and `update`. The demos query their own sample tables: on the user's own connection I rewrite the query
  for their tables, checking the names first.
