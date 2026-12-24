import { expect, type Locator, type Page } from '@playwright/test';
import _ from 'lodash';
import { Helpers } from '../utils/helpers';

// ── Types ─────────────────────────────────────────────────────────────────────

export type WidgetType =
  | 'chart' | 'tabulator' | 'pivot' | 'value'
  | 'map'   | 'sankey'   | 'gauge' | 'trend'
  | 'progress' | 'detail';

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

/** Navigate to the canvas list, create a fresh canvas, and optionally rename it.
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
  await page.locator('#btnNewCanvas').click();
  await page.waitForURL(/\/explore-data\/[^/]+$/, { timeout: 15_000 });
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 10_000 });
  if (name) {
    await page.locator('#btnCanvasName').click();
    await page.locator('#txtDashboardName').waitFor({ state: 'visible', timeout: 3_000 });
    await page.locator('#txtDashboardName').fill(name);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
  }
}

/** Click a table in SchemaBrowser and confirm "Yes" to add it to the canvas.
 *  Uses attribute selector so table names with spaces (e.g. "Order Details") work. */
export async function addTableToCanvas(page: Page, tableName: string): Promise<void> {
  await page.locator(`[id="btnTable-${tableName}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`[id="btnTable-${tableName}"]`).click();
  await page.locator(`[id="btnConfirmAdd-${tableName}"]`).waitFor({ state: 'visible', timeout: 5_000 });
  await page.locator(`[id="btnConfirmAdd-${tableName}"]`).click();
  // Staged wait for the right-panel's "Visualize as" section.
  //
  // Why three steps instead of one `waitFor({ state: 'visible' })`:
  // Adding a table fans out four parallel backend calls (schema fetch ×N)
  // and triggers a burst of rb-tabulator afterUpdate
  // cycles plus 6+ ConfigPanel renders. In long test runs (10 widgets ×
  // multiple SQL queries each) those costs accumulate — the per-test gap
  // grows from ~10s on A-1 to 40s+ on A-5 — and a single `visible` waiter
  // can hit its timeout while the React commit → paint → CDP-snapshot
  // pipeline is still draining, even though no app-level bug is present.
  //
  // 1. `attached` resolves the moment React commits the subtree (cheap signal,
  //    independent of layout/paint work competing for the main thread).
  // 2. `networkidle` (best-effort, .catch swallows the timeout) drains the
  //    parallel-fetch queue so paint can catch up.
  // 3. `visible` with a 30s budget then verifies layout/CSS settled — wide
  //    enough to cover worst-case load amplification we've measured here.
  await page.locator('#visualizeAsSection').waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#visualizeAsSection').waitFor({ state: 'visible', timeout: 30_000 });
  // Adding a table auto-fires an implicit `SELECT * FROM <table> LIMIT 500`
  // query in the widget. If the test switches to the Finetune tab and clicks
  // Run before that implicit query has settled, the widget's `loading=true`
  // state leaks into the Finetune Run button ("Running…") and can race with
  // the subsequent user query. Wait for the implicit query to finish.
  await page.waitForTimeout(1500);
}

/** Click a cube in SchemaBrowser and confirm "Yes" to add it as a cube-backed
 *  widget. The new widget defaults to the `pivot` type and renders the
 *  rb-cube-renderer in the query-builder panel; use selectCubeFields next
 *  to pick dimensions/measures, then optionally switchToWidget to change type. */
export async function addCubeToCanvas(page: Page, cubeId: string): Promise<void> {
  await page.locator(`[id="btnCube-${cubeId}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`[id="btnCube-${cubeId}"]`).click();
  await page.locator(`[id="btnConfirmAddCube-${cubeId}"]`).waitFor({ state: 'visible', timeout: 5_000 });
  await page.locator(`[id="btnConfirmAddCube-${cubeId}"]`).click();
  // Staged wait — see addTableToCanvas for rationale.
  await page.locator('#visualizeAsSection').waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#visualizeAsSection').waitFor({ state: 'visible', timeout: 30_000 });
  // Wait for the rb-cube-renderer to load and parse the cube DSL.
  await page.locator('#cubeQueryBuilderRenderer').waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(1_500);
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
  /** Values picked in a field's own filter, or the two ends of its range. */
  filters?: Array<{ member: string; operator: 'in' | 'between'; values: string[] }>;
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
  const tree = page.locator('#cubeQueryBuilderRenderer');
  await tree.waitFor({ state: 'visible', timeout: 15_000 });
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
  for (const [member, part] of Object.entries(ask.granularities ?? {})) await page.locator(`[id="gran-${member}"]`).selectOption(part);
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
  await waitForAnswer(page);
}

/** The filter of one field of a cube: its values ticked in the list, or the two ends of its range typed. */
async function filterCubeField(page: Page, member: string, operator: 'in' | 'between', values: string[]): Promise<void> {
  await openCubeFolders(page, [`btnFilter-${member}`]);
  await page.locator(`[id="btnFilter-${member}"]`).click();
  await page.locator('#cubeFilterPopover').waitFor({ state: 'visible', timeout: 10_000 });
  if (operator === 'between') {
    for (const [end, value] of [['from', values[0]], ['to', values[1]]] as const) if (value) await page.locator(`[id="${member}__${end}"]`).fill(value);
  } else {
    await page.locator(`[id="${member}"]`).click();
    for (const value of values) await page.locator(`[id="${member}_cb_${value}"]`).check();
    await page.locator(`[id="${member}_btnOk"]`).click();
  }
  await page.locator('#btnFilterApply').click();
}

/** The answer of the selected widget is there. A question made by clicks runs by itself; a box is read a moment after the typing stops. */
export async function waitForAnswer(page: Page): Promise<void> {
  await page.waitForTimeout(800);
  const widgetId = await page.locator('#widgetActive').getAttribute('data-widget-id');
  await page.locator(`[id="widgetLoading-${widgetId}"]`).waitFor({ state: 'detached', timeout: 60_000 });
  await page.waitForTimeout(400);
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
 * table in the Data tab and the field in the Display tab. Returns the slicer widget's id, which is
 * also what its own ids carry (`slicer-<id>`, `slicerValue-<id>-<value>`).
 */
export async function addSlicer(page: Page, table: string, field: string): Promise<string> {
  await addUIElement(page, 'slicer');
  const id = await getLastWidgetId(page);
  // The slicer reads a table, like any other widget: the same picker, the same query builder.
  await pickVisualTable(page, table);
  const pick = page.locator('#selectSlicerField');
  await pick.waitFor({ state: 'visible', timeout: 10_000 });
  // The field list is the table's columns, and they arrive with the schema.
  await pick.locator(`option[value="${field}"]`).waitFor({ state: 'attached', timeout: 30_000 });
  await pick.selectOption(field);
  await page.locator(`[id="slicer-${id}"]`).waitFor({ state: 'visible', timeout: 30_000 });
  return id;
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

/** The lines of a CodeMirror editor, read off its input (`#<inputId>`): CodeMirror draws each line
 *  as one child of it. Its text content alone runs the lines together, which a DSL cannot be pasted
 *  back from. */
export async function editorLines(page: Page, inputId: string): Promise<string[]> {
  return page.locator(`[id="${inputId}"]`)
    .evaluate((el) => Array.from(el.children).map((line) => line.textContent ?? ''));
}

/** Puts a widget on the canvas for whoever starts with a query of their own: it opens in Finetune, with nothing asked yet. */
export async function addWidgetFromQuery(page: Page): Promise<void> {
  await page.locator('#btnAddFromQuery').click();
  await page.locator('#btnRunSqlQuery').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Writes SQL in Finetune, over what is there, and runs it. */
export async function runSqlQuery(
  page: Page,
  sql: string,
  inputMode: EditorInputMode = 'paste',
): Promise<void> {
  await page.locator('#btnQueryTab-finetune').click();
  await page.waitForTimeout(500);
  await page.locator('#btnQueryLanguage-sql').click();
  await page.waitForTimeout(300);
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
  await page.locator('#btnRunSqlQuery').click();
  await page.waitForTimeout(2_000);
}

/** Goes to the clicks of the widget. SQL that clicks can say is there as clicks. */
export async function goToVisualTab(page: Page): Promise<void> {
  await page.locator('#btnQueryTab-visual').click();
  await page.locator('#btnPickTableOrCube').waitFor({ state: 'visible', timeout: 15_000 });
}

/** Looks from Visual at the SQL of the clicks, and goes back: looking changes nothing. Gives the SQL. */
export async function glanceAtFinetune(page: Page): Promise<string> {
  await page.locator('#btnQueryTab-finetune').click();
  await page.locator('#btnQueryLanguage-sql[aria-pressed="true"]').waitFor({ state: 'visible', timeout: 15_000 });
  const sql = (await editorLines(page, 'sqlEditorInput')).join('\n');
  expect(sql.trim(), 'the SQL of the clicks').not.toBe('');
  await goToVisualTab(page);
  return sql;
}

/** Looks from Finetune at the clicks that say the same, and goes back: looking changes nothing, the text is as it was. Gives what Visual says about the text, if anything. */
export async function glanceAtVisual(page: Page): Promise<string | null> {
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
  await page.locator('#btnQueryTab-finetune').click();
  await page.waitForTimeout(500);
  await page.locator('#btnQueryLanguage-script').click();
  await page.waitForTimeout(300);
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
  await page.waitForTimeout(2_000);
}

/** Open the DSL editor and wait for its serialize-driven content to populate.
 *
 *  Normalizes state first: if the editor is already open (e.g. sticky from a
 *  previous widget's setCustomWidgetDsl call), close it before opening — so
 *  the subsequent open triggers a fresh mount tied to the currently-selected
 *  widget. Without this, sequential setCustomWidgetDsl calls across multiple
 *  widgets (e.g. D21's 4 custom-DSL widgets) leave the editor bound to the
 *  previous widget's content; waitForFunction returns immediately against
 *  stale text and any typed DSL lands in the wrong context.
 *
 *  The serialize API is async — the container becomes visible before content
 *  arrives, so we waitForFunction on .cm-content being non-empty.
 *
 *  The widget's editor and the filter bar's editor each have their own toggle
 *  (`#btnDslToggle`, `#btnFilterDslToggle`), so the filter bar's is passed in. */
export async function openDslEditor(
  page: Page,
  container: string = '#dslEditorContainer',
  toggleSelector: string = '#btnDslToggle',
): Promise<void> {
  const toggle = page.locator(toggleSelector);
  await toggle.scrollIntoViewIfNeeded();
  await toggle.waitFor({ state: 'visible', timeout: 5_000 });

  // If already open (sticky from previous widget), close first to force a
  // clean re-mount on the subsequent open click.
  if (await page.locator(container).isVisible().catch(() => false)) {
    await toggle.click();
    await page.locator(container).waitFor({ state: 'hidden', timeout: 3_000 }).catch(() => {});
    await page.waitForTimeout(300);
  }

  // Open fresh.
  await toggle.click();
  await page.waitForTimeout(500);
  await page.locator(container).waitFor({ state: 'visible', timeout: 5_000 });

  // Wait for the serialize API to populate .cm-content — fresh open means
  // this waits for the current widget's DSL, not a stale previous value.
  await page.waitForFunction(
    (sel: string) => {
      const el = document.querySelector(sel + ' .cm-content');
      return el !== null && (el.textContent ?? '').trim().length > 0;
    },
    container,
    { timeout: 10_000 },
  );
}

// ── Widget helpers ────────────────────────────────────────────────────────────

/**
 * Choose an option of a Display-tab select, and when it cannot be chosen say what the select does
 * offer. A plain `selectOption` waits out the whole test timeout on a value that is not there and
 * reports only "waiting for option"; the list of what is offered is the answer a reader needs.
 */
async function pickOption(select: Locator, value: string): Promise<void> {
  await select.waitFor({ state: 'visible', timeout: 10_000 });
  try {
    await select.selectOption(value, { timeout: 10_000 });
  } catch (e) {
    const offered = await select.locator('option').evaluateAll(
      (opts) => opts.map((o) => (o as HTMLOptionElement).value),
    ).catch(() => [] as string[]);
    throw new Error(`cannot pick '${value}' in ${select}: it offers [${offered.join(', ')}]\n${(e as Error).message}`);
  }
}

/** Pick what the selected widget is shown as. Every type is in the grid whatever the data is; one the data does not fit is
 *  disabled, and the click waits until its button is not. */
export async function switchToWidget(page: Page, widgetType: WidgetType): Promise<void> {
  await page.locator(`#btnVisualizeAs-${widgetType}`).click({ timeout: 10_000 });
  await page.waitForTimeout(1_000);
}

/** What "Visualize as" offers for the data of the selected widget: the type marked as the best, and all that fit. */
export async function visualizeAs(page: Page): Promise<{ best: string[]; fits: string[] }> {
  return page.locator('#visualizeAsSection').evaluate((section) => {
    const buttons = Array.from(section.querySelectorAll('[id^="btnVisualizeAs-"]'));
    const types = (some: Element[]) => some.map((button) => button.id.replace('btnVisualizeAs-', ''));
    return {
      best: types(buttons.filter((button) => (button.textContent ?? '').includes('fits this data best'))),
      fits: types(buttons.filter((button) => !(button.textContent ?? '').includes(' needs '))),
    };
  });
}

export async function clickDisplayTab(page: Page): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.waitForTimeout(500);
}

export async function clickDataTab(page: Page): Promise<void> {
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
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

/**
 * A control of the Data tab. A step most people do not need for this type of widget waits under "More options", which is opened
 * when the control is not in sight.
 */
async function reach(page: Page, selector: string): Promise<Locator> {
  const control = page.locator(selector).first();
  await control.or(page.locator('#btnMoreOptions')).first().waitFor({ state: 'visible', timeout: 15_000 });
  if (!(await control.isVisible())) await openMoreOptions(page);
  await control.waitFor({ state: 'visible', timeout: 5_000 });
  return control;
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
  if (tag === 'SELECT') await box.selectOption(value);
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
  await (await reach(page, '#btnAddAggregation')).click();
  await page.locator(`#selectAggFunc-${index}`).selectOption(func);
  await page.locator(`#selectAggField-${index}`).selectOption(field);
  await page.waitForTimeout(300);
}

/** Groups by a column: the ones that suit the widget are in sight, the others behind "… more". */
export async function addGroupBy(page: Page, col: string): Promise<void> {
  await reach(page, '[id^="btnGroupBy-"], #btnMoreGroupBy');
  const chip = page.locator(`[id="btnGroupBy-${col}"]`);
  if (!(await chip.isVisible())) await page.locator('#btnMoreGroupBy').click();
  await chip.click();
  await page.waitForTimeout(300);
}

/** Switch to Visual tab and pick a table via the cmdk popover picker. */
export async function pickVisualTable(page: Page, tableName: string): Promise<void> {
  await page.locator('#btnQueryTab-visual').click();
  await page.waitForTimeout(500);
  await page.locator('#btnPickTableOrCube').click();
  await page.waitForTimeout(300);
  await page.locator(`[id="itemPickTable-${tableName}"]`).click();
  await page.waitForTimeout(500);
}

/** Switch to Visual tab and pick a cube via the cmdk popover picker. */
export async function pickVisualCube(page: Page, cubeId: string): Promise<void> {
  await page.locator('#btnQueryTab-visual').click();
  await page.waitForTimeout(500);
  await page.locator('#btnPickTableOrCube').click();
  await page.waitForTimeout(300);
  await page.locator(`[id="itemPickCube-${cubeId}"]`).click();
  await page.waitForTimeout(500);
}

/** Add one sort row in the Visual SortStep UI: pick a column and direction. */
export async function addVisualSort(
  page: Page,
  index: number,
  column: string,
  direction: 'ASC' | 'DESC' = 'ASC',
): Promise<void> {
  await (await reach(page, '#btnAddSort')).click();
  await page.locator(`#selectSortCol-${index}`).selectOption(column);
  await page.locator(`#selectSortDir-${index}`).selectOption(direction);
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
  await page.locator(`#selectHavingOp-${index}`).selectOption(operator);
  await page.locator(`#inputHavingValue-${index}`).fill(value);
  await page.locator(`#inputHavingValue-${index}`).press('Enter');
  await page.waitForTimeout(300);
}

/** Opens what else can be said about the number at `index`. Open already: nothing to do. */
async function openAggregation(page: Page, index: number): Promise<void> {
  const more = page.locator(`#btnAggMore-${index}`);
  // The dots are gone once something behind them is used: then it is open.
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
}

/** A row has to pass any one of the filters, not every one: the "and" between each two is clicked to "or". */
export async function matchAnyFilter(page: Page): Promise<void> {
  for (const join of await page.locator('[id^="btnFilterJoin-"]').all()) if ((await join.textContent())?.trim() === 'and') await join.click();
  await page.waitForTimeout(300);
}

/** What a number of the question is shown as: itself, its share of the whole, a running total, a moving average, its change or its rank. */
export async function showAggregationAs(page: Page, index: number, reading: Reading): Promise<void> {
  await openAggregation(page, index);
  await page.locator(`#selectShowAs-${index}`).selectOption(reading);
  await page.waitForTimeout(300);
}

/** Which part of a grouped date column is asked for; '' is the date itself. Call AFTER addGroupBy named the column: it comes by the part
 *  that suits its range. */
export async function setTimeBucket(
  page: Page,
  column: string,
  bucket: '' | 'day' | 'week' | 'month' | 'quarter' | 'year'
    | 'day-of-week' | 'hour-of-day' | 'month-of-year' | 'quarter-of-year',
): Promise<void> {
  await page.locator(`#selectTimeBucket-${column}`).selectOption(bucket);
  await page.waitForTimeout(500);
}

/** Add one computed column in the Visual ComputeStep UI: a name, and the two
 *  operands of one arithmetic step (F6). A side is either one of the table's
 *  numeric columns or a number, which the "a number" option of the same dropdown
 *  opens a box for - this helper picks whichever the value is. `operator` is the
 *  SQL sign ('+', '-', '*', '/'), not the label the dropdown shows ('\u00d7' for '*').
 *  The step waits under "More options", and a computed column is offered in Filter, Summarize and Sort, so call this BEFORE
 *  addVisualFilter / addAggregation / addVisualSort name it. */
export async function addComputedColumn(
  page: Page,
  index: number,
  name: string,
  left: string,
  operator: '+' | '-' | '*' | '/',
  right: string,
): Promise<void> {
  await (await reach(page, '#btnAddComputed')).click();
  await page.locator(`#inputComputedName-${index}`).fill(name);
  await page.locator(`#selectComputedOp-${index}`).selectOption(operator);
  for (const [suffix, value] of [['Left', left], ['Right', right]] as const) {
    if (/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(value.trim())) {
      // The sentinel of the "a number" option, which clears the side and opens
      // the number box beside the dropdown (`ComputeStep.tsx`).
      await page.locator(`#selectComputed${suffix}-${index}`).selectOption('(a number)');
      await page.locator(`#inputComputed${suffix}-${index}`).fill(value);
    } else {
      await page.locator(`#selectComputed${suffix}-${index}`).selectOption(value);
    }
  }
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
  await (await reach(page, '#btnAddFilter')).click();
  await page.locator(`#selectFilterCol-${index}`).selectOption(column);
  await page.locator(`#selectFilterOp-${index}`).selectOption(operator);
  if (value !== undefined) await setConditionValue(page, `inputFilterValue-${index}`, value);
  await page.waitForTimeout(300);
}

/** Lets the filter row at `index` take its value from a filter of the dashboard, with the small button beside the value.
 *  `between` has two values, so `box` says which one: 'value' is where it starts and 'valueTo' where it ends.
 *  Call AFTER addVisualFilter, without a value there. */
export async function bindVisualFilterToParam(
  page: Page,
  index: number,
  paramId: string,
  box: 'value' | 'valueTo' = 'value',
): Promise<void> {
  await page.locator(`#inputFilterValue${box === 'value' ? '' : 'To'}-${index}-with`).selectOption(`filter:${paramId}`);
  await page.waitForTimeout(300);
}

/** How many rows at most. A question that groups gets an order with it, if it had none: the first ten of what. */
export async function setVisualLimit(page: Page, n: number): Promise<void> {
  const input = await reach(page, '#inputLimit');
  await input.fill(String(n));
  await input.press('Enter');
  await page.waitForTimeout(300);
}

/** Leaves columns of the table out of a widget that lists its rows: a click on the name of each in the Data tab. One that is out already stays out. */
export async function leaveOutColumns(page: Page, columns: string[]): Promise<void> {
  await page.locator('#btnDataTab').click();
  for (const column of columns) {
    const name = page.locator(`[id="btnColumn-${column}"]`);
    if ((await name.getAttribute('aria-pressed')) === 'true') await name.click();
  }
  await waitForAnswer(page);
}

/** Hide the named columns of what a widget's own SQL or script answers: the eye of each one in the list of columns on the
 *  Display tab (`#btnToggleColumn-<column>`, pressed while the column is shown; `ColumnList.tsx`),
 *  then back to the Data tab. A column hidden already stays so. */
export async function hideTabulatorColumns(
  page: Page,
  colsToHide: string[],
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  // Dispatch native DOM clicks via page.evaluate, bypassing Playwright's
  // actionability checks. ConfigPanel re-renders on every toggle break the
  // "stable" check and stall .click() for minutes; force:true only fixes part
  // of that (it still does a visibility lookup). A direct .click() on the DOM
  // node fires the React synthetic event regardless of viewport/scroll/stability.
  const domClick = async (elId: string): Promise<boolean> =>
    page.evaluate((id) => {
      const el = document.getElementById(id) as HTMLElement | null;
      if (!el) return false;
      el.click();
      return true;
    }, elId);

  // Playwright .click() works fine for the tab switch (~870ms in prior traces) —
  // ConfigPanel's tab buttons aren't subject to the stability-thrash that breaks
  // column-toggle clicks. Use force:true so any pending re-render can't intercept.
  await page.locator('#btnDisplayTab').click({ force: true, timeout: 5_000 });
  await page.waitForTimeout(300);
  // selectedWidget.columns is populated async (separate from rb-tabulator
  // appearing in DOM), so even after activeTab flips to "display",
  // TabulatorConfig may still render the empty-columns placeholder for a moment.
  // Wait for the first column toggle button to actually appear before clicking.
  if (colsToHide.length > 0) {
    try {
      await page.waitForFunction(
        (firstCol) => !!document.getElementById(`btnToggleColumn-${firstCol}`),
        colsToHide[0],
        { timeout: 15_000 },
      );
    } catch (e) {
      const snapshot = await page.evaluate(() => {
        const btnDataTab = document.getElementById('btnDataTab');
        const btnDisplayTab = document.getElementById('btnDisplayTab');
        const widgetId = document.getElementById('widgetActive')?.getAttribute('data-widget-id') ?? null;
        const draws = widgetId ? document.getElementById(`widgetViz-${widgetId}`)?.tagName ?? null : null;
        const allToggleBtns = Array.from(document.querySelectorAll('[id^="btnToggleColumn-"]')).map((b) => b.id);
        const visualizeAs = document.getElementById('visualizeAsSection');
        const allBtnDataTab = btnDataTab?.outerHTML?.slice(0, 200);
        const allBtnDisplayTab = btnDisplayTab?.outerHTML?.slice(0, 200);
        return {
          hasBtnDataTab: !!btnDataTab,
          hasBtnDisplayTab: !!btnDisplayTab,
          btnDataTabHTML: allBtnDataTab,
          btnDisplayTabHTML: allBtnDisplayTab,
          selectedWidgetId: widgetId,
          selectedWidgetDraws: draws,
          toggleBtnIds: allToggleBtns,
          hasVisualizeAsSection: !!visualizeAs,
          configPanelText: document.querySelector('#visualizeAsSection')?.parentElement?.textContent?.slice(0, 400),
        };
      });
      throw new Error(
        `hideTabulatorColumns: #btnToggleColumn-${colsToHide[0]} never appeared. Diagnostic:\n${JSON.stringify(snapshot, null, 2)}`,
      );
    }
  }

  for (const col of colsToHide) {
    const id = `btnToggleColumn-${col}`;
    const alreadyHidden = await page.evaluate(
      (elId) => document.getElementById(elId)?.getAttribute('aria-pressed') === 'false',
      id,
    );
    if (alreadyHidden) continue;
    if (!(await domClick(id))) {
      throw new Error(`hideTabulatorColumns: #${id} not in DOM`);
    }
    await page.waitForTimeout(80);
  }

  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click({ force: true, timeout: 5_000 });
  await page.waitForTimeout(300);
}

// ── Layout helpers ────────────────────────────────────────────────────────────

/** A grid rectangle on the 12-col react-grid-layout canvas. */
export interface GridPos { x: number; y: number; w: number; h: number; }

/**
 * Arrange widgets on the canvas — simulates what a user would produce via
 * drag + resize on the react-grid-layout. Fetches the current canvas state,
 * assigns the given `gridPosition` to each widget in insertion order, and
 * PATCHes the state back via the canvas API.
 *
 * Fast + deterministic. Pass one GridPos per widget; length must match the
 * number of widgets on the canvas or the helper throws.
 */
/**
 * Layout widgets the way a real user would: grab each widget's bottom-right
 * resize handle (.react-resizable-handle) to set its size, then drag its
 * header to move it into position. Deltas are computed against the live
 * bounding-box so react-grid-layout's own snapping does the final placement.
 *
 * Targets must be passed in widget insertion order (the DOM order of the
 * GridLayout items). Works entirely through mouse events — you can watch
 * the drags happen while the test runs.
 */
export async function layoutWidgetsByDrag(
  page: Page,
  targets: GridPos[],
): Promise<void> {
  // A drag can only end on a point the page shows. A dashboard of twenty rows is taller than the
  // window, so the window is made tall for the drags (everything is then on screen, nothing needs
  // scrolling) and put back as it was.
  const original = page.viewportSize();
  if (original) await page.setViewportSize({ width: original.width, height: Math.max(original.height, 4_000) });
  try {
    await dragWidgetsIntoPlace(page, targets);
  } finally {
    if (original) await page.setViewportSize(original);
  }
}

async function dragWidgetsIntoPlace(
  page: Page,
  targets: GridPos[],
): Promise<void> {
  // Let any post-addWidget autosave settle before we start dragging.
  await page.waitForTimeout(1_200);

  // Scroll to top so gridBox.y is stable. Without this, if the page scrolled
  // to show a newly-added bottom widget, gridBox.y is negative and upward drags
  // compute target coordinates above the viewport, causing an infinite scroll loop.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  // Grid geometry — mirror the values hard-coded in Canvas.tsx. The grid has no containerPadding of
  // its own, so react-grid-layout pads it with the margin all around.
  const COLS    = 12;
  const ROW_H   = 80;
  const MARGIN  = 12;
  const PAD     = MARGIN;

  // The grid is as wide as the panels beside it leave it: the settings panel of the widget added
  // last is open when the drags start, and the first drag on the canvas closes it, so the grid
  // widens. Its geometry is therefore measured afresh before every drag, never once for all.
  const grid = page.locator('#canvasGrid');
  const geometry = async () => {
    const gridBox = await grid.boundingBox();
    if (!gridBox) throw new Error('layoutWidgetsByDrag: grid container not found');
    const colW = (gridBox.width - MARGIN * (COLS - 1) - 2 * PAD) / COLS;
    return {
      toPxW: (w: number) => w * colW + (w - 1) * MARGIN,
      toPxH: (h: number) => h * ROW_H + (h - 1) * MARGIN,
      toPxX: (x: number) => gridBox.x + PAD + x * (colW + MARGIN),
      toPxY: (y: number) => gridBox.y + PAD + y * (ROW_H + MARGIN),
      placeOf: (box: { x: number; y: number; width: number; height: number }): GridPos => ({
        x: Math.round((box.x - gridBox.x - PAD) / (colW + MARGIN)),
        y: Math.round((box.y - gridBox.y - PAD) / (ROW_H + MARGIN)),
        w: Math.round((box.width + MARGIN) / (colW + MARGIN)),
        h: Math.round((box.height + MARGIN) / (ROW_H + MARGIN)),
      }),
    };
  };

  const handles = await page.locator('[id^="widgetDragHandle-"]').all();
  if (handles.length !== targets.length) {
    throw new Error(
      `layoutWidgetsByDrag: ${handles.length} widgets on canvas but ${targets.length} targets`,
    );
  }

  // The grid makes room for each widget that is moved, so one widget put in place can push an
  // earlier one out of it. A person looks at the result and fixes what moved; so does this: it goes
  // round again until every widget stands where it should (or a few rounds have not settled it).
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (let i = 0; i < handles.length; i++) {
      const handle = handles[i];
      const t = targets[i];

      // ── Resize by delta: drag .react-resizable-handle by (Δw, Δh) in px ──
      const resizeTo = async (): Promise<void> => {
        const { toPxW, toPxH, placeOf } = await geometry();
        const pre = await handle.boundingBox();
        if (!pre) return;
        const now = placeOf(pre);
        if (now.w === t.w && now.h === t.h) return;
        // The grip lets the mouse through to the grid's own resize handle under it.
        const widgetId = (await handle.getAttribute('id'))!.replace(/^widgetDragHandle-/, '');
        const rBox = await page.locator(`[id="widgetResizeGrip-${widgetId}"]`).boundingBox();
        if (!rBox) return;
        const sx = rBox.x + rBox.width  / 2;
        const sy = rBox.y + rBox.height / 2;
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(sx + toPxW(t.w) - pre.width, sy + toPxH(t.h) - pre.height, { steps: 15 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        moved = true;
      };

      // ── Move by delta: grab the widget header, drag by (Δx, Δy) in px ──
      const moveTo = async (): Promise<void> => {
        const { toPxX, toPxY, placeOf } = await geometry();
        const post = await handle.boundingBox();
        if (!post) return;
        const at = placeOf(post);
        if (at.x === t.x && at.y === t.y) return;
        const grabX = post.x + 40;
        const grabY = post.y + 14;
        await page.mouse.move(grabX, grabY);
        await page.mouse.down();
        await page.mouse.move(grabX + toPxX(t.x) - post.x, grabY + toPxY(t.y) - post.y, { steps: 20 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        moved = true;
      };

      // The grid keeps a widget inside its 12 columns: a widget made wider where it stands is cut
      // at the right edge, and one moved right is stopped there. So a widget that shrinks is sized
      // first and then moved, and one that grows is moved first and then sized.
      const box = await handle.boundingBox();
      if (!box) continue;
      if (t.w <= (await geometry()).placeOf(box).w) { await resizeTo(); await moveTo(); }
      else { await moveTo(); await resizeTo(); }
    }
    if (!moved) break;
  }

  // Safety: release mouse and wait for ReactGridLayout drag overlay to clear.
  await page.mouse.up();
  await page.locator('.react-grid-placeholder').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});

  // Wait for the debounced autosave to persist the final layout before publish.
  await page.waitForTimeout(1_500);
}

export async function arrangeWidgets(
  page: Page,
  canvasId: string,
  layouts: GridPos[],
): Promise<void> {
  // Wait for any pending autosave debounce (1200 ms) so our PUT doesn't
  // collide with a post-addWidget autosave flush.
  await page.waitForTimeout(1_500);

  // The canvas API lives on the Java backend (9090); reach it the way the app
  // does, through its same-origin /api/dp proxy, which forwards the session
  // and the CSRF token (required on the Server, a no-op on the desktop).
  const API = '/api/dp';
  await page.evaluate(async ({ cid, ls, api }) => {
    const getResp = await fetch(`${api}/canvases/${cid}`);
    if (!getResp.ok) throw new Error(`GET canvas ${cid} failed: ${getResp.status}`);
    const canvas = await getResp.json();
    const state = JSON.parse(canvas.state);
    const widgets = state.widgets as Array<{ gridPosition: unknown }>;
    if (widgets.length !== ls.length) {
      throw new Error(`arrangeWidgets: ${widgets.length} widgets but ${ls.length} layouts`);
    }
    for (let i = 0; i < widgets.length; i++) widgets[i].gridPosition = ls[i];

    const putResp = await fetch(`${api}/canvases/${cid}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: JSON.stringify(state) }),
    });
    if (!putResp.ok) throw new Error(`PUT canvas ${cid} failed: ${putResp.status}`);
  }, { cid: canvasId, ls: layouts, api: API });

  // Reload so the frontend store re-reads our arrangement — otherwise the
  // Publish dialog would read stale positions from the store and overwrite
  // what we just PUT.
  await page.reload();
  // networkidle can hang up to its full timeout when something keeps the
  // network busy (multiselect filter SQL choices refresh, websocket pings,
  // dashboard data fetches). 5s best-effort drain — the explicit
  // #selectConnection wait below is what proves the canvas is interactive.
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  await page.locator('#selectConnection').waitFor({ state: 'visible', timeout: 15_000 });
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
  await page.locator('#btnFilterDslToggle').click();
  const dslEditor = page.locator('#filterDslEditorInput');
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

/** Click the most recently added widget's header to bind the right panel to it.
 *  4s settle so VisualQueryBuilder and ConfigPanel fully re-mount. */
export async function selectLastWidget(page: Page): Promise<void> {
  await page.locator('.react-grid-placeholder').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  await page.locator(`[id="widgetHeader-${await getLastWidgetId(page)}"]`).click();
  await page.waitForTimeout(4_000);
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

/** Opens "More options" on the Display tab, where the settings most people do not need wait. Open already: nothing to do. */
export async function openMoreOptions(page: Page): Promise<void> {
  const more = page.locator('#moreOptions');
  await more.waitFor({ state: 'attached', timeout: 10_000 });
  if (!(await more.evaluate((e) => (e as HTMLDetailsElement).open))) await page.locator('#btnMoreOptions').click();
}

/** After switchToWidget('chart'), open Display tab and pick the chart subtype.
 *  Optional `captureBeforeReturn` runs after the value is set, while the panel
 *  is naturally on Display — used by docs/blog specs to capture the configured
 *  Display tab without forcing an extra tab click. */
export async function setChartType(
  page: Page,
  type: string,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator(`#btnChartType-${type}`).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`#btnChartType-${type}`).click();
  await page.waitForTimeout(500);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/** Open the Display tab and tick, or untick, "Clicks filter the dashboard" for the widget on
 *  screen, then close it again. One checkbox per kind of widget: a chart's, a table's and a map's
 *  (`ChartConfig.tsx`, `TabulatorConfig.tsx`, `MapConfig.tsx`; a table's waits under "More options"). Ticked, a click on the widget
 *  selects the value it points at, the way a slicer pick does. */
export async function setClicksFilter(
  page: Page,
  widget: 'chart' | 'table' | 'map',
  on: boolean,
): Promise<void> {
  const id = { chart: '#chkChartClicksFilter', table: '#chkTableClicksFilter', map: '#chkMapClicksFilter' }[widget];
  await page.locator('#btnDisplayTab').click();
  if (widget === 'table') await openMoreOptions(page);
  const box = page.locator(id);
  await box.waitFor({ state: 'visible', timeout: 10_000 });
  if (on) await box.check();
  else await box.uncheck();
  await page.waitForTimeout(500);
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** Open Display tab, pick the X-axis dimension and/or Y-axis measure for a
 *  Chart widget. Drives the first X/Y axis slots (`#selectChartXAxis-0`,
 *  `#selectChartYAxis-0`) — sufficient for single-series charts (bar, line,
 *  area, donut). For multi-series, set additional slots manually.
 *
 *  The dropdown lists both Dimensions and Measures grouped under <optgroup>;
 *  `selectOption(value)` matches by `<option value="...">` which is the
 *  column name, so pass the column name directly. */
export async function setChartAxes(
  page: Page,
  opts: { x?: string; y?: string },
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  if (opts.x !== undefined) {
    // Auto-promote can pre-fill xFields[0..1] (X axis + series-split) when the
    // SQL returns >=2 dims. selectOption only overwrites slot 0, so any extra
    // slot 1 would silently linger in the persisted dslConfig. Peel slot 1 off
    // until only slot 0 remains, then set the requested value.
    for (let i = 0; i < 4; i++) {
      const extra = page.locator('#btnRemoveChartXAxis-1');
      if (!(await extra.isVisible().catch(() => false))) break;
      await extra.click();
      await page.waitForTimeout(150);
    }
    const xSel = page.locator('#selectChartXAxis-0');
    await xSel.waitFor({ state: 'visible', timeout: 10_000 });
    await pickOption(xSel, opts.x);
    await page.waitForTimeout(300);
  }
  if (opts.y !== undefined) {
    // Same hazard as X: auto-promote sets yFields to ALL measures, so if the
    // SQL returns multiple non-ID numeric columns, slot 0 gets overwritten and
    // every other slot leaks into the published chart as a duplicate dataset.
    for (let i = 0; i < 8; i++) {
      const extra = page.locator('#btnRemoveChartYAxis-1');
      if (!(await extra.isVisible().catch(() => false))) break;
      await extra.click();
      await page.waitForTimeout(150);
    }
    const ySel = page.locator('#selectChartYAxis-0');
    await ySel.waitFor({ state: 'visible', timeout: 10_000 });
    await pickOption(ySel, opts.y);
    await page.waitForTimeout(300);
  }
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/** Open the Chart widget's DSL editor (shared `DslCustomizer` component, ids
 *  `#btnDslToggle` + `#dslEditorContainer`), paste a Groovy `chart { ... }`
 *  DSL block, save. Mirrors the structure of `addFilterBarParam` but scoped
 *  to the right-panel chart config (no `#btnConfigureFilters` modal). */
export async function setChartDsl(page: Page, dslCode: string): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#btnDslToggle').waitFor({ state: 'visible', timeout: 5_000 });
  await page.locator('#btnDslToggle').click();
  const dslEditor = page.locator('#dslEditorInput');
  await dslEditor.waitFor({ state: 'visible', timeout: 5_000 });
  await dslEditor.click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, dslCode);
  await page.waitForTimeout(500);
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/** Open Display tab, give the widget its title (a tile without one is called after its column), return to Data tab. */
export async function setWidgetTitle(
  page: Page,
  title: string,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  const input = page.locator('#inputWidgetTitle');
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.click();
  await input.fill(title);
  await page.waitForTimeout(500);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/** How a widget or a column writes its numbers, as `displayConfig`, `dslConfig` and `columnSettings` all store it. */
export interface NumberFormat { format?: string; currency?: string; decimals?: number; compact?: boolean }

/**
 * On the open Display tab or column panel: how the numbers are written. `name` is the one in the ids of its controls
 * (`Value`, `Gauge`, `Progress`, `Trend`, `Chart`, `Map`, `Sankey`, `Column`). What is not named stays as it is.
 */
export async function setNumberFormat(page: Page, name: string, how: NumberFormat): Promise<void> {
  if (how.format !== undefined) await pickOption(page.locator(`#select${name}Format`), how.format);
  if (how.currency !== undefined) await pickOption(page.locator(`#select${name}Currency`), how.currency);
  if (how.decimals !== undefined) await page.locator(`#input${name}Decimals`).fill(String(how.decimals));
  if (how.compact !== undefined) await page.locator(`#chk${name}Compact`).setChecked(how.compact);
}

/** Open Display tab, say how the value widget writes its number, return to Data tab. */
export async function setValueFormat(
  page: Page,
  format: string | NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#selectValueFormat').waitFor({ state: 'visible', timeout: 10_000 });
  await setNumberFormat(page, 'Value', typeof format === 'string' ? { format } : format);
  await page.waitForTimeout(500);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/** Types a number of the widget's own scale into its panel: a percentage is typed as it is read, 80 for 0.8. */
async function fillAmount(page: Page, box: string, amount: number, widget: 'Gauge' | 'Progress'): Promise<void> {
  const isPercent = (await page.locator(`#select${widget}Format`).inputValue()) === 'percent';
  const input = page.locator(box);
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.fill(String(isPercent ? Number((amount * 100).toPrecision(12)) : amount));
  await input.press('Enter');
}

/** Open Display tab, configure the Gauge widget. `higherIsWorse` turns the colors of the
 *  ranges around, so that high values are red — for risk metrics (exposure, leverage). */
export async function setGaugeConfig(
  page: Page,
  opts: {
    title?: string;
    min?: number;
    max?: number;
    higherIsWorse?: boolean;
    /** Where the colored ranges end, all but the last one, which goes to the end of the scale: one number for two
     *  ranges, two for three. */
    bands?: number[];
  } & NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  if (opts.title !== undefined) {
    const input = page.locator('#inputWidgetTitle');
    await input.waitFor({ state: 'visible', timeout: 10_000 });
    await input.click();
    await input.fill(opts.title);
    await page.waitForTimeout(300);
  }
  await setNumberFormat(page, 'Gauge', opts);
  if (opts.min !== undefined) await fillAmount(page, '#inputGaugeMin', opts.min, 'Gauge');
  if (opts.max !== undefined) await fillAmount(page, '#inputGaugeMax', opts.max, 'Gauge');
  if (opts.bands !== undefined) {
    await page.locator(`#btnGaugeBands-${opts.bands.length + 1}`).click();
    for (let i = 0; i < opts.bands.length; i++) await fillAmount(page, `#inputGaugeBand-${i}`, opts.bands[i], 'Gauge');
  }
  if (opts.higherIsWorse !== undefined) await page.locator('#chkGaugeHigherIsWorse').setChecked(opts.higherIsWorse);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

// ── Per-step layout / publish helpers ─────────────────────────────────────────

/** Apply the partial layout for all widgets-so-far (via `arrangeWidgets`),
 *  re-select the just-added widget (right panel rebinds to its config),
 *  paint a blue ring around it for the docs reader, return a `dispose()`
 *  callback that clears the ring.
 *
 *  Resilient post-reload click: waits for the header to be attached, scrolls
 *  it into view (defends against manual scrolling during the test), clicks
 *  with a 5s timeout, and falls back to `dispatchEvent('click')` if a
 *  transient overlay intercepts. The follow-up `scrollIntoView({block:'center'})`
 *  on the highlighted widget compensates for any scroll the user did while
 *  the test was running. */
export async function arrangeAndHighlight(
  page: Page,
  canvasId: string,
  layoutSlice: GridPos[],
  currentWidgetId: string,
): Promise<() => Promise<void>> {
  await arrangeWidgets(page, canvasId, layoutSlice);

  const header = page.locator(`#widgetHeader-${currentWidgetId}`);
  await header.waitFor({ state: 'attached', timeout: 30_000 });
  await header.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
  try {
    await header.click({ timeout: 5_000 });
  } catch {
    await header.dispatchEvent('click');
  }
  await page.waitForTimeout(2_000);

  await page.evaluate((id) => {
    const el = document.getElementById(`widget-${id}`) as HTMLElement | null;
    if (!el) return;
    el.dataset.docscreenPrevShadow = el.style.boxShadow ?? '';
    el.style.transition = 'none';
    el.style.boxShadow = '0 0 0 4px #2563eb, 0 0 24px rgba(37, 99, 235, 0.45)';
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, currentWidgetId);
  await page.waitForTimeout(200);

  return async () => {
    await page.evaluate((id) => {
      const el = document.getElementById(`widget-${id}`) as HTMLElement | null;
      if (!el) return;
      el.style.boxShadow = el.dataset.docscreenPrevShadow ?? '';
      delete el.dataset.docscreenPrevShadow;
    }, currentWidgetId);
  };
}

/** Click Publish Dashboard, wait for the export POST, click Close.
 *  Returns the backend-generated reportId + dashboardUrl. */
/**
 * Temporarily position `selector` as a `position: fixed` 100vw × 100vh element,
 * run `fn`, then restore the original inline styles. Use for screenshots that
 * want the widest possible rendering of a single element — Chart.js / table
 * widgets re-render at the new container size, so the captured pixels are at
 * full viewport scale instead of being squeezed by sibling panels.
 *
 * ReactGridLayout positions grid items with CSS `transform: translate(...)`. A
 * transformed ancestor creates a containing block for `position: fixed`
 * descendants — so a naive position:fixed on the widget would be anchored to
 * the grid item, not the viewport, and clip badly. We walk up the ancestor
 * chain, snapshot any non-`none` transforms, set them to 'none' so the
 * containing block is the viewport, then restore on the way out.
 *
 * Inline styles (`position`, inset, dimensions, z-index, background) on the
 * target node + any transformed ancestors are all snapshot+restored. The 800
 * ms wait gives ResizeObserver-driven re-renders (Chart.js, tabulator) time
 * to settle before the screenshot is taken.
 */
export async function withElementFullscreen(
  page: Page,
  selector: string,
  fn: () => Promise<void>,
): Promise<void> {
  const el = page.locator(selector);
  await el.waitFor({ state: 'visible', timeout: 10_000 });
  const prev = await el.evaluate((node: HTMLElement) => {
    // Walk up the DOM and neutralise any transform that would create a
    // containing block for our position:fixed. Save originals to restore.
    const savedAncestors: Array<{ idx: number; transform: string }> = [];
    const ancestors: HTMLElement[] = [];
    let p: HTMLElement | null = node.parentElement;
    while (p && p !== document.body) {
      ancestors.push(p);
      const cs = getComputedStyle(p);
      if ((cs.transform && cs.transform !== 'none') || (cs.filter && cs.filter !== 'none') || (cs.perspective && cs.perspective !== 'none')) {
        savedAncestors.push({ idx: ancestors.length - 1, transform: p.style.transform ?? '' });
        p.style.transform = 'none';
      }
      p = p.parentElement;
    }
    // Tag the node with the ancestor list so the restore step can find them.
    const w = window as unknown as { __rbFullscreenState?: { ancestors: HTMLElement[]; savedAncestors: typeof savedAncestors } };
    w.__rbFullscreenState = { ancestors, savedAncestors };

    const saved = {
      position: node.style.position ?? '',
      top: node.style.top ?? '',
      left: node.style.left ?? '',
      right: node.style.right ?? '',
      bottom: node.style.bottom ?? '',
      width: node.style.width ?? '',
      height: node.style.height ?? '',
      zIndex: node.style.zIndex ?? '',
      background: node.style.background ?? '',
    };
    Object.assign(node.style, {
      position: 'fixed',
      top: '0', left: '0', right: '0', bottom: '0',
      width: '100vw', height: '100vh',
      zIndex: '9999',
      background: '#ffffff',
    });
    return saved;
  });
  await page.waitForTimeout(800);
  try {
    await fn();
  } finally {
    await el.evaluate(
      (node: HTMLElement, saved: Record<string, string>) => {
        Object.assign(node.style, saved);
        const w = window as unknown as { __rbFullscreenState?: { ancestors: HTMLElement[]; savedAncestors: Array<{ idx: number; transform: string }> } };
        const state = w.__rbFullscreenState;
        if (state) {
          for (const { idx, transform } of state.savedAncestors) {
            const el2 = state.ancestors[idx];
            if (el2) el2.style.transform = transform;
          }
          delete w.__rbFullscreenState;
        }
      },
      prev,
    ).catch(() => { /* element may have been re-rendered/removed — ignore */ });
  }
}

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


// ── Display settings and dialogs the Dashboard Demos' recipes need (TODO 10) ──────
//
// One function per thing a person does in the Display tab, in the style of `setValueFormat`
// above: open the tab, drive the control by its id, come back to the Data tab. Each is the only
// place that knows its control; `helpers/dashboard-demos/recipe-runner.ts` composes them.

/** Open Display tab, pick the value widget's field, return to Data tab. */
export async function setValueField(
  page: Page,
  field: string,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  const select = page.locator('#selectValueField');
  await select.waitFor({ state: 'visible', timeout: 10_000 });
  await pickOption(select, field);
  await page.waitForTimeout(300);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** Open Display tab, set the Trend widget's date, value, format, good direction and title, return to Data tab. */
export async function setTrendConfig(
  page: Page,
  opts: { date?: string; value?: string; title?: string; higherIsWorse?: boolean } & NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#configPanel-trend').waitFor({ state: 'visible', timeout: 10_000 });
  if (opts.date !== undefined) await pickOption(page.locator('#selectTrendDate'), opts.date);
  if (opts.value !== undefined) await pickOption(page.locator('#selectTrendValue'), opts.value);
  await setNumberFormat(page, 'Trend', opts);
  if (opts.higherIsWorse !== undefined) await page.locator('#chkTrendHigherIsWorse').setChecked(opts.higherIsWorse);
  if (opts.title !== undefined) await page.locator('#inputWidgetTitle').fill(opts.title);
  await page.waitForTimeout(400);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** Open Display tab, set the Progress widget's goal (`setProgressGoal` is `{ goal }`) and the rest. */
export async function setProgressConfig(
  page: Page,
  opts: { field?: string; goal?: number; title?: string } & NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#configPanel-progress').waitFor({ state: 'visible', timeout: 10_000 });
  if (opts.field !== undefined) await pickOption(page.locator('#selectProgressField'), opts.field);
  await setNumberFormat(page, 'Progress', opts);
  if (opts.goal !== undefined) await fillAmount(page, '#inputProgressGoal', opts.goal, 'Progress');
  if (opts.title !== undefined) await page.locator('#inputWidgetTitle').fill(opts.title);
  await page.waitForTimeout(400);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** The goal of a Progress widget alone. */
export async function setProgressGoal(page: Page, goal: number): Promise<void> {
  await setProgressConfig(page, { goal });
}

/** Open Display tab, pick the Gauge widget's value field, return to Data tab. */
export async function setGaugeField(page: Page, field: string): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  const select = page.locator('#selectGaugeField');
  await select.waitFor({ state: 'visible', timeout: 10_000 });
  await pickOption(select, field);
  await page.waitForTimeout(300);
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** On the open Display tab: a choice the panel offers only when the data leaves one. Chosen from the data already, there is nothing to choose. */
async function pickIfAsked(select: Locator, value: string): Promise<void> {
  if ((await select.count()) > 0) await pickOption(select, value);
}

/**
 * Open Display tab and set up the Map widget: what it shows, the columns, how its numbers are written. A map finds its place, its
 * position and its number by itself: a choice the data leaves none for is not asked, so what matters is checked in what is saved.
 */
export async function setMapConfig(
  page: Page,
  opts: {
    type?: 'region' | 'pin' | 'grid';
    region?: string;
    regionField?: string;
    field?: string;
    latitudeField?: string;
    longitudeField?: string;
  } & NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#configPanel-map').waitFor({ state: 'visible', timeout: 10_000 });
  if (opts.type !== undefined) {
    const kind = page.locator(`#btnMapType-${opts.type}`);
    if ((await kind.count()) > 0) await kind.click();
  }
  if (opts.regionField !== undefined) await pickIfAsked(page.locator('#selectMapDimension'), opts.regionField);
  if (opts.latitudeField !== undefined) await pickIfAsked(page.locator('#selectMapLatField'), opts.latitudeField);
  if (opts.longitudeField !== undefined) await pickIfAsked(page.locator('#selectMapLonField'), opts.longitudeField);
  if (opts.field !== undefined) await pickIfAsked(page.locator('#selectMapMetric'), opts.field);
  await setNumberFormat(page, 'Map', opts);
  if (opts.region !== undefined) {
    // Only when the values are names of countries and of states both: CA, DE and IN are.
    await openMoreOptions(page);
    await pickIfAsked(page.locator('#selectMapRegion'), opts.region);
  }
  await page.waitForTimeout(400);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/** Open Display tab and set up the Sankey widget: where a flow comes from, where it goes, how much it is and how that is written. */
export async function setSankeyConfig(
  page: Page,
  opts: { source?: string; target?: string; value?: string } & NumberFormat,
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#configPanel-sankey').waitFor({ state: 'visible', timeout: 10_000 });
  if (opts.source !== undefined) await pickOption(page.locator('#selectSankeySource'), opts.source);
  if (opts.target !== undefined) await pickOption(page.locator('#selectSankeyTarget'), opts.target);
  if (opts.value !== undefined) await pickIfAsked(page.locator('#selectSankeyValue'), opts.value);
  await setNumberFormat(page, 'Sankey', opts);
  await page.waitForTimeout(400);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/**
 * Open Display tab and set the table's currency, its rows per page (`'all'`: every row, no pages; the box is there
 * once there are pages, or more than a few rows) and its theme (`'' | midnight | simple | modern | bootstrap5 | bulma`). The last two wait under "More options".
 */
export async function setTabulatorOptions(
  page: Page,
  opts: { pageSize?: number | 'all'; theme?: string; currency?: string },
  captureBeforeReturn?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.locator('#configPanel-tabulator').waitFor({ state: 'visible', timeout: 10_000 });
  if (opts.currency !== undefined) await pickOption(page.locator('#selectTableCurrency'), opts.currency);
  if (opts.pageSize !== undefined || opts.theme !== undefined) await openMoreOptions(page);
  if (opts.pageSize !== undefined) {
    const box = page.locator('#inputTabulatorPageSize');
    if (opts.pageSize !== 'all') {
      await box.fill(String(opts.pageSize));
      await box.press('Enter');
    } else if ((await box.count()) > 0) {
      await box.fill('');
      await box.press('Enter');
    }
  }
  if (opts.theme !== undefined) await page.locator('#selectTabulatorTheme').selectOption(opts.theme);
  await page.waitForTimeout(400);
  if (captureBeforeReturn) await captureBeforeReturn();
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/**
 * Replace the current widget's DSL through the Display tab's "Customize with DSL" pane and give the
 * serialize → parse round trip and the autosave time to land (useDslSync 600 ms + autosave 1.2 s).
 * Used for what the pickers cannot say: a chart's series names, a pivot's fields.
 */
export async function setWidgetDsl(page: Page, dsl: string): Promise<void> {
  await page.locator('#btnDisplayTab').click();
  await page.waitForTimeout(500);
  await openDslEditor(page);
  const editor = page.locator('#dslEditorInput');
  await editor.click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, dsl);
  await page.waitForTimeout(3_000);
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(500);
}

/**
 * Open the settings of one column of a table or a record with the button on its name (`columnButton` in
 * `shared/column-button.ts`: a table's header and a record's key have the same one). They take the place of the widget's own
 * in the panel (`ColumnSettingsPanel.tsx`), until `closeColumnSettings`.
 */
export async function openColumnSettings(page: Page, widgetId: string, field: string): Promise<void> {
  const button = page.locator(`[id="btnColumnSettings-${widgetId}-${field}"]`);
  await button.waitFor({ state: 'visible', timeout: 15_000 });
  await button.click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 });
}

/** Back from a column's settings to the widget's own. What was set stands already: there is nothing to confirm. */
export async function closeColumnSettings(page: Page): Promise<void> {
  await page.waitForTimeout(300);
  await page.locator('#btnCloseColumnSettings').click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'hidden', timeout: 5_000 });
  await page.waitForTimeout(300);
}

/** Give a column of a table or a record a title and say how its numbers are written, then return to the Data tab. */
export async function setColumnTitle(
  page: Page,
  widgetId: string,
  field: string,
  title: string,
  how: NumberFormat = {},
): Promise<void> {
  await openColumnSettings(page, widgetId, field);
  await page.locator('#txtColumnTitle').fill(title);
  await setNumberFormat(page, 'Column', how);
  await closeColumnSettings(page);
  await page.locator('#btnDataTab').click();
  await page.waitForTimeout(300);
}

/**
 * Bind one member of the selected cube widget to a dashboard filter (the "Dashboard filter" rows
 * under the cube picker). `index` is the row's position; `paramTo` is the upper end of a `between`.
 */
export async function bindCubeMember(
  page: Page,
  index: number,
  binding: { member: string; operator: string; param: string; paramTo?: string },
): Promise<void> {
  await page.locator('#btnAddCubeBind').click();
  await page.locator(`#selectCubeBindMember-${index}`).selectOption(binding.member);
  await page.locator(`#selectCubeBindOp-${index}`).selectOption(binding.operator);
  await page.locator(`#selectCubeBindParam-${index}`).selectOption(binding.param);
  if (binding.paramTo !== undefined) {
    await page.locator(`#selectCubeBindParamTo-${index}`).selectOption(binding.paramTo);
  }
  await page.waitForTimeout(1_500);
}

/**
 * Fill the Dashboard Filters dialog's form, one row per filter: add it, name it (the id follows the
 * label unless `id` says another), pick its type and control, give it a default, its options and
 * whether it is required. A boolean's default is the dialog's true/false choice.
 * Opens the dialog and closes it with Done, as `addFilterBarParam` does for the DSL pane.
 *
 * The row's own ids change as its label is typed (`inputParamLabel-param1` becomes
 * `inputParamLabel-region`), so each row is found under the name it starts with, then under the
 * name its label gives it.
 */
export async function addFilterBarParamsByForm(
  page: Page,
  params: Array<{
    label: string;
    id?: string;
    type?: string;
    widget?: string;
    defaultValue?: string;
    options?: string;
    required?: boolean;
  }>,
  captureBeforeDone?: () => Promise<void>,
): Promise<void> {
  await page.locator('#btnConfigureFilters').click();
  await page.locator('#btnAddParameter').waitFor({ state: 'visible', timeout: 5_000 });
  for (let i = 0; i < params.length; i++) {
    const p = params[i];
    await page.locator('#btnAddParameter').click();
    await page.locator(`#inputParamLabel-param${i + 1}`).fill(p.label);
    let id = p.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'param';
    if (p.id !== undefined && p.id !== id) {
      // The row is named by its id, so after this every control of it is found under the new one.
      await page.locator(`#inputParamId-${id}`).fill(p.id);
      id = p.id;
    }
    if (p.type !== undefined) await page.locator(`#selectParamType-${id}`).selectOption(p.type);
    if (p.widget !== undefined) await page.locator(`#selectParamWidget-${id}`).selectOption(p.widget);
    if (p.options !== undefined) await page.locator(`#inputParamOptions-${id}`).fill(p.options);
    if (p.defaultValue !== undefined) {
      if (p.type === 'boolean') await page.locator(`#selectParamDefault-${id}`).selectOption(p.defaultValue);
      else await page.locator(`#inputParamDefault-${id}`).fill(p.defaultValue);
    }
    if (p.required !== undefined) await page.locator(`#inputParamRequired-${id}`).setChecked(p.required);
    await page.waitForTimeout(200);
  }
  if (captureBeforeDone) {
    await page.waitForTimeout(300);
    await captureBeforeDone();
  }
  await page.locator('#btnDoneFilters').click();
  await page.waitForTimeout(1_500);
  await page.locator('#formReportParameters').waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(500);
}
