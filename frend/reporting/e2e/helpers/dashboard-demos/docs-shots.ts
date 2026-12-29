// ═══════════════════════════════════════════════════════════════════════════════
// docs-shots.ts
// The pictures of the docs page "Dashboards" (`content/docs/bi-analytics/dashboards.mdx` of the website).
//
// The first dashboard of that page IS the sample Country Sales, step by step. So the test that rebuilds the sample
// (`canvas-dashboard-demos.spec.ts`) takes the page's pictures on the way, with `E2E_DD_SCREENSHOTS=1`, into
// `public/images/docs/dashboards/`. With the switch off nothing here does anything.
// ═══════════════════════════════════════════════════════════════════════════════

import * as path from 'path';
import type { Page } from '@playwright/test';

import { DOCS_IMAGES_DIR, captureDocsScreenshot } from '../../utils/docs-screenshot-helper';
import { RECIPES } from '../../dashboard-demos/recipes';
import { captureStep, leaveWidgets } from '../canvas-pictures-helper';
import { getLastWidgetId, openDataTab, openDisplayTab, selectWidget } from '../explore-data-test-helper';
import { SHOT_VIEWPORT, hideCanvasToasts } from './build-shots';
import { withFreshCanvas } from './canvas-mechanics-helper';
import type { Step } from './recipe';
import { runSteps, shotsEnabled } from './recipe-runner';

const OUT = path.join(DOCS_IMAGES_DIR, 'dashboards');

/** The widgets of Country Sales the page shows, and what must be in sight on the Data tab beside each. */
const WIDGETS: Record<string, { file: string; evidence: string }> = {
  'w-kpi-net': { file: 'first-value.png', evidence: '#chk-meas-NetSales' },
  'w-orders-channel': { file: 'first-chart.png', evidence: '#chk-dim-Channel' },
  'w-net-category': { file: 'first-table.png', evidence: '#chk-dim-Category' },
  'w-live-shop': { file: 'cube-for-readers.png', evidence: '#chkCubeShowInDashboard' },
};

export interface DocsShots {
  /** `runRecipe`'s `capture` for the recipe of Country Sales. */
  capture(step: Step): Promise<void>;
  /** What the page shows beside its first dashboard: sharing it, and a widget on a plain table. */
  finish(): Promise<void>;
}

export function createDocsShots(page: Page): DocsShots {
  if (!shotsEnabled()) return { capture: async () => {}, finish: async () => {} };

  let key = '';
  let canvasUrl = '';
  const shot = (file: string) => captureDocsScreenshot(page, file, OUT);
  const part = async (file: string, selector: string) => {
    await page.waitForTimeout(800);
    await page.locator(selector).screenshot({ path: path.join(OUT, file) });
  };

  return {
    async capture(step) {
      if ('key' in step && step.key) key = step.key;

      if (step.kind === 'settings') {
        await page.setViewportSize(SHOT_VIEWPORT);
        await hideCanvasToasts(page);
        await page.waitForTimeout(2_000); // saved
        await shot('new-canvas.png');
        await page.locator('#btnDashboardSettings').click();
        await part('settings.png', '#dashboardSettings');
        await page.locator('#btnCloseDashboardSettings').click();
      }
      if (step.kind === 'filters') {
        await page.locator('#btnConfigureFilters').click();
        await part('country-filter.png', '#dlgFilterBarConfig');
        await page.locator('#btnDoneFilters').click();
      }
      if (step.kind === 'place' && WIDGETS[key]) {
        const { file, evidence } = WIDGETS[key];
        await captureStep(page, await getLastWidgetId(page), evidence, () => shot(file));
      }
      if (step.kind === 'publish') {
        canvasUrl = page.url();
        await leaveWidgets(page);
        await page.setViewportSize({ ...SHOT_VIEWPORT, height: 1080 });
        await page.waitForTimeout(1_500);
        await shot('finished.png');
        await page.setViewportSize(SHOT_VIEWPORT);
      }
    },

    async finish() {
      await page.goto(canvasUrl);
      await page.locator('#btnShareDashboard').click();
      await page.locator('#btnCreateShareLink').waitFor();
      await part('share.png', '#shareDialog');
      await page.locator('#btnShareClose').click();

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
        await page.setViewportSize(SHOT_VIEWPORT);
      });
    },
  };
}
