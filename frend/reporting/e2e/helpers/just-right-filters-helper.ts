// ═══════════════════════════════════════════════════════════════════════════════
// just-right-filters-helper.ts
// The Dashboard Filter in `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`: how a person gets to one of its states by
// clicks, what is looked at there, and how each setting of a filter is tried once.
//
// As with the widgets (`just-right-helper.ts`), what is right is not said here: it is the contract of the state
// (`widget-contracts/filter-states.ts` of the Agora). A filter is right when it is the same one in all of its forms: the settings in the
// dialog, the control in the bar, the values that are sent, the code.
//
// Each setting is USED once for what a filter asks for (`FILTER_SETTINGS_USED`), and then a reader has to see it, in the bar or in the
// widget that follows: a setting that moves nothing but the dialog is a fault.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Locator, type Page } from '@playwright/test';
import {
  barDifferences, codeDifferences, controlDifferences, controlOf, controlsOnScreen, filterArea, filtersInTheBar, FILTERS_AREA, MORE_FILTER_OPTIONS,
  pickDifferences, picksOf, sameControl, settingDifferences, valueDifferences, WIDGET_STATES, wordDifferences, wordsOf, type ContractControl, type FilterCase,
  type WidgetState,
} from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts';
import { periodOf } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/filter-days';
import {
  entriesOf, isSelect, kindOfFilter, writeList, type FilterEntry,
} from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/filter-kinds';
import { addDashboardFilters, closeFilters, openFilters, type DashboardFilter } from './dashboard-filters-helper';
import { setParam } from './dashboard-demos/published-dashboard-checks';
import {
  addFilterBarParam, addVisualFilter, bindVisualFilterToParam, conditionColumns, enterTextIntoEditor, getLastWidgetId, openDisplayTab, pickOption,
  switchToWidget, waitForAnswer, type WidgetType,
} from './explore-data-test-helper';
import { ask, change, comes, errorOf, panel, savedCanvas, takeAway, untilNone, usesOf } from './just-right-helper';

type FilterState = WidgetState & { filters: FilterCase };
type Params = FilterCase['parameters'];

/** What the server refuses in a state of a filter, on purpose. */
export const refusedForFilters = (state: WidgetState): string[] => (state.id === 'filter-choices-not-readable' ? ['/api/dp/queries/run-sql'] : []);

// ── The way to a state ──────────────────────────────────────────────────────

/** Goes to a state the way a person does: a widget, the filters, and the widget follows them. Leaves the dialog open. Gives the widget's id. */
export async function goToFilters(page: Page, state: WidgetState): Promise<string> {
  const { question, filters } = state as FilterState;
  questionsOf(page).length = 0;
  // SQL of one's own is asked with a filter that is there already. What is asked by clicks follows a new filter by itself.
  const isSql = 'sql' in question!;
  if (isSql) await make(page, filters);
  await ask(page, state);
  // Picked by hand, also where the data has picked the same: what one picks stays, whatever a reader's filter leaves of the rows.
  await switchToWidget(page, state.widget as WidgetType);
  await waitForAnswer(page);
  if (!isSql) await make(page, filters);
  await followThem(page, state);
  await showFilter(page, state as FilterState);
  return getLastWidgetId(page);
}

/** Sets the filters up, each from its column; the ones whose box only code can name, in code. */
async function make(page: Page, filters: FilterCase): Promise<void> {
  if (filters.parameters.length === 0) return;
  if (filters.parameters.some(({ control, type }) => control === type || control === 'text')) return addFilterBarParam(page, await asCode(page, filters.parameters));
  await addDashboardFilters(page, entriesOf(filters.parameters).map((entry) => asAPersonAdds(entry, filters)), async () => {
    // One that asks for something else than its column gave has let go of the widget, and offers it again.
    const more = page.locator('[id^="btnFilterMore-"]');
    if (await more.count()) await more.click();
  });
}

/** A filter of a contract, in the words of `dashboard-filters-helper`. */
function asAPersonAdds(entry: FilterEntry, { columns = {} }: FilterCase): DashboardFilter {
  const { param, to } = entry;
  const on = columns[param.id];
  const isItsColumn = isSelect(param.choices) && on && param.choices.startsWith('SELECT DISTINCT "');
  return {
    label: param.label!, id: param.id, column: on && `${on.table}.${on.column}`, asks: kindOfFilter(entry),
    choices: isItsColumn ? undefined : isSelect(param.choices) ? param.choices : param.choices && writeList(param.choices as Parameters<typeof writeList>[0]),
    pick: param.control === 'multiselect' ? 'several' : param.control === 'radio' ? 'buttons' : 'one',
    required: param.required,
    startsWith: to ? periodOf(param.defaultValue, to.defaultValue) || undefined : (param.defaultValue as DashboardFilter['startsWith'] | null) ?? undefined,
  };
}

/** These filters as the server writes them in code. */
export const asCode = (page: Page, parameters: Params): Promise<string> => page.evaluate(async (list) => {
  const answer = await fetch('/api/dp/dsl/reportparameters/serialize', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ options: { parameters: list } }),
  });
  return (await answer.json()).dslCode as string;
}, parameters);

/** What the widget asks with each filter, where that is not what it does by itself: another comparison, or a filter that is about no column. */
async function followThem(page: Page, { question }: WidgetState): Promise<void> {
  const wanted = 'table' in question! ? question.filters ?? [] : [];
  if (wanted.length === 0) return;
  for (const { column, operator, value } of wanted) {
    const there = await conditionColumns(page);
    const at = there.indexOf(column);
    if (at >= 0) {
      await pickOption(page.locator(`#selectFilterOp-${at}`), operator);
      continue;
    }
    await addVisualFilter(page, there.length, column, operator);
    await bindVisualFilterToParam(page, there.length, /^\$\{(.+)\}$/.exec(String(value))![1]);
  }
  await waitForAnswer(page);
}

/** Opens the dialog on the filter the state is about; of a state without one, on the code. */
async function showFilter(page: Page, { filters }: FilterState): Promise<void> {
  await openFilters(page);
  if (!filters.open) return showCode(page, true);
  const line = page.locator(`#btnOpenFilter-${filters.open}`);
  if ((await line.getAttribute('aria-expanded')) !== 'true') await line.click();
  await page.locator(`#${filterArea(filters.open)}`).waitFor({ state: 'visible', timeout: 5_000 });
}

async function showCode(page: Page, isOpen: boolean): Promise<void> {
  const code = page.locator('#filterDslEditorContainer');
  if ((await code.isVisible()) !== isOpen) await page.locator('#btnFilterDslToggle').click();
  await code.waitFor({ state: isOpen ? 'visible' : 'detached', timeout: 5_000 });
}

/** After a state: the widget is taken away, then each filter with its bin, and the canvas is empty for the next one. */
export async function leaveFilters(page: Page, widgetId: string): Promise<void> {
  if (await page.locator('#dlgFilterBarConfig').isVisible()) await closeFilters(page);
  await takeAway(page, widgetId);
  await openFilters(page);
  await showCode(page, false);
  // The last one first: the choices of one may follow those before it.
  const bins = page.locator('[id^="btnRemoveParam-"]');
  for (let left = await bins.count(); left > 0; left--) {
    await bins.last().click();
    await expect(bins).toHaveCount(left - 1);
  }
  await closeFilters(page);
  await expect(page.locator('#formReportParameters'), 'the bar is empty again').toHaveCount(0);
}

// ── What is looked at ───────────────────────────────────────────────────────

/** The bar on the canvas. */
const barOf = (page: Page): Locator => page.locator('#parameterBarContainer rb-parameters');

interface Asked { sql: string; params: Record<string, string>; paramTypes?: Record<string, string> }
const ASKED = new WeakMap<Page, Asked[]>();

/** Every question in SQL the page has asked, from the first time on that somebody wants to know. */
function questionsOf(page: Page): Asked[] {
  const list = ASKED.get(page) ?? [];
  if (!ASKED.has(page)) {
    ASKED.set(page, list);
    page.on('request', (request) => {
      if (/\/queries\/run-sql$/.test(request.url()) && request.method() === 'POST') list.push(request.postDataJSON() as Asked);
    });
  }
  return list;
}

/** The last question that was asked with these filters: the one of the widget, for the questions for their choices are not among them. */
function lastAsked(page: Page, parameters: Params): Asked | undefined {
  const isForChoices = ({ sql }: Asked) => parameters.some((p) => p.choices === sql);
  return questionsOf(page).filter((one) => one.params && parameters.some((p) => one.sql.includes(`\${${p.id}}`)) && !isForChoices(one)).pop();
}

/** The last day of the sample data: what "today" is for a filter. */
const today = (page: Page): Promise<string> => page.evaluate(async () => {
  const connection = (document.getElementById('selectConnection') as HTMLSelectElement).value;
  return (await (await fetch(`/api/dp/queries/data-today/${connection}`)).json()).today as string;
});

const wordsOfWidget = (page: Page, widgetId: string): Promise<string> => page.evaluate(wordsOf, `widgetDragHandle-${widgetId}`);

/** Everything that differs from the contract, form by form. None: just right. */
async function differencesOfFilters(page: Page, state: FilterState, widgetId: string): Promise<string[]> {
  const { filters } = state;
  const canvas = await savedCanvas(page);
  const widget = canvas.widgets?.find((w) => w.id === widgetId);
  const dialog = (await page.evaluate(wordsOf, FILTERS_AREA)).toLowerCase();
  const columns = canvas.parametersConfig?.columns ?? {};
  return [
    ...controlDifferences(state, await page.evaluate(controlsOnScreen, [filterArea(filters.open), MORE_FILTER_OPTIONS] as [string, string])),
    ...(filters.dialogSays ?? []).filter((text) => !dialog.includes(text.toLowerCase())).map((text) => `the dialog does not say "${text}"`),
    ...barDifferences(filters, await page.evaluate(filtersInTheBar, Object.keys(filters.draws))),
    ...valueDifferences(filters.parameters, filters.opensWith ?? {}, lastAsked(page, filters.parameters)?.params ?? {}).map((one) => `as it opens, ${one}`),
    ...codeDifferences(filters.parameters, canvas.parametersConfig?.parameters ?? []),
    ...Object.entries(filters.columns ?? {}).filter(([id, on]) => columns[id]?.table !== on.table || columns[id]?.column !== on.column)
      .map(([id, on]) => `${id} should be known as the filter of ${on.table}.${on.column}, it is ${JSON.stringify(columns[id])}`),
    ...wordDifferences(state, await wordsOfWidget(page, widgetId)),
    ...(widget ? settingDifferences(state, widget) : ['the widget is not saved yet']),
  ];
}

/** Looks at a state somebody has just come to, uses the settings that are used there, and then picks in the bar as a reader does. */
export async function lookAtFilters(page: Page, state: WidgetState, widgetId: string): Promise<string[]> {
  const its = state as FilterState;
  const look = () => untilNone(page, 15_000, () => differencesOfFilters(page, its, widgetId));
  const wrong = await look();
  if (wrong.length > 0) return wrong;
  const settings = FILTER_SETTINGS_USED.get(state.id) ?? [];
  for (const control of settings) {
    wrong.push(...(await use(page, its, widgetId, control)));
    if (wrong.length > 0) return wrong; // the filter is not as it was: the settings after this one would be blamed for it
  }
  if (settings.length > 0) wrong.push(...(await look()).map((one) => `after its settings were used: ${one}`));
  await closeFilters(page);
  if (Object.keys(its.filters.picks).length > 0) wrong.push(...(await pickAsAReader(page, its, widgetId)));
  return wrong;
}

/** Picks what the state says, and waits until it is sent as it was picked and the widget has followed. Gives what is wrong then. */
async function pickAsAReader(page: Page, { filters }: FilterState, widgetId: string): Promise<string[]> {
  const day = await today(page);
  const picks = picksOf(filters, day);
  const before = await wordsOfWidget(page, widgetId);
  for (const param of filters.parameters) {
    if (!(param.id in picks)) continue;
    await setParam(barOf(page), param, param.control === 'multiselect' ? picks[param.id].split(',') : picks[param.id]);
  }
  return (await untilNone(page, 20_000, async () => {
    const sent = lastAsked(page, filters.parameters)?.params ?? {};
    const words = await wordsOfWidget(page, widgetId);
    return pickDifferences(filters, sent, words, words === before, day) ?? valueDifferences(filters.parameters, { ...filters.opensWith, ...picks }, sent);
  })).map((one) => `once a reader has picked: ${one}`);
}

// ── Every setting, used once ────────────────────────────────────────────────

const STATES = WIDGET_STATES.filter((state): state is FilterState => state.filters !== undefined);
const openOf = ({ filters }: FilterState): FilterEntry | undefined => entriesOf(filters.parameters).find(({ param }) => param.id === filters.open);

/** The settings of each kind of filter; what it starts with, for each control of the bar. */
export const FILTER_SETTINGS_USED = usesOf(STATES, (state, { id, label }) => {
  const entry = openOf(state);
  if (!entry) return 'none yet';
  return id === 'inputParamDefault-*' ? controlOf(entry.param) : `${kindOfFilter(entry)} ${label}`;
});

/** Uses a setting, and says what is wrong: nothing happened in the dialog, a reader sees nothing of it, the widget broke, or Undo did not bring it back. */
async function use(page: Page, state: FilterState, widgetId: string, control: ContractControl): Promise<string[]> {
  const says = (text: string) => [`"${control.label}" (${control.id}): ${text}`];
  if (state.moreOptions.includes(control)) await openMoreFilterOptions(page);
  const found = page.locator(`#${filterArea(state.filters.open)}`).locator(control.id.endsWith('*') ? `[id^="${control.id.slice(0, -1)}"]` : `[id="${control.id}"]`);
  const opens = OPENS[control.id];
  if (opens) return (await opens(page, found)) ? [] : says('what it opens does not open and close');

  const inTheDialog = () => panel(page, FILTERS_AREA);
  const forAReader = async () => JSON.stringify([await page.evaluate(theBar), await wordsOfWidget(page, widgetId)]);
  const before = await inTheDialog();
  const seen = await forAReader();
  const own = MORE_THAN_A_CLICK.find((way) => sameControl(way.id, control.id) && (way.label === undefined || way.label === control.label) && (way.of === undefined || isOf(state, way.of)));
  const did = own ? await own.does(page, found) : await change(page, found, control.id);
  if (!did) return says('there is nothing else to choose here');
  const wrong: string[] = [];
  const happens = (what: string, check: Promise<unknown>) => check.catch(() => wrong.push(...says(`${did}, and ${what}`)));
  await happens('nothing changes in the dialog', expect.poll(inTheDialog, { timeout: 5_000 }).not.toEqual(before));
  if (wrong.length > 0) return wrong;
  const shows = SHOWS_ELSEWHERE[control.id];
  if (shows && (shows.of?.(state) ?? true)) await happens(shows.what, shows.check(page, state));
  else await happens('a reader sees nothing of it', expect.poll(forAReader, { timeout: 10_000 }).not.toBe(seen));
  const error = await errorOf(page, widgetId);
  if (error) wrong.push(...says(`${did}: the widget says "${error.slice(0, 200)}"`));
  const nameless = (await page.evaluate(controlsOnScreen, [FILTERS_AREA, MORE_FILTER_OPTIONS] as [string, string])).filter((c) => !c.label);
  wrong.push(...nameless.flatMap((c) => says(`${did}: a setting without a name (${c.id})`)));

  // What is one step for a person is one step back, and that is on the canvas, behind the dialog.
  await closeFilters(page);
  await page.locator('#btnCanvasUndo').click();
  await page.waitForTimeout(300);
  await showFilter(page, state).catch(() => wrong.push(...says(`${did}, and Undo does not bring the filter back`)));
  if (wrong.length > 0) return wrong;
  await happens('Undo does not bring the dialog back', expect.poll(inTheDialog, { timeout: 8_000 }).toEqual(before));
  await happens('Undo does not bring the bar and the widget back', expect.poll(forAReader, { timeout: 15_000 }).toBe(seen));
  return wrong;
}

/** Whether the filter that is open asks for this, or has this control in the bar. */
function isOf(state: FilterState, what: string): boolean {
  const entry = openOf(state);
  return entry !== undefined && [kindOfFilter(entry), controlOf(entry.param)].some((one) => one === what);
}

/** What a reader has in the bar, one line for each box: its name, what it is, what stands in it, what it offers. Runs in the page. */
function theBar(): string[] {
  const bar = document.querySelector('#parameterBarContainer rb-parameters')?.shadowRoot;
  return Array.from(bar?.querySelectorAll('label, input, select, button') ?? []).map((e) => {
    const box = e as HTMLInputElement;
    const words = (e.textContent ?? '').replace(/\s+/g, ' ').trim();
    return [e.tagName, e.id || e.getAttribute('for'), box.type, box.type === 'checkbox' || box.type === 'radio' ? box.checked : box.value, box.step, words].join(' ');
  });
}

async function openMoreFilterOptions(page: Page): Promise<void> {
  const more = page.locator(`#${MORE_FILTER_OPTIONS}`);
  if (!(await more.evaluate((e) => (e as HTMLDetailsElement).open))) await page.locator('#btnMoreFilterOptions').click();
}

/** Buttons that only open or close something; the dialog stays. */
const OPENS: Record<string, (page: Page, found: Locator) => Promise<boolean>> = {
  btnAddParameter: async (page, found) => {
    await found.click();
    const isOpen = await comes(page.locator('#findColumn'));
    await page.keyboard.press('Escape');
    return isOpen && (await comes(page.locator('#findColumn'), 'detached')) && (await page.locator('#dlgFilterBarConfig').isVisible());
  },
  btnFilterDslToggle: async (page, found) => {
    const code = page.locator('#filterDslEditorContainer');
    await found.click();
    const isClosed = await comes(code, 'detached');
    await found.click();
    return isClosed && (await comes(code));
  },
  btnShowFilterDslExample: async (page, found) => {
    await found.click();
    const isOpen = await comes(page.locator('#dslExampleContainer'));
    if (isOpen) await page.locator('#btnCloseDslExample').click();
    return isOpen && (await comes(page.locator('#dslExampleContainer'), 'detached'));
  },
  btnAiHelpFilters: async (page, found) => {
    await found.click();
    const isOpen = await comes(page.locator('#txtDslRequirement'));
    if (isOpen) await page.locator('#btnCloseDslHelp').click();
    return isOpen && (await comes(page.locator('#txtDslRequirement'), 'detached')) && (await page.locator('#dlgFilterBarConfig').isVisible());
  },
};

/** Settings that take more than a click. `of`: only for this kind of filter or this control of the bar; `label`: only under these words. */
const MORE_THAN_A_CLICK: Array<{ id: string; label?: string; of?: string; does: (page: Page, found: Locator) => Promise<string> }> = [
  {
    id: 'filterDslEditorInput',
    does: async (page, found) => {
      const list = STATES.find((state) => state.id === 'filter-one-of-a-column')!;
      const code = await asCode(page, list.filters.parameters);
      await found.click();
      await page.keyboard.press('Control+a');
      await enterTextIntoEditor(page, code);
      return 'the code of a list written';
    },
  },
  {
    id: 'btnParamColumn-*',
    does: async (page, found) => {
      await found.first().click();
      await page.keyboard.type('orders status');
      await page.locator('[id="itemColumn-dash_demo.orders.status"]').click();
      return 'the status picked instead';
    },
  },
  { id: 'inputParamOptions-*', label: 'Choices', does: (_page, found) => typed(found, 'web=Web shop, mobile_app=App, marketplace=All the others') },
  { id: 'inputParamOptions-*', label: 'SQL', does: (_page, found) => typed(found, 'SELECT country_code\nFROM dash_demo.geo_cities\nGROUP BY country_code', 'Tab') },
  {
    id: 'inputParamDefault-*', of: 'multiselect',
    does: async (page, found) => {
      await found.first().selectOption('some');
      await page.locator('[id^="inputParamDefault-"][type="checkbox"]').first().check();
      return 'the first one ticked';
    },
  },
  { id: 'inputParamDefault-*', of: 'period', does: async (_page, found) => { await found.first().selectOption('last_year'); return 'last year picked'; } },
  { id: 'inputParamDefault-*', of: 'day', does: async (_page, found) => { await found.first().selectOption('ago'); return 'some time ago picked'; } },
  { id: 'inputParamDefault-*', of: 'moment', does: (_page, found) => typed(found, '2026-01-31T08:30', 'Tab') },
  { id: 'selectParamType-*', does: async (_page, found) => { await found.first().selectOption('integer'); return 'whole numbers picked'; } },
  { id: 'inputParamId-*', does: (_page, found) => typed(found, 'another_name') },
];

async function typed(box: Locator, text: string, then = 'Enter'): Promise<string> {
  await box.first().fill(text);
  await box.first().press(then);
  return `"${text}" typed`;
}

/** Settings a reader does not see at once. */
const SHOWS_ELSEWHERE: Record<string, { what: string; of?: (state: FilterState) => boolean; check: (page: Page, state: FilterState) => Promise<void> }> = {
  // Whoever leaves the box empty is told.
  'inputParamRequired-*': {
    what: 'an empty box in the bar is as good as before', of: (state) => !isOf(state, 'list') && !openOf(state)!.param.required,
    check: async (page, { filters }) => {
      const box = barOf(page).locator(`#${filters.open}`), start = await box.inputValue();
      await closeFilters(page);
      await box.fill('');
      await box.blur();
      await expect(barOf(page).locator(`#${filters.open}_errors`)).toBeVisible({ timeout: 5_000 });
      await box.fill(start);
      await openFilters(page);
    },
  },
  'btnParamChoices-*': {
    what: 'the values of the column do not become a list of one\'s own',
    check: (page, { filters }) => expect.poll(async () => Array.isArray((await savedCanvas(page)).parametersConfig?.parameters.find((p) => p.id === filters.open)?.choices), { timeout: 10_000 }).toBe(true),
  },
  'selectParamType-*': {
    what: 'the widget is not asked with a whole number',
    check: (page, { filters }) => expect.poll(() => lastAsked(page, filters.parameters)?.paramTypes?.[filters.open!], { timeout: 10_000 }).toBe('integer'),
  },
};
