// Fast checks of what Athena reads about a canvas with each line (canvasAbout, the "looking at" block of a canvas page): made-up canvases,
// no app, no server, no browser. Named *.unit.ts so the sets (*.spec.ts) never pick it up; run it alone:
//   cd frend/reporting && E2E_SPEC='canvas-looking-at\.unit\.ts' npx playwright test --config e2e/playwright.config.ts
import { test, expect } from '@playwright/test';

import { canvasAbout, queryTookMs, type CanvasView } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/lib/explore-data/canvas-door';

const sql = { mode: 'sql' };
const orders = { mode: 'visual', visualQuery: { table: 'orders', tableSchema: 'public' } };
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ month: `2024-${String(i + 1).padStart(2, '0')}`, revenue: 1000 + i }));

const canvas = (more: Partial<CanvasView> = {}): CanvasView => ({
  id: 'c1', name: 'Sales overview', connectionId: 'northwind', selectedWidgetId: null,
  widgets: [
    { id: 'w2', type: 'tabulator', gridPosition: { x: 0, y: 4 }, dataSource: sql },
    { id: 'w1', type: 'chart', gridPosition: { x: 0, y: 0 }, displayConfig: { widgetTitle: ' Revenue by month ' }, dataSource: orders },
    { id: 'w3', type: 'number', gridPosition: { x: 6, y: 0 }, dataSource: sql },
    { id: 'w4', type: 'text', gridPosition: { x: 0, y: 8 }, dataSource: null },
  ],
  results: {
    w1: { result: { data: rows(12), totalRows: 12 }, error: null, loading: false },
    w2: { result: null, error: 'ERROR: column "custid"\n  does not exist', loading: false },
    w3: { result: null, error: null, loading: true },
  },
  ...more,
});
const line = (block: string, id: string) => block.split('\n').find((l) => l.startsWith(`- ${id} `)) ?? '';
const answered = (data: Record<string, unknown>[], ms?: number) => ({ result: { data, totalRows: data.length }, error: null, loading: false, ms });

test('names the canvas, then each widget top to bottom with what it shows now', () => {
  expect(canvasAbout(canvas()).split('\n')).toEqual([
    'The canvas: "Sales overview" (id c1), connection northwind, 4 widgets',
    'The widgets, top to bottom, and what each shows now:',
    '- w1 (chart "Revenue by month", table public.orders): 12 rows',
    '- w3 (number, sql data source): loading',
    '- w2 (tabulator, sql data source): error: ERROR: column "custid" does not exist',
    '- w4 (text)',
  ]);
});

test('the selected widget is named, and no value of the data is said, its own neither', () => {
  const text = canvasAbout(canvas({ selectedWidgetId: 'w1' }));
  expect(text.split('\n').at(-1)).toBe('The selected widget: w1 (chart "Revenue by month", table public.orders)');
  for (const value of ['2024-01', '1000', '1011', 'month | revenue']) expect(text).not.toContain(value);
  expect(canvasAbout(canvas({ selectedWidgetId: 'w3' }))).toMatch(/The selected widget: w3 \(number, sql data source\)$/);
  expect(canvasAbout(canvas({ selectedWidgetId: 'w2' }))).toMatch(/The selected widget: w2 \(tabulator, sql data source\)$/);
  expect(canvasAbout(canvas())).toContain('- w2 (tabulator, sql data source)'); // the widget as it is: its error, no rows
});

test('the filters are said set or not, never with their values', () => {
  const text = canvasAbout(canvas({
    filters: [{ id: 'country', defaultValue: 'Germany' }, { id: 'year', defaultValue: 2024 }, { id: 'city' }, { id: 'region', defaultValue: 'EU' }],
    filterValues: { country: 'Germany', year: '', city: 'Berlin', region: 'Americas' },
  }));
  expect(text.split('\n')[1]).toBe('Filters (their values are not said): country at its saved default; year empty; city set on screen; region changed on screen (not its saved default)');
  for (const value of ['Germany', 'Berlin', 'Americas', '2024 ', 'EU']) expect(text).not.toContain(value);
  expect(canvasAbout(canvas({ filters: [{ id: 'year', defaultValue: 2024 }], filterValues: { year: '2024' } }))).toContain('year at its saved default');
  expect(canvasAbout(canvas({ filterValues: { stray: 'x' } }))).not.toContain('Filters'); // only the canvas's own filters
});

test('web components that did not load are said', () => {
  const lines = canvasAbout(canvas({ componentsReady: false })).split('\n');
  expect(lines[1]).toBe('The DataPallas web components have not loaded (yet): the widgets show "Loading components..." instead of their data.');
  expect(canvasAbout(canvas({ componentsReady: true }))).not.toContain('web components');
  expect(canvasAbout(canvas({ widgets: [], componentsReady: false }))).toBe('The canvas: "Sales overview" (id c1), connection northwind, 0 widgets');
});

test('how long each answer took, as the browser timed it', () => {
  const text = canvasAbout(canvas({
    results: {
      w1: answered(rows(12), 40),
      w2: { result: null, error: 'Query failed', loading: false, ms: 2140 },
      w3: answered([{ total: 5 }], 12_600),
    },
  }));
  expect(line(text, 'w1')).toBe('- w1 (chart "Revenue by month", table public.orders): 12 rows in under 0.1 s');
  expect(line(text, 'w2')).toBe('- w2 (tabulator, sql data source): error after 2.1 s: Query failed');
  expect(line(text, 'w3')).toBe('- w3 (number, sql data source): 1 row in 13 s');
  // the store's clock: from the query sent (loading) to its answer; nothing when it was not loading or not timed
  expect(queryTookMs({ loading: true, startedAt: 1_000 }, 1_420)).toBe(420);
  expect(queryTookMs({ loading: false, startedAt: 1_000 }, 1_420)).toBeUndefined();
  expect(queryTookMs({ loading: true }, 1_420)).toBeUndefined();
  expect(queryTookMs(undefined)).toBeUndefined();
});

test('a widget set to show a column its result does not have says so, by the names only', () => {
  const missing = (cols: string) => `; set to show ${cols}, which its result does not have (the widget shows another column or leaves it out)`;
  const text = canvasAbout(canvas({
    widgets: [
      { id: 'k1', type: 'number', gridPosition: { x: 0, y: 0 }, displayConfig: { numberField: 'total_amount_sum' }, dataSource: sql },
      { id: 'k2', type: 'number', gridPosition: { x: 0, y: 1 }, displayConfig: { numberField: 'revenue' }, dataSource: sql },
      { id: 'c1', type: 'chart', gridPosition: { x: 0, y: 2 }, dataSource: sql,
        displayConfig: { dslConfig: { data: { labelField: 'month', datasets: [{ field: 'orders' }, { field: 'revenue' }] } } } },
      { id: 't1', type: 'trend', gridPosition: { x: 0, y: 3 }, displayConfig: { dateField: 'day', valueField: 'amount' }, dataSource: sql },
      { id: 'p1', type: 'pivot', gridPosition: { x: 0, y: 4 }, displayConfig: { dslConfig: { rows: ['region'], cols: ['year'], values: ['sales'] } }, dataSource: sql },
      { id: 'e1', type: 'number', gridPosition: { x: 0, y: 5 }, displayConfig: { numberField: 'total' }, dataSource: sql },
      { id: 'g1', type: 'tabulator', gridPosition: { x: 0, y: 6 }, displayConfig: { numberField: 'nothing' }, dataSource: sql },
    ],
    results: {
      k1: answered([{ revenue: 1599136.32 }]),
      k2: answered([{ revenue: 1599136.32 }]),
      c1: answered([{ month: '2024-01', orders: 3 }]),
      t1: answered([{ day: '2024-01-01', amount: 9 }]),
      p1: answered([{ region: 'EU', sales: 1 }]),
      e1: answered([]), // no row: its columns are not known, nothing is said of them
      g1: answered([{ a: 1 }]), // a table shows the columns that come
    },
  }));
  expect(line(text, 'k1')).toBe(`- k1 (number, sql data source): 1 row${missing('total_amount_sum')}`);
  expect(line(text, 'k2')).toBe('- k2 (number, sql data source): 1 row');
  expect(line(text, 'c1')).toBe(`- c1 (chart, sql data source): 1 row${missing('revenue')}`);
  expect(line(text, 't1')).toBe('- t1 (trend, sql data source): 1 row');
  expect(line(text, 'p1')).toBe(`- p1 (pivot, sql data source): 1 row${missing('year')}`);
  expect(line(text, 'e1')).toBe('- e1 (number, sql data source): 0 rows');
  expect(line(text, 'g1')).toBe('- g1 (tabulator, sql data source): 1 row');
  for (const value of ['1599136', '2024-01', 'EU']) expect(text).not.toContain(value);
});

test('the block never grows past 6000 characters', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: `widget-${i}`, type: 'chart', gridPosition: { x: 0, y: i }, displayConfig: { widgetTitle: 'A long title '.repeat(3) }, dataSource: sql }));
  expect(canvasAbout(canvas({ widgets: many })).length).toBeLessThanOrEqual(6001);
});
