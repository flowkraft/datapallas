# Column roles: what a column is for, from its name and its type

Step 2 of the method. A **role** says what a column can do on a dashboard: be summed, be a date axis, be a category to split by, be a place on a map, or be left alone. I read it from the **name first, the type second**, and when I can I confirm it with a profiling query (distinct values, range, NULL rate).

A name is a hint, not a fact. `value` may be money or a rating; `date` may be an order date or a birth date. When two readings are plausible I say so, pick the likelier one, and ask if the dashboard depends on it. Names are matched in any case and with any separator (`due_date`, `DueDate`, `Due Date`), and words in another language are worth a guess when the rest of the schema is in that language.

The canvas reads columns the same way when it picks a widget: its rules (what counts as a date, a country, a latitude, an id, a measure) are in `/datapallas/_apps/flowkraft/_ai-hub/ui-startpage/lib/explore-data/smart-defaults/classification.ts`. I read it when I want the canvas and my plan to agree.

---

## 1 · The roles, and what a dashboard does with each

| Role | For example | What a dashboard does with it |
|---|---|---|
| **id** (the row's own key) | `id`, `order_id`, `sku`, `invoice_no` | `COUNT(DISTINCT …)`; never summed, never an axis. A readable number or code is a good column in a list |
| **reference** (to another table) | `customer_id`, `CustomerID`, `owner_id`, `created_by` | The join to the entity's attributes; inferred from the name when no foreign key is declared, and I say so. A person is shown by name, never by id |
| **event date** (when the thing happened) | `order_date`, `created_at`, `issued`, `opened_ts` | The time axis: the trend, the seasonality, the period filter. A fact has exactly one |
| **joined / signup** | `signup_date`, `hire_date`, `start_date` | The axis of growth and cohorts |
| **due-at** | `due_date`, `required_date`, `expected_close_date` | A promise, compared with its done-at: late = done after due; overdue = not done and due has passed |
| **done-at** | `paid_date`, `resolved_ts`, `shipped_date`, `cancel_date` | The end of a lifecycle; NULL means *still open*. With a created-at it gives a duration |
| **bookkeeping date** | `updated_at`, `deleted_at`, `etl_loaded_at` | **Never an axis**: it moves when someone fixes a typo |
| **period** | `period_month`, `fiscal_year`, `week` | Already at its grain: I do not bucket it again |
| **duration** | `resolution_time`, `handling_secs`, `tenure` | A measure in a unit I read from the name and put in the card's title |
| **money** | `amount`, `unit_price`, `cost`, `freight`, `mrr` | Summed, averaged, formatted as currency; split by a currency column, never added across currencies |
| **quantity** | `quantity`, `units`, `seats` | Summed or averaged |
| **stock level** | `units_in_stock`, `reorder_level`, `capacity` | A snapshot, **never summed over time** |
| **rate / percent** | `discount_pct`, `probability`, `margin` | **Never summed**; recomputed from its parts or weighted; I check whether it is 0–1 or 0–100 |
| **score** | `rating`, `csat`, `nps` | Averaged or shown as a distribution, never summed |
| **target** | `quota`, `budget`, `sla_hours` | The line a measure is judged against |
| **flag** | `is_active`, `reopened`, `discontinued` | A rate when averaged, a filter when ticked |
| **status / stage** | `status`, `stage`, `outcome` | A few values, often ordered: a stacked bar, a funnel, a filter; the key to open vs closed |
| **priority** | `priority`, `severity`, `tier` | An **ordered** category: keep its order, never alphabetical |
| **category** | `category`, `segment`, `channel`, `department` | The split of a chart, or a filter; its cardinality decides which (section 3) |
| **place** | `country`, `region`, `city`, `latitude`/`longitude` | A country (name or code) makes a region map; a city is a list or a top N; latitude and longitude only as a **pair**, for a pin map |
| **person name** | `contact_name`, `employee_name` | A label in a list, a "pick one" filter; never an axis over many people |
| **free text** | `notes`, `description`, `comment`, long `varchar` | Ignored; at most "has a comment" can be counted |

**Dates that are not dates.** A date column stored as an integer (epoch milliseconds, as in the sample SQLite) or as text makes a naive date filter match nothing. When a "date" column is an integer I say so and write the SQL for that form: my `sql-queries-plain-english-queries-expert` skill.

**Durations from two timestamps.** Without a duration column, a duration is the difference of two timestamps, and I say which two.

## 2 · Sensitive columns: never charted, never grouped by, never listed

A dashboard is shown to people who may not be allowed to see a column's values. I leave out these columns, **say that I am leaving them out, and say why** ("the table has a `card_number`; I won't put it on any dashboard"):

- **Secrets:** `password`, `passwd`, `pwd`, `hash`, `salt`, `token`, `secret`, `api_key`, `access_key`, `private_key`, `session_id` (when it is a login session), `otp`, `pin`.
- **Payment and identity numbers:** `card_number`, `cc_number`, `pan`, `cvv`, `iban`, `account_number`, `routing_number`, `ssn`, `national_id`, `tax_id`, `passport`, `driver_license`, `nin`.
- **Contact details of a person:** `email`, `phone`, `mobile`, `fax`, `home_phone`, a street `address`.
- **Birth date** and anything that gives age or health.
- **One person's pay:** `salary`, `base_salary`, `wage`, `bonus` *per named person*. Pay is fine **in aggregate** (a department's cost, a median by level) and never as one row per named employee, unless the user states the audience is allowed to see it.

What I can still do with them: **count** them (customers with an email), report their **NULL rate**, or group them into non-identifying bands (age bands, salary bands over groups big enough that no one is identifiable). If a user insists on one of these in a list, I say it is their call, name the risk, and note that the dashboard can be locked per viewer.

## 3 · Cardinality: how many distinct values decide how a category is used

| Distinct values | It is | I use it as |
|---|---|---|
| up to about **5** | a small category | pie or doughnut, stacked area, a radio filter |
| up to about **12** | a medium category | bar or row chart, a select or multiselect filter |
| up to about **30** | a large category | row chart (sorted), or top N plus "Other"; a multiselect with search |
| up to about **1,000** | a **list to pick from** | a filter with options (a select with search); in a chart only as a **top N**, never as an axis |
| above about 1,000, or nearly one per row | an **identifier** or free text | never an axis, never a filter's option list; it is for counting (`COUNT(DISTINCT …)`) or for a table's detail column |

When I cannot profile, I estimate from the name (a `country` has under 250 values; a `customer_name` has thousands) and say it is an estimate.

## 4 · Columns a dashboard ignores

Left alone, and not worth a sentence unless the user asks: **birth dates**, **zip and postal codes** (unless the user wants a postal-area map, which needs data I do not have), **URLs** and **file paths**, **descriptions**, **comments**, **free-text titles**, **photo and blob columns**, **row hashes**, **ETL bookkeeping** (`loaded_at`, `batch_id`), **updated-at and deleted-at**, and **self-referencing keys with no use** (a `manager_id` is worth an org chart, rarely a chart).
