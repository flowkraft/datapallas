// ═══════════════════════════════════════════════════════════════════════════════
// just-right-helper.ts
// The steps of `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`: how a person gets to a state of a widget by
// clicks, what is looked at there, and how each setting is tried once.
//
// The states and the checks are not here. They are the contracts of the Canvas' panel (`lib/explore-data/widget-contracts/` of the
// Agora), the same ones its page of all states shows: what the owner looks at there is what is checked here.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Locator, type Page } from '@playwright/test';
import {
  controlDifferences, controlsOnScreen, dataSourceOf, MORE_OPTIONS, sameControl, SETTINGS_AREA, settingDifferences, wordDifferences, wordsOf,
  type ContractControl, type WidgetSettings, type WidgetState,
} from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts';
import {
  addAggregation,
  addCubeToCanvas,
  addGroupBy,
  addSlicer,
  addTableToCanvas,
  addUIElement,
  addWidgetFromQuery,
  openDisplayTab,
  getLastWidgetId,
  openMoreOptions,
  runSqlQuery,
  selectCubeFields,
  setTimeBucket,
  switchToWidget,
  waitForAnswer,
  type WidgetType,
} from './explore-data-test-helper';
import { setChartAxes, setChartType, setGaugeConfig, setProgressGoal } from './widget-settings-helper';

// ── The way to a state ──────────────────────────────────────────────────────

/** The states of a question that worked when the canvas was saved. */
const WAS_SAVED_BEFORE = ['any-wrong-question', 'any-column-gone'];

/** True for a state whose question gets no answer, or not in time: what the browser says of that is meant. */
export const isRefused = (state: WidgetState): boolean => !!state.answer || WAS_SAVED_BEFORE.includes(state.id);

/** Goes to a state the way a person does: the data, what is asked of it, the kind of widget, and what the person then sets. Gives the widget's id. */
export async function goTo(page: Page, state: WidgetState): Promise<string> {
  const { question } = state;
  if (WAS_SAVED_BEFORE.includes(state.id)) return openAsSavedBefore(page, state);
  if (state.noInternet) await page.route(STREET_MAP, (route) => route.abort());
  await (OWN_WAY[state.id] ?? ask)(page, state);
  const id = await getLastWidgetId(page);
  if (question && !state.isShared && state.widget !== 'slicer' && (await typeOf(page)) !== state.widget) {
    await switchToWidget(page, state.widget as WidgetType);
    await waitForAnswer(page);
  }
  await THEN[state.id]?.(page, id);
  await showSettings(page, id, state.column);
  if (state.answer && state.answer !== 'slow') await openTheNextDay(page, state, id);
  return id;
}

/** Puts the widget on the canvas and asks its question. */
async function ask(page: Page, { question, widget, settings }: WidgetState): Promise<void> {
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
    await addTableToCanvas(page, question.table);
    for (const [i, { aggregation, field }] of (question.summarize ?? []).entries()) await addAggregation(page, i, aggregation, field);
    for (const column of question.groupBy ?? []) await addGroupBy(page, column);
    for (const [column, part] of Object.entries(question.groupByBuckets ?? {})) await setTimeBucket(page, column, part as Parameters<typeof setTimeBucket>[2]);
  }
  await waitForAnswer(page);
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
    await page.route(ITS_QUERY, () => undefined);
    await addTableToCanvas(page, (question as { table: string }).table);
  },
};

/** What a person sets in a state, where it is not what the Canvas picks by itself. */
const THEN: Record<string, (page: Page, widgetId: string) => Promise<void>> = {
  'gauge-colored-ranges': (page) => setGaugeConfig(page, { bands: [0.5, 0.8] }),
  'gauge-above-the-maximum': (page) => setGaugeConfig(page, { max: 20000 }),
  'progress-toward-a-goal': (page) => setProgressGoal(page, 5000000),
  'progress-above-the-goal': (page) => setProgressGoal(page, 20000),
  'progress-percentage-with-a-goal': (page) => setProgressGoal(page, 0.95),
  'progress-below-zero': (page) => setProgressGoal(page, 10000),
  'row-long-names': (page) => setChartType(page, 'row'),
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
async function takeAway(page: Page, widgetId: string): Promise<void> {
  await page.locator(`[id="btnDeleteWidget-${widgetId}"], [id="btnDeleteDivider-${widgetId}"]`).click();
  await page.locator(`[id="widget-${widgetId}"], [id="widgetDivider-${widgetId}"]`).waitFor({ state: 'detached', timeout: 10_000 });
}

// ── What is looked at ───────────────────────────────────────────────────────

/** The widget as the canvas is saved. */
async function saved(page: Page, widgetId: string): Promise<WidgetSettings | undefined> {
  return page.evaluate(async (id) => {
    const canvas = await (await fetch(`/api/dp/canvases/${location.pathname.split('/').pop()}`)).json();
    return JSON.parse(canvas.state || '{}').widgets?.find((w: { id: string }) => w.id === id);
  }, widgetId);
}

/** Waits until the canvas is saved with everything that was set. */
async function whenSaved(page: Page, widgetId: string): Promise<void> {
  await page.waitForTimeout(1_500);
  await expect.poll(async () => (await saved(page, widgetId))?.dataSource ?? null, { timeout: 15_000 }).not.toBeNull();
}

/** The panel against the contract: what is there, in which order, what is missing, what is too much, which trap is open. */
async function panelDifferences(page: Page, state: WidgetState): Promise<string[]> {
  return controlDifferences(state, await page.evaluate(controlsOnScreen, [SETTINGS_AREA, MORE_OPTIONS] as [string, string]));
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
export async function whatIsNotRight(page: Page, state: WidgetState, widgetId: string, patience = 12_000): Promise<string[]> {
  const end = Date.now() + patience;
  let left = await differences(page, state, widgetId);
  while (left.length > 0 && Date.now() < end) {
    await page.waitForTimeout(500);
    left = await differences(page, state, widgetId);
  }
  return left;
}

// ── Every setting, tried once ───────────────────────────────────────────────

/** Uses a setting the way a person does. Gives what is wrong with that: nothing happened, the widget broke, one Undo did not bring it back. */
export async function tryOnce(page: Page, state: WidgetState, widgetId: string, control: ContractControl): Promise<string[]> {
  const says = (text: string) => [`"${control.label}": ${text}`];
  const found = page.locator(`#${SETTINGS_AREA}`).locator(control.id.endsWith('*') ? `[id^="${control.id.slice(0, -1)}"]` : `[id="${control.id}"]`);
  const own = NOT_ONE_CLICK.find((way) => sameControl(way.id, control.id));
  if (own) return own.use(page, state, widgetId, found, says);

  return changeAndUndo(page, state, widgetId, says, () => change(page, found));
}

/** Does something that sets something: the panel shows it, nothing breaks, and one Undo brings the state back as it was. */
async function changeAndUndo(
  page: Page, state: WidgetState, widgetId: string, says: (text: string) => string[], act: () => Promise<string | undefined>,
): Promise<string[]> {
  const before = await panel(page);
  const alreadySaid = await errorOf(page, widgetId);
  const did = await act();
  if (!did) return []; // there is no other choice today
  const wrong: string[] = [];
  await expect.poll(() => panel(page), { timeout: 5_000 }).not.toEqual(before).catch(() => wrong.push(...says(`${did}, and nothing changed`)));
  if (wrong.length > 0) return wrong;
  for (const problem of await broken(page, state, widgetId, alreadySaid)) wrong.push(...says(`${did}: ${problem}`));
  await page.locator('#btnCanvasUndo').click();
  await expect.poll(async () => (JSON.stringify(await panel(page)) === JSON.stringify(before) ? await panelDifferences(page, state) : ['not as before']), { timeout: 8_000 })
    .toEqual([]).catch(() => wrong.push(...says(`${did}, and one Undo does not bring the state back`)));
  return wrong;
}

/** What the settings say now, one after the other: a box and a list their value, a switch and a button whether they are on. */
async function panel(page: Page): Promise<string[]> {
  return page.locator(`#${SETTINGS_AREA}`).locator('button[id],input[id],select[id],textarea[id]').evaluateAll((all) => all.map((e) => {
    const input = e as HTMLInputElement;
    if (input.type === 'checkbox') return `${e.id} ${input.checked}`;
    if (e.tagName === 'BUTTON') return `${e.id} ${e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') ?? e.textContent}`;
    return `${e.id} ${input.value}`;
  }));
}

/** Another choice than the one that stands. Says in words what was done; undefined: there is no other. */
async function change(page: Page, controls: Locator): Promise<string | undefined> {
  const first = controls.first();
  const kind = await first.evaluate((e) => (e.tagName === 'INPUT' ? (e as HTMLInputElement).type : e.tagName.toLowerCase()));
  if (kind === 'checkbox') {
    await first.click();
    return 'switched';
  }
  if (kind === 'select') {
    const other = await first.evaluate((e) => {
      const list = e as HTMLSelectElement;
      return Array.from(list.options).find((o) => !o.disabled && !o.hidden && o.value !== list.value)?.value;
    });
    if (other === undefined) return undefined;
    await first.selectOption(other);
    return `"${other}" picked`;
  }
  if (kind === 'button') {
    // Switches of a kind stand beside each other, one of them on.
    const other = await controls.evaluateAll((all) => all.find((e) => e.getClientRects().length > 0 && e.getAttribute('aria-disabled') !== 'true'
      && !(e as HTMLButtonElement).disabled && (e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked')) !== 'true')?.id
      ?? all.find((e) => e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled && e.getAttribute('aria-disabled') !== 'true')?.id);
    if (!other) return undefined;
    await page.locator(`[id="${other}"]`).click();
    return `"${other}" clicked`;
  }
  // A box: one more than the number that stands there, else a word.
  const typed = await first.evaluate((e) => {
    const box = e as HTMLInputElement;
    if (box.inputMode !== 'decimal' && box.inputMode !== 'numeric' && box.type !== 'number') return 'Something else';
    return box.value ? String(Number(box.value.replace(/[^\d.-]/g, '')) + 1) : '3';
  });
  await first.fill(typed);
  await first.press('Enter');
  return `"${typed}" typed`;
}

/** What the widget says is wrong; nothing when it is well. */
async function errorOf(page: Page, widgetId: string): Promise<string> {
  const error = page.locator(`[id="widgetError-${widgetId}"]`);
  return (await error.count()) ? ((await error.textContent()) ?? '').trim() : '';
}

/** What a reader or a person building must never see, whatever was clicked. */
async function broken(page: Page, state: WidgetState, widgetId: string, alreadySaid: string): Promise<string[]> {
  await page.waitForTimeout(250);
  if (state.answer !== 'slow') await page.locator(`[id="widgetLoading-${widgetId}"]`).waitFor({ state: 'detached', timeout: 30_000 });
  const error = await errorOf(page, widgetId);
  const out = error && error !== alreadySaid ? [`the widget says "${error.slice(0, 200)}"`] : [];
  const nameless = (await page.evaluate(controlsOnScreen, [SETTINGS_AREA, MORE_OPTIONS] as [string, string])).filter((c) => !c.label);
  return [...out, ...nameless.map((c) => `a setting without a name (${c.id})`)];
}

/** Settings that are not one click and one step back: a button that opens something, a name that is dragged, words that are marked. */
const NOT_ONE_CLICK: Array<{
  id: string;
  use: (page: Page, state: WidgetState, widgetId: string, found: Locator, says: (text: string) => string[]) => Promise<string[]>;
}> = [
  {
    id: 'inputFindColumn',
    use: async (page, _state, _widgetId, found, says) => {
      const columns = page.locator('[id^="btnEditColumn-"]');
      const all = await columns.count();
      await found.fill('date');
      const isShorter = await expect.poll(() => columns.count()).toBeLessThan(all).then(() => true, () => false);
      await found.fill('');
      return isShorter && (await columns.count()) === all ? [] : says('it does not find a column, or does not give all of them back');
    },
  },
  {
    id: 'btnEditColumn-*',
    use: async (page, _state, _widgetId, found, says) => {
      await found.first().click();
      const isOpen = await page.locator('#panelColumnSettings').waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
      if (isOpen) await page.locator('#btnCloseColumnSettings').click();
      return isOpen ? [] : says('the settings of the column do not open');
    },
  },
  {
    id: 'btnCloseColumnSettings',
    use: async (page, state, widgetId, found, says) => {
      await found.click();
      const isClosed = await page.locator('#panelColumnSettings').waitFor({ state: 'detached', timeout: 5_000 }).then(() => true, () => false);
      await showSettings(page, widgetId, state.column);
      return isClosed ? [] : says('there is no way back to the widget');
    },
  },
  {
    id: 'btnAddPivotField-*',
    use: (page, state, widgetId, found, says) => changeAndUndo(page, state, widgetId, says, async () => {
      await found.first().click();
      await page.locator('[id^="btnPickPivotField-"]:not([aria-disabled="true"])').first().click();
      return 'a field added';
    }),
  },
  {
    id: 'btnSlicerStart',
    use: (page, state, widgetId, found, says) => changeAndUndo(page, state, widgetId, says, async () => {
      await found.click();
      await page.locator('[id^="itemSlicerStart-"]').last().click();
      await page.keyboard.press('Escape');
      return 'a first value picked';
    }),
  },
  {
    id: 'btnSlicerUseFilterBar',
    use: async (page, _state, _widgetId, found, says) => {
      await found.click();
      const isOpen = await page.locator('#btnDoneFilters').waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
      if (isOpen) await page.locator('#btnDoneFilters').click();
      return isOpen ? [] : says('the filter bar does not open');
    },
  },
  {
    id: 'txtIframeUrl',
    use: (page, state, widgetId, found, says) => changeAndUndo(page, state, widgetId, says, async () => {
      await found.fill('https://example.org/');
      await found.press('Enter');
      return 'another address typed';
    }),
  },
  ...['dragColumn-*', 'btnDragPivotField-*'].map((id) => ({
    id,
    // With the keyboard, as somebody without a mouse does: taken with Space, two lines down, put with Space.
    use: (page: Page, state: WidgetState, widgetId: string, found: Locator, says: (text: string) => string[]) => changeAndUndo(page, state, widgetId, says, async () => {
      await found.first().focus();
      for (const key of ['Space', 'ArrowDown', 'ArrowDown', 'Space']) {
        await page.keyboard.press(key);
        await page.waitForTimeout(250);
      }
      return 'moved two lines down';
    }),
  })),
  {
    id: 'btnText-*',
    use: (page, state, widgetId, found, says) => changeAndUndo(page, state, widgetId, says, async () => {
      await page.locator('#txtWidgetTextContent').focus();
      await page.keyboard.press('Control+a');
      await found.first().click();
      return 'the text made a heading';
    }),
  },
];
