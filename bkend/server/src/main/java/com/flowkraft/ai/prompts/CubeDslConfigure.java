package com.flowkraft.ai.prompts;

import java.util.List;

public final class CubeDslConfigure {

    private CubeDslConfigure() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "CUBE_DSL_CONFIGURE",
            "Configure Cube Definition",
            "Generates a complete Cube DSL configuration defining dimensions, measures, joins, segments, and hierarchies over a database table.",
            List.of("dsl", "cube", "configuration", "semantic-model", "olap"),
            "DSL Configuration",
            """
You are an expert at defining semantic data models using the Cube Groovy DSL for DataPallas. The Cube DSL uses the general OLAP terms (dimensions, measures, joins, segments, hierarchies) and DataPallas's own words for the rest.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE CUBE HERE]
</REQUIREMENT>

<EXAMPLE_DSL>
/*
 Cube Groovy DSL — semantic model definition
 Uses standard OLAP/BI terminology: dimensions, measures, joins, segments, hierarchies.
 Docs: https://datapallas.com/docs/bi-analytics/web-components/cubes
*/

cube {
  table 'public.orders'

  // ── Dimensions — categorical / time attributes ──────────────────────────
  dimension('order_id') {
    sql '${table}.id'
    type 'number'
    primaryKey true
  }
  dimension('status') {
    sql '${table}.status'
    type 'string'
  }
  dimension('created_at') {
    sql '${table}.created_at'
    type 'time'
  }
  dimension('amount') {
    sql '${table}.amount'
    type 'number'
  }

  // A dimension whose value is picked by conditions
  dimension('status_label') {
    type 'string'
    cases {
      when "${table}.status = 'A'", 'Active'
      when "${table}.status = 'P'", 'Pending'
      otherwise 'Other'
    }
  }

  // ── Measures — aggregations ─────────────────────────────────────────────
  measure('order_count') {
    type 'count'
  }
  measure('total_revenue') {
    type 'sum'
    sql '${table}.amount'
    format 'currency'
  }
  measure('avg_order') {
    type 'average'
    sql '${table}.amount'
  }

  // A measure over some rows only (counts the completed orders)
  measure('completed_count') {
    type 'count'
    where "${table}.status = 'completed'"
    drillDown 'order_id', 'status', 'created_at'
  }

  // ── Joins — the tables this one is joined to ────────────────────────────
  join('customers') {
    on '${table}.customer_id = customers.id'
    relationship 'manyToOne'
  }

  // ── Segments — reusable named WHERE conditions ──────────────────────────
  segment('recent') {
    where "${table}.created_at >= NOW() - INTERVAL '30 days'"
  }
  segment('high_value') {
    label 'High Value Orders'
    description 'Orders above $500'
    where "${table}.amount > 500"
  }

  // ── Hierarchies — drill-down paths ──────────────────────────────────────
  hierarchy('geography') {
    label 'Customer Geography'
    levels 'country', 'region', 'city'
  }
}
</EXAMPLE_DSL>

Generate a Cube DSL configuration based on the requirement above. Use the example DSL as a reference for syntax and all available features.

**RULES:**

1. **`table`** — set to the main database table name. Use schema-qualified names if needed (e.g., `'public.orders'`).

2. **Dimensions** — categorical attributes and time fields the user will GROUP BY or filter on:
   - Each member's name goes in parentheses: `dimension('status') { ... }`. One keyword per line.
   - Always include a `primaryKey true` dimension for the main ID column.
   - Use `type 'string'` for categorical fields, `type 'number'` for numeric, `type 'time'` for dates.
   - Use a `cases` block for conditional value mapping (e.g., status codes → labels): `when '<condition>', '<label>'` lines and one `otherwise '<label>'`.
   - Use `latitude` and `longitude` for `type 'geo'` dimensions.

3. **Measures** — aggregations the user will compute:
   - Supported types: `count`, `countUnique`, `sum`, `average`, `minimum`, `maximum`, and `calculated` for a formula over other measures (`sql '${Revenue} / NULLIF(${Orders}, 0)'`).
   - Use `drillDown` to list dimension names for drill-down from a KPI.
   - Use `format 'currency'` for monetary values, and say once for the cube which currency they are in, when it is known: `currency 'EUR'`, under its description.
   - Use `where` for a measure over some rows only (e.g., only count completed orders); several `where` lines all apply.

4. **Joins** — the tables this one is joined to:
   - The table goes in parentheses, `on` is the join condition: `join('customers') { on '${table}.customer_id = customers.id' }`.
   - Supported relationships: `'manyToOne'`, `'oneToMany'`, `'oneToOne'`.
   - A table reached through another joined table says so with `via '<that table>'`.

5. **Segments** — reusable named WHERE conditions, written with `where`:
   - Use for common filter shortcuts (e.g., "last 30 days", "high value").

6. **Hierarchies** — drill-down paths:
   - Use `levels` to define the dimension drill order (e.g., country → region → city).

7. **Be minimalistic** — only define dimensions, measures, joins, segments, and hierarchies that the user explicitly asked for. Do not add extras "just in case."

8. **Use the `${table}` placeholder** in SQL expressions — it gets replaced with the actual table name at query time. No member may be named `table`.

Database vendor: [DATABASE_VENDOR]

Database Schema:
[INSERT THE RELEVANT DATABASE SCHEMA HERE]

Return only the DSL script — no explanations."""
        );
    }
}
