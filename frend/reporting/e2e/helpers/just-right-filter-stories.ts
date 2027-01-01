// ═══════════════════════════════════════════════════════════════════════════════
// just-right-filter-stories.ts
// The Dashboard Filter in the stories of `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts`. A filter is for somebody else:
// whoever reads the published page. So each story ends there, and what the reader sees is counted from the rows as they ship.
//
//   FILTER_JOURNEYS      several filters on an empty canvas, published; the reader picks in each, clears them, and the widgets follow.
//                        Together they have the reader use each thing a filter can ask for, and every control of the bar, once
//   FILTER_CODE_JOURNEY  a mistake in the code of the filters: told, the filters stay, corrected
//   twoSidesOfFilters    the dialog and the code are two sides of one list: nothing that was done on one of them is lost
//
// One filter at a time, with each of its settings, is looked at in the states (`just-right-filters-helper.ts`).
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Locator, type Page } from '@playwright/test';
import { addDashboardFilters, closeFilters, openFilters } from './dashboard-filters-helper';
import { reloadDashboard, setParam } from './dashboard-demos/published-dashboard-checks';
import { frozenRows } from './dashboard-demos/canvas-mechanics-helper';
import {
  addAggregation, addTableToCanvas, conditionColumns, editorLines, enterTextIntoEditor, getLastWidgetId, pickOption, waitForAnswer,
} from './explore-data-test-helper';
import { savedCanvas, showSettings } from './just-right-helper';
import { amountPerChannel, looksLike, type Step, type Story } from './just-right-stories';
import { setValueFormat } from './widget-settings-helper';

const ORDERS = 'dash_demo.orders', TICKETS = 'dash_demo.support_tickets';
type Row = Record<string, string>;

/** The bar of the published page, and the one number on it. */
const bar = (page: Page): Locator => page.locator('#publishedDashboard rb-parameters');
const number = (page: Page): Locator => page.locator('[id^="widgetValue-"]');

const dollars = (rows: Row[]): string => `$${Math.round(rows.reduce((sum, row) => sum + Number(row.total_amount), 0)).toLocaleString('en-US')}`;
const howMany = (rows: Row[]): string => rows.length.toLocaleString('en-US');

/** What a reader does in one filter, and the rows that are left then, of those the filters before it have left. */
interface Pick { what: string; id: string; value: string | string[]; keeps: (row: Row) => boolean }

/** The reader picks in one filter after the other, each with Apply, and the number is that of the rows all of them leave. */
async function picksOneAfterTheOther(page: Page, step: Step, rows: Row[], picks: Pick[], says: (rows: Row[]) => string): Promise<void> {
  let left = rows;
  for (const { what, id, value, keeps } of picks) {
    await step(`the reader ${what}`, async () => {
      const all = left.length;
      left = left.filter(keeps);
      expect(left.length, 'this filter leaves some of the rows, and not all of them').toBeGreaterThan(0);
      expect(left.length, 'this filter leaves some of the rows, and not all of them').toBeLessThan(all);
      await setParam(bar(page), { id }, value);
      await reloadDashboard(bar(page));
      await expect(number(page), what).toContainText(says(left), { timeout: 30_000 });
    });
  }
}

/** The names a chart on the published page has on its axis. */
const channelsDrawn = (page: Page): Promise<string[]> => page.locator('[id^="widgetChart-"]').evaluate((box) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = ((box.getRootNode() as ShadowRoot).host as any).getChartInstance()?.data;
  return ((data?.labels ?? []) as string[]).map(String);
});

const lastYear = (rows: Row[]): string => String(Number(rows.map((row) => row.order_ts).sort().pop()!.slice(0, 4)) - 1);

async function totalInDollars(page: Page): Promise<void> {
  await addTableToCanvas(page, ORDERS);
  await addAggregation(page, 0, 'SUM', 'total_amount');
  await waitForAnswer(page);
  await setValueFormat(page, { currency: 'USD' });
}

// ── Journeys ────────────────────────────────────────────────────────────────

export const FILTER_JOURNEYS: Story[] = [
  {
    title: 'Filters over the sales: the reader picks a channel, some states and a year, clears them, and the whole page follows',
    build: async (page, step) => {
      await step('the total in dollars, and the amount per channel', async () => {
        await totalInDollars(page);
        await amountPerChannel(page);
        await waitForAnswer(page);
      });
      await step('a list, one of several, and a period: both widgets follow each of them by themselves', async () => {
        await addDashboardFilters(page, [
          { label: 'Channel', id: 'channel', column: `${ORDERS}.channel` },
          { label: 'Status', id: 'status', column: `${ORDERS}.status`, pick: 'several' },
          { label: 'Ordered', id: 'ordered_from', column: `${ORDERS}.order_ts`, startsWith: '' },
        ]);
      });
    },
    reads: ['Total amount', '$66,080,882', 'Total amount by channel', 'Channel', 'Status', 'Ordered'],
    reader: async (page, step) => {
      const orders = frozenRows('orders');
      const year = lastYear(orders);
      await expect(bar(page).locator('#ordered_from_preset'), 'it opens with all days').toHaveValue('all_days');
      await picksOneAfterTheOther(page, step, orders, [
        { what: 'picks the channel web', id: 'channel', value: 'web', keeps: (row) => row.channel === 'web' },
        { what: 'ticks returned and cancelled', id: 'status', value: ['returned', 'cancelled'], keeps: (row) => row.status === 'returned' || row.status === 'cancelled' },
        { what: 'picks last year', id: 'ordered_from_preset', value: 'last_year', keeps: (row) => row.order_ts.startsWith(year) },
      ], dollars);
      await step('the chart has followed too, and the two days say which year it is', async () => {
        await expect.poll(() => channelsDrawn(page), { timeout: 30_000 }).toEqual(['web']);
        await expect(bar(page).locator('#ordered_from')).toHaveValue(`${year}-01-01`);
        await expect(bar(page).locator('#ordered_to')).toHaveValue(`${year}-12-31`);
      });
      await step('the reader clears them one by one: each time there is more, and at last everything', async () => {
        for (const [id, value, rows] of [
          ['ordered_from_preset', 'all_days', orders.filter((row) => row.channel === 'web' && row.status !== 'completed')],
          ['channel', '', orders.filter((row) => row.status !== 'completed')],
          ['status', [], orders],
        ] as Array<[string, string | string[], Row[]]>) {
          await setParam(bar(page), { id }, value);
          await reloadDashboard(bar(page));
          await expect(number(page), `${id} is cleared`).toContainText(dollars(rows), { timeout: 30_000 });
        }
        await expect.poll(async () => (await channelsDrawn(page)).length, { timeout: 30_000 }).toBe(4);
      });
    },
  },
  {
    title: 'Filters over the help desk: buttons, a number, a text, a moment, a day and a box to tick, and Reset brings back how it opened',
    build: async (page, step) => {
      await step('how many tickets there are', async () => {
        await addTableToCanvas(page, TICKETS);
        await addAggregation(page, 0, 'COUNT', '*');
        await waitForAnswer(page);
      });
      await step('six filters, each with another box in the bar', () => addDashboardFilters(page, [
        { label: 'Priority', id: 'priority', column: `${TICKETS}.priority`, pick: 'buttons' },
        { label: 'Hours promised', id: 'hours', column: `${TICKETS}.sla_hours`, asks: 'number' },
        { label: 'About', id: 'about', column: `${TICKETS}.category`, asks: 'text' },
        { label: 'Opened since', id: 'opened_since', column: `${TICKETS}.opened_ts`, asks: 'moment' },
        { label: 'Solved since', id: 'solved_since', column: `${TICKETS}.resolved_ts`, asks: 'day' },
        { label: 'Answered too late', id: 'too_late', column: `${TICKETS}.sla_breached`, asks: 'yesno' },
      ], async () => {
        // A period that becomes one day or one moment has let go of the widget, and offers it again.
        for (const id of ['opened_since', 'solved_since']) {
          await open(page, id);
          await page.locator(`#btnFilterMore-${id}`).click();
        }
      }));
      await step('and the tickets solved since that day, not on that very day', async () => {
        await showSettings(page, await getLastWidgetId(page));
        const conditions = await conditionColumns(page);
        expect(conditions.slice().sort(), 'the widget follows all six').toEqual(['category', 'opened_ts', 'priority', 'resolved_ts', 'sla_breached', 'sla_hours']);
        await pickOption(page.locator(`#selectFilterOp-${conditions.indexOf('resolved_ts')}`), 'greater_or_equal');
        await waitForAnswer(page);
      });
    },
    reads: ['Number of support tickets', 'Priority', 'Hours promised', 'About', 'Opened since', 'Solved since', 'Answered too late'],
    reader: async (page, step) => {
      const inTime = frozenRows('support_tickets').filter((row) => row.sla_breached === 'false');
      const tooLate = frozenRows('support_tickets').filter((row) => row.sla_breached === 'true');
      const half = (rows: Row[], column: string) => rows.map((row) => row[column]).filter(Boolean).sort()[Math.floor(rows.length / 2)];
      const moment = half(tooLate, 'opened_ts').slice(0, 16).replace(' ', 'T');
      const day = half(tooLate, 'resolved_ts').slice(0, 10);
      await step('it opens with the tickets that were answered in time: the box is not ticked', () =>
        expect(number(page)).toContainText(howMany(inTime), { timeout: 30_000 }));
      await step('the reader ticks the box: those that were not', async () => {
        await setParam(bar(page), { id: 'too_late' }, true);
        await reloadDashboard(bar(page));
        await expect(number(page)).toContainText(howMany(tooLate), { timeout: 30_000 });
      });
      await picksOneAfterTheOther(page, step, tooLate, [
        { what: `types the moment ${moment}`, id: 'opened_since', value: moment, keeps: (row) => row.opened_ts.replace(' ', 'T') >= moment },
        { what: `types the day ${day}`, id: 'solved_since', value: day, keeps: (row) => row.resolved_ts !== '' && row.resolved_ts.slice(0, 10) >= day },
        { what: 'types 24 hours', id: 'hours', value: '24', keeps: (row) => row.sla_hours === '24' },
        { what: 'types what it was about', id: 'about', value: 'billing', keeps: (row) => row.category === 'billing' },
      ], howMany);
      await step('Reset: every filter as the page opened, and its number again', async () => {
        await bar(page).locator('#btnResetDashboard').click();
        await expect(number(page)).toContainText(howMany(inTime), { timeout: 30_000 });
        await expect(bar(page).locator('#too_late')).not.toBeChecked();
        for (const id of ['hours', 'about', 'opened_since', 'solved_since']) await expect(bar(page).locator(`#${id}`)).toHaveValue('');
      });
      await picksOneAfterTheOther(page, step, inTime, [
        { what: 'picks the button "urgent"', id: 'priority', value: 'urgent', keeps: (row) => row.priority === 'urgent' },
      ], howMany);
    },
  },
];

/** A page that means nothing without one filter: the reader is told which one, fills it in, and sees. */
export const NEEDED_FILTER_JOURNEY: Story = {
  title: 'A filter that has to be filled in: the page says which one, and has its numbers once it is',
  build: async (page, step) => {
    await step('how many tickets one customer has: nobody is meant to see those of all of them', async () => {
      await addTableToCanvas(page, TICKETS);
      await addAggregation(page, 0, 'COUNT', '*');
      await waitForAnswer(page);
      await addDashboardFilters(page, [{ label: 'Customer number', id: 'customer_number', column: `${TICKETS}.customer_id`, asks: 'number', required: true }], async () => {
        await expect(page.locator('#filterSettings')).toContainText('Readers have to fill it in before they see anything.');
      });
    });
  },
  reads: ['Customer number is required.'],
  reader: async (page, step) => {
    const all = frozenRows('support_tickets');
    await step('no number is shown that could be taken for an answer', () => expect(number(page)).not.toContainText(howMany(all)));
    await picksOneAfterTheOther(page, step, all, [
      { what: 'types the number of a customer', id: 'customer_number', value: '1017', keeps: (row) => row.customer_id === '1017' },
    ], howMany);
    await step('and is not told any more', () => expect(bar(page).locator('#customer_number_errors')).toHaveCount(0));
  },
};

// ── The code of the filters ─────────────────────────────────────────────────

const code = async (page: Page): Promise<string> => (await editorLines(page, 'filterDslEditorInput')).join('\n');
const said = (page: Page): Locator => page.locator('#filterDslProblems');

async function writeCode(page: Page, text: string): Promise<void> {
  await page.locator('#filterDslEditorInput').click();
  await page.keyboard.press('Control+a');
  await enterTextIntoEditor(page, text);
}

/** Opens the code in the dialog that is open, and gives it once it is written. */
async function openCode(page: Page): Promise<string> {
  await page.locator('#btnFilterDslToggle').click();
  await expect.poll(() => code(page), { message: 'the filters as code', timeout: 15_000 }).toContain('reportParameters');
  return code(page);
}

/** What stands in the bar on the canvas: each filter's label and its box. */
const barOnCanvas = (page: Page): Promise<string[]> => page.locator('#parameterBarContainer rb-parameters').evaluate((host) =>
  Array.from(host.shadowRoot!.querySelectorAll('.form-group')).map((one) =>
    [one.querySelector('label')?.textContent?.trim(), ...Array.from(one.querySelectorAll('input, select, button')).map((box) => `${box.tagName} ${box.id}`)].join(' ')));

export const FILTER_CODE_JOURNEY: Story = {
  title: 'The code of the filters: a mistake is told, the filters stay as they were, and it is corrected',
  build: async (page, step) => {
    let widget = '', looks = '', right = '';
    let filters: string[] = [];
    await step('the total with a filter for the channel, and its code', async () => {
      await totalInDollars(page);
      widget = await getLastWidgetId(page);
      await addDashboardFilters(page, [{ label: 'Channel', id: 'channel', column: `${ORDERS}.channel` }]);
      await waitForAnswer(page);
      filters = await barOnCanvas(page);
      looks = await looksLike(page, widget);
      await openFilters(page);
      right = await openCode(page);
      await expect(said(page), 'the code of the dialog has nothing wrong in it').toBeHidden();
    });
    const wrong = () => right.replace("control 'select'", "control 'selekt'");
    await step('types a mistake: it is told beside its line, and the filter and the widget stay as they were', async () => {
      await writeCode(page, wrong());
      await expect(said(page)).toContainText("Line 5: control does not take 'selekt'. Did you mean 'select'?");
      await expect(said(page)).toContainText('Until this is right, the filters stay as they were.');
      expect(await barOnCanvas(page), 'the bar').toEqual(filters);
      expect(await looksLike(page, widget), 'the widget').toBe(looks);
    });
    await step('Done stays where the mistake is, with the text as it was typed', async () => {
      await page.locator('#btnDoneFilters').click();
      await expect(said(page)).toContainText('selekt');
      await expect(page.locator('#dlgFilterBarConfig')).toBeVisible();
      expect(await code(page)).toBe(wrong());
    });
    await step('corrects it, to buttons: nothing is told any more, and the bar has them', async () => {
      await writeCode(page, right.replace("control 'select'", "control 'radio'"));
      await expect(said(page)).toBeHidden();
      await closeFilters(page);
      await expect.poll(() => barOnCanvas(page), { timeout: 15_000 }).not.toEqual(filters);
      await expect(page.locator('#parameterBarContainer rb-parameters').locator('#channel_rb_web')).toBeVisible();
    });
  },
  reads: ['Total amount', '$66,080,882', 'Channel', 'Marketplace', 'Web'],
  reader: (page, step) => picksOneAfterTheOther(page, step, frozenRows('orders'), [
    { what: 'picks the button "web"', id: 'channel', value: 'web', keeps: (row) => row.channel === 'web' },
  ], dollars),
};

// ── The dialog and the code ─────────────────────────────────────────────────

const inAnyOrder = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean).sort();

/** From the dialog to the code, a change there, back to the dialog, a change there, and the code again. */
export async function twoSidesOfFilters(page: Page, step: Step): Promise<void> {
  let widget = '', asCode = '';
  const filters = async () => (await savedCanvas(page)).parametersConfig!;
  const conditions = async () => JSON.stringify(((await savedCanvas(page)).widgets?.find((w) => w.id === widget) as unknown as { dataSource: { visualQuery: { filters: unknown } } }).dataSource.visualQuery.filters);
  const follows = { channel: '"${channel}"', ordered_from: '"${ordered_from}"' };
  const isFollowed = async () => { for (const one of Object.values(follows)) await expect.poll(conditions, { timeout: 15_000 }).toContain(one); };

  await step('two filters by clicks, and a chart that follows them', async () => {
    await amountPerChannel(page);
    await waitForAnswer(page);
    widget = await getLastWidgetId(page);
    await addDashboardFilters(page, [
      { label: 'Channel', id: 'channel', column: `${ORDERS}.channel` },
      { label: 'Ordered', id: 'ordered_from', column: `${ORDERS}.order_ts`, startsWith: 'last_90_days' },
    ]);
    await isFollowed();
  });
  await step('the code says both of them', async () => {
    await openFilters(page);
    asCode = await openCode(page);
    for (const words of ["parameter('channel')", "label 'Channel'", "parameter('ordered_from')", "control 'dateRange'", "{dataToday:minus 89 days}", "parameter('ordered_to')"]) expect(asCode).toContain(words);
  });
  await step('in code: other words for one of them, and a third one', async () => {
    await writeCode(page, asCode.replace("label 'Channel'", "label 'Sold through'")
      .replace(/\}\s*$/, "  parameter('paid') {\n    label 'How it ended'\n    type 'string'\n    control 'multiselect'\n    choices 'SELECT DISTINCT \"status\" FROM \"dash_demo\".\"orders\" WHERE \"status\" IS NOT NULL ORDER BY \"status\"'\n  }\n}"));
    await expect(said(page)).toBeHidden();
    await expect(page.locator('[id^="filterRow-"]')).toHaveCount(3);
  });
  await step('the dialog has them, and the chart still follows the first two', async () => {
    await expect(page.locator('#filterRow-channel')).toContainText('Sold through');
    await expect(page.locator('#filterRow-paid')).toContainText('How it ended');
    await expect(page.locator('#filterRow-paid'), 'the choices of the third one are found again as those of a column').toContainText('orders.status');
    await isFollowed();
    expect((await filters()).columns?.channel, 'which column it is about').toEqual({ table: ORDERS, column: 'channel' });
  });
  let last = '';
  await step('code that is wrong is still there after it was folded away, and the dialog goes on with what was right', async () => {
    last = await code(page);
    await writeCode(page, last.replace('type', 'tpye'));
    await expect(said(page)).toContainText('tpye');
    await page.locator('#btnFilterDslToggle').click();
    await expect(page.locator('#filterDslEditorContainer')).toHaveCount(0);
    await expect(page.locator('#filterRow-channel')).toContainText('Sold through');
    await page.locator('#btnFilterDslToggle').click();
    await expect(said(page)).toContainText('tpye');
    expect(await code(page), 'the text as it was typed').toBe(last.replace('type', 'tpye'));
    await writeCode(page, last);
    await expect(said(page)).toBeHidden();
  });
  await step('by clicks: buttons for the channel, and another start for the period', async () => {
    await open(page, 'channel');
    await page.locator('#btnParamPick-channel-radio').click();
    await open(page, 'ordered_from');
    await pickOption(page.locator('#inputParamDefault-ordered_from'), 'last_year');
  });
  await step('the code follows, and has lost nothing', async () => {
    const wanted = last.replace("control 'select'", "control 'radio'")
      .replace('{dataToday:minus 89 days}', '{dataToday:minus 1 year, startOf year}').replace("defaultValue '{dataToday}'", "defaultValue '{dataToday:minus 1 year, endOf year}'");
    // The dialog may say the words of a filter in another order.
    await expect.poll(async () => inAnyOrder(await code(page)), { timeout: 15_000 }).toEqual(inAnyOrder(wanted));
    await closeFilters(page);
    await isFollowed();
    expect((await filters()).parameters.map((p) => p.id)).toEqual(['channel', 'ordered_from', 'ordered_to', 'paid']);
  });
}

/** Opens a filter in the dialog, unless it is open. */
async function open(page: Page, id: string): Promise<void> {
  const line = page.locator(`#btnOpenFilter-${id}`);
  if ((await line.getAttribute('aria-expanded')) !== 'true') await line.click();
  await expect(page.locator(`#filterSettings-${id}`)).toBeVisible();
}
