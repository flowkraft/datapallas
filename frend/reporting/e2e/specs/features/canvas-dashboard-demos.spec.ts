// ═══════════════════════════════════════════════════════════════════════════════
// canvas-dashboard-demos.spec.ts
// Each of the 25 Dashboard Demos, REBUILT in the Canvas like a user does it, published, and proved the
// same as the one that ships (Phase C, section 9.4).
//
// Per demo: a fresh canvas on the sample connection; its recipe (`e2e/dashboard-demos/recipes/`) done
// through the UI by `runRecipe`; the canvas the server saved compared with the shipped
// `g-<id>.canvas.json` (`assertSameCanvas`); then the published dashboard held to the SAME
// `checks.json` the shipped one is (`assertDemoDashboard`, `runInteractions`).
//
// Nothing here states a demo, a widget or a number: the demos are the shipped index, the steps are
// the recipes, the values are the checks. A demo added to the index and given a recipe is walked
// with no new test code.
//
// After them the sample on a cube, Country Sales (`g-cube-country-sales`), the same way: it is on no Gallery card and has no checks
// file, so its own test says what a reader sees on it.
//
// How to run (the owner does; written and type-checked, never run by the phase that wrote it):
//   E2E_SPEC='canvas-dashboard-demos' bash asbl/ci/dp-ci.sh e2e
//   E2E_SPEC='canvas-dashboard-demos' E2E_GREP='DD14' bash asbl/ci/dp-ci.sh e2e        (one demo)
//   E2E_DD_SCREENSHOTS=1 E2E_SPEC='canvas-dashboard-demos' bash asbl/ci/dp-ci.sh e2e
//       (also takes the "How it was built" pictures, build-shots.ts: into the docs site's
//        public/images/docs/dashboard-demos/<nn>-<id>/, with a steps.json beside them; Country Sales
//        takes the other pictures of the docs page "Dashboards", docs-shots.ts)
// Every run also records how each dashboard is built, click by click ("Show Me How To Build It" on the docs site), beside its results (tour-shots.ts).
//   E2E_DD_WRITE_CANVASES=1 E2E_SPEC='canvas-dashboard-demos' bash asbl/ci/dp-ci.sh e2e
//       (after a change in the Canvas that is meant to be: writes the canvases that ship, canvas-parity.ts)
//
// Needs the web components staged first: npm run custom:compile-and-stage-web-components.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Browser, type Page } from '@playwright/test';

import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { Helpers } from '../../utils/helpers';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { reseedDashDemoData, type AdminFetch } from '../../helpers/dashboard-demos-test-helper';
import { DEMOS, loadCanvas, loadChecks, loadShippedCanvas, rebuiltWidgetsOf, shipCanvas, writesCanvases, type Demo } from '../../helpers/dashboard-demos/demo-catalog';
import {
  assertDemoDashboard,
  openPublished,
  reloadDashboard,
  runInteractions,
  watchForErrors,
} from '../../helpers/dashboard-demos/published-dashboard-checks';
import { assertSameCanvas, stateOf } from '../../helpers/dashboard-demos/canvas-parity';
import { runRecipe, shotsEnabled } from '../../helpers/dashboard-demos/recipe-runner';
import { createBuildShots } from '../../helpers/dashboard-demos/build-shots';
import { takeDocsShots } from '../../helpers/dashboard-demos/docs-shots';
import { createTourShots, recordsTours, touredDemo, type Toured } from '../../helpers/dashboard-demos/tour-shots';
import type { Recipe } from '../../helpers/dashboard-demos/recipe';
import { COUNTRY_SALES, RECIPES } from '../../dashboard-demos/recipes';
import {
  AGORA_APP_ID,
  AGORA_BASE_URL,
  SERVER_URL,
  canvasIdOf,
  deleteReportAsAdmin,
  readCanvas,
  readShowSamples,
  setShowSamples,
  withFreshCanvas,
} from '../../helpers/dashboard-demos/canvas-mechanics-helper';
import { publishDashboard } from '../../helpers/explore-data-test-helper';
import { canvasComponentId, publishedTile, type WidgetState } from '../../helpers/dashboard-test-helper';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const test = electronBeforeAfterAllTest as any;

const adminFetch: AdminFetch = (url, init = {}) =>
  fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...Helpers.apiKeyHeader() } });

/** A demo's recipe, by the file name its number and id give it. */
function recipeOf(demo: Demo): Recipe {
  const key = `${String(demo.nn).padStart(2, '0')}-${demo.id}`;
  const recipe = RECIPES[key];
  if (!recipe) throw new Error(`no recipe for demo ${key}: add it to dashboard-demos/recipes/index.ts`);
  return recipe;
}

const DD_TITLE = (demo: Demo) =>
  `(dashboard demos) DD${String(demo.nn).padStart(2, '0')} ${demo.title}`
  + ' — rebuilt in the Canvas like a user, published, same as shipped';

test.describe('Dashboard Demos rebuilt in the Canvas', () => {
  let externalBrowser: Browser | null = null;
  let electronPage: Page | null = null;
  let page: Page;
  let showedSamplesBefore = false;

  test.beforeAll(async ({ beforeAfterAll }: { beforeAfterAll: unknown }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const app = beforeAfterAll as any;
    electronPage = process.env.TEST_ENV === 'electron' ? await app.firstWindow() : app.context.pages()[0];
    await Helpers.signInIfLoginFormIsShown(electronPage!);

    // The data first: every check is a row of the demo data seeded for one fixed day.
    await reseedDashDemoData(adminFetch, SERVER_URL);

    await SelfServicePortalsTestHelper.startApp(new FluentTester(electronPage!).gotoApps(), AGORA_APP_ID);
    const result = await SelfServicePortalsTestHelper.createExternalBrowser();
    externalBrowser = result.browser;
    await Helpers.signInBrowserContext(result.context);
    await SelfServicePortalsTestHelper.waitForServerReady(result.page, AGORA_BASE_URL);
    page = result.page;

    // The sample connection the demos live on is hidden until this preference is on.
    showedSamplesBefore = await readShowSamples(page);
    await setShowSamples(page, true);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    if (page && !showedSamplesBefore) await setShowSamples(page, false);
    if (externalBrowser) await externalBrowser.close();
    if (electronPage) {
      await SelfServicePortalsTestHelper.stopApp(new FluentTester(electronPage).gotoApps(), AGORA_APP_ID);
    }
  });

  for (const demo of DEMOS) {
    test(DD_TITLE(demo), async () => {
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
      const recipe = recipeOf(demo);
      // The Gallery shows some demos as their "(low-code)" twin: then that one has the tour (canvas-dashboard-demos-low-code.spec.ts).
      const isTour = recordsTours() && !demo.galleryReportId;
      // The docs' pictures show the canvas' name.
      const canvasName = shotsEnabled() || isTour ? demo.title : `E2E DD${String(demo.nn).padStart(2, '0')} ${demo.title}`;
      let reportId: string | undefined;

      try {
        // The same run leaves the demo's tour (tour-shots.ts), or with E2E_DD_SCREENSHOTS=1 its "How it was built" pictures (build-shots.ts).
        const shots = isTour ? await createTourShots(page, recipe, touredDemo(demo)) : createBuildShots(page, recipe, demo);
        await withFreshCanvas(page, canvasName, async (canvasId) => {
          // 1. Everything done through the UI, as a person does it.
          await shots.start();
          const published = await runRecipe(page, recipe, { capture: shots.capture });
          reportId = published.reportId;
          expect(canvasIdOf(page), 'the recipe stayed on its canvas').toBe(canvasId);

          // 2. Same as shipped: the canvas the server saved is the canvas that ships.
          const rebuilt = await readCanvas(page, canvasId);
          if (writesCanvases) shipCanvas(demo.reportId, rebuilt, recipe);
          assertSameCanvas(rebuilt, loadCanvas(demo.id));

          // 3. Works like shipped: the same checks, the same data, the dashboard the recipe published.
          const asBuilt: Demo = {
            ...demo,
            reportId: published.reportId,
            rebuilt: rebuiltWidgetsOf(demo.id, stateOf(rebuilt)),
          };
          const checks = loadChecks(demo.id);
          const watch = watchForErrors(page);
          const body = await openPublished(page, published.reportId);
          await assertDemoDashboard(body, asBuilt, checks);
          await runInteractions(body, asBuilt, checks);
          watch.assertNone(`${demo.id} rebuilt, on its own page`);

          // 4. The last pictures: the published dashboard, and a story answered on it.
          await shots.finish(published);

          // 5. Publishing again changes nothing about where it lives (DD02 only, the demo with a title to change).
          if (demo.id === 'dd-sales-overview') await rePublishKeepsTheReport(canvasId, published.reportId, canvasName);
        });
      } finally {
        if (reportId) await deleteReportAsAdmin(reportId);
      }
    });
  }

  test('(dashboard demos) Country Sales, the sample on a cube — rebuilt in the Canvas like a user, published, same as shipped', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const sample = 'g-cube-country-sales';
    const toured: Toured = {
      name: 'cube-country-sales', title: COUNTRY_SALES.title, pick: (body, { country }) => body.locator('#country').selectOption(country),
    };
    let reportId: string | undefined;

    try {
      const tour = recordsTours() ? await createTourShots(page, COUNTRY_SALES, toured) : undefined;
      await withFreshCanvas(page, tour ? COUNTRY_SALES.title : 'E2E Country Sales', async (canvasId) => {
        await tour?.start();
        const published = await runRecipe(page, COUNTRY_SALES, { capture: tour?.capture });
        reportId = published.reportId;
        const canvasUrl = page.url();

        // The canvas is the one that ships. Which of the cube's ready-made questions the page offers is said in the file only: the
        // Canvas has no control for it, so what is built by clicks offers them all.
        const rebuilt = await readCanvas(page, canvasId);
        const state = stateOf(rebuilt);
        const offered = stateOf(loadShippedCanvas(sample)).widgets.at(-1).dataSource.visualQuery.showHints;
        expect(state.widgets.at(-1).dataSource.visualQuery.showHints, 'a cube readers pick from offers its ready-made questions').toBe(true);
        expect(offered, 'the sample offers six of them').toHaveLength(6);
        state.widgets.at(-1).dataSource.visualQuery.showHints = offered;
        if (writesCanvases) shipCanvas(sample, { ...rebuilt, state }, COUNTRY_SALES);
        assertSameCanvas({ ...rebuilt, state }, loadShippedCanvas(sample));

        // And it works: the numbers of the whole shop, then of the one country a reader picks.
        const [, net, units, byChannel, byCategory] = (state.widgets as WidgetState[]).map((w) => publishedTile(page, w.type, canvasComponentId(w)));
        const watch = watchForErrors(page);
        const body = await openPublished(page, published.reportId);
        await expect(net, 'the shop, in money').toHaveText('€3,571,890', { timeout: 60_000 });
        await expect(units, 'the shop, in units').toHaveText('14,438');
        await expect(byChannel.locator('canvas'), 'the channels are drawn').toBeVisible();
        await expect(byCategory, 'the table of the categories').toContainText('Displays');
        await expect(byCategory).toContainText('€1,092,301.89');

        // The cube itself says what it leaves out, and answers.
        const cube = body.locator('[id^="widgetCube-"]');
        await expect(cube.locator('#cubePanelHeader')).toContainText('Status: not Cancelled and not Returned', { timeout: 60_000 });
        await expect(cube.locator('#cubeRuntimeResult'), 'and answers').toContainText('Marketplace', { timeout: 60_000 });

        await body.locator('#country').selectOption('Germany');
        await reloadDashboard(body);
        await expect(net, 'Germany, in money').toHaveText('€859,423', { timeout: 60_000 });
        await expect(units, 'Germany, in units').toHaveText('3,508');
        await expect(byCategory, "Germany's Displays").toContainText('€261,897.29');
        await expect(cube.locator('#chipDashFilter-Country'), 'the cube follows too').toContainText('Country: Germany', { timeout: 60_000 });
        watch.assertNone('Country Sales rebuilt, on its own page');
        await tour?.finish(published);
        if (shotsEnabled()) await takeDocsShots(page, canvasUrl);
      });
    } finally {
      if (reportId) await deleteReportAsAdmin(reportId);
    }
  });

  /** Rename the canvas (its name is the dashboard's title) the way a person does. */
  async function renameCanvas(name: string): Promise<void> {
    await page.locator('#btnCanvasName').click();
    await page.locator('#txtDashboardName').waitFor({ state: 'visible', timeout: 5_000 });
    await page.locator('#txtDashboardName').fill(name);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
  }

  /** Change the canvas' title, publish again: the same report id. */
  async function rePublishKeepsTheReport(canvasId: string, reportId: string, canvasName: string): Promise<void> {
    await page.goto(`${AGORA_BASE_URL}/explore-data/${canvasId}`);
    await page.locator('#btnCanvasName').waitFor({ state: 'visible', timeout: 30_000 });
    await renameCanvas(`${canvasName}, renamed`);
    const again = await publishDashboard(page);
    expect(again.reportId, 'publishing again keeps the report id').toBe(reportId);
  }
});
