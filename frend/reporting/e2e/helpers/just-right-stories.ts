// ═══════════════════════════════════════════════════════════════════════════════
// just-right-stories.ts
// The stories of `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`: a person with a purpose, on an empty canvas,
// through several states of a widget. What is right in a state is not said here: it is the state's contract (`just-right-helper.ts`).
//
//   JOURNEYS       from an empty canvas to a published dashboard that somebody reads
//   CODE_JOURNEYS  a mistake in the code of a widget, for each of the four code views: told, refused by Publish, corrected
//   ROUND_TRIPS    Visual and Finetune, two sides of one question, for each kind of widget, and once with a script
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Page } from '@playwright/test';
import {
  stateById,
  wordsOf,
} from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts';
import {
  addAggregation,
  addComputedColumn,
  addGroupBy,
  addSlicer,
  addTableToCanvas,
  addVisualFilter,
  aggregateOnlyWhere,
  changeAggregation,
  openDataTab,
  editorLines,
  enterTextIntoEditor,
  getLastWidgetId,
  glanceAtFinetune,
  goToVisualTab,
  pickColumn,
  runGroovyScript,
  runSqlQuery,
  savedWidget,
  setTimeBucket,
  setVisualLimit,
  showAggregationAs,
  switchToWidget,
  waitForAnswer,
} from './explore-data-test-helper';
import {
  openDslEditor, setDashboardSettings, setGaugeConfig, setProgressGoal, setTabulatorOptions, setValueFormat,
} from './widget-settings-helper';
import { frozenRows } from './dashboard-demos/canvas-mechanics-helper';
import { showSettings, whatIsNotRight } from './just-right-helper';

/** `test.step`, or whatever else tells what a person does next. */
export type Step = <T>(what: string, does: () => Promise<T>) => Promise<T>;

export interface Story {
  title: string;
  build: (page: Page, step: Step) => Promise<void>;
  /** What stands on the published page. */
  reads: string[];
  /** What a reader does there. */
  reader?: (page: Page, step: Step) => Promise<void>;
}

const ORDERS = 'dash_demo.orders';

/** The widget is as the contract of this state says: the panel, the words on it, its settings. */
async function isJustRight(page: Page, stateId: string, widgetId: string): Promise<void> {
  expect(await whatIsNotRight(page, stateById(stateId), widgetId), `just right: ${stateById(stateId).name}`).toEqual([]);
}

// ── Journeys ────────────────────────────────────────────────────────────────

export const JOURNEYS: Story[] = [
  {
    title: 'A first dashboard: from an empty canvas to Publish, touching almost nothing',
    build: async (page, step) => {
      await step('opens the orders, and says what their amounts are in: that is asked once, and holds for the whole dashboard', async () => {
        await addTableToCanvas(page, ORDERS);
        await waitForAnswer(page);
        await setTabulatorOptions(page, { currency: 'USD' });
        await isJustRight(page, 'table-very-many-rows', await shown(page));
      });
      await step('asks for the amount per channel, and the chart is there by itself', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await addGroupBy(page, 'channel');
        await waitForAnswer(page);
        await isJustRight(page, 'bar-one-category-one-number', await shown(page));
      });
    },
    reads: ['Total amount by channel', 'Order ID', 'First 500 rows'],
  },
  {
    title: 'A number above its list: each widget keeps its own settings, whichever was looked at before',
    build: async (page, step) => {
      let number = '';
      let list = '';
      await step('puts one number on the canvas, in dollars', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await waitForAnswer(page);
        await setValueFormat(page, { currency: 'USD' });
        number = await getLastWidgetId(page);
        await isJustRight(page, 'value-one-number', await shown(page));
      });
      await step('and a list under it: its settings are a list\'s', async () => {
        await addTableToCanvas(page, 'dash_demo.products');
        await waitForAnswer(page);
        list = await getLastWidgetId(page);
        await isJustRight(page, 'table-raw-rows', await shown(page));
      });
      await step('looks at the number again, then at the list again', async () => {
        await showSettings(page, number);
        await isJustRight(page, 'value-one-number', number);
        await showSettings(page, list);
        await isJustRight(page, 'table-raw-rows', list);
      });
      await step('tries the list as records, and takes that back', async () => {
        await switchToWidget(page, 'detail');
        await waitForAnswer(page);
        await page.locator('#btnCanvasUndo').click();
        await showSettings(page, list);
        await isJustRight(page, 'table-raw-rows', list);
      });
      await step('and the number is still a number', async () => {
        await showSettings(page, number);
        await isJustRight(page, 'value-one-number', number);
      });
    },
    reads: ['Total amount', '$66,080,882', 'Launch date'],
  },
  {
    title: 'A gauge that has to show every channel: one click makes it a chart',
    build: async (page, step) => {
      let widget = '';
      await step('shows the total on a gauge', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await waitForAnswer(page);
        await switchToWidget(page, 'gauge');
        await waitForAnswer(page);
        await setGaugeConfig(page, { currency: 'USD' });
        widget = await getLastWidgetId(page);
        await isJustRight(page, 'gauge-one-number', await shown(page));
      });
      await step('wants it per channel, and is told what a gauge can show', async () => {
        await openDataTab(page);
        await addGroupBy(page, 'channel');
        await waitForAnswer(page);
        await expect(page.locator(`[id="widget-${widget}"]`)).toContainText('A gauge needs one number, not 4 rows.');
      });
      await step('takes the chart that is offered', async () => {
        await page.locator(`[id="btnShowAs-${widget}"]`).click();
        await waitForAnswer(page);
        await showSettings(page, widget);
        await isJustRight(page, 'bar-one-category-one-number', widget);
      });
    },
    reads: ['Total amount by channel'],
  },
  {
    title: 'The sales of one channel: the reader picks it, and the whole page follows',
    build: async (page, step) => {
      await step('the total, in dollars', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await waitForAnswer(page);
        await setValueFormat(page, { currency: 'USD' });
        await isJustRight(page, 'value-one-number', await shown(page));
      });
      await step('how it went, month by month', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await addGroupBy(page, 'order_ts');
        await setTimeBucket(page, 'order_ts', 'month');
        await waitForAnswer(page);
        await isJustRight(page, 'line-over-months', await shown(page));
      });
      await step('and a slicer for the channel', async () => {
        const slicer = await addSlicer(page, ORDERS, 'channel');
        await isJustRight(page, 'slicer-few-values', slicer);
      });
    },
    reads: ['Total amount', '$66,080,882', 'Total amount per month', 'Marketplace', 'Web'],
    reader: async (page, step) => {
      const total = page.locator('[id^="widgetValue-"]');
      const web = page.locator('[id^="slicerValue-"][id$="-web"]');
      await step('the reader picks web', async () => {
        await web.click();
        await expect(total).not.toContainText('$66,080,882', { timeout: 30_000 });
        await expect(total).toContainText('$', { timeout: 30_000 });
      });
      await step('and looks at everything again', async () => {
        await web.click();
        await expect(total).toContainText('$66,080,882', { timeout: 30_000 });
      });
    },
  },
  {
    title: 'Three tables on one page, and not a line of SQL: who buys, what they buy, and how often they ask for help',
    build: async (page, step) => {
      const widgets: string[] = [];
      await step('says once what the amounts are in', () => setDashboardSettings(page, { currency: 'USD' }));
      await step('the amount of the orders per segment: a column of the customers, in the same list as those of the orders', async () => {
        await addTableToCanvas(page, ORDERS);
        await addAggregation(page, 0, 'SUM', 'total_amount');
        await addGroupBy(page, 'customer.segment');
        await waitForAnswer(page);
        widgets.push(await shown(page));
        await isJustRight(page, 'bar-by-a-linked-column', widgets[0]);
      });
      await step('what is bought: the lines of the orders, per category of their product', async () => {
        await addTableToCanvas(page, 'dash_demo.order_lines');
        await addAggregation(page, 0, 'SUM', 'line_amount');
        await addGroupBy(page, 'product.category');
        await waitForAnswer(page);
        widgets.push(await shown(page));
      });
      await step('and how many tickets there are', async () => {
        await addTableToCanvas(page, 'dash_demo.support_tickets');
        await addAggregation(page, 0, 'COUNT', '*');
        await waitForAnswer(page);
        widgets.push(await shown(page));
      });
      await step('a slicer for the segment, which all three have by their links', () => addSlicer(page, 'dash_demo.customers', 'segment'));
      await step('nobody wrote any SQL for it', async () => {
        for (const id of widgets) await expect.poll(async () => (await savedWidget(page, id))?.dataSource?.mode, { timeout: 30_000 }).toBe('visual');
      });
    },
    reads: ['Total amount by customer segment', 'Line amount by product category', 'Number of support tickets', '14,000', 'Consumer', 'Enterprise'],
    reader: async (page, step) => {
      const segmentOf = new Map(frozenRows('customers').map((customer) => [customer.customer_id, customer.segment]));
      const customerOf = new Map(frozenRows('orders').map((order) => [order.order_id, order.customer_id]));
      const isEnterprise = (customer: string | undefined) => segmentOf.get(customer!) === 'Enterprise';
      const tickets = frozenRows('support_tickets').filter((ticket) => isEnterprise(ticket.customer_id)).length;
      const lines = frozenRows('order_lines').filter((line) => isEnterprise(customerOf.get(line.order_id))).reduce((sum, line) => sum + Number(line.line_amount), 0);
      /** What a chart draws: its names, and all its bars together. */
      const drawn = (which: number) => page.locator('[id^="widgetChart-"]').nth(which).evaluate((box) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = ((box.getRootNode() as ShadowRoot).host as any).getChartInstance()?.data;
        return { names: (data?.labels ?? []) as string[], together: Math.round(((data?.datasets[0]?.data ?? []) as number[]).reduce((sum, n) => sum + Number(n), 0)) };
      });
      await step('the reader picks the enterprises, and all three follow', async () => {
        await page.locator('[id^="slicerValue-"][id$="-Enterprise"]').click();
        await expect(page.locator('[id^="widgetValue-"]')).toContainText(String(tickets), { timeout: 30_000 });
        await expect.poll(async () => (await drawn(0)).names, { timeout: 30_000 }).toEqual(['Enterprise']);
        await expect.poll(async () => (await drawn(1)).together, { timeout: 30_000 }).toBe(Math.round(lines));
      });
    },
  },
];

/** Shows the settings of the widget that was put on the canvas last. Gives its id. */
async function shown(page: Page): Promise<string> {
  const id = await getLastWidgetId(page);
  await showSettings(page, id);
  return id;
}

/** Everything that stands on a published page. */
export const wordsOnThePage = (page: Page): Promise<string> => page.evaluate(wordsOf, 'publishedDashboard');

// ── The code of a widget ────────────────────────────────────────────────────

export const amountPerChannel = async (page: Page): Promise<void> => {
  await addTableToCanvas(page, ORDERS);
  await addAggregation(page, 0, 'SUM', 'total_amount');
  await addGroupBy(page, 'channel');
};

export const CODE_JOURNEYS: Story[] = [
  codeJourney({
    of: 'a chart', as: 'chart', make: amountPerChannel,
    wrong: "chart {\n  type 'bar'\n  palete 'warm'\n}", says: 'Line 3: palete is not a word of chart { }. Did you mean palette?',
    right: "chart {\n  type 'bar'\n  palette 'warm'\n}", reads: ['Total amount by channel'],
  }),
  codeJourney({
    of: 'a table', as: 'tabulator',
    make: async (page) => {
      await setDashboardSettings(page, { currency: 'USD' });
      await amountPerChannel(page);
    },
    wrong: "tabulator {\n  totals 'yes'\n}", says: "Line 2: totals takes true or false, not 'yes'.",
    right: 'tabulator {\n  totals true\n}', reads: ['Channel', '$66,080,882.34'],
  }),
  codeJourney({
    of: 'a pivot', as: 'pivot',
    make: async (page) => {
      await amountPerChannel(page);
      await addGroupBy(page, 'status');
    },
    wrong: "pivotTable {\n  rows 'chanel'\n}", says: 'Line 2: The data has no column chanel. Did you mean channel?',
    right: "pivotTable {\n  rows 'channel'\n  values 'total_amount_sum'\n}", reads: ['Channel', 'Marketplace'],
  }),
  codeJourney({
    of: 'a slicer', as: 'slicer',
    make: async (page) => {
      await amountPerChannel(page);
      await waitForAnswer(page);
      await addSlicer(page, ORDERS, 'channel');
    },
    wrong: "slicer {\n  field 'channel'\n  maxValues 0\n}", says: 'Line 3: maxValues takes a whole number from 1 up, not 0.',
    right: "slicer {\n  field 'channel'\n  maxValues 2\n}", reads: ['Marketplace', 'Mobile app'],
  }),
];

function codeJourney({ of, as, make, wrong, says, right, reads }: {
  of: string; as: 'chart' | 'tabulator' | 'pivot' | 'slicer'; make: (page: Page) => Promise<void>; wrong: string; says: string; right: string; reads: string[];
}): Story {
  return {
    title: `The code of ${of}: a mistake is told, keeps the dashboard from being published, and is corrected`,
    build: async (page, step) => {
      const said = page.locator('#dslSyncError');
      const write = async (text: string) => {
        await page.locator('#dslEditorInput').click();
        await page.keyboard.press('Control+a');
        await enterTextIntoEditor(page, text);
      };
      let widget = '';
      let before = '';
      await step(`makes ${of}, and opens its code`, async () => {
        await make(page);
        await waitForAnswer(page);
        if (as !== 'slicer') await switchToWidget(page, as);
        widget = await shown(page);
        before = await looksLike(page, widget);
        await openDslEditor(page);
        await expect(said, 'the code of the panel has nothing wrong in it').toBeHidden();
      });
      await step('types a mistake: it is told, and the widget stays as it was', async () => {
        await write(wrong);
        await expect(said).toContainText(says);
        expect(await looksLike(page, widget), 'the last widget that was right').toBe(before);
      });
      await step('Publish refuses it in the same words, and leads back to it', async () => {
        await page.locator('#btnDslToggle').click();
        await page.locator('#btnPublishDashboard').click();
        await page.locator('#btnPublishConfirm').click();
        await expect(page.locator('#publishError')).toContainText(says.slice(1), { timeout: 30_000 }); // "… code, line 3: …"
        await page.locator('#btnPublishShowWidget').click();
        await expect(said).toContainText(says);
        expect((await editorLines(page, 'dslEditorInput')).join('\n'), 'the text as it was typed').toBe(wrong);
      });
      await step('corrects it: nothing is told any more, and the widget follows', async () => {
        await write(right);
        await expect(said).toBeHidden();
        await expect.poll(() => looksLike(page, widget), { message: 'the widget follows the code', timeout: 15_000 }).not.toBe(before);
      });
    },
    reads,
  };
}

/** What a widget looks like now: its words, and its picture where it is one. Read when it stands still. */
export async function looksLike(page: Page, widgetId: string): Promise<string> {
  const read = async () => `${await page.evaluate(wordsOf, `widgetDragHandle-${widgetId}`)} ${await page.evaluate(pictureOf, `widgetDragHandle-${widgetId}`)}`;
  let last = await read();
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(400);
    const now = await read();
    if (now === last) break;
    last = now;
  }
  return last;
}

/** A number that stands for the picture a widget draws; nothing for one that draws none. Runs in the page. */
function pictureOf(id: string): string {
  const canvasIn = (n: Element | ShadowRoot): HTMLCanvasElement | null => {
    const own = n.querySelector('canvas');
    if (own) return own;
    for (const e of Array.from(n.querySelectorAll('*'))) {
      const inside = e.shadowRoot && canvasIn(e.shadowRoot);
      if (inside) return inside;
    }
    return null;
  };
  const widget = document.getElementById(id);
  const canvas = widget && canvasIn(widget);
  if (!canvas) return '';
  const picture = canvas.toDataURL();
  let sum = 0;
  for (let i = 0; i < picture.length; i++) sum = (sum * 31 + picture.charCodeAt(i)) % 1000003;
  return `picture ${sum}`;
}

// ── Visual and Finetune ─────────────────────────────────────────────────────

type Does = (page: Page) => Promise<unknown>;

/** One question on its way: asked by clicks, changed in SQL, found again as clicks, changed there, found again in SQL. */
interface RoundTrip {
  asked: Does;
  /** What is changed in the SQL of the clicks, and the clicks that say it afterwards. */
  written: { what: string; sql: (asked: string) => string; found: Does };
  /** What is changed by clicks then, and the SQL that says it. */
  clicked: { what: string; does: Does; found: RegExp };
}

const total = (page: Page) => addAggregation(page, 0, 'SUM', 'total_amount');

/** The boxes and lists of the clicks have these values; the box of a column has the name of the picked one. */
const has = (values: Record<string, string>): Does => async (page) => {
  for (const [id, value] of Object.entries(values)) {
    await expect.poll(() => page.locator(`[id="${id}"]`).evaluate((box) => (box as HTMLInputElement | HTMLSelectElement | HTMLButtonElement).value), id).toBe(value);
  }
};
const isGroupedBy = (...columns: string[]): Does => (page) =>
  expect.poll(() => page.locator('[id^="btnRemoveGroupBy-"]').evaluateAll((rows) => rows.map((row) => row.id.slice('btnRemoveGroupBy-'.length)))).toEqual(columns);

/** For each kind of widget another change on the way there and on the way back: together they are what a question is made of. */
export const ROUND_TRIPS: Record<string, RoundTrip> = {
  value: {
    asked: total,
    written: { what: 'a condition', sql: (asked) => withLine(asked, "WHERE status = 'returned'"), found: has({ 'selectFilterCol-0': 'status', 'selectFilterOp-0': 'equals' }) },
    clicked: { what: 'a second condition', does: (page) => addVisualFilter(page, 1, 'channel', 'equals', 'sales_rep'), found: /'returned'[\s\S]* AND [\s\S]*'sales_rep'/ },
  },
  gauge: {
    asked: (page) => addAggregation(page, 0, 'AVG', 'total_amount'),
    written: { what: 'the largest one instead of the average', sql: () => 'SELECT MAX(total_amount) AS largest FROM dash_demo.orders', found: has({ 'selectAggFunc-0': 'MAX' }) },
    clicked: { what: 'the one in the middle', does: (page) => changeAggregation(page, 0, 'MEDIAN', 'total_amount'), found: /MEDIAN|PERCENTILE/ },
  },
  progress: {
    asked: total,
    written: {
      what: 'how many customers instead of how much', sql: () => 'SELECT COUNT(DISTINCT customer_id) AS customers FROM dash_demo.orders',
      found: has({ 'selectAggFunc-0': 'COUNT DISTINCT', 'selectAggField-0': 'customer_id' }),
    },
    clicked: { what: 'only those who sent something back', does: (page) => aggregateOnlyWhere(page, 0, 'status', 'equals', 'returned'), found: /COUNT\(DISTINCT CASE WHEN [\s\S]*'returned'/ },
  },
  trend: {
    asked: async (page) => { await total(page); await addGroupBy(page, 'order_ts'); },
    written: {
      what: 'by month instead of by quarter', sql: () => "SELECT DATE_TRUNC('month', order_ts) AS order_ts, SUM(total_amount) AS total FROM dash_demo.orders GROUP BY 1",
      found: has({ 'selectTimeBucket-order_ts': 'month' }),
    },
    clicked: { what: 'by year', does: (page) => setTimeBucket(page, 'order_ts', 'year'), found: /'%Y'\) AS "order_ts"/ },
  },
  chart: {
    asked: async (page) => { await total(page); await addGroupBy(page, 'channel'); },
    written: {
      what: 'the three largest', sql: (asked) => asked.replace(/\nLIMIT \d+/, '\nORDER BY "total_amount_sum" DESC\nLIMIT 3'),
      found: has({ 'selectSortCol-0': 'total_amount_sum', 'selectSortDir-0': 'DESC', inputLimit: '3' }),
    },
    clicked: { what: 'the two largest', does: (page) => setVisualLimit(page, 2), found: /DESC[\s\S]*LIMIT 2$/ },
  },
  tabulator: {
    asked: async (page) => { await total(page); await addGroupBy(page, 'channel'); },
    written: {
      what: 'also by status', sql: () => 'SELECT channel, status, SUM(total_amount) AS total FROM dash_demo.orders GROUP BY channel, status', found: isGroupedBy('channel', 'status'),
    },
    clicked: { what: 'only by status', does: (page) => page.locator('#btnRemoveGroupBy-channel').click(), found: /GROUP BY "status"/ },
  },
  pivot: {
    asked: async (page) => { await total(page); await addGroupBy(page, 'channel'); await addGroupBy(page, 'status'); },
    written: {
      what: 'a second number', sql: () => 'SELECT channel, status, SUM(total_amount) AS total, COUNT(*) AS orders FROM dash_demo.orders GROUP BY channel, status',
      found: has({ 'selectAggFunc-0': 'SUM', 'selectAggFunc-1': 'COUNT' }),
    },
    clicked: { what: 'that number as a share', does: (page) => showAggregationAs(page, 1, 'share'), found: /COUNT\(\*\)[\s\S]* OVER \(/ },
  },
  detail: {
    asked: async () => undefined,
    written: {
      what: 'four columns of the largest order', sql: () => 'SELECT order_id, channel, order_ts, total_amount FROM dash_demo.orders ORDER BY total_amount DESC',
      found: async (page) => {
        await has({ 'selectSortCol-0': 'total_amount', 'selectSortDir-0': 'DESC' })(page);
        await expect(page.locator('[id^="btnColumn-"][aria-pressed="true"]')).toHaveCount(4);
      },
    },
    clicked: { what: 'the smallest one', does: (page) => page.locator('#selectSortDir-0').selectOption('ASC'), found: /ORDER BY [^\n]*"total_amount" ASC/ },
  },
  map: {
    asked: async (page) => {
      await addComputedColumn(page, 0, 'without_discount', 'total_amount', '-', 'discount_amount');
      await addAggregation(page, 0, 'SUM', 'without_discount');
      await addGroupBy(page, 'country_code');
    },
    written: { what: 'the calculated column adds instead', sql: (asked) => asked.replace(/(total_amount"?) - /g, '$1 + '), found: has({ 'selectComputedOp-0': '+' }) },
    clicked: { what: 'it adds the tax', does: (page) => pickColumn(page, 'selectComputedRight-0', 'tax_amount'), found: /total_amount"? \+ "?tax_amount/ },
  },
  sankey: {
    asked: async (page) => { await total(page); await addGroupBy(page, 'channel'); await addGroupBy(page, 'status'); },
    written: {
      what: 'one condition or another', sql: (asked) => withLine(asked, "WHERE channel = 'web' OR status = 'returned'"),
      found: async (page) => {
        await has({ 'selectFilterCol-0': 'channel', 'selectFilterCol-1': 'status' })(page);
        await expect(page.locator('#btnFilterJoin-1')).toHaveText('or');
      },
    },
    clicked: { what: 'both of them', does: (page) => page.locator('#btnFilterJoin-1').click(), found: /'web'[\s\S]* AND [\s\S]*'returned'/ },
  },
};

/**
 * Visual, Finetune with SQL that does not work and then SQL that does, back to Visual, a change there, Finetune again: nothing that was
 * written is lost, both sides say the same question, and the widget follows each of them.
 */
export async function roundTrip(page: Page, type: string, step: Step): Promise<void> {
  const { asked, written, clicked } = ROUND_TRIPS[type];
  let widget = '';
  let sql = '';
  let first = '';
  await step('asked by clicks', async () => {
    await addTableToCanvas(page, ORDERS);
    await asked(page);
    await waitForAnswer(page);
    widget = await getLastWidgetId(page);
    if (await page.locator(`#btnVisualizeAs-${type}[aria-pressed="false"]`).count()) await switchToWidget(page, type as Parameters<typeof switchToWidget>[1]);
    if (type === 'progress') await setProgressGoal(page, 100_000_000); // without a goal it shows no number
    await openDataTab(page);
    first = await looksLike(page, widget);
    sql = await glanceAtFinetune(page);
  });
  await step('Finetune: SQL that does not work changes nothing, and is still there later', async () => {
    const wrong = sql.replace(/orders/, 'ordres');
    await writeSql(page, wrong);
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('does not work');
    expect(await looksLike(page, widget), 'the last answer stays').toBe(first);
    await page.locator('#btnQueryTab-finetune').click();
    expect((await editorLines(page, 'sqlEditorInput')).join('\n'), 'what was written').toBe(wrong);
    await expect(page.locator('#queryErrorLine')).toBeVisible();
  });
  let second = '';
  await step(`Finetune, in SQL: ${written.what}`, async () => {
    await runSqlQuery(page, written.sql(sql));
    await waitForAnswer(page);
    await expect(page.locator('#queryErrorLine')).toBeHidden();
    second = await looksLike(page, widget);
    expect(second, 'the widget follows the SQL').not.toBe(first);
  });
  await step(`Visual says it in clicks, and there: ${clicked.what}`, async () => {
    await goToVisualTab(page);
    await expect(page.locator(`#btnVisualizeAs-${type}`), 'the kind of widget stays').toHaveAttribute('aria-pressed', 'true');
    await written.found(page);
    await clicked.does(page);
    await waitForAnswer(page);
    expect(await looksLike(page, widget), 'the widget follows the clicks').not.toBe(second);
  });
  await step('Finetune has it', async () => {
    expect(await glanceAtFinetune(page)).toMatch(clicked.found);
  });
}

/** The same for a slicer: its values come from a column, and SQL of its own takes their place. */
export async function roundTripOfASlicer(page: Page, step: Step): Promise<void> {
  let widget = '';
  let asked = '';
  let first = '';
  await step('the values of a column', async () => {
    widget = await addSlicer(page, ORDERS, 'channel');
    first = await looksLike(page, widget);
    asked = await glanceAtFinetune(page);
  });
  await step('Finetune: SQL that does not work changes nothing', async () => {
    await writeSql(page, asked.replace(/orders/, 'ordres'));
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('does not work');
    expect(await looksLike(page, widget), 'the last values stay').toBe(first);
  });
  await step('Finetune: the channels of what came back, in SQL', async () => {
    await runSqlQuery(page, "SELECT channel FROM dash_demo.orders WHERE status = 'returned' AND channel <> 'web' GROUP BY channel");
    await waitForAnswer(page);
    await expect(page.locator(`[id="slicerValue-${widget}-web"]`)).toHaveCount(0);
    await expect(page.locator(`[id="slicerValue-${widget}-marketplace"]`)).toBeVisible();
  });
  await step('Visual says why it cannot show that, and leads back to the column', async () => {
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('more than clicks can say');
    await page.locator('#btnBackToClicks').click();
    await waitForAnswer(page);
    expect(await looksLike(page, widget)).toBe(first);
    expect(await glanceAtFinetune(page), 'and Finetune says the column again').toBe(asked);
  });
}

/** And with a script: one that only runs the query is clicks, one that calculates is not. */
export async function roundTripWithAScript(page: Page, step: Step): Promise<void> {
  let widget = '';
  let first = '';
  let script = '';
  await step('the script of what the clicks ask', async () => {
    await amountPerChannel(page);
    await waitForAnswer(page);
    widget = await getLastWidgetId(page);
    first = await looksLike(page, widget);
    await page.locator('#btnQueryTab-finetune').click();
    await page.locator('#btnQueryLanguage-script').click();
    await page.locator('#scriptEditorInput').waitFor({ state: 'visible', timeout: 10_000 });
    script = (await editorLines(page, 'scriptEditorInput')).join('\n');
    expect(script).toContain('orders');
  });
  let own = '';
  await step('a script of one\'s own: the widget follows, and Visual says what it is', async () => {
    await runGroovyScript(page, "def rows = [[channel: 'web', total: 10], [channel: 'shops', total: 30]]\nrows");
    await waitForAnswer(page);
    own = await looksLike(page, widget);
    expect(own).not.toBe(first);
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toContainText('Data comes from a custom script');
  });
  await step('one that does not work changes nothing', async () => {
    await runGroovyScript(page, "def rows = [[channel: 'web', total: 10]]\nrows.colect { it }");
    await expect(page.locator('#queryErrorLine')).toBeVisible();
    expect(await looksLike(page, widget), 'the last answer stays').toBe(own);
  });
  await step('the first script again is clicks again', async () => {
    await runGroovyScript(page, script);
    await waitForAnswer(page);
    expect(await looksLike(page, widget)).toBe(first);
    await goToVisualTab(page);
    await expect(page.locator('#visualNote')).toHaveCount(0);
    await expect(page.locator('#btnGroupBy-channel, #btnRemoveGroupBy-channel').first()).toBeVisible();
  });
}

/** Writes SQL in Finetune, and does not run it. */
async function writeSql(page: Page, sql: string): Promise<void> {
  await page.locator('#btnQueryTab-finetune').click();
  await page.locator('#btnQueryLanguage-sql').click();
  await page.locator('#sqlEditorInput').click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, sql);
  await page.keyboard.press('Escape');
}

/** The SQL of the clicks with a line more, where conditions belong. */
const withLine = (sql: string, line: string): string => sql.replace(/\n(GROUP BY|ORDER BY|LIMIT)|$/, (end) => `\n${line}${end}`);
