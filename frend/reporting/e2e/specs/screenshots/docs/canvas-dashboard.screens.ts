// ═══════════════════════════════════════════════════════════════════════════════
// SCREENSHOTS — Canvas Dashboard build walkthrough (for datapallas.com docs)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Builds a 6-widget "Northwind Sales Overview" dashboard on the Data Canvas
// step by step: 3 headline numbers across the top, the full-width revenue
// trend in the middle, a breakdown by category + the products at the bottom.
//
//   Row 1: [Total Revenue w:4][Total Orders w:4][Pareto Share w:4]
//   Row 2: [────── Monthly Revenue Trend w:12 ──────]
//   Row 3: [── Chart: Category w:5 ──][── Products w:7 ──]
//
// Four widgets by clicks, one in SQL, one in a Groovy script: the walkthrough
// shows the three ways on one small dashboard. One SQLite connection.
//
// Output PNGs (under c:\Projects\kraft-src-company-biz\flowkraft\www\datapallas.com\public\images\docs\):
//   - 300_20_dashboard-build-0-title.png          (Text block — UI Element, dashboard title)
//   - 300_30_dashboard-build-1-kpi-revenue.png    (Number — Total Revenue, Visual)
//   - 300_40_dashboard-build-2-kpi-orders.png     (Number — Total Orders, Visual)
//   - 300_50_dashboard-build-3-kpi-pareto.png     (Number — Pareto, Finetune Groovy)
//   - 300_60_dashboard-build-4-trend.png          (Trend — Monthly Revenue, Finetune SQL)
//   - 300_70_dashboard-build-5-chart.png          (Chart — Revenue by Category, Visual)
//   - 300_80_dashboard-build-6-tabulator.png      (Tabulator — All Products, Visual)
//   - 300_90_dashboard-final.png                  (Hero shot)
//
// Each step's PNG shows BOTH the widget (with a blue ring) AND what the right
// panel holds of it: the ticked fields of the cube, the SQL or the script.
//
// HOW TO RUN
//     cd frend/reporting
//     npm run custom:start-server-and-e2e-electron-screens -- --grep "Canvas dashboard"
//
// ═══════════════════════════════════════════════════════════════════════════════

import { test, expect, Browser, Page } from '@playwright/test';

import { electronBeforeAfterAllTest } from '../../../utils/common-setup';
import { Constants } from '../../../utils/constants';
import { FluentTester } from '../../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../../helpers/areas/self-service-portals-test-helper';
import {
  addCubeToCanvas,
  addUIElement,
  askCube,
  assertWidgetRenders,
  createFreshCanvas,
  getLastWidgetId,
  openDataTab,
  runGroovyScript,
  runSqlQuery,
  selectWidget,
  switchToWidget,
  waitForWidgetData,
} from '../../../helpers/explore-data-test-helper';
import { setTrendConfig, setValueFormat, setWidgetTitle } from '../../../helpers/widget-settings-helper';
import { placeWidget, type GridPos } from '../../../helpers/widget-place-helper';
import { publishedFrom } from '../../../helpers/built-dashboard';
import { captureDocsScreenshot } from '../../../utils/docs-screenshot-helper';

// ── CONSTANTS ─────────────────────────────────────────────────────────────────

const AGORA_APP_ID = 'flowkraft-data-canvas';
const AGORA_BASE_URL = 'http://localhost:8440';
const DATA_CANVAS_URL = `${AGORA_BASE_URL}/explore-data`;
const VIEWPORT = { width: 1500, height: 900 };

/** Bundled SQLite Northwind connection — single connection per canvas, so all
 *  cubes used in the dashboard (sales + customers) belong to it. */
const SAMPLE_CONNECTION_CODE = 'rbt-sample-northwind-sqlite-4f2';

// ── SQL + GROOVY SNIPPETS ─────────────────────────────────────────────────────

/** Monthly revenue, in SQL: the one widget of the walkthrough that shows the SQL editor.
 *
 *  The `/1000, 'unixepoch'` modifier: Hibernate writes `Order.OrderDate` (Java LocalDateTime) as an INTEGER of epoch
 *  MILLISECONDS into the SQLite sample (see NorthwindDataGenerator.java). `strftime` reads a plain integer as a Julian day
 *  number and answers NULL for every row: one group, one number, no line. In seconds and with 'unixepoch' it reads the date. */
const SQL_MONTHLY_TREND = `SELECT
  STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS month,
  ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
GROUP BY 1
ORDER BY 1`;

/** Pareto KPI: what share of the revenue comes from the top 20% of the customers? Sorting, slicing and dividing is what a
 *  script is for. It answers one row; the tile shows its first number, a fraction (0..1) that is written as a percentage. */
const GROOVY_PARETO = `def rows = ctx.dbSql.rows("""
    SELECT cu.CompanyName AS customer,
           ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue
    FROM Customers cu
    JOIN Orders o ON cu.CustomerID = o.CustomerID
    JOIN "Order Details" od ON o.OrderID = od.OrderID
    GROUP BY cu.CustomerID, cu.CompanyName
    ORDER BY revenue DESC
""")

def total = rows.collect { it.revenue }.sum() ?: 0
def topN = Math.max(1, (int)Math.ceil(rows.size() * 0.20))
def topRevenue = rows.take(topN).collect { it.revenue }.sum() ?: 0
def share = total > 0 ? (topRevenue / total) * 100.0 : 0

return [[
  "Top 20% Share": Math.round(share) / 100.0,
  "Top N Customers": topN,
  "Total Customers": rows.size()
]]`;

// ── THE PICTURES ──────────────────────────────────────────────────────────────

/** Where each widget stands. Every one is put in its place before the next is added, so all of them stay in the picture. */
const PLACES = {
  title: { x: 0, y: 0, w: 12, h: 2 },
  revenue: { x: 0, y: 2, w: 4, h: 2 },
  orders: { x: 4, y: 2, w: 4, h: 2 },
  pareto: { x: 8, y: 2, w: 4, h: 2 },
  trend: { x: 0, y: 4, w: 12, h: 2 },
  categories: { x: 0, y: 6, w: 5, h: 3 },
  products: { x: 5, y: 6, w: 7, h: 3 },
} satisfies Record<string, GridPos>;

/**
 * The picture of one step: the widget in its place with a blue ring, and beside it on the Data tab what makes it (`evidence`).
 * The ring is painted for the picture only (a shadow of the element itself, so nothing around it cuts it off).
 */
async function captureStep(page: Page, file: string, widgetId: string, evidence: string): Promise<void> {
  await selectWidget(page, widgetId);
  await openDataTab(page);
  await page.locator(evidence).scrollIntoViewIfNeeded();
  const ring = (shadow: string) => page.locator(`[id="widget-${widgetId}"]`).evaluate((tile, value) => {
    (tile as HTMLElement).style.transition = value ? 'none' : '';
    (tile as HTMLElement).style.boxShadow = value;
  }, shadow);
  await ring('0 0 0 4px #2563eb, 0 0 24px rgba(37, 99, 235, 0.45)');
  await page.waitForTimeout(1_000);
  await captureDocsScreenshot(page, file);
  await ring('');
}

// ── SPEC ──────────────────────────────────────────────────────────────────────

electronBeforeAfterAllTest(
  'Canvas dashboard — docs screenshots',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    let externalBrowser: Browser | null = null;

    try {
      // ── SETUP: Agora + external Chromium pointed at :8440 ───────────────
      console.log('[SETUP] Starting Agora from cmsWebPortalTab');
      await SelfServicePortalsTestHelper.startApp(
        new FluentTester(firstPage).gotoDataCanvas(),
        AGORA_APP_ID,
      );
      const { browser, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
      externalBrowser = browser;
      await page.setViewportSize(VIEWPORT);
      await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);
      console.log('[SETUP] external browser ready at Agora');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 1 — Open a fresh canvas and bind the database connection
      // ───────────────────────────────────────────────────────────────────────
      // A "canvas" in /explore-data is your blank dashboard surface. Each
      // canvas binds to ONE database connection — switching connection wipes
      // the cube list — so you pick the connection FIRST and add widgets on
      // top of it. We use the bundled `rbt-sample-northwind-sqlite-4f2`
      // sample so this demo runs anywhere DataPallas runs, no setup needed.
      await createFreshCanvas(page, DATA_CANVAS_URL, 'Northwind Sales Overview');
      await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#selectConnection').selectOption(SAMPLE_CONNECTION_CODE);
      await page.locator('#schemaBrowserTablesList').waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(800);

      // ───────────────────────────────────────────────────────────────────────
      // STEP 2 — The title (UI Elements: Text)
      // ───────────────────────────────────────────────────────────────────────
      // A text block in markdown at the top: who it is for and what is on it, before any number.
      console.log('[STEP 2] Title');
      await addUIElement(page, 'text', {
        textContent:
          '## Northwind Sales Overview\n\n' +
          'Headline KPIs · monthly revenue trend · category breakdown · top products.',
      });
      await placeWidget(page, PLACES.title);
      await page.waitForTimeout(1_000);
      await captureDocsScreenshot(page, '300_20_dashboard-build-0-title.png');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 3 — KPI #1: Total Revenue (a cube, by clicks)
      // ───────────────────────────────────────────────────────────────────────
      // Drop a cube, tick one measure, pick "Value". Without a dimension the cube answers one row: the number at the top.
      console.log('[STEP 3] KPI 1 — Total Revenue');
      await addCubeToCanvas(page, 'northwind-sales');
      await askCube(page, { dimensions: [], measures: ['Revenue'] });
      await switchToWidget(page, 'value');
      await setWidgetTitle(page, 'Total Revenue');
      await placeWidget(page, PLACES.revenue);
      await assertWidgetRenders(page, 'value');
      await captureStep(page, '300_30_dashboard-build-1-kpi-revenue.png', await getLastWidgetId(page), '#chk-meas-Revenue');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 4 — KPI #2: Total Orders (a cube, by clicks)
      // ───────────────────────────────────────────────────────────────────────
      console.log('[STEP 4] KPI 2 — Total Orders');
      await addCubeToCanvas(page, 'northwind-sales');
      await askCube(page, { dimensions: [], measures: ['OrderCount'] });
      await switchToWidget(page, 'value');
      await setWidgetTitle(page, 'Total Orders');
      await placeWidget(page, PLACES.orders);
      await assertWidgetRenders(page, 'value');
      await captureStep(page, '300_40_dashboard-build-2-kpi-orders.png', await getLastWidgetId(page), '#chk-meas-OrderCount');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 5 — KPI #3: the share of the best customers (Finetune, a Groovy script)
      // ───────────────────────────────────────────────────────────────────────
      // "80% of revenue from 20% of customers" is no single sum: every customer sorted by revenue, the first fifth of them,
      // divided by all. The script runs first, then the tile is a number: before it there is nothing to show as one.
      console.log('[STEP 5] KPI 3 — Top-20% Customer Share (script)');
      await addCubeToCanvas(page, 'northwind-customers');
      await runGroovyScript(page, GROOVY_PARETO);
      const pareto = await getLastWidgetId(page);
      await waitForWidgetData(page, pareto);
      await switchToWidget(page, 'value');
      // Spelled out: "Top 20% Share" leaves the reader to guess of what.
      await setWidgetTitle(page, '% of Revenue from Top 20% Customers');
      await setValueFormat(page, 'percent');
      await placeWidget(page, PLACES.pareto);
      await assertWidgetRenders(page, 'value');
      await captureStep(page, '300_50_dashboard-build-3-kpi-pareto.png', pareto, '#scriptEditorInput');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 6 — Trend: Monthly Revenue (Finetune, SQL)
      // ───────────────────────────────────────────────────────────────────────
      // One row a month: the headline is the last month, and what it did against the month before.
      console.log('[STEP 6] Trend — Monthly Revenue (SQL)');
      await addCubeToCanvas(page, 'northwind-sales');
      await runSqlQuery(page, SQL_MONTHLY_TREND);
      const trend = await getLastWidgetId(page);
      await waitForWidgetData(page, trend);
      await switchToWidget(page, 'trend');
      await setWidgetTitle(page, "Last month's revenue (vs. prior month)");
      // The cubes say that their revenue is in dollars; of the SQL nobody knows, so the panel asks "Which one?".
      await setTrendConfig(page, { currency: 'USD' });
      await placeWidget(page, PLACES.trend);
      await assertWidgetRenders(page, 'trend');
      await captureStep(page, '300_60_dashboard-build-4-trend.png', trend, '#sqlEditorInput');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 7 — Chart: Revenue by Category (a cube, by clicks)
      // ───────────────────────────────────────────────────────────────────────
      console.log('[STEP 7] Chart — Revenue by Category');
      await addCubeToCanvas(page, 'northwind-sales');
      await askCube(page, { dimensions: ['CategoryName'], measures: ['Revenue'] });
      await switchToWidget(page, 'chart');
      await placeWidget(page, PLACES.categories);
      await assertWidgetRenders(page, 'chart');
      await captureStep(page, '300_70_dashboard-build-5-chart.png', await getLastWidgetId(page), '#chk-meas-Revenue');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 8 — Table: All Products by Revenue (a cube, by clicks)
      // ───────────────────────────────────────────────────────────────────────
      // One row per product. The reader sorts it with a click on a heading.
      console.log('[STEP 8] Table — All Products');
      await addCubeToCanvas(page, 'northwind-sales');
      await askCube(page, { dimensions: ['ProductName', 'CategoryName'], measures: ['Revenue', 'TotalQuantity'] });
      await switchToWidget(page, 'tabulator');
      await placeWidget(page, PLACES.products);
      await assertWidgetRenders(page, 'tabulator');
      await captureStep(page, '300_80_dashboard-build-6-tabulator.png', await getLastWidgetId(page), '#chk-meas-Revenue');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 9 — The finished canvas (the docs' main picture)
      // ───────────────────────────────────────────────────────────────────────
      // From the canvas and not from the published page: the docs teach how to BUILD it. A click beside the widgets leaves
      // the last one, so none is outlined; everything stands in its place already.
      console.log('[STEP 9] The finished canvas');
      await page.locator('#canvasGridArea').evaluate((area) => area.scrollTo({ top: 0 }));
      await page.locator('#canvasGridArea').click({ position: { x: 4, y: 4 } });
      await expect(page.locator('#configPanel')).toHaveCount(0);
      await page.waitForTimeout(2_000);
      await captureDocsScreenshot(page, '300_90_dashboard-final.png');

      // ───────────────────────────────────────────────────────────────────────
      // STEP 10 — Publish it, and check what the reader gets
      // ───────────────────────────────────────────────────────────────────────
      // Publishing writes a report (script, page, settings of each widget) that asks every question anew. No picture here:
      // this proves that what the docs show works, and that each widget answers what its step says.
      console.log('[STEP 10] Publishing');
      const dashboard = await publishedFrom(page, ['title', 'revenue', 'orders', 'pareto', 'trend', 'categories', 'products']);
      console.log(`[STEP 10] reportId=${dashboard.reportId} url=${dashboard.url}`);
      await dashboard.open({ text: 1, value: 3, trend: 1, chart: 1, tabulator: 1 });

      const [revenue] = await dashboard.rowsOf('revenue');
      expect(Number(revenue.Revenue)).toBeGreaterThan(0);
      const [orders] = await dashboard.rowsOf('orders');
      expect(Number(orders.OrderCount)).toBeGreaterThan(0);
      // A fraction, as the script gives it: the tile writes it as a percentage.
      const share = Number((await dashboard.rowsOf('pareto'))[0]['Top 20% Share']);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
      // A row per month, and not one group of dates that could not be read (see SQL_MONTHLY_TREND). The sample has orders of
      // about 19 months around 2024-06-15 (NorthwindDataGenerator).
      const months = await dashboard.rowsOf('trend');
      expect(months.length).toBeGreaterThanOrEqual(6);
      expect(months.length).toBeLessThanOrEqual(48);
      expect(String(months[0].month)).toMatch(/^\d{4}-\d{2}$/);
      expect(await dashboard.rowsOf('categories'), 'the 8 categories of Northwind').toHaveLength(8);
      const products = await dashboard.rowsOf('products');
      expect(products.length).toBeGreaterThanOrEqual(15);
      expect(products.length).toBeLessThanOrEqual(80);

      console.log('[DONE] All Canvas dashboard screenshots + assertions complete.');
    } finally {
      // ── CLEANUP ──────────────────────────────────────────────────────────
      if (externalBrowser) {
        try {
          await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
        } catch (e) { console.error('Failed to close external browser:', e); }
      }
      try {
        console.log('[CLEANUP] Stopping Agora');
        await SelfServicePortalsTestHelper.stopApp(
          new FluentTester(firstPage).gotoDataCanvas(),
          AGORA_APP_ID,
        );
      } catch (e) { console.error('Failed to stop Agora:', e); }
      try {
        console.log('[CLEANUP] docker compose down — flowkraft/agora');
        SelfServicePortalsTestHelper.dockerComposeDownRmi('flowkraft/agora');
      } catch (e) { console.error('Failed to docker-compose down Agora:', e); }
    }
  },
);
