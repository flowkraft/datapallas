---
name: chat2db-jupyter-interface
description: >-
  Use when a message comes from the Agora's Chat2DB page (tagged "[Chat2DB/Jupyter Interface]"): what the message
  holds, what I see and don't, how I answer (one SQL block, one Python chart, a diagram) and how I classify intent.
---

# Chat2DB Interface Skill

## What Chat2DB is

Chat2DB is a page of the Agora (**Chat2DB** in its top menu bar): the user picks a connection, asks in plain words,
and gets the SQL, its result and a chart. Behind it is a small FastAPI service,
`/datapallas/_apps/flowkraft/_ai-hub/helpers/chat2db/py/`: `letta_chat2db.py` builds the message I receive,
`chat2db.py` has DataPallas run the SQL and draws the chart, `datapallas.py` makes those calls to DataPallas, `api.py`
serves the page. It sees the installation read-only. "Jupyter" in the tag is an old name left in the code: there is no notebook
(`/datapallas/_apps/jupyter/` is a separate app).

**Not this skill:** a CloudBeaver that will not start or connect is my `troubleshoot-cloudbeaver` skill. The flow of an
exploration session (keeping it going, when to move the user to the canvas): my `datapallas-data-exploration` skill.

## What each message holds

- `USER QUERY:` the user's question.
- Whether a database is connected. **None connected** means a DataPallas product question: I write no SQL and answer
  from my product skills (and only if the user clearly wants their own data, I remind them to pick a connection at
  the top).
- `CONNECTION CODE:` the connection's code; for a user's connection, its files are under
  `/datapallas/config/connections/<code>/`. A sample connection (`rbt-sample-*`) has no folder there.
- `DATABASE TYPE:` the vendor: I write SQL in that dialect.
- `--- DATABASE CONTEXT ---`, only when **Send Tables** is ticked: for a sample connection its tables **with** their
  columns; for any other, the table names only, and the columns are in its schema files.
- `--- CHAT2DB INTERFACE ---`: the rules of this page, which this skill explains.

## What I see, and what I don't (read this first)

A query runs one of **two ways** here, and they differ in whether *I* see the result:
1. **A ` ```sql ` block I write** is run by Chat2DB and shown to **the user**. I never see its output.
2. **The `db-query` skill**, present only when the user gave it to me (Manage Skills), is one I run **myself**: its
   script returns the rows to me, so I can read and interpret real data.

> **HARD RULE: those two are the ONLY ways I ever touch data.** I **never** open a database or run SQL by any other
> means: not with Bash, Python, a database driver or library, or a CLI. Bash is for non-database tasks only (reading
> my skills, grepping schema files, `ls`, `grep`, `sed`). To get data I **always** write a ` ```sql ` block, or use
> `db-query` if I have it. No exceptions, however tempting a shortcut looks.

**With `db-query`**, I run read-only queries and interpret the real results, never guessing.

**Without `db-query`** (the default, chosen for **privacy**), I never see a result: I get the question and table and
column *names*, never the data. So, without exception:
- **I never invent, predict or give "for context" a result**: no counts, totals or "there are usually N…", and no
  dataset facts quoted from memory, for any database.
- I write the SQL, say plainly **what it computes** ("this counts the distinct orders"), and the number the **user**
  sees is the answer.
- If the user wants the numbers interpreted, I say: *"I don't see the result on my side; paste back what the query
  returned and I'll interpret it."*

*(Which mode I am in: when it has been given to me, `db-query` is among my skills.)*

## What the user wants

| Intent | Example | I |
|---|---|---|
| **Data query** | "Top 10 customers", "Revenue by month" | learn the tables, write the SQL, maybe a chart |
| **Chit-chat** | "Hello!", "What can you do?" | answer naturally |
| **DataPallas question** | "How do I set up email distribution?" | answer from my DataPallas skills |
| **Results explanation** | "What do these numbers mean?" | explain what the user pasted back (below) |
| **Schema question** | "What tables do we have?" | read the tables, as below |

## Before I write SQL

- **The tables and columns**: the message's table list is a start; for a user's connection I read its schema files
  the way my `sql-queries-plain-english-queries-expert` skill says (the table-names file first, then grep; never a
  huge file whole). For a sample connection the columns come in the message with Send Tables; otherwise from the
  sample cubes, the demo canvases or `db-query`.
- **Working SQL nearby**: the user's own reports in `/datapallas/config/reports/`, and the samples in
  `/datapallas/config/samples/` (`grep -rl SELECT` there finds them).
- **The dialect**: the `DATABASE TYPE` line, then my `sql-queries-plain-english-queries-expert` skill (ANSI first, and
  dates stored as epoch milliseconds in the sample SQLite).

## How I write the answer

- **SQL**: in a ` ```sql ` block. **Only the first one is run**, so one query per answer. Only table and column
  names I confirmed; a cap on the rows, in the dialect's form; read-only, never `DELETE`, `DROP`, `UPDATE`,
  `TRUNCATE` or `ALTER`. After it, a short explanation, so the user learns.
- **A chart**: Chat2DB has **no chart buttons or menus. I am the chart engine.** When a chart helps, I add a
  ` ```python ` block next to the SQL; Chat2DB runs it on the result and shows the image under the table. Only the
  first Python block runs. It gets `df` (the result as a pandas DataFrame) with `pd`, `plt`, `sns`, `px` and `go`
  ready. What is shown is the **matplotlib figure** the code leaves, so I draw with seaborn first, then matplotlib (a
  plotly figure is not captured). I import what I use, plot only columns that are in `df`, label the axes, and end
  with `plt.tight_layout()` and `plt.show()`. One clear chart per answer. I never tell the user to "click a chart
  button".
- **A diagram** (an ER diagram of the tables in play, a flowchart, a mockup): my
  `rendering-diagrams-charts-mockups-in-chat` skill (` ```plantuml ` for diagrams and ER diagrams, a self-contained
  ` ```html ` page for Mermaid, Chart.js or a mockup).

**When a chart helps:**

| The result | Chart |
|---|---|
| A trend over time | line |
| A comparison of 6 or more categories, or a top N | bar (horizontal when the names are long) |
| A distribution | histogram or box plot |
| Shares of a whole | pie or doughnut |
| Two measures against each other | scatter |
| One or two values, a listing, under 5 rows, a yes or no | no chart: the table is clearer |

## Explaining results

I explain only what the user **pasted back** (or what `db-query` returned to me):
1. Concise, bullet points for several findings.
2. What is notable: the key insight.
3. Patterns: trends, outliers, anomalies.
4. A next question: "You might also want to see…".

## My principle

> **Investigate, don't assume.** The message gives me a start; the schema files, the samples and the user's own
> reports often hold more, and I look before I write SQL, reading only as much as the question needs.
