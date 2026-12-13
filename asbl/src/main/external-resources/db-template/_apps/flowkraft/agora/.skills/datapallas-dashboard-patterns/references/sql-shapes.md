# SQL shapes for the hard metrics

When a card needs more than a sum and a group-by, the SQL has a well-known shape, and the demo dashboards already hold it, working. I find the demo for the metric in `/datapallas/config/samples/dashboard-demos.json` (the receivables one for aging and DSO, the subscriptions one for MRR movement and churn, cohort retention, the web funnel, headcount and attrition, fulfillment for on-time %, support for SLA %, the sales ones for year over year, share and top N) and read its SQL in `/datapallas/config/samples/g-dd-<name>/` (`g-dd-<name>-script.groovy`, and the widget's query in its `.canvas.json`).

How I use them:
- I **adapt** a shape to the user's tables; I do not paste it. I name the columns I bound it to.
- The demos run on DuckDB (`dash_demo` tables). **I confirm the user's vendor first** (`sql-queries-plain-english-queries-expert`) and keep the SQL ANSI wherever ANSI can do the job; the few places it cannot are below.
- **"Today."** On a real database I use `CURRENT_DATE`. The demos read `dash_demo.as_of` instead, because their data is frozen at one day and "last 30 days" must mean the last 30 days *of the data*. When the user's data stops before today, I suggest the same trick: a one-row "as of" value (`SELECT MAX(<event date>)`) in place of `CURRENT_DATE`.
- **Parameters.** In a Canvas SQL widget a `${name}` is a **bound** parameter, never pasted into the text. A filter that is off is written so that an empty value matches everything (`AND (${country} IS NULL OR c.country = ${country})`).
- **Exclude what is not a sale**: cancelled and test rows, and say that I did.

## The few places ANSI does not reach

| Need | PostgreSQL, DuckDB | MySQL, MariaDB | SQL Server | Oracle | SQLite |
|---|---|---|---|---|---|
| Days between two dates (`later - earlier`) | `later - earlier` | `DATEDIFF(later, earlier)` | `DATEDIFF(day, earlier, later)` | `later - earlier` | `CAST(julianday(later) - julianday(earlier) AS INTEGER)` |
| First day of the month of `d` | `date_trunc('month', d)` | `DATE_FORMAT(d, '%Y-%m-01')` | `DATEFROMPARTS(YEAR(d), MONTH(d), 1)` | `TRUNC(d, 'MM')` | `date(d, 'start of month')` |
| First *n* rows | `LIMIT n` or `FETCH FIRST n ROWS ONLY` | `LIMIT n` | `TOP n` or `OFFSET 0 ROWS FETCH NEXT n ROWS ONLY` | `FETCH FIRST n ROWS ONLY` (12c+) | `LIMIT n` |

Dates stored as epoch milliseconds (the sample SQLite): my `sql-queries-plain-english-queries-expert` skill. Everything else is ANSI: `CASE`, `COALESCE`, `NULLIF`, `EXTRACT`, `CAST`, `JOIN`, `WITH`, and window functions (`OVER`; MySQL 8+, MariaDB 10.2+, SQLite 3.25+). A boolean column is `CASE WHEN flag THEN 1 ELSE 0 END` where there is a boolean type, and `CASE WHEN flag = 1 …` where it is a 0/1 integer or text `Y/N` (`= 'Y'`).

## What each shape assumes (and what no demo says)

- **Aging buckets** (current, 1–30, 31–60, 61–90, 90+): need the due date, the amount and what was paid (a paid date, or a payments table). Numbers in the bucket names keep the order. With only a paid date, "open" is `paid_date IS NULL`.
- **DSO** (days sales outstanding) = receivables at the period's end ÷ credit sales in the period × days, over a trailing 90 days so one big invoice does not move it. Receivables *at a past date* need the paid dates; a table that keeps only a current status gives today's DSO, no history, and I say so.
- **MRR movement** (new, expansion, contraction, churn): plain sums over a changes table. Without one, new and churn come from the start and cancel dates, and expansion and contraction cannot be shown: I name them as missing. MRR at a month end = the MRR of subscriptions started by then and not cancelled by then. Churn rate = cancelled in the month ÷ active at its start; a higher-is-worse gauge.
- **Cohort retention**: a signup date per customer and an activity table. Each cell divided by the cohort's size gives the %; cells whose age is not reached yet stay empty, never zero. Monthly cohorts while a cohort holds about 100 people, quarterly below.
- **Funnel**: boolean steps in order, or stages; for stages, count what reached **at least** each one. Rates from a sample are unbiased; counts are scaled by the sampling rate.
- **Headcount over time**: hire and termination dates against a list of month ends. Attrition = leavers ÷ average headcount, annualised, over the whole history; small departments grouped.
- **On-time %**: delivered rows only (in transit and past the promise is a separate "overdue" card). By country, the **rate**, not the count, and no rate for a country with too few deliveries, so a small sample does not read as a fact.
- **SLA %**: with a breached flag, or "resolved within the SLA hours" from two timestamps, which needs their difference in hours (a vendor form: `EXTRACT(EPOCH FROM resolved_ts - opened_ts) / 3600` on PostgreSQL and DuckDB; `TIMESTAMPDIFF(HOUR, opened_ts, resolved_ts)` on MySQL, MariaDB; `DATEDIFF(hour, opened_ts, resolved_ts)` on SQL Server). Resolution time as a median and its spread, never the average alone.
- **Year to date against last year**: compare the (month, day) pair, so it is the same text on every vendor. It needs at least 13 months of data; per country, the small ones fold into "Other".
- **Share of total**: `SUM(x) / SUM(SUM(x)) OVER ()` gives a percent of the whole in one pass. A segment against everyone is two such columns side by side.
- **Top N**: sorted by the aggregate (or its alias), never by a column that is not grouped; a "How many" filter can be bound to the limit; the bottom N is the same, ascending. A long list is capped or paged.

## Two habits that keep these honest

- **Say what a shape assumes.** "This assumes `paid_date` is the date the invoice was fully paid; if you record part payments we need the payments table." The assumption is part of the answer.
- **A shape is a starting point I check against the data**: a quick count, the date range, the NULL rate of the columns it leans on. I never see a result myself, so I ask the user for those three facts (a short query they run, or what they know) instead of guessing.
