// Fast checks of what Athena reads about a canvas with each line (canvasAbout, the "looking at" block of a canvas page): made-up canvases,
// no app, no server, no browser.
import { canvasAbout, queryTookMs, type CanvasView } from '@/lib/explore-data/canvas-door';

const sql = { mode: 'sql' as const };
const orders = { mode: 'visual' as const, visualQuery: { table: 'orders', tableSchema: 'public', filters: [], summarize: [], groupBy: [], sort: [] } };
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ month: `2024-${String(i + 1).padStart(2, '0')}`, revenue: 1000 + i }));

const canvas = (more: Partial<CanvasView> = {}): CanvasView => ({
  id: 'c1', name: 'Sales overview', connectionId: 'northwind', selectedWidgetId: null,
  widgets: [
    { id: 'w2', type: 'tabulator', gridPosition: { x: 0, y: 4 }, dataSource: sql },
    { id: 'w1', type: 'chart', gridPosition: { x: 0, y: 0 }, displayConfig: { widgetTitle: ' Revenue by month ' }, dataSource: orders },
    { id: 'w3', type: 'value', gridPosition: { x: 6, y: 0 }, dataSource: sql },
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

describe("WHAT ATHENA IS TOLD — the canvas on the screen", () => {
  it('names the canvas, then each widget top to bottom with what it shows now', () => {
    expect(canvasAbout(canvas()).split('\n')).toEqual([
      'The canvas: "Sales overview" (id c1), connection northwind, 4 widgets',
      'The widgets, top to bottom, and what each shows now:',
      '- w1 (chart "Revenue by month", table public.orders): 12 rows',
      '- w3 (value, its own SQL): loading',
      '- w2 (tabulator, its own SQL): error: ERROR: column "custid" does not exist',
      '- w4 (text)',
    ]);
  });

  it('the selected widget is named, and no value of the data is said, its own neither', () => {
    const text = canvasAbout(canvas({ selectedWidgetId: 'w1' }));
    expect(text.split('\n').slice(-1)[0]).toBe('The selected widget: w1 (chart "Revenue by month", table public.orders)');
    for (const value of ['2024-01', '1000', '1011', 'month | revenue']) expect(text).not.toContain(value);
    expect(canvasAbout(canvas({ selectedWidgetId: 'w3' }))).toMatch(/The selected widget: w3 \(value, its own SQL\)$/);
    expect(canvasAbout(canvas({ selectedWidgetId: 'w2' }))).toMatch(/The selected widget: w2 \(tabulator, its own SQL\)$/);
    expect(canvasAbout(canvas())).toContain('- w2 (tabulator, its own SQL)'); // the widget as it is: its error, no rows
  });

  it('the filters are said set or not, never with their values', () => {
    const text = canvasAbout(canvas({
      filters: [{ id: 'country', defaultValue: 'Germany' }, { id: 'year', defaultValue: 2024 }, { id: 'city' }, { id: 'region', defaultValue: 'EU' }],
      filterValues: { country: 'Germany', year: '', city: 'Berlin', region: 'Americas' },
    }));
    expect(text.split('\n')[1]).toBe('Filters (their values are not said): country at its saved default; year empty; city set on screen; region changed on screen (not its saved default)');
    for (const value of ['Germany', 'Berlin', 'Americas', '2024 ', 'EU']) expect(text).not.toContain(value);
    expect(canvasAbout(canvas({ filters: [{ id: 'year', defaultValue: 2024 }], filterValues: { year: '2024' } }))).toContain('year at its saved default');
    expect(canvasAbout(canvas({ filterValues: { stray: 'x' } }))).not.toContain('Filters'); // only the canvas's own filters
  });

  it('web components that did not load are said', () => {
    const lines = canvasAbout(canvas({ componentsReady: false })).split('\n');
    expect(lines[1]).toBe('The DataPallas web components have not loaded (yet): the widgets show "Loading components..." instead of their data.');
    expect(canvasAbout(canvas({ componentsReady: true }))).not.toContain('web components');
    expect(canvasAbout(canvas({ widgets: [], componentsReady: false }))).toBe('The canvas: "Sales overview" (id c1), connection northwind, 0 widgets');
  });

  it('how long each answer took, as the browser timed it', () => {
    const text = canvasAbout(canvas({
      results: {
        w1: answered(rows(12), 40),
        w2: { result: null, error: 'Query failed', loading: false, ms: 2140 },
        w3: answered([{ total: 5 }], 12_600),
      },
    }));
    expect(line(text, 'w1')).toBe('- w1 (chart "Revenue by month", table public.orders): 12 rows in under 0.1 s');
    expect(line(text, 'w2')).toBe('- w2 (tabulator, its own SQL): error after 2.1 s: Query failed');
    expect(line(text, 'w3')).toBe('- w3 (value, its own SQL): 1 row in 13 s');
    // the store's clock: from the query sent (loading) to its answer; nothing when it was not loading or not timed
    expect(queryTookMs({ loading: true, startedAt: 1_000 }, 1_420)).toBe(420);
    expect(queryTookMs({ loading: false, startedAt: 1_000 }, 1_420)).toBeUndefined();
    expect(queryTookMs({ loading: true }, 1_420)).toBeUndefined();
    expect(queryTookMs(undefined)).toBeUndefined();
  });

  it('a widget that cannot be drawn says why, in the words the person reads on it', () => {
    /** The columns of a widget: `month` names its rows, the others are numbers. */
    const data = (...names: string[]) => ({
      columns: names.map((columnName) => ({ columnName, typeName: columnName === 'month' ? 'VARCHAR' : 'DOUBLE', isNullable: true })),
      shape: {
        dims: names.filter((name) => name === 'month').map((name) => ({ name, kind: 'category-low' as const })),
        measures: names.filter((name) => name !== 'month').map((name) => ({ name })),
      },
    });
    const text = canvasAbout(canvas({
      widgets: [
        { id: 'k1', type: 'value', displayConfig: { field: 'total_amount_sum' }, ...data('revenue'), dataSource: sql },
        { id: 'k2', type: 'value', displayConfig: { field: 'revenue' }, ...data('revenue'), dataSource: sql },
        { id: 'c1', type: 'chart', ...data('month', 'orders'), dataSource: sql,
          displayConfig: { dslConfig: { data: { labelField: 'month', datasets: [{ field: 'orders' }, { field: 'revenue' }] } } } },
        { id: 'g1', type: 'progress', displayConfig: { field: 'revenue' }, ...data('revenue'), dataSource: sql },
        { id: 'v1', type: 'value', ...data('month', 'orders'), dataSource: sql },
        { id: 'e1', type: 'value', displayConfig: { field: 'total' }, ...data('revenue'), dataSource: sql },
      ],
      results: {
        k1: answered([{ revenue: 1599136.32 }]),
        k2: answered([{ revenue: 1599136.32 }]),
        c1: answered([{ month: '2024-01', orders: 3 }]),
        g1: answered([{ revenue: 1599136.32 }]),
        v1: answered([{ month: '2024-01', orders: 3 }, { month: '2024-02', orders: 4 }]),
        e1: answered([]), // the widget says that there are no rows
      },
    }));
    expect(line(text, 'k1')).toBe('- k1 (value, its own SQL): 1 row; it draws nothing and says: "total_amount_sum" is not in the data any more. Pick another column in the panel on the right.');
    expect(line(text, 'k2')).toBe('- k2 (value, its own SQL): 1 row');
    expect(line(text, 'c1')).toContain('"revenue" is not in the data any more.');
    expect(line(text, 'g1')).toContain('it draws nothing and says: How much is 100%?');
    expect(line(text, 'v1')).toContain('it draws nothing and says: A value needs one number, not 2 rows.');
    expect(line(text, 'e1')).toBe('- e1 (value, its own SQL): 0 rows');
    for (const value of ['1599136', '2024-01']) expect(text).not.toContain(value);
  });

  it('says what is wrong with the HTML of a widget, in the server\'s words, and nothing of HTML that is drawn', () => {
    const asked = { html: '<p>', rows: [], filters: '' }, filled = { ...asked, text: '<p>', params: {}, said: { stands: 'new' as const } };
    const text = canvasAbout(canvas({
      widgets: ['h1', 'h2'].map((id) => ({ id, type: 'html', displayConfig: { html: '<p>' }, dataSource: sql })),
      results: { h1: answered([{ revenue: 1599136.32 }]), h2: answered([{ revenue: 1599136.32 }]) },
      htmlDrawings: {
        h1: { asked, isAsking: false, mistake: { line: 3, word: '', message: 'The rows have no column "revenu".' }, filled },
        h2: { asked, isAsking: false, mistake: null, filled },
      },
    }));
    expect(line(text, 'h1')).toBe('- h1 (html, its own SQL): 1 row; its HTML does not work: Line 3: The rows have no column "revenu".');
    expect(line(text, 'h2')).toBe('- h2 (html, its own SQL): 1 row');
  });

  it('the block never grows past 6000 characters', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ id: `widget-${i}`, type: 'chart', gridPosition: { x: 0, y: i }, displayConfig: { widgetTitle: 'A long title '.repeat(3) }, dataSource: sql }));
    expect(canvasAbout(canvas({ widgets: many })).length).toBeLessThanOrEqual(6001);
  });
});
