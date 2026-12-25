// ═══════════════════════════════════════════════════════════════════════════════
// widget-place-helper.ts
// Puts a widget where it belongs on the canvas, with the mouse: its corner is pulled until it has the right size, its header is dragged to
// the right place, and where the place is out of sight the wheel is turned while the button is held. The window stays as it is, and so does
// the canvas behind the screen: nothing is written past the mouse.
//
// A new widget comes below all the others, and one with a single number beside the one before it while there is room. So a dashboard is built the way it is read, each widget put in its place before the next is
// added; then nothing that stands already has to move again.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Page } from '@playwright/test';

import { getLastWidgetId } from './explore-data-test-helper';

/** A place on the canvas, in the twelve columns and the rows of its grid. */
export interface GridPos { x: number; y: number; w: number; h: number }

const COLUMNS = 12;
const ROW = 80;
/** Between two widgets, and around them all. */
const GAP = 12;
/** So near its edge the canvas scrolls by itself while a widget is held there: the wheel is turned further in. */
const EDGE = 60;

/** How many pixels a column takes, gap included: the settings panel beside the canvas leaves it more room or less. */
async function columnOf(page: Page): Promise<number> {
  const grid = await page.locator('#canvasGrid').boundingBox();
  if (!grid) throw new Error('there is no widget on the canvas');
  return (grid.width - GAP) / COLUMNS;
}

/** Where a widget stands now. */
export async function placeOf(page: Page, widgetId: string): Promise<GridPos> {
  const column = await columnOf(page);
  const [grid, tile] = [await page.locator('#canvasGrid').boundingBox(), await page.locator(`[id="widgetDragHandle-${widgetId}"]`).boundingBox()];
  if (!grid || !tile) throw new Error(`the widget ${widgetId} is not on the canvas`);
  return {
    x: Math.round((tile.x - grid.x - GAP) / column),
    y: Math.round((tile.y - grid.y - GAP) / (ROW + GAP)),
    w: Math.round((tile.width + GAP) / column),
    h: Math.round((tile.height + GAP) / (ROW + GAP)),
  };
}

const written = ({ x, y, w, h }: GridPos): string => `column ${x}, row ${y}, ${w} wide and ${h} high`;

/** Gives a widget its size and its place; the one added last, unless another is named. */
export async function placeWidget(page: Page, to: GridPos, id?: string): Promise<void> {
  const widgetId = id ?? await getLastWidgetId(page);
  let is = await placeOf(page, widgetId);
  // The grid keeps a widget inside its columns: one that gets smaller is sized and then moved, one that grows is moved and then sized. What
  // is still not right after that, because the others made room, is put right as a person does it: once more.
  for (let round = 0; round < 3; round++) {
    const steps = to.w <= is.w ? [resize, move] : [move, resize];
    for (const step of steps) {
      await step(page, widgetId, is, to);
      is = await placeOf(page, widgetId);
    }
    if (written(is) === written(to)) return;
  }
  throw new Error(`the widget ${widgetId} belongs at ${written(to)}, and stands at ${written(is)}`);
}

async function resize(page: Page, widgetId: string, is: GridPos, to: GridPos): Promise<void> {
  if (is.w === to.w && is.h === to.h) return;
  const grip = page.locator(`[id="widgetResizeGrip-${widgetId}"]`);
  await grip.scrollIntoViewIfNeeded();
  await drag(page, await middleOf(page, `[id="widgetResizeGrip-${widgetId}"]`), (to.w - is.w) * await columnOf(page), (to.h - is.h) * (ROW + GAP));
}

async function move(page: Page, widgetId: string, is: GridPos, to: GridPos): Promise<void> {
  if (is.x === to.x && is.y === to.y) return;
  // A line that separates has no header: it is taken anywhere.
  const header = `[id="widgetHeader-${widgetId}"], [id="widgetDivider-${widgetId}"]`;
  await page.locator(header).scrollIntoViewIfNeeded();
  const { x, y } = await middleOf(page, header);
  const { x: left } = (await page.locator(header).boundingBox())!;
  await drag(page, { x: Math.min(x, left + 40), y }, (to.x - is.x) * await columnOf(page), (to.y - is.y) * (ROW + GAP));
}

/** The middle of something that has just been scrolled to, once it stands still. */
async function middleOf(page: Page, selector: string): Promise<{ x: number; y: number }> {
  let before = '';
  for (let i = 0; i < 20; i++) {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} is not on the page`);
    if (JSON.stringify(box) === before) return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    before = JSON.stringify(box);
    await page.waitForTimeout(120);
  }
  throw new Error(`${selector} does not stand still`);
}

/** Drags from a point by so many pixels of the canvas: sideways, then up or down as far as the window shows, and the rest with the wheel. */
async function drag(page: Page, from: { x: number; y: number }, right: number, down: number): Promise<void> {
  const area = page.locator('#canvasGridArea');
  const shown = (await area.boundingBox())!;
  const scrolled = () => area.evaluate((e) => e.scrollTop);
  const x = from.x + right;
  const y = Math.min(Math.max(from.y + down, shown.y + EDGE), shown.y + shown.height - EDGE);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const start = await scrolled();
  if (right) await page.mouse.move(x, from.y, { steps: 12 });
  await page.mouse.move(x, y, { steps: 12 });
  let left = 0;
  for (let turn = 0; turn < 40; turn++) {
    const top = await scrolled();
    left = from.y + down - y - (top - start);
    if (Math.abs(left) < 1) break;
    await page.mouse.wheel(0, Math.sign(left) * Math.min(Math.abs(left), 240));
    await page.waitForTimeout(120);
    // The widget comes along with the next move of the hand.
    await page.mouse.move(x, y + (turn % 2 ? 0 : 1));
    if ((await scrolled()) === top) break;
  }
  left = from.y + down - y - ((await scrolled()) - start);
  await page.mouse.move(x, y + left, { steps: 3 });
  await page.mouse.up();
  await page.locator('.react-grid-placeholder').waitFor({ state: 'detached', timeout: 10_000 });
  // It glides into its place.
  await page.waitForTimeout(350);
}
