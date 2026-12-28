// ═══════════════════════════════════════════════════════════════════════════════
// SCREENSHOTS — Explore Data Canvas (for datapallas.com docs)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Captures the 4 PNGs referenced from the docs MDX:
//   - 300_05_apps-launch.png                   (quickstart Step 1 — Apps area)
//   - 300_10_canvas-empty.png                  (quickstart Step 2 — empty canvas)
//   - 300_20_drop-cube-widget.png              (quickstart Step 2 — cube + Table)
//   - 300_00_explore-data-canvas-overview.png  (quickstart Step 5 — Table + Chart hero)
//
// Output: writes directly into the docs repo at
//   c:\Projects\kraft-src-company-biz\flowkraft\www\datapallas.com\public\images\docs\
//
// HOW TO RUN
//     cd frend/reporting
//     npm run custom:start-server-and-e2e-electron-screens
//
// ═══════════════════════════════════════════════════════════════════════════════

import { test, Browser } from '@playwright/test';

import { electronBeforeAfterAllTest } from '../../../utils/common-setup';
import { Constants } from '../../../utils/constants';
import { FluentTester } from '../../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../../helpers/areas/self-service-portals-test-helper';
import { addCubeToCanvas, askCube, createFreshCanvas, switchToWidget } from '../../../helpers/explore-data-test-helper';
import { placeWidget } from '../../../helpers/widget-place-helper';
import { captureDocsScreenshot } from '../../../utils/docs-screenshot-helper';

// ── CONSTANTS ─────────────────────────────────────────────────────────────────

const AGORA_APP_ID = 'flowkraft-data-canvas';
const AGORA_BASE_URL = 'http://localhost:8440';
const DATA_CANVAS_URL = `${AGORA_BASE_URL}/explore-data`;

/** Viewport dimensions matching the `<Image width=.../>` declared in the docs MDX. */
const VIEWPORT = { width: 1500, height: 900 };

/**
 * The bundled Northwind SQLite connection that ships with DataPallas. It's a
 * SYNTHETIC in-memory connection produced by ReportsService.getSampleConnectionAsDbSettings()
 * (bkend/server/.../reports/ReportsService.java:1173-1197) — the "-4f2" suffix
 * is a literal hardcoded constant, not a hash, so we can rely on it.
 *
 * The 5 Northwind sample cubes (northwind-customers, northwind-sales, northwind-hr,
 * northwind-inventory, northwind-warehouse) are attached to this connection,
 * so once it's selected the SchemaBrowser shows them under CUBES. The 10 cube_demo
 * domain cubes (online-sales, sales-pipeline, support-desk, freight-shipments,
 * student-enrollments, customer-invoices, customer-payments, invoice-balances,
 * depot-network, student-progress) ship next to them and are attached to the DuckDB sample connection,
 * whose cube_demo schema holds the data they read.
 *
 * Synthetic samples appear in GET /api/connections/database only when
 * Settings.isShowSamplesEnabled() is true (reads config/_internal/settings.xml
 * for <showsamples>true</showsamples>). The e2e seeding pipeline at
 * scripts-dev/gulp/e2e.js:29 (e2e-package-javastuff-if-needed) restores that
 * file from verified-db-noexe whenever clean-testground wipes it, so the spec
 * can rely on showsamples=true being in effect — no per-test write needed.
 */
const SAMPLE_CONNECTION_CODE = 'rbt-sample-northwind-sqlite-4f2';
const SAMPLE_CUBE_ID = 'northwind-sales';

// ── SPEC ──────────────────────────────────────────────────────────────────────

electronBeforeAfterAllTest(
  'Canvas — docs screenshots',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    let externalBrowser: Browser | null = null;

    try {
      // ── SETUP 1: Start the Agora from the Processing → CMS Web Portal tab ─
      // gotoDataCanvas() (fluent-tester.ts:1540) navigates: top menu → Burst
      // (Processing) → click #tab-btn-cmsWebPortalTab → land on the filtered app
      // panel showing only `flowkraft-data-canvas`. Same path used by the
      // existing apps-third-party.spec.ts:17.
      // This is the easiest user-facing entry point — one click in Processing
      // vs three clicks via the Help & Support menu — so it's the path we
      // capture in the docs screenshot.
      console.log('[SETUP] Starting Agora from cmsWebPortalTab');
      await SelfServicePortalsTestHelper.startApp(
        new FluentTester(firstPage).gotoDataCanvas(),
        AGORA_APP_ID,
      );

      // ── CAPTURE 0 (300_05): cmsWebPortalTab showing running app + Launch ───
      // After startApp completes the app is "running" → the per-app Launch
      // button (#btnLaunch_<sanitizedAppId>) is enabled and clickable. The
      // panel here is filtered to just the flowkraft-data-canvas app (not the
      // whole apps list), so the screenshot stays clean and focused.
      await firstPage.waitForTimeout(800);
      await captureDocsScreenshot(firstPage, '300_05_apps-launch.png');

      // ── SETUP 2: Open an external Chromium browser pointed at :8440 ────────
      const { browser, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
      externalBrowser = browser;
      await page.setViewportSize(VIEWPORT);
      await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);
      console.log('[SETUP] DONE — external browser ready at Agora');

      // ── CAPTURE 1 (300_10): empty canvas with left panel populated ─────────
      // The "-4f2" suffix on the synthetic Northwind connection id is a literal
      // hardcoded constant in ReportsService.getSampleConnectionAsDbSettings
      // (not a hash), so we can selectOption by value directly.
      // After the schema loads the left panel shows CUBES (5) + TABLES.
      await createFreshCanvas(page, DATA_CANVAS_URL, 'Northwind Sales — Quickstart');
      const selectConnLocator = page.locator('#selectConnection');
      await selectConnLocator.waitFor({ state: 'visible', timeout: 10_000 });
      console.log(`[capture 1] Selecting bundled connection: ${SAMPLE_CONNECTION_CODE}`);
      await selectConnLocator.selectOption(SAMPLE_CONNECTION_CODE);
      await page.locator('#schemaBrowserTablesList').waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(800);
      await captureDocsScreenshot(page, '300_10_canvas-empty.png');

      // ── CAPTURE 2 (300_20): a cube on the canvas, its fields ticked, as a table ──
      // By supplier (6 of them, see NorthwindDataGenerator.java) and not by country (10): a short table leaves the screen
      // room for the chart of 300_00.
      await addCubeToCanvas(page, SAMPLE_CUBE_ID);
      await askCube(page, { dimensions: ['SupplierName'], measures: ['Revenue', 'OrderCount', 'TotalQuantity'] });
      await switchToWidget(page, 'tabulator');
      await placeWidget(page, { x: 0, y: 0, w: 12, h: 3 });
      // The measures in sight: the ticked supplier stands right above them, so the picture shows all four ticks.
      await page.locator('#chk-meas-Revenue').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1_000);
      await captureDocsScreenshot(page, '300_20_drop-cube-widget.png');

      // ── CAPTURE 3 (300_00): the same numbers as a table and as a chart ───────
      // The same cube once more: revenue by supplier, as bars under the table. This is Step 5 of quickstart.mdx.
      await addCubeToCanvas(page, SAMPLE_CUBE_ID);
      await askCube(page, { dimensions: ['SupplierName'], measures: ['Revenue'] });
      await switchToWidget(page, 'chart');
      await placeWidget(page, { x: 0, y: 3, w: 12, h: 4 });
      await page.locator('#chk-meas-Revenue').scrollIntoViewIfNeeded();
      await page.waitForTimeout(2_000);
      await captureDocsScreenshot(page, '300_00_explore-data-canvas-overview.png');

      console.log('[DONE] All Canvas screenshots captured.');

      // ── Teardown (happy path): stop the Agora the user way + close the browser.
      //    The NUCLEAR docker down in `finally` ALWAYS runs too (the leak guarantee) —
      //    doing the graceful stop here means a hang-prone UI stop is only attempted
      //    when things went well. Same pattern as samples.screens.ts.
      await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
      externalBrowser = null;
      await SelfServicePortalsTestHelper.stopApp(
        new FluentTester(firstPage).gotoDataCanvas(),
        AGORA_APP_ID,
      );
    } finally {
      // ── CLEANUP ────────────────────────────────────────────────────────────
      // Close the external browser if an error above left it open (no-op on happy path).
      if (externalBrowser) {
        try {
          await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
        } catch (e) { console.error('Failed to close external browser:', e); }
      }
      // NUCLEAR + ALWAYS: synchronous `docker compose down` force-removes the Agora
      // stack, so it can NEVER be left running — on the happy path OR any thrown/hung
      // error above. No DB-connection cleanup needed (bundled Northwind SQLite).
      try {
        console.log('[CLEANUP] docker compose down — flowkraft/agora');
        SelfServicePortalsTestHelper.dockerComposeDownKeepImage('flowkraft/agora');
      } catch (e) { console.error('Failed to docker-compose down Agora:', e); }
    }
  },
);
