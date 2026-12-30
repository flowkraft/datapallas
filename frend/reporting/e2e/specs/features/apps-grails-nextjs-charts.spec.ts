import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';

// ============================================================
// CHART GALLERY E2E TESTS
// Verifies each of the 11 rb-chart examples loads and renders
// a Chart.js canvas on both Grails and Next.js playgrounds,
// plus Configuration and Usage tabs.
//
// Scope: Our web component fetches data and renders a chart.
// Out of scope: Chart.js rendering correctness — that's
// Chart.js's job. We verify canvas exists with real dimensions.
// ============================================================

const PLAYGROUND_APPS = [
  {
    appId: SelfServicePortalsTestHelper.APP_ID_GRAILS,
    appName: 'grails' as const,
    name: 'Grails',
  },
  {
    appId: SelfServicePortalsTestHelper.APP_ID_NEXT,
    appName: 'nextjs' as const,
    name: 'Next.js',
  },
];

/**
 * All the chart examples of the page, in its order.
 * IDs match component-id values in charts-examples-script.groovy.
 */
const EXAMPLES = [
  { id: 'monthlySalesTrend', desc: 'Line Chart — 12 months revenue trend' },
  { id: 'salesByRegion', desc: 'Bar Chart — 6 regions compared' },
  { id: 'revenueVsExpenses', desc: 'Grouped Bar Chart — quarterly R vs E' },
  { id: 'expenseBreakdown', desc: 'Pie Chart — 5 expense categories' },
  { id: 'revenueAndProfitMargin', desc: 'Dual Y-Axis Mixed Chart — bars + line' },
  { id: 'quarterlyRevenueByProduct', desc: 'Stacked Bar Chart — 3 product lines' },
  { id: 'portfolioAllocation', desc: 'Doughnut Chart — 5 asset classes' },
  { id: 'budgetVsActual', desc: 'Area Chart — 8 months budget vs actual' },
  { id: 'topCustomersByRevenue', desc: 'Horizontal Bar Chart — 10 customers' },
  { id: 'employeePerformance', desc: 'Radar Chart — 7 skill dimensions' },
  { id: 'customerSatisfaction', desc: 'Polar Area Chart — 5 support channels' },
  { id: 'salesVsGoal', desc: 'Goal line and value labels — 6 reps against one goal' },
];

/**
 * Assert that an rb-chart web component rendered a Chart.js canvas WITH data.
 * Validates: component visible → canvas rendered → canvas has real dimensions
 *            → chart datasets contain actual data points.
 *
 * Why step 4 matters: Chart.js renders axes, gridlines, and titles even with
 * empty datasets, so canvas dimensions >50×50 alone does NOT prove data loaded.
 * Reading the drawn data from the chart's Chart.js instance (`getChartInstance()`)
 * confirms the API returned rows and the chart transformed them.
 */
async function assertChartRendered(page: Page, id: string): Promise<void> {
  const card = page.locator(`#example-${id}`);

  // 1. Our web component is present and visible
  await expect(page.locator(`#rb-${id}`)).toBeVisible({ timeout: 20000 });
  console.log(`  #rb-${id} web component visible PASSED`);

  // 2. Chart.js renders to a <canvas> element inside the web component
  const canvas = card.locator('canvas').first();
  await expect(canvas).toBeVisible({ timeout: 20000 });
  console.log(`  #example-${id} Chart.js canvas rendered PASSED`);

  // 3. Canvas has non-zero dimensions — confirms the chart actually drew something
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(50);
  expect(box!.height).toBeGreaterThan(50);
  console.log(`  #example-${id} canvas dimensions: ${box!.width}x${box!.height} PASSED`);

  // 4. Chart has actual data — not just empty axes/gridlines.
  //    The Chart.js instance holds what is drawn: { labels: [...], datasets: [...] }.
  const dataInfo = await SelfServicePortalsTestHelper.chartHasDrawnData(page.locator(`#rb-${id}`));
  console.log(`  #example-${id} chart data: ${dataInfo.datasets} dataset(s), ${dataInfo.labels} labels, ${dataInfo.points} data points PASSED`);
}

/** The goal is a line really drawn across the chart, with its name, and the bars are ranked. */
async function assertGoalLine(page: Page): Promise<void> {
  const drawn = await page.locator('#rb-salesVsGoal').evaluate((el: any) => {
    const chart = el.getChartInstance(), { left, width } = chart.chartArea, density = chart.currentDevicePixelRatio;
    const pixels = (y: number) => chart.ctx.getImageData(left * density, Math.round(y * density), width * density, 1).data;
    const y = chart.scales.y.getPixelForValue(50000), [line, below] = [pixels(y), pixels(y + 5)];
    const other = line.filter((_: number, i: number) => i % 4 === 0 && Math.abs(line[i] - below[i]) > 40).length;
    const { rbGoalLine, rbValueLabels } = chart.options.plugins;
    return { reps: chart.data.labels, goal: rbGoalLine.text, numbersOnBars: rbValueLabels.display, share: other / (line.length / 4) };
  });
  expect(drawn).toMatchObject({ reps: ['Nora', 'Priya', 'Tomas', 'Leo', 'Clara', 'Marco'], goal: 'Goal $50K', numbersOnBars: true });
  expect(drawn.share, 'the part of the width the dashes of the line take').toBeGreaterThan(0.3);
  console.log('  #example-salesVsGoal goal line across the ranked bars PASSED');
}

// ============================================================
// TEST SUITE
// ============================================================

test.describe('Chart Gallery Tests', () => {
  for (const app of PLAYGROUND_APPS) {
    electronBeforeAfterAllTest(
      `${app.name}: All chart examples render with canvas`,
      async ({ beforeAfterEach: firstPage }) => {
        test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
        let externalBrowser = null;

        try {
          // Start the playground app via Electron UI
          await SelfServicePortalsTestHelper.startApp(
            new FluentTester(firstPage).gotoApps(),
            app.appId,
          );

          // Open external Chromium browser for page assertions
          const { browser, page } =
            await SelfServicePortalsTestHelper.createExternalBrowser();
          externalBrowser = browser;

          const baseUrl =
            app.appName === 'grails'
              ? SelfServicePortalsTestHelper.GRAILS_BASE_URL
              : SelfServicePortalsTestHelper.NEXT_BASE_URL;

          await SelfServicePortalsTestHelper.waitForServerReady(page, baseUrl);

          // ── Navigate to /charts gallery ──
          console.log(
            `\n=== [${app.name}] Chart Gallery: Testing ${EXAMPLES.length} examples ===\n`,
          );
          await page.goto(`${baseUrl}/charts`, { timeout: 30000 });
          await page.waitForLoadState('networkidle');
          await expect(page.locator('h4')).toContainText('Charts');
          console.log(`${app.name}: Charts page loaded ✓`);

          // ── Examples tab: test each chart ──
          await SelfServicePortalsTestHelper.assertGalleryShows(page, EXAMPLES.map((example) => example.id));
          for (const example of EXAMPLES) {
            await assertChartRendered(page, example.id);
          }
          await assertGoalLine(page);

          // ── Configuration tab ──
          console.log('\n  --- Page Tabs ---');
          await page.click('#config-tab');
          await page.waitForTimeout(500);
          await expect(page.locator('#configCode')).not.toContainText('Loading configuration...', { timeout: 10000 });
          const configText = await page.locator('#configCode').textContent();
          expect(configText?.length).toBeGreaterThan(50);
          expect(configText?.toLowerCase()).toMatch(/chart|type|datasets|labels/i);
          console.log('  #config-tab Configuration tab: DSL loaded (length > 50, contains chart keywords) PASSED');

          // ── Usage tab ──
          await page.click('#usage-tab');
          await page.waitForTimeout(300);
          const usageText = await page.locator('#usageCode').textContent();
          expect(usageText).toContain('rb-chart');
          console.log('  #usage-tab Usage tab: contains "rb-chart" HTML snippet PASSED');

          // ── All examples verified ──
          console.log(
            `\n=== [${app.name}] Chart Gallery: ALL ${EXAMPLES.length} PASSED ✓ ===\n`,
          );
        } finally {
          if (externalBrowser) {
            try {
              await SelfServicePortalsTestHelper.closeExternalBrowser(
                externalBrowser,
              );
            } catch (e) {
              console.error('Failed to close external browser:', e);
            }
          }
          try {
            await SelfServicePortalsTestHelper.stopApp(
              new FluentTester(firstPage).gotoApps(),
              app.appId,
            );
          } catch (e) {
            console.error(`Failed to stop ${app.name} app:`, e);
          }
        }
      },
    );
  }
});
