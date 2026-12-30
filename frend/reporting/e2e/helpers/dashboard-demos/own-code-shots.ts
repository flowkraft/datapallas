// ═══════════════════════════════════════════════════════════════════════════════
// own-code-shots.ts
// The pictures of "When Clicks Are Not Enough" on the docs page "Dashboards": a custom widget with SQL and HTML of one's own, and Finetune with
// SQL and with a script. The code is read from the page itself, so what a reader copies is what the pictures show.
// ═══════════════════════════════════════════════════════════════════════════════

import * as fs from 'fs';
import * as path from 'path';
import type { Page } from '@playwright/test';

import { DOCS_IMAGES_DIR } from '../../utils/docs-screenshot-helper';
import { addTableToCanvas, addWidgetFromQuery, getLastWidgetId, runGroovyScript, runSqlQuery, selectWidget, switchToWidget, waitForWidgetData, writeOwnHtml } from '../explore-data-test-helper';
import { placeWidget } from '../widget-place-helper';
import { setChart, setWidgetTitle } from '../widget-settings-helper';
import { hideCanvasToasts } from './build-shots';
import { withFreshCanvas } from './canvas-mechanics-helper';
import { runSteps } from './recipe-runner';

const PAGE = path.resolve(DOCS_IMAGES_DIR, '../../../content/docs/bi-analytics/dashboards.mdx');

/** The code under a heading of the page. */
function codeOf(heading: string, language: 'sql' | 'html' | 'groovy'): string {
  const section = fs.readFileSync(PAGE, 'utf8').split(`\n### ${heading}\n`)[1]?.split('\n### ')[0];
  const code = section?.split(`\n\`\`\`${language}\n`)[1]?.split('\n```')[0];
  if (!code) throw new Error(`the page has no ${language} under "${heading}"`);
  return code;
}

/** A picture, of the page or of a `part` of it, with a ring around each control that is used, and on it the number of its step or its name. */
export async function shotWithRings(page: Page, file: string, controls: Record<string, string>, part?: string): Promise<void> {
  await page.waitForTimeout(1_500);
  await page.evaluate(({ steps, labelAt }) => {
    Object.entries(steps).forEach(([step, selector]) => {
      const box = document.querySelector(selector)!.getBoundingClientRect();
      const ring = document.createElement('div');
      ring.className = 'docs-ring';
      ring.style.cssText = `position:fixed;z-index:99999;left:${box.left - 4}px;top:${box.top - 4}px;width:${box.width + 8}px;height:${box.height + 8}px;border:3px solid #fbbf24;border-radius:8px;pointer-events:none`;
      ring.innerHTML = `<b style="position:absolute;${labelAt};min-width:22px;height:22px;padding:0 6px;box-sizing:border-box;border-radius:11px;background:#fbbf24;color:#2b1a00;font:700 13px/22px sans-serif;text-align:center">${step}</b>`;
      document.body.append(ring);
    });
  }, { steps: controls, labelAt: part ? 'left:calc(100% + 14px);top:50%;transform:translateY(-50%)' : 'left:-13px;top:-17px' });
  // The rings of a part have their labels on its right: they cover nothing of it.
  const clip = part && (await page.locator(part).boundingBox())!;
  await page.screenshot({ path: path.join(DOCS_IMAGES_DIR, 'dashboards', file), ...(clip && { clip: { ...clip, width: clip.width + 84 } }) });
  await page.evaluate(() => document.querySelectorAll('.docs-ring').forEach((ring) => ring.remove()));
}

/** The table a widget started from, in sight in the list on the left. */
async function onTheLeft(page: Page, table: string): Promise<string> {
  const row = `[id="btnTable-${table}"]`;
  await page.locator(row).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  return row;
}

export async function takeOwnCodeShots(page: Page): Promise<void> {
  const viewport = { width: 1360, height: 800 };
  /** As high as the editor and the button under it need. */
  const higher = { ...viewport, height: 920 };
  const OWN = 'Custom Widget: Your Own SQL and HTML';
  await withFreshCanvas(page, 'Orders to Spain', async () => {
    await page.setViewportSize(viewport);
    await hideCanvasToasts(page);
    await addWidgetFromQuery(page);
    const id = await getLastWidgetId(page);
    await placeWidget(page, { x: 0, y: 0, w: 12, h: 5 });
    await selectWidget(page, id);
    await runSqlQuery(page, codeOf(OWN, 'sql'));
    await waitForWidgetData(page, id);
    await shotWithRings(page, 'gantt-sql.png', { 1: '#btnAddFromQuery', 2: '#sqlEditorContainer', 3: '#btnRunSqlQuery' });
    await switchToWidget(page, 'html');
    await setWidgetTitle(page, 'Orders to Spain, from the click to the door');
    await writeOwnHtml(page, codeOf(OWN, 'html'));
    await page.locator('.cm-scroller:has(#htmlEditorInput)').evaluate((list) => list.scrollTo({ top: 0 }));
    await shotWithRings(page, 'gantt-html.png', { 1: '#btnAddFromQuery', 4: '#btnVisualizeAs-html', 5: '#btnDisplayTab', 6: '.cm-editor:has(#htmlEditorInput)' });
    // What readers see: the widget without the title bar of the canvas.
    await page.locator('#btnEditPreview').click();
    await page.waitForTimeout(1_500);
    const { x, y, width, height } = (await page.locator('.react-grid-item').boundingBox())!;
    const titleBar = 32;
    await page.screenshot({ path: path.join(DOCS_IMAGES_DIR, 'dashboards', 'gantt.png'), clip: { x: x + 2, y: y + titleBar, width: width - 4, height: height - titleBar - 2 } });
  });

  await withFreshCanvas(page, 'Best Sellers', async () => {
    await page.setViewportSize(higher);
    await hideCanvasToasts(page);
    await runSteps(page, [
      { kind: 'filters', filters: [{ label: 'Country', column: 'cube_demo.shop_customers.country' }] },
      { kind: 'pickTable', key: 'w', table: 'cube_demo.shop_products' },
    ], 'docs-finetune');
    const id = await getLastWidgetId(page);
    await placeWidget(page, { x: 0, y: 0, w: 12, h: 4 });
    await selectWidget(page, id);
    await runSqlQuery(page, codeOf('Finetune: The SQL Behind Every Widget', 'sql'));
    await switchToWidget(page, 'tabulator');
    await setWidgetTitle(page, 'The best seller of each category');
    await page.locator('#btnDataTab').click();
    await shotWithRings(page, 'best-sellers-sql.png', { 1: await onTheLeft(page, 'cube_demo.shop_products'), 2: '#btnQueryTab-finetune', 3: '#sqlEditorContainer', 4: '#btnRunSqlQuery' });
  });

  await withFreshCanvas(page, 'Next Three Months', async () => {
    await page.setViewportSize(higher);
    await hideCanvasToasts(page);
    await addTableToCanvas(page, 'dash_demo.orders');
    const id = await getLastWidgetId(page);
    await selectWidget(page, id);
    await runGroovyScript(page, codeOf('Finetune: Script - When (Just) SQL Is Not Enough', 'groovy'));
    await switchToWidget(page, 'chart');
    await setChart(page, { type: 'bar', stacked: 'on' });
    await setWidgetTitle(page, 'Revenue per month, and the next three');
    await placeWidget(page, { x: 0, y: 0, w: 12, h: 5 });
    await page.locator('#btnDataTab').click();
    await shotWithRings(page, 'forecast-script.png', { 1: await onTheLeft(page, 'dash_demo.orders'), 2: '#btnQueryTab-finetune', 3: '#btnQueryLanguage-script', 4: '#scriptEditorContainer', 5: '#btnRunScript' });
  });
}
