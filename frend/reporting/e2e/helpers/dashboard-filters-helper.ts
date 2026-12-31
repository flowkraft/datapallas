// ═══════════════════════════════════════════════════════════════════════════════
// dashboard-filters-helper.ts
// The filters of a dashboard, set up as a person does: open the dialog, find the column readers filter by, and change only what is not
// right yet. Whoever needs a filter that is about no column says what it asks for instead.
//
// What the dialog writes is the parameters DSL. A test about that code types it with `addFilterBarParam` (explore-data-test-helper).
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Locator, type Page } from '@playwright/test';
import type { FilterKind } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/filter-kinds';
import { readDay } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/filter-days';
import { pickOption } from './explore-data-test-helper';

export interface DashboardFilter {
  /** What its reader sees next to it. */
  label: string;
  /** Its name in SQL, `${id}`, where that is not the one its label gives it ("Order date" is `order_date`). */
  id?: string;
  /** The column readers filter by: `dash_demo.customers.segment`. */
  column?: string;
  /** What it asks for, where it is about no column, or not what the column gives by itself. */
  asks?: FilterKind;
  /** Its choices, where they are not the values of the column: a list of one's own ("low=Low, high") or a SELECT. */
  choices?: string;
  /** The column whose words stand for the values of `column`; '' for the values themselves. */
  shown?: string;
  /** One of the choices from a list (as it comes), one of a few buttons, or several. */
  pick?: 'one' | 'buttons' | 'several';
  /** What it starts with. A day as it is stored (`{dataToday:minus 30 days}`, `2026-01-31`), a period by its name (`last_90_days`) or by its two days. */
  startsWith?: string | number | boolean | string[];
  required?: boolean;
  /** What the values are that a SELECT answers, where they are not text. */
  values?: 'integer' | 'decimal' | 'date' | 'boolean';
}

/** Opens the dialog, adds these filters one after the other, and is done. Gives their names in SQL, in the same order. */
export async function addDashboardFilters(page: Page, filters: DashboardFilter[], captureBeforeDone?: () => Promise<void>): Promise<string[]> {
  await openFilters(page);
  const ids: string[] = [];
  for (const filter of filters) ids.push(await addFilter(page, filter));
  if (captureBeforeDone) await captureBeforeDone();
  await closeFilters(page);
  await expect(page.locator('#formReportParameters')).toBeVisible();
  return ids;
}

export async function openFilters(page: Page): Promise<void> {
  await page.locator('#btnConfigureFilters').click();
  await expect(page.locator('#dlgFilterBarConfig')).toBeVisible();
}

export async function closeFilters(page: Page): Promise<void> {
  await page.locator('#btnDoneFilters').click();
  await expect(page.locator('#dlgFilterBarConfig')).toBeHidden();
}

/** Takes a filter by its grip, in the dialog that is open, and lets it go on the place of another one. */
export async function moveFilter(page: Page, id: string, to: string): Promise<void> {
  const [from, there] = [(await page.locator(`#dragFilter-${id}`).boundingBox())!, (await page.locator(`#dragFilter-${to}`).boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(there.x + there.width / 2, there.y + there.height / 2, { steps: 15 });
  await page.mouse.up();
}

/** Adds one filter in the dialog that is open. Gives its name in SQL (of a period: of its first day). */
export async function addFilter(page: Page, filter: DashboardFilter): Promise<string> {
  const { column, asks, choices, shown, pick, required, values } = filter;
  const rows = page.locator('[id^="filterRow-"]');
  const many = await rows.count();
  await page.locator('#btnAddParameter').click();
  if (column) {
    // As it is looked for: the table and the column by their names, and the one it is meant.
    await page.keyboard.type(column.split('.').slice(-2).join(' '));
    await page.locator(`[id="itemColumn-${column}"]`).click();
  } else {
    await page.locator(`#btnAddFilter-${asks ?? 'list'}`).click();
  }
  await expect(rows).toHaveCount(many + 1);
  const row = rows.last();
  const nameNow = async () => (await row.getAttribute('id'))!.slice('filterRow-'.length);

  let id = await nameNow();
  const label = row.locator(`#inputParamLabel-${id}`);
  if ((await label.inputValue()) !== filter.label) {
    // The name in SQL follows the label while it is typed.
    await label.fill(filter.label);
    id = await nameNow();
  }
  const kind = row.locator(`#selectParamKind-${id}`);
  if (asks && (await kind.inputValue()) !== asks) {
    await kind.selectOption(asks);
    // A period has two names, of its first and its last day; what it becomes has one.
    id = await nameNow();
  }

  if (choices !== undefined) {
    const isSelect = /^\s*(SELECT|WITH)\b/i.test(choices);
    await row.locator(`#btnParamChoices-${id}-${isSelect ? 'sql' : 'own'}`).click();
    const box = row.locator(`#inputParamOptions-${id}`);
    await box.fill(choices);
    await box.press('Tab');
  }
  if (shown !== undefined) await pickOption(row.locator(`#selectParamShown-${id}`), shown);
  if (pick && pick !== 'one') await row.locator(`#btnParamPick-${id}-${pick === 'several' ? 'multiselect' : 'radio'}`).click();

  if ((filter.id !== undefined && filter.id !== id) || required || values) {
    await row.locator('#btnMoreFilterOptions').click();
    if (values) await pickOption(row.locator(`#selectParamType-${id}`), values);
    if (required) await row.locator(`#inputParamRequired-${id}`).check();
    if (filter.id !== undefined && filter.id !== id) {
      await row.locator(`#inputParamId-${id}`).fill(filter.id);
      // Enter where the cursor is: half a second after the last letter the name is taken over, and the box is called by it from then on.
      await page.keyboard.press('Enter');
      await expect(page.locator(`#inputParamId-${filter.id}`), 'the cursor stays in the box while the filter gets its name').toBeFocused();
      id = filter.id;
    }
  }
  if (filter.startsWith !== undefined) await startWith(row, id, filter.startsWith);
  return id;
}

/** What it starts with, by the control its kind has. */
async function startWith(row: Locator, id: string, start: string | number | boolean | string[]): Promise<void> {
  const box = row.locator(`#inputParamDefault-${id}`);
  const kind = await row.locator(`#selectParamKind-${id}`).inputValue();
  if (kind === 'yesno') return box.setChecked(start === true);
  if (kind === 'list') {
    if (!Array.isArray(start)) { await pickOption(box, String(start)); return; }
    await pickOption(box, 'some');
    for (const value of start) await row.locator(`[id="inputParamDefault-${id}-${value}"]`).check();
    return;
  }
  if (kind === 'period') {
    if (!Array.isArray(start)) { await pickOption(box, String(start)); return; }
    await pickOption(box, 'own');
    await row.locator(`#inputParamDefault-${id}-from`).fill(start[0]);
    await row.locator(`#inputParamDefault-${id}-to`).fill(start[1]);
    return;
  }
  if (kind === 'day') return startOnDay(row, id, String(start));
  await box.fill(String(start));
  await box.press('Tab');
}

/** A day of the list, one counted from today, or one of the calendar. */
async function startOnDay(row: Locator, id: string, stored: string): Promise<void> {
  const box = row.locator(`#inputParamDefault-${id}`);
  const day = readDay(stored);
  if (day.is === 'own') {
    await pickOption(box, 'own');
    await row.locator(`#inputParamDefault-${id}-day`).fill(day.day);
  } else if (day.is === 'ago') {
    await pickOption(box, 'ago');
    await row.locator(`#inputParamDefault-${id}-many`).fill(String(day.many));
    await row.locator(`#inputParamDefault-${id}-many`).press('Tab');
    await pickOption(row.locator(`#inputParamDefault-${id}-unit`), day.unit);
    if (day.unit !== 'day') await pickOption(row.locator(`#inputParamDefault-${id}-at`), day.at);
  } else {
    await pickOption(box, stored);
  }
}
