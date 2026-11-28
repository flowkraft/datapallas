// Fast checks of what Athena reads about a canvas with each line (canvasAbout, the "looking at" block of a canvas page): made-up canvases,
// no app, no server, no browser. Named *.unit.ts so the sets (*.spec.ts) never pick it up; run it alone:
//   cd frend/reporting && E2E_SPEC='canvas-looking-at\.unit\.ts' npx playwright test --config e2e/playwright.config.ts
import { test, expect } from '@playwright/test';

import { canvasAbout, type CanvasView } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/lib/explore-data/canvas-door';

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
    w1: { result: { data: rows(12), rowCount: 12 }, error: null, loading: false },
    w2: { result: null, error: 'ERROR: column "custid"\n  does not exist', loading: false },
    w3: { result: null, error: null, loading: true },
  },
  ...more,
});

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

test('the selected widget comes with its first rows, cut to ten', () => {
  const lines = canvasAbout(canvas({ selectedWidgetId: 'w1' })).split('\n');
  const at = lines.indexOf('The selected widget: w1 (chart "Revenue by month", table public.orders)');
  expect(at).toBeGreaterThan(0);
  expect(lines.slice(at + 1, at + 4)).toEqual(['Its first 10 of 12 rows:', 'month | revenue', '2024-01 | 1000']);
  expect(lines.length).toBe(at + 1 + 2 + 10);
});

test('a few rows are all shown; a widget that is loading or failed shows no rows', () => {
  const few = canvas({ selectedWidgetId: 'w1', results: { w1: { result: { data: rows(2), rowCount: 2 }, error: null, loading: false } } });
  expect(canvasAbout(few)).toContain('Its 2 rows:\nmonth | revenue\n2024-01 | 1000\n2024-02 | 1001');
  expect(canvasAbout(few)).toContain('- w2 (tabulator, sql data source)\n'); // no answer yet: nothing said about it
  expect(canvasAbout(canvas({ selectedWidgetId: 'w3' }))).toMatch(/The selected widget: w3 \(number, sql data source\)$/);
  expect(canvasAbout(canvas({ selectedWidgetId: 'w2' }))).toMatch(/The selected widget: w2 \(tabulator, sql data source\)$/);
});

test('wide rows and long cells are cut short', () => {
  const wide = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`c${i}`, i === 0 ? 'x'.repeat(60) : { n: i }]));
  const text = canvasAbout(canvas({ selectedWidgetId: 'w1', results: { w1: { result: { data: [wide] }, error: null, loading: false } } }));
  expect(text).toContain('Its 1 row, the first 12 of 15 columns:');
  expect(text).toContain(`${'x'.repeat(40)}… | {"n":1} | {"n":2}`);
});

test('filter values set, and web components that did not load, are said', () => {
  const text = canvasAbout(canvas({ filterValues: { country: 'Germany', year: '', city: 'Berlin' }, componentsReady: false }));
  const lines = text.split('\n');
  expect(lines[1]).toBe('The DataPallas web components have not loaded (yet): the widgets show "Loading components..." instead of their data.');
  expect(lines[2]).toBe('Filter values: country = Germany; city = Berlin');
  expect(canvasAbout(canvas({ componentsReady: true }))).not.toContain('web components');
  expect(canvasAbout(canvas({ widgets: [], componentsReady: false }))).toBe('The canvas: "Sales overview" (id c1), connection northwind, 0 widgets');
});

test('the block never grows past 6000 characters', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: `widget-${i}`, type: 'chart', gridPosition: { x: 0, y: i }, displayConfig: { widgetTitle: 'A long title '.repeat(3) }, dataSource: sql }));
  expect(canvasAbout(canvas({ widgets: many })).length).toBeLessThanOrEqual(6001);
});
