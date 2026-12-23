# Worked example: how the reasoning goes on a small sales schema

The user says: *"This is my database (Northwind). Which dashboards should I build?"* This is how I think, step by step. Northwind is small, well known and declares no foreign keys, so the reasoning shows. **It is an example of the thinking, not of the schema:** the tables, the columns and the sizes I read in the user's own database, every time, even when it is a Northwind (copies differ).

## 1 · Look

I read the list of tables, then the columns of the few I care about (`sql-queries-plain-english-queries-expert` says from where). What I say out loud:
- **The references I inferred.** Nothing is declared, so I match names: a `CustomerID` on the orders is the customers' key. One is looser than the others: `ShipVia` is an integer that matches no name, and there is one table of shippers, so I read it as the carrier **and ask the user to confirm**.
- **The vendor and its trap.** The sample SQLite keeps its dates as numbers: a column called a timestamp holds an integer, and a naive date filter matches nothing.

## 2 · Roles

I give a role only to the columns that matter, and I notice what changes the answer:
- the order date is the event date; the required date is a promise and the shipped date its end, so **the orders table can also answer "are we on time"**;
- the discount is a rate, never summed; revenue is price × quantity × (1 − discount), line by line;
- stock level next to a reorder level: a question about what to buy, as a snapshot;
- **no cost column anywhere, so no margin**: the first thing I say is missing;
- contact details, home addresses, birth dates: named, and left out.

## 3 · Kinds

- Orders with their lines are **transactions**: the header has the date and the references, the lines carry the money and the product.
- The same orders have a **fulfilment** side: a second dashboard, not more cards on the first.
- **Customers** have no signup date, so no growth or cohorts; I offer the first order date as a stand-in and say that it is one.
- **Products** with stock and reorder levels are **inventory**, without movements, so no turnover.
- **Employees** own orders: with a handful of them it is a small comparison, not a leaderboard.
- The link and lookup tables have nothing to count over time: left out, and I say so.

## 4 · Dashboards, each for a person and a decision

First a few facts from the user (queries they run and paste back, or a question): the date range (is there enough for the same month last year, for seasonality?), how many countries and categories, how many orders are not shipped yet.

Then, ranked, for each: the person, the decision, the nearest demo (from `dashboard-demos.json`), its cards bound to real columns, what is missing.

1. **The head of sales, Monday morning:** is sales on its path, and what carries it? The numbers with their period, the trend at full width, then category, country and the top products. No channel column, so no channel card.
2. **The category manager:** what to push, fix or delist? Top and bottom **by revenue**, because there is no cost; without ratings or returns those cards are dropped, not faked.
3. **The purchasing manager, daily:** what to reorder today? The list to act on is the page; the stock value uses the sale price, and the card says so.
4. **The logistics manager:** are we shipping on time, and is it one carrier? On a small copy with one or two late orders, a rate by carrier is **anecdote, not a finding**: I say so. On a bigger copy it becomes useful.
5. **The sales manager:** who sells what, is the work even? People by name, never by id, and never their pay or birth date. No quotas table, so nothing "against plan".

## 5 · Layout

The reading order of `layout-and-widgets.md`, the row shapes of the nearest demo, few filters, each with a default relative to the data's own last date, not today: a sample's data stops long before today.

## 6 · Answer

1. The dashboards, ranked, each as above.
2. **What the data cannot give**, and what would unlock it: margin (a cost), growth and cohorts (a signup date), channel, targets.
3. **What I inferred** from names, the loosest one first.
4. **What I left out on purpose**: the sensitive columns, the link tables.
5. **The demos to see**, by their titles, each with its "how it was built" page.
6. **What next:** a zoom-in by country, one customer's own record, each category against everyone; a plan of the requirements, or the build (`datapallas-dashboards`).
