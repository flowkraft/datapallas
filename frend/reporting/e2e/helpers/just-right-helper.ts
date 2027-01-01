// ═══════════════════════════════════════════════════════════════════════════════
// just-right-helper.ts
// The steps of `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`: how a person gets to a state of a widget by
// clicks, what is looked at there, and how each setting is tried once.
//
// The states and the checks are not here. They are the contracts of the Canvas' panel (`lib/explore-data/widget-contracts/` of the
// Agora), the same ones its page of all states shows: what the owner looks at there is what is checked here.
//
// In every state it is looked at WHICH settings are there. Each setting is USED once for its kind of widget (`usesOf`), where it means
// something, and then the widget itself has to look different: a setting that moves nothing but the panel is a fault.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Locator, type Page } from '@playwright/test';
import {
  controlDifferences, controlsOnScreen, DATA_TABS, dataSourceOf, MORE_OPTIONS, QUESTION_AREA, sameControl, SETTINGS_AREA, settingDifferences, WIDGET_STATES,
  wordDifferences, wordsOf, type ContractControl, type PanelContract, type WidgetSettings, type WidgetState,
} from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts';
import type { ParametersConfig } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/stores/canvas-store';
import {
  addAggregation,
  addComputedColumn,
  addCubeToCanvas,
  addCustomWidget,
  addFormula,
  addGroupBy,
  addSlicer,
  addTableToCanvas,
  addUIElement,
  addVisualFilter,
  addVisualSort,
  addWidgetFromQuery,
  openDataTab,
  openDisplayTab,
  getLastWidgetId,
  openMoreOptions,
  pickColumn,
  runSqlQuery,
  selectCubeFields,
  setTimeBucket,
  switchToWidget,
  waitForAnswer,
  type WidgetType,
  writeOwnHtml,
} from './explore-data-test-helper';
import { setChartAxes, setChartType, setDashboardSettings, setGaugeConfig, setProgressGoal, setValueFormat } from './widget-settings-helper';

// ── The way to a state ──────────────────────────────────────────────────────

/** The states of a question that worked when the canvas was saved. */
const WAS_SAVED_BEFORE = ['any-wrong-question', 'any-column-gone'];

/** What the server refuses in a state, or answers too late: what the browser says of that is meant. */
export function refusedIn(state: WidgetState): string[] {
  if (state.answer || WAS_SAVED_BEFORE.includes(state.id)) return ['/api/dp/queries/run-sql'];
  return state.id === 'html-with-a-mistake' ? ['/api/dp/queries/render-html'] : [];
}

/** Goes to a state the way a person does: the data, what is asked of it, the kind of widget, and what the person then sets. Gives the widget's id. */
export async function goTo(page: Page, state: WidgetState): Promise<string> {
  const { question } = state;
  if (WAS_SAVED_BEFORE.includes(state.id)) return openAsSavedBefore(page, state);
  await sayTheCurrency(page, state.dashboard?.currency ?? '');
  if (state.noInternet) await page.route(STREET_MAP, (route) => route.abort());
  await (OWN_WAY[state.id] ?? ask)(page, state);
  const id = await getLastWidgetId(page);
  if (question && !state.isShared && state.widget !== 'slicer' && (await typeOf(page)) !== state.widget) {
    await switchToWidget(page, state.widget as WidgetType);
    await waitForAnswer(page);
  }
  await THEN[state.id]?.(page, id, state);
  await showSettings(page, id, state.column);
  if (state.answer && state.answer !== 'slow') await openTheNextDay(page, state, id);
  return id;
}

/** Says in the gear what the money of the whole dashboard is in, where the state is one of a dashboard that says so. */
async function sayTheCurrency(page: Page, currency: string): Promise<void> {
  const { dashboardSettings } = await savedCanvas(page);
  if ((dashboardSettings?.currency ?? '') !== currency) await setDashboardSettings(page, { currency });
}

/** Puts the widget on the canvas and asks its question. */
export async function ask(page: Page, { question, widget, settings }: WidgetState): Promise<void> {
  if (!question || (widget === 'slicer' && 'sql' in question)) {
    await addUIElement(page, widget as 'text' | 'divider' | 'iframe' | 'slicer');
    if (!question) return;
  }
  if ('sql' in question) {
    if (widget !== 'slicer') await addWidgetFromQuery(page);
    if (!question.sql) return;
    await runSqlQuery(page, question.sql);
  } else if ('cube' in question) {
    await addCubeToCanvas(page, question.cube);
    if (question.dimensions.length + question.measures.length === 0) return;
    await selectCubeFields(page, question.dimensions, question.measures);
  } else if (widget === 'slicer') {
    await addSlicer(page, question.table, (settings.dslConfig as { field: string }).field);
  } else {
    // "Your own HTML" was offered under every widget; for now a custom one alone has it:
    // await addTableToCanvas(page, question.table);
    await (widget === 'html' ? addCustomWidget : addTableToCanvas)(page, question.table);
    for (const [i, { aggregation, field }] of (question.summarize ?? []).entries()) await addAggregation(page, i, aggregation, field);
    for (const column of question.groupBy ?? []) await addGroupBy(page, asListed(column, question.linked));
    for (const [column, part] of Object.entries(question.groupByBuckets ?? {})) await setTimeBucket(page, column, part as Parameters<typeof setTimeBucket>[2]);
  }
  await waitForAnswer(page);
}

/** A column as the lists of the Canvas have it: one of a linked table with that table before it, `customer.segment`. */
function asListed(column: string, linked: Array<{ name: string; column: string }> = []): string {
  const link = linked.find(({ name }) => name === column);
  return link ? `${link.name.slice(0, -link.column.length - 1)}.${link.column}` : column;
}

type Steps = (page: Page, state: WidgetState) => Promise<void>;

/** The states no question leads to straight away: the kind of widget fitted, and then the question became another one. */
const OWN_WAY: Record<string, Steps> = {
  'value-many-rows': async (page) => {
    await addTableToCanvas(page, 'dash_demo.orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await waitForAnswer(page);
    await switchToWidget(page, 'value');
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
  },
  'trend-no-date': async (page) => {
    await addTableToCanvas(page, 'dash_demo.orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addGroupBy(page, 'order_ts');
    await waitForAnswer(page);
    await switchToWidget(page, 'trend');
    await page.locator('#btnRemoveGroupBy-order_ts').click();
    await addGroupBy(page, 'channel');
    await waitForAnswer(page);
  },
  'sankey-of-averages': async (page) => {
    await addTableToCanvas(page, 'dash_demo.orders');
    await addAggregation(page, 0, 'SUM', 'total_amount');
    await addGroupBy(page, 'channel');
    await addGroupBy(page, 'status');
    await waitForAnswer(page);
    await switchToWidget(page, 'sankey');
    await page.locator('#selectAggFunc-0').selectOption('AVG');
    await waitForAnswer(page);
  },
  // A pie of what was sold, until the repairs cost more than they brought.
  'pie-below-zero': async (page, { question }) => {
    const { sql } = question as { sql: string };
    await addWidgetFromQuery(page);
    await runSqlQuery(page, sql.replace('-7300', '7300'));
    await waitForAnswer(page);
    await switchToWidget(page, 'chart');
    await setChartType(page, 'pie');
    await runSqlQuery(page, sql);
    await waitForAnswer(page);
  },
  // Asked for the first time, and nobody answers.
  'any-slow-answer': async (page, { question }) => {
    const { table } = question as { table: string };
    await page.route(ITS_QUERY, () => undefined);
    await page.locator(`[id="btnTable-${table}"]`).click();
    await page.locator('#visualizeAsSection').waitFor({ state: 'visible', timeout: 45_000 });
  },
};

/** What a person sets in a state, where it is not what the Canvas picks by itself. */
const THEN: Record<string, (page: Page, widgetId: string, state: WidgetState) => Promise<void>> = {
  'value-currency-of-its-own': (page) => setValueFormat(page, { currency: 'GBP' }),
  'gauge-colored-ranges': (page) => setGaugeConfig(page, { bands: [0.5, 0.8] }),
  'gauge-above-the-maximum': (page) => setGaugeConfig(page, { max: 20000 }),
  'progress-toward-a-goal': (page) => setProgressGoal(page, 5000000),
  'progress-above-the-goal': (page) => setProgressGoal(page, 20000),
  'progress-percentage-with-a-goal': (page) => setProgressGoal(page, 0.95),
  'progress-below-zero': (page) => setProgressGoal(page, 10000),
  'area-over-months': (page) => setChartType(page, 'area'),
  'donut-many-names': (page) => setChartType(page, 'doughnut'),
  'pie-few-slices': (page) => setChartType(page, 'pie'),
  'waterfall-steps': (page) => setChartType(page, 'waterfall'),
  'funnel-steps': (page) => setChartType(page, 'funnel'),
  'scatter-rows-of-a-table': (page) => setChartType(page, 'scatter'),
  'bubble-three-numbers': (page) => setChartType(page, 'bubble'),
  'box-plot-rows-of-a-table': async (page) => {
    await setChartType(page, 'boxplot');
    await setChartAxes(page, { y: 'list_price' });
  },
  'table-totals': (page) => switchOn(page, '#chkTableTotals'),
  'table-column-highlight': async (page, widgetId) => {
    await switchOn(page, '#chkTableTotals');
    await showSettings(page, widgetId, 'total_amount_sum');
    await page.locator('#selectColumnHighlight').selectOption('above');
  },
  'pivot-two-names-down': async (page) => {
    await openDisplayTab(page);
    await openMoreOptions(page);
    await page.locator('#chkPivotSubtotals').check();
  },
  'pivot-heat-map': (page) => switchOn(page, '#chkPivotHeatmap'),
  'pivot-field-left-out': (page) => clickInDisplay(page, '#btnRemovePivotField-status'),
  'pivot-average-of-averages': (page) => clickInDisplay(page, '#btnRemovePivotField-status'),
  'pivot-many-columns': (page) => clickInDisplay(page, '#btnSwapPivotAxes'),
  'pivot-nothing-in-it': (page) => clickInDisplay(page, '#btnRemovePivotField-channel', '#btnRemovePivotField-status', '#btnRemovePivotField-total_amount_sum'),
  'map-heat': (page) => clickInDisplay(page, '#btnMapType-grid'),
  'html-drawn-by-a-script': writesItsHtml,
  // While it is written the last drawing stays, and the panel says what is wrong (M135). Whoever opens the canvas again reads it in the widget.
  'html-with-a-mistake': async (page, widgetId, state) => {
    await writesItsHtml(page, widgetId, state);
    await expect.poll(async () => (await saved(page, widgetId))?.displayConfig.html, { timeout: 15_000 }).toBe(state.settings.html);
    await openAgain(page, widgetId);
  },
  'html-not-written': writesItsHtml,
  'slicer-starts-with-a-value': async (page) => {
    await page.locator('#inputSlicerLabel').fill('Where it was sold');
    await page.locator('#btnSlicerStart').click();
    await page.locator('#itemSlicerStart-web').click();
    await page.keyboard.press('Escape');
  },
  'text-written': (page) => page.locator('#txtWidgetTextContent').fill('# Sales\nAll channels, **without** returns.\n\n- web\n- shops'),
  'frame-page': async (page) => {
    await page.locator('#txtIframeUrl').fill('https://example.com/');
    await page.locator('#txtIframeUrl').press('Enter');
    await page.locator('#inputWidgetTitle').fill('Our supplier');
  },
};

async function writesItsHtml(page: Page, _widgetId: string, { settings }: WidgetState): Promise<void> {
  await writeOwnHtml(page, settings.html as string);
}

async function clickInDisplay(page: Page, ...controls: string[]): Promise<void> {
  await openDisplayTab(page);
  for (const control of controls) await page.locator(control).click();
}

async function switchOn(page: Page, control: string): Promise<void> {
  await openDisplayTab(page);
  await page.locator(control).check();
}

/** The type picked in "Visualize as". */
async function typeOf(page: Page): Promise<string> {
  const picked = page.locator('[id^="btnVisualizeAs-"][aria-pressed="true"]');
  return (await picked.count()) ? (await picked.first().getAttribute('id'))!.replace('btnVisualizeAs-', '') : '';
}

/** Selects a widget by its heading and shows its settings: those of one of its columns, when the state is about one. */
export async function showSettings(page: Page, widgetId: string, column?: string): Promise<void> {
  const divider = page.locator(`[id="widgetDivider-${widgetId}"]`);
  const active = page.locator(`#widgetActive[data-widget-id="${widgetId}"]`);
  if (await divider.count()) await divider.click();
  else if ((await active.count()) === 0) await page.locator(`[id="widgetHeader-${widgetId}"]`).click({ position: { x: 60, y: 10 } });
  const display = page.locator('#btnDisplayTab');
  if (await display.count()) await display.click(); // a slicer, a text, a line and a web page have one page, without tabs
  if (!column || (await page.locator('#panelColumnSettings').count())) return;
  await page.locator(`[id="btnEditColumn-${column}"]`).click();
  await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 });
}

// ── The answers the sample data cannot give ─────────────────────────────────

const STREET_MAP = /tile\.openstreetmap\.org/;
const ITS_QUERY = '**/api/dp/queries/run-sql';

/** The canvas opened the next day, when the same question has no rows, or gets no answer. */
async function openTheNextDay(page: Page, state: WidgetState, widgetId: string): Promise<void> {
  await whenSaved(page, widgetId);
  await page.route(ITS_QUERY, async (route) => {
    if (state.answer === 'empty') await route.fulfill({ json: { data: [], columns: [], totalRows: 0, executionTimeMs: 1 } });
    else await route.fulfill({ status: 500, json: { error: 'query_failed', message: 'Connection refused' } });
  });
  await openAgain(page, widgetId, state.column);
}

/**
 * The canvas opened after its database has changed: the column was there when the canvas was saved. No click leads here, because the Canvas
 * takes no question that does not work, so what it saved is written for it.
 */
async function openAsSavedBefore(page: Page, state: WidgetState): Promise<string> {
  const id = `w-${state.id}`;
  await page.evaluate(async ([address, widget]) => {
    const canvas = await (await fetch(address)).json();
    const put = await fetch(address, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: JSON.stringify({ ...JSON.parse(canvas.state || '{}'), widgets: [widget] }) }),
    });
    if (!put.ok) throw new Error(`the canvas could not be saved: ${put.status}`);
  }, [
    `/api/dp/canvases/${page.url().split('/').pop()}`,
    { id, type: state.widget, dataSource: dataSourceOf(state.question), displayConfig: state.settings, gridPosition: { x: 0, y: 0, w: 6, h: 6 }, columns: null, shape: null },
  ] as const);
  await openAgain(page, id);
  return id;
}

async function openAgain(page: Page, widgetId: string, column?: string): Promise<void> {
  await page.reload();
  await page.locator(`[id="widgetHeader-${widgetId}"]`).waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('#schemaBrowserTablesList').waitFor({ state: 'visible', timeout: 60_000 });
  await showSettings(page, widgetId, column);
}

/** After a state: everything is answered again, and the canvas is empty for the next one. */
export async function leave(page: Page, widgetId: string): Promise<void> {
  await page.unroute(ITS_QUERY);
  await page.unroute(STREET_MAP);
  await takeAway(page, widgetId);
}

/** Takes the selected widget off the canvas with its cross. */
export async function takeAway(page: Page, widgetId: string): Promise<void> {
  await page.locator(`[id="btnDeleteWidget-${widgetId}"], [id="btnDeleteDivider-${widgetId}"]`).click();
  await page.locator(`[id="widget-${widgetId}"], [id="widgetDivider-${widgetId}"]`).waitFor({ state: 'detached', timeout: 10_000 });
}

// ── What is looked at ───────────────────────────────────────────────────────

/** The canvas as it is saved. */
export async function savedCanvas(page: Page): Promise<{
  widgets?: (WidgetSettings & { id: string })[]; dashboardSettings?: { currency?: string }; parametersConfig?: ParametersConfig | null;
}> {
  return page.evaluate(async () => {
    const canvas = await (await fetch(`/api/dp/canvases/${location.pathname.split('/').pop()}`)).json();
    return JSON.parse(canvas.state || '{}');
  });
}

const saved = async (page: Page, widgetId: string): Promise<WidgetSettings | undefined> =>
  (await savedCanvas(page)).widgets?.find((w) => w.id === widgetId);

/** Waits until the canvas is saved with everything that was set. */
async function whenSaved(page: Page, widgetId: string): Promise<void> {
  await page.waitForTimeout(1_500);
  await expect.poll(async () => (await saved(page, widgetId))?.dataSource ?? null, { timeout: 15_000 }).not.toBeNull();
}

/** A part of the panel against its contract: what is there, in which order, what is missing, what is too much, which trap is open. */
async function panelDifferences(page: Page, contract: PanelContract, area = SETTINGS_AREA): Promise<string[]> {
  return controlDifferences(contract, await page.evaluate(controlsOnScreen, [area, MORE_OPTIONS] as [string, string]));
}

/** Everything that differs from the contract: the panel, the words on the widget, its settings. None: just right. */
export async function differences(page: Page, state: WidgetState, widgetId: string): Promise<string[]> {
  const widget = await saved(page, widgetId);
  return [
    ...(await panelDifferences(page, state)),
    ...wordDifferences(state, await page.evaluate(wordsOf, `widgetDragHandle-${widgetId}`)),
    ...(widget ? settingDifferences(state, widget) : ['the widget is not saved yet']),
  ];
}

/** Waits until nothing differs any more: an answer may be on its way, and the canvas is saved a moment after the last click. Gives what is left. */
export const whatIsNotRight = (page: Page, state: WidgetState, widgetId: string, patience = 12_000): Promise<string[]> =>
  untilNone(page, patience, () => differences(page, state, widgetId));

export async function untilNone(page: Page, patience: number, read: () => Promise<string[]>): Promise<string[]> {
  const end = Date.now() + patience;
  let left = await read();
  while (left.length > 0 && Date.now() < end) {
    await page.waitForTimeout(500);
    left = await read();
  }
  return left;
}

/** The Data tab of a state that has a short list of its own: the steps in their order, no more, no less. Leaves it open. */
async function whatIsNotRightInTheDataTab(page: Page, stateId: string): Promise<string[]> {
  if (await page.locator('#btnDataTab').count()) await openDataTab(page);
  return (await untilNone(page, 5_000, () => panelDifferences(page, DATA_TABS[stateId], QUESTION_AREA))).map((one) => `Data: ${one}`);
}

// ── Every setting, used once ────────────────────────────────────────────────

/** States whose widget still asks for something or has nothing to draw: a setting shows nothing there that it does not show elsewhere. */
const DRAWS_NOTHING = ['html-with-a-mistake', 'html-not-written', 'progress-no-goal-yet', 'text-empty', 'frame-empty'];
/** Settings that mean something in one state only, or show there best. */
const SHOWS_BEST_IN: Record<string, (state: WidgetState) => boolean> = {
  inputNoDataMessage: (state) => state.answer === 'empty',
};

const meansSomething = (state: WidgetState, { id }: ContractControl): boolean =>
  SHOWS_BEST_IN[id] ? SHOWS_BEST_IN[id](state) : !state.answer || state.answer === 'empty';

/**
 * What is used where, by the state's id. Of the states that share a panel (`kindOf`) each setting is used in one: the first where it is
 * in sight and the widget draws something, else the first where it waits under "More options".
 */
export function usesOf<S extends PanelContract & { id: string }>(
  states: S[], kindOf: (state: S, control: ContractControl) => string, mayUse: (state: S, control: ContractControl) => boolean = () => true,
): Map<string, ContractControl[]> {
  const uses = new Map<string, ContractControl[]>();
  const taken = new Set<string>();
  const inOrder = [...states.filter((s) => !DRAWS_NOTHING.includes(s.id)), ...states.filter((s) => DRAWS_NOTHING.includes(s.id))];
  for (const part of ['visible', 'moreOptions'] as const) {
    for (const state of inOrder) {
      for (const control of state[part]) {
        const once = `${kindOf(state, control)} ${control.id}`;
        if (taken.has(once) || !mayUse(state, control)) continue;
        taken.add(once);
        uses.set(state.id, [...(uses.get(state.id) ?? []), control]);
      }
    }
  }
  return uses;
}

/** The settings of the Display tab, for each kind of widget. The states every widget has bring none of their own. */
export const SETTINGS_USED = usesOf(WIDGET_STATES.filter((state) => !state.isShared && !state.filters), (state) => state.widget, meansSomething);
/** The steps of the Data tab: the same ones for every kind of widget, so each is used once in all. */
export const STEPS_USED = usesOf(Object.entries(DATA_TABS).map(([id, tab]) => ({ id, ...tab })), () => 'Data');

/** Looks at a state somebody has just come to, on both tabs, and uses the settings that are used there. Gives what is wrong. */
export async function lookAt(page: Page, state: WidgetState, widgetId: string): Promise<string[]> {
  const wrong = await whatIsNotRight(page, state, widgetId);
  if (wrong.length > 0) return wrong;
  const uses = async (controls: ContractControl[] = [], part: Part) => {
    for (const control of controls) {
      const said = await use(page, part, widgetId, control);
      wrong.push(...said);
      if (said.length > 0) return; // the state is not as it was: the settings after this one would be blamed for it
    }
  };
  await uses(SETTINGS_USED.get(state.id), { contract: state, area: SETTINGS_AREA, column: state.column });
  if (DATA_TABS[state.id]) {
    wrong.push(...(await whatIsNotRightInTheDataTab(page, state.id)));
    await uses(STEPS_USED.get(state.id), { contract: DATA_TABS[state.id], area: QUESTION_AREA });
    if (await page.locator('#btnDisplayTab').count()) await openDisplayTab(page);
  }
  wrong.push(...(await whatIsNotRight(page, state, widgetId)).map((one) => `after its settings were used: ${one}`));
  return wrong;
}

type Says = (text: string) => string[];

/** A part of the panel, and what is right there. */
interface Part { contract: PanelContract; area: string; column?: string }

/**
 * Uses a control, and says what is wrong: nothing happened in the panel, nothing on the widget, the widget broke, or Undo did not bring
 * both back.
 */
async function use(page: Page, part: Part, widgetId: string, control: ContractControl): Promise<string[]> {
  const says: Says = (text) => [`"${control.label}" (${control.id}): ${text}`];
  if (part.contract.moreOptions.includes(control)) await openMoreOptions(page);
  const found = page.locator(`#${part.area}`).locator(control.id.endsWith('*') ? `[id^="${control.id.slice(0, -1)}"]` : `[id="${control.id}"]`);
  const opens = OPENS.find((way) => sameControl(way.id, control.id));
  if (opens) return (await opens.isFine(page, found, () => showSettings(page, widgetId, part.column))) ? [] : says(opens.what);

  const before = await panel(page, part.area);
  const drawn = await pictureOf(page, widgetId);
  const alreadySaid = await errorOf(page, widgetId);
  const own = MORE_THAN_A_CLICK.find((way) => sameControl(way.id, control.id));
  const did = own ? await own.does(page, found) : await change(page, found, control.id);
  if (!did) return says('there is nothing else to choose here');
  const wrong: string[] = [];
  const happens = (what: string, check: Promise<unknown>) => check.catch(() => wrong.push(...says(`${did}, and ${what}`)));
  await happens('nothing changes in the panel', expect.poll(() => panel(page, part.area), { timeout: 5_000 }).not.toEqual(before));
  if (wrong.length > 0) return wrong;
  for (const problem of await broken(page, part.area, widgetId, alreadySaid)) wrong.push(...says(`${did}: ${problem}`));
  const shows = SHOWS_ELSEWHERE.find((way) => sameControl(way.id, control.id));
  let changed = drawn;
  if (shows) await happens(shows.what, shows.check(page, widgetId));
  else await happens('the widget looks as before', expect.poll(async () => (changed = await pictureOf(page, widgetId)), { timeout: 10_000 }).not.toBe(drawn));

  // What is one click is one step back.
  const isBack = async () => (JSON.stringify(await panel(page, part.area)) === JSON.stringify(before) ? await panelDifferences(page, part.contract, part.area) : ['not as before']);
  for (let steps = own?.steps ?? 1; steps > 0; steps--) {
    await page.locator('#btnCanvasUndo').click();
    await page.waitForTimeout(300);
    if ((await isBack()).length === 0) break;
  }
  await happens('Undo does not bring the panel back', expect.poll(isBack, { timeout: 8_000 }).toEqual([]));
  await happens('Undo does not bring the widget back', expect.poll(async () => isTheOne(page, drawn, changed, await pictureOf(page, widgetId)), { timeout: 10_000 }).toBe(true));
  return wrong;
}

/** The widget as it looks, once it stands still. */
export async function pictureOf(page: Page, widgetId: string): Promise<string> {
  const widget = page.locator(`[id="widget-${widgetId}"], [id="widgetDivider-${widgetId}"]`).first();
  const take = async () => (await widget.screenshot()).toString('base64');
  let last = await take();
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(250);
    const now = await take();
    if (now === last) break;
    last = now;
  }
  return last;
}

/**
 * Whether a picture shows the widget as it was. A map or a chart that is fitted anew may stand a few pixels beside where it stood:
 * that is what it was, as long as next to nothing of what had changed is left.
 */
async function isTheOne(page: Page, was: string, changed: string, now: string): Promise<boolean> {
  if (now === was) return true;
  const [left, all] = await page.evaluate(async (pictures) => {
    const [one, other, third] = await Promise.all(pictures.map(async (picture) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const drawing = canvas.getContext('2d')!;
      drawing.drawImage(image, 0, 0);
      return drawing.getImageData(0, 0, image.width, image.height);
    }));
    /** How many dots of one picture have nothing like them in the other, not even two dots further. */
    const alone = (a: ImageData, b: ImageData): number => {
      const isLike = (at: number, to: number) => Math.abs(a.data[at] - b.data[to]) < 48 && Math.abs(a.data[at + 1] - b.data[to + 1]) < 48 && Math.abs(a.data[at + 2] - b.data[to + 2]) < 48;
      let count = 0;
      for (let y = 2; y < a.height - 2; y++) {
        for (let x = 2; x < a.width - 2; x++) {
          const at = 4 * (y * a.width + x);
          let isThere = isLike(at, at);
          for (let dy = -2; dy <= 2 && !isThere; dy++) for (let dx = -2; dx <= 2 && !isThere; dx++) isThere = isLike(at, at + 4 * (dy * a.width + dx));
          if (!isThere) count++;
        }
      }
      return count;
    };
    const differ = (b: ImageData) => (b.width !== one.width || b.height !== one.height ? Infinity : alone(one, b) + alone(b, one));
    return [differ(other), differ(third)];
  }, [was, now, changed]);
  return left * 5 < all;
}

/** What a part of the panel says now, one control after the other: a box and a list their value, a switch and a button whether they are on. */
export async function panel(page: Page, area: string): Promise<string[]> {
  return page.locator(`#${area}`).locator('button[id],input[id],select[id],textarea[id],[contenteditable=true][id]').evaluateAll((all) => all.map((e) => {
    const input = e as HTMLInputElement;
    if (input.type === 'checkbox') return `${e.id} ${input.checked}`;
    if (e.tagName === 'BUTTON') return `${e.id} ${e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') ?? e.textContent}`;
    return `${e.id} ${input.value ?? e.textContent}`;
  }));
}

/** What a person would type into these boxes; into the others a word, or the next number. */
const TYPES: Record<string, string> = { inputColumnWidth: '300', htmlEditorInput: '<p>Something else</p>' };

/** Another choice than the one that stands. Says in words what was done; undefined: there is no other. */
export async function change(page: Page, controls: Locator, id: string): Promise<string | undefined> {
  const first = controls.first();
  const kind = await first.evaluate((e) => (e.tagName === 'INPUT' ? (e as HTMLInputElement).type : e.tagName.toLowerCase()));
  if (kind === 'checkbox') {
    await first.click();
    return 'switched';
  }
  if (kind === 'select') {
    const other = await first.evaluate((e) => {
      const list = e as HTMLSelectElement;
      return Array.from(list.options).reverse().find((o) => !o.disabled && !o.hidden && o.value !== list.value)?.value;
    });
    if (other === undefined) return undefined;
    await first.selectOption(other);
    return `"${other}" picked`;
  }
  if ((await first.getAttribute('role')) === 'combobox') {
    await first.click();
    const other = page.locator('#pickColumn [cmdk-item]:not([aria-current]) [id^="itemColumn-"]').last();
    if ((await other.count()) === 0) return undefined;
    const picked = (await other.getAttribute('id'))!.slice('itemColumn-'.length);
    await other.click();
    return `"${picked}" picked`;
  }
  if (kind === 'button') {
    // Buttons of a kind stand beside each other, one of them on.
    const other = await controls.evaluateAll((all) => {
      const free = all.filter((e) => e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled && e.getAttribute('aria-disabled') !== 'true');
      return (free.find((e) => (e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked')) !== 'true') ?? free[0])?.id;
    });
    if (!other) return undefined;
    await page.locator(`[id="${other}"]`).click();
    return `"${other}" clicked`;
  }
  const typed = TYPES[id] ?? await first.evaluate((e) => {
    const box = e as HTMLInputElement;
    if (box.inputMode !== 'decimal' && box.inputMode !== 'numeric' && box.type !== 'number') return 'Something else';
    return box.value ? String(Number(box.value.replace(/[^\d.-]/g, '')) + 1) : '3';
  });
  await first.fill(typed);
  await first.press('Enter');
  return `"${typed}" typed`;
}

/** What the widget says is wrong; nothing when it is well. */
export async function errorOf(page: Page, widgetId: string): Promise<string> {
  const error = page.locator(`[id="widgetError-${widgetId}"]`);
  return (await error.count()) ? ((await error.textContent()) ?? '').trim() : '';
}

/** What a reader or a person building must never see, whatever was clicked. */
async function broken(page: Page, area: string, widgetId: string, alreadySaid: string): Promise<string[]> {
  await page.waitForTimeout(250);
  await page.locator(`[id="widgetLoading-${widgetId}"]`).waitFor({ state: 'detached', timeout: 30_000 });
  const error = await errorOf(page, widgetId);
  const out = error && error !== alreadySaid ? [`the widget says "${error.slice(0, 200)}"`] : [];
  const nameless = (await page.evaluate(controlsOnScreen, [area, MORE_OPTIONS] as [string, string])).filter((c) => !c.label);
  return [...out, ...nameless.map((c) => `a setting without a name (${c.id})`)];
}

/** True once it is there; false when it does not come. */
export const comes = (what: Locator, state: 'visible' | 'detached' = 'visible'): Promise<boolean> =>
  what.first().waitFor({ state, timeout: 5_000 }).then(() => true, () => false);

/** A button that only opens or closes something: it has to, and nothing is set by that. */
const opensAndCloses = (id: string, opened: string, what: string, close: (page: Page, found: Locator) => Promise<void>) => ({
  id, what,
  isFine: async (page: Page, found: Locator): Promise<boolean> => {
    await found.first().click();
    const isOpen = await comes(page.locator(opened));
    if (isOpen) await close(page, found);
    return isOpen && (await comes(page.locator(opened), 'detached'));
  },
});
const withEscape = (page: Page) => page.keyboard.press('Escape');
const withTheSameButton = (_page: Page, found: Locator) => found.first().click();

const OPENS: Array<{ id: string; what: string; isFine: (page: Page, found: Locator, goBack: () => Promise<void>) => Promise<boolean> }> = [
  opensAndCloses('btnEditColumn-*', '#panelColumnSettings', 'the settings of the column do not open and close', (page) => page.locator('#btnCloseColumnSettings').click()),
  opensAndCloses('btnSlicerUseFilterBar', '#dlgFilterBarConfig', 'the filters do not open and close', (page) => page.locator('#btnDoneFilters').click()),
  opensAndCloses('btnPickTableOrCube', '[id^="itemPickTable-"]', 'the tables do not open and close', withEscape),
  opensAndCloses('btnShowColumns', '#columnNames', 'the names of the columns do not open and close', withTheSameButton),
  opensAndCloses('btnHintUseCube', '[id^="itemPickCube-"]', 'the cubes do not open and close', withEscape),
  opensAndCloses('btnMoreGroupBy', '#pickColumn', 'the other columns do not open and close', withEscape),
  opensAndCloses('btnShowHtmlExample', '#dslExampleContainer', 'the example does not open and close', (page) => page.locator('#btnCloseDslExample').click()),
  opensAndCloses('btnAiHelpHtml', '#txtAiRequirement', 'the help of the AI does not open and close', (page) => page.locator('#btnCloseAiHelp').click()),
  opensAndCloses('btnAggMore-*', '[id^="btnAggWhere-"]', 'what else can be said of a number does not open and close', withTheSameButton),
  {
    id: 'btnCloseColumnSettings', what: 'there is no way back to the widget',
    isFine: async (page, found, goBack) => {
      await found.click();
      const isClosed = await comes(page.locator('#panelColumnSettings'), 'detached');
      await goBack();
      return isClosed;
    },
  },
  {
    id: 'inputFindColumn', what: 'it does not find a column, or does not give all of them back',
    isFine: async (page, found) => {
      const columns = page.locator('[id^="btnEditColumn-"]');
      const all = await columns.count();
      await found.fill('date');
      const isShorter = await expect.poll(() => columns.count()).toBeLessThan(all).then(() => true, () => false);
      await found.fill('');
      return isShorter && (await columns.count()) === all;
    },
  },
];

/** With the keyboard, as somebody without a mouse does: taken with Space, two lines down, put with Space. */
const twoLinesDown = async (page: Page, found: Locator): Promise<string> => {
  // Of a list of columns the second one: the first is often a key, and that is left out.
  await found.nth(Math.min(1, (await found.count()) - 1)).focus();
  for (const key of ['Space', 'ArrowDown', 'ArrowDown', 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
  }
  return 'moved two lines down';
};

/** Settings that take more than a click, and how many steps Undo has for them at most (one, unless it says otherwise). */
const MORE_THAN_A_CLICK: Array<{ id: string; steps?: number; does: (page: Page, found: Locator) => Promise<string> }> = [
  // A number of one's own starts where the column was: nothing jumps until another one is typed.
  ...[['selectGaugeMaxField', '#inputGaugeMax'], ['selectProgressGoalField', '#inputProgressGoal'], ['selectChartGoalField', '#inputChartGoal']].map(([id, box]) => ({
    id, steps: 2,
    does: async (page: Page, found: Locator) => {
      await found.selectOption('');
      await page.locator(box).fill('700');
      await page.locator(box).press('Enter');
      return 'a number of its own typed, 700';
    },
  })),
  // An axis is written short by itself from a million on: what these two say is seen on the numbers.
  {
    id: 'chkChartCompact', steps: 2,
    does: async (page, found) => {
      await page.locator('#chkChartLabels').check();
      await found.check();
      return 'the numbers written on the chart, and short';
    },
  },
  {
    id: 'inputChartDecimals', steps: 2,
    does: async (page, found) => {
      await page.locator('#chkChartLabels').check();
      await found.fill('3');
      await found.press('Enter');
      return 'the numbers written on the chart, with three decimals';
    },
  },
  { id: 'dragColumn-*', does: twoLinesDown },
  { id: 'btnDragPivotField-*', does: twoLinesDown },
  {
    id: 'btnAddPivotField-*',
    does: async (page, found) => {
      await found.first().click();
      await page.locator('[id^="btnPickPivotField-"]:not([aria-disabled="true"])').first().click();
      return 'a field added';
    },
  },
  {
    id: 'btnSlicerStart',
    does: async (page, found) => {
      await found.click();
      await page.locator('[id^="itemSlicerStart-"]').last().click();
      await page.keyboard.press('Escape');
      return 'a first value picked';
    },
  },
  {
    id: 'txtIframeUrl',
    does: async (_page, found) => {
      await found.fill('https://example.org/');
      await found.press('Enter');
      return 'another address typed';
    },
  },
  {
    id: 'btnText-*',
    does: async (page) => {
      await page.locator('#txtWidgetTextContent').focus();
      for (const key of ['Control+Home', 'ArrowRight', 'ArrowRight', 'Shift+End']) await page.keyboard.press(key); // "# Sales"
      await page.locator('#btnText-italic').click();
      return 'the heading set in italics';
    },
  },
  { id: 'selectSlicerSort', does: async (_page, found) => { await found.selectOption('desc'); return 'the last name put first'; } },
  { id: 'selectMapPlace', does: async (_page, found) => { await found.selectOption('country_code'); return 'the country picked'; } },
  // The steps of the question, of a list of products; a column of a linked table, of a list of orders.
  { id: 'btnAddLinkedColumn', does: async (page) => { await pickColumn(page, 'btnAddLinkedColumn', 'customer.segment'); return 'the segment of the customer picked'; } },
  { id: 'btnAddFilter', steps: 6, does: async (page) => { await addVisualFilter(page, 0, 'list_price', 'greater_than', '500'); return 'only the expensive ones asked for'; } },
  { id: 'btnAddAggregation', steps: 6, does: async (page) => { await addAggregation(page, 0, 'AVG', 'list_price'); return 'the average price asked for'; } },
  { id: 'btnAddSort', steps: 6, does: async (page) => { await addVisualSort(page, 0, 'list_price', 'DESC'); return 'the most expensive one put first'; } },
  {
    id: 'btnAddLimit',
    does: async (page, found) => {
      await found.click();
      await page.locator('#inputLimit').fill('5');
      await page.locator('#inputLimit').press('Enter');
      return 'five rows asked for';
    },
  },
  { id: 'btnAddComputed', steps: 6, does: async (page) => { await addComputedColumn(page, 0, 'margin', 'list_price', '-', 'unit_cost'); return 'the margin calculated'; } },
  { id: 'btnAddFormula', steps: 6, does: async (page) => { await addFormula(page, 0, 'price_with_tax', 'ROUND(list_price * 1.19, 2)'); return 'the price with tax written as a formula'; } },
];

/** Clicks from the middle of the widget outwards, until something is picked: a bar, a row, a country, a flow. */
async function clickOnWhatItDraws(page: Page, widgetId: string): Promise<void> {
  const box = (await page.locator(`[id="widgetViz-${widgetId}"]`).boundingBox())!;
  const at = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];
  for (const y of at) {
    for (const x of at) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      if (await page.locator('#selectionBar').waitFor({ state: 'visible', timeout: 400 }).then(() => true, () => false)) return;
    }
  }
  throw new Error('no click picks anything');
}

async function clearSelections(page: Page): Promise<void> {
  await page.locator('#btnClearSelections').click();
  await page.locator('#selectionBar').waitFor({ state: 'detached', timeout: 5_000 });
}

/** Settings that show elsewhere than on the widget at once. `check` waits for it, and leaves everything as it was. */
const SHOWS_ELSEWHERE: Array<{ id: string; what: string; check: (page: Page, widgetId: string) => Promise<void> }> = [
  ...['chkChartClicksFilter', 'chkTableClicksFilter', 'chkMapClicksFilter', 'chkSankeyClicksFilter'].map((id) => ({
    id, what: 'a click on the widget picks nothing',
    check: async (page: Page, widgetId: string) => {
      await clickOnWhatItDraws(page, widgetId);
      await clearSelections(page);
    },
  })),
  {
    id: 'chkSlicerMultiSelect', what: 'a second value does not take the place of the first',
    check: async (page, widgetId) => {
      const values = page.locator(`[id^="slicerValue-${widgetId}-"]`);
      for (const i of [0, 1]) {
        await values.nth(i).click();
        await expect(values.nth(i)).toHaveAttribute('aria-pressed', 'true');
      }
      await expect(values.nth(0)).toHaveAttribute('aria-pressed', 'false');
      await clearSelections(page);
    },
  },
  {
    id: 'selectMapPlace', what: 'the pointer calls a point by another name',
    check: async (page, widgetId) => {
      const at = await page.evaluate((id) => {
        const map = (document.getElementById(id)!.closest('rb-map') as Element & { getMapInstance(): any }).getMapInstance();
        const points: Array<{ x: number; y: number }> = [];
        map.eachLayer((layer: any) => { if (layer.getLatLng && layer.getRadius) points.push(map.latLngToContainerPoint(layer.getLatLng())); });
        const box = map.getContainer().getBoundingClientRect();
        const point = points.find((p) => p.x > 60 && p.x < box.width - 10)!; // not under the buttons of the map
        return { x: box.x + point.x, y: box.y + point.y };
      }, `widgetMap-${widgetId}`);
      await page.mouse.move(at.x - 1, at.y);
      await page.waitForTimeout(100); // the map looks at the pointer now and then, not at each step
      await page.mouse.move(at.x, at.y);
      await expect(page.locator(`[id="widgetMap-${widgetId}"] .leaflet-tooltip`)).toHaveText(/^[A-Z]{2}City/); // its name, then the other columns
      await page.mouse.move(1, 1);
    },
  },
  {
    id: 'txtIframeUrl', what: 'the widget shows another page',
    check: (page, widgetId) => expect(page.locator(`[id="widget-${widgetId}"] iframe`)).toHaveAttribute('src', 'https://example.org/'),
  },
  // They stand at the end of a table that is wider than its tile.
  ...[['btnAddComputed', 'margin'], ['btnAddFormula', 'price_with_tax']].map(([id, column]) => ({
    id, what: 'the table has no such column',
    check: (page: Page, widgetId: string) => page.locator(`[id="tabCell-${widgetId}-0-${column}"]`).waitFor({ state: 'attached', timeout: 10_000 }),
  })),
  {
    id: 'btnForDashboard-*', what: 'the dashboard does not say it',
    check: async (page) => { await expect.poll(async () => (await savedCanvas(page)).dashboardSettings?.currency, { timeout: 8_000 }).not.toBe('USD'); },
  },
];
