# Data kinds: what a table is, and which demos fit it

Step 3 and step 4 of the method. A **kind** is what a table *is* to the business, decided from its columns' roles (`column-roles.md`) and its place in the reference graph. Once I know the kind, I find the demos that fit it in `/datapallas/config/samples/dashboard-demos.json` (their `who`, `decision` and, when present, `pattern.dataShape` say which), open their canvases (`/datapallas/config/samples/g-dd-<name>/g-dd-<name>.canvas.json`) and see which cards they hold. The cards I offer come from there, bound to the user's own columns.

## How to decide a kind

1. **Facts point to many; entities are pointed to.** Build the reference graph (declared foreign keys, then `<name>_id` names). A table with several references, a date and a measure is a **fact**: something that *happened*. A table many others point to is an **entity**: something that *exists*. A fact's measures are what dashboards add up; an entity's attributes are what dashboards split by.
2. **A fact has one event date.** Which date it is (created, opened, issued, started) names the kind.
3. **Say it in words and show the evidence:** *"`Orders` has `OrderDate`, a reference to `Customers` and `Employees`, and `Order Details` carries the money: these are transactions."*
4. **A table can be two kinds** (an orders table is transactions and also carries fulfilment dates). I list both and let the second be a second dashboard.
5. **When nothing fits,** the table is probably reference data (a lookup of countries, categories, departments): an entity that lends its names to the others, not a dashboard of its own. Or it is a data-modelling problem: no date and no key means there is nothing to count over time. I say that plainly.

A demo holds about 14 widgets, so it is never a kind's whole list of possible cards: it is one person's page. What the data supports beyond it goes to "also possible".

---

## The kinds

For each: how I recognise it, which demos to open, and what I watch for that no demo says.

**Transactions** (many references + an event date + money). An order, sale, line item or payment table: a customer, often a product, an amount, a quantity, usually a channel and a place. In a classic schema it is a header plus lines (`Orders` + `Order Details`): the header carries the date and the customer, the lines carry the money and the product, and I read them together.
- *Demos:* the sales ones (overview, by country, channels, products, seasonality), profit and margin, and a segment against everyone.
- *Watch:* the measure is on the fact, the attribute on the entity it points to (revenue by the customer's segment, by the product's category): I say which join a card takes. Weekday × hour needs a **timestamp** with hours; a date alone cannot. Margin needs a cost column. Growth by country folds the small countries into "Other", or a growth % is noise. An average quantity or an average discount per month rarely moves a decision; I leave it out unless someone argues for it.

**Customers** (pointed to by many + a signup date). A name, a country or city, a segment, an acquisition channel, a signup date, referenced by orders, invoices, tickets.
- *Demos:* customer base and growth, cohort retention, one customer's 360 view, a segment against everyone.
- *Watch:* no signup date means no growth or cohort dashboard (each customer's first order date can stand in: I say so). Cohorts are monthly while a cohort holds about 100 or more customers, quarterly below that. A customer 360 needs a customer reference in every fact it shows.

**Events** (a long stream of timestamped things, little money). Two flavours: **visits and clicks** (a source, a device, a few boolean steps: reached product, cart, checkout, purchased) and **tickets and requests** (opened and resolved timestamps, a priority, a channel, an agent, an SLA, a satisfaction score: a lifecycle, open until resolved).
- *Demos:* website traffic and conversion; support operations; support quality and agents.
- *Watch:* durations skew, so the median and a boxplot, never the mean alone. An agent leaderboard only when each agent has enough tickets to mean something. A recent-window tile ("last 7 days") only when the page has no period filter and its reader acts on recent change. **If the data is a sample** (a 1-in-N slice of sessions, as analytics tools take), I say so on the page: rates inside the sample are unbiased, counts must be scaled and labelled as estimates.

**Invoices** (a number + issued + due + amount + paid). An invoice or bill table, sometimes a separate payments table (several payments per invoice).
- *Demos:* invoices and billing; receivables aging and collections.
- *Watch:* receivable (we are owed) and payable (we owe) look the same; the direction is the only difference, and **I ask which it is**. Aging and DSO need the due and paid dates (`sql-shapes.md`). The call list is customers first, then their invoices.

**Subscriptions** (start + cancel + a recurring amount). A plan, an MRR, a start date, a cancel date (NULL while active), a cancel reason, often a table of changes.
- *Demos:* subscriptions, MRR and churn.
- *Watch:* churn is a **higher-is-worse** gauge. Expansion and contraction need the changes (`sql-shapes.md`). A vertical stripe in a subscriber cohort heatmap is a price change hitting old customers too.

**People** (an employee + a period + pay). An employee table (department, level, hire and termination dates, salary) and a payroll table (employee, month, gross, bonus, overtime, taxes, net).
- *Demos:* payroll cost; headcount and attrition.
- *Watch:* **the most sensitive tables a dashboard meets.** One person's pay is never listed, and a small group's average can identify someone: pay by level only for groups large enough. Attrition is leavers over average headcount, annualised **over the whole history**, never one year of a small team; departments under about 15 people are grouped (e.g. "Corporate"). A payroll line has no department of its own: everything goes through the employee.

**Inventory** (on hand + a reorder level). A product or SKU with a stock level and a reorder level, often by warehouse, plus movements, a last-sold and a last-received date, sometimes a capacity per warehouse.
- *Demos:* inventory and stock health.
- *Watch:* a stock level is a snapshot, never summed over time. No movements table means no turnover; no last-sold date means no slow movers. Stock value needs a unit cost (the sale price is a stand-in I name on the card).

**Pipeline** (stage + amount + close date). An opportunity or deal table: a stage, an amount, a probability, created, expected close and closed dates, an owner, a lead source; plus quotas per owner and period.
- *Demos:* the sales pipeline; targets against actual.
- *Watch:* a funnel counts the deals that reached **at least** each stage, so it only narrows. Anything "against plan" needs a target or quota table; without one I say it is missing.

## Supporting tables (not kinds of their own)

- **Targets, quotas, budgets** (period + area + a target value): the line a measure is judged against. They turn a number into a gauge or a progress bar, and a trend into a combo. Offered only if the data has them.
- **Reference data** (countries, cities, categories, departments, warehouses, carriers): entities that give names to the facts' references. They make a chart readable; they do not get a dashboard.
- **Calendar tables:** useful for fiscal periods; otherwise ignored.

## Dashboards that fit any table

I offer these when the user does not yet know what to ask; each has a demo:
- **A table's profile** (the analyst meeting a new table): can I trust this table, and which columns can I use?
- **One metric, every angle:** is each metric where it should be, and what drives it? Weekday and hour are left out for monthly metrics.
- **A segment against everyone:** is mine different, and where? It needs a segment with enough rows for a quarterly line to be readable.
- **What moves with what:** two measures per entity as a scatter or bubble, only for pairs with a decision behind them (rating against sales; discount against returns).
- **Cross-department** (the executive overview): one headline per area, each with its own dashboard behind it, the areas off target listed last. It needs more than one kind in the same database and a table of targets.

## What to offer next

A dashboard has deeper siblings: transactions by country, by channel, by product, over time, and their margin; customers from growth to retention to one customer's record; money owed from billing to aging and collections; support from operations to quality; and, for any fact, a segment against everyone, one metric every angle, the table's profile.
