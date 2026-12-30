// Dashboard Demo 23, Table Profile, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-table-profile',
  nn: 23,
  title: 'Table Profile',
  steps: [
    {
      kind: 'filters',
      filters: [
        {
          label: 'Table',
          id: 'tableName',
          asks: 'list',
          required: true,
          startsWith: 'support_tickets',
          choices: `SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'dash_demo'
ORDER BY table_name`,
        },
        { label: 'Column', id: 'columnName', asks: 'text', required: true, startsWith: 'priority' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd23-text-title',
      text: `## Table Profile

Pick any table and you know it in half a minute: support_tickets holds 14,000 rows over 15 columns, 476 of them opened in the last 30 days, and 4 columns have gaps - order_id is empty on 52.64% of tickets, because a ticket need not be about an order, and csat_score on 58.33%, because most people never answer the survey. Its priority column is 51.56% normal and 8.21% urgent. Point the same page at orders.total_amount and the chart turns into twenty ranges over 23,162 distinct amounts, 20,782 orders inside the first one.

Size, freshness and gaps first, then what every column holds, then the one column you asked about. **Type a table and a column** - the page is the only one where the table itself is a filter, and every tile checks both names against \`information_schema\` before it builds a query, so a name that is not there shows nothing rather than running. **Rows added in the last 30 days** is empty for a table with no column that records a beginning, and the distribution chart draws twenty ranges for a numeric column and the twenty commonest values for any other.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Rows (a script: which table it reads is a filter)
    { kind: 'pickTable', key: 'w-dd23-kpi-rows', table: 'dash_demo.support_tickets' },
    {
      kind: 'script',
      script: `// Groovy, not SQL: the table comes from a filter, and a table name cannot be a SQL parameter.
// Whitelisted, never trusted: the name must be a table of dash_demo before it goes
// anywhere near a query, because it lands in FROM where no bind can carry it.
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.tables WHERE table_schema = 'dash_demo' AND table_name = ?", [params.tableName])) return []
ctx.reportData = ctx.dbSql.rows("""SELECT count(*) AS row_count
FROM dash_demo.\${params.tableName}""", [])`,
    },
    { kind: 'look', at: 'visual', sees: ['Data comes from a custom script'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Rows' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Columns (SQL: the database is asked about itself)
    { kind: 'pickTable', key: 'w-dd23-kpi-columns', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS column_count
FROM information_schema.columns
WHERE table_schema = 'dash_demo'
  AND table_name = \${tableName}`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Columns' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // Rows added in the last 30 days (a script: which table it reads is a filter)
    { kind: 'pickTable', key: 'w-dd23-kpi-rows-added-last-30-days', table: 'dash_demo.support_tickets' },
    {
      kind: 'script',
      script: `// Groovy, not SQL: the table comes from a filter and its date column is found at runtime; neither name can be a SQL parameter.
// Whitelisted, never trusted: the name must be a table of dash_demo before it goes
// anywhere near a query, because it lands in FROM where no bind can carry it.
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.tables WHERE table_schema = 'dash_demo' AND table_name = ?", [params.tableName])) return []
// The first date or timestamp column whose name speaks of a beginning. A table with
// none of them has no freshness to show, and the tile stays empty.
def created = ctx.dbSql.firstRow("SELECT column_name FROM information_schema.columns WHERE table_schema = 'dash_demo' AND table_name = ? AND data_type IN ('DATE', 'TIMESTAMP') AND (column_name LIKE '%created%' OR column_name LIKE '%opened%' OR column_name LIKE '%signup%' OR column_name LIKE '%issue%' OR column_name LIKE '%order_ts%' OR column_name LIKE '%hire%' OR column_name LIKE '%period%' OR column_name LIKE '%started%') ORDER BY ordinal_position LIMIT 1", [params.tableName])?.column_name
if (created == null) return []
ctx.reportData = ctx.dbSql.rows("""SELECT count(*) AS rows_added
FROM dash_demo.\${params.tableName}
WHERE \${created} >= (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 30 DAY
  AND \${created} <= (SELECT a.as_of FROM dash_demo.as_of a)""", [])`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Rows added in the last 30 days' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // Columns with NULLs (a script: which table it reads is a filter)
    { kind: 'pickTable', key: 'w-dd23-kpi-columns-with-nulls', table: 'dash_demo.support_tickets' },
    {
      kind: 'script',
      script: `// Groovy, not SQL: SUMMARIZE takes the filter's table by name, and a table name cannot be a SQL parameter.
// Whitelisted, never trusted: the name must be a table of dash_demo before it goes
// anywhere near a query, because it lands in FROM where no bind can carry it.
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.tables WHERE table_schema = 'dash_demo' AND table_name = ?", [params.tableName])) return []
ctx.reportData = ctx.dbSql.rows("""SELECT count(*) AS columns_with_nulls
FROM (SUMMARIZE dash_demo.\${params.tableName})
WHERE null_percentage > 0""", [])`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Columns with NULLs' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Column profile (a script: which table it reads is a filter)
    { kind: 'pickTable', key: 'w-dd23-table-column-profile', table: 'dash_demo.support_tickets' },
    {
      kind: 'script',
      script: `// Groovy, not SQL: SUMMARIZE takes the filter's table by name, and a table name cannot be a SQL parameter.
// Whitelisted, never trusted: the name must be a table of dash_demo before it goes
// anywhere near a query, because it lands in FROM where no bind can carry it.
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.tables WHERE table_schema = 'dash_demo' AND table_name = ?", [params.tableName])) return []
ctx.reportData = ctx.dbSql.rows("""SELECT s.column_name AS column_name,
       s.column_type AS column_type,
       CASE WHEN right(s.column_name, 3) = '_id' THEN 'key'
            WHEN s.column_type IN ('DATE', 'TIMESTAMP') THEN 'when'
            WHEN s.column_type = 'BOOLEAN' THEN 'flag'
            WHEN s.column_name LIKE '%amount%' OR s.column_name LIKE '%price%'
                 OR s.column_name LIKE '%cost%' OR s.column_name LIKE '%pay%'
                 OR s.column_name LIKE '%qty%' OR s.column_name LIKE '%score%'
                 OR s.column_name LIKE '%limit%' OR s.column_name LIKE '%fee%' THEN 'measure'
            ELSE 'attribute'
       END AS role_guessed_from_the_name,
       s.null_percentage AS null_percentage,
       least(s.approx_unique, s.count) AS distinct_values_approx,
       s.min AS smallest,
       coalesce(CAST(round(TRY_CAST(s.avg AS DOUBLE), 2) AS VARCHAR), s.avg) AS average,
       s.max AS largest
FROM (SUMMARIZE dash_demo.\${params.tableName}) s
JOIN information_schema.columns c
  ON c.table_schema = 'dash_demo' AND c.table_name = ? AND c.column_name = s.column_name
ORDER BY c.ordinal_position""", [params.tableName])`,
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Column profile',
        pageSize: 10,
        columns: {
          column_name: { title: 'Column' },
          column_type: { title: 'Type' },
          role_guessed_from_the_name: { title: 'Role, guessed' },
          null_percentage: { title: 'Nulls %' },
          distinct_values_approx: { title: 'Distinct, approximate' },
          smallest: { title: 'Min' },
          largest: { title: 'Max' },
        },
      },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 5 } },

    // Distribution of the chosen column (a script: which table and column it reads are filters)
    { kind: 'pickTable', key: 'w-dd23-chart-distribution', table: 'dash_demo.support_tickets' },
    {
      kind: 'script',
      script: `// Groovy, not SQL: the table and the column both come from filters, and neither name can be a SQL parameter.
// Whitelisted, never trusted: the name must be a table of dash_demo before it goes
// anywhere near a query, because it lands in FROM where no bind can carry it.
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.tables WHERE table_schema = 'dash_demo' AND table_name = ?", [params.tableName])) return []
if (!ctx.dbSql.firstRow("SELECT 1 FROM information_schema.columns WHERE table_schema = 'dash_demo' AND table_name = ? AND column_name = ?", [params.tableName, params.columnName])) return []
ctx.reportData = ctx.dbSql.rows("""WITH v AS (
  SELECT CAST(\${params.columnName} AS VARCHAR) AS txt,
         TRY_CAST(CAST(\${params.columnName} AS VARCHAR) AS DOUBLE) AS num
  FROM dash_demo.\${params.tableName}
),
shape AS (
  SELECT count(txt) AS filled, count(num) AS numeric_rows,
         count(DISTINCT txt) AS distinct_values,
         min(num) AS lo, max(num) AS hi
  FROM v
),
bucketed AS (
  SELECT CASE WHEN s.numeric_rows = s.filled AND s.distinct_values > 20
              THEN least(19, CAST(floor((v.num - s.lo) / nullif(s.hi - s.lo, 0) * 20) AS INTEGER))
         END AS bin,
         v.txt AS txt, v.num AS num, s.lo AS lo, s.hi AS hi
  FROM v, shape s
  WHERE v.txt IS NOT NULL
)
SELECT CASE WHEN b.bin IS NULL THEN b.txt
            ELSE printf('%.2f - %.2f',
                        b.lo + (b.hi - b.lo) * b.bin / 20.0,
                        b.lo + (b.hi - b.lo) * (b.bin + 1) / 20.0)
       END AS bucket,
       count(*) AS rows_in_bucket
FROM bucketed b
GROUP BY bucket, b.bin
ORDER BY b.bin NULLS LAST, rows_in_bucket DESC, bucket
LIMIT 20""", [])`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Distribution of the chosen column', numbers: [{ field: 'rows_in_bucket', name: 'Rows' }] },
    },
    { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
