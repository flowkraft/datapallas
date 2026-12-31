// ═══════════════════════════════════════════════════════════════════════════════
// recipe-runner.ts
// Builds a dashboard from its recipe (`recipe.ts`), the way a person builds it: each step is done with the controls a person uses for it, on
// the screen as it is, in the order the recipe tells it.
//
// It adds nothing of its own. A step that cannot be done, because a control is not there or does not offer what the recipe asks for, stops
// the run and says which step and which control: then the recipe is wrong, or the Canvas has a hole.
//
// `capture` is the seam for the "How it was built" pictures (`build-shots.ts`), called after each step once its result is on screen.
// ═══════════════════════════════════════════════════════════════════════════════

import type { Page } from '@playwright/test';

import { addDashboardFilters } from '../dashboard-filters-helper';
import {
  addAggregation, addComputedColumn, addCubeToCanvas, addFormula, addGroupBy, addPercentageOfRows, addTableToCanvas, addUIElement, addVisualFilter, addVisualSort,
  addWidgetFromQuery, askCube, bindCubeMember, bindVisualFilterToParam, changeAggregation, conditionColumns, duplicateWidget, glanceAtFinetune, glanceAtVisual, matchAnyFilter, pickColumn, pickOption, publishDashboard, runGroovyScript,
  runSqlQuery, setAggregationCondition, setConditionValue, setTimeBucket, setVisualLimit, showAggregationAs, showColumns, showTheCubeItself, switchToWidget, unbindCubeMember, waitForAnswer,
} from '../explore-data-test-helper';
import { placeWidget } from '../widget-place-helper';
import {
  hideColumns, setChart, setColumn, setDashboardSettings, setGaugeConfig, setMapConfig, setPivot, setProgressConfig, setSankeyConfig, setTabulatorOptions, setTrendConfig,
  setValueField, setValueFormat, setWidgetDsl, setWidgetSubtitle, setWidgetTitle,
} from '../widget-settings-helper';
import { assertUniqueIds } from './published-dashboard-checks';
import type { CubeAsk, Look, Recipe, Step, VisualFilter, VisualQuestion } from './recipe';

/** `E2E_DD_SCREENSHOTS=1`: the run also takes the "How it was built" pictures. */
export function shotsEnabled(): boolean {
  return process.env.E2E_DD_SCREENSHOTS === '1';
}

/** What a run hands back: the dashboard it published. */
export interface RecipeResult {
  reportId: string;
  dashboardUrl: string;
}

export interface RunOptions {
  /** Called after each step, once its result is on screen. */
  capture?: (step: Step, index: number) => Promise<void>;
}

/**
 * Do a recipe from a fresh canvas with its connection picked, to the published dashboard.
 *
 * The page must be on that canvas already (`createFreshCanvas` + `selectConnection`): the run starts from the empty canvas the first picture
 * of every "How it was built" page shows.
 */
export async function runRecipe(page: Page, recipe: Recipe, options: RunOptions = {}): Promise<RecipeResult> {
  const published = await runSteps(page, recipe.steps, recipe.id, options);
  if (!published) throw new Error(`recipe ${recipe.id} never publishes`);
  return published;
}

/** Some steps, one after the other, on the canvas that is open. `name` is who asks for them, for the message when one cannot be done. */
export async function runSteps(page: Page, steps: Step[], name: string, options: RunOptions = {}): Promise<RecipeResult | undefined> {
  let published: RecipeResult | undefined;
  for (const [index, step] of steps.entries()) {
    try {
      published = (await doStep(page, step)) ?? published;
    } catch (e) {
      throw new Error(`${name}, step ${index + 1} (${step.kind}): ${(e as Error).message}`);
    }
    // No step leaves an id twice on the page.
    await assertUniqueIds(page.locator('body'));
    if (options.capture) await options.capture(step, index);
  }
  return published;
}

async function doStep(page: Page, step: Step): Promise<RecipeResult | undefined> {
  switch (step.kind) {
    case 'settings': await setDashboardSettings(page, step.settings); return undefined;
    case 'filters': await addDashboardFilters(page, step.filters); return undefined;
    case 'addElement': await addUIElement(page, step.element, step.text === undefined ? undefined : { textContent: step.text }); return undefined;
    case 'pickTable': await addTableToCanvas(page, step.table); return undefined;
    case 'pickCube': await addCubeToCanvas(page, step.cubeId); return undefined;
    case 'startQuery': await addWidgetFromQuery(page); return undefined;
    case 'duplicate': await duplicateWidget(page, step.of); return undefined;
    case 'visualQuery': await askByClicks(page, step.query); return undefined;
    case 'cubeFields': await askTheCube(page, step.cube); return undefined;
    case 'viewersPick': await showTheCubeItself(page); return undefined;
    case 'sql': await runSqlQuery(page, step.sql); return undefined;
    case 'script': await runGroovyScript(page, step.script); return undefined;
    case 'look': await lookAtTheOtherSide(page, step.at, step.sees); return undefined;
    case 'visualizeAs': await switchToWidget(page, step.widget); return undefined;
    case 'displayConfig':
      await giveItsLook(page, step);
      if (step.code) await setWidgetDsl(page, step.code);
      return undefined;
    case 'place': await placeWidget(page, step.grid); return undefined;
    case 'publish': return publishDashboard(page);
  }
}

// ── What is asked ─────────────────────────────────────────────────────────────

/**
 * The question on the Data tab, from top to bottom: a column that is worked out first, because everything below offers it by its name. What
 * stands there already, because it follows a filter of the dashboard or came with a duplicated tile, stays unless the recipe says otherwise.
 */
async function askByClicks(page: Page, query: VisualQuestion): Promise<void> {
  for (const [i, column] of (query.computed ?? []).entries()) {
    if ('formula' in column) await addFormula(page, i, column.name, column.formula);
    else await addComputedColumn(page, i, column.name, column.left, column.by, column.right);
  }
  for (const column of query.without ?? []) await page.locator(`#btnRemoveFilter-${await placeOfCondition(page, column)}`).click();
  const conditions = (await conditionColumns(page)).length;
  for (const [i, filter] of (query.filters ?? []).entries()) await addFilter(page, conditions + i, filter);
  if (query.matchAny) await matchAnyFilter(page);
  const numbers = await page.locator('[id^="selectAggFunc-"]').count();
  for (const [i, number] of (query.summarize ?? []).entries()) {
    if (number.aggregation === 'PERCENT') await addPercentageOfRows(page, i, number.where.column, number.where.operator, number.where.than ? { column: number.where.than } : number.where.value);
    else await (i < numbers ? changeAggregation : addAggregation)(page, i, number.aggregation, number.field);
  }
  for (const group of query.groupBy ?? []) {
    const { column, by } = typeof group === 'string' ? { column: group, by: undefined } : group;
    const name = await addGroupBy(page, column);
    if (by !== undefined) await setTimeBucket(page, name, by);
  }
  // Only a number that is asked for per something has a share, a rank or a running total, and groups to keep.
  for (const [i, { as, only }] of (query.summarize ?? []).entries()) {
    if (as) await showAggregationAs(page, i, as);
    if (only) await setAggregationCondition(page, i, only.is, only.than);
  }
  for (const [i, { column, direction }] of (query.sort ?? []).entries()) await addVisualSort(page, i, column, direction);
  if (query.limit !== undefined) await setVisualLimit(page, query.limit);
  if (query.columns) await showColumns(page, query.columns);
  await waitForAnswer(page);
}

async function placeOfCondition(page: Page, column: string): Promise<number> {
  const columns = await conditionColumns(page);
  if (!columns.includes(column)) throw new Error(`there is no condition on '${column}' to take away, only on: ${columns.join(', ')}`);
  return columns.indexOf(column);
}

/** `${name}`: the value a filter of the dashboard has. */
const OF_THE_DASHBOARD = /^\$\{(\w+)\}$/;

async function addFilter(page: Page, index: number, { column, operator, value, valueTo, than, onlyWhile }: VisualFilter): Promise<void> {
  await addVisualFilter(page, index, column, operator);
  if (than !== undefined) await pickColumn(page, `inputFilterValue-${index}-with`, than);
  for (const [box, wanted] of [['value', value], ['valueTo', valueTo]] as const) {
    if (wanted === undefined) continue;
    const filter = OF_THE_DASHBOARD.exec(wanted)?.[1];
    if (filter) await bindVisualFilterToParam(page, index, filter, box);
    else await setConditionValue(page, `inputFilterValue${box === 'value' ? '' : 'To'}-${index}`, wanted);
  }
  if (onlyWhile) await pickOption(page.locator(`#selectFilterSwitch-${index}`), `${onlyWhile.is}:${onlyWhile.filter}`);
}

async function askTheCube(page: Page, cube: CubeAsk): Promise<void> {
  await askCube(page, cube);
  for (const member of cube.without ?? []) await unbindCubeMember(page, member);
  for (const { member, operator, filter, filterTo } of cube.follows ?? []) {
    await bindCubeMember(page, { member, operator, param: filter, paramTo: filterTo });
  }
}

/** Looks at the SQL of the clicks, or at what the clicks make of the SQL. What the recipe says stands there has to stand there. */
async function lookAtTheOtherSide(page: Page, at: 'finetune' | 'visual', sees: string[]): Promise<void> {
  const text = (at === 'finetune' ? await glanceAtFinetune(page) : (await glanceAtVisual(page)) ?? '').replace(/\s+/g, ' ');
  for (const words of sees) if (!text.includes(words)) throw new Error(`a look at the other side shows no '${words}', but: ${text}`);
}

// ── What it looks like ────────────────────────────────────────────────────────

async function giveItsLook(page: Page, look: Look): Promise<void> {
  const { title, subtitle, ...settings } = look.config;
  await setLook(page, { widget: look.widget, config: settings } as Look);
  if (title !== undefined) await setWidgetTitle(page, title);
  if (subtitle !== undefined) await setWidgetSubtitle(page, subtitle);
}

async function setLook(page: Page, look: Look): Promise<void> {
  switch (look.widget) {
    case 'value':
      if (look.config.field !== undefined) await setValueField(page, look.config.field);
      return setValueFormat(page, look.config);
    case 'trend': return setTrendConfig(page, look.config);
    case 'gauge': return setGaugeConfig(page, look.config);
    case 'progress': return setProgressConfig(page, look.config);
    case 'chart': return setChart(page, look.config);
    case 'pivot': return setPivot(page, look.config);
    case 'map': return setMapConfig(page, look.config);
    case 'sankey': return setSankeyConfig(page, look.config);
    case 'tabulator': {
      const { hide, columns, ...table } = look.config;
      await setTabulatorOptions(page, table);
      if (hide) await hideColumns(page, hide);
      for (const [field, says] of Object.entries(columns ?? {})) await setColumn(page, field, says);
      return undefined;
    }
    case 'detail':
      for (const [field, says] of Object.entries(look.config.columns ?? {})) await setColumn(page, field, says);
      return undefined;
  }
}
