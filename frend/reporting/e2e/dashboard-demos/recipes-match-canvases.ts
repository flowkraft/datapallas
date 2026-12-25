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

import { loadCanvas, loadTwinCanvas } from '../helpers/dashboard-demos/demo-catalog';
import type { Recipe, Step } from '../helpers/dashboard-demos/recipe';
import { LOW_CODE_RECIPES, RECIPES } from './recipes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type Of<K extends Step['kind']> = Extract<Step, { kind: K }>;

const problems: string[] = [];

/** The steps of each widget, the one that puts it on the canvas first. */
function runsOf(recipe: Recipe): Step[][] {
  const runs: Step[][] = [];
  for (const step of recipe.steps) {
    if (step.kind === 'filters' || step.kind === 'publish') continue;
    if ('key' in step) runs.push([step]);
    else runs[runs.length - 1].push(step);
  }
  return runs;
}

/** What the recipe says of a widget and what the canvas has, in the same words. */
function saidOf(run: Step[], w: Json): Array<[what: string, recipe: unknown, canvas: unknown]> {
  const step = <K extends Step['kind']>(kind: K) => run.find((s): s is Of<K> => s.kind === kind);
  const [start, look, query] = [run[0], step('displayConfig'), step('visualQuery')?.query];
  const type = look?.widget ?? step('visualizeAs')?.widget;
  const vq: Json = w.dataSource?.visualQuery ?? {};
  const said: Array<[string, unknown, unknown]> = [
    ['id', 'key' in start ? start.key : '', w.id],
    ['place', step('place')?.grid, w.gridPosition],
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
    said.push(['filters', (query.filters ?? []).map((f) => [f.column, f.operator]), (vq.filters ?? []).map((f: Json) => [f.column, f.operator])]);
    said.push(['numbers', (query.summarize ?? []).map((s) => [s.aggregation, s.field]), (vq.summarize ?? []).map((s: Json) => [s.aggregation, s.field])]);
    said.push(['groups', query.groupBy?.length ?? 0, vq.groupBy?.length ?? 0]);
    said.push(['formulas', (query.computed ?? []).map((c) => c.name), (vq.computed ?? []).map((c: Json) => c.name).slice(0, query.computed?.length ?? 0)]);
  }
  return said;
}

function check(recipe: Recipe, canvas: Json | null): void {
  const fail = (what: string) => problems.push(`${recipe.id}: ${what}`);
  if (!canvas) { fail('no canvas ships'); return; }
  const { widgets, parametersConfig } = canvas.state as Json;
  const filters = recipe.steps.flatMap((s) => (s.kind === 'filters' ? s.filters.map((f) => f.label) : []));
  const shown = (parametersConfig?.parameters ?? []).map((p: Json) => p.label);
  if (!isDeepStrictEqual(filters, shown)) fail(`the recipe makes the filters ${filters.join(', ')}, the canvas has ${shown.join(', ')}`);

  const runs = runsOf(recipe);
  if (runs.length !== widgets.length) { fail(`the recipe builds ${runs.length} widgets, the canvas has ${widgets.length}`); return; }
  runs.forEach((run, i) => {
    for (const [what, said, has] of saidOf(run, widgets[i]))
      if (!isDeepStrictEqual(said, has)) fail(`${widgets[i].id}: the ${what} is ${JSON.stringify(said)} in the recipe, ${JSON.stringify(has)} in the canvas`);
  });
  if (recipe.steps[recipe.steps.length - 1].kind !== 'publish') fail('the last step is not publish');
}

for (const recipe of Object.values(RECIPES)) check(recipe, loadCanvas(recipe.id));
for (const recipe of LOW_CODE_RECIPES) check(recipe, loadTwinCanvas(`g-${recipe.id}`));
console.log([...problems, `recipes-match-canvases: ${Object.keys(RECIPES).length + LOW_CODE_RECIPES.length} recipes, ${problems.length} problems`].join('\n'));
process.exit(problems.length === 0 ? 0 : 1);
