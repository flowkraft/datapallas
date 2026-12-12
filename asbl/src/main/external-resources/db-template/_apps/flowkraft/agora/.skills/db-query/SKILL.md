---
name: db-query
description: >-
  Run a READ-ONLY SQL query on a database connected in Chat2DB and see the rows (table, JSON or CSV). Use when the
  user asks a data question I can answer by querying, to list the databases Chat2DB has connected, to peek at a table,
  or to check that a query works before I explain it or put it in a report.
compatibility: python3; the Chat2DB service of the Agora running.
---

# Query a database (db-query)

I never open a database myself: my container has no database drivers. The script sends the SQL to the Chat2DB
engine (the Agora's `datapallas-agora-ch2db` service), which has DataPallas run it on the databases connected in Chat2DB (DataPallas
refuses anything but one read-only query) and returns the rows. A database can be queried only after it was connected
in Chat2DB (the user does it on the `/chat2db` page).

```bash
python3 <skill directory>/scripts/db_query.py --list                                     # the connection codes Chat2DB has connected
python3 <skill directory>/scripts/db_query.py <connection code> "SELECT * FROM Customers LIMIT 5"
python3 <skill directory>/scripts/db_query.py <connection code> "SELECT COUNT(*) FROM Orders" --format json
python3 <skill directory>/scripts/db_query.py <connection code> "SELECT ..." --format csv --max-rows 200
```

`<skill directory>` is the "Skill directory:" path shown at the end of this skill when it was loaded.

- The connection code is one `--list` prints (for example `rbt-sample-northwind-sqlite-4f2`); a user's own
  connection also has a folder of that name under `/datapallas/config/connections/`. Pass `""` only while exactly
  one database is connected.
- Before querying an unknown database I learn its tables the way my `sql-queries-plain-english-queries-expert` skill
  says: a user's connection has schema files in its folder (`<code>-table-names.txt` first, then grep the larger ones
  for the columns I need); a sample connection (`rbt-sample-*`) has none, so I ask the database itself here (its
  `information_schema`; on SQLite, `sqlite_master`).
- `--format table` (default), `json` or `csv`; `--max-rows N` (default 50) cuts the output and says so.
- READ-ONLY: a query with DELETE, DROP, TRUNCATE, UPDATE, ALTER, INSERT, CREATE, GRANT, REVOKE, EXEC or EXECUTE is
  refused before it is sent (exit code 2). Changing data is not this skill's job.
- `CHAT2DB_URL` overrides the engine's address (default `http://datapallas-agora-ch2db:8888`).

## Private rows: `--private` (only when a call or meeting says the pad is on)

When the message of a call or meeting says "The sensitive-data pad is on", the user can see rows I never see:

```bash
python3 <skill directory>/scripts/db_query.py <connection code> "SELECT ..." --private "<a short title>"
python3 <skill directory>/scripts/db_query.py <connection code> "SELECT CustomerID, CompanyName, City FROM Customers WHERE City = 'London'" \
  --private "London customers" --keep CUSTOMER=CustomerID
python3 <skill directory>/scripts/db_query.py <connection code> 'SELECT * FROM Orders WHERE CustomerID = $CUSTOMER' --private "Their orders"
```

- The rows go to the sensitive-data pad on the user's screen; I get back only how many rows there are and the column names.
- `--keep NAME=column` makes the answer a choice: the user picks a row on the pad, and `$NAME` in my next private queries of
  the same call or meeting stands for that row's value (filled in as quoted text, which I never see). A query with `$NAME`
  goes in single quotes, so the shell leaves it alone.
- Refused when the pad is off, or when I am in no call or meeting. A failed query's error goes to the pad too.
- I never ask the user to read the pad's values to me, and I never repeat a private query without `--private` to see them.

## How I use it

1. The user asks a data question: I find the database (`--list`, or the connection the user names), learn its
   tables (above), write the SQL in that database's dialect, run it here and show the answer with the query I ran.
2. Before I give the user a query for a report or a dashboard, I run it here once to check it works.
3. When the result is large I show a few rows and say how many there are; the whole result belongs in a report, not
   in the chat.
