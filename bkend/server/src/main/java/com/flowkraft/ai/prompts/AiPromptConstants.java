package com.flowkraft.ai.prompts;

/**
 * Shared text blocks reused across multiple prompt definitions.
 * Keeping these here enforces DRY — edit once, reflected everywhere.
 */
public final class AiPromptConstants {

    private AiPromptConstants() {}

    // ── Multi-component note ──────────────────────────────────────────────────
    // Appended to tabulator / chart / pivot-table DSL configure prompts when
    // they are opened inside a multi-component dashboard context.
    // Also used by Angular's configuration.component.ts via AiManagerService.MULTI_COMPONENT_NOTE.
    public static final String MULTI_COMPONENT_NOTE = """
IMPORTANT — This is a Multi-Component Dashboard:
A dashboard may contain tabulators, charts, and pivot tables in the same report.
You MUST use the named (multi-component) form for ALL configurations:
  tabulator('componentId') { ... }   NOT   tabulator { ... }
  chart('componentId') { ... }       NOT   chart { ... }
  pivotTable('componentId') { ... }  NOT   pivotTable { ... }
The componentId must match across three places:
  1. component('componentId') { ... } in the Groovy data script (in it, ctx.reportData = rows)
  2. component-id="componentId" attribute on the HTML web component
  3. The named DSL block: tabulator('componentId') { ... }

The Groovy data script below also reflects this multi-component pattern — each componentId has its own `component('componentId') { ... }` block.

For more details and examples read: https://datapallas.com/docs/bi-analytics/performance-real-time#multi-component-reports""";

    // ── The filters of a dashboard in the SQL of a widget ─────────────────────
    // Shared by: SqlFromNaturalLanguage, SqlFromCubeDsl, WidgetOwnHtml.
    public static final String DASHBOARD_FILTERS_IN_SQL = """
**DASHBOARD FILTER PARAMETERS (canvas widget SQL only):**

When the SQL will be used inside a **canvas dashboard widget** and the user's request describes filtering by a runtime user-selected value (e.g. "filter by the chosen shipper", "where the selected region", "parameterised by country"), use a `${paramName}` token instead of a hardcoded literal:

```sql
-- string filter: wrap token in single quotes
WHERE "ShipName" = '${shipper}'

-- numeric/date filter: no quotes needed
WHERE "Year" = ${year}

-- multiple parameters: one condition per line
WHERE "Region" = '${region}'
AND "Category" = '${category}'

-- a filter with several values: the bare token between brackets
WHERE "Country" IN (${country})

-- from one day to another, on a column with a time: the last day counts to its end
WHERE "OrderDate" >= ${from}
AND "OrderDate" < ${to__next_day}
```

Rules for `${paramName}` tokens:
* The `paramName` must exactly match the FilterBar parameter `id` the user names (e.g. "the shipper parameter" → `${shipper}`, "selected country" → `${country}`).
* For **string comparisons** surround the token with SQL single quotes: `'${name}'`. For **numeric/date** comparisons use the bare token: `${year}`.
* Place **each parameterised condition on its own line**. The backend makes each line conditional — if the parameter has no value at runtime the entire line is omitted and all rows are returned; do NOT add `OR 1=1` fallbacks.
* Use `${paramName}` ONLY when the user explicitly wants a dashboard filter. Use a hardcoded literal when the value is a constant (e.g. `WHERE status = 'active'`).
* This mechanism is injection-safe on all supported databases (Oracle, SQL Server, PostgreSQL, MySQL, MariaDB, IBM Db2, SQLite, DuckDB, ClickHouse, Supabase) — the backend replaces the token with a JDBC `?` placeholder bound via PreparedStatement. Never use string concatenation or manual quote-escaping.
""";

    // ── Dashboard HTML layout rules ───────────────────────────────────────────
    // Eight CSS/layout rules for HTML dashboard templates.
    // Shared by: DashboardBuildLayout, DashboardBuildStepByStep, DashboardFromCubeDsl.
    public static final String DASHBOARD_HTML_RULES = """
1. **Visually self-contained** — this HTML will be injected into an existing page's DOM, so it MUST NOT leak styles or be affected by parent styles. Follow these CSS isolation rules strictly:
   - Wrap the entire dashboard in a single root `<div class="rb-dashboard-root">` container.
   - Name the currency of its amounts there, once for all of them: `<div class="rb-dashboard-root" data-currency="EUR">`. When nothing says which currency it is, leave it out: the amounts then stand without a sign.
   - Start the `<style>` block with `.rb-dashboard-root { all: initial; display: block; font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box; }` to reset all inherited styles.
   - Add `.rb-dashboard-root *, .rb-dashboard-root *::before, .rb-dashboard-root *::after { box-sizing: inherit; }` to reset box-sizing for all children.
   - **Every CSS selector MUST be scoped** under `.rb-dashboard-root` (e.g., `.rb-dashboard-root h1 {}`, `.rb-dashboard-root .kpi-card {}`). Never use bare element selectors like `h1 {}`, `p {}`, `div {}`.
   - Use a `<style>` block (not inline styles on each element) — but every rule must be scoped under `.rb-dashboard-root`.
   - Do NOT use `<link>` tags, `@import`, or external stylesheets.
2. **No JavaScript** — no `<script>` tags. The web components are self-initializing.
3. **Layout with CSS Grid or Flexbox** — arrange components in a responsive dashboard layout. Use CSS Grid for the overall dashboard grid and Flexbox for smaller arrangements.
4. **Add HTML context around components** — include headings, section titles, summary cards, KPI boxes, or any other HTML elements that make the dashboard informative and professional. **For single values (totals, counts, averages), use `<rb-value>` with `component-id="atomicValues"`** — do not use `<rb-tabulator>` just to display a single number.
5. **Responsive design** — the dashboard should look good on different screen sizes. Use relative units and media queries where appropriate.
6. **Visual identity — cohesive color theme** — pick a color palette that fits the business domain, not random or generic blue-gray. Define colors as CSS variables in the style block for consistency. Use a dominant neutral for backgrounds, one or two accent colors for KPIs and highlights, and subtle borders or separators. Avoid the default Bootstrap look — make intentional color choices. Avoid cliché AI aesthetics (purple gradients, neon glows).
7. **Typography — clear hierarchy** — use font weight and size to create a clear visual hierarchy: dashboard title > section headings > KPI values > KPI labels > body text. KPI numbers should be large and bold — they are the first thing the eye hits. System fonts are fine but use them with intention — vary weight, size, and letter-spacing to create contrast. Do not use more than 2–3 font sizes; hierarchy comes from weight and spacing, not endless size variations.
8. **Spacing and polish** — use generous, consistent spacing between sections — white space is a design tool, not wasted space. Cards and sections should have consistent padding, border-radius, and subtle shadows or borders. Align elements to a visible grid — nothing should look randomly placed. Small details matter: consistent border-radius values, subtle hover states on interactive elements, smooth color transitions.""";
}
