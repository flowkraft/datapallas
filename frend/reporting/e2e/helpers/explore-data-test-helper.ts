import { expect, type Locator, type Page, type Request } from '@playwright/test';
import _ from 'lodash';
import { Helpers } from '../utils/helpers';

// ── Types ─────────────────────────────────────────────────────────────────────

export type WidgetType =
  | 'chart' | 'tabulator' | 'pivot' | 'value'
  | 'map'   | 'sankey'   | 'gauge' | 'trend'
  | 'progress' | 'detail'   | 'html';

/** What a number of a question can be shown as (the "Show as" list). */
export type Reading = 'plain' | 'share' | 'runningTotal' | 'moving' | 'change' | 'rank';

/** How text is delivered into CodeMirror editors.
 *   - "paste" (default): keyboard.insertText() — single input event, no per-char slowMo cost.
 *   - "typed": paste all but the last 2 chars, then type the last 2 char-by-char.
 *     Exercises the keystroke path for one representative assertion per suite. */
export type EditorInputMode = 'paste' | 'typed';

// ── Constants ─────────────────────────────────────────────────────────────────

export const WEB_COMPONENT: Record<WidgetType, string> = {
  tabulator: 'rb-tabulator',
  chart:     'rb-chart',
  pivot:     'rb-pivot-table',
  value:     'rb-value',
  map:       'rb-map',
  sankey:    'rb-sankey',
  gauge:     'rb-gauge',
  trend:     'rb-trend',
  progress:  'rb-progress',
  detail:    'rb-detail',
  html:      'rb-html',
};

// ── Connection helpers ────────────────────────────────────────────────────────

/** Mirrors ConnectionsTestHelper.createAndAssertNewDatabaseConnection's code formula. */
export function toConnectionCode(connectionName: string, vendor: string): string {
  return `db-${_.kebabCase(connectionName)}-${vendor}`;
}

/**
 * How many days the `cube_demo` data was moved when it was loaded
 * (`cube_demo.demo_info.shift_days`): a fresh installation is "today", so every date of the demo
 * is the date of the frozen data plus these days. A truth about the data as shipped - "425 deals
 * closed on or before 31 January 2026" - is asked at the date moved by the same days, so it holds
 * on whatever day the package was made. A count that does not depend on a calendar date is not
 * touched. Read from the connection the test itself uses, so the data and the shift cannot differ.
 */
export async function demoShiftDays(page: Page, connectionCode: string): Promise<number> {
  return page.evaluate(async (connectionId) => {
    const r = await fetch('/api/dp/queries/run-sql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connectionId, params: {}, paramTypes: {},
        sql: 'SELECT shift_days FROM cube_demo.demo_info',
      }),
    });
    const payload = await r.json();
    return Number((payload.data as Record<string, unknown>[])[0].shift_days);
  }, connectionCode);
}

/** A calendar day (`YYYY-MM-DD`) moved by whole days. */
export function shiftedDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Select a DB connection by name + vendor and wait for the schema to load. */
export async function selectConnection(
  page: Page,
  connectionName: string,
  vendor: string,
): Promise<void> {
  await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('#selectConnection').selectOption(toConnectionCode(connectionName, vendor));
  await page.locator('#schemaBrowserTablesList').waitFor({ state: 'visible', timeout: 15_000 });
}

// ── Canvas lifecycle helpers ──────────────────────────────────────────────────

/** Navigate to the canvas list, create a fresh canvas, and optionally rename it. It starts as somebody's first one does: a new canvas has
 *  the connection, the currency, the formats and the colors its author chose last, and those of the test before are nobody's choice here.
 *  Does NOT select a connection — call selectConnection() afterwards. */
export async function createFreshCanvas(
  page: Page,
  canvasUrl: string,
  name?: string,
): Promise<void> {
  await Helpers.signInBrowserContext(page.context());
  await page.goto(canvasUrl);
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#btnNewCanvas').waitFor({ state: 'visible', timeout: 15_000 });
  await page.evaluate(() => ['rb-last-dashboard', 'rb-last-connection'].forEach((key) => localStorage.removeItem(key)));
  await page.locator('#btnNewCanvas').click();
  await page.waitForURL(/\/explore-data\/[^/]+$/, { timeout: 15_000 });
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 10_000 });
  if (name) await nameCanvas(page, name);
}

export async function nameCanvas(page: Page, name: string): Promise<void> {
  await page.locator('#btnCanvasName').click();
  await page.locator('#txtDashboardName').waitFor({ state: 'visible', timeout: 3_000 });
  await page.locator('#txtDashboardName').fill(name);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
}

/** Click a table in SchemaBrowser: the canvas gets a widget that shows it.
 *  Uses attribute selector so table names with spaces (e.g. "Order Details") work. */
export async function addTableToCanvas(page: Page, tableName: string): Promise<void> {
  await page.locator(`[id="btnTable-${tableName}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`[id="btnTable-${tableName}"]`).click();
  await panelIsThere(page);
}

/** The panel of the widget that was just added is there, and the widget shows what it was added with. A canvas full of widgets takes its time. */
async function panelIsThere(page: Page): Promise<void> {
  await page.locator('#visualizeAsSection').waitFor({ state: 'visible', timeout: 45_000 });
  await waitForAnswer(page);
}

/** Click a cube in SchemaBrowser: the canvas gets a cube-backed widget. The new widget defaults to the `pivot` type and renders the
 *  rb-cube-renderer in the query-builder panel; use selectCubeFields next
 *  to pick dimensions/measures, then optionally switchToWidget to change type. */
export async function addCubeToCanvas(page: Page, cubeId: string): Promise<void> {
  await page.locator(`[id="btnCube-${cubeId}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`[id="btnCube-${cubeId}"]`).click();
  await panelIsThere(page);
  await page.locator('#cubeQueryBuilderRenderer').waitFor({ state: 'visible', timeout: 15_000 });
}

/**
 * Open the joined-table folders a spec is about to tick in.
 *
 * The field tree opens with the joined tables collapsed (the design's default view), so a field
 * from a join is not visible until its `grp-join-…` folder is clicked. A folder that is already
 * open is left alone: its field is visible, and a second click would close it again.
 */
export async function openCubeFolders(page: Page, fieldIds: string[]): Promise<void> {
  await page.locator('#cubeQueryBuilderRenderer').waitFor({ state: 'visible', timeout: 15_000 });
  for (const fieldId of fieldIds) {
    const field = page.locator(`#${fieldId}`);
    if (await field.isVisible().catch(() => false)) continue;
    const folders = await page.locator('[id^="grp-join-"]').all();
    for (const folder of folders) {
      await folder.click();
      if (await field.isVisible().catch(() => false)) break;
      await folder.click(); // not this folder: leave it as it was
    }
    await field.waitFor({ state: 'visible', timeout: 10_000 });
  }
}

/** What is asked of a cube, field by field. */
export interface CubeQuestion {
  dimensions: string[];
  measures: string[];
  segments?: string[];
  /** The part of a date a dimension is asked by. */
  granularities?: Record<string, string>;
  /** Values picked in a field's own filter, all except the picked ones, or the two ends of its range. */
  filters?: Array<{ member: string; operator: 'in' | 'notIn' | 'between'; values: string[] }>;
  /** The tree sorts by one field at a time. */
  order?: { member: string; dir: 'asc' | 'desc' };
  limit?: number;
}

/** Ticks these fields in the tree of the cube, one after the other, and unticks whatever else was ticked. */
export async function selectCubeFields(page: Page, dimensions: string[], measures: string[]): Promise<void> {
  await askCube(page, { dimensions, measures });
}

/** Asks a cube the way a person does: ticks its fields, then the part of a date, the filters, the order and how many rows. */
export async function askCube(page: Page, ask: CubeQuestion): Promise<void> {
  await openDataTab(page);
  const tree = page.locator('#cubeQueryBuilderRenderer');
  await tree.waitFor({ state: 'visible', timeout: 15_000 });
  const cubeAnswered = watchCubeSql(page);
  const wanted = [
    ...ask.dimensions.map((name) => `chk-dim-${name}`),
    ...ask.measures.map((name) => `chk-meas-${name}`),
    ...(ask.segments ?? []).map((name) => `chk-seg-${name}`),
  ];
  const ticked = () => tree.locator('input[id^="chk-dim-"]:checked, input[id^="chk-meas-"]:checked, input[id^="chk-seg-"]:checked')
    .evaluateAll((boxes) => boxes.map((box) => box.id));
  for (const id of await ticked()) if (!wanted.includes(id)) await page.locator(`[id="${id}"]`).uncheck();
  for (const id of wanted) {
    await openCubeFolders(page, [id]);
    await page.locator(`[id="${id}"]`).check();
  }
  for (const [member, part] of Object.entries(ask.granularities ?? {})) await pickOption(page.locator(`[id="gran-${member}"]`), part);
  for (const filter of ask.filters ?? []) await filterCubeField(page, filter.member, filter.operator, filter.values);
  if (ask.order) {
    // Each click goes on to the next way: none, largest first, smallest first.
    const { member, dir } = ask.order;
    for (let click = 0; click < (dir === 'desc' ? 1 : 2); click++) await page.locator(`[id="btnOrder-${member}"]`).click();
  }
  if (ask.limit !== undefined) {
    await page.locator('#inputCubeLimit').fill(String(ask.limit));
    await page.locator('#inputCubeLimit').press('Enter');
  }
  await cubeAnswered();
}

/** The filter of one field of a cube: its values ticked in the list, or the two ends of its range typed. */
async function filterCubeField(page: Page, member: string, operator: 'in' | 'notIn' | 'between', values: string[]): Promise<void> {
  await openCubeFolders(page, [`btnFilter-${member}`]);
  await page.locator(`[id="btnFilter-${member}"]`).click();
  await page.locator('#cubeFilterPopover').waitFor({ state: 'visible', timeout: 10_000 });
  if (operator === 'between') {
    for (const [end, value] of [['from', values[0]], ['to', values[1]]] as const) if (value) await page.locator(`[id="${member}__${end}"]`).fill(value);
  } else {
    // Few values are ticked right there, more of them in a window of their own.
    const list = page.locator(`#cubeFilterValues, [id="${member}"]`);
    await list.waitFor({ state: 'visible', timeout: 15_000 });
    const hasWindow = (await list.getAttribute('id')) === member;
    if (hasWindow) await list.click();
    for (const value of values) await page.locator(`[id="${member}_cb_${value.replace(/[^a-zA-Z0-9_-]/g, '_')}"]`).check();
    if (hasWindow) await page.locator(`[id="${member}_btnOk"]`).click();
    if (operator === 'notIn') await page.locator('#chkFilterLeavesOut').check();
  }
  await page.locator('#btnFilterApply').click();
}

/** "Viewers pick the fields": the cube itself is published, its tree of fields with it, which moves onto the canvas. */
export async function showTheCubeItself(page: Page): Promise<void> {
  const ticked = () => page.locator('[id^="chk-meas-"]:checked, [id^="chk-dim-"]:checked').evaluateAll((all) => all.map((one) => one.id).sort());
  const before = await ticked();
  await page.locator('#chkCubeShowInDashboard').check();
  await expect(page.locator('#cubeOnCanvasNote')).toBeVisible({ timeout: 10_000 });
  // The same tree, now on the canvas, and what was ticked in it is ticked still.
  await expect.poll(ticked, { timeout: 15_000 }).toEqual(before);
}

/** The answer of the selected widget is there. A question made by clicks runs by itself; a box is read a moment after the typing stops. */
export async function waitForAnswer(page: Page): Promise<void> {
  await page.waitForTimeout(800);
  const widgetId = await page.locator('#widgetActive').getAttribute('data-widget-id');
  await page.locator(`[id="widgetLoading-${widgetId}"]`).waitFor({ state: 'detached', timeout: 60_000 });
  await page.waitForTimeout(400);
}

/**
 * Called before the question to a cube changes; what it gives back waits for the answer. The widget takes the change over when the server
 * has written the SQL of the cube, its rows of "Dashboard filters" included, and until then nothing on the page says that it waits.
 */
function watchCubeSql(page: Page): () => Promise<void> {
  const open = new Set<Request>();
  const asked = (request: Request) => { if (/\/cubes\/[^/]+\/sql$/.test(request.url())) open.add(request); };
  const answered = (request: Request) => { open.delete(request); };
  page.on('request', asked).on('requestfinished', answered).on('requestfailed', answered);
  return async () => {
    do {
      await expect.poll(() => open.size, { message: 'the server has written the SQL of the cube', timeout: 60_000 }).toBe(0);
      await waitForAnswer(page);
    } while (open.size > 0);
    page.off('request', asked).off('requestfinished', answered).off('requestfailed', answered);
  };
}

/** A widget as the canvas has saved it: the selected one, unless another is named. The canvas saves itself a moment after each change. */
export async function savedWidget(page: Page, widgetId?: string): Promise<{ id: string; type: string; displayConfig: Record<string, unknown>; dataSource?: Record<string, unknown> } | undefined> {
  return page.evaluate(async (wanted) => {
    const id = wanted ?? document.getElementById('widgetActive')?.dataset.widgetId;
    const canvas = await (await fetch(`/api/dp/canvases/${location.pathname.split('/').pop()}`)).json();
    return JSON.parse(canvas.state || '{}').widgets?.find((w: { id: string }) => w.id === id);
  }, widgetId);
}

/** Add a UI element (text block, divider, iframe) as a self-contained operation.
 *  Switches the left panel to the "UI Elements" tab, adds the element, optionally
 *  fills text content, then switches back to the "Data Source" tab so the main
 *  table-driven flow is uninterrupted. Adding a UI element is a secondary flow
 *  and should never leave the panel in a state that breaks subsequent
 *  `addTableToCanvas` / `addWidget` calls. */
export async function addUIElement(
  page: Page,
  type: 'text' | 'divider' | 'iframe' | 'slicer',
  options?: { textContent?: string },
): Promise<void> {
  await page.click('#btnLeftTabElements');
  await page.click(`#btnAddElement-${type}`);
  if (options?.textContent !== undefined) {
    await page.locator('#txtWidgetTextContent').fill(options.textContent);
  }
  await page.click('#btnLeftTabData');
}

/**
 * A slicer on one field of a table, added the way a person adds one: UI Elements, then the
 * table, when it is not there already, and the field. Returns the slicer widget's id, which is
 * also what its own ids carry (`slicer-<id>`, `slicerValue-<id>-<value>`).
 */
export async function addSlicer(page: Page, table: string, field: string): Promise<string> {
  await addUIElement(page, 'slicer');
  const id = await getLastWidgetId(page);
  // The slicer reads a table, like any other widget: the same picker, the same query builder.
  // It starts with the table most widgets of the canvas read.
  const startsWith = (await page.locator('#btnPickTableOrCube').innerText()).trim();
  if (startsWith !== table.split('.').pop()) await pickVisualTable(page, table);
  const pick = page.locator('#selectSlicerField');
  await pick.waitFor({ state: 'visible', timeout: 10_000 });
  // The field list is the table's columns, and they arrive with the schema.
  await pick.locator(`option[value="${field}"]`).waitFor({ state: 'attached', timeout: 30_000 });
  await pickOption(pick, field);
  await page.locator(`[id="slicer-${id}"]`).waitFor({ state: 'visible', timeout: 30_000 });
  return id;
}

// ── One list ──────────────────────────────────────────────────────────────────

/** Chooses in a list of the Canvas, as a person does: what stands there already is left alone. A value that is not there is a failure that says
 *  what the list does offer. */
export async function pickOption(select: Locator, value: string): Promise<void> {
  await select.waitFor({ state: 'visible', timeout: 10_000 });
  if ((await select.inputValue()) === value) return;
  try {
    await select.selectOption(value, { timeout: 10_000 });
  } catch (e) {
    const offered = await select.locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value)).catch(() => [] as string[]);
    throw new Error(`cannot pick '${value}' in ${select}: it offers [${offered.join(', ')}]\n${(e as Error).message}`);
  }
}

// ── Editor helpers ────────────────────────────────────────────────────────────

/** Type text into the focused CodeMirror editor.
 *  "paste" (default) issues a single insertText — no per-char slowMo cost.
 *  "typed" pastes all but the last 2 chars then types the remainder char-by-char. */
export async function enterTextIntoEditor(
  page: Page,
  text: string,
  mode: EditorInputMode = 'paste',
): Promise<void> {
  if (mode === 'typed' && text.length > 2) {
    await page.keyboard.insertText(text.slice(0, -2));
    await page.keyboard.type(text.slice(-2));
  } else {
    await page.keyboard.insertText(text);
  }
}

/** Writes the HTML of the selected widget, one that is "Your own HTML", in place of what stands there. It is drawn a moment after. */
export async function writeOwnHtml(page: Page, html: string): Promise<void> {
  await openDisplayTab(page);
  await page.locator('#htmlEditorInput').fill(html);
}

/**
 * The lines of a CodeMirror editor (`#<inputId>`). It draws only the ones in sight, each as one child of its input; the whole of a long
 * text is in the document behind them. The input's text content alone runs the lines together, which a DSL cannot be pasted back from.
 */
export async function editorLines(page: Page, inputId: string): Promise<string[]> {
  return page.locator(`[id="${inputId}"]`).evaluate((input) => {
    const text: string | undefined = (input as any).cmTile?.root?.view?.state.doc.toString();
    return text === undefined ? Array.from(input.children).map((line) => line.textContent ?? '') : text.split('\n');
  });
}

/** Puts a widget on the canvas for whoever starts with a query of their own: it opens in Finetune, with nothing asked yet. */
export async function addWidgetFromQuery(page: Page): Promise<void> {
  await page.locator('#btnAddFromQuery').click();
  await page.locator('#btnRunSqlQuery').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Writes SQL in Finetune, over what is there, and leaves it at that: it has not run. */
export async function writeSqlQuery(
  page: Page,
  sql: string,
  inputMode: EditorInputMode = 'paste',
): Promise<void> {
  await openQuerySide(page, 'finetune');
  await page.locator('#btnQueryLanguage-sql').click();
  const editor = page.locator('#sqlEditorInput');
  await editor.waitFor({ state: 'visible', timeout: 5_000 });
  await editor.click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, sql, inputMode);
  // Dismiss any CodeMirror autocomplete popup left visible after typing
  // (e.g. the keyword popover that fires on "DESC", "ORDER", "SELECT").
  // If the popup is still on screen when we click Run, the click is
  // intercepted by the popup overlay and the test hangs at this point —
  // exactly the behavior the user observed (manually clicking the editor
  // unblocked it because that click dismissed the popover).
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}

/** Writes SQL in Finetune, over what is there, and runs it. */
export async function runSqlQuery(
  page: Page,
  sql: string,
  inputMode: EditorInputMode = 'paste',
): Promise<void> {
  await writeSqlQuery(page, sql, inputMode);
  await page.locator('#btnRunSqlQuery').click();
  await waitForAnswer(page);
}

/** One of the two sides of a question: the clicks, or the text of them. */
async function openQuerySide(page: Page, side: 'visual' | 'finetune'): Promise<void> {
  await openDataTab(page);
  await page.locator(`#btnQueryTab-${side}`).click();
}

/** Goes to the clicks of the widget. SQL that clicks can say is there as clicks. */
export async function goToVisualTab(page: Page): Promise<void> {
  await openQuerySide(page, 'visual');
  await page.locator('#btnPickTableOrCube').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Looks from Visual at the SQL of the clicks, and goes back: looking changes nothing. Gives the SQL. */
export async function glanceAtFinetune(page: Page): Promise<string> {
  await openQuerySide(page, 'finetune');
  await page.locator('#btnQueryLanguage-sql[aria-pressed="true"]').waitFor({ state: 'visible', timeout: 15_000 });
  const sql = (await editorLines(page, 'sqlEditorInput')).join('\n');
  expect(sql.trim(), 'the SQL of the clicks').not.toBe('');
  await goToVisualTab(page);
  return sql;
}

/** Looks from Finetune at the clicks that say the same, and goes back: looking changes nothing, the text is as it was. Gives what Visual says about the text, if anything. */
export async function glanceAtVisual(page: Page): Promise<string | null> {
  await openDataTab(page);
  const input = await page.locator('#btnQueryLanguage-script[aria-pressed="true"]').isVisible() ? 'scriptEditorInput' : 'sqlEditorInput';
  const before = await editorLines(page, input);
  await goToVisualTab(page);
  const note = page.locator('#visualNote');
  const says = await note.isVisible() ? await note.textContent() : null;
  await page.locator('#btnQueryTab-finetune').click();
  await page.locator(`#${input}`).waitFor({ state: 'visible', timeout: 15_000 });
  expect(await editorLines(page, input), 'the text after a look at the clicks').toEqual(before);
  return says;
}

/** Writes a script in Finetune, over what is there, and runs it. */
export async function runGroovyScript(
  page: Page,
  script: string,
  inputMode: EditorInputMode = 'paste',
): Promise<void> {
  await openQuerySide(page, 'finetune');
  await page.locator('#btnQueryLanguage-script').click();
  const editor = page.locator('#scriptEditorInput');
  await editor.waitFor({ state: 'visible', timeout: 5_000 });
  await editor.click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, script, inputMode);
  // Same autocomplete-dismiss as runSqlQuery — the Groovy mode editor
  // also pops keyword/identifier completions while typing.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.locator('#btnRunScript').click();
  await waitForAnswer(page);
}

// ── Widget helpers ────────────────────────────────────────────────────────────

/** Pick what the selected widget is shown as. Every type is in the grid whatever the data is; one the data does not fit is
 *  disabled, and the click waits until its button is not. */
export async function switchToWidget(page: Page, widgetType: WidgetType): Promise<void> {
  await page.locator(`#btnVisualizeAs-${widgetType}`).click({ timeout: 10_000 });
  await page.waitForTimeout(1_000);
}

/** What "Visualize as" offers for the data of the selected widget: the type marked as the best, and all that fit. HTML of one's own fits any data and is not one of them. */
export async function visualizeAs(page: Page): Promise<{ best: string[]; fits: string[] }> {
  return page.locator('#visualizeAsSection').evaluate((section) => {
    const buttons = Array.from(section.querySelectorAll('[id^="btnVisualizeAs-"]:not(#btnVisualizeAs-html)'));
    const types = (some: Element[]) => some.map((button) => button.id.replace('btnVisualizeAs-', ''));
    return {
      best: types(buttons.filter((button) => (button.textContent ?? '').includes('fits this data best'))),
      fits: types(buttons.filter((button) => !(button.textContent ?? '').includes(' needs '))),
    };
  });
}

/** The tab of the panel with the question of the widget. Each helper opens the tab it needs, and leaves it open: nobody goes back for nothing. */
export async function openDataTab(page: Page): Promise<void> {
  await openTab(page, '#btnDataTab');
}

/** The tab of the panel with what the widget looks like. */
export async function openDisplayTab(page: Page): Promise<void> {
  await openTab(page, '#btnDisplayTab');
}

async function openTab(page: Page, id: string): Promise<void> {
  const tab = page.locator(id);
  // The panel of a slicer is one page, with its table and its settings together.
  const onePage = page.locator('#configPanel:not(:has(#btnDataTab)) #btnQueryTab-visual');
  await tab.or(onePage).first().waitFor({ state: 'visible', timeout: 15_000 });
  if ((await tab.count()) > 0 && (await tab.getAttribute('aria-pressed')) !== 'true') await tab.click();
}

/**
 * A control of the tab that is open. One that most people do not need for this widget waits under "More options", which is opened when the
 * control is not in sight.
 */
export async function reach(page: Page, selector: string): Promise<Locator> {
  const control = page.locator(selector).first();
  await control.or(page.locator('#btnMoreOptions')).first().waitFor({ state: 'visible', timeout: 15_000 });
  if (!(await control.isVisible())) await openMoreOptions(page);
  await control.waitFor({ state: 'visible', timeout: 5_000 });
  return control;
}

/** Opens "More options" of the tab that is open. Open already: nothing to do. */
export async function openMoreOptions(page: Page): Promise<void> {
  const more = page.locator('#moreOptions');
  await more.waitFor({ state: 'attached', timeout: 10_000 });
  if (!(await more.evaluate((e) => (e as HTMLDetailsElement).open))) await page.locator('#btnMoreOptions').click();
}

/** Assert the newest widget draws the web component of its type, visible in the canvas. */
export async function assertWidgetRenders(page: Page, widgetType: WidgetType): Promise<void> {
  const el = page.locator(`[id="widgetViz-${await getLastWidgetId(page)}"]`);
  await el.waitFor({ state: 'visible', timeout: 20_000 });
  await expect(el).toBeVisible();
  expect(await el.evaluate((viz) => viz.tagName.toLowerCase()), `the widget draws a ${widgetType}`)
    .toBe(WEB_COMPONENT[widgetType]);
}

/** Click the widget header strip (16px above the web component) to select the widget.
 *  Direct locator.click() fails because react-grid-drag-handle absorbs events — real
 *  OS-level mouse events via page.mouse bypass that. */
export async function clickWidgetHeader(page: Page, widgetType: WidgetType): Promise<void> {
  const wc = page.locator(`[id="widgetViz-${await getLastWidgetId(page)}"]`);
  await wc.waitFor({ state: 'visible', timeout: 10_000 });
  const box = await wc.boundingBox();
  if (!box) throw new Error(`[clickWidgetHeader] bounding box null for ${widgetType}`);
  const cx = box.x + box.width / 2;
  const cy = box.y - 16;
  await page.mouse.move(cx, cy);
  await page.waitForTimeout(100);
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(500);
}

// ── Summarize / Visual-query helpers ─────────────────────────────────────────

/** Opens the list of columns behind the control `opener` (an id). Every step has the same one. */
async function openColumns(page: Page, opener: string): Promise<Locator> {
  await page.locator(`[id="${opener}"]`).click();
  const list = page.locator('#pickColumn');
  await list.waitFor({ state: 'visible', timeout: 5_000 });
  return list;
}

/** Whether this is in the box already, by itself or from before: then nobody opens its list. */
const isIn = async (page: Page, box: string, value: string): Promise<boolean> => (await page.locator(`[id="${box}"]`).getAttribute('value')) === value;

/**
 * Picks a column in the list behind `opener`, the id of a box or a button: `country_code` of the table itself, `customer.country_code` of a table
 * it is linked with. What is not in sight is searched for, as a person does.
 */
export async function pickColumn(page: Page, opener: string, column: string): Promise<void> {
  if (await isIn(page, opener, column)) return;
  const list = await openColumns(page, opener);
  const item = page.locator(`[id="itemColumn-${column}"]`);
  if (!(await item.isVisible())) await list.locator('input').fill(column.split('.').pop()!);
  await item.click();
  await list.waitFor({ state: 'detached', timeout: 15_000 });
}

/** Picks what that list has beside the columns: `*` for all rows, `(a number)`, the id of a filter of the dashboard. */
export async function pickInstead(page: Page, opener: string, value: string): Promise<void> {
  if (await isIn(page, opener, value)) return;
  const list = await openColumns(page, opener);
  await page.locator(`[id="itemInstead-${value}"]`).click();
  await list.waitFor({ state: 'detached', timeout: 5_000 });
}

/** What the list behind `opener` shows as it opens, under each of its headings; a list with one group has no heading: ''. */
export async function offeredIn(page: Page, opener: string): Promise<Record<string, string[]>> {
  const list = await openColumns(page, opener);
  const groups = await list.locator('[cmdk-group]').evaluateAll((all) => all.map((group) => [
    group.querySelector('[cmdk-group-heading]')?.textContent ?? '',
    Array.from(group.querySelectorAll('[id^="itemColumn-"], [id^="itemInstead-"]')).map((item) => item.id.replace(/^item(Column|Instead)-/, '')),
  ] as const));
  await page.keyboard.press('Escape');
  await list.waitFor({ state: 'detached', timeout: 5_000 });
  return Object.fromEntries(groups.map(([heading, items]) => [heading, [...items]]));
}

/**
 * Gives a value to a condition in whatever its box is: a list to pick from, values to tick, a calendar, or a box to type in.
 * The values of a column with few of them come a moment after the column is picked, and the box becomes their list.
 */
export async function setConditionValue(page: Page, id: string, value: string): Promise<void> {
  const box = page.locator(`[id="${id}"]`);
  await box.waitFor({ state: 'visible', timeout: 5_000 });
  await page.waitForTimeout(700);
  const tag = await box.evaluate((el) => el.tagName);
  if (tag === 'SELECT') await pickOption(box, value);
  else if (tag === 'INPUT') { await box.fill(value); await box.press('Enter'); }
  else for (const one of value.split(',').map((v) => v.trim())) await page.locator(`[id="${id}-${one}"]`).check();
}

/** Add one aggregation row in the Summarize UI. */
export async function addAggregation(
  page: Page,
  index: number,
  func: string,
  field: string,
): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddAggregation')).click();
  await changeAggregation(page, index, func, field);
}

/** Asks for another number in the place of the one at `index`. */
export async function changeAggregation(page: Page, index: number, func: string, field: string): Promise<void> {
  await openDataTab(page);
  await pickOption(page.locator(`#selectAggFunc-${index}`), func);
  if (field === '*') await pickInstead(page, `selectAggField-${index}`, '*');
  else await pickColumn(page, `selectAggField-${index}`, field);
  await page.waitForTimeout(300);
}

/**
 * Groups by a column: the ones that suit the widget are in sight, the others behind "… more", and there those of linked tables too
 * (`customer.country_code`). A date that is grouped by one of its parts already is taken once more, for another part. Gives the name the panel
 * has for it: the second part of a date and a column of a linked table get theirs from the Canvas.
 */
export async function addGroupBy(page: Page, col: string): Promise<string> {
  await openDataTab(page);
  await reach(page, '[id^="btnGroupBy-"], #btnMoreGroupBy');
  const names = () => page.locator('[id^="btnRemoveGroupBy-"]').evaluateAll((rows) => rows.map((row) => row.id.slice('btnRemoveGroupBy-'.length)));
  const before = await names();
  const chip = page.locator(`[id="btnGroupBy-${col}"]`);
  if (await chip.isVisible()) await chip.click();
  else await pickColumn(page, 'btnMoreGroupBy', col);
  await page.waitForTimeout(300);
  // Of a date the Canvas asks the data how many years or days there are, and groups by the part that fits.
  await page.locator('[id^="selectTimeBucket-"][aria-busy="true"]').waitFor({ state: 'detached', timeout: 15_000 });
  return (await names()).find((name) => !before.includes(name)) ?? col;
}

/** Picks another table for the selected widget, from the list at the top of its question. */
export async function pickVisualTable(page: Page, tableName: string): Promise<void> {
  await goToVisualTab(page);
  await page.locator('#btnPickTableOrCube').click();
  await page.locator(`[id="itemPickTable-${tableName}"]`).click();
  await waitForAnswer(page);
}

/** A custom widget that asks its rows by clicks: the only kind that offers "Your own HTML". */
export async function addCustomWidget(page: Page, tableName: string): Promise<void> {
  await addWidgetFromQuery(page);
  await pickVisualTable(page, tableName);
}

/** Picks a cube for the selected widget, from the same list. */
export async function pickVisualCube(page: Page, cubeId: string): Promise<void> {
  await goToVisualTab(page);
  await page.locator('#btnPickTableOrCube').click();
  await page.locator(`[id="itemPickCube-${cubeId}"]`).click();
  await page.locator('#cubeQueryBuilderRenderer').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Add one sort row in the Visual SortStep UI: pick a column and direction. */
export async function addVisualSort(
  page: Page,
  index: number,
  column: string,
  direction: 'ASC' | 'DESC' = 'ASC',
): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddSort')).click();
  await pickColumn(page, `selectSortCol-${index}`, column);
  await pickOption(page.locator(`#selectSortDir-${index}`), direction);
  await page.waitForTimeout(300);
}

/** Put a condition on the aggregate at `index` in the Visual SummarizeStep UI
 *  (F2): the comparison ('>', '>=', '<', '<=', '=' - the SQL sign, not the
 *  label the dropdown shows) and the number to compare to. The value box only
 *  exists once a comparison is picked, so the order here is the order the UI
 *  needs. Call AFTER addAggregation created that row, and the grouping: one
 *  number has no groups to keep. */
export async function setAggregationCondition(
  page: Page,
  index: number,
  operator: '>' | '>=' | '<' | '<=' | '=',
  value: string,
): Promise<void> {
  await openAggregation(page, index);
  await pickOption(page.locator(`#selectHavingOp-${index}`), operator);
  await page.locator(`#inputHavingValue-${index}`).fill(value);
  await page.locator(`#inputHavingValue-${index}`).press('Enter');
  await page.waitForTimeout(300);
}

/** Lets the number at `index` count only some of the rows: the returned orders beside all of them. */
export async function aggregateOnlyWhere(page: Page, index: number, column: string, operator: string, value?: string): Promise<void> {
  await openAggregation(page, index);
  await page.locator(`#btnAggWhere-${index}`).click();
  await pickColumn(page, `selectAggWhereCol-${index}`, column);
  await pickOption(page.locator(`#selectAggWhereOp-${index}`), operator);
  if (value !== undefined) await setConditionValue(page, `inputAggWhereValue-${index}`, value);
  await page.waitForTimeout(300);
}

/**
 * Asks how many rows in a hundred meet a condition: "Percentage of rows" where the status is returned, or where one column is after
 * another one.
 */
export async function addPercentageOfRows(page: Page, index: number, column: string, operator: string, value?: string | { column: string }): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddAggregation')).click();
  await pickOption(page.locator(`#selectAggFunc-${index}`), 'PERCENT');
  await pickColumn(page, `selectAggWhereCol-${index}`, column);
  await pickOption(page.locator(`#selectAggWhereOp-${index}`), operator);
  if (typeof value === 'object') await pickColumn(page, `inputAggWhereValue-${index}-with`, value.column);
  else if (value !== undefined) await setConditionValue(page, `inputAggWhereValue-${index}`, value);
  await page.waitForTimeout(300);
}

/** Opens what else can be said about the number at `index`. Open already: nothing to do. */
async function openAggregation(page: Page, index: number): Promise<void> {
  await openDataTab(page);
  const more = page.locator(`#btnAggMore-${index}`);
  // The dots are gone once something behind them is used: then it is open.
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
}

/** A row has to pass any one of the filters, not every one: the "and" between each two is clicked to "or". */
export async function matchAnyFilter(page: Page): Promise<void> {
  await openDataTab(page);
  for (const join of await page.locator('[id^="btnFilterJoin-"]').all()) if ((await join.textContent())?.trim() === 'and') await join.click();
  await page.waitForTimeout(300);
}

/** What a number of the question is shown as: itself, its share of the whole, a running total, a moving average, its change or its rank. */
export async function showAggregationAs(page: Page, index: number, reading: Reading): Promise<void> {
  await openAggregation(page, index);
  await pickOption(page.locator(`#selectShowAs-${index}`), reading);
  await page.waitForTimeout(300);
}

/** The parts of a date a question can be grouped by; '' is the date itself. */
export type DatePart = '' | 'day' | 'week' | 'month' | 'quarter' | 'year' | 'day-of-week' | 'hour-of-day' | 'month-of-year' | 'quarter-of-year';

/** Which part of a grouped date is asked for, under the name addGroupBy gave: it comes by the part that suits its range. */
export async function setTimeBucket(
  page: Page,
  column: string,
  bucket: DatePart,
): Promise<void> {
  await openDataTab(page);
  const parts = page.locator(`[id="selectTimeBucket-${column}"]`);
  await parts.waitFor({ state: 'visible', timeout: 10_000 });
  await pickOption(parts, bucket);
  await page.waitForTimeout(300);
}

/** Add one computed column in the Visual ComputeStep UI: a name, and the two
 *  operands of one arithmetic step (F6). A side is either one of the table's
 *  numeric columns or a number, which the "a number" option of the same dropdown
 *  opens a box for - this helper picks whichever the value is. `operator` is the
 *  SQL sign ('+', '-', '*', '/'), not the label the dropdown shows ('\u00d7' for '*').
 *  A computed column is offered in Filter, Summarize and Sort, so call this BEFORE
 *  addVisualFilter / addAggregation / addVisualSort name it. */
export async function addComputedColumn(
  page: Page,
  index: number,
  name: string,
  left: string,
  operator: '+' | '-' | '*' | '/',
  right: string,
): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddComputed')).click();
  await page.locator(`#inputComputedName-${index}`).fill(name);
  await pickOption(page.locator(`#selectComputedOp-${index}`), operator);
  for (const [suffix, value] of [['Left', left], ['Right', right]] as const) {
    if (/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(value.trim())) {
      // "a number" stands below the columns: it clears the side and opens the box for the number.
      await pickInstead(page, `selectComputed${suffix}-${index}`, '(a number)');
      await page.locator(`#inputComputed${suffix}-${index}`).fill(value);
    } else {
      await pickColumn(page, `selectComputed${suffix}-${index}`, value);
    }
  }
  await page.waitForTimeout(300);
}

/**
 * Adds a column that is worked out with a formula, typed in one line: `IF(purchased, 1, 0)`. The steps after it offer it by its name. A column of a
 * linked table stands in braces and is picked from the list beside the formula: `qty * {product.unit_cost}`.
 */
export async function addFormula(page: Page, index: number, name: string, formula: string): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddFormula')).click();
  await page.locator(`#inputComputedName-${index}`).fill(name);
  const box = page.locator(`#inputComputedFormula-${index}`);
  // What is typed and what is picked, in turns.
  const [start, ...rest] = formula.split(/\{([\w.]+)\}/);
  await box.fill(start);
  for (let i = 0; i < rest.length; i += 2) {
    await pickColumn(page, `btnFormulaColumn-${index}`, rest[i]);
    await box.press('End');
    await box.pressSequentially(rest[i + 1]);
  }
  await box.press('Tab');
  await page.waitForTimeout(300);
}

/** Add one filter row in the Visual FilterStep UI: pick a column, operator, and value.
 *  Omit `value` for the no-value operators (is_null / is_not_null). */
export async function addVisualFilter(
  page: Page,
  index: number,
  column: string,
  operator: string,
  value?: string,
): Promise<void> {
  await openDataTab(page);
  await (await reach(page, '#btnAddFilter')).click();
  await pickColumn(page, `selectFilterCol-${index}`, column);
  await pickOption(page.locator(`#selectFilterOp-${index}`), operator);
  if (value !== undefined) await setConditionValue(page, `inputFilterValue-${index}`, value);
  await page.waitForTimeout(300);
}

/** The columns of the conditions that stand in the Filter step, from top to bottom: also of those that follow a filter of the dashboard by themselves. */
export async function conditionColumns(page: Page): Promise<string[]> {
  await openDataTab(page);
  await reach(page, '#btnAddFilter');
  return page.locator('[id^="selectFilterCol-"]').evaluateAll((boxes) => boxes.map((box) => (box as HTMLButtonElement).value));
}

/** Lets the filter row at `index` take its value from a filter of the dashboard, with the small button beside the value.
 *  `between` has two values, so `box` says which one: 'value' is where it starts and 'valueTo' where it ends. A period picked for where it
 *  starts brings its last day along: then there is nothing left to do for 'valueTo'.
 *  Call AFTER addVisualFilter, without a value there. */
export async function bindVisualFilterToParam(
  page: Page,
  index: number,
  paramId: string,
  box: 'value' | 'valueTo' = 'value',
): Promise<void> {
  await openDataTab(page);
  const id = `inputFilterValue${box === 'value' ? '' : 'To'}-${index}`;
  if ((await page.locator(`[title="The value of \${${paramId}}"]`, { has: page.locator(`#${id}-against`) }).count()) > 0) return;
  await pickInstead(page, `${id}-with`, paramId);
  await page.waitForTimeout(300);
}

/** The box of the limit: one line with a plus until somebody wants fewer rows. */
export async function openLimit(page: Page): Promise<Locator> {
  await openDataTab(page);
  const line = await reach(page, '#btnAddLimit, #inputLimit, #inputLimit-against');
  if ((await line.getAttribute('id')) === 'btnAddLimit') await line.click();
  return page.locator('#inputLimit');
}

/**
 * How many rows at most: a number, or `${topN}` for as many as a filter of the dashboard says. A question that groups gets an order with it,
 * if it had none: the first ten of what.
 */
export async function setVisualLimit(page: Page, n: number | string): Promise<void> {
  const input = await openLimit(page);
  const filter = /^\$\{(\w+)\}$/.exec(String(n))?.[1];
  if (filter) {
    await pickInstead(page, 'inputLimit-with', filter);
    await page.waitForTimeout(300);
    return;
  }
  await input.fill(String(n));
  await input.press('Enter');
  await page.waitForTimeout(300);
}

/**
 * The columns a widget that lists rows shows, with a click on the name of each in the Data tab: the others are left out one by one, or, where
 * they are most of them, "Only one" leaves them all out and the wanted ones are clicked back in. A column of a linked table, `customer.name`, is picked
 * from the list below the names. It stands after the ones that are there, so what has to come after it is clicked after it.
 */
export async function showColumns(page: Page, columns: string[]): Promise<void> {
  await openDataTab(page);
  const names = page.locator('[id^="btnColumn-"]');
  await names.first().waitFor({ state: 'visible', timeout: 15_000 });
  const more = page.locator('#btnMoreColumns');
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
  const shown = () => names.evaluateAll((buttons) => buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.id.slice('btnColumn-'.length)));
  const click = (column: string) => (column.includes('.') ? pickColumn(page, 'btnAddLinkedColumn', column) : page.locator(`[id="btnColumn-${column}"]`).click());
  if ((await shown()).filter((c) => !columns.includes(c)).length > columns.length) await page.locator('#btnOneColumn').click();
  const nameOf = (column: string) => column.replace(/\./g, '_');
  const clickIn = async (column: string) => { if (!(await shown()).includes(nameOf(column))) await click(column); };
  // One has to stand there while the others go.
  await clickIn(columns[0]);
  const linked = columns.findIndex((column) => column.includes('.'));
  const stay = [columns[0], ...(linked < 0 ? columns : columns.slice(0, linked))].map(nameOf);
  for (const column of await shown()) if (!stay.includes(column)) await click(column);
  for (const column of columns) await clickIn(column);
  await waitForAnswer(page);
}

// ── Filter-bar / parameter helpers ────────────────────────────────────────────

/** Open the Dashboard Filters dialog, switch to DSL mode, paste the
 *  reportParameters {...} block, save. */
export async function addFilterBarParam(
  page: Page,
  dslCode: string,
  captureBeforeDone?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnConfigureFilters').click();
  await page.locator('#btnFilterDslToggle').waitFor({ state: 'visible', timeout: 5_000 });
  const dslEditor = page.locator('#filterDslEditorInput');
  // Who closed the dialog in the code finds the code again.
  if (!(await dslEditor.isVisible())) await page.locator('#btnFilterDslToggle').click();
  await dslEditor.waitFor({ state: 'visible', timeout: 5_000 });
  await dslEditor.click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, dslCode);
  // Optional capture point — modal is open, DSL is pasted, Done has not been
  // clicked yet. Docs/blog specs use this to screenshot the dialog with its
  // editor contents visible, so readers can see the syntax to paste.
  if (captureBeforeDone) {
    await page.waitForTimeout(300);
    await captureBeforeDone();
  }
  await page.locator('#btnDoneFilters').click();
  await page.waitForTimeout(1_500);
  await page.locator('#formReportParameters').waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(500);
}

// ── Per-widget configuration helpers ──────────────────────────────────────────

/** Selects a widget with a click on its header: the panel is about it now. */
export async function selectWidget(page: Page, widgetId: string): Promise<void> {
  await page.locator(`[id="widgetHeader-${widgetId}"]`).click();
  await page.locator(`#widgetActive[data-widget-id="${widgetId}"]`).waitFor({ state: 'attached', timeout: 10_000 });
}

/** The tile with this title once more, beside it or under it. The new one is selected, and asks and looks the same until it is changed. */
export async function duplicateWidget(page: Page, title: string): Promise<string> {
  const tile = page.locator('[id^="widget-"]').filter({ has: page.getByText(title, { exact: true }) });
  const id = ((await tile.getAttribute('id')) ?? '').slice('widget-'.length);
  await selectWidget(page, id);
  await page.locator(`[id="btnWidgetActions-${id}"]`).click();
  await page.locator(`[id="btnDuplicateWidget-${id}"]`).click();
  await page.waitForFunction((was) => ![was, null].includes(document.getElementById('canvasGrid')!.getAttribute('data-newest-widget-id')), id, { timeout: 10_000 });
  const copy = await getLastWidgetId(page);
  await page.locator(`#widgetActive[data-widget-id="${copy}"]`).waitFor({ state: 'attached', timeout: 10_000 });
  return copy;
}

export async function selectLastWidget(page: Page): Promise<void> {
  await selectWidget(page, await getLastWidgetId(page));
}

/** The most recently added widget's id: the grid names it (`#canvasGrid`'s data-newest-widget-id). */
export async function getLastWidgetId(page: Page): Promise<string> {
  const widgetId = await page.locator('#canvasGrid').getAttribute('data-newest-widget-id');
  if (!widgetId) throw new Error('No widget on the canvas');
  return widgetId;
}

/** Poll until the widget body contains an rb-* visualisation component. */
export async function waitForWidgetData(
  page: Page,
  widgetId: string,
  timeoutMs = 30_000,
): Promise<void> {
  const start = Date.now();
  while (true) {
    const state = await page.evaluate((id) => {
      const widget = document.getElementById(`widget-${id}`);
      if (!widget) return { phase: 'no-widget' as const };
      const errorEl = document.getElementById(`widgetError-${id}`);
      if (errorEl) return { phase: 'error' as const, message: (errorEl.textContent || '').trim().slice(0, 300) };
      // Every widget kind names what it draws widgetViz-<id>, so one id covers them all.
      if (document.getElementById(`widgetViz-${id}`)) return { phase: 'rendered' as const };
      if (document.getElementById(`widgetLoading-${id}`)) return { phase: 'loading' as const };
      return { phase: 'unknown' as const };
    }, widgetId);
    if (state.phase === 'rendered') return;
    if (state.phase === 'error') throw new Error(`Widget ${widgetId} errored: ${(state as { message?: string }).message}`);
    if (Date.now() - start > timeoutMs) throw new Error(`Widget ${widgetId} data never arrived after ${timeoutMs}ms`);
    await page.waitForTimeout(300);
  }
}

/** Click Publish Dashboard, wait for the export POST, click Close.
 *  Returns the backend-generated reportId + dashboardUrl. */
export async function publishDashboard(
  page: Page,
): Promise<{ reportId: string; dashboardUrl: string }> {
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  await page.locator('#btnPublishDashboard').click();
  const confirmBtn = page.locator('#btnPublishConfirm');
  await confirmBtn.waitFor({ state: 'visible', timeout: 5_000 });

  const [response] = await Promise.all([
    page.waitForResponse(
      r => /\/canvases\/[^/]+\/export$/.test(r.url()) && r.request().method() === 'POST',
      { timeout: 90_000 },
    ),
    confirmBtn.click(),
  ]);
  const body = await response.json();

  await page.locator('#publishSuccess').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#btnPublishClose').click();

  return { reportId: body.reportId, dashboardUrl: body.dashboardUrl };
}


/** The fields of the selected cube widget that follow a filter of the dashboard, in the order of their rows. */
export async function boundCubeMembers(page: Page): Promise<string[]> {
  await openDataTab(page);
  return page.locator('[id^="selectCubeBindMember-"]').evaluateAll((lists) => lists.map((list) => (list as HTMLSelectElement).value));
}

/** Lets the selected cube widget show everything again, whatever the filter on this field says. */
export async function unbindCubeMember(page: Page, member: string): Promise<void> {
  const at = (await boundCubeMembers(page)).indexOf(member);
  if (at < 0) throw new Error(`the cube widget follows no filter on ${member}`);
  const cubeAnswered = watchCubeSql(page);
  await page.locator(`#btnRemoveCubeBind-${at}`).click();
  await cubeAnswered();
}

/**
 * Lets one more field of the selected cube widget follow a filter of the dashboard (the rows of "Dashboard filters"): a filter that is not
 * made from the column of a field, because one that is narrows the cube by itself. `paramTo` is the filter of the last day of a period.
 */
export async function bindCubeMember(page: Page, binding: { member: string; operator: string; param: string; paramTo?: string }): Promise<void> {
  const index = (await boundCubeMembers(page)).length;
  const cubeAnswered = watchCubeSql(page);
  await page.locator('#btnAddCubeBind').click();
  await pickOption(page.locator(`#selectCubeBindMember-${index}`), binding.member);
  await pickOption(page.locator(`#selectCubeBindOp-${index}`), binding.operator);
  await pickOption(page.locator(`#selectCubeBindParam-${index}`), binding.param);
  if (binding.paramTo !== undefined) {
    await pickOption(page.locator(`#selectCubeBindParamTo-${index}`), binding.paramTo);
  }
  await cubeAnswered();
}
