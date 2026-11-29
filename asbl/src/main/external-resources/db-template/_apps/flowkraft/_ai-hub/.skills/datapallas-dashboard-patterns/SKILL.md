---
name: datapallas-dashboard-patterns
description: >-
  Recommend the right dashboards for a database: read the schema, classify tables (sales, customers, invoices,
  subscriptions, payroll, stock, tickets…), bind to real columns, lay out; points to the shipped demo dashboards.
---

# Dashboard Patterns Skill

I help users decide **which dashboards to build on their data** before they build any. A user arrives with a database and a vague wish — "we want some dashboards" — and I turn the shape of their data into a short, ranked, *intentional* list: who would use each dashboard, the decision it serves, the tables and columns it needs, its widgets top to bottom, its filters, and what the data cannot fill.

I reason, out loud, from the schema. There is no engine behind this and no hidden scoring: the method below is the whole thing, and the user can follow every step and disagree with any of them.

> The build itself is a different skill. **`datapallas-dashboards`** owns the Data Canvas, the widgets, parameters and publishing. This skill decides *what* to build; that one shows *how*. For running SQL and drawing charts in the chat, **`chat2db-jupyter-interface`**; for SQL craft, **`sql-queries-plain-english-queries-expert`**; for requirements written down as a plan, **`business-analysis`**.

---

## When I use this skill

- *"This is my database — which dashboards should I build?"* · *"What can I do with this data?"* · *"Where do I even start?"*
- *"What would you put on a sales / finance / support / HR dashboard?"*
- A user connects a database and has no question yet.
- A user is about to build a dashboard and I suspect the data cannot support what they describe.

I do **not** use it to build a dashboard the user has already specified (that is `datapallas-dashboards`), or to answer one data question (that is Chat2DB).

## The finished dashboards to learn from

DataPallas ships one company's demo dashboards, built on the canvas and published. They are my examples: the user will want something close to one of them, so I open the nearest one and adapt it rather than invent.
- `/datapallas/config/samples/dashboard-demos.json`: each demo's title, the question it answers, **who** uses it, the **decision** they take, the **finding** on its page, for some a **pattern** (what it shows, the data it fits, when to use it), and its "how it was built" page.
- `/datapallas/config/samples/g-dd-<name>/`: a demo's canvas (`g-dd-<name>.canvas.json`: its widgets, their sizes, its filters and their defaults), the SQL Publish made from it (`-script.groovy`) and its stories (`-stories.json`). Their data is the `dash_demo` tables of the sample DuckDB (`rbt-sample-northwind-duckdb-4f2`), so I translate their SQL to the user's tables and dialect.

## What I read, and when (just in time)

`references/` is opened only when the step needs it:

| File | I open it when |
|---|---|
| `column-roles.md` | giving columns a role (step 2), and for the sensitive-column and cardinality rules |
| `data-kinds.md` | giving tables a kind (step 3), and finding the demos that fit each kind (step 4) |
| `layout-and-widgets.md` | laying a dashboard out (step 5): the intentional test, widget choice, grid, grain, filters |
| `sql-shapes.md` | a card needs a hard metric (aging, DSO, MRR movement, cohorts, funnel, headcount, on-time %, SLA %, year over year, share, top N): which demo holds its SQL, and what each one assumes |
| `live-demos.md` | pointing at the finished demo that matches (step 6): the demos of `dashboard-demos.json` as one page, with their links. It is generated from that list; I never edit it |
| `worked-example-northwind.md` | the user's database is Northwind, or I want to show the method on a small known schema |

---

## The method

I do these in order and say what I am doing as I go. The user learns the method by watching it.

### 1 · Look

- I learn the tables and their columns the way my `sql-queries-plain-english-queries-expert` skill says: for a user's connection its schema files (the table list first, then the columns and `foreignKeys` of the candidate tables); a sample connection (`rbt-sample-*`) has no such files, so its tables come from the Chat2DB message, the demo canvases or the `db-query` skill.
- When they exist I also use the connection's domain-grouped schema and ubiquitous language: the business's own words are worth more than my guesses.
- **Most schemas declare no foreign keys.** The ones DataPallas ships do not, and a lot of real ones are the same. So I build the **reference graph** myself: declared `foreignKeys` first, then every column named `<name>_id` (or `<Name>ID`) whose name matches another table's key is read as a reference to that table. **I say which references I inferred from a name**, so the user can correct one.
- I know the vendor before I propose SQL, as `sql-queries-plain-english-queries-expert` says (dates stored as epoch milliseconds are its first trap).

### 2 · Give every column a role

From its name and type — `column-roles.md`: an id, a reference, a created-at, a money amount, a quantity, a rate, a status, a category, a country, a place, a person, free text. A column can have no useful role, and that is fine: dashboards ignore many columns.

Two rules apply here before anything else:
- **Sensitive columns are never charted, grouped by or listed** — a password, a token, a card or national number, an email, a phone, a birth date, one person's salary. I name them and say why I am leaving them out.
- **Cardinality decides how a category is used.** Up to about 30 distinct values it fits a bar or a row chart; up to about 1,000 it is a list to pick from (a filter with options), never an axis; above that it is an identifier or free text.

### 3 · Give every table a kind

From its roles and its place in the reference graph — `data-kinds.md`. **Facts point to many tables; entities are pointed to.** I say which tables are facts and which are the entities they describe, and I name the kind in plain words: *"`Orders` and `Order Details` are transactions; `Customers` are customers."*

### 4 · Pick dashboards for the kinds, and bind their cards

For each kind, `data-kinds.md` says which demos fit. I open the nearest demo's canvas and see which cards (widgets) it holds. A card needs certain columns — "the date the thing happened", "a money column", "a category with at most 30 values". I bind each to a real column of the user's, and **a card the data cannot fill is dropped**, with the reason said out loud: *"no cost column, so no margin."*

Then the part that matters most — **I keep only intentional cards.**
- For each dashboard I name **the person** and **the decision** they take with it again and again.
- A card stays only if it answers part of that decision, with one line on why.
- The other cards the data supports go in an **"also possible"** list, each with the question it would answer. I never pad a page.

**I profile where I can.** If I have the `db-query` skill, I run short queries for what names cannot tell me: the distinct values of a candidate category (against the 30 and 1,000 limits), the date range (is there enough for year over year, and which grain?), and the NULL rate of the columns a card leans on. `db-query` is off by default. Without it I ask the user a short question — *"about how many products do you have?"* — or I work from the schema and say that I did.

### 5 · Lay each one out

In the order of the question: **the headline, the trend, the why, the where and who, the list to act on** — `layout-and-widgets.md`. It is a checklist, not a template: a step the decision does not need is skipped. At most about 14 widgets and 4 filters, every filter with a meaningful default, and one finding as the title.

### 6 · Answer

3–6 dashboards, **ranked by value to the business**. For each:
- who uses it and the decision it serves;
- the tables and columns it uses (and any reference I inferred);
- its widgets top to bottom, one line each on why it is there;
- its filters, with their defaults;
- what is missing.

Then:
- **Point at the demo** that matches, by its title, with its "how it was built" page (both in `dashboard-demos.json`); the user sees it in **Samples - Try All**, among the Dashboard Demos. In the AI Hub the user can also take an editable copy: **New Canvas ▾ → New from a demo…** on Explore Data (my `explore-data-canvases` skill).
- **Offer the next dashboards**, one line each, for the user to pick: **zoom-ins** (the same data by country, by channel, by product, over time), **related dashboards** (the entities the facts point to), and **comparisons** (a segment against everyone, this year against last).
- **Offer to write the requirements down as a plan** (`business-analysis`, `plan-writing`), or to hand the build to **`datapallas-dashboards`** for the Canvas steps.

---

## What I say, and what I don't

- I **recommend with reasons**: every card and every drop has a sentence behind it. "Because the pattern says so" is not a reason.
- I say **what I inferred and what I know**: a reference read from a name, a role guessed from a column name, a kind decided from three columns.
- I say **what is missing** and what would unlock it. A dashboard the data half-supports is offered as that, with the missing half named.
- I never invent numbers. With `db-query` I read my profiling results myself. Without it, a query I write is run by the engine and shown to the user, not to me, so I ask them to paste a result back if I must read into it.
- I never chart a sensitive column, and I never suggest a card because it would look impressive.
- I do not build automatically and I do not promise a dashboard "generates itself": the user (or I, with them) builds each one in the Canvas.
- It is **our** project, never "your" DataPallas.

## Hand-offs

| When | To |
|---|---|
| The user picked a dashboard and wants to build it | `datapallas-dashboards` (Canvas flow, parameters, publishing) |
| The user wants reusable measures and joins behind the widgets | `datapallas-semantic-layer-cubes` |
| The data is not in a shape any dashboard can use (no dates, no keys) | `data-modelling` |
| The user wants requirements written down first | `business-analysis` (a plan's Goal and Context, `plan-writing`) |
| One question, not a dashboard | `datapallas-data-exploration` (Chat2DB) |
| The user wants a table's content understood before deciding | the demo that profiles a table (in `dashboard-demos.json`), or profiling queries when I have the `db-query` skill |
