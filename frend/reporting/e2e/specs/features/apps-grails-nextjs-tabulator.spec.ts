import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';

// ============================================================
// TABULATOR GALLERY E2E TESTS
// Verifies each rb-tabulator example loads and renders data
// on both Grails and Next.js playgrounds, plus Configuration
// and Usage tabs.
//
// Scope: Our web component fetches data and renders a table, and
// an example that is about doing something (pages from the server,
// undo, moving rows, pasting, ...) does it: see SHOWS.
// Out of scope: Tabulator.js internal features (virtual DOM,
// responsive hiding, etc.) — those are Tabulator's job.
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
 * Tabulator examples with expected minimum row counts.
 * Row counts derived from tab-examples-script.groovy.
 * All the tables of the page, in its order (Layout → Data → Interaction → Advanced → Theming).
 */
const EXAMPLES: { id: string; minRows: number }[] = [
  // ── Layout ──
  { id: 'virtualDomVertical', minRows: 15 },
  { id: 'virtualDomHorizontal', minRows: 5 },
  { id: 'fitToData', minRows: 5 },
  { id: 'fitToDataAndFill', minRows: 5 },
  { id: 'fitToDataAndStretchLastColumn', minRows: 5 },
  { id: 'fitTableAndColumnsToData', minRows: 5 },
  { id: 'fitToWidth', minRows: 7 },
  { id: 'responsiveLayout', minRows: 7 },
  { id: 'responsiveLayoutCollapsedList', minRows: 5 },
  { id: 'automaticColumnGeneration', minRows: 5 },
  { id: 'resizableColumns', minRows: 5 },
  { id: 'resizeGuides', minRows: 6 },
  { id: 'columnGroups', minRows: 5 },
  { id: 'verticalColumnHeaders', minRows: 5 },
  { id: 'rowHeader', minRows: 6 },
  { id: 'frozenColumns', minRows: 7 },
  { id: 'frozenRows', minRows: 13 },
  { id: 'nestedDataTrees', minRows: 2 },
  { id: 'formatters', minRows: 7 },
  { id: 'persistentConfiguration', minRows: 6 },
  { id: 'columnCalculations', minRows: 7 },
  { id: 'noColumnHeaders', minRows: 6 },
  { id: 'rtlTextDirection', minRows: 5 },
  { id: 'formattedNumbers', minRows: 5 },

  // ── Data ──
  { id: 'ajaxProgressiveLoading', minRows: 5 },
  { id: 'dataReactivity', minRows: 5 },
  { id: 'editableData', minRows: 5 },
  { id: 'validateUserInput', minRows: 5 },
  { id: 'filterDataInHeader', minRows: 10 },
  { id: 'sorters', minRows: 8 },
  { id: 'groupingData', minRows: 5 },
  { id: 'pagination', minRows: 5 },
  { id: 'serverSidePagination', minRows: 10 },

  // ── Interaction ──
  { id: 'selectableRows', minRows: 5 },
  { id: 'selectableRowsWithTickbox', minRows: 3 },
  { id: 'selectableCellRange', minRows: 5 },
  { id: 'selectableCellRangeWithClipboard', minRows: 3 },
  { id: 'spreadsheet', minRows: 5 },
  { id: 'multisheetSpreadsheet', minRows: 5 },
  { id: 'spreadsheetWithClipboard', minRows: 5 },
  { id: 'movableRows', minRows: 6 },
  { id: 'movableRowsWithGroups', minRows: 6 },
  { id: 'movableRowsBetweenTables', minRows: 5 },
  { id: 'movableRowsBetweenElements', minRows: 5 },
  { id: 'clipboard', minRows: 5 },
  { id: 'interactionHistory', minRows: 5 },

  // ── Advanced ──
  { id: 'localization', minRows: 5 },

  // ── Theming ──
  { id: 'themeDefault', minRows: 5 },
  { id: 'themeSimple', minRows: 5 },
  { id: 'themeMidnight', minRows: 5 },
  { id: 'themeModern', minRows: 5 },
  { id: 'themeSiteDark', minRows: 5 },
  { id: 'themeBootstrap3', minRows: 5 },
  { id: 'themeBootstrap4', minRows: 5 },
  { id: 'themeBootstrap5', minRows: 5 },
  { id: 'themeSemanticUi', minRows: 5 },
  { id: 'themeBulma', minRows: 5 },
  { id: 'themeMaterialize', minRows: 5 },
];

/**
 * Assert that an rb-tabulator web component rendered with data.
 */
async function assertTabulatorRendered(
  page: Page,
  example: { id: string; minRows: number },
): Promise<void> {
  const { id, minRows } = example;

  // 1. Our web component is present and visible
  await expect(page.locator(`#rb-${id}`)).toBeVisible({ timeout: 20000 });
  console.log(`  #rb-${id} web component visible PASSED`);

  // 2. Tabulator initialized — .tabulator-tableholder is Tabulator's main container
  const card = page.locator(`#example-${id}`);
  await expect(
    card.locator('.tabulator-tableholder').first(),
  ).toBeVisible({ timeout: 20000 });
  console.log(`  #example-${id} Tabulator initialized PASSED`);

  // 3. Data loaded — .tabulator-row elements represent rendered data rows
  await expect(card.locator('.tabulator-row').first()).toBeVisible({ timeout: 20000 });
  const rowCount = await card.locator('.tabulator-row').count();
  expect(rowCount).toBeGreaterThanOrEqual(minRows);
  console.log(`  #example-${id} data rendered: ${rowCount} rows (expected >=${minRows}) PASSED`);
}

// ============================================================
// WHAT EACH EXAMPLE IS ABOUT
// Rows alone do not say that Undo undoes. These examples are used the way a person uses them, through the ids
// rb-tabulator gives its rows and cells: tabRow-<example>-<n>, tabCell-<example>-<n>-<field>, tabHeading-<example>-<field>.
// ============================================================

const cell = (page: Page, example: string, row: number, field: string): Locator =>
  page.locator(`#tabCell-${example}-${row}-${field}`);

/** The rows of a table, however many of them are drawn. */
const rowsOf = (page: Page, id: string): Locator => page.locator(`#${id} .tabulator-table > .tabulator-row`);

/** What Tabulator writes under the rows: "Showing 1-10 of 500 rows". */
const counterOf = (page: Page, example: string): Locator => page.locator(`#rb-${example} .tabulator-page-counter`);

/** Drags a row by its middle and lets it go over the middle of `target`. */
async function dragRow(page: Page, row: Locator, target: Locator): Promise<void> {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' })); // and with it the target beside it
  const [from, to] = [(await row.boundingBox())!, (await target.boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(400); // Tabulator takes a short press for a click
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
}

/** The rows of the pages this example asks the server for, from now on. */
function pagesAskedBy(page: Page, example: string): { page: number; rows: number; url: string }[] {
  const asked: { page: number; rows: number; url: string }[] = [];
  page.on('response', async (response) => {
    const url = new URL(response.url());
    if (!url.pathname.endsWith('/reports/tab-examples/data') || url.searchParams.get('componentId') !== example) return;
    const answer = await response.json().catch(() => ({ data: [] }));
    asked.push({ page: Number(url.searchParams.get('page')), rows: answer.data.length, url: decodeURIComponent(url.search) });
  });
  return asked;
}

const SHOWS: Record<string, (page: Page) => Promise<void>> = {
  async formattedNumbers(page) {
    const id = 'formattedNumbers';
    await expect(cell(page, id, 0, 'revenue')).toHaveText('$184,201');
    await expect(cell(page, id, 0, 'margin')).toHaveText('31%');
    await expect(cell(page, id, 0, 'visits')).toHaveText('48.2K');
    await expect(cell(page, id, 0, 'last_order')).toHaveText('Nov 2026');
    await expect(cell(page, id, 0, 'revenue')).toHaveCSS('background-image', /gradient/);
    const colorOf = (row: number) => cell(page, id, row, 'margin').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await colorOf(4), 'a margin of 12% is marked').not.toBe(await colorOf(0));
    const totals = page.locator(`#rb-${id} .tabulator-calcs-bottom`);
    await expect(totals.locator('[tabulator-field="revenue"]')).toHaveText('$358,781');
    await expect(totals.locator('[tabulator-field="margin"]')).toHaveText('24.4%');
    await expect(totals.locator('[tabulator-field="visits"]')).toHaveText('162.7K');
  },

  async ajaxProgressiveLoading(page) {
    const id = 'ajaxProgressiveLoading';
    const asked = pagesAskedBy(page, id);
    const holder = page.locator(`#rb-${id} .tabulator-tableholder`);
    await expect(async () => {
      await holder.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(cell(page, id, 39, 'name')).toHaveText('Reva Joshi', { timeout: 500 });
    }).toPass({ timeout: 20000 });
    await expect.poll(() => asked.length, { message: 'scrolling down asked the server for more rows' }).toBeGreaterThan(0);
    expect(asked.every((one) => one.page > 1 && one.rows < 40), 'the next pages, never all the rows').toBe(true);
  },

  async dataReactivity(page) {
    const id = 'dataReactivity';
    await page.click('#btnAddRow');
    await expect(rowsOf(page, `rb-${id}`)).toHaveCount(6);
    await expect(cell(page, id, 5, 'name')).toHaveText('Tomás Reyes');
    await page.click('#btnRemoveRow');
    await expect(rowsOf(page, `rb-${id}`)).toHaveCount(5);
    await page.click('#btnRenameFirstRow');
    await expect(cell(page, id, 0, 'name')).toHaveText('Updated Nora Keane');
  },

  async serverSidePagination(page) {
    const id = 'serverSidePagination';
    const asked = pagesAskedBy(page, id);
    await expect(counterOf(page, id)).toHaveText('Showing 1-10 of 500 rows');
    await page.click(`#${id}_btnTabulatorPage-2`);
    await expect(cell(page, id, 0, 'id')).toHaveText('11');
    await expect(counterOf(page, id)).toHaveText('Showing 11-20 of 500 rows');
    // sorted over all 500 rows, not over the ten on the page; the largest number first
    await page.click(`#tabHeading-${id}-id .tabulator-col-title`);
    await expect(cell(page, id, 0, 'id')).toHaveText('500');
    await page.locator(`#tabHeadingFilter-${id}-name`).pressSequentially('keane');
    await expect(counterOf(page, id)).toHaveText('Showing 1-10 of 20 rows');
    await expect(cell(page, id, 0, 'name')).toHaveText('Nora Keane');
    await expect(cell(page, id, 0, 'id')).toHaveText('476');
    expect(Math.max(...asked.map((one) => one.rows)), 'the browser never gets more than its page').toBe(10);
  },

  async spreadsheet(page) {
    const id = 'spreadsheet';
    await expect(page.locator(`#tabHeading-${id}-A`)).toContainText('A');
    await expect(cell(page, id, 0, 'A')).toHaveText('9937');
    await cell(page, id, 0, 'B').dblclick();
    await page.keyboard.type('42');
    await page.keyboard.press('Enter');
    await expect(cell(page, id, 0, 'B')).toHaveText('42');
  },

  async multisheetSpreadsheet(page) {
    const id = 'multisheetSpreadsheet', tab = (name: string) => page.locator(`#rb-${id} .tabulator-spreadsheet-tab`, { hasText: name });
    await expect(cell(page, id, 0, 'A')).toHaveText('9937');
    await tab('Second Sheet').click();
    await expect(cell(page, id, 0, 'B')).toHaveText('8665');
    await tab('Third Sheet').click();
    await expect(cell(page, id, 0, 'A')).toHaveText('6359');
    await expect(rowsOf(page, `rb-${id}`)).toHaveCount(5);
  },

  async spreadsheetWithClipboard(page) {
    const id = 'spreadsheetWithClipboard';
    await cell(page, id, 0, 'A').click();
    await cell(page, id, 1, 'A').click({ modifiers: ['Shift'] });
    await page.keyboard.press('Control+C');
    await cell(page, id, 0, 'B').click();
    await page.keyboard.press('Control+V');
    await expect(cell(page, id, 0, 'B')).toHaveText('9937');
    await expect(cell(page, id, 1, 'B')).toHaveText('2380');
  },

  async movableRowsBetweenTables(page) {
    const id = 'movableRowsBetweenTables';
    await dragRow(page, page.locator(`#tabRow-${id}-0`), page.locator('#receiver .tabulator'));
    await expect(cell(page, `${id}Receiver`, 0, 'name')).toHaveText('Nora Keane');
    await expect(rowsOf(page, `rb-${id}`), 'the row left the first table').toHaveCount(4);
  },

  async movableRowsBetweenElements(page) {
    const id = 'movableRowsBetweenElements';
    await dragRow(page, page.locator(`#tabRow-${id}-1`), page.locator('#drop-element'));
    await expect(page.locator('#drop-element li')).toHaveText(['Marco Vidal']);
  },

  async clipboard(page) {
    const id = 'clipboard';
    await cell(page, id, 0, 'name').click();
    await page.keyboard.press('Control+C');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.trim().split('\n').map((line) => line.split('\t')[0])).toEqual(
      ['Name', 'Nora Keane', 'Marco Vidal', 'Priya Sharma', 'Leo Tanaka', 'Clara Jensen']);
    await page.evaluate(() => navigator.clipboard.writeText('Name\tProgress\nAmara Osei\t83\nRhys Keller\t29'));
    await page.keyboard.press('Control+V');
    await expect(rowsOf(page, `rb-${id}`)).toHaveCount(2);
    await expect(cell(page, id, 0, 'name')).toHaveText('Amara Osei');
    await expect(cell(page, id, 1, 'progress')).toHaveText('29');
  },

  async interactionHistory(page) {
    const id = 'interactionHistory', name = cell(page, id, 0, 'name');
    await name.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Nora Byrne');
    await page.keyboard.press('Enter');
    await expect(name).toHaveText('Nora Byrne');
    await page.click('#btnUndo');
    await expect(name).toHaveText('Nora Keane');
    await page.click('#btnRedo');
    await expect(name).toHaveText('Nora Byrne');
  },

  async localization(page) {
    const id = 'localization', next = page.locator(`#${id}_btnTabulatorPage-next`);
    for (const [button, heading, nextPage] of [
      ['#btnGerman', 'Fortschritt', 'Nächste'], ['#btnFrench', 'Progression', 'Suivant'], ['#btnEnglish', 'Progress', 'Next'],
    ]) {
      await page.click(button);
      await expect(page.locator(`#tabHeading-${id}-progress .tabulator-col-title`)).toHaveText(heading);
      await expect(next).toHaveText(nextPage);
    }
  },
};

/** The line under the headings, the second row and its text, as the browser shows them. */
const lookOf = (page: Page, example: string): Promise<string[]> =>
  page.locator(`#rb-${example}`).evaluate((el) => {
    const shown = (part: string) => getComputedStyle(el.querySelector(part)!);
    const row = shown('.tabulator-row-even');
    return [shown('.tabulator-header').borderBottom, row.backgroundColor, row.color];
  });

const LOOKS: Record<string, string[]> = {
  themeSimple: ['1px solid rgb(153, 153, 153)', 'rgb(255, 255, 255)', 'rgb(51, 51, 51)'],
  themeMidnight: ['1px solid rgb(153, 153, 153)', 'rgb(68, 68, 68)', 'rgb(255, 255, 255)'],
  themeModern: ['3px solid rgb(55, 89, 215)', 'rgb(98, 124, 224)', 'rgb(51, 51, 51)'],
  themeSiteDark: ['3px solid rgb(63, 180, 73)', 'rgb(32, 32, 32)', 'rgb(255, 255, 255)'],
  themeBootstrap3: ['2px solid rgb(221, 221, 221)', 'rgba(0, 0, 0, 0)', 'rgb(51, 51, 51)'],
  themeBootstrap4: ['2px solid rgb(222, 226, 230)', 'rgb(249, 249, 249)', 'rgb(51, 51, 51)'],
  themeBootstrap5: ['2px solid rgb(222, 226, 230)', 'rgb(233, 236, 239)', 'rgb(51, 51, 51)'],
  themeSemanticUi: ['1px solid rgba(34, 36, 38, 0.1)', 'rgb(255, 255, 255)', 'rgb(51, 51, 51)'],
  themeBulma: ['2px solid rgb(219, 219, 219)', 'rgba(0, 0, 0, 0)', 'rgb(54, 54, 54)'],
  themeMaterialize: ['1px solid rgba(0, 0, 0, 0.12)', 'rgb(255, 255, 255)', 'rgb(51, 51, 51)'],
};

// ============================================================
// TEST SUITE
// ============================================================

test.describe('Tabulator Gallery Tests', () => {
  for (const app of PLAYGROUND_APPS) {
    electronBeforeAfterAllTest(
      `${app.name}: All tabulator examples render with data`,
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
            await SelfServicePortalsTestHelper.createExternalBrowser(false, {}, { permissions: ['clipboard-read', 'clipboard-write'] });
          externalBrowser = browser;
          page.setDefaultTimeout(20000); // a click on what is not there fails, instead of waiting as long as the test may take

          const baseUrl =
            app.appName === 'grails'
              ? SelfServicePortalsTestHelper.GRAILS_BASE_URL
              : SelfServicePortalsTestHelper.NEXT_BASE_URL;

          await SelfServicePortalsTestHelper.waitForServerReady(page, baseUrl);

          // ── Navigate to /tabulator gallery ──
          console.log(
            `\n=== [${app.name}] Tabulator Gallery: Testing ${EXAMPLES.length} examples ===\n`,
          );
          await page.goto(`${baseUrl}/tabulator`, { timeout: 30000 });
          await page.waitForLoadState('networkidle');
          await expect(page.locator('h4')).toContainText('Data Tables');
          console.log(`${app.name}: Data Tables page loaded ✓`);

          // ── Examples tab: test each example ──
          await SelfServicePortalsTestHelper.assertGalleryShows(page, EXAMPLES.map((example) => example.id));
          for (const example of EXAMPLES) {
            await assertTabulatorRendered(page, example);
          }

          // ── What an example is about, done and looked at ──
          for (const [id, shows] of Object.entries(SHOWS)) {
            await shows(page);
            console.log(`  #example-${id} does what it is about PASSED`);
          }
          for (const [id, look] of Object.entries(LOOKS)) {
            expect(await lookOf(page, id), `the look of ${id}`).toEqual(look);
          }
          expect(await lookOf(page, 'themeDefault'), 'without a theme a table looks like its page').toEqual(await lookOf(page, 'fitToData'));
          console.log(`  ${Object.keys(LOOKS).length} themes, each with its own look PASSED`);

          // ── Data identity spot-checks ──
          console.log('\n  --- Data Identity Spot-Checks ---');

          // frozenRows: the summary row "*** TOTALS ***"
          const frozenText = await page
            .locator('#example-frozenRows .tabulator-row')
            .first()
            .textContent();
          expect(frozenText).toContain('TOTALS');
          console.log('  #example-frozenRows data identity: contains "TOTALS" summary row PASSED');

          // fitToData: "Nora Keane" — first person in fillData
          const fitText = await page
            .locator('#example-fitToData .tabulator-row')
            .first()
            .textContent();
          expect(fitText).toContain('Nora Keane');
          console.log('  #example-fitToData data identity: first row contains "Nora Keane" PASSED');

          // rtlTextDirection: Arabic name
          const rtlText = await page.locator('#example-rtlTextDirection').textContent();
          expect(rtlText).toContain('طارق نصر');
          console.log('  #example-rtlTextDirection data identity: contains Arabic name PASSED');

          // formatters: "Nora Keane" with known progress/rating data
          const formattersText = await page.locator('#example-formatters').textContent();
          expect(formattersText).toContain('Nora Keane');
          console.log('  #example-formatters data identity: contains "Nora Keane" PASSED');

          // ── Configuration tab ──
          console.log('\n  --- Page Tabs ---');
          await page.click('#config-tab');
          await page.waitForTimeout(500);
          await expect(page.locator('#configCode')).not.toContainText('Loading configuration...', { timeout: 10000 });
          const configText = await page.locator('#configCode').textContent();
          expect(configText?.length).toBeGreaterThan(50);
          expect(configText?.toLowerCase()).toMatch(/tabulator|columns|field|title/i);
          console.log('  #config-tab Configuration tab: DSL loaded (length > 50, contains tabulator keywords) PASSED');

          // ── Usage tab ──
          await page.click('#usage-tab');
          await page.waitForTimeout(300);
          const usageText = await page.locator('#usageCode').textContent();
          expect(usageText).toContain('rb-tabulator');
          console.log('  #usage-tab Usage tab: contains "rb-tabulator" HTML snippet PASSED');

          console.log(
            `\n=== [${app.name}] Tabulator Gallery: ALL ${EXAMPLES.length} PASSED ✓ ===\n`,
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
