// ═══════════════════════════════════════════════════════════════════════════════
// canvas-pictures-helper.ts
// What the walkthroughs that draw the pictures of the docs and the blog have in common on the Canvas: the widget a step is about gets a
// blue ring while its picture is taken, and the panel beside it shows what makes it.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Page } from '@playwright/test';

import { openDataTab, selectWidget } from './explore-data-test-helper';

/** Takes a picture with a blue ring around a widget. The ring is a shadow of the tile itself, so nothing around it cuts it off. */
export async function withRing(page: Page, widgetId: string, take: () => Promise<void>): Promise<void> {
  const ring = (shadow: string) => page.locator(`[id="widget-${widgetId}"]`).evaluate((tile, value) => {
    (tile as HTMLElement).style.transition = value ? 'none' : '';
    (tile as HTMLElement).style.boxShadow = value;
  }, shadow);
  await ring('0 0 0 4px #2563eb, 0 0 24px rgba(37, 99, 235, 0.45)');
  await take();
  await ring('');
}

/** The picture of one step: the widget with its ring, and beside it on the Data tab what makes it (`evidence`: a ticked field, the SQL). */
export async function captureStep(page: Page, widgetId: string, evidence: string, take: () => Promise<void>): Promise<void> {
  await selectWidget(page, widgetId);
  await openDataTab(page);
  await page.locator(evidence).scrollIntoViewIfNeeded();
  await page.waitForTimeout(1_000);
  await withRing(page, widgetId, take);
}

/** Leaves the last widget with a click beside the widgets, at the top of the canvas: the finished dashboard, with none of them outlined. */
export async function leaveWidgets(page: Page): Promise<void> {
  const canvas = page.locator('#canvasGridArea');
  await canvas.evaluate((area) => area.scrollTo({ top: 0 }));
  await canvas.click({ position: { x: 4, y: 4 } });
  await expect(page.locator('#configPanel')).toHaveCount(0);
  await page.waitForTimeout(2_000);
}
