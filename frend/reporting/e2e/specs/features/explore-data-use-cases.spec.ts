// ═══════════════════════════════════════════════════════════════════════════════
// explore-data-use-cases.spec.ts
// Dashboards for real questions, each built in the Canvas the way a person builds it, published, and held to its numbers.
//
//   D1–D22   dashboards on Northwind (SQLite): sales, employees, logistics, stock, suppliers, …
//   D23–D26  the Northwind cube: its answers, and the cube itself on the dashboard
//   D24, D27–D40  one question each, on the demo data of the shipped `northwind.duckdb`: what the SQL of the clicks says, and what it finds
//   D41      a cube that follows whoever is looking
//   D42      a Gantt chart, in HTML of one's own
//
// A test is the story of its dashboard, in the words of `dashboard-demos/recipe.ts`: what is picked, what is asked by clicks (a column of another
// table too: `category.CategoryName`), and SQL or a script only where the question is more than clicks can say; its look, its place, a short look at
// the other side now and then. What the Canvas picks well by itself is not said. Then the published page is opened, and each widget, by the name it
// has in the story, answers with the right rows.
//
// Every test makes its own canvas and takes it back again, whatever happens.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Browser, type Page } from '@playwright/test';
import { Helpers } from '../../utils/helpers';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { buildDashboard, publishedFrom, type BuiltDashboard, type Row } from '../../helpers/built-dashboard';
import { reseedCubeDemoData, type AdminFetch } from '../../helpers/cube-stories-test-helper';
import { frozenRows, setShowSamples, withFreshCanvas } from '../../helpers/dashboard-demos/canvas-mechanics-helper';
import { reseedDashDemoData } from '../../helpers/dashboard-demos-test-helper';
import type { VisualFilter } from '../../helpers/dashboard-demos/recipe';
import { runSteps } from '../../helpers/dashboard-demos/recipe-runner';
import { assertDashboardRendersCorrectly } from '../../helpers/dashboard-test-helper';
import {
  bindVisualFilterToParam, demoShiftDays, getLastWidgetId, glanceAtFinetune, offeredIn, pickColumn, pickVisualTable, shiftedDay, switchToWidget, toConnectionCode, waitForAnswer,
  writeOwnHtml,
} from '../../helpers/explore-data-test-helper';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const test = electronBeforeAfterAllTest as any;

const AGORA_APP_ID = 'flowkraft-data-canvas';
const AGORA_BASE_URL = 'http://localhost:8440';
const DATA_CANVAS_URL = `${AGORA_BASE_URL}/explore-data`;
const SERVER_URL = 'http://localhost:9090';
/** The connection of D1 to D22, which the first of them to run makes. */
const NORTHWIND = 'UseCase-sqlite';
const NORTHWIND_CODE = toConnectionCode(NORTHWIND, 'sqlite');

/** The admin API key on every call: the seed endpoint is an author's. */
const adminFetch: AdminFetch = (url, init = {}) =>
  fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...Helpers.apiKeyHeader() } });

// ── What is on the screen ─────────────────────────────────────────────────────

/** What a list offers, in the words a person reads. */
const optionsOf = (page: Page, list: string): Promise<string[]> => page.locator(`${list} option`).allTextContents();

/** The values a list offers under one of its headings. */
const optionsUnder = (page: Page, list: string, heading: string): Promise<string[]> =>
  page.locator(`${list} optgroup[label^="${heading}"] option`).evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value));

/** "Show in dashboard": the cube itself is published, its tree of fields with it, which moves onto the canvas. */
async function showTheCubeItself(page: Page): Promise<void> {
  const ticked = () => page.locator('[id^="chk-meas-"]:checked, [id^="chk-dim-"]:checked').evaluateAll((all) => all.map((one) => one.id).sort());
  const before = await ticked();
  await page.locator('#chkCubeShowInDashboard').check();
  await expect(page.locator('#cubeOnCanvasNote')).toBeVisible({ timeout: 10_000 });
  // The same tree, now on the canvas, and what was ticked in it is ticked still.
  await expect.poll(ticked, { timeout: 15_000 }).toEqual(before);
}

// ── What the server answers ───────────────────────────────────────────────────

/** The rows a question finds, asked as a widget on the canvas asks it, with these values of the filters. */
async function askOnCanvas(
  page: Page, connectionId: string, sql: string, params: Record<string, string> = {}, paramTypes: Record<string, string> = {},
): Promise<Row[]> {
  return page.evaluate(async (question) => {
    const answer = await fetch('/api/dp/queries/run-sql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(question) });
    return (await answer.json()).data as Row[];
  }, { connectionId, sql, params, paramTypes });
}

/** What the server knows of the time: offered where a day is compared, and nowhere else. */
const DAYS = ['dp_today', 'dp_now'];

/** What the server knows about whoever is signed in: the names a filter or a cube can follow, and their values. */
const knownByTheServer = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(async () => (await fetch('/api/dp/user-variables')).json());

/** A cube on the published page that is open, asked for its fields (`query`) or for the rows behind a number (`drill`), as the page itself asks it. */
async function askLiveCube(page: Page, reportId: string, componentId: string, what: 'query' | 'drill', question: Row) {
  const answer = await page.evaluate(async ([path, body]) => {
    // The token goes back in a header, as the page does: the server takes no POST of a session without it.
    const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1];
    const headers = { 'Content-Type': 'application/json', ...(token ? { 'X-XSRF-TOKEN': decodeURIComponent(token) } : {}) };
    const got = await fetch(path, { method: 'POST', headers, body });
    return { status: got.status, text: await got.text() };
  }, [`/api/reports/${reportId}/cube/${componentId}/${what}`, JSON.stringify(question)]);
  return { ...answer, json: () => JSON.parse(answer.text) };
}

// ── The places of D22 ─────────────────────────────────────────────────────────

const GEO_ROWS = [
  { name: 'New York',    lat:  40.7128,  lon:  -74.0060  },
  { name: 'London',      lat:  51.5074,  lon:   -0.1278  },
  { name: 'Tokyo',       lat:  35.6762,  lon:  139.6503  },
  { name: 'Sydney',      lat: -33.8688,  lon:  151.2093  },
  { name: 'Paris',       lat:  48.8566,  lon:    2.3522  },
  { name: 'Berlin',      lat:  52.5200,  lon:   13.4050  },
  { name: 'São Paulo',   lat: -23.5505,  lon:  -46.6333  },
  { name: 'Mumbai',      lat:  19.0760,  lon:   72.8777  },
  { name: 'Cairo',       lat:  30.0444,  lon:   31.2357  },
  { name: 'Los Angeles', lat:  34.0522,  lon: -118.2437  },
];

/**
 * Runs a Groovy script on the Northwind connection through the seed endpoint, the one door that may change data: `run-sql` answers a single
 * SELECT/WITH and nothing else (`AdHocSqlGuard`), on purpose. The seed is accepted at once and goes on behind the answer, so the callers wait for
 * what it makes. The script gets `dbSql`, a `groovy.sql.Sql` on the connection.
 */
async function runSeedScript(script: string): Promise<void> {
  const accepted = await adminFetch(`${SERVER_URL}/api/connections/${NORTHWIND_CODE}/run-seed`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ script, params: {} }),
  });
  expect(accepted.status, 'the seed script was accepted').toBe(200);
}

/** What the Northwind database itself answers, or null where it does not know the table. */
async function inTheData(sql: string): Promise<Row[] | null> {
  const answer = await adminFetch(`${SERVER_URL}/api/queries/run-sql`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connectionId: NORTHWIND_CODE, sql }),
  });
  return answer.ok ? (await answer.json()).data : null;
}

/**
 * The widgets a person made by clicks show what the data has: each one's published rows are those of its question in SQL, asked beside the
 * dashboard, a number to the cent. Which of two equal ones comes first is not said.
 */
async function expectAsInTheData(dashboard: BuiltDashboard, asked: Record<string, string>, filters: Record<string, string | number> = {}): Promise<void> {
  const shown = (cell: unknown) => (cell === null || cell === '' || Number.isNaN(Number(cell)) ? String(cell) : Number(cell).toFixed(2));
  const lines = (rows: Row[]) => rows.map((row) => Object.values(row).map(shown).join(' | ')).sort();
  for (const [key, sql] of Object.entries(asked)) {
    const wanted = lines((await inTheData(sql))!);
    expect(wanted.length, `${key}: the data has rows for it`).toBeGreaterThan(0);
    expect(lines(await dashboard.rowsOf(key, filters)), `${key}: the rows of the data`).toEqual(wanted);
  }
}

/** The rows of `geo_locations`, or null while the table is not there. */
async function geoLocationsCount(): Promise<number | null> {
  const rows = await inTheData('SELECT COUNT(*) AS n FROM geo_locations');
  return rows && Number(rows[0].n);
}

async function setupGeoLocations(): Promise<void> {
  const statements = [
    'CREATE TABLE IF NOT EXISTS geo_locations (name TEXT PRIMARY KEY, lat REAL, lon REAL)',
    ...GEO_ROWS.map((row) => `INSERT OR IGNORE INTO geo_locations VALUES('${row.name}', ${row.lat}, ${row.lon})`),
  ];
  await runSeedScript(statements.map((sql) => `dbSql.execute(${JSON.stringify(sql)})`).join('\n'));
  await expect.poll(geoLocationsCount, { timeout: 60_000, intervals: [1_000] }).toBe(GEO_ROWS.length);
}

async function teardownGeoLocations(): Promise<void> {
  await runSeedScript(`dbSql.execute(${JSON.stringify('DROP TABLE IF EXISTS geo_locations')})`);
  await expect.poll(geoLocationsCount, { timeout: 60_000, intervals: [1_000] }).toBeNull();
}

// ═══════════════════════════════════════════════════════════════════════════════
// One connection, one Agora and one browser for all of them, made once. A test that fails does not keep the next one from running.
// ═══════════════════════════════════════════════════════════════════════════════

test.describe('Data Canvas Use Cases', () => {
  let externalBrowser: Browser | null = null;
  let page: Page;
  // Kept for afterAll, which stops the Agora whatever the tests did.
  let electronPage: Page | null = null;

  /** A canvas of its own on the Northwind connection. */
  const onNorthwind = (name: string, build: () => Promise<void>): Promise<void> => withFreshCanvas(page, name, build, NORTHWIND_CODE);

  /** A canvas of its own on a connection of its own, to a copy of the shipped `northwind.duckdb`. The canvas, the connection and the copy go again. */
  async function onSampleCopy(name: string, connection: string, build: (connectionCode: string) => Promise<void>): Promise<void> {
    const connectionCode = toConnectionCode(connection, 'duckdb');
    await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(new FluentTester(electronPage!), connection, 'duckdb');
    // This is what makes the copy, and points the connection at it. It also changes the connection's label, not its code.
    await ConnectionsTestHelper.readUpdateAndAssertDatabaseConnection(new FluentTester(electronPage!), connection, 'duckdb');
    try {
      await withFreshCanvas(page, name, () => build(connectionCode), connectionCode);
    } finally {
      await ConnectionsTestHelper.deleteAndAssertDatabaseConnection(new FluentTester(electronPage!), `${connectionCode}\\.xml`, 'duckdb');
      await new FluentTester(electronPage!).deleteFolder(`${process.env.PORTABLE_EXECUTABLE_DIR}/db/sample-northwind-duckdb-test`);
    }
  }

  test.beforeEach(() => test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS));

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const app = beforeAfterAll as any;
    electronPage = process.env.TEST_ENV === 'electron' ? await app.firstWindow() : app.context.pages()[0];
    // This page is the worker's, opened without signing in; on the Server it still shows the login form.
    await Helpers.signInIfLoginFormIsShown(electronPage!);

    // Many of this file's truths are counts and months of the cube demo data as it was frozen (the first month a deal closed, the 425 deals closed
    // by a date): load it on that day.
    await reseedCubeDemoData(adminFetch, SERVER_URL);

    const connections: Array<{ fileName: string }> = await (await adminFetch(`${SERVER_URL}/api/connections?type=database`)).json();
    if (!connections.some((connection) => connection.fileName === `${NORTHWIND_CODE}.xml`)) {
      await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(new FluentTester(electronPage!), NORTHWIND, 'sqlite');
    }
    await SelfServicePortalsTestHelper.startApp(new FluentTester(electronPage).gotoApps(), AGORA_APP_ID);
    const result = await SelfServicePortalsTestHelper.createExternalBrowser();
    externalBrowser = result.browser;
    await Helpers.signInBrowserContext(result.context);
    await SelfServicePortalsTestHelper.waitForServerReady(result.page, AGORA_BASE_URL);
    page = result.page;
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    if (externalBrowser) await externalBrowser.close();
    if (electronPage) await SelfServicePortalsTestHelper.stopApp(new FluentTester(electronPage).gotoApps(), AGORA_APP_ID);
  });

  // ── D1 — Sales Executive Overview  (Audience: VP of Sales / CEO) ───────────
  test('D1 — Sales Executive Overview', async () => {
    await onNorthwind('D1 — Sales Executive Overview', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'settings', settings: { currency: 'USD' } },
        { kind: 'addElement', element: 'text', key: 'header', text: '## Sales Executive Overview\n\nTotal revenue · Orders placed · Unique customers · Monthly freight trend · Geographic reach.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
        { kind: 'visualQuery', query: { computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }] } },
        { kind: 'look', at: 'finetune', sees: ['SUM(', '"UnitPrice"', '"Quantity"', 'FROM "Order Details"'] },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'orders', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 4, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'customers', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT DISTINCT', field: 'CustomerID' }] } },
        { kind: 'place', grid: { x: 8, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'freight by month', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: [{ column: 'OrderDate', by: 'month' }] } },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 4 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 8, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'freight by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['ShipCountry'] } },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 5 } },
      ]);

      await dashboard.open({ value: 3, trend: 1, map: 1 });
      const [[{ revenue_sum: revenue }], [{ count: orders }], [{ 'CustomerID_count distinct': customers }]] =
        [await dashboard.rowsOf('revenue'), await dashboard.rowsOf('orders'), await dashboard.rowsOf('customers')];
      expect(Number(revenue), 'revenue over all order lines').toBeGreaterThan(0);
      expect(Number(customers)).toBeGreaterThan(0);
      expect(Number(orders), 'a customer orders more than once on average').toBeGreaterThan(Number(customers));
    });
  });

  // ── D2 — Product Performance Dashboard  (Audience: Product Manager) ────────
  test('D2 — Product Performance Dashboard', async () => {
    await onNorthwind('D2 — Product Performance Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Product Performance\n\nRevenue by category · Top products · Inventory reorder alerts.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'products', table: 'Products' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'discontinued', table: 'Products' },
        { kind: 'visualQuery', query: { filters: [{ column: 'Discontinued', operator: 'equals', value: 'true' }], summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Discontinued products' } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        // The lines of the orders have the money. The name of the product is one table further, the category two.
        { kind: 'pickTable', key: 'revenue by category', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['category.CategoryName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },

        { kind: 'pickTable', key: 'top products', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['product.ProductName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }], limit: 10,
          },
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 4 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 8, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'to order again', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            filters: [{ column: 'UnitsInStock', operator: 'less_than', than: 'ReorderLevel' }],
            sort: [{ column: 'UnitsInStock', direction: 'ASC' }],
            columns: ['ProductName', 'UnitsInStock', 'ReorderLevel'],
          },
        },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Products to order again' } },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 2, chart: 2, tabulator: 1 });
      const [{ count: products }] = await dashboard.rowsOf('products');
      expect(products, 'the test data has 20 products').toBe(20);
      const [{ count: discontinued }] = await dashboard.rowsOf('discontinued');
      expect(Number(discontinued)).toBeGreaterThan(0);
      expect(await dashboard.rowsOf('revenue by category'), 'one bar for each of the 8 categories').toHaveLength(8);
      await expectAsInTheData(dashboard, {
        'revenue by category': `SELECT c.CategoryName, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Products p ON p.ProductID = od.ProductID JOIN Categories c ON c.CategoryID = p.CategoryID
GROUP BY c.CategoryName`,
        'top products': `SELECT p.ProductName, SUM(od.UnitPrice * od.Quantity) AS revenue
FROM "Order Details" od JOIN Products p ON p.ProductID = od.ProductID
GROUP BY p.ProductName ORDER BY revenue DESC LIMIT 10`,
      });
      const toOrder = await dashboard.rowsOf('to order again');
      expect(toOrder.length).toBeGreaterThan(0);
      for (const row of toOrder) expect(Number(row.UnitsInStock), `${row.ProductName} is below its reorder level`).toBeLessThan(Number(row.ReorderLevel));
    });
  });

  // ── D3 — Employee Sales Performance  (Audience: HR Director / Sales Manager) ──
  test('D3 — Employee Sales Performance', async () => {
    await onNorthwind('D3 — Employee Sales Performance', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Employee Sales Performance\n\nHeadcount · Freight by employee · Monthly freight trend · Employee geography · Directory.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'employees', table: 'Employees' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        // An order only has the number of its employee: the name is a column of the linked table.
        { kind: 'pickTable', key: 'freight by employee', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['employee.LastName'], sort: [{ column: 'Freight_sum', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 4, y: 2, w: 8, h: 5 } },

        { kind: 'pickTable', key: 'freight by month', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: [{ column: 'OrderDate', by: 'month' }] } },
        { kind: 'look', at: 'finetune', sees: ['SUM(', '"Freight"', 'FROM "Orders"', 'GROUP BY'] },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'employees by country', table: 'Employees' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['Country'] } },
        { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 12, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'directory', table: 'Employees' },
        { kind: 'visualQuery', query: { sort: [{ column: 'LastName', direction: 'ASC' }], columns: ['LastName', 'FirstName', 'Title', 'Country'] } },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Directory' } },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, chart: 1, trend: 1, map: 1, tabulator: 1 });
      const [{ count: employees }] = await dashboard.rowsOf('employees');
      expect(employees, 'the test data has 3 employees (NorthwindDataGenerator.createEmployees)').toBe(3);
      await expectAsInTheData(dashboard, { 'freight by employee': 'SELECT e.LastName, SUM(o.Freight) FROM Orders o JOIN Employees e ON e.EmployeeID = o.EmployeeID GROUP BY e.LastName' });
      const directory = await dashboard.rowsOf('directory');
      expect(directory, 'the directory names each of them').toHaveLength(3);
      for (const row of directory) {
        for (const column of ['LastName', 'FirstName', 'Title', 'Country']) expect(row[column], column).toBeTruthy();
      }
    });
  });

  // ── D4 — Customer Analytics Dashboard  (Audience: Marketing Manager / CRM Lead) ──
  test('D4 — Customer Analytics Dashboard', async () => {
    await onNorthwind('D4 — Customer Analytics Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Customer Analytics\n\nTotal customers · Top 10 by revenue · Top 10 by orders · Customer geography · Freight flow.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'customers', table: 'Customers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        // The lines of an order have the money, the customer has the name: from one to the other goes by the order.
        { kind: 'pickTable', key: 'top 10 by revenue', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['customer.CompanyName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }], limit: 10,
          },
        },
        { kind: 'place', grid: { x: 4, y: 2, w: 8, h: 5 } },

        { kind: 'pickTable', key: 'top 10 by orders', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['CustomerID'], sort: [{ column: 'count', direction: 'DESC' }], limit: 10 },
        },
        { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'customers by country', table: 'Customers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['Country'] } },
        { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 12, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'freight flow', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['CustomerID', 'ShipCountry'],
            sort: [{ column: 'Freight_sum', direction: 'DESC' }], limit: 50,
          },
        },
        { kind: 'visualizeAs', widget: 'sankey' },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 5 } },
      ]);

      await dashboard.open({ value: 1, chart: 2, map: 1, sankey: 1 });
      const [{ count: customers }] = await dashboard.rowsOf('customers');
      expect(Number(customers)).toBeGreaterThan(0);
      const best = await dashboard.rowsOf('top 10 by revenue');
      expect(best).toHaveLength(10);
      for (const [i, row] of best.slice(1).entries()) expect(Number(row.revenue_sum), 'the best one first').toBeLessThanOrEqual(Number(best[i].revenue_sum));
      await expectAsInTheData(dashboard, {
        'top 10 by revenue': `SELECT c.CompanyName, SUM(od.UnitPrice * od.Quantity) AS revenue
FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID JOIN Customers c ON c.CustomerID = o.CustomerID
GROUP BY c.CompanyName ORDER BY revenue DESC LIMIT 10`,
      });
      const often = await dashboard.rowsOf('top 10 by orders');
      expect(often).toHaveLength(10);
      expect(Number(often[0].count), 'the one with the most orders comes first').toBeGreaterThanOrEqual(Number(often[9].count));
    });
  });

  // ── D5 — Supply Chain & Inventory Dashboard  (Audience: Supply Chain Manager) ──
  test('D5 — Supply Chain & Inventory Dashboard', async () => {
    await onNorthwind('D5 — Supply Chain & Inventory Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Supply Chain & Inventory\n\nTotal suppliers · Products at reorder threshold · Supply concentration · Supplier geography · Reorder alerts.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'suppliers', table: 'Suppliers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'at the threshold', table: 'Products' },
        { kind: 'visualQuery', query: { filters: [{ column: 'UnitsInStock', operator: 'less_or_equal', than: 'ReorderLevel' }], summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'look', at: 'finetune', sees: ['"UnitsInStock" <= "ReorderLevel"'] },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Products at their reorder threshold' } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        // A product only has the number of its supplier: the name is a column of the linked table.
        { kind: 'pickTable', key: 'products by supplier', table: 'Products' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['supplier.CompanyName'], sort: [{ column: 'count', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'suppliers by country', table: 'Suppliers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['Country'] } },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'reorder alerts', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            filters: [{ column: 'UnitsInStock', operator: 'less_or_equal', than: 'ReorderLevel' }],
            sort: [{ column: 'UnitsInStock', direction: 'ASC' }],
            columns: ['ProductName', 'UnitsInStock', 'ReorderLevel'],
          },
        },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Reorder alerts' } },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 2, chart: 1, map: 1, tabulator: 1 });
      const [{ count: suppliers }] = await dashboard.rowsOf('suppliers');
      expect(Number(suppliers)).toBeGreaterThan(0);
      await expectAsInTheData(dashboard, {
        'products by supplier': 'SELECT s.CompanyName, COUNT(*) FROM Products p JOIN Suppliers s ON s.SupplierID = p.SupplierID GROUP BY s.CompanyName',
      });
      const alerts = await dashboard.rowsOf('reorder alerts');
      expect(alerts.length).toBeGreaterThan(0);
      for (const row of alerts) expect(Number(row.UnitsInStock), `${row.ProductName} is at its reorder level or below`).toBeLessThanOrEqual(Number(row.ReorderLevel));
      const [{ count: atTheThreshold }] = await dashboard.rowsOf('at the threshold');
      expect(atTheThreshold, 'the number over the table counts its rows').toBe(alerts.length);
    });
  });

  // ── D6 — Shipping & Logistics Dashboard  (Audience: Logistics Manager) ─────
  // One filter, the carrier, with a list of its own. Every widget follows it: another carrier is another dashboard (volume, quality,
  // efficiency, reach), and no widget is left behind.
  test('D6 — Shipping & Logistics Dashboard', async () => {
    await onNorthwind('D6 — Shipping & Logistics Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        // The three carriers of the test data (NorthwindDataGenerator.createShippers).
        { kind: 'filters', filters: [{ label: 'Carrier', id: 'shipper', choices: 'Speedy Express, United Package, Federal Shipping', startsWith: 'Speedy Express' }] },

        {
          kind: 'addElement', element: 'text', key: 'header',
          text: '## Shipping & Logistics Dashboard\n\nPick a carrier above to see their **freight cost**, **on-time rate**, **monthly volume**, **efficiency trend**, and **geographic reach** across 18 months of Northwind orders.',
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // The number of the carrier is called `ShipVia`, which says nothing of the carriers: here SQL says how the two tables go together, in every widget.
        { kind: 'startQuery', key: 'freight' },
        {
          kind: 'sql',
          sql: `SELECT SUM(o.Freight) AS total_freight
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE s.CompanyName = \${shipper}`,
        },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        // An order that has not left yet is neither on time nor late.
        { kind: 'startQuery', key: 'on time' },
        {
          kind: 'sql',
          sql: `SELECT ROUND(100.0 * SUM(CASE WHEN o.ShippedDate <= o.RequiredDate THEN 1 ELSE 0 END) / COUNT(*), 1) AS on_time_pct
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE o.ShippedDate IS NOT NULL
  AND s.CompanyName = \${shipper}`,
        },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 1 } },

        { kind: 'startQuery', key: 'shipments by month' },
        {
          kind: 'sql',
          sql: `SELECT STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS month, COUNT(*) AS shipments
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE s.CompanyName = \${shipper}
GROUP BY month
ORDER BY month`,
        },
        { kind: 'place', grid: { x: 0, y: 5, w: 6, h: 4 } },

        { kind: 'startQuery', key: 'average freight by month' },
        {
          kind: 'sql',
          sql: `SELECT STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS order_month, AVG(o.Freight) AS avg_freight
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE s.CompanyName = \${shipper}
GROUP BY order_month
ORDER BY order_month`,
        },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 6, y: 5, w: 6, h: 4 } },

        { kind: 'addElement', element: 'text', key: 'label', text: '### Shipments by country' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'startQuery', key: 'shipments by country' },
        {
          kind: 'sql',
          sql: `SELECT o.ShipCountry, COUNT(*) AS shipments
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE s.CompanyName = \${shipper}
GROUP BY o.ShipCountry
ORDER BY shipments DESC`,
        },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 5 } },
      ]);

      await dashboard.open({ value: 2, chart: 1, trend: 1, map: 1 });
      const totals: number[] = [];
      for (const shipper of ['Speedy Express', 'United Package', 'Federal Shipping']) {
        const [{ total_freight: freight }] = await dashboard.rowsOf('freight', { shipper });
        expect(Number(freight), shipper).toBeGreaterThan(0);
        totals.push(Number(freight));
      }
      expect(new Set(totals).size, 'each carrier has a total of its own').toBe(3);
    });
  });

  // ── D7 — Revenue Deep Dive Dashboard  (Audience: CFO / Finance Analyst) ────
  test('D7 — Revenue Deep Dive Dashboard', async () => {
    await onNorthwind('D7 — Revenue Deep Dive Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Revenue Deep Dive\n\nTotal revenue · Average order value · Category breakdown · Quarterly trend · Geographic distribution.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
        { kind: 'visualQuery', query: { computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }] } },
        { kind: 'look', at: 'finetune', sees: ['SUM(', '"UnitPrice"', '"Quantity"'] },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        // The average of the orders, and an order is itself a sum of its lines: SQL adds up first and takes the average then.
        { kind: 'startQuery', key: 'average order' },
        {
          kind: 'sql',
          sql: `SELECT AVG(order_total) AS avg_order_value
FROM (SELECT SUM(UnitPrice * Quantity) AS order_total FROM "Order Details" GROUP BY OrderID)`,
        },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        // The lines have the money, other tables the category, the day, the country and the employee.
        { kind: 'pickTable', key: 'revenue by category', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['category.CategoryName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'revenue by quarter', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: [{ column: 'order.OrderDate', by: 'quarter' }],
          },
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'revenue by month', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: [{ column: 'order.OrderDate', by: 'month' }],
          },
        },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 0, y: 9, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'revenue by country', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['order.ShipCountry'], sort: [{ column: 'revenue_sum', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 6, y: 9, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 14, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'employees by category', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['employee.LastName', 'category.CategoryName'],
          },
        },
        { kind: 'visualizeAs', widget: 'pivot' },
        { kind: 'place', grid: { x: 0, y: 15, w: 12, h: 6 } },
      ]);

      await dashboard.open({ value: 2, chart: 3, trend: 1, pivot: 1 });
      const [[{ revenue_sum: revenue }], [{ avg_order_value: average }]] = [await dashboard.rowsOf('revenue'), await dashboard.rowsOf('average order')];
      expect(Number(average)).toBeGreaterThan(0);
      expect(Number(revenue), 'all the orders together are more than one of them').toBeGreaterThan(Number(average));

      const categories = await dashboard.rowsOf('revenue by category');
      expect(categories, 'one bar for each of the 8 categories').toHaveLength(8);
      for (const row of categories) {
        expect(row.CategoryName).toBeTruthy();
        expect(Number(row.revenue_sum), String(row.CategoryName)).toBeGreaterThan(0);
      }
      await expectAsInTheData(dashboard, {
        'revenue by category': `SELECT c.CategoryName, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Products p ON p.ProductID = od.ProductID JOIN Categories c ON c.CategoryID = p.CategoryID
GROUP BY c.CategoryName`,
        'revenue by month': `SELECT STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS order_month, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID
GROUP BY order_month`,
        'revenue by country': 'SELECT o.ShipCountry, SUM(od.UnitPrice * od.Quantity) FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID GROUP BY o.ShipCountry',
        'employees by category': `SELECT e.LastName, c.CategoryName, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID JOIN Employees e ON e.EmployeeID = o.EmployeeID
JOIN Products p ON p.ProductID = od.ProductID JOIN Categories c ON c.CategoryID = p.CategoryID
GROUP BY e.LastName, c.CategoryName`,
      });

      // The orders span 1996 to 1998, or as many quarters as the test data has: each keeps its year.
      const quarters = await dashboard.rowsOf('revenue by quarter');
      expect(quarters.length).toBeGreaterThanOrEqual(7);
      expect(quarters.length).toBeLessThanOrEqual(10);
      for (const row of quarters) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-Q[1-4]$/);
        expect(Number(row.revenue_sum), String(row.OrderDate)).toBeGreaterThan(0);
      }
      expect(quarters.reduce((sum, row) => sum + Number(row.revenue_sum), 0), 'the quarters together are all the revenue').toBeCloseTo(Number(revenue), 2);
    });
  });

  // ── D8 — Inventory Management Dashboard  (Audience: Warehouse Manager) ─────
  test('D8 — Inventory Management Dashboard', async () => {
    await onNorthwind('D8 — Inventory Management Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Inventory Management\n\nTotal stock · Reorder alerts · Stock value by category · Price distribution.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'stock', table: 'Products' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'UnitsInStock' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'to order again', table: 'Products' },
        { kind: 'visualQuery', query: { filters: [{ column: 'UnitsInStock', operator: 'less_or_equal', than: 'ReorderLevel' }], summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Products to order again' } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        // The name of a category stands in a table of its own, one link away.
        { kind: 'pickTable', key: 'stock value by category', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'stock_value', left: 'UnitPrice', by: '*', right: 'UnitsInStock' }], summarize: [{ aggregation: 'SUM', field: 'stock_value' }],
            groupBy: ['category.CategoryName'], sort: [{ column: 'stock_value_sum', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'products by price range', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'price_range', formula: `CASE(UnitPrice < 10, 'Under $10', UnitPrice < 25, '$10-$25', UnitPrice < 50, '$25-$50', 'Over $50')` }],
            summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['price_range'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'look', at: 'finetune', sees: ['CASE WHEN', '\'Under $10\'', 'AS "price_range"'] },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'low stock', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            filters: [{ column: 'UnitsInStock', operator: 'less_than', value: '10' }], sort: [{ column: 'UnitsInStock', direction: 'ASC' }],
            columns: ['ProductName', 'UnitsInStock', 'ReorderLevel', 'UnitPrice'],
          },
        },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Fewer than 10 left' } },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 2, chart: 2, tabulator: 1 });
      const [[{ UnitsInStock_sum: stock }], [{ count: toOrder }]] = [await dashboard.rowsOf('stock'), await dashboard.rowsOf('to order again')];
      expect(Number(stock)).toBeGreaterThan(0);
      expect(Number(toOrder)).toBeGreaterThan(0);
      await expectAsInTheData(dashboard, {
        'stock value by category': `SELECT c.CategoryName, SUM(p.UnitPrice * p.UnitsInStock)
FROM Products p JOIN Categories c ON c.CategoryID = p.CategoryID GROUP BY c.CategoryName`,
      });
      const ranges = await dashboard.rowsOf('products by price range');
      expect(ranges.reduce((sum, row) => sum + Number(row.count), 0), 'every product has one price range').toBe(20);
      const low = await dashboard.rowsOf('low stock');
      expect(low.length).toBeGreaterThan(0);
      for (const row of low) expect(Number(row.UnitsInStock), String(row.ProductName)).toBeLessThan(10);
    });
  });

  // ── D9 — Regional Sales Dashboard  (Audience: Regional Sales Manager) ──────
  test('D9 — Regional Sales Dashboard', async () => {
    await onNorthwind('D9 — Regional Sales Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Regional Sales\n\nCountries served · Freight by country · Top shipping cities · Country breakdown.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'countries', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT DISTINCT', field: 'ShipCountry' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Countries served' } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'freight by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['ShipCountry'] } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 6 } },

        { kind: 'pickTable', key: 'top cities', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['ShipCity'], sort: [{ column: 'Freight_sum', direction: 'DESC' }], limit: 10 },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 8, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'country breakdown', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'Freight' }, { aggregation: 'AVG', field: 'Freight' }],
            groupBy: ['ShipCountry'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'look', at: 'finetune', sees: ['COUNT(*)', 'SUM(', 'AVG(', 'GROUP BY "ShipCountry"', 'ORDER BY COUNT(*) DESC'] },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Country breakdown' } },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, map: 1, chart: 1, tabulator: 1 });
      const [{ 'ShipCountry_count distinct': countries }] = await dashboard.rowsOf('countries');
      expect(Number(countries), 'Northwind ships to at least 10 countries').toBeGreaterThanOrEqual(10);
      expect(await dashboard.rowsOf('top cities')).toHaveLength(10);
      const [top] = await dashboard.rowsOf('country breakdown');
      expect(top.ShipCountry).toBeTruthy();
      expect(Number(top.count)).toBeGreaterThan(0);
      expect(Number(top.Freight_sum)).toBeGreaterThan(0);
      expect(Math.abs(Number(top.Freight_avg) - Number(top.Freight_sum) / Number(top.count)), 'the average is the sum over the count, to a dollar').toBeLessThan(1);
    });
  });

  // ── D10 — Order Processing Dashboard  (Audience: Operations Manager) ───────
  // One filter: a day, and everything from that day on.
  test('D10 — Order Processing Dashboard', async () => {
    await onNorthwind('D10 — Order Processing Dashboard', async () => {
      const fromThatDay: VisualFilter[] = [{ column: 'OrderDate', operator: 'greater_or_equal', value: '${startDate}' }];
      const dashboard = await buildDashboard(page, [
        { kind: 'filters', filters: [{ label: 'Orders from', id: 'startDate', asks: 'day', startsWith: '2023-01-01' }] },

        { kind: 'addElement', element: 'text', key: 'header', text: '## Order Processing\n\nOrder volume · Freight costs · Monthly trend · Shipper performance · Recent orders.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'orders', table: 'Orders' },
        { kind: 'visualQuery', query: { filters: fromThatDay, summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'look', at: 'finetune', sees: ['"OrderDate"', '${startDate}'] },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Orders' } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        // The same tile once more, from the same day on: only its number is another one.
        { kind: 'duplicate', key: 'average freight', of: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'AVG', field: 'Freight' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Average freight' } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'orders by month', table: 'Orders' },
        { kind: 'visualQuery', query: { filters: fromThatDay, summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [{ column: 'OrderDate', by: 'month' }] } },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        // The number of the shipper is called `ShipVia`, which says nothing of the shippers: SQL says how the two tables go together.
        { kind: 'startQuery', key: 'orders by shipper' },
        {
          kind: 'sql',
          sql: `SELECT s.CompanyName, COUNT(o.OrderID) AS order_count
FROM Orders o
JOIN Shippers s ON s.ShipperID = o.ShipVia
WHERE STRFTIME('%Y-%m-%d', o.OrderDate / 1000, 'unixepoch') >= \${startDate}
GROUP BY s.CompanyName
ORDER BY order_count DESC`,
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'recent orders', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            filters: fromThatDay, sort: [{ column: 'OrderDate', direction: 'DESC' }], limit: 20,
            columns: ['OrderID', 'CustomerID', 'OrderDate', 'ShipCountry', 'Freight'],
          },
        },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'The last 20 orders' } },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 2, trend: 1, chart: 1, tabulator: 1 });
      const from2024 = await dashboard.rowsOf('orders by month', { startDate: '2024-01-01' });
      expect(from2024.length).toBeGreaterThan(0);
      for (const row of from2024) expect(String(row.OrderDate), 'only months of 2024').toMatch(/^2024-/);
      expect((await dashboard.rowsOf('orders by month', { startDate: '1990-01-01' })).length, 'a day long ago leaves every month').toBeGreaterThan(1);
      expect(await dashboard.rowsOf('orders by month', { startDate: '2030-01-01' }), 'nothing was ordered after a day to come').toHaveLength(0);
      const recent = await dashboard.rowsOf('recent orders', { startDate: '1990-01-01' });
      expect(recent).toHaveLength(20);
    });
  });

  // ── D11 — Category Analysis Dashboard  (Audience: Category Manager) ────────
  // One filter, made from a column: its choices are the categories the database has.
  test('D11 — Category Analysis Dashboard', async () => {
    await onNorthwind('D11 — Category Analysis Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'filters', filters: [{ label: 'Category', column: 'Categories.CategoryName', id: 'category', startsWith: 'Beverages' }] },

        { kind: 'addElement', element: 'text', key: 'header', text: '## Category Analysis\n\nProduct count · Stock by product · Revenue per product · Unit prices.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // A product only has the number of its category, the filter asks for its name: every widget follows it by itself, over the link.
        { kind: 'pickTable', key: 'products', table: 'Products' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "Categories"', '= ${category}'] },
        { kind: 'place', grid: { x: 0, y: 2, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'stock', table: 'Products' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'SUM', field: 'UnitsInStock' }], groupBy: ['ProductName'], sort: [{ column: 'UnitsInStock_sum', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 4, h: 5 } },

        { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['product.ProductName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 4, y: 4, w: 4, h: 5 } },

        { kind: 'pickTable', key: 'prices', table: 'Products' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'AVG', field: 'UnitPrice' }], groupBy: ['ProductName'], sort: [{ column: 'UnitPrice_avg', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 8, y: 4, w: 4, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'product detail', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            sort: [{ column: 'ProductName', direction: 'ASC' }],
            columns: ['ProductName', 'category.CategoryName', 'UnitPrice', 'UnitsInStock', 'ReorderLevel'],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, chart: 3, tabulator: 1 });
      const products: string[][] = [];
      for (const category of ['Beverages', 'Dairy Products']) {
        const rows = await dashboard.rowsOf('product detail', { category });
        expect(rows.length, category).toBeGreaterThan(0);
        for (const row of rows) expect(row.CategoryName).toBe(category);
        products.push(rows.map((row) => String(row.ProductName)));
        // The number, the charts and the table are of this category, each of them.
        const [{ count }] = await dashboard.rowsOf('products', { category });
        expect(count, `${category}: the number over the table counts its rows`).toBe(rows.length);
        const ofCategory = `JOIN Categories c ON c.CategoryID = p.CategoryID WHERE c.CategoryName = '${category}'`;
        await expectAsInTheData(dashboard, {
          stock: `SELECT p.ProductName, p.UnitsInStock FROM Products p ${ofCategory}`,
          revenue: `SELECT p.ProductName, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Products p ON p.ProductID = od.ProductID ${ofCategory} GROUP BY p.ProductName`,
          prices: `SELECT p.ProductName, p.UnitPrice FROM Products p ${ofCategory}`,
        }, { category });
      }
      const [beverages, dairy] = products;
      expect(dairy.filter((name) => beverages.includes(name)), 'no product is in both categories').toEqual([]);
    });
  });

  // ── D12 — Customer Lifetime Value Dashboard  (Audience: Marketing Director) ──
  // One filter: how many customers the ranking shows.
  test('D12 — Customer Lifetime Value Dashboard', async () => {
    await onNorthwind('D12 — Customer Lifetime Value Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'filters', filters: [{ label: 'Show top', id: 'topN', choices: '5, 10, 25', startsWith: '10' }] },

        { kind: 'addElement', element: 'text', key: 'header', text: '## Customer Lifetime Value\n\nAverage customer value · Top customers by revenue · Top customers by orders · Revenue by country.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // What a customer has bought is itself a sum over the orders: SQL adds up first and takes the average then.
        { kind: 'startQuery', key: 'average customer' },
        {
          kind: 'sql',
          sql: `SELECT AVG(total) AS avg_customer_value
FROM (SELECT SUM(od.UnitPrice * od.Quantity) AS total
      FROM "Order Details" od
      JOIN Orders o ON o.OrderID = od.OrderID
      GROUP BY o.CustomerID)`,
        },
        { kind: 'place', grid: { x: 0, y: 2, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'top by revenue', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['customer.CompanyName'], sort: [{ column: 'revenue_sum', direction: 'DESC' }], limit: '${topN}',
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 4, h: 5 } },

        { kind: 'pickTable', key: 'top by orders', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['CustomerID'], sort: [{ column: 'count', direction: 'DESC' }], limit: '${topN}' },
        },
        { kind: 'look', at: 'finetune', sees: ['ORDER BY COUNT(*) DESC', 'LIMIT ${topN}'] },
        { kind: 'place', grid: { x: 4, y: 4, w: 4, h: 5 } },

        { kind: 'pickTable', key: 'revenue by country', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: ['customer.Country'], sort: [{ column: 'revenue_sum', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 8, y: 4, w: 4, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'ranking', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'Freight' }, { aggregation: 'MAX', field: 'OrderDate' }],
            groupBy: ['CustomerID', 'customer.CompanyName'], sort: [{ column: 'count', direction: 'DESC' }], limit: '${topN}',
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, chart: 3, tabulator: 1 });
      for (const topN of [5, 10, 25]) {
        const ranking = await dashboard.rowsOf('ranking', { topN });
        expect(ranking, `the top ${topN}`).toHaveLength(topN);
        expect(Number(ranking[0].count), 'the one with the most orders comes first').toBeGreaterThanOrEqual(Number(ranking[1].count));
        await expectAsInTheData(dashboard, {
          'top by revenue': `SELECT c.CompanyName, SUM(od.UnitPrice * od.Quantity) AS revenue
FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID JOIN Customers c ON c.CustomerID = o.CustomerID
GROUP BY c.CompanyName ORDER BY revenue DESC LIMIT ${topN}`,
        }, { topN });
        expect(await dashboard.rowsOf('top by orders', { topN }), `the top ${topN} of the chart`).toHaveLength(topN);
      }
      await expectAsInTheData(dashboard, {
        'revenue by country': `SELECT c.Country, SUM(od.UnitPrice * od.Quantity)
FROM "Order Details" od JOIN Orders o ON o.OrderID = od.OrderID JOIN Customers c ON c.CustomerID = o.CustomerID GROUP BY c.Country`,
      });
    });
  });

  // ── D13 — Employee Comparison Dashboard  (Audience: Sales Team Lead) ───────
  test('D13 — Employee Comparison Dashboard', async () => {
    await onNorthwind('D13 — Employee Comparison Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Employee Sales Performance\n\nTop performer freight · Employee freight totals · Monthly trend · Employee geography.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // The best of the team and how far ahead of the next one: a script compares two rows of one answer.
        { kind: 'startQuery', key: 'top performer' },
        {
          kind: 'script',
          script: `def team = ctx.dbSql.rows('SELECT EmployeeID, SUM(Freight) AS freight FROM Orders GROUP BY EmployeeID ORDER BY freight DESC')
return [[top_performer_freight: team[0].freight, ahead_of_the_next: team[0].freight - team[1].freight]]`,
        },
        { kind: 'look', at: 'visual', sees: ['Data comes from a custom script'] },
        { kind: 'visualizeAs', widget: 'value' },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        // An order only has the number of its employee: the name is a column of the linked table.
        { kind: 'pickTable', key: 'freight by employee', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['employee.LastName'], sort: [{ column: 'Freight_sum', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 4, y: 2, w: 8, h: 5 } },

        { kind: 'pickTable', key: 'freight by month', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: [{ column: 'OrderDate', by: 'month' }] } },
        { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'employees by country', table: 'Employees' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['Country'] } },
        { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 12, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'performance', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'Freight' }, { aggregation: 'AVG', field: 'Freight' }],
            groupBy: ['employee.LastName', 'employee.FirstName'], sort: [{ column: 'Freight_sum', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Performance' } },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, chart: 2, tabulator: 1, map: 1 });
      const byEmployee = await dashboard.rowsOf('freight by employee');
      expect(byEmployee, 'the test data has 3 employees').toHaveLength(3);
      for (const row of byEmployee) {
        expect(row.EmployeeLastName).toBeTruthy();
        expect(Number(row.Freight_sum), String(row.EmployeeLastName)).toBeGreaterThan(0);
      }
      expect(Number(byEmployee[0].Freight_sum), 'the best one comes first').toBeGreaterThanOrEqual(Number(byEmployee[1].Freight_sum));
      await expectAsInTheData(dashboard, { 'freight by employee': 'SELECT e.LastName, SUM(o.Freight) FROM Orders o JOIN Employees e ON e.EmployeeID = o.EmployeeID GROUP BY e.LastName' });

      const [best] = await dashboard.rowsOf('top performer');
      expect(Number(best.top_performer_freight), 'the script finds the same best one').toBeCloseTo(Number(byEmployee[0].Freight_sum), 2);
      expect(Number(best.ahead_of_the_next)).toBeCloseTo(Number(byEmployee[0].Freight_sum) - Number(byEmployee[1].Freight_sum), 2);

      // 18 months of orders (createBulkDashboardOrders).
      const months = await dashboard.rowsOf('freight by month');
      expect(months.length).toBeGreaterThan(5);
      for (const row of months) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-\d{2}$/);
        expect(Number(row.Freight_sum), String(row.OrderDate)).toBeGreaterThan(0);
      }

      const countries = await dashboard.rowsOf('employees by country');
      expect(countries, 'all three work in one country').toHaveLength(1);
      expect(countries[0]).toMatchObject({ Country: 'USA', count: 3 });

      const performance = await dashboard.rowsOf('performance');
      expect(performance).toHaveLength(3);
      expect(Number(performance[0].Freight_sum)).toBeGreaterThanOrEqual(Number(performance[1].Freight_sum));
      for (const row of performance) {
        expect(row.EmployeeLastName).toBeTruthy();
        expect(row.EmployeeFirstName).toBeTruthy();
        expect(Number(row.count), String(row.EmployeeLastName)).toBeGreaterThan(0);
        expect(Number(row.Freight_sum), String(row.EmployeeLastName)).toBeGreaterThan(0);
      }
    });
  });

  // ── D14 — Financial Summary Dashboard  (Audience: CFO) ─────────────────────
  // Two filters: the first and the last day of what is looked at.
  test('D14 — Financial Summary Dashboard', async () => {
    await onNorthwind('D14 — Financial Summary Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        {
          kind: 'filters',
          filters: [
            { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '2023-01-01' },
            { label: 'To', id: 'dateTo', asks: 'day', startsWith: '2023-12-31' },
          ],
        },

        { kind: 'addElement', element: 'text', key: 'header', text: '## Financial Summary\n\nRevenue · Freight · Average order value · Monthly trend · Quarterly breakdown.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // The lines have the money, the orders the day: the condition stands on the linked table.
        { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            filters: [{ column: 'order.OrderDate', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'freight', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'OrderDate', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' }], summarize: [{ aggregation: 'SUM', field: 'Freight' }] },
        },
        { kind: 'look', at: 'finetune', sees: ['${dateFrom}', '${dateTo'] },
        { kind: 'place', grid: { x: 4, y: 2, w: 4, h: 2 } },

        { kind: 'startQuery', key: 'average order' },
        {
          kind: 'sql',
          sql: `SELECT AVG(order_total) AS avg_order_value
FROM (SELECT SUM(od.UnitPrice * od.Quantity) AS order_total
      FROM "Order Details" od
      JOIN Orders o ON o.OrderID = od.OrderID
      WHERE STRFTIME('%Y-%m-%d', o.OrderDate / 1000, 'unixepoch') >= \${dateFrom}
        AND STRFTIME('%Y-%m-%d', o.OrderDate / 1000, 'unixepoch') <= \${dateTo}
      GROUP BY od.OrderID)`,
        },
        { kind: 'place', grid: { x: 8, y: 2, w: 4, h: 2 } },

        { kind: 'startQuery', key: 'by month' },
        {
          kind: 'sql',
          // The lines are added up first: joined line by line, the freight of an order would count once for each of them.
          sql: `SELECT STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS order_month, SUM(l.revenue) AS revenue, SUM(o.Freight) AS freight
FROM Orders o
JOIN (SELECT OrderID, SUM(UnitPrice * Quantity) AS revenue FROM "Order Details" GROUP BY OrderID) l ON l.OrderID = o.OrderID
WHERE STRFTIME('%Y-%m-%d', o.OrderDate / 1000, 'unixepoch') >= \${dateFrom}
  AND STRFTIME('%Y-%m-%d', o.OrderDate / 1000, 'unixepoch') <= \${dateTo}
GROUP BY order_month
ORDER BY order_month`,
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'by quarter', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            filters: [{ column: 'order.OrderDate', operator: 'between', value: '${dateFrom}', valueTo: '${dateTo}' }],
            groupBy: [{ column: 'order.OrderDate', by: 'quarter' }],
          },
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },
      ]);

      await dashboard.open({ value: 3, chart: 2 });
      const year2023 = { dateFrom: '2023-01-01', dateTo: '2023-12-31' };
      const [{ revenue_sum: revenue }] = await dashboard.rowsOf('revenue', year2023);
      expect(Number(revenue)).toBeGreaterThan(0);
      const [{ Freight_sum: freight }] = await dashboard.rowsOf('freight', year2023);
      expect(Number(freight)).toBeGreaterThan(0);
      const [{ avg_order_value: average }] = await dashboard.rowsOf('average order', year2023);
      expect(Number(average)).toBeGreaterThan(0);

      const months = await dashboard.rowsOf('by month', year2023);
      expect(months.length).toBeGreaterThan(0);
      for (const row of months) expect(String(row.order_month), 'only months of 2023').toMatch(/^2023-/);
      const ofTheMonths = (column: string) => months.reduce((sum: number, row: Row) => sum + Number(row[column]), 0);
      expect(ofTheMonths('revenue'), 'the months have the revenue of the tile').toBeCloseTo(Number(revenue), 2);
      expect(ofTheMonths('freight'), 'the months have the freight of the tile').toBeCloseTo(Number(freight), 2);
      const quarters = await dashboard.rowsOf('by quarter', year2023);
      expect(quarters.map((row) => row.OrderDate), 'the four quarters of 2023, in their order').toEqual(['2023-Q1', '2023-Q2', '2023-Q3', '2023-Q4']);
      expect(quarters.reduce((sum, row) => sum + Number(row.revenue_sum), 0), 'the quarters have the revenue of the tile').toBeCloseTo(Number(revenue), 2);

      const [none] = await dashboard.rowsOf('revenue', { dateFrom: '2030-01-01', dateTo: '2030-12-31' });
      expect(Number(none.revenue_sum ?? 0), 'nothing was sold in a year to come').toBe(0);
    });
  });

  // ── D15 — Product Catalog Dashboard  (Audience: Catalog Manager) ───────────
  test('D15 — Product Catalog Dashboard', async () => {
    await onNorthwind('D15 — Product Catalog Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Product Catalog\n\nTotal products · Average price · Products by category · Price distribution.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'products', table: 'Products' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'average price', table: 'Products' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'AVG', field: 'UnitPrice' }] } },
        { kind: 'look', at: 'finetune', sees: ['AVG(', '"UnitPrice"', 'FROM "Products"'] },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        // The name of a category stands in a table of its own, one link away.
        { kind: 'pickTable', key: 'products by category', table: 'Products' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['category.CategoryName'], sort: [{ column: 'count', direction: 'DESC' }] },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'products by price range', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'price_range', formula: `CASE(UnitPrice < 10, 'Under $10', UnitPrice < 25, '$10-$25', UnitPrice < 50, '$25-$50', 'Over $50')` }],
            summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['price_range'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        // The table as it is: nothing is asked of it.
        { kind: 'pickTable', key: 'catalog', table: 'Products' },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 5 } },
      ]);

      await dashboard.open({ value: 2, chart: 2, tabulator: 1 });
      const [{ count: products }] = await dashboard.rowsOf('products');
      expect(products, 'the test data has 20 products').toBe(20);
      const [{ UnitPrice_avg: price }] = await dashboard.rowsOf('average price');
      expect(Number(price)).toBeGreaterThan(0);

      const categories = await dashboard.rowsOf('products by category');
      expect(categories, 'one bar for each of the 8 categories').toHaveLength(8);
      for (const row of categories) {
        expect(row.CategoryName).toBeTruthy();
        expect(Number(row.count), String(row.CategoryName)).toBeGreaterThan(0);
      }
      expect(categories.reduce((sum, row) => sum + Number(row.count), 0), 'every product has one category').toBe(20);

      const ranges = await dashboard.rowsOf('products by price range');
      expect(ranges.length).toBeGreaterThanOrEqual(2);
      for (const row of ranges) {
        expect(['Under $10', '$10-$25', '$25-$50', 'Over $50']).toContain(row.price_range);
        expect(Number(row.count), String(row.price_range)).toBeGreaterThan(0);
      }

      const catalog = await dashboard.rowsOf('catalog');
      expect(catalog, 'every product, and no other row').toHaveLength(20);
      expect(catalog[0].ProductName).toBeTruthy();
    });
  });

  // ── D16 — Supplier Performance Dashboard  (Audience: Procurement Manager) ──
  test('D16 — Supplier Performance Dashboard', async () => {
    await onNorthwind('D16 — Supplier Performance Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Supplier Performance\n\nTotal suppliers · Suppliers per country · Average price by supplier · Supplier geography.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'suppliers', table: 'Suppliers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'suppliers per country', table: 'Suppliers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: 'SupplierID' }], groupBy: ['Country'] } },
        { kind: 'look', at: 'finetune', sees: ['COUNT("SupplierID")', 'GROUP BY "Country"'] },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 4, y: 2, w: 8, h: 5 } },

        // A product only has the number of its supplier: the name is a column of the linked table.
        { kind: 'pickTable', key: 'average price by supplier', table: 'Products' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'AVG', field: 'UnitPrice' }], groupBy: ['supplier.CompanyName'], sort: [{ column: 'UnitPrice_avg', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'suppliers on the map', table: 'Suppliers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['Country'] } },
        { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 12, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'directory', table: 'Suppliers' },
        {
          kind: 'visualQuery',
          query: {
            sort: [{ column: 'Country', direction: 'ASC' }, { column: 'CompanyName', direction: 'ASC' }],
            columns: ['CompanyName', 'ContactName', 'Country', 'Phone'],
          },
        },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Supplier directory' } },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, chart: 2, map: 1, tabulator: 1 });
      const [{ count: suppliers }] = await dashboard.rowsOf('suppliers');
      expect(suppliers, 'the test data has 6 suppliers').toBe(6);

      const perCountry = await dashboard.rowsOf('suppliers per country');
      expect(perCountry, 'they are in 5 countries: UK, USA, Japan, Australia, Italy').toHaveLength(5);
      for (const row of perCountry) {
        expect(row.Country).toBeTruthy();
        expect(Number(row.SupplierID_count), String(row.Country)).toBeGreaterThan(0);
      }

      const prices = await dashboard.rowsOf('average price by supplier');
      expect(prices, 'one bar for each supplier').toHaveLength(6);
      await expectAsInTheData(dashboard, {
        'average price by supplier': 'SELECT s.CompanyName, AVG(p.UnitPrice) FROM Products p JOIN Suppliers s ON s.SupplierID = p.SupplierID GROUP BY s.CompanyName',
      });

      const onTheMap = await dashboard.rowsOf('suppliers on the map');
      expect(onTheMap.reduce((sum, row) => sum + Number(row.count), 0), 'every supplier is on the map').toBe(6);

      // Three of the six have no phone: they are in the directory all the same.
      await expectAsInTheData(dashboard, { directory: 'SELECT Country, Phone, ContactName, CompanyName FROM Suppliers' });
    });
  });

  // ── D17 — Time-Based Sales Analysis Dashboard  (Audience: Business Analyst) ──
  // One date, looked at in five ways: the month of the year, the day, the day of the week, the quarter and the month.
  test('D17 — Time-Based Sales Analysis Dashboard', async () => {
    await onNorthwind('D17 — Time-Based Sales Analysis Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Time-Based Sales Analysis\n\nBusiest month · Daily order trend · Orders by day of the week · Quarterly breakdown.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'busiest month', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [{ column: 'OrderDate', by: 'month-of-year' }],
            sort: [{ column: 'count', direction: 'DESC' }], limit: 1,
          },
        },
        { kind: 'visualizeAs', widget: 'value' },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Orders in the busiest month' } },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'orders by day', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [{ column: 'OrderDate', by: 'day' }] } },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 4, y: 2, w: 8, h: 5 } },

        { kind: 'pickTable', key: 'orders by day of the week', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [{ column: 'OrderDate', by: 'day-of-week' }] } },
        { kind: 'look', at: 'finetune', sees: ['%w', 'COUNT(*)', 'GROUP BY'] },
        { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'orders by quarter', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [{ column: 'OrderDate', by: 'quarter' }] } },
        { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 12, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'month by month', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'Freight' }, { aggregation: 'AVG', field: 'Freight' }],
            groupBy: [{ column: 'OrderDate', by: 'month' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Month by month' } },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, trend: 1, chart: 2, tabulator: 1 });
      const busiest = await dashboard.rowsOf('busiest month');
      expect(busiest, 'one month is the busiest').toHaveLength(1);
      expect(Number(busiest[0].count)).toBeGreaterThan(0);
      expect(Number(busiest[0].OrderDate), 'a month of the year').toBeGreaterThanOrEqual(1);
      expect(Number(busiest[0].OrderDate), 'a month of the year').toBeLessThanOrEqual(12);

      const days = await dashboard.rowsOf('orders by day');
      expect(days.length).toBeGreaterThan(0);
      for (const row of days) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(Number(row.count), String(row.OrderDate)).toBeGreaterThan(0);
      }

      const weekdays = await dashboard.rowsOf('orders by day of the week');
      expect(weekdays.length, 'no more than the seven days of a week').toBeLessThanOrEqual(7);
      for (const row of weekdays) expect([0, 1, 2, 3, 4, 5, 6], 'a day of the week, Sunday first').toContain(Number(row.OrderDate));
      expect(weekdays.reduce((sum, row) => sum + Number(row.count), 0), 'every order of the days was made on a day of the week')
        .toBe(days.reduce((sum, row) => sum + Number(row.count), 0));

      const quarters = await dashboard.rowsOf('orders by quarter');
      expect(quarters.length, '18 months are 4 quarters at least').toBeGreaterThanOrEqual(4);
      for (const row of quarters) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-Q[1-4]$/);
        expect(Number(row.count), String(row.OrderDate)).toBeGreaterThan(0);
      }

      const months = await dashboard.rowsOf('month by month');
      expect(months.length).toBeGreaterThan(5);
      for (const row of months) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-\d{2}$/);
        expect(Number(row.count), String(row.OrderDate)).toBeGreaterThan(0);
      }
    });
  });

  // ── D18 — Geographic Sales Dashboard  (Audience: International Sales Manager) ──
  // One filter made from a column, of which several values can be picked. Every widget on the orders follows it; the number and the map are
  // taken out of it again, for the whole picture.
  test('D18 — Geographic Sales Dashboard', async () => {
    await onNorthwind('D18 — Geographic Sales Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'filters', filters: [{ label: 'Countries', column: 'Orders.ShipCountry', id: 'countries', pick: 'several', startsWith: ['Germany', 'France'] }] },

        {
          kind: 'addElement', element: 'text', key: 'header',
          text: '## Geographic Sales\n\nCountries served · Global freight map · Filter by country to compare order volume and freight costs.',
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'countries served', table: 'Orders' },
        { kind: 'visualQuery', query: { without: ['ShipCountry'], summarize: [{ aggregation: 'COUNT DISTINCT', field: 'ShipCountry' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Countries served' } },
        { kind: 'place', grid: { x: 0, y: 2, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'freight on the map', table: 'Orders' },
        { kind: 'visualQuery', query: { without: ['ShipCountry'], summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['ShipCountry'] } },
        { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 6 } },

        { kind: 'pickTable', key: 'orders by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['ShipCountry'], sort: [{ column: 'count', direction: 'DESC' }] } },
        { kind: 'look', at: 'finetune', sees: ['"ShipCountry" IN (${countries})'] },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 0, y: 10, w: 6, h: 4 } },

        { kind: 'pickTable', key: 'average freight by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'AVG', field: 'Freight' }], groupBy: ['ShipCountry'], sort: [{ column: 'Freight_avg', direction: 'DESC' }] } },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 6, y: 10, w: 6, h: 4 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 14, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'country detail', table: 'Orders' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'SUM', field: 'Freight' }, { aggregation: 'AVG', field: 'Freight' }],
            groupBy: ['ShipCountry'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Country by country' } },
        { kind: 'place', grid: { x: 0, y: 15, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 1, map: 1, chart: 2, tabulator: 1 });
      const [{ 'ShipCountry_count distinct': served }] = await dashboard.rowsOf('countries served');
      expect(Number(served)).toBeGreaterThan(1);
      const onTheMap = await dashboard.rowsOf('freight on the map');
      expect(onTheMap, 'the map shows every country, whatever is filtered').toHaveLength(Number(served));
      for (const row of onTheMap) expect(Number(row.Freight_sum), String(row.ShipCountry)).toBeGreaterThan(0);

      // Several values reach the page the way its own filter sends them.
      const both = { countries: 'Germany,France' };
      for (const key of ['orders by country', 'average freight by country', 'country detail']) {
        const rows = await dashboard.rowsOf(key, both);
        expect(rows.map((row) => row.ShipCountry).sort(), `${key}: the two countries that are picked`).toEqual(['France', 'Germany']);
      }
      expect((await dashboard.rowsOf('country detail', { countries: 'Germany' })).map((row) => row.ShipCountry)).toEqual(['Germany']);
      expect(await dashboard.rowsOf('country detail', { countries: 'Atlantis' }), 'a country nobody ships to has no rows').toHaveLength(0);
    });
  });

  // ── D19 — Discount Analysis Dashboard  (Audience: Pricing Manager) ─────────
  // One filter, a number: the detail shows the lines with a higher discount.
  test('D19 — Discount Analysis Dashboard', async () => {
    await onNorthwind('D19 — Discount Analysis Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        // The discounts of the test data are 0, 0.05 and 0.10 (NorthwindDataGenerator): over 0.04 is every line that has one.
        { kind: 'filters', filters: [{ label: 'Min Discount', id: 'minDiscount', asks: 'number', startsWith: 0.04 }] },

        {
          kind: 'addElement', element: 'text', key: 'header',
          text: '## Discount Analysis\n\nTotal discount impact · Average discount rate · Discount distribution · Monthly trend · Filterable high-discount detail.',
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'given away', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: { computed: [{ name: 'discount_amount', formula: 'Discount * UnitPrice * Quantity' }], summarize: [{ aggregation: 'SUM', field: 'discount_amount' }] },
        },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'average discount', table: 'Order Details' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'AVG', field: 'Discount' }] } },
        { kind: 'displayConfig', widget: 'value', config: { decimals: 1 } },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'lines by discount', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'discount_bucket', formula: `CASE(Discount = 0, 'No Discount', Discount <= 0.05, '1-5%', Discount <= 0.10, '6-10%', Discount <= 0.15, '11-15%', 'Over 15%')` }],
            summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['discount_bucket'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        // The lines have the discount, the orders the day: the month is one of the linked table.
        { kind: 'pickTable', key: 'discount by month', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'discount_amount', formula: 'Discount * UnitPrice * Quantity' }], summarize: [{ aggregation: 'SUM', field: 'discount_amount' }],
            groupBy: [{ column: 'order.OrderDate', by: 'month' }],
          },
        },
        { kind: 'visualizeAs', widget: 'trend' },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickTable', key: 'high discounts', table: 'Order Details' },
        { kind: 'visualQuery', query: { filters: [{ column: 'Discount', operator: 'greater_than', value: '${minDiscount}' }] } },
        { kind: 'look', at: 'finetune', sees: ['"Discount" > ${minDiscount}'] },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Lines with a higher discount' } },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 4 } },
      ]);

      await dashboard.open({ value: 2, chart: 1, trend: 1, tabulator: 1 });
      const [{ discount_amount_sum: givenAway }] = await dashboard.rowsOf('given away');
      expect(Number(givenAway)).toBeGreaterThan(0);
      const [{ Discount_avg: average }] = await dashboard.rowsOf('average discount');
      expect(Number(average), 'a rate between 0 and 1').toBeGreaterThan(0);
      expect(Number(average), 'a rate between 0 and 1').toBeLessThan(1);

      const months = await dashboard.rowsOf('discount by month');
      expect(months.length).toBeGreaterThan(0);
      for (const row of months) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-\d{2}$/);
        expect(Number(row.discount_amount_sum), String(row.OrderDate)).toBeGreaterThanOrEqual(0);
      }
      expect(months.reduce((sum, row) => sum + Number(row.discount_amount_sum), 0), 'the months together are all that was given away').toBeCloseTo(Number(givenAway), 2);
      expect((await dashboard.rowsOf('lines by discount')).map((row) => row.discount_bucket), 'many lines have none').toContain('No Discount');

      const over = async (minDiscount: number) => {
        const rows = await dashboard.rowsOf('high discounts', { minDiscount });
        for (const row of rows) expect(Number(row.Discount), `more than ${minDiscount}`).toBeGreaterThan(minDiscount);
        return rows.length;
      };
      const [all, some, few] = [await over(-0.01), await over(0.04), await over(0.09)];
      expect(few, 'a higher limit leaves the lines with 0.10').toBeGreaterThan(0);
      expect(some, 'the lines with 0.05 as well').toBeGreaterThan(few);
      expect(all, 'and a limit under 0 those without a discount too').toBeGreaterThan(some);
    });
  });

  // ── D20 — Northwind Executive KPI Dashboard  (Audience: CEO / Board) ───────
  test('D20 — Northwind Executive KPI Dashboard', async () => {
    await onNorthwind('D20 — Northwind Executive KPI Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'addElement', element: 'text', key: 'header', text: '## Northwind Executive KPIs\n\nTotal revenue · Customers · Orders · Monthly revenue trend · Global freight reach.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
        { kind: 'visualQuery', query: { computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }] } },
        { kind: 'displayConfig', widget: 'value', config: { title: 'Total revenue' } },
        { kind: 'place', grid: { x: 0, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'customers', table: 'Customers' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'place', grid: { x: 4, y: 2, w: 4, h: 2 } },

        { kind: 'pickTable', key: 'orders', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'look', at: 'finetune', sees: ['COUNT(*)', 'FROM "Orders"'] },
        { kind: 'place', grid: { x: 8, y: 2, w: 4, h: 2 } },

        // The lines have the money, the orders the day.
        { kind: 'pickTable', key: 'revenue by month', table: 'Order Details' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
            groupBy: [{ column: 'order.OrderDate', by: 'month' }],
          },
        },
        {
          kind: 'displayConfig', widget: 'chart',
          config: {
            title: 'Monthly Revenue Trend', type: 'area', numbers: [{ field: 'revenue_sum', name: 'Monthly Revenue' }],
            yTitle: 'Revenue ($)',
          },
        },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'freight by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'Freight' }], groupBy: ['ShipCountry'] } },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },
      ]);

      await dashboard.open({ value: 3, chart: 1, map: 1 });
      const [[{ revenue_sum: revenue }], [{ count: customers }], [{ count: orders }]] =
        [await dashboard.rowsOf('revenue'), await dashboard.rowsOf('customers'), await dashboard.rowsOf('orders')];
      expect(Number(revenue)).toBeGreaterThan(0);
      expect(customers, 'the test data has 25 customers').toBe(25);
      expect(orders, 'and 79 orders').toBe(79);

      const months = await dashboard.rowsOf('revenue by month');
      expect(months.length).toBeGreaterThanOrEqual(12);
      for (const row of months) {
        expect(String(row.OrderDate)).toMatch(/^\d{4}-\d{2}$/);
        expect(Number(row.revenue_sum), String(row.OrderDate)).toBeGreaterThan(0);
      }
      expect(months.reduce((sum, row) => sum + Number(row.revenue_sum), 0), 'the months together are the total revenue').toBeCloseTo(Number(revenue), 2);

      const countries = await dashboard.rowsOf('freight by country');
      expect(countries.length).toBeGreaterThan(1);
      for (const row of countries) {
        expect(row.ShipCountry).toBeTruthy();
        expect(Number(row.Freight_sum), String(row.ShipCountry)).toBeGreaterThan(0);
      }
    });
  });

  // ── D21 — The g-dashboard sample, built by hand ────────────────────────────
  // The dashboard that ships with DataPallas (config/samples/g-dashboard): four numbers, a line, a doughnut, a table and a pivot, and a
  // country that filters them all.
  test('D21 — Reconstruct g-dashboard sample', async () => {
    await onNorthwind('D21 — Reconstruct g-dashboard sample', async () => {
      const dashboard = await buildDashboard(page, [
        // Not required: it starts with every country.
        { kind: 'filters', filters: [{ label: 'Country', column: 'Orders.ShipCountry', id: 'country' }] },
        { kind: 'settings', settings: { currency: 'USD' } },

        { kind: 'addElement', element: 'text', key: 'header', text: '# Northwind Sales Dashboard\n\nWholesale distribution — revenue, customers & product performance.' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        // The sample's own SQL, statement by statement, and what the Canvas reads in it. A country nobody has picked drops its line.
        { kind: 'startQuery', key: 'revenue' },
        {
          kind: 'sql',
          sql: `SELECT ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue
FROM Orders o
JOIN "Order Details" od ON od.OrderID = o.OrderID
WHERE o.ShipCountry = \${country}`,
        },
        { kind: 'look', at: 'visual', sees: ['This is what your SQL asks. A change here writes it anew'] },
        { kind: 'place', grid: { x: 0, y: 2, w: 3, h: 2 } },

        { kind: 'pickTable', key: 'orders', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: '*' }] } },
        { kind: 'look', at: 'finetune', sees: ['"ShipCountry" = ${country}'] },
        { kind: 'place', grid: { x: 3, y: 2, w: 3, h: 2 } },

        { kind: 'startQuery', key: 'average order' },
        {
          kind: 'sql',
          sql: `SELECT ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) / COUNT(DISTINCT o.OrderID), 0) AS avgOrderValue
FROM Orders o
JOIN "Order Details" od ON od.OrderID = o.OrderID
WHERE o.ShipCountry = \${country}`,
        },
        { kind: 'place', grid: { x: 6, y: 2, w: 3, h: 2 } },

        { kind: 'pickTable', key: 'customers', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT DISTINCT', field: 'CustomerID' }] } },
        { kind: 'place', grid: { x: 9, y: 2, w: 3, h: 2 } },

        { kind: 'startQuery', key: 'revenue by month' },
        {
          kind: 'sql',
          sql: `SELECT STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS month,
       ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue
FROM Orders o
JOIN "Order Details" od ON od.OrderID = o.OrderID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = \${country}
GROUP BY month
ORDER BY month`,
        },
        { kind: 'displayConfig', widget: 'chart', config: { type: 'area', xTitle: 'Month', yTitle: 'Revenue ($)' } },
        { kind: 'place', grid: { x: 0, y: 4, w: 8, h: 5 } },

        { kind: 'startQuery', key: 'revenue by category' },
        {
          kind: 'sql',
          sql: `SELECT c.CategoryName AS category, ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue
FROM "Order Details" od
JOIN Products p ON p.ProductID = od.ProductID
JOIN Categories c ON c.CategoryID = p.CategoryID
JOIN Orders o ON o.OrderID = od.OrderID
WHERE o.ShipCountry = \${country}
GROUP BY c.CategoryName
ORDER BY revenue DESC`,
        },
        { kind: 'displayConfig', widget: 'chart', config: { type: 'doughnut', legend: 'right' } },
        { kind: 'place', grid: { x: 8, y: 4, w: 4, h: 5 } },

        { kind: 'startQuery', key: 'top customers' },
        {
          kind: 'sql',
          sql: `SELECT cu.CompanyName AS company, cu.Country AS country, cu.ContactName AS contact,
       COUNT(DISTINCT o.OrderID) AS orders,
       ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue
FROM Customers cu
JOIN Orders o ON o.CustomerID = cu.CustomerID
JOIN "Order Details" od ON od.OrderID = o.OrderID
WHERE o.ShipCountry = \${country}
GROUP BY cu.CustomerID, cu.CompanyName, cu.Country, cu.ContactName
ORDER BY revenue DESC
LIMIT 10`,
        },
        // A box to filter by over single columns is said in code.
        {
          kind: 'displayConfig', widget: 'tabulator', config: { title: 'Top customers' },
          code: `tabulator {
  options {
    layout 'fitColumns'
  }
  columns {
    column { label 'Company'; field 'company'; headerFilter 'input'; widthGrow 2 }
    column { label 'Country'; field 'country'; headerFilter 'list' }
    column { label 'Contact'; field 'contact' }
    column { label 'Orders'; field 'orders'; hozAlign 'right'; sorter 'number' }
    column { label 'Revenue'; field 'revenue'; hozAlign 'right'; sorter 'number'; format 'currency' }
  }
}`,
        },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 4 } },

        { kind: 'startQuery', key: 'order explorer' },
        {
          kind: 'sql',
          sql: `SELECT o.ShipCountry AS country, c.CategoryName AS category, STRFTIME('%Y', o.OrderDate / 1000, 'unixepoch') AS year,
       ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue,
       SUM(od.Quantity) AS quantity
FROM Orders o
JOIN "Order Details" od ON od.OrderID = o.OrderID
JOIN Products p ON p.ProductID = od.ProductID
JOIN Categories c ON c.CategoryID = p.CategoryID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = \${country}
GROUP BY o.ShipCountry, c.CategoryName, year
ORDER BY country, category, year`,
        },
        { kind: 'visualizeAs', widget: 'pivot' },
        {
          kind: 'displayConfig', widget: 'pivot',
          config: { title: 'Order explorer', rows: ['country'], cols: ['year'], values: ['revenue'], heat: 'heatmap', rowOrder: 'value_z_to_a' },
        },
        { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 6 } },
      ]);

      await dashboard.open({ value: 4, chart: 2, tabulator: 1, pivot: 1 });
      const ids = {
        revenue: dashboard.componentIds['revenue'], orders: dashboard.componentIds['orders'],
        avgOrderValue: dashboard.componentIds['average order'], customers: dashboard.componentIds['customers'],
        revenueTrend: dashboard.componentIds['revenue by month'], revenueByCategory: dashboard.componentIds['revenue by category'],
        topCustomers: dashboard.componentIds['top customers'], orderExplorer: dashboard.componentIds['order explorer'],
      };
      // With no country, then with one and with another: the numbers, the customers and the rows of the pivot are those of the sample.
      for (const country of [undefined, 'Germany', 'France']) await assertDashboardRendersCorrectly(page, dashboard.reportId, country, ids);
    });
  });

  // ── D22 — The g-pivottable sample, built by hand, and a map with pins ──────
  // The places of the map are in a table the test makes (`geo_locations`), with the latitude and the longitude of each.
  test('D22 — Reconstruct g-pivottable sample + pin map', async () => {
    await setupGeoLocations();
    try {
      await onNorthwind('D22 — Reconstruct g-pivottable sample + pin map', async () => {
        const dashboard = await buildDashboard(page, [
          { kind: 'addElement', element: 'text', key: 'header', text: '## Sales Pivot & Map\n\nTotal revenue · Geographic pin map · Employee × category revenue matrix.' },
          { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

          { kind: 'pickTable', key: 'revenue', table: 'Order Details' },
          { kind: 'visualQuery', query: { computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }] } },
          { kind: 'look', at: 'finetune', sees: ['SUM(', '"UnitPrice"', '"Quantity"'] },
          { kind: 'displayConfig', widget: 'value', config: { title: 'Total revenue' } },
          { kind: 'place', grid: { x: 0, y: 2, w: 12, h: 2 } },

          { kind: 'pickTable', key: 'places', table: 'geo_locations' },
          // The rows of a table are a table first, those with a latitude and a longitude too.
          { kind: 'visualizeAs', widget: 'map' },
          { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 6 } },

          { kind: 'addElement', element: 'divider', key: 'line' },
          { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 1 } },

          // The names of the employees and of the categories stand in tables of their own, each two links away from the lines.
          { kind: 'pickTable', key: 'employees by category', table: 'Order Details' },
          {
            kind: 'visualQuery',
            query: {
              computed: [{ name: 'revenue', left: 'UnitPrice', by: '*', right: 'Quantity' }], summarize: [{ aggregation: 'SUM', field: 'revenue' }],
              groupBy: ['employee.LastName', 'category.CategoryName'],
            },
          },
          { kind: 'visualizeAs', widget: 'pivot' },
          {
            kind: 'displayConfig', widget: 'pivot',
            config: { rows: ['EmployeeLastName'], cols: ['CategoryName'], values: ['revenue_sum'], heat: 'heatmap', colOrder: 'key_a_to_z' },
          },
          { kind: 'place', grid: { x: 0, y: 11, w: 12, h: 6 } },
        ]);

        await dashboard.open({ pivot: 1, map: 1, value: 1 });
        const [{ revenue_sum: revenue }] = await dashboard.rowsOf('revenue');
        expect(Number(revenue)).toBeGreaterThan(0);

        const places = await dashboard.rowsOf('places');
        expect(places.map((row) => row.name).sort(), 'every place of the table is a pin').toEqual(GEO_ROWS.map((row) => row.name).sort());
        for (const row of places) {
          expect(Math.abs(Number(row.lat)), `${row.name}: a latitude`).toBeLessThanOrEqual(90);
          expect(Math.abs(Number(row.lon)), `${row.name}: a longitude`).toBeLessThanOrEqual(180);
        }

        const cells = await dashboard.rowsOf('employees by category');
        expect(cells.map((row) => row.CategoryName)).toContain('Beverages');
        expect(cells.reduce((sum, row) => sum + Number(row.revenue_sum), 0), 'all the cells together are the total revenue').toBeCloseTo(Number(revenue), 2);
      });
    } finally {
      await teardownGeoLocations();
    }
  });

  // ── D23 — Northwind Sales Cube Dashboard  (Audience: VP of Sales) ──────────
  // On the Northwind connection and the cube `northwind-sales` that ship with DataPallas, which are in the lists once "Show samples" is on:
  // no SQL is written, the cube has joined the tables already.
  test('D23 — Northwind Sales Cube Dashboard', async () => {
    await page.goto(DATA_CANVAS_URL);
    await setShowSamples(page, true);
    await withFreshCanvas(page, 'D23 — Northwind Sales Cube Dashboard', async () => {
      const dashboard = await buildDashboard(page, [
        {
          kind: 'addElement', element: 'text', key: 'header',
          text: '## Northwind Sales Cube Dashboard\n\nTotal revenue · Revenue by category · Revenue by country · Employee leaderboard — all sourced from the pre-joined Sales cube (no custom SQL).',
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickCube', key: 'revenue', cubeId: 'northwind-sales' },
        { kind: 'cubeFields', cube: { dimensions: [], measures: ['Revenue'] } },
        { kind: 'place', grid: { x: 0, y: 2, w: 12, h: 2 } },

        { kind: 'pickCube', key: 'revenue by category', cubeId: 'northwind-sales' },
        { kind: 'cubeFields', cube: { dimensions: ['CategoryName'], measures: ['Revenue'] } },
        { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "Categories"', 'GROUP BY'] },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

        { kind: 'pickCube', key: 'revenue by country', cubeId: 'northwind-sales' },
        { kind: 'cubeFields', cube: { dimensions: ['ShipCountry'], measures: ['Revenue'] } },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

        { kind: 'addElement', element: 'divider', key: 'line' },
        { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 1 } },

        { kind: 'pickCube', key: 'employees', cubeId: 'northwind-sales' },
        { kind: 'cubeFields', cube: { dimensions: ['EmployeeName'], measures: ['Revenue', 'OrderCount', 'UniqueCustomers'] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Employee leaderboard' } },
        { kind: 'place', grid: { x: 0, y: 10, w: 12, h: 5 } },
      ]);

      await dashboard.open({ value: 1, chart: 2, tabulator: 1 });
      const [{ Revenue: revenue }] = await dashboard.rowsOf('revenue');
      expect(Number(revenue)).toBeGreaterThan(0);

      const categories = await dashboard.rowsOf('revenue by category');
      expect(categories, 'one bar for each of the 8 categories').toHaveLength(8);
      expect(categories.map((row) => row.CategoryName)).toContain('Beverages');
      const countries = await dashboard.rowsOf('revenue by country');
      expect(countries, 'the orders ship to 10 countries').toHaveLength(10);
      for (const row of [...categories, ...countries]) expect(Number(row.Revenue), String(row.CategoryName ?? row.ShipCountry)).toBeGreaterThan(0);

      const employees = await dashboard.rowsOf('employees');
      expect(employees, 'the 3 employees who sold something').toHaveLength(3);
      for (const row of employees) {
        expect(row.EmployeeName).toBeTruthy();
        for (const measure of ['Revenue', 'OrderCount', 'UniqueCustomers']) expect(Number(row[measure]), `${row.EmployeeName}: ${measure}`).toBeGreaterThan(0);
      }
    }, 'rbt-sample-northwind-sqlite-4f2');
  });

  // ── D24 — A table in another schema ────────────────────────────────────────
  // D24 and D27 to D40 ask the `cube_demo` schema of a COPY of the shipped `northwind.duckdb`, on a connection of their own (`onSampleCopy`),
  // so no shipped file is ever written to. The numbers are the truths of `agora-sql-cases.json` and `truths-agora.out`.
  //
  // The reach into another schema: its table is in the list under its schema, the SQL quotes the two names one by one, and a table of the
  // default schema still goes by its bare name.
  test('(explore-data) D24 — a table in another schema', async () => {
    await onSampleCopy('D24 — a table in another schema', 'SchemaReach', async () => {
      await expect(page.locator('[id="btnTable-cube_demo.crm_deals"]')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[id="btnTable-Orders"]')).toBeVisible({ timeout: 15_000 });

      const dashboard = await buildDashboard(page, [
        { kind: 'pickTable', key: 'deals', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: 'deal_id' }] } },
        { kind: 'look', at: 'finetune', sees: ['FROM "cube_demo"."crm_deals"'] },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 2 } },

        { kind: 'pickTable', key: 'deals by stage', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: 'deal_id' }], groupBy: ['stage'] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 2, w: 6, h: 5 } },

        { kind: 'pickTable', key: 'orders by country', table: 'Orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: 'OrderID' }], groupBy: ['ShipCountry'] } },
        { kind: 'look', at: 'finetune', sees: ['FROM "Orders"'] },
        { kind: 'visualizeAs', widget: 'chart' },
        { kind: 'place', grid: { x: 6, y: 2, w: 6, h: 5 } },
      ]);

      await dashboard.open({ value: 1, tabulator: 1, chart: 1 });
      const [{ deal_id_count: deals }] = await dashboard.rowsOf('deals');
      expect(Number(deals)).toBe(1200);

      const stages = await dashboard.rowsOf('deals by stage');
      const byStage = new Map(stages.map((row) => [String(row.stage), Number(row.deal_id_count)]));
      expect(byStage.get('Closed Won')).toBe(402);
      expect(byStage.get('Closed Lost')).toBe(244);
      expect(stages).toHaveLength(6);
      expect([...byStage.values()].reduce((sum, count) => sum + count, 0)).toBe(1200);

      const countries = await dashboard.rowsOf('orders by country');
      expect(Number(countries.find((row) => row.ShipCountry === 'Germany')?.OrderID_count)).toBe(32);
    });
  });

  // ── D25 — Northwind Sales Live Cube ────────────────────────────────────────
  // D23 publishes what a cube answered: SQL, made of the fields that were ticked. This one publishes THE CUBE ITSELF ("Show in dashboard"): who
  // looks at the dashboard finds the tree of fields on it, set as the author left it, and every tick asks the cube again. On the connection and
  // the cube that ship with DataPallas, as D23. It goes on as the two people do:
  //   • the author ticks Category and Revenue, leaves only Germany, and shows the cube in the dashboard: the tree moves onto the canvas;
  //   • the viewer finds that question, takes Germany out, asks for half a year, adds the country: another answer each time;
  //   • the viewer's own view is kept for their account: the line over the cube says what it is filtered by, folded it stays folded after F5,
  //     and "Reset view" gives the author's question back and leaves nothing behind;
  //   • what is locked stays locked: a field the cube does not have is refused, and so is a question that names another connection.
  test('D25 — Northwind Sales Live Cube', async () => {
    await page.goto(DATA_CANVAS_URL);
    await setShowSamples(page, true);
    await withFreshCanvas(page, 'D25 — Northwind Sales Live Cube', async () => {
      await runSteps(page, [
        { kind: 'pickCube', key: 'sales', cubeId: 'northwind-sales' },
        {
          kind: 'cubeFields',
          cube: { dimensions: ['CategoryName'], measures: ['Revenue'], filters: [{ member: 'ShipCountry', operator: 'in', values: ['Germany'] }] },
        },
        { kind: 'look', at: 'finetune', sees: ["'Germany'"] },
        { kind: 'visualizeAs', widget: 'tabulator' },
      ], 'D25');
      await expect(page.locator('#chipFilter-ShipCountry')).toContainText('Ship Country: Germany');
      await showTheCubeItself(page);

      const dashboard = await publishedFrom(page, ['sales']);
      const cube = dashboard.componentIds.sales;
      await page.goto(dashboard.url);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#publishedDashboard')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(`[id="widgetCube-${cube}"]`)).toBeVisible({ timeout: 20_000 });

      // The tree of fields is the cube's own, ticked as the author left it.
      await expect(page.locator('#chk-meas-Revenue')).toBeChecked({ timeout: 30_000 });
      await expect(page.locator('#chk-dim-CategoryName')).toBeChecked();
      await expect(page.locator('#chipFilter-ShipCountry')).toContainText('Ship Country: Germany');
      const result = page.locator('#cubeRuntimeResult');
      await expect(result).toContainText('Beverages', { timeout: 30_000 });
      const germany = await result.textContent();

      // Without the filter it is another question, and another answer.
      await page.locator('#btnChipRemove-ShipCountry').click();
      await expect.poll(() => result.textContent(), { timeout: 30_000 }).not.toBe(germany);
      const everywhere = await result.textContent();

      // The orders of the sample run from December 2022 to June 2024: the first half of 2023 is some of them.
      await page.locator('#btnFilter-OrderDate').click();
      await page.locator('#cubeFilterPopover').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#OrderDate__from').fill('2023-01-01');
      await page.locator('#OrderDate__to').fill('2023-06-30');
      await page.locator('#btnFilterApply').click();
      await expect(page.locator('#chipFilter-OrderDate')).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => result.textContent(), { timeout: 30_000 }).not.toBe(everywhere);
      const firstHalf = await result.textContent();

      // One more field in the tree is one more column in the answer.
      await page.locator('#chk-dim-ShipCountry').check();
      await expect.poll(() => result.textContent(), { timeout: 30_000 }).not.toBe(firstHalf);
      await expect(result).toContainText('Germany', { timeout: 30_000 });

      // Back to the author's question, with Germany picked by the viewer.
      await page.locator('#chk-dim-ShipCountry').uncheck();
      await page.locator('#btnFilter-OrderDate').click();
      await page.locator('#cubeFilterPopover').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#btnFilterClear').click();
      await expect(page.locator('#chipFilter-OrderDate')).toHaveCount(0, { timeout: 10_000 });
      await page.locator('#btnFilter-ShipCountry').click();
      await page.locator('#cubeFilterPopover').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#ShipCountry').click();
      await page.locator('#ShipCountry_cb_Germany').click({ timeout: 15_000 });
      await page.locator('#ShipCountry_btnOk').click();
      await page.locator('#btnFilterApply').click();
      await expect(page.locator('#chipFilter-ShipCountry')).toContainText('Ship Country: Germany');

      // The line over the cube says which one it is and what it is filtered by. A click on it folds the fields away and leaves the answer.
      const header = page.locator('#cubePanelHeader');
      await expect(header).toHaveText('▾ Northwind Sales Analysis · Ship Country: Germany', { timeout: 30_000 });
      await header.click();
      await expect(page.locator('#cubePanelBody')).toHaveCount(0, { timeout: 10_000 });
      await expect(result).toBeVisible();
      await expect(header).toHaveAttribute('aria-expanded', 'false');

      // It is kept for the account a second after the last change.
      const myView = () => page.evaluate(async ([report, component]) => {
        const answer = await fetch(`/api/reports/${report}/cube/${component}/my-view`);
        return { status: answer.status, body: answer.status === 200 ? await answer.json() : null };
      }, [dashboard.reportId, cube]);
      await expect.poll(async () => (await myView()).body?.collapsed, { timeout: 15_000 }).toBe(true);
      const { selection } = (await myView()).body;
      expect(selection.filters[0].member).toBe('ShipCountry');
      expect(selection.filters[0].values).toEqual(['Germany']);

      // F5: it opens as this viewer left it.
      await page.reload();
      await page.waitForLoadState('networkidle');
      await expect(header).toHaveText('▸ Northwind Sales Analysis · Ship Country: Germany', { timeout: 30_000 });
      await expect(page.locator('#cubePanelBody')).toHaveCount(0);
      await expect(result).toContainText('Beverages', { timeout: 30_000 });
      await header.click();
      await expect(page.locator('#cubePanelBody')).toBeVisible({ timeout: 10_000 });

      // A view that is no longer the author's can be given back, once the viewer has said yes.
      await page.locator('#btnChipRemove-ShipCountry').click();
      await expect(header).toHaveText('▾ Northwind Sales Analysis · pick what to see', { timeout: 30_000 });
      await page.locator('#lnkCubeResetView').click();
      await page.locator('#btnResetYes').click();
      await expect(page.locator('#chipFilter-ShipCountry')).toContainText('Ship Country: Germany', { timeout: 30_000 });
      await expect(header).toHaveText('▾ Northwind Sales Analysis · Ship Country: Germany');
      // Nothing is left behind: what the author publishes next is what this viewer will find. The page saves up to a second later.
      await page.waitForTimeout(3_000);
      expect((await myView()).status).toBe(204);

      // What is locked: a field the cube does not have is refused by its name, and so is a question that names another connection.
      const unknown = await askLiveCube(page, dashboard.reportId, cube, 'query', { dimensions: ['NoSuchField'], measures: ['Revenue'] });
      expect(unknown.status).toBe(400);
      expect(unknown.text).toContain('NoSuchField');
      const categories = { dimensions: ['CategoryName'], measures: ['Revenue'] };
      const smuggled = await askLiveCube(page, dashboard.reportId, cube, 'query', { ...categories, connectionId: 'some-other-connection' });
      expect(smuggled.status).toBe(400);
      expect(smuggled.text).toContain('connectionId');
      const honest = await askLiveCube(page, dashboard.reportId, cube, 'query', categories);
      expect(honest.status).toBe(200);
      expect(honest.json().data).toHaveLength(8);
    }, 'rbt-sample-northwind-sqlite-4f2');
  });

  // ── D26 — Northwind Sales Live Cube analysis ───────────────────────────────
  // The cube itself again, but the author ticks nothing: the dashboard opens on the bare tree, and the viewer asks.
  //   • Revenue alone is one number, in the currency the cube says, and a click on it shows the rows behind it;
  //   • with the order date it is asked by month, and a running total beside it brings the server's own Total row;
  //   • through the API: totals, shares that add up to 1, and the rows behind one category.
  test('D26 — Northwind Sales Live Cube analysis', async () => {
    await page.goto(DATA_CANVAS_URL);
    await setShowSamples(page, true);
    await withFreshCanvas(page, 'D26 — Northwind Sales Live Cube analysis', async () => {
      // A table, because the type of the widget says how the answer under the tree is drawn.
      await runSteps(page, [{ kind: 'pickCube', key: 'sales', cubeId: 'northwind-sales' }, { kind: 'visualizeAs', widget: 'tabulator' }], 'D26');
      await showTheCubeItself(page);

      const dashboard = await publishedFrom(page, ['sales']);
      const cube = dashboard.componentIds.sales;
      await page.goto(dashboard.url);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#publishedDashboard')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(`[id="widgetCube-${cube}"]`)).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('#chk-meas-Revenue')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#chk-meas-Revenue')).not.toBeChecked();
      await expect(page.locator('#chk-dim-OrderDate')).not.toBeChecked();

      // One measure is one number, and the rows behind it are a click away.
      await page.locator('#chk-meas-Revenue').check();
      await expect(page.locator('#cubeRuntimeValue')).toContainText('$', { timeout: 30_000 });
      await page.locator('#cubeRuntimeValue').click();
      await expect(page.locator('#cubeDrillModal')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#cubeDrillTitle')).toContainText('Revenue');
      await expect(page.locator('#cubeDrillError')).toHaveCount(0);
      await page.locator('#btnDrillClose').click();
      await expect(page.locator('#cubeDrillModal')).toHaveCount(0, { timeout: 10_000 });

      // A date is asked by its month, and a running total stands beside the revenue. The Total row is a question of its own, not a sum of the page.
      await page.locator('#chk-dim-OrderDate').check();
      await expect(page.locator('#gran-OrderDate')).toHaveValue('month');
      await page.locator('#chk-meas-RevenueRunning').check();
      const result = page.locator('#cubeRuntimeResult');
      await expect(result).toContainText(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/, { timeout: 30_000 });
      await expect(result).toContainText('Total', { timeout: 30_000 });
      await expect(result).toContainText('$');

      // The same cube through the API: the shares of the 8 categories add up to the whole.
      const shares = await askLiveCube(page, dashboard.reportId, cube, 'query', { dimensions: ['CategoryName'], measures: ['Revenue', 'RevenueShare'], totals: true });
      expect(shares.status, shares.text).toBe(200);
      const { data, totals } = shares.json();
      expect(data).toHaveLength(8);
      expect(Number(totals.Revenue)).toBeGreaterThan(0);
      expect(Number(totals.RevenueShare)).toBe(1);
      expect(data.reduce((sum: number, row: Row) => sum + Number(row.RevenueShare), 0)).toBeCloseTo(1, 3);

      // And the rows behind one of them, in the columns the measure names for it.
      const behind = await askLiveCube(page, dashboard.reportId, cube, 'drill', { measure: 'Revenue', cell: { CategoryName: 'Beverages' } });
      expect(behind.status, behind.text).toBe(200);
      const rows: Row[] = behind.json().data;
      expect(rows.length).toBeGreaterThan(0);
      expect(Number(rows[0].OrderID)).toBeGreaterThan(0);
      expect(Number(rows[0].OrderValue)).toBeGreaterThan(0);
    }, 'rbt-sample-northwind-sqlite-4f2');
  });

  // ── D27 — "Starts with" ignores case, and a % is a character ───────────────
  // The column of a DuckDB table minds the case, so "closed" finds Closed Won and Closed Lost only because both sides are folded; and no stage
  // starts with a "%", which as a wildcard would find all 1,200.
  test('(explore-data) D27 — starts with ignores case and treats % as a character', async () => {
    await onSampleCopy('D27 — starts with ignores case and treats % as a character', 'LikeFilters', async () => {
      const dashboard = await buildDashboard(page, [
        { kind: 'pickTable', key: 'closed deals', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'stage', operator: 'starts_with', value: 'closed' }], summarize: [{ aggregation: 'COUNT', field: 'deal_id' }] },
        },
        { kind: 'look', at: 'finetune', sees: ['LOWER("stage") LIKE LOWER(', "ESCAPE '!'"] },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 2 } },

        { kind: 'pickTable', key: 'deals at %', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'stage', operator: 'starts_with', value: '%' }], summarize: [{ aggregation: 'COUNT', field: 'deal_id' }] },
        },
        { kind: 'look', at: 'finetune', sees: ["LOWER('!%%')"] },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 2 } },
      ]);

      await dashboard.open({ value: 2 });
      const [{ deal_id_count: closed }] = await dashboard.rowsOf('closed deals');
      expect(Number(closed), '402 won and 244 lost').toBe(646);
      const [{ deal_id_count: odd }] = await dashboard.rowsOf('deals at %');
      expect(Number(odd)).toBe(0);
    });
  });

  // ── D28 — The top 3 by a number that is counted ────────────────────────────
  // A question that is summarized can be sorted by what it answers and by nothing else: by any other column it is SQL that most databases refuse.
  // The order is written with the count itself, because PostgreSQL knows no alias inside an ORDER BY expression.
  test('(explore-data) D28 — top N by an aggregate', async () => {
    await onSampleCopy('D28 — top N by an aggregate', 'TopNAggregate', async () => {
      await runSteps(page, [
        { kind: 'pickTable', key: 'biggest stages', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: 'deal_id' }], groupBy: ['stage'], sort: [{ column: 'deal_id_count', direction: 'DESC' }], limit: 3 },
        },
        { kind: 'look', at: 'finetune', sees: ['ORDER BY COUNT("deal_id") DESC'] },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 5 } },
      ], 'D28');
      expect(Object.values(await offeredIn(page, 'selectSortCol-0')).flat(), 'what it can be sorted by').toEqual(['stage', 'deal_id_count']);

      const dashboard = await publishedFrom(page, ['biggest stages']);
      await dashboard.open({ tabulator: 1 });
      const stages = await dashboard.rowsOf('biggest stages');
      expect(stages.map((row) => String(row.stage))).toEqual(['Closed Won', 'Closed Lost', 'Negotiation']);
      expect(stages.map((row) => Number(row.deal_id_count))).toEqual([402, 244, 189]);
    });
  });

  // ── D29 — A day and an amount, both asked of the reader ────────────────────
  // What a filter holds is bound as what it is, a day as a day and an amount as a number with its fraction. 425 deals close on or before
  // 31 January 2026, and 394 are over 31999.99: nine deals are exactly 32000, so an amount that lost its fraction would answer 385.
  test('(explore-data) D29 — a dashboard Date parameter filters a date column', async () => {
    await onSampleCopy('D29 — a dashboard Date parameter filters a date column', 'DateParameterBind', async (connectionCode) => {
      // The dates of the demo data moved by whole days when it was loaded. The day that is asked moves with them.
      const closing = shiftedDay('2026-01-31', await demoShiftDays(page, connectionCode));
      const dashboard = await buildDashboard(page, [
        {
          kind: 'filters',
          filters: [
            { label: 'Closing on or before', id: 'to', asks: 'day', startsWith: closing, required: false },
            { label: 'Amount over', id: 'min', asks: 'number', startsWith: 31999.99, required: false },
          ],
        },

        { kind: 'pickTable', key: 'deals by the day', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'close_date', operator: 'less_or_equal', value: '${to}' }], summarize: [{ aggregation: 'COUNT', field: '*' }] },
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },

        { kind: 'pickTable', key: 'big deals', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'amount', operator: 'greater_than', value: '${min}' }], summarize: [{ aggregation: 'COUNT', field: '*' }] },
        },
        { kind: 'look', at: 'finetune', sees: ['"amount" > ${min}'] },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ]);

      await dashboard.open({ value: 2 });
      await expect(page.locator('#formReportParameters #to')).toHaveAttribute('type', 'date');
      await expect(page.locator('#formReportParameters #min')).toHaveAttribute('type', 'number');
      const filters = { to: closing, min: 31999.99 };
      const [{ count: byTheDay }] = await dashboard.rowsOf('deals by the day', filters);
      expect(Number(byTheDay)).toBe(425);
      const [{ count: big }] = await dashboard.rowsOf('big deals', filters);
      expect(Number(big)).toBe(394);
    });
  });

  // ── D30 — An emptied filter shows every row again ──────────────────────────
  // A filter with nothing in it is no filter: 425 deals close on or before the day, and all 1,200 are there once the day is cleared, on the canvas
  // and on the published dashboard.
  test('(explore-data) D30 — clearing a dashboard filter shows every row again', async () => {
    await onSampleCopy('D30 — clearing a dashboard filter shows every row again', 'ClearedFilterShowsAll', async (connectionCode) => {
      const closing = shiftedDay('2026-01-31', await demoShiftDays(page, connectionCode));
      await runSteps(page, [
        { kind: 'filters', filters: [{ label: 'Closing on or before', id: 'to', asks: 'day', startsWith: closing, required: false }] },
        { kind: 'pickTable', key: 'deals', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'close_date', operator: 'less_or_equal', value: '${to}' }], summarize: [{ aggregation: 'COUNT', field: '*' }] },
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D30');
      const sql = await glanceAtFinetune(page);

      // Cleared as a person does it: into the box, and the Delete key.
      const day = page.locator('#formReportParameters #to');
      await expect(day).toHaveValue(closing);
      await expect(page.locator('#canvasGrid')).toContainText('425');
      await day.focus();
      await page.keyboard.press('Delete');
      await expect(day).toHaveValue('');
      await expect(page.locator('#canvasGrid')).toContainText('1,200', { timeout: 15_000 });
      // The same two questions as the canvas asks them.
      for (const [to, count] of [[closing, 425], ['', 1200]] as const) {
        const [row] = await askOnCanvas(page, connectionCode, sql, { to }, { to: 'date' });
        expect(Number(row.count), `on or before "${to}"`).toBe(count);
      }

      const dashboard = await publishedFrom(page, ['deals']);
      await dashboard.open({ value: 1 });
      for (const [to, count] of [[closing, 425], ['', 1200]] as const) {
        const [row] = await dashboard.rowsOf('deals', { to });
        expect(Number(row.count), `published, on or before "${to}"`).toBe(count);
      }
    });
  });

  // ── D31 — "This year" is the two days it stands for ────────────────────────
  // A span ("this year", "in the last 30 days") is counted from today, which for the demo data is the day its rows were moved to, and stands in
  // the SQL as two days: no CURRENT_DATE and no interval, the same text on every database. It finds the same rows as those two days picked by hand.
  test('(explore-data) D31 — a relative date filter means the same rows as the dates it stands for', async () => {
    await onSampleCopy('D31 — a relative date filter means the same rows as the dates it stands for', 'RelativeDateFilter', async (connectionCode) => {
      const today: string = await page.evaluate(async (connection) => {
        const answer = await fetch(`/api/dp/queries/data-today/${encodeURIComponent(connection)}`);
        return answer.ok ? (await answer.json())?.today : null;
      }, connectionCode);
      expect(today, 'the demo data says which day is its today').toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const year = Number(today.slice(0, 4));
      const [from, to] = [`${year}-01-01`, `${year + 1}-01-01`];
      const deals = { aggregation: 'COUNT', field: 'deal_id' } as const;

      await runSteps(page, [
        { kind: 'pickTable', key: 'this year', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { filters: [{ column: 'close_date', operator: 'this_year' }], summarize: [deals] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D31');
      const offered = await optionsOf(page, '#selectFilterOp-0');
      expect(offered).toEqual(expect.arrayContaining(['this year', 'previous month', 'in the last … days']));
      await expect(page.locator('#inputFilterValue-0'), 'a year needs no value').toHaveCount(0);
      const sql = await glanceAtFinetune(page);
      expect(sql).toContain(`"close_date" >= DATE '${from}' AND "close_date" < DATE '${to}'`);
      for (const word of ['CURRENT_DATE', 'INTERVAL', 'DATEADD', 'GETDATE', "'now'"]) expect(sql).not.toContain(word);

      await runSteps(page, [
        { kind: 'pickTable', key: 'by the days', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            filters: [{ column: 'close_date', operator: 'greater_or_equal', value: from }, { column: 'close_date', operator: 'less_than', value: to }],
            summarize: [deals],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D31');
      const where = (text: string): string => text.split('WHERE ')[1].replace(/\s+/g, ' ').trim();
      expect(where(await glanceAtFinetune(page)), 'the same condition, word for word').toBe(where(sql));

      await runSteps(page, [
        { kind: 'pickTable', key: 'the last 30 days', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { filters: [{ column: 'close_date', operator: 'last_n_days', value: '30' }], summarize: [deals] } },
        // Today is one of the thirty.
        { kind: 'look', at: 'finetune', sees: [`"close_date" >= DATE '${shiftedDay(today, -29)}' AND "close_date" < DATE '${shiftedDay(today, 1)}'`] },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },
      ], 'D31');

      const dashboard = await publishedFrom(page, ['this year', 'by the days', 'the last 30 days']);
      await dashboard.open({ tabulator: 3 });
      const count = async (key: string): Promise<number> => Number((await dashboard.rowsOf(key))[0].deal_id_count);
      expect(await count('this year')).toBe(await count('by the days'));
      expect(await count('the last 30 days')).toBeGreaterThanOrEqual(0);
    });
  });

  // ── D32 — How many customers ordered is not how many orders ────────────────
  // 3,000 orders of 359 customers. A plain count of the customer counts the 2,760 orders that name one.
  test('(explore-data) D32 — "how many customers ordered" is not "how many orders"', async () => {
    await onSampleCopy('D32 — how many customers ordered', 'CountDistinct', async () => {
      await runSteps(page, [
        { kind: 'pickTable', key: 'orders and customers', table: 'cube_demo.shop_orders' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: 'order_id' }, { aggregation: 'COUNT DISTINCT', field: 'customer_id' }] },
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D32');
      expect(await optionsOf(page, '#selectAggFunc-0')).toEqual(expect.arrayContaining(['Count', 'Count distinct']));
      const distinct = await glanceAtFinetune(page);
      expect(distinct).toContain('COUNT(DISTINCT "customer_id") AS "customer_id_count distinct"');
      expect(distinct, 'the exact count, never a guess').not.toMatch(/uniqExact|approx_count_distinct/i);

      await runSteps(page, [
        { kind: 'pickTable', key: 'orders with a customer', table: 'cube_demo.shop_orders' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'COUNT', field: 'customer_id' }] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D32');
      const plain = await glanceAtFinetune(page);
      expect(plain).toContain('COUNT("customer_id") AS "customer_id_count"');
      expect(plain).not.toContain('DISTINCT');

      const dashboard = await publishedFrom(page, ['orders and customers', 'orders with a customer']);
      await dashboard.open({ tabulator: 2 });
      const [both] = await dashboard.rowsOf('orders and customers');
      expect(Number(both.order_id_count)).toBe(3000);
      expect(Number(both['customer_id_count distinct'])).toBe(359);
      const [named] = await dashboard.rowsOf('orders with a customer');
      expect(Number(named.customer_id_count)).toBe(2760);
    });
  });

  // ── D33 — A week, its last day included ────────────────────────────────────
  // `issue_date` holds a time of the day too. The first week of 2025 has 18 invoices, two of them issued during its last day: SQL that stops at the
  // beginning of that day finds 16. So the end of a range is written as "before the next day".
  test('(explore-data) D33 — a dashboard date range means whole days, the last one included', async () => {
    await onSampleCopy('D33 — a dashboard date range of whole days', 'DateRangeWholeDays', async (connectionCode) => {
      const shift = await demoShiftDays(page, connectionCode);
      const week = { from: shiftedDay('2025-01-01', shift), to: shiftedDay('2025-01-08', shift) };
      const invoices = { aggregation: 'COUNT', field: 'invoice_id' } as const;

      await runSteps(page, [
        {
          kind: 'filters',
          filters: [
            { label: 'Issued from', id: 'from', asks: 'day', startsWith: week.from, required: false },
            { label: 'Issued to', id: 'to', asks: 'day', startsWith: week.to, required: false },
          ],
        },
        { kind: 'pickTable', key: 'issued between', table: 'cube_demo.erp_invoices' },
        {
          kind: 'visualQuery',
          query: { filters: [{ column: 'issue_date', operator: 'between', value: '${from}', valueTo: '${to}' }], summarize: [invoices] },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D33');
      const between = await glanceAtFinetune(page);
      expect(between).toContain('"issue_date" >= ${from} AND "issue_date" < ${to__next_day}');
      for (const word of ['INTERVAL', 'DATEADD', 'DATE_ADD', 'GETDATE', 'CURRENT_DATE', 'BETWEEN']) expect(between).not.toContain(word);

      await runSteps(page, [
        { kind: 'pickTable', key: 'issued by', table: 'cube_demo.erp_invoices' },
        { kind: 'visualQuery', query: { filters: [{ column: 'issue_date', operator: 'less_or_equal', value: '${to}' }], summarize: [invoices] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D33');
      const by = await glanceAtFinetune(page);
      expect(by).toContain('"issue_date" < ${to__next_day}');
      expect(by).not.toContain('<= ${to}');

      const onCanvas = async (sql: string): Promise<number> =>
        Number((await askOnCanvas(page, connectionCode, sql, week, { from: 'date', to: 'date' }))[0].invoice_id_count);
      expect(await onCanvas(between)).toBe(18);
      expect(await onCanvas(by)).toBe(18);
      expect(await onCanvas(between.replace('${to__next_day}', '${to}')), 'without the last day').toBe(16);

      const dashboard = await publishedFrom(page, ['issued between', 'issued by']);
      await dashboard.open({ tabulator: 2 });
      for (const key of ['issued between', 'issued by']) {
        const [row] = await dashboard.rowsOf(key, week);
        expect(Number(row.invoice_id_count), key).toBe(18);
      }
    });
  });

  // ── D34 — A column the table does not have ─────────────────────────────────
  // A price times a quantity: summed over all lines it is exactly the `amount` the table holds; the top 10 items by it; the lines themselves with
  // the column beside them. And a division, where a zero below the line gives no value instead of an error.
  test('(explore-data) D34 — a column the table does not have: price × quantity, then the top 10 by it', async () => {
    await onSampleCopy('D34 — a computed column', 'ComputedColumns', async (connectionCode) => {
      const lineRevenue = { name: 'line_revenue', left: 'unit_price', by: '*', right: 'qty' } as const;

      await runSteps(page, [
        { kind: 'pickTable', key: 'the sums', table: 'cube_demo.erp_invoice_lines' },
        {
          kind: 'visualQuery',
          query: {
            computed: [lineRevenue],
            summarize: [{ aggregation: 'SUM', field: 'line_revenue' }, { aggregation: 'SUM', field: 'amount' }, { aggregation: 'COUNT', field: '*' }],
          },
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D34');
      const sums = await glanceAtFinetune(page);
      expect(sums).toContain('CAST(SUM(("unit_price" * "qty")) AS DECIMAL(31,4)) AS "line_revenue_sum"');
      expect(sums).not.toContain('.*');

      await runSteps(page, [
        { kind: 'pickTable', key: 'the top 10 items', table: 'cube_demo.erp_invoice_lines' },
        {
          kind: 'visualQuery',
          query: {
            computed: [lineRevenue], summarize: [{ aggregation: 'SUM', field: 'line_revenue' }], groupBy: ['item'],
            sort: [{ column: 'line_revenue_sum', direction: 'DESC' }], limit: 10,
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D34');
      const top10 = await glanceAtFinetune(page);
      expect(top10).toContain('GROUP BY "item"');
      expect(top10).toContain('ORDER BY CASE WHEN CAST(SUM(("unit_price" * "qty")) AS DECIMAL(31,4)) IS NULL');

      await runSteps(page, [
        { kind: 'pickTable', key: 'the 5 biggest lines', table: 'cube_demo.erp_invoice_lines' },
        { kind: 'visualQuery', query: { computed: [lineRevenue], sort: [{ column: 'line_revenue', direction: 'DESC' }], limit: 5 } },
        { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },
      ], 'D34');
      const lines = await glanceAtFinetune(page);
      expect(lines).toContain('"erp_invoice_lines".*');
      expect(lines).toContain('("unit_price" * "qty") AS "line_revenue"');
      expect(lines).not.toContain('SELECT *');

      await runSteps(page, [
        { kind: 'pickTable', key: 'the division', table: 'cube_demo.shop_order_lines' },
        {
          kind: 'visualQuery',
          query: {
            computed: [{ name: 'per_point', left: 'unit_price', by: '/', right: 'discount_pct' }, { name: 'half_qty', left: 'qty', by: '/', right: '2' }],
            filters: [{ column: 'half_qty', operator: 'greater_than', value: '0' }],
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'COUNT', field: 'per_point' }],
          },
        },
        { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 4 } },
      ], 'D34');
      const divided = await glanceAtFinetune(page);
      expect(divided).toContain('CAST("unit_price" AS DECIMAL(31,4)) / NULLIF("discount_pct", 0)');
      expect(divided).toContain('WHERE (CAST("qty" AS DECIMAL(31,4)) / NULLIF(2, 0)) > 0');

      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        const [all] = await rowsOf('the sums', sums);
        expect(Number(all.count), where).toBe(5500);
        expect(Number(all.line_revenue_sum), where).toBeCloseTo(20411515.04, 2);
        expect(Number(all.line_revenue_sum), where).toBeCloseTo(Number(all.amount_sum), 2);

        const items = await rowsOf('the top 10 items', top10);
        expect(items, where).toHaveLength(10);
        expect(String(items[0].item), where).toBe('Server Hardware');
        expect(Number(items[0].line_revenue_sum), where).toBeCloseTo(1155157.35, 2);
        expect(items.map((row) => String(row.item)), where).not.toContain('Consulting Day');

        const biggest = await rowsOf('the 5 biggest lines', lines);
        expect(biggest, where).toHaveLength(5);
        expect(Number(biggest[0].line_revenue), where).toBeCloseTo(Number(biggest[0].unit_price) * Number(biggest[0].qty), 2);

        const [parts] = await rowsOf('the division', divided);
        expect(Number(parts.count), where).toBe(8500);
        expect(Number(parts.per_point_count), `${where}: the lines without a discount have no value`).toBe(2543);
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['the sums', 'the top 10 items', 'the 5 biggest lines', 'the division']);
      await dashboard.open({ tabulator: 4 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D35 — A question about the group, not the row ──────────────────────────
  // The stages of more than 150 deals: Proposal has 148 and is out. And of those, the ones of more than ten million.
  test('(explore-data) D35 — a question about the group, not the row: the stages of more than 150 deals', async () => {
    await onSampleCopy('D35 — a condition on an aggregate', 'AggregateCondition', async (connectionCode) => {
      await runSteps(page, [
        { kind: 'pickTable', key: 'over 150 deals', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*', only: { is: '>', than: '150' } }], groupBy: ['stage'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D35');
      const over150 = await glanceAtFinetune(page);
      expect(over150.replace(/\s+/g, ' ')).toMatch(/GROUP BY .* HAVING COUNT\(\*\) > 150 .*ORDER BY /);

      await runSteps(page, [
        { kind: 'pickTable', key: 'and over 10 million', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [
              { aggregation: 'COUNT', field: '*', only: { is: '>', than: '150' } },
              { aggregation: 'SUM', field: 'amount', only: { is: '>', than: '10000000' } },
            ],
            groupBy: ['stage'],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D35');
      const both = await glanceAtFinetune(page);
      expect(both).toContain('HAVING COUNT(*) > 150');
      expect(both).toContain('AND CAST(SUM("amount") AS DECIMAL(31,4)) > 10000000');

      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        const stages = await rowsOf('over 150 deals', over150);
        expect(stages.map((row) => [row.stage, Number(row.count)]), where).toEqual([['Closed Won', 402], ['Closed Lost', 244], ['Negotiation', 189]]);
        const [one, ...others] = await rowsOf('and over 10 million', both);
        expect(others, where).toHaveLength(0);
        expect(one.stage, where).toBe('Closed Won');
        expect(Number(one.amount_sum), where).toBeCloseTo(11971500, 2);
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['over 150 deals', 'and over 10 million']);
      await dashboard.open({ tabulator: 2 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D36 — Closed Won, or any big deal ──────────────────────────────────────
  // The same two filters twice: a deal that passes any of them is one of 474, a deal that passes both is one of 27.
  test('(explore-data) D36 — Closed Won, or any big deal: matching ANY filter', async () => {
    await onSampleCopy('D36 — match any filter', 'MatchAnyFilter', async (connectionCode) => {
      const wonOrBig = [{ column: 'stage', operator: 'equals', value: 'Closed Won' }, { column: 'amount', operator: 'greater_than', value: '80000' }];

      await runSteps(page, [
        { kind: 'pickTable', key: 'won or big', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            filters: wonOrBig, matchAny: true, summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['stage'], sort: [{ column: 'count', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D36');
      const any = await glanceAtFinetune(page);
      expect(any).toContain('WHERE ("stage" = \'Closed Won\'');
      expect(any).toContain('OR "amount" > 80000)');

      await runSteps(page, [
        { kind: 'pickTable', key: 'won and big', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { filters: wonOrBig, summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: ['stage'] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D36');
      const all = await glanceAtFinetune(page);
      expect(all).toContain('AND "amount" > 80000');
      expect(all).not.toContain('OR "amount"');

      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        const wonOr = await rowsOf('won or big', any);
        expect(wonOr.slice(0, 3).map((row) => [row.stage, Number(row.count)]), where).toEqual([['Closed Won', 402], ['Closed Lost', 22], ['Proposal', 20]]);
        expect(wonOr.reduce((sum, row) => sum + Number(row.count), 0), where).toBe(474);
        const wonAnd = await rowsOf('won and big', all);
        expect(wonAnd.map((row) => [row.stage, Number(row.count)]), where).toEqual([['Closed Won', 27]]);
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['won or big', 'won and big']);
      await dashboard.open({ tabulator: 2 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D37 — Which stages are there ───────────────────────────────────────────
  // Grouped, with nothing to summarize: each value once. Sorted, the values stand in a question of their own, because not every database sorts a
  // SELECT DISTINCT by something it does not select.
  test('(explore-data) D37 — which stages are there: grouping with nothing to summarize', async () => {
    await onSampleCopy('D37 — the distinct combinations', 'DistinctCombinations', async (connectionCode) => {
      await runSteps(page, [
        { kind: 'pickTable', key: 'from A to Z', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { groupBy: ['stage'], sort: [{ column: 'stage', direction: 'ASC' }] } },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D37');
      const sorted = await glanceAtFinetune(page);
      expect(sorted).toContain('SELECT DISTINCT "stage"');
      expect(sorted).toContain(') distinct_rows');
      expect(sorted).toContain('ORDER BY CASE WHEN "stage" IS NULL THEN 1 ELSE 0 END, "stage" ASC');
      expect(sorted).not.toContain('GROUP BY');

      await runSteps(page, [
        { kind: 'pickTable', key: 'as they come', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { groupBy: ['stage'] } },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D37');
      const plain = await glanceAtFinetune(page);
      expect(plain).toContain('SELECT DISTINCT "stage"');
      expect(plain).not.toContain('distinct_rows');

      const stages = ['Closed Lost', 'Closed Won', 'Negotiation', 'Proposal', 'Prospecting', 'Qualification'];
      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        expect((await rowsOf('from A to Z', sorted)).map((row) => row.stage), where).toEqual(stages);
        expect((await rowsOf('as they come', plain)).map((row) => String(row.stage)).sort(), where).toEqual(stages);
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['from A to Z', 'as they come']);
      await dashboard.open({ tabulator: 2 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D38 — How the money splits between the stages ──────────────────────────
  // The amount of each stage, and its share of the whole beside it.
  test('(explore-data) D38 — how the money splits between the stages: a % of total', async () => {
    await onSampleCopy('D38 — the share of the whole', 'ShareOfTheWhole', async (connectionCode) => {
      await runSteps(page, [
        { kind: 'pickTable', key: 'the money and its share', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'SUM', field: 'amount' }, { aggregation: 'SUM', field: 'amount', as: 'share' }], groupBy: ['stage'],
            sort: [{ column: 'amount_sum', direction: 'DESC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D38');
      const share = await glanceAtFinetune(page);
      expect(share).toContain('NULLIF(SUM(CAST(SUM("amount") AS DECIMAL(31,4))) OVER (), 0)');
      expect(share).toContain('AS "amount_sum"');
      expect(share).toContain('AS "amount_sum_pct"');
      expect(share.split('ORDER BY')[1], 'sorted by the money').not.toContain('OVER ()');

      await runSteps(page, [
        { kind: 'pickTable', key: 'the money', table: 'cube_demo.crm_deals' },
        { kind: 'visualQuery', query: { summarize: [{ aggregation: 'SUM', field: 'amount' }], groupBy: ['stage'] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D38');
      const plain = await glanceAtFinetune(page);
      expect(plain).toContain('AS "amount_sum"');
      expect(plain).not.toContain('OVER ()');

      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        const shares = await rowsOf('the money and its share', share);
        expect(shares.map((row) => row.stage), where).toEqual(['Closed Won', 'Closed Lost', 'Proposal', 'Negotiation', 'Qualification', 'Prospecting']);
        const percents = shares.map((row) => Math.round(Number(row.amount_sum_pct) * 100) / 100);
        expect(percents, where).toEqual([29.12, 21.98, 14.28, 14.16, 13.55, 6.91]);
        expect(Math.round(percents.reduce((sum, percent) => sum + percent, 0)), where).toBe(100);
        expect(Number(shares[0].amount_sum), where).toBe(11_971_500);
        const money = await rowsOf('the money', plain);
        expect(money, where).toHaveLength(6);
        expect(Object.keys(money[0]), where).not.toContain('amount_sum_pct');
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['the money and its share', 'the money']);
      await dashboard.open({ tabulator: 2 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D39 — The deals closed so far ──────────────────────────────────────────
  // The deals of each month and, beside them, all of them up to that month. 554 deals have no closing day yet: they come last.
  test('(explore-data) D39 — the deals closed so far: a running total over the months', async () => {
    await onSampleCopy('D39 — the deals so far', 'TheDealsSoFar', async (connectionCode) => {
      const byMonth = [{ column: 'close_date', by: 'month' }] as const;
      await runSteps(page, [
        { kind: 'pickTable', key: 'the deals so far', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: {
            summarize: [{ aggregation: 'COUNT', field: '*' }, { aggregation: 'COUNT', field: '*', as: 'runningTotal' }], groupBy: [...byMonth],
            sort: [{ column: 'close_date', direction: 'ASC' }],
          },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 4 } },
      ], 'D39');
      const running = await glanceAtFinetune(page);
      expect(running).toContain('SUM(COUNT(*)) OVER (ORDER BY CASE WHEN ');
      expect(running).toContain('ROWS UNBOUNDED PRECEDING) AS "count_running"');
      expect(running).toContain('COUNT(*) AS "count"');
      expect(running.split('ORDER BY').pop(), 'sorted by the month').not.toContain('OVER (');

      await runSteps(page, [
        { kind: 'pickTable', key: 'the deals', table: 'cube_demo.crm_deals' },
        {
          kind: 'visualQuery',
          query: { summarize: [{ aggregation: 'COUNT', field: '*' }], groupBy: [...byMonth], sort: [{ column: 'close_date', direction: 'ASC' }] },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 4 } },
      ], 'D39');
      const plain = await glanceAtFinetune(page);
      expect(plain).toContain('COUNT(*) AS "count"');
      expect(plain).not.toContain('OVER (');

      const check = async (rowsOf: (key: string, sql: string) => Promise<Row[]>, where: string) => {
        const months = await rowsOf('the deals so far', running);
        expect(months, where).toHaveLength(22);
        let soFar = 0;
        for (const row of months) expect(Number(row.count_running), `${where}, ${row.close_date}`).toBe(soFar += Number(row.count));
        expect([String(months[0].close_date), Number(months[0].count)], where).toEqual(['2025-01', 1]);
        const [lastMonth, open] = months.slice(-2);
        expect([String(lastMonth.close_date), Number(lastMonth.count_running)], where).toEqual(['2026-09', 646]);
        expect(open.close_date === null || open.close_date === '', where).toBe(true);
        expect([Number(open.count), Number(open.count_running)], where).toEqual([554, 1200]);
        const alone = await rowsOf('the deals', plain);
        expect(alone, where).toHaveLength(22);
        expect(Object.keys(alone[0]), where).not.toContain('count_running');
      };
      await check((_key, sql) => askOnCanvas(page, connectionCode, sql), 'on the canvas');

      const dashboard = await publishedFrom(page, ['the deals so far', 'the deals']);
      await dashboard.open({ tabulator: 2 });
      await check((key) => dashboard.rowsOf(key), 'published');
    });
  });

  // ── D40 — What the server knows about whoever looks ────────────────────────
  // A filter of a question can take its value from a filter of the dashboard, which its reader answers, or from what the server knows about them:
  // who they are, what day it is. The names are the server's own list. Only the name stands in the SQL; the value comes in when it runs.
  // The support desk has 15 agents, none of them the one signed in, and 3,000 tickets:
  //   • every agent but me is 15: a value that never arrived would be NULL, and `<>` would then find nobody;
  //   • me is 0: it is a filter, not something that lets everything through;
  //   • opened by today is all 3,000, and the day is a day: by 30 June 2025 of the data as shipped it is 712.
  test('(explore-data) D40 — the bind chip offers the values the server sets', async () => {
    await onSampleCopy('D40 — the values the server sets', 'BuiltinsInTheChip', async (connectionCode) => {
      const known = await knownByTheServer(page);
      expect(Object.keys(known))
        .toEqual(expect.arrayContaining(['dp_user_id', 'dp_user_email', 'dp_user_groups', 'dp_user_role', 'dp_tenant_id', 'dp_today', 'dp_now']));
      // Not every account has an email. Its name is offered either way.
      const me = known.dp_user_email;
      const count = { aggregation: 'COUNT', field: '*' } as const;

      await runSteps(page, [
        { kind: 'filters', filters: [{ label: 'Team', asks: 'text', startsWith: 'Tier 1', required: false }] },
        { kind: 'pickTable', key: 'everybody but me', table: 'cube_demo.support_agents' },
        { kind: 'visualQuery', query: { filters: [{ column: 'email', operator: 'not_equals' }], summarize: [count] } },
      ], 'D40');
      // The filters of the dashboard first, then what the server knows, in its order. An address is not compared with a day.
      const offered = await offeredIn(page, 'inputFilterValue-0-with');
      expect(offered['A filter of this dashboard']).toEqual(['team']);
      expect(offered['Set by the server for whoever looks']).toEqual(Object.keys(known).filter((name) => !DAYS.includes(name)));
      await bindVisualFilterToParam(page, 0, 'dp_user_email');
      await runSteps(page, [{ kind: 'visualizeAs', widget: 'tabulator' }, { kind: 'place', grid: { x: 0, y: 0, w: 4, h: 4 } }], 'D40');
      const everybodyElse = await glanceAtFinetune(page);
      expect(everybodyElse).toContain('"email" <> ${dp_user_email}');
      expect(everybodyElse).not.toContain("'${dp_user_email}'");
      if (me) expect(everybodyElse).not.toContain(me);

      await runSteps(page, [
        { kind: 'pickTable', key: 'me', table: 'cube_demo.support_agents' },
        { kind: 'visualQuery', query: { filters: [{ column: 'email', operator: 'equals', value: '${dp_user_email}' }], summarize: [count] } },
        { kind: 'visualizeAs', widget: 'tabulator' },
        { kind: 'place', grid: { x: 4, y: 0, w: 4, h: 4 } },
      ], 'D40');
      const myself = await glanceAtFinetune(page);
      expect(myself).toContain('"email" = ${dp_user_email}');
      if (me) expect(myself).not.toContain(me);

      await runSteps(page, [
        { kind: 'pickTable', key: 'opened by today', table: 'cube_demo.support_tickets' },
        { kind: 'visualQuery', query: { filters: [{ column: 'opened_date', operator: 'less_or_equal' }], summarize: [count] } },
      ], 'D40');
      // A day is compared with the days alone.
      const forDays = await offeredIn(page, 'inputFilterValue-0-with');
      expect(forDays['A filter of this dashboard']).toBeUndefined();
      expect(forDays['Set by the server for whoever looks']).toEqual(DAYS);
      await bindVisualFilterToParam(page, 0, 'dp_today');
      await runSteps(page, [{ kind: 'visualizeAs', widget: 'tabulator' }, { kind: 'place', grid: { x: 8, y: 0, w: 4, h: 4 } }], 'D40');
      const byToday = await glanceAtFinetune(page);
      expect(byToday).toContain('${dp_today');
      expect(byToday).not.toContain(known.dp_today);

      const onCanvas = async (sql: string, params: Record<string, string>, types = {}): Promise<number> =>
        Number((await askOnCanvas(page, connectionCode, sql, params, types))[0].count);
      expect(await onCanvas(everybodyElse, { dp_user_email: me })).toBe(15);
      expect(await onCanvas(myself, { dp_user_email: me })).toBe(0);
      expect(await onCanvas(byToday, { dp_today: known.dp_today }, { dp_today: 'date' })).toBe(3000);
      const june = shiftedDay('2025-06-30', await demoShiftDays(page, connectionCode));
      expect(await onCanvas(byToday, { dp_today: june }, { dp_today: 'date' })).toBe(712);

      // Published, nobody hands it anything: the server fills the values in for whoever opens it.
      const dashboard = await publishedFrom(page, ['everybody but me', 'me', 'opened by today']);
      await dashboard.open({ tabulator: 3 });
      for (const [key, expected] of [['everybody but me', 15], ['me', 0], ['opened by today', 3000]] as const) {
        const [row] = await dashboard.rowsOf(key);
        expect(Number(row.count), key).toBe(expected);
      }
    });
  });

  // ── D41 — A cube that follows whoever looks ────────────────────────────────
  // D40 with a cube: its field follows what the server knows. Nobody answers it, nobody sees it among the filters and nobody can send it. The cube
  // of the support desk ships with DataPallas: 2,959 of its tickets are some agent's, and none is the signed-in person's.
  //   • as an answer (SQL): the name stands in the SQL and the value comes in when it runs;
  //   • as the cube itself: the same 2,959 for whoever asks it, whatever they send along.
  test('(explore-data) D41 — a cube tile that follows whoever is looking', async () => {
    await page.goto(DATA_CANVAS_URL);
    await setShowSamples(page, true);
    await withFreshCanvas(page, 'D41 — the tickets that are mine', async () => {
      const known = await knownByTheServer(page);
      const me = known.dp_user_id;
      expect(me.length).toBeGreaterThan(0);
      /** The SQL the server made of the cube's fields, seen in Finetune. */
      const sqlOfTheCube = async (): Promise<string> => {
        let sql = '';
        await expect.poll(async () => (sql = await glanceAtFinetune(page)), { timeout: 30_000, intervals: [500] }).toContain('${dp_user_id}');
        return sql;
      };

      await runSteps(page, [
        { kind: 'filters', filters: [{ label: 'Team', asks: 'text', startsWith: 'Tier 1', required: false }] },
        { kind: 'pickCube', key: 'every ticket but mine', cubeId: 'support-desk' },
        {
          kind: 'cubeFields',
          cube: { dimensions: [], measures: ['Tickets'], follows: [{ member: 'Agent', operator: 'not_equals', filter: 'dp_user_id' }] },
        },
        { kind: 'place', grid: { x: 0, y: 0, w: 6, h: 3 } },
      ], 'D41');
      // The filters of the dashboard first, then what the server knows, in its order: whoever has a ticket is not compared with a day.
      const own = await page.locator('#selectCubeBindParam-0 > option').evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value).filter(Boolean));
      expect(own).toEqual(['team']);
      expect(await optionsUnder(page, '#selectCubeBindParam-0', 'Set by the server')).toEqual(Object.keys(known).filter((name) => !DAYS.includes(name)));
      const everybodyElse = await sqlOfTheCube();
      expect(everybodyElse).not.toContain("'${dp_user_id}'");
      expect(everybodyElse).not.toContain(me);

      await runSteps(page, [
        { kind: 'pickCube', key: 'my tickets', cubeId: 'support-desk' },
        { kind: 'cubeFields', cube: { dimensions: [], measures: ['Tickets'], follows: [{ member: 'Agent', operator: 'equals', filter: 'dp_user_id' }] } },
        { kind: 'place', grid: { x: 6, y: 0, w: 6, h: 3 } },
      ], 'D41');
      expect(await sqlOfTheCube()).not.toContain(me);

      await runSteps(page, [
        { kind: 'pickCube', key: 'the desk', cubeId: 'support-desk' },
        {
          kind: 'cubeFields',
          cube: { dimensions: ['Team'], measures: ['Tickets'], follows: [{ member: 'Agent', operator: 'not_equals', filter: 'dp_user_id' }] },
        },
        { kind: 'visualizeAs', widget: 'tabulator' },
      ], 'D41');
      await showTheCubeItself(page);
      await runSteps(page, [{ kind: 'place', grid: { x: 0, y: 3, w: 12, h: 8 } }], 'D41');

      const dashboard = await publishedFrom(page, ['every ticket but mine', 'my tickets', 'the desk']);
      await page.goto(dashboard.url);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('[id^="widgetCube-"]')).toHaveCount(1, { timeout: 20_000 });
      // What nobody answers is no filter anybody sees: the bar has the dashboard's own, and the cube no chip.
      await expect(page.locator('#team')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('#dp_user_id')).toHaveCount(0);
      await expect(page.locator('#chipDashFilter-Agent')).toHaveCount(0, { timeout: 30_000 });

      const [others] = await dashboard.rowsOf('every ticket but mine');
      expect(Number(others.Tickets)).toBe(2959);
      const [mine] = await dashboard.rowsOf('my tickets');
      expect(Number(mine.Tickets)).toBe(0);

      const ask = (more: Row) =>
        askLiveCube(page, dashboard.reportId, dashboard.componentIds['the desk'], 'query', { dimensions: ['Team'], measures: ['Tickets'], filters: [], ...more });
      const tickets = async (more: Row): Promise<number> => {
        const answer = await ask(more);
        expect(answer.status, answer.text).toBe(200);
        return (answer.json().data as Row[]).reduce((sum, row) => sum + Number(row.Tickets), 0);
      };
      expect(await tickets({}), 'the cube itself follows the same').toBe(2959);
      // Sent in a request, the server's own name is refused by its name, and what a field follows is what was published, not what is sent.
      const sent = await ask({ params: { dp_user_id: 'Chiara Muller' } });
      expect(sent.status).toBe(400);
      expect(sent.text).toContain("'dp_user_id'");
      expect(await tickets({ paramBindings: [{ param: 'team', member: 'Agent', operator: 'equals' }], params: { team: 'Chiara Muller' } })).toBe(2959);
      // What the viewer picks comes on top of it, never instead of it.
      const oneTeam = await tickets({ filters: [{ member: 'Team', operator: 'equals', values: ['Tier 1'] }] });
      expect(oneTeam).toBeGreaterThan(0);
      expect(oneTeam).toBeLessThan(2959);
    }, 'rbt-sample-northwind-duckdb-4f2');
  });

  // ── D42 — From the order to the door ───────────────────────────────────────
  // A Gantt chart is no kind of widget: whoever needs one writes it. The orders of one morning, each a bar from the minute it was made to the minute it
  // was delivered, red where that was after the day it was promised for. The question is made by clicks, the name of the customer comes from the
  // table the orders are linked with, and the script is this one, with no library. Each bar is measured against the rows.
  test('(explore-data) D42 — from the order to the door: a Gantt chart in HTML of one\'s own', async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const WIDE = 40;
    const GANTT = [
      '<style>',
      '  .lane { position: relative; height: 22px; white-space: nowrap; }',
      '  .bar { position: absolute; left: 0; top: 3px; height: 14px; border-radius: 3px; background: var(--color-1); }',
      '  .late { background: var(--color-error); }',
      '</style>',
      '<div id="chart"></div>',
      '<script>',
      '  const DAY = 24 * 60 * 60 * 1000, WIDE = 40;',
      '  const at = (day) => new Date(day).getTime();',
      '  const first = Math.min(...rows.map((r) => at(r.order_ts)));',
      '  for (const r of [...rows].sort((a, b) => a.order_id - b.order_id)) {',
      '    const lane = document.createElement("div"), bar = document.createElement("div"), who = document.createElement("span");',
      '    lane.className = "lane"; lane.id = "order-" + r.order_id; who.textContent = r.customer_name;',
      '    bar.className = at(r.delivered_ts) > at(r.promised_date) + DAY ? "bar late" : "bar";',
      '    bar.style.marginLeft = 180 + (at(r.order_ts) - first) / DAY * WIDE + "px";',
      '    bar.style.width = (at(r.delivered_ts) - at(r.order_ts)) / DAY * WIDE + "px";',
      '    lane.append(who, bar); document.getElementById("chart").append(lane);',
      '  }',
      '</script>',
    ].join('\n');

    await reseedDashDemoData(adminFetch, SERVER_URL);
    await page.goto(DATA_CANVAS_URL);
    await setShowSamples(page, true);
    await withFreshCanvas(page, 'D42 — from the order to the door', async () => {
      // "Your own HTML" was offered under every widget; for now a custom one alone has it:
      // await runSteps(page, [{ kind: 'pickTable', key: 'the way of each order', table: 'dash_demo.orders' }], 'D42');
      await runSteps(page, [{ kind: 'startQuery', key: 'the way of each order' }], 'D42');
      await pickVisualTable(page, 'dash_demo.orders');
      await runSteps(page, [{ kind: 'visualQuery', query: { filters: [{ column: 'order_id', operator: 'less_or_equal', value: '100012' }] } }], 'D42');
      await pickColumn(page, 'btnAddLinkedColumn', 'customer.name');
      await waitForAnswer(page);
      await switchToWidget(page, 'html');
      await writeOwnHtml(page, GANTT);
      await runSteps(page, [{ kind: 'place', grid: { x: 0, y: 0, w: 12, h: 6 } }], 'D42');

      // The truth, from the rows as they ship.
      const names = new Map(frozenRows('customers').map((customer) => [customer.customer_id, customer.name]));
      const orders = frozenRows('orders').filter((order) => Number(order.order_id) <= 100_012);
      const at = (day: string): number => new Date(`${day.replace(' ', 'T')}${day.includes(' ') ? '' : 'T00:00:00'}Z`).getTime();
      const first = Math.min(...orders.map((order) => at(order.order_ts)));
      const lanes = orders.map((order) => ({
        id: `order-${order.order_id}`,
        customer: names.get(order.customer_id),
        starts: Math.round(180 + ((at(order.order_ts) - first) / DAY) * WIDE),
        isWide: Math.round(((at(order.delivered_ts) - at(order.order_ts)) / DAY) * WIDE),
        isLate: at(order.delivered_ts) > at(order.promised_date) + DAY,
      }));
      expect(lanes).toHaveLength(12);
      expect(lanes.filter((lane) => lane.isLate), 'one was late').toHaveLength(1);

      const check = async (componentId: string, where: string) => {
        const lanesOf = page.frameLocator(`[id="widgetHtml-${componentId}"] iframe`).last().locator('.lane');
        await expect.poll(async () => lanesOf.evaluateAll((all) => all.map((lane) => {
          const bar = lane.querySelector('.bar')!;
          const box = bar.getBoundingClientRect(), its = lane.getBoundingClientRect();
          if (box.top < its.top || box.bottom > its.bottom) return `the bar of ${lane.id} is not beside its name`;
          return {
            id: lane.id, customer: lane.querySelector('span')!.textContent, starts: Math.round(box.left - its.left), isWide: Math.round(box.width),
            isLate: bar.classList.contains('late'),
          };
        })).catch(() => []), { message: where, timeout: 60_000, intervals: [1_000] }).toEqual(lanes);
      };
      const id = await getLastWidgetId(page);
      await check(id, 'on the canvas');
      await expect(page.locator('#saveStatus')).toContainText('Saved ·', { timeout: 20_000 });
      await page.reload();
      await check(id, 'opened again');

      const dashboard = await publishedFrom(page, ['the way of each order']);
      await page.goto(dashboard.url);
      await check(dashboard.componentIds['the way of each order'], 'published');
    }, 'rbt-sample-northwind-duckdb-4f2');
  });
});
