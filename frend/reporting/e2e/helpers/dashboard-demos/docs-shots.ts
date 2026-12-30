// ═══════════════════════════════════════════════════════════════════════════════
// docs-shots.ts
// The pictures of the docs page "Dashboards" (`content/docs/bi-analytics/dashboards.mdx` of the website) that are not of a tour.
//
// The first dashboard of that page IS the sample Country Sales; its steps are the pictures of its tour (`tour-shots.ts`). The rest the test
// that rebuilds the sample (`canvas-dashboard-demos.spec.ts`) takes after it, with `E2E_DD_SCREENSHOTS=1`, into `public/images/docs/dashboards/`.
// ═══════════════════════════════════════════════════════════════════════════════

import * as path from 'path';
import type { Page } from '@playwright/test';

import { DOCS_IMAGES_DIR } from '../../utils/docs-screenshot-helper';
import { RECIPES } from '../../dashboard-demos/recipes';
import { getLastWidgetId, openDataTab, openDisplayTab, selectWidget } from '../explore-data-test-helper';
import { SHOT_VIEWPORT, hideCanvasToasts } from './build-shots';
import { withFreshCanvas } from './canvas-mechanics-helper';
import { shotWithRings, takeOwnCodeShots } from './own-code-shots';
import { runSteps } from './recipe-runner';

/** `canvasUrl`: the canvas of Country Sales, built and published. */
export async function takeDocsShots(page: Page, canvasUrl: string): Promise<void> {
  const part = async (file: string, selector: string) => {
    await page.waitForTimeout(800);
    await page.locator(selector).screenshot({ path: path.join(DOCS_IMAGES_DIR, 'dashboards', file) });
  };

  await page.setViewportSize(SHOT_VIEWPORT);
  await page.goto(canvasUrl);
  await hideCanvasToasts(page);
  await page.locator('#btnDashboardSettings').click();
  await part('settings.png', '#dashboardSettings');
  await page.locator('#btnCloseDashboardSettings').click();
  await page.locator('#btnShareDashboard').click();
  await page.locator('#btnCreateShareLink').waitFor();
  await part('share.png', '#shareDialog');
  await page.locator('#btnShareClose').click();

  // What a widget begins with: a cube or a table, in the list on the left.
  await withFreshCanvas(page, 'Docs: cubes and tables', async () => {
    await hideCanvasToasts(page);
    await page.setViewportSize({ ...SHOT_VIEWPORT, height: 720 });
    await page.locator('#txtSchemaSearch').fill('sales'); // both lists are long: with a word searched, both are in sight
    await shotWithRings(page, 'cubes-and-tables.png', { Cube: '#btnCube-online-sales', Table: '[id="btnTable-dash_demo.sales_targets"]' }, 'div:has(> div > #btnLeftTabData)');
  });

  // Revenue per month, on the table of the orders: the steps of the demo Sales Overview.
  const { steps } = RECIPES['02-dd-sales-overview'];
  const from = steps.findIndex((step) => 'key' in step && step.key === 'w-dd02-chart-revenue-per-month');
  const placed = steps.findIndex((step, i) => i > from && step.kind === 'place');
  await withFreshCanvas(page, 'Docs: a widget on a table', async () => {
    await hideCanvasToasts(page);
    await runSteps(page, [...steps.slice(0, 2), ...steps.slice(from, placed)], 'docs-table-widget');
    await selectWidget(page, await getLastWidgetId(page));
    await page.setViewportSize({ ...SHOT_VIEWPORT, height: 1_000 });
    await openDataTab(page);
    await part('table-data-tab.png', '#configPanel');
    await openDisplayTab(page);
    await page.setViewportSize({ ...SHOT_VIEWPORT, height: 690 }); // as high as what is on it
    await part('table-display-tab.png', '#configPanel');
  });

  await takeOwnCodeShots(page);
  await page.setViewportSize(SHOT_VIEWPORT);
}
