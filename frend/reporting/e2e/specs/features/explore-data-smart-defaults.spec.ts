// ═══════════════════════════════════════════════════════════════════════════════
// REPHRASED REQUIREMENTS — Smart Defaults E2E Test Specification
// ═══════════════════════════════════════════════════════════════════════════════
//
// GOAL: Validate that the /data-canvas "Visualize as" palette and default widget
//       configuration smart-defaults behavior works well for given
//       data contexts.
//
// REFERENCE IMPLEMENTATIONS:
//   - RB smart-defaults:  asbl/.../ui-startpage/lib/data-canvas/smart-defaults/
//
// SAMPLE DATA:
//   - Northwind tables:    bkend/common/.../db/northwind/NorthwindDataGenerator.java
//     Orders (14 cols, ~80 rows), Customers (12 cols), Products (20 rows),
//     Employees (9 rows), Order Details (5 cols), Suppliers, Categories, Shippers, etc.
//   - Northwind OLAP cubes: bkend/common/.../db/northwind/NorthwindOlapDataGenerator.java
//   - Sample cube configs:  asbl/.../config/samples-cubes/ (northwind-sales, northwind-customers,
//     northwind-hr, northwind-inventory, northwind-warehouse, and the 10 domain cubes of the
//     Cube Stories page - online-sales, sales-pipeline, support-desk, freight-shipments,
//     student-enrollments, customer-invoices, customer-payments, invoice-balances,
//     depot-network, student-progress - which read the DuckDB sample's cube_demo schema)
//
// ── DB VENDOR SELECTION STRATEGY ──────────────────────────────────────────────
//
// The smart-defaults depend on column type classification (NUMERIC_TYPES, TEMPORAL_TYPES
// in classification.ts). The same Northwind table produces different JDBC type names
// per vendor (e.g., SQLite returns "INTEGER" while ClickHouse returns "UInt32" or
// "Nullable(UInt32)"). The smart-defaults must produce identical recommendations
// regardless of vendor — this must be tested across vendors.
//
// Vendor selection follows the pattern from reporting.spec.ts:
//
//   DB_VENDORS_SUPPORTED (from connections-test-helper.ts):
//     'oracle', 'sqlserver', 'postgres', 'mysql', 'mariadb', 'ibmdb2',
//     'sqlite', 'duckdb', 'clickhouse', 'supabase'
//
//   STEP 1 — FILE-LEVEL: Before the entire test file executes, randomly select
//     ONE server-based vendor (from the non-file-based pool: oracle, sqlserver,
//     postgres, mysql, mariadb, ibmdb2, supabase). Use the same date-seeded
//     random pattern as reporting.spec.ts (lines 47-64) so the same vendor is
//     used consistently within a single day's run but varies across days.
//     This ensures only ONE server vendor needs to be running per execution.
//
//   STEP 2 — VENDOR LOOP: DB_VENDORS_SELECTED returns exactly 2 vendors
//     (one file-based, one server-based). The test loops over both vendors,
//     running ALL selected branches on each:
//       - Vendor A (file-based): randomly picked sqlite or duckdb (50/50)
//       - Vendor B (server-based): the vendor selected in STEP 1
//
//     Net effect: every branch runs twice (once file-based, once server-based).
//     Over multiple executions (different days), different server vendors get
//     exercised via the date-seeded STEP 1 rotation.
//
// ── DEV OVERRIDES ──────────────────────────────────────────────────────────────
//
// During development it is useful to run ALL branches on a single vendor to
// verify they pass before trusting the random rotation. The mechanism mirrors
// the DEV OVERRIDES pattern from reporting.spec.ts (lines 24-65).
//
// Implementation constants (place at the top of the executable code, before
// the test.describe block):
//
//   // ── DEV OVERRIDES
//   // Set RUN_ALL_BRANCHES to a vendor string to run ALL branches on that
//   // vendor (no random 5 selection, no vendor rotation). Comment out or set
//   // to null to restore normal random mode.
//   const RUN_ALL_BRANCHES: string | null = 'sqlite';   // DEV: run all on sqlite
//   //const RUN_ALL_BRANCHES: string | null = 'oracle';  // DEV: run all on oracle
//   //const RUN_ALL_BRANCHES: string | null = 'clickhouse'; // DEV: run all on clickhouse
//   //const RUN_ALL_BRANCHES: string | null = null;       // Normal: random 5 branches × random vendor
//
// When RUN_ALL_BRANCHES is non-null:
//   - STEP 1 (file-level server vendor) is overridden to the specified vendor
//   - STEP 2 (per-test 2-run split) is skipped — each branch runs only once
//     on the specified vendor (no file-based vs server-based split)
//   - ALL branches from ALL_BRANCHES are executed (no random 5 selection)
//   - This allows a full regression sweep on a single vendor in one run
//
// When RUN_ALL_BRANCHES is null (normal mode):
//   - STEP 1 + STEP 2 vendor rotation applies as described above
//   - Random 5 branches are selected per run
//   - Each branch runs 2 times (file-based + server-based)
//
// Usage workflow:
//   1. Initial development: set RUN_ALL_BRANCHES = 'sqlite' → run all branches
//      on the easiest vendor to verify test logic is correct
//   2. Cross-vendor check: set RUN_ALL_BRANCHES = 'clickhouse' → verify all
//      branches pass on a vendor with different type names (Nullable(), UInt32, etc.)
//   3. Production: set RUN_ALL_BRANCHES = null → normal random rotation
//
//
// ── TEST STRATEGY ──────────────────────────────────────────────────────────────
//
// 1. BRANCH REPOSITORY (ALL_BRANCHES): Build a comprehensive repository of ALL
//    "data context branches" (i.e., distinct column shapes that trigger different
//    recommendation rules). Each branch is defined by:
//      - A Northwind table (or aggregated query on that table)
//      - The resulting column shape: { dims: number, measures: number, hasGeo: bool,
//        hasTemporal: bool, rowCount: number, isAggregated: bool }
//      - Expected "Visualize as" output: { best: WidgetType, fits: WidgetType[] }
//      - Expected default configuration for the best widget (e.g., chartType,
//        valueField, mapType)
//
//    What fits which data is decided in lib/explore-data/smart-defaults/what-fits.ts:
//      - the rows of a table: every type a first question can be asked for
//        (the best is the table itself, until something is summarized)
//      - one number                         → Value best; Gauge, Progress too
//      - a number per place                 → Map best
//      - a number per date                  → Chart (line) best; Trend too
//      - a number per name                  → Chart (bar) best
//      - a number per two names             → Chart best; Sankey too
//      - a number per three names           → Table best
//    A type that does not fit stays in its place, disabled, and says what it needs.
//
//    The goal is to have ALL_BRANCHES be as comprehensive as possible (ideally 50-100+
//    branches covering every rule, edge case, and vendor-specific type classification).
//
// 2. RANDOMIZED EXECUTION: From ALL_BRANCHES, randomly select exactly 5 branches.
//    These 5 branches become the 5 tests that run in this execution. That's it —
//    just 5 tests per run. The randomness ensures that over many executions (CI runs,
//    daily builds, etc.), ALL branches eventually get tested. This is a "span coverage
//    over time" strategy: we don't run all 100 branches in one go (that would take
//    too long), but instead spread them across many smaller runs. Each run is fast
//    (only 5 tests) but over time the full matrix of branches × vendors is covered.
//
// 3. PER-TEST ASSERTIONS (two layers):
//
//    LAYER 1 — "Visualize as":
//      Assert which types can be picked for the data, which one is marked as the
//      best, and that the others are disabled (visualizeAs() in the helper).
//
//    LAYER 2 — Default configuration correctness:
//      After that, click the best type and assert that its first settings are
//      right. For example:
//        - Chart: the kind (a date → line, names → bar) and its columns
//        - Value, Gauge, Progress: the number shown
//        - Trend: the date and the number
//        - Map: the kind of map (countries or states → regions, coordinates → pins)
//
//      The first settings of every type are decided in one place,
//      lib/explore-data/widget-settings.ts (settle).
//
// ═══════════════════════════════════════════════════════════════════════════════
// Unit Tests (Jasmine) vs. E2E
// ═══════════════════════════════════════════════════════════════════════════════
//
// The same questions are asked twice, on purpose:
//
//   - Unit tests (e2e/explore-data/*.tests.ts): the rules called directly, on
//     columns and rows written down by hand (northwind.fixture.ts). Milliseconds,
//     so every kind of data and every type is covered there: what-fits.tests.ts,
//     widget-settings.tests.ts, axis-assignment.tests.ts, column-kinds.tests.ts.
//   - This spec: the whole way, with a real database. Drop a table, summarize it,
//     read "Visualize as", pick a type, read its settings. Column types differ by
//     vendor (ClickHouse says Nullable(UInt32)), so it runs over the vendors.
//
// Both use the same expectations: the VisualizeAs constants of northwind.fixture.ts.
//
// ═══════════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════════
// EXECUTABLE E2E TEST CODE
// ═══════════════════════════════════════════════════════════════════════════════

import { test, expect, type Page, type Browser } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { ConnectionsTestHelper, DB_VENDORS_SUPPORTED } from '../../helpers/areas/connections-test-helper';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import type { WidgetType } from '../../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/stores/canvas-store';
import { nameForReader } from '../../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/column-titles';
import {
  NUMBER_PER_DATE,
  NUMBER_PER_DATE_AND_NAME,
  NUMBER_PER_NAME,
  NUMBER_PER_PLACE,
  NUMBER_PER_THREE_NAMES,
  NUMBER_PER_TWO_NAMES,
  ONE_NUMBER,
  ROWS_OF_NUMBERS,
  ROWS_WITH_NAMES,
  ROWS_WITH_ONE_NAME,
  ROWS_WITH_PLACES,
  ROWS_WITH_PLACES_AND_DATES,
  TWO_NUMBERS_IN_ONE_ROW,
  type VisualizeAs,
} from '../../explore-data/fixtures/northwind.fixture';
import {
  createFreshCanvas,
  toConnectionCode,
  selectConnection,
  addTableToCanvas,
  visualizeAs,
} from '../../helpers/explore-data-test-helper';

// ── Constants ──────────────────────────────────────────────────────────────────
const AGORA_APP_ID = 'flowkraft-data-canvas';
const AGORA_BASE_URL = 'http://localhost:8440';
const DATA_CANVAS_URL = `${AGORA_BASE_URL}/explore-data`;

// ── DEV OVERRIDES ──────────────────────────────────────────────────────────────
// Uncomment ONE line to force all branches on a single vendor.
//const RUN_ALL_BRANCHES: string | null = 'mysql';      // DEV: force mysql
//const RUN_ALL_BRANCHES: string | null = 'sqlite';      // fastest, no Docker
// const RUN_ALL_BRANCHES: string | null = 'clickhouse'; // exotic type names
//const RUN_ALL_BRANCHES: string | null = 'supabase';      // DEV: force supabase
const RUN_ALL_BRANCHES: string | null = null;       // DEV FOCUS — set to a vendor string (e.g., 'sqlite') to force all-branches mode

// ── ALL_BRANCHES ───────────────────────────────────────────────────────────────
// Each branch = a distinct data context that triggers different smart-defaults
// rules.

interface Branch extends VisualizeAs {
  name: string;
  rule: string;
  shape: string;
  /** Northwind table to add from SchemaBrowser */
  tableName: string;
  /** ClickHouse uses "OrderDetails" instead of "Order Details" */
  tableNameClickHouse?: string;
  /** Group-by columns (triggers Summarize step in visual mode) */
  groupBy?: string[];
  /** Aggregation items (triggers Summarize step in visual mode) */
  summarize?: { aggregation: string; field: string }[];
  /** SQL override for scalar / single-row branches */
  sql?: string;
  /**
   * Expected first settings of the best type.
   * Keys: chartType | xField | yField | valueField | trendDateField |
   *       trendValueField | mapType | gaugeField | progressField |
   *       sankeySource | sankeyTarget | sankeyValue
   */
  defaultConfig?: Record<string, string>;
  /**
   * When set, also clicks the "pivot" widget button after the main L2 assert
   * and verifies the pivot config panel renders (#configPanel-pivot visible).
   * Use `{}` to just verify the panel renders (no field-level assertions).
   */
  pivotDefaultConfig?: Record<string, string>;
}

const ALL_BRANCHES: Branch[] = [

  // ── Rule 0: Raw table drops (isAggregated=false) ──────────────────────────
  // The table is the best answer; the other types ask a first question.
  {
    name: 'Raw Orders — geo + temporal + measures',
    rule: 'Rule 0', shape: 'R1',
    tableName: 'Orders',
    ...ROWS_WITH_PLACES_AND_DATES,
  },
  {
    name: 'Raw Customers — geo + text dims',
    rule: 'Rule 0', shape: 'R2',
    tableName: 'Customers',
    ...ROWS_WITH_PLACES,
  },
  {
    name: 'Raw Products — no geo, has measures',
    rule: 'Rule 0', shape: 'R3',
    tableName: 'Products',
    ...ROWS_WITH_NAMES,
  },
  {
    name: 'Raw Categories — no measures, all dims',
    rule: 'Fallback', shape: 'R4',
    tableName: 'Categories',
    ...ROWS_WITH_ONE_NAME,
  },

  // ── Rule 5: Single categorical dim + measure ──────────────────────────────
  {
    name: 'Top customers by freight — 1 cat dim + 1 measure',
    rule: 'Rule 5', shape: 'C1',
    tableName: 'Orders',
    groupBy: ['CustomerID'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_NAME,
    defaultConfig: { chartType: 'bar' },
    // LAYER 2 (pivot): a pivot fits one name and a number too — verify its panel
    // after the one of the chart.
    pivotDefaultConfig: {},
  },

  // ── Rule 3: Temporal dim + measure ────────────────────────────────────────
  {
    name: 'Monthly freight trend — 1 temporal dim + 1 measure',
    rule: 'Rule 3', shape: 'D1',
    tableName: 'Orders',
    groupBy: ['OrderDate'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_DATE,
    defaultConfig: { chartType: 'line' },
  },

  // ── Rule 2: Geo dim + measure ─────────────────────────────────────────────
  {
    name: 'Freight by country — 1 geo dim + 1 measure',
    rule: 'Rule 2', shape: 'G1',
    tableName: 'Orders',
    groupBy: ['ShipCountry'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_PLACE,
    // ShipCountry → a map of the world's countries
    defaultConfig: { mapType: 'region' },
  },

  // ── Rule 1: Single scalar ─────────────────────────────────────────────────
  {
    name: 'Total freight — scalar SUM',
    rule: 'Rule 1', shape: 'K1',
    tableName: 'Orders',
    // No groupBy → scalar result (1 row). Visual query builder quotes all identifiers
    // per-vendor so this works on SQLite, DuckDB, Supabase, MySQL, etc.
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...ONE_NUMBER,
    defaultConfig: { valueField: 'Freight_sum' },
  },

  // ── Rule 4: Multi-dim + measure ───────────────────────────────────────────
  {
    name: 'Freight by country + date — 2 dims + measure',
    rule: 'Rule 4', shape: 'D2a',
    tableName: 'Orders',
    groupBy: ['ShipCountry', 'OrderDate'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_DATE_AND_NAME,
    // a date and a name → a line per name
    defaultConfig: { chartType: 'line' },
  },

  // ── Rule 4 variant: 2 cat dims + 1 measure → Sankey ──────────────────────
  {
    name: 'Customer → Country flow — 2 cat dims + 1 measure (Sankey)',
    rule: 'Rule 4', shape: 'S1',
    tableName: 'Orders',
    groupBy: ['CustomerID', 'ShipCountry'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_TWO_NAMES,
    // two names → bars
    defaultConfig: { chartType: 'bar' },
  },

  {
    name: 'Freight vs Count — 0 dims + 2 measures',
    rule: 'Rule 1', shape: 'K1-multi',
    tableName: 'Orders',
    summarize: [
      { aggregation: 'SUM', field: 'Freight' },
      { aggregation: 'COUNT', field: 'OrderID' },
    ],
    ...TWO_NUMBERS_IN_ONE_ROW,
  },

  // ── Temporal extraction: day-of-week → bar (NOT line) ─────────────────────
  {
    name: 'Freight by day-of-week — temporal extraction → bar',
    rule: 'Rule 5', shape: 'D1-ext',
    tableName: 'Orders',
    groupBy: ['OrderDate'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    // NOTE: This branch needs groupByBuckets: { OrderDate: 'day-of-week' }
    // to trigger the extraction path. The Summarize step would need
    // bucket selection which is not yet wired in configureSummarize().
    // For now, the default auto-bucket will produce a temporal truncation
    // (month), so this branch tests the normal temporal path.
    ...NUMBER_PER_DATE,
    defaultConfig: { chartType: 'line' },
  },

  // ── Boolean dim + measure → bar ──────────────────────────────────────────
  {
    name: 'Products by Discontinued flag — boolean dim + measure',
    rule: 'Rule 5', shape: 'C1-bool',
    tableName: 'Products',
    groupBy: ['Discontinued'],
    summarize: [{ aggregation: 'SUM', field: 'UnitPrice' }],
    ...NUMBER_PER_NAME,
    defaultConfig: { chartType: 'bar' },
  },

  // ── 1 dim + 0 measures (count fallback) ──────────────────────────────────
  {
    name: 'Orders per city — 1 dim + 1 measure (count)',
    rule: 'Rule 5', shape: 'C1-count',
    tableName: 'Orders',
    groupBy: ['ShipCity'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_NAME,
    defaultConfig: { chartType: 'bar' },
  },

  // ── 3 names + 1 number → the table ───────────────────────────────────────
  {
    name: 'Freight by country + city + date — 3 dims (too many for chart)',
    rule: 'Rule 4', shape: 'D2b',
    tableName: 'Orders',
    groupBy: ['ShipCountry', 'ShipCity', 'OrderDate'],
    summarize: [{ aggregation: 'SUM', field: 'Freight' }],
    ...NUMBER_PER_THREE_NAMES,
  },

  // ── Raw Order Details — all measures, no dims ────────────────────────────
  {
    name: 'Raw Order Details — all numeric measures, no dims',
    rule: 'Fallback', shape: 'R4-alt',
    tableName: 'Order Details',
    tableNameClickHouse: 'OrderDetails',
    ...ROWS_OF_NUMBERS,
  },

  // ── Raw Employees — geo + temporal, small table ──────────────────────────
  {
    name: 'Raw Employees — geo + temporal, 9 rows',
    rule: 'Rule 0', shape: 'R1-small',
    tableName: 'Employees',
    ...ROWS_WITH_PLACES_AND_DATES,
  },

  // ── 1 category dim + 2 measures → bar grouped ───────────────────────────
  {
    name: 'Revenue + freight by city — 1 dim + 2 measures (grouped bar)',
    rule: 'Rule 5', shape: 'C1-multi',
    tableName: 'Orders',
    groupBy: ['ShipCity'],
    summarize: [
      { aggregation: 'SUM', field: 'Freight' },
      { aggregation: 'COUNT', field: 'OrderID' },
    ],
    ...NUMBER_PER_NAME,
    defaultConfig: { chartType: 'bar' },
  },

  // Pins on a map (latitude + longitude) and bubbles (three numbers per row) need columns Northwind
  // does not have: the unit tests cover them (what-fits.tests.ts, axis-assignment.tests.ts).
];

// ── VENDOR SELECTION IIFE (mirrors reporting.spec.ts:28-65) ────────────────────
const DB_VENDORS_SELECTED: string[] = (() => {
  if (RUN_ALL_BRANCHES) return [RUN_ALL_BRANCHES];

  const alwaysIncluded = ['sqlite', 'duckdb'];
  const pool = DB_VENDORS_SUPPORTED.filter(v => !alwaysIncluded.includes(v));

  const today = process.env.E2E_ROTATION_DATE || new Date().toISOString().split('T')[0];
  const seed = today.split('-').reduce((acc, n) => acc + parseInt(n), 0);
  const seededRandom = (i: number) => {
    const x = Math.sin(seed + i) * 10000;
    return x - Math.floor(x);
  };

  const shuffled = [...pool].sort((a, b) =>
    seededRandom(pool.indexOf(a)) - seededRandom(pool.indexOf(b)),
  );
  const pickedServer = shuffled.slice(0, 1);

  const fileVendors = ['sqlite', 'duckdb'];
  const pickedFile = [fileVendors[Math.floor(seededRandom(99) * 2)]];

  return [...pickedFile, ...pickedServer];
})();

const isFileBasedVendor = (vendor: string): boolean =>
  vendor === 'sqlite' || vendor === 'duckdb';

// ── BRANCH SELECTION — random 5 per run ────────────────────────────────────────
const BRANCHES_SELECTED: Branch[] = (() => {
  if (RUN_ALL_BRANCHES) return ALL_BRANCHES;

  const today = process.env.E2E_ROTATION_DATE || new Date().toISOString().split('T')[0];
  const seed = today.split('-').reduce((acc, n) => acc + parseInt(n), 0);
  const seededRandom = (i: number) => {
    const x = Math.sin(seed + i + 7) * 10000;
    return x - Math.floor(x);
  };

  const shuffled = [...ALL_BRANCHES].sort((a, b) =>
    seededRandom(ALL_BRANCHES.indexOf(a)) - seededRandom(ALL_BRANCHES.indexOf(b)),
  );
  return shuffled.slice(0, 5);
})();

// ═══════════════════════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════════

/** Resolve table name for vendor (ClickHouse has no spaces in table names) */
function resolveTableName(branch: Branch, vendor: string): string {
  if (vendor === 'clickhouse' && branch.tableNameClickHouse) {
    return branch.tableNameClickHouse;
  }
  return branch.tableName;
}


/**
 * Configure the Summarize step for aggregated branches.
 * Interacts with the QueryBuilder's Summarize UI in the Data tab.
 *
 * The SummarizeStep renders group-by chips and metric chips with
 * "Add" buttons. We click "Add", then select columns from dropdowns.
 */
async function configureSummarize(page: Page, branch: Branch): Promise<void> {
  if (!branch.groupBy?.length && !branch.summarize?.length) return;

  // Add aggregation metrics first — the group-by section only renders after
  // at least one aggregation exists (SummarizeStep renders it conditionally).
  for (let i = 0; i < (branch.summarize ?? []).length; i++) {
    const agg = branch.summarize![i];
    await page.locator('#btnAddAggregation').click();
    await page.locator(`#selectAggFunc-${i}`).selectOption(agg.aggregation);
    await page.locator(`#selectAggField-${i}`).selectOption(agg.field);
    await page.waitForTimeout(300);
  }

  // Add group-by columns — each available column renders as #btnGroupBy-{col}.
  // We fail hard if the button is missing: a swallowed error here would produce
  // a raw-table palette instead of the aggregated one, silently passing wrong assertions.
  for (const col of (branch.groupBy ?? [])) {
    const groupByBtn = page.locator(`#btnGroupBy-${col}`);
    await groupByBtn.waitFor({ state: 'visible', timeout: 5_000 });
    await groupByBtn.click();
    await page.waitForTimeout(300);
  }

  // Wait for palette to recompute
  await page.waitForTimeout(2000);
}

/**
 * Execute a SQL query for scalar/SQL-based branches.
 * Switches to SQL mode in the Data tab, writes the query, and detects columns.
 */
async function executeSqlForBranch(page: Page, sql: string): Promise<void> {
  // Switch to Finetune tab, then ensure SQL mode is selected
  await page.locator('#btnQueryTab-finetune').click();
  await page.waitForTimeout(500);
  await page.locator('#selectQueryMode').selectOption('sql');
  await page.waitForTimeout(300);

  // Focus the CodeMirror editor inside #sqlEditorContainer and replace content
  const editor = page.locator('#sqlEditorInput');
  await editor.waitFor({ state: 'visible', timeout: 5000 });
  await editor.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(sql);

  // Click "Detect columns" button to infer columns from query result
  const detectBtn = page.locator('#btnDetectColumns');
  await detectBtn.waitFor({ state: 'visible', timeout: 5000 });
  await detectBtn.click();
  // Wait for column detection to complete
  await page.waitForTimeout(3000);
}

/** LAYER 1 ASSERTION: "Visualize as" offers what fits the data, and marks the best one. */
async function assertVisualizeAs(
  page: Page,
  { best, fits }: Branch,
): Promise<void> {
  await page.locator('#visualizeAsSection').waitFor({ state: 'visible', timeout: 10_000 });
  // Polled: every type can be picked until the data is there, and each change of the question brings its own answer.
  await expect.poll(async () => {
    const offered = await visualizeAs(page);
    return { best: offered.best, fits: offered.fits.sort() };
  }, { timeout: 20_000 }).toEqual({ best: [best], fits: [...fits].sort() });
}

/**
 * LAYER 2 ASSERTION: the first settings of a type.
 *
 * Clicks the widget type button, switches to the Display tab, and checks
 * that the auto-configured values match expectations.
 *
 * Supported keys in expectedConfig:
 *   chart   → chartType (aria-pressed on #btnChartType-{val})
 *   value   → valueField (the column shown, by its name for the reader where the title goes; the list #selectValueField is only
 *             there with two or more)
 *   trend   → trendDateField, trendValueField (#selectTrendDate, #selectTrendValue)
 *   map     → mapType (what the map is drawn as; the buttons #btnMapType-{val} are only there when more than one fits)
 *   gauge   → gaugeField (as valueField), gaugeMin (#inputGaugeMin), gaugeMax (#inputGaugeMax): the ends picked for it, which
 *             the empty boxes show
 *   progress→ progressField (as valueField), progressGoal (#inputProgressGoal)
 *   sankey  → sankeySource (#selectSankeySource), sankeyTarget (#selectSankeyTarget),
 *             sankeyValue (named in the title; the list #selectSankeyValue is only there with two or more)
 */
async function assertDefaultConfig(
  page: Page,
  widgetType: WidgetType,
  expectedConfig: Record<string, string>,
): Promise<void> {
  const widgetBtn = page.locator(`#btnVisualizeAs-${widgetType}`);
  await widgetBtn.waitFor({ state: 'visible', timeout: 5_000 });
  await widgetBtn.click();

  await expect(widgetBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 3_000 });

  // Switch to Display tab
  const displayTab = page.locator('#btnDisplayTab');
  await displayTab.waitFor({ state: 'visible', timeout: 5_000 });
  await displayTab.click();
  await page.waitForTimeout(500);

  // Wait for the config panel's inner content to render before asserting.
  // Clicking the widget button often triggers a re-query (e.g. switching to
  // "chart" on a raw branch adds aggregation), during which ConfigPanel's
  // `isDataWidget && activeTab === "display" && selectedWidget.type === X`
  // gate briefly de-renders. Waiting on a stable inner element per widget
  // type avoids that race — these children only mount once the config panel
  // is fully rendered with data.
  const configPanelSentinel: Partial<Record<WidgetType, string>> = {
    chart:    `#configPanel-chart [id^="btnChartType-"]`,
    value:    `#configPanel-value`,
    trend:    `#selectTrendDate`,
    map:      `#configPanel-map`,
    gauge:    `#inputGaugeMax`,
    progress: `#inputProgressGoal`,
    sankey:   `#selectSankeySource`,
    pivot:    `#configPanel-pivot`,
  };
  const sentinel = configPanelSentinel[widgetType];
  if (sentinel) {
    await page.locator(sentinel).first().waitFor({ state: 'visible', timeout: 15_000 });
  }

  // Scroll the config panel into view — ConfigPanel has overflow-y:auto and the
  // Display tab content can sit below the scroll fold.
  const configPanel = page.locator(`#configPanel-${widgetType}`);
  await configPanel.scrollIntoViewIfNeeded({ timeout: 5_000 });

  // Verify the config panel rendered
  await expect(configPanel).toBeVisible({ timeout: 5_000 });

  for (const [key, expectedValue] of Object.entries(expectedConfig)) {
    switch (key) {

      // ── Chart subtype ──────────────────────────────────────────────────────
      case 'chartType': {
        // The selected button carries aria-pressed="true"
        const btn = page.locator(`#btnChartType-${expectedValue}`);
        await btn.waitFor({ state: 'visible', timeout: 3_000 });
        await expect(btn).toHaveAttribute('aria-pressed', 'true');
        break;
      }

      // ── value widget ──────────────────────────────────────────────────────
      case 'valueField': {
        await expect(page.locator('#inputWidgetTitle')).toHaveAttribute('placeholder', nameForReader(expectedValue), { timeout: 3_000 });
        break;
      }

      // ── Trend widget ───────────────────────────────────────────────────────
      case 'trendDateField': {
        await expect(page.locator('#selectTrendDate')).toHaveValue(expectedValue, { timeout: 3_000 });
        break;
      }
      case 'trendValueField': {
        await expect(page.locator('#selectTrendValue')).toHaveValue(expectedValue, { timeout: 3_000 });
        break;
      }

      // ── Map widget ─────────────────────────────────────────────────────────
      case 'mapType': {
        await expect.poll(() => page.locator('[id^="widgetViz-"]').last().evaluate((el) => (el as unknown as { options?: { mapType?: string } }).options?.mapType),
          { timeout: 5_000 }).toBe(expectedValue);
        break;
      }

      // ── Gauge widget ───────────────────────────────────────────────────────
      case 'gaugeField': {
        await expect(page.locator('#inputWidgetTitle')).toHaveAttribute('placeholder', nameForReader(expectedValue), { timeout: 3_000 });
        break;
      }
      case 'gaugeMin': {
        await expect(page.locator('#inputGaugeMin')).toHaveAttribute('placeholder', expectedValue, { timeout: 3_000 });
        break;
      }
      case 'gaugeMax': {
        await expect(page.locator('#inputGaugeMax')).toHaveAttribute('placeholder', expectedValue, { timeout: 3_000 });
        break;
      }

      // ── Progress widget ────────────────────────────────────────────────────
      case 'progressField': {
        await expect(page.locator('#inputWidgetTitle')).toHaveAttribute('placeholder', nameForReader(expectedValue), { timeout: 3_000 });
        break;
      }
      case 'progressGoal': {
        await expect(page.locator('#inputProgressGoal')).toHaveValue(expectedValue, { timeout: 3_000 });
        break;
      }

      // ── Sankey widget ──────────────────────────────────────────────────────
      case 'sankeySource': {
        await expect(page.locator('#selectSankeySource')).toHaveValue(expectedValue, { timeout: 3_000 });
        break;
      }
      case 'sankeyTarget': {
        await expect(page.locator('#selectSankeyTarget')).toHaveValue(expectedValue, { timeout: 3_000 });
        break;
      }
      case 'sankeyValue': {
        await expect(page.locator('#inputWidgetTitle')).toHaveAttribute('placeholder', new RegExp(`^${nameForReader(expectedValue)} from `), { timeout: 3_000 });
        break;
      }

      default:
        throw new Error(`assertDefaultConfig: unknown key "${key}" — add a case above.`);
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEST SUITE
// ═══════════════════════════════════════════════════════════════════════════════

test.describe('Smart Defaults E2E', () => {

  for (const dbVendor of DB_VENDORS_SELECTED) {

    electronBeforeAfterAllTest(
      `(${dbVendor}) Smart defaults — "Visualize as" + first settings`,
      async ({ beforeAfterEach: firstPage }) => {
        test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

        let externalBrowser: Browser | null = null;
        const connectionName = `SmartDefaults-${dbVendor}`;
        const connectionCode = toConnectionCode(connectionName, dbVendor);

        try {
          // ── SETUP 1: Create DB connection ────────────────────────────────
          console.log(`[SETUP] START — vendor: ${dbVendor}, will run ${BRANCHES_SELECTED.length} branches: ${BRANCHES_SELECTED.map(b => b.name).join(' | ')}`);
          let ft = new FluentTester(firstPage);

          if (!isFileBasedVendor(dbVendor)) {
            ft = ConnectionsTestHelper.setStarterPackStateForVendor(ft, dbVendor, 'start');
          }

          await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(
            ft, connectionName, dbVendor,
          );

          // ── SETUP 2: Start Agora (same Next.js app as /data-canvas) ─────
          await SelfServicePortalsTestHelper.startApp(
            new FluentTester(firstPage).gotoApps(),
            AGORA_APP_ID,
          );

          // ── SETUP 3: Open external browser ───────────────────────────────
          const { browser, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
          externalBrowser = browser;

          await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);
          console.log(`[SETUP] DONE — ${dbVendor} connection ready, Agora running, external browser connected`);

          // ── RUN SELECTED BRANCHES ────────────────────────────────────────
          for (const branch of BRANCHES_SELECTED) {
            const tableName = resolveTableName(branch, dbVendor);

            console.log(`[BRANCH] START — "${branch.name}" | rule: ${branch.rule}, shape: ${branch.shape}, vendor: ${dbVendor}`);

            // Create a fresh canvas for this branch
            await createFreshCanvas(page, DATA_CANVAS_URL, `${branch.name} [${dbVendor}]`);

            // Select the DB connection in SchemaBrowser
            await selectConnection(page, connectionName, dbVendor);

            // Add the table to the canvas
            await addTableToCanvas(page, tableName);
            console.log(`[BRANCH] table added: ${tableName}`);

            // Configure aggregation if this is an aggregated branch
            if (branch.sql) {
              console.log(`[BRANCH] running SQL data context: ${branch.sql.slice(0, 80)}...`);
              await executeSqlForBranch(page, branch.sql);
              console.log(`[BRANCH] SQL executed`);
            } else if (branch.groupBy || branch.summarize) {
              console.log(`[BRANCH] configuring Summarize: groupBy=[${(branch.groupBy ?? []).join(', ')}], agg=[${(branch.summarize ?? []).map(a => `${a.aggregation}(${a.field})`).join(', ')}]`);
              await configureSummarize(page, branch);
              console.log(`[BRANCH] Summarize configured`);
            } else {
              console.log(`[BRANCH] raw table drop (no aggregation)`);
            }

            // ── LAYER 1: Assert "Visualize as" palette ──
            console.log(`[BRANCH] LAYER 1 — asserting "Visualize as": best=${branch.best}, fits=${JSON.stringify(branch.fits)}`);
            await assertVisualizeAs(page, branch);
            console.log(`[BRANCH] LAYER 1 DONE — palette correct`);

            // ── LAYER 2: Assert default config for the best type ──
            if (branch.defaultConfig) {
              console.log(`[BRANCH] LAYER 2 — asserting default config for "${branch.best}": ${JSON.stringify(branch.defaultConfig)}`);
              await assertDefaultConfig(
                page, branch.best, branch.defaultConfig,
              );
              console.log(`[BRANCH] LAYER 2 DONE — default config correct`);
            }

            // ── LAYER 2 (pivot): click pivot and verify its config panel ──
            if (branch.pivotDefaultConfig !== undefined) {
              console.log(`[BRANCH] LAYER 2 (pivot) — asserting pivot config panel renders`);
              await assertDefaultConfig(page, 'pivot', branch.pivotDefaultConfig);
              console.log(`[BRANCH] LAYER 2 (pivot) DONE — pivot config panel verified`);
            }

            console.log(`[BRANCH] DONE — "${branch.name}" PASSED`);
          }

          // ── EXPLICIT VENDOR STOP (happy path) ────────────────────────────
          if (!isFileBasedVendor(dbVendor)) {
            ConnectionsTestHelper.setStarterPackStateForVendor(
              new FluentTester(firstPage), dbVendor, 'stop',
            );
          }

        } finally {
          // ── CLEANUP ──────────────────────────────────────────────────────
          if (externalBrowser) {
            try {
              await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
            } catch (e) { console.error('Failed to close browser:', e); }
          }

          try {
            await SelfServicePortalsTestHelper.stopApp(
              new FluentTester(firstPage).gotoApps(),
              AGORA_APP_ID,
            );
          } catch (e) { console.error('Failed to stop Agora:', e); }

          try {
            SelfServicePortalsTestHelper.dockerComposeDownRmi('flowkraft/agora');
          } catch (e) { console.error('Failed to docker-compose down Agora:', e); }

          try {
            const connFilePattern = `${connectionCode}\\.xml`;
            await ConnectionsTestHelper.deleteAndAssertDatabaseConnection(
              new FluentTester(firstPage), connFilePattern, dbVendor,
            );
          } catch (e) { console.error(`Failed to delete connection:`, e); }

          // Nuclear stop: vendor-aware docker compose down.
          // Supabase lives in db/supabase/, others in db/. This runs even when
          // the test failed mid-run so the container doesn't stay up.
          if (!isFileBasedVendor(dbVendor)) {
            ConnectionsTestHelper.dockerComposeDownForVendor(dbVendor);
          }
        }
      },
    );
  }
});
