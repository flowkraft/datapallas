// ═══════════════════════════════════════════════════════════════════════════════
// step-words.ts
// What a step of a recipe is called and how it is done, in words: the title and the caption of its picture on the "How it was built" pages.
//
// They are made from the step itself, so they never say anything else than what is done. Two steps have no words and no picture: giving a
// widget its place, and a short look at the other side of a question.
// ═══════════════════════════════════════════════════════════════════════════════

import type { DashboardFilter } from '../dashboard-filters-helper';
import type { CubeAsk, Look, Recipe, Step, VisualAggregate, VisualFilter, VisualQuestion } from './recipe';

export interface StepWords {
  title: string;
  caption: string;
  /** What was typed: SQL, a script or the code of a widget, for the reader to copy. */
  code?: string;
}

export function wordsOf(recipe: Recipe, index: number): StepWords | undefined {
  const words = wordsOfStep(recipe, index);
  return words && { ...words, caption: withLabels(words.caption, recipe.steps) };
}

/** A filter goes by what is written beside it on the dashboard, not by the id it has in the SQL. */
function withLabels(caption: string, steps: Step[]): string {
  const filters = steps.flatMap((step) => (step.kind === 'filters' ? step.filters : []));
  return caption.replace(/the filter (\w+)/g, (said, id) => {
    const label = filters.find((filter) => (filter.id ?? filter.label.toLowerCase().replace(/\W+/g, '_')) === id)?.label;
    return label ? `the filter **${label}**` : said;
  });
}

function wordsOfStep(recipe: Recipe, index: number): StepWords | undefined {
  const step = recipe.steps[index];
  const widget = inside(titleOfWidget(recipe.steps, index));
  switch (step.kind) {
    case 'settings': return { title: 'Once for all widgets', caption: `Press the **gear** at the top and set ${listed(Object.entries(step.settings).map(sharedInWords))}: every widget follows it.` };
    case 'filters':
      return { title: "The dashboard's filters", caption: `Press **Configure dashboard filters** at the top and add ${listed(step.filters.map(filterInWords))}.` };
    case 'addElement':
      return step.element === 'text'
        ? { title: 'Add a text', caption: 'From **UI Elements**, add a text block and write its words.' }
        : { title: 'Add a divider', caption: 'From **UI Elements**, add a divider.' };
    case 'pickTable': return { title: `Start ${widget}`, caption: `In the list on the left, pick **${withoutSchema(step.table)}** and add it.` };
    case 'pickCube': return { title: `Start ${widget}`, caption: `In the list on the left, pick the cube **${step.cubeId}** and add it.` };
    case 'startQuery': return { title: `Start ${widget}`, caption: 'Press **Custom widget**: this one asks more than clicks can say.' };
    case 'duplicate': return { title: `Start ${widget}`, caption: `In the menu of **${step.of}**, press **Duplicate**: this one asks nearly the same.` };
    case 'visualQuery': return { title: `Ask for ${widget}`, caption: `On the **Data** tab, ${questionInWords(step.query, recipe.steps[index - 1]?.kind === 'duplicate')}.` };
    case 'cubeFields': return { title: `Ask for ${widget}`, caption: `On the **Data** tab, ${cubeInWords(step.cube)}.` };
    case 'viewersPick': return { title: `Let viewers ask ${widget}`, caption: 'Turn on **Viewers pick the fields**: the cube itself stands on the dashboard.' };
    case 'sql': return { title: `The SQL of ${widget}`, caption: 'In **Finetune**, paste the SQL and run it.', code: step.sql };
    case 'script': return { title: `The script of ${widget}`, caption: 'In **Finetune**, choose **Script**, paste the script and run it.', code: step.script };
    case 'visualizeAs': return { title: `Show ${widget} as ${VIEWS[step.widget]}`, caption: `Under **Visualize as**, choose ${VIEWS[step.widget]}.` };
    case 'displayConfig': return { title: `Set up ${widget}`, caption: lookInWords(step), ...(step.code ? { code: step.code } : {}) };
    case 'publish': return { title: 'Publish', caption: 'Press **Publish** and confirm. The dashboard has its own page.' };
    case 'place':
    case 'look':
      return undefined;
  }
}

/** The title the widget of this step gets, which says best what the step is about; one that keeps the Canvas's own title goes by its key. */
function titleOfWidget(steps: Step[], index: number): string {
  for (const step of steps.slice(index)) {
    if (step.kind === 'displayConfig' && step.config.title) return step.config.title;
    if (step.kind === 'place') break;
  }
  for (const step of steps.slice(0, index + 1).reverse()) {
    if ('key' in step && step.key) return step.key.replace(/^w-dd\d+-/, '').replace(/-/g, ' ');
  }
  return 'the widget';
}

const VIEWS: Record<Look['widget'], string> = {
  value: 'a value', trend: 'a trend', gauge: 'a gauge', progress: 'a progress bar', chart: 'a chart', pivot: 'a pivot table', map: 'a map', sankey: 'a sankey',
  tabulator: 'a table', detail: 'a record',
};

// ── The filters of the dashboard ──────────────────────────────────────────────

const ASKED: Record<NonNullable<DashboardFilter['asks']>, string> = {
  list: 'a list', period: 'a period', day: 'a day', moment: 'a day and an hour', number: 'a number', text: 'a text', yesno: 'a yes or no',
};

function filterInWords({ label, column, asks }: DashboardFilter): string {
  return `**${label}** (${column ? `from the column ${withoutSchema(column)}` : ASKED[asks ?? 'list']})`;
}

// ── The whole dashboard ───────────────────────────────────────────────────────

const SHARED: Record<string, string> = { currency: 'the currency', decimals: 'the decimals', compact: 'short numbers', locale: 'how numbers are written', palette: 'the colors', autoRefreshMinutes: 'how often it is refreshed' };

const sharedInWords = ([name, value]: [string, unknown]): string => (typeof value === 'boolean' ? SHARED[name] : `${SHARED[name]} to **${value}**`);

// ── A question ────────────────────────────────────────────────────────────────

const NUMBERS: Record<string, string> = { COUNT: 'the count', 'COUNT DISTINCT': 'the distinct count', SUM: 'the sum', AVG: 'the average', MIN: 'the smallest', MAX: 'the largest' };
const SHOWN_AS: Record<string, string> = { share: 'as a share', runningTotal: 'as a running total', moving: 'as a moving average', change: 'as a change', rank: 'as a rank' };
const COMPARED: Record<string, string> = {
  equals: 'is', not_equals: 'is not', in: 'is one of', not_in: 'is not one of', greater_than: 'is more than', greater_or_equal: 'is at least', less_than: 'is less than',
  less_or_equal: 'is at most', is_null: 'is empty', is_not_null: 'is not empty',
};

/** `isChange`: the question is there already, as the one of a duplicated tile. */
function questionInWords(query: VisualQuestion, isChange = false): string {
  const parts: string[] = [];
  for (const column of query.computed ?? []) {
    parts.push(`add the column **${column.name}**, calculated as \`${'formula' in column ? column.formula.replace(/[{}]/g, '') : `${column.left} ${column.by} ${column.right}`}\``);
  }
  if (query.without?.length) parts.push(`take away the condition on ${listed(query.without)}`);
  if (query.filters?.length) parts.push(`keep the rows where ${query.filters.map(conditionInWords).join(query.matchAny ? ' or ' : ' and ')}`);
  if (query.summarize?.length) {
    parts.push(`${isChange ? 'change the number to' : 'take'} ${listed(query.summarize.map((number) =>
      `${numberInWords(number)}${number.as ? ` ${SHOWN_AS[number.as]}` : ''}${number.only ? ` (only where it is ${number.only.is} ${number.only.than})` : ''}`))}`);
  }
  if (query.groupBy?.length) {
    parts.push(`group by ${listed(query.groupBy.map((g) => (typeof g === 'string' ? g : g.by ? `${g.column} by ${g.by.replace(/-/g, ' ')}` : g.column)))}`);
  }
  if (query.sort?.length) parts.push(`sort by ${listed(query.sort.map(({ column, direction }) => `${column}${direction === 'DESC' ? ', the largest first' : ''}`))}`);
  if (query.limit !== undefined) parts.push(`stop after ${typeof query.limit === 'number' ? `${query.limit} rows` : `as many rows as ${valueInWords(query.limit)} says`}`);
  if (query.columns) parts.push(`show only ${listed(query.columns)}`);
  return parts.length ? parts.join('; ') : 'leave the rows as they are';
}

const numberInWords = (number: VisualAggregate): string => (number.aggregation === 'PERCENT'
  ? `the percentage of rows where ${conditionInWords(number.where)}`
  : `${NUMBERS[number.aggregation]} of ${number.field === '*' ? 'all rows' : number.field}`);

/** A value as it is typed, or the filter of the dashboard it comes from. */
const valueInWords = (value: string): string => (value.startsWith('${') ? `the filter ${value.slice(2, -1)}` : value);

function conditionInWords({ column, operator, value, valueTo, than, onlyWhile }: VisualFilter): string {
  const [from, to] = [than ?? value, valueTo].map((v) => (v === undefined ? '' : valueInWords(v)));
  const inTheLast = /^last_n_(\w+)$/.exec(operator);
  const said = operator === 'between' ? `is between ${from} and ${to}`
    : inTheLast ? `is in the last ${from} ${inTheLast[1]}`
      : from ? `${COMPARED[operator] ?? operator.replace(/_/g, ' ')} ${from}` : COMPARED[operator] ?? `is ${operator.replace(/_/g, ' ')}`;
  return `${column} ${said}${onlyWhile ? ` (only while the filter ${onlyWhile.filter} is ${onlyWhile.is})` : ''}`;
}

function cubeInWords(cube: CubeAsk): string {
  const by = cube.dimensions.map((name) => (cube.granularities?.[name] ? `${name} by ${cube.granularities[name]}` : name));
  const parts = [`tick ${listed([...cube.measures, ...by, ...(cube.segments ?? [])].map((name) => `**${name}**`))}`];
  for (const { member, operator, values } of cube.filters ?? []) {
    parts.push(`filter **${member}** to ${operator === 'between' ? `between ${values.join(' and ')}` : `${operator === 'notIn' ? 'all except ' : ''}${listed(values)}`}`);
  }
  if (cube.order) parts.push(`sort by ${cube.order.member}`);
  if (cube.limit !== undefined) parts.push(`stop after ${cube.limit} rows`);
  if (cube.without?.length) parts.push(`under **Dashboard filters**, take away ${listed(cube.without)}`);
  if (cube.follows?.length) {
    parts.push(`under **Dashboard filters**, let ${listed(cube.follows.map(({ member, filter, filterTo }) => `the filter ${filter}${filterTo ? ` and the filter ${filterTo}` : ''} narrow ${member}`))}`);
  }
  return parts.join('; ');
}

// ── A look ────────────────────────────────────────────────────────────────────

const SETTINGS: Record<string, string> = {
  type: 'the type', x: 'what stands along the axis', colors: 'the colors', numbers: 'the numbers', bubbleSize: 'the size of the bubbles', stacked: 'how it is stacked',
  xTitle: 'the words on the axes', yTitle: 'the words on the axes', axisMin: 'the ends of the axis', axisMax: 'the ends of the axis', format: 'how numbers are written', currency: 'the currency', decimals: 'how numbers are written',
  field: 'the number', value: 'the number', date: 'the date', goal: 'the goal', min: 'the ends of the scale', max: 'the ends of the scale', bands: 'the colored ranges',
  higherIsWorse: 'that more is worse', columns: 'the names of the columns', hide: 'which columns are hidden', pageSize: 'how many rows a page has', total: 'the bar of the total',
  rows: 'the rows', cols: 'the columns', values: 'the cells', heat: 'the colors of the cells', rowTotals: 'the totals', colTotals: 'the totals', source: 'where it comes from', target: 'where it goes',
};

function lookInWords(look: Look): string {
  const { title, subtitle, ...settings } = look.config;
  const set = [...new Set(Object.keys(settings).map((name) => SETTINGS[name] ?? name))];
  const said = [...(title || subtitle ? ['type its title'] : []), ...(set.length ? [`set ${listed(set)}`] : [])];
  return `On the **Display** tab, ${said.length ? said.join(' and ') : 'look at what the Canvas has chosen'}.`;
}

// ── Words ─────────────────────────────────────────────────────────────────────

const withoutSchema = (name: string): string => name.replace(/^\w+\.(?=\w)/, '');

/** `a, b and c`. */
const listed = (words: string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** A title in the middle of a sentence: "Revenue per month" is "revenue per month", "MRR per month" stays. */
const inside = (title: string): string => (/^[A-Z][a-z]/.test(title) ? title[0].toLowerCase() + title.slice(1) : title);
