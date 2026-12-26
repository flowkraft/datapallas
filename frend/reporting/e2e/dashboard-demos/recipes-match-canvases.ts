// ═══════════════════════════════════════════════════════════════════════════════
// recipes-match-canvases.ts
// Does each recipe build the widgets of the canvas that ships, one by one?
//
// The specs prove it for good: they build each demo in a browser, and the canvas that was saved must be the one that ships. This is the
// quick look before that, without a browser: the same filters, and widget by widget the same id, the same source, the same question, the
// same place and the same words over it. Run it after a recipe or a shipped canvas was changed by hand:
//
//   npx tsx e2e/dashboard-demos/recipes-match-canvases.ts
//
// After a change in the Canvas that is meant to be, the canvases that ship are made again by the specs themselves, with
// E2E_DD_WRITE_CANVASES=1 (`canvas-dashboard-demos.spec.ts`).
// ═══════════════════════════════════════════════════════════════════════════════

import { isDeepStrictEqual } from 'util';

import { entriesOf } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/filter-kinds';
import { linkedColumn } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/linked-columns';
import { loadCanvas, loadTwinCanvas } from '../helpers/dashboard-demos/demo-catalog';
import type { Recipe, Step, VisualFilter, VisualQuestion } from '../helpers/dashboard-demos/recipe';
import { LOW_CODE_RECIPES, RECIPES } from './recipes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type Of<K extends Step['kind']> = Extract<Step, { kind: K }>;

const problems: string[] = [];

/** The steps of each widget, the one that puts it on the canvas first. */
function runsOf(recipe: Recipe): Step[][] {
  const runs: Step[][] = [];
  for (const step of recipe.steps) {
    if (step.kind === 'settings' || step.kind === 'filters' || step.kind === 'publish') continue;
    if ('key' in step) runs.push([step]);
    else runs[runs.length - 1].push(step);
  }
  return runs;
}

/** The steps of the widget a duplicate was made from. */
const originalOf = (start: Of<'duplicate'>, recipe: Recipe): Step[] | undefined =>
  runsOf(recipe).find((r) => r.some((s) => s.kind === 'displayConfig' && s.config.title === start.of));

/** Whether a widget was started from "Custom widget", itself or the one it was made from. */
function isCustom([start]: Step[], recipe: Recipe): boolean {
  if (start.kind !== 'duplicate') return start.kind === 'startQuery';
  const original = originalOf(start, recipe);
  return !!original && isCustom(original, recipe);
}

/** The question of a widget: the one of the tile it was made from, with what the recipe changes of it. */
function questionOf(run: Step[], recipe: Recipe): VisualQuestion | undefined {
  const query = run.find((s): s is Of<'visualQuery'> => s.kind === 'visualQuery')?.query;
  const start = run[0];
  if (start.kind !== 'duplicate') return query;
  const first = originalOf(start, recipe);
  const was = first && questionOf(first, recipe);
  return { ...was, ...query, filters: [...(was?.filters ?? []), ...(query?.filters ?? [])], groupBy: [...(was?.groupBy ?? []), ...(query?.groupBy ?? [])] };
}

/** A column of a linked table is `customer.segment` where a person picks it, and `customer_segment` in the question. */
const inQuestion = (column = ''): string => {
  const [table, linked] = column.split('.');
  return linked ? linkedColumn([], table, linked, []).name : column;
};

/** The conditions of a widget without the ones that follow a filter of the dashboard by themselves, which no recipe says. */
function added(has: Json[], said: VisualFilter[]): Json[] {
  const isSaid = (f: Json) => said.some((s) => inQuestion(s.column) === f.column && s.operator === f.operator);
  return has.filter((f) => isSaid(f) || !/^\$\{\w+\}$/.test(f.value ?? ''));
}

/** What the recipe says of a widget and what the canvas has, in the same words. */
function saidOf(run: Step[], recipe: Recipe, w: Json): Array<[what: string, recipe: unknown, canvas: unknown]> {
  const step = <K extends Step['kind']>(kind: K) => run.find((s): s is Of<K> => s.kind === kind);
  const [start, look, query] = [run[0], step('displayConfig'), questionOf(run, recipe)];
  const type = look?.widget ?? step('visualizeAs')?.widget;
  const vq: Json = w.dataSource?.visualQuery ?? {};
  const said: Array<[string, unknown, unknown]> = [
    ['id', 'key' in start ? start.key : '', w.id],
    ['place', step('place')?.grid, w.gridPosition],
    ['mark of a custom widget', isCustom(run, recipe), !!w.isCustom],
  ];
  if (type) said.push(['type', type, w.type]);
  if (start.kind === 'addElement') said.push(['element', start.element, w.type]);
  if (start.kind === 'addElement' && start.text !== undefined) said.push(['text', start.text, w.displayConfig.textContent]);
  // A title the Canvas had by itself is not saved, and one the recipe leaves to the Canvas is not said.
  if (look?.config.title && w.displayConfig.widgetTitle) said.push(['title', look.config.title, w.displayConfig.widgetTitle]);
  if (start.kind === 'pickTable') said.push(['table', start.table, `${vq.tableSchema}.${vq.table}`]);
  if (start.kind === 'pickCube') said.push(['cube', start.cubeId, vq.cubeId]);
  if (start.kind === 'startQuery') said.push(['SQL or script', step('sql')?.sql ?? step('script')?.script, w.dataSource?.sql ?? w.dataSource?.script]);
  if (query) {
    said.push(['filters', (query.filters ?? []).map((f) => [inQuestion(f.column), f.operator]), added(vq.filters ?? [], query.filters ?? []).map((f) => [f.column, f.operator])]);
    said.push(['columns without a condition', [], (query.without ?? []).filter((column) => (vq.filters ?? []).some((f: Json) => f.column === column && !query.filters?.some((q) => inQuestion(q.column) === column)))]);
    said.push(['numbers', (query.summarize ?? []).map((s) => [s.aggregation, inQuestion(s.aggregation === 'PERCENT' ? s.where.column : s.field)]),
      (vq.summarize ?? []).map((s: Json) => [s.aggregation, s.aggregation === 'PERCENT' ? s.where?.column : s.field])]);
    said.push(['groups', query.groupBy?.length ?? 0, vq.groupBy?.length ?? 0]);
    said.push(['formulas', (query.computed ?? []).map((c) => c.name), (vq.computed ?? []).map((c: Json) => c.name).slice(0, query.computed?.length ?? 0)]);
  }
  return said;
}

function check(recipe: Recipe, canvas: Json | null): void {
  const fail = (what: string) => problems.push(`${recipe.id}: ${what}`);
  if (!canvas) { fail('no canvas ships'); return; }
  const { widgets, parametersConfig, dashboardSettings } = canvas.state as Json;
  const filters = recipe.steps.flatMap((s) => (s.kind === 'filters' ? s.filters.map((f) => f.label) : []));
  // A period is one filter with two days.
  const shown = entriesOf(parametersConfig?.parameters ?? []).map(({ param }) => param.label);
  const shared = Object.assign({}, ...recipe.steps.map((s) => (s.kind === 'settings' ? s.settings : {})));
  for (const [name, value] of Object.entries(shared)) if (dashboardSettings?.[name] !== value) fail(`its ${name} is ${JSON.stringify(value)} in the recipe, ${JSON.stringify(dashboardSettings?.[name])} in the canvas`);
  if (!isDeepStrictEqual(filters, shown)) fail(`the recipe makes the filters ${filters.join(', ')}, the canvas has ${shown.join(', ')}`);

  const runs = runsOf(recipe);
  if (runs.length !== widgets.length) { fail(`the recipe builds ${runs.length} widgets, the canvas has ${widgets.length}`); return; }
  runs.forEach((run, i) => {
    for (const [what, said, has] of saidOf(run, recipe, widgets[i]))
      if (!isDeepStrictEqual(said, has)) fail(`${widgets[i].id}: the ${what} is ${JSON.stringify(said)} in the recipe, ${JSON.stringify(has)} in the canvas`);
  });
  if (recipe.steps[recipe.steps.length - 1].kind !== 'publish') fail('the last step is not publish');
}

for (const recipe of Object.values(RECIPES)) check(recipe, loadCanvas(recipe.id));
for (const recipe of LOW_CODE_RECIPES) check(recipe, loadTwinCanvas(`g-${recipe.id}`));
console.log([...problems, `recipes-match-canvases: ${Object.keys(RECIPES).length + LOW_CODE_RECIPES.length} recipes, ${problems.length} problems`].join('\n'));
process.exit(problems.length === 0 ? 0 : 1);
