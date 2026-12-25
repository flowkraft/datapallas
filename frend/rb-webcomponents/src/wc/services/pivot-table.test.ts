// What stands in a pivot's table: its values, how they are written, which totals are true, and its words when there is too much.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/wc/services/pivot-table.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { pivotTableHTML, pivotTableOf, pivotTableTSV, spanSize, type PivotTableAsk, type TableRenderOptions } from './pivot-table.ts';

const draw = (ask: PivotTableAsk, options: TableRenderOptions = {}) => pivotTableHTML(pivotTableOf(ask), options);
const textOf = (html: string) => html.replace(/<[^>]*>/g, '');
/** Every line of a drawn table, cell by cell. */
const linesOf = (html: string): string[][] => [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, line]) => [...line.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, cell]) => textOf(cell)));

/** Orders by channel and status, as a question grouped by both answers: one row per pair. */
const answer = [
  { channel: 'web', status: 'completed', total_amount_sum: 300.5, order_id_count: 3, total_amount_avg: 100.17 },
  { channel: 'web', status: 'returned', total_amount_sum: 40, order_id_count: 1, total_amount_avg: 40 },
  { channel: 'store', status: 'completed', total_amount_sum: 500, order_id_count: 2, total_amount_avg: 250 },
];
const byBoth = { data: answer, rows: ['channel'], cols: ['status'] };

describe('one value', () => {
  test('says what it is, what the columns are, and writes money as money', () => {
    assert.deepEqual(linesOf(draw({ ...byBoth, values: ['total_amount_sum'], currency: 'EUR' })), [
      ['Total amount', 'Status', 'Totals'],
      ['Channel', 'Completed', 'Returned'],
      ['Store', '€500.00', '', '€500.00'],
      ['Web', '€300.50', '€40.00', '€340.50'],
      ['Totals', '€800.50', '€40.00', '€840.50'],
    ]);
  });

  test('without columns stands beside the names, with one total under it', () => {
    const data = [{ channel: 'web', orders: 3 }, { channel: 'store', orders: 2 }];
    assert.deepEqual(linesOf(draw({ data, rows: ['channel'], values: ['orders'] })), [['Channel', 'Orders'], ['Store', '2'], ['Web', '3'], ['Totals', '5']]);
  });

  test('without rows stands on a line of its own', () => {
    const data = [{ channel: 'web', orders: 3 }, { channel: 'store', orders: 2 }];
    assert.deepEqual(linesOf(draw({ data, cols: ['channel'], values: ['orders'] })), [['', 'Channel', 'Totals'], ['Store', 'Web'], ['Orders', '2', '3', '5']]);
  });

  test('keeps the title and the format somebody gave it', () => {
    const lines = linesOf(draw({ ...byBoth, values: ['total_amount_sum'],
      columnTitles: { total_amount_sum: 'Revenue', status: 'State' }, columnFormats: { total_amount_sum: { format: 'number', decimals: 0 } } }));
    assert.deepEqual(lines.slice(0, 1).concat(lines.slice(3, 4)), [['Revenue', 'State', 'Totals'], ['Web', '301', '40', '341']]);
  });

  test('writes all its cells alike: with one fraction every one has decimals, and whole ones have none', () => {
    const cells = (values: number[]) => linesOf(draw({ data: values.map((n, i) => ({ name: `n${i}`, hours: n })), rows: ['name'], values: ['hours'] })).slice(1, -1).map(([, n]) => n);
    assert.deepEqual(cells([450, 133.33]), ['450.00', '133.33']);
    assert.deepEqual(cells([900, 1400]), ['900', '1,400']);
    assert.deepEqual(cells([0, 1]), ['0', '1'], 'and is no yes and no');
  });
});

describe('several values', () => {
  test('stand side by side under each name, and only what adds up has a total', () => {
    assert.deepEqual(linesOf(draw({ ...byBoth, values: ['order_id_count', 'total_amount_avg'] })), [
      ['', 'Status', 'Totals'],
      ['Completed', 'Returned'],
      ['Channel', 'Order count', 'Average total amount', 'Order count', 'Average total amount', 'Order count'],
      ['Store', '2', '250.00', '', '', '2'],
      ['Web', '3', '100.17', '1', '40.00', '4'],
      ['Totals', '5', '', '1', '', '6'],
    ]);
  });

  test('stand under each other when nothing is in the rows', () => {
    const lines = linesOf(draw({ data: answer.slice(0, 2), cols: ['status'], values: ['order_id_count', 'total_amount_avg'] }));
    assert.deepEqual(lines.slice(2), [['Order count', '3', '1', '4'], ['Average total amount', '100.17', '40.00', '']]);
  });
});

describe('a number that does not add up', () => {
  test('is averaged, and has no total over answers that are averages already', () => {
    const html = draw({ ...byBoth, values: ['total_amount_avg'] });
    assert.ok(!html.includes('Totals'), html);
  });

  test('has the average of all rows as its total when the rows are there', () => {
    const data = [{ kind: 'a', price: 10 }, { kind: 'a', price: 20 }, { kind: 'b', price: 60 }];
    assert.deepEqual(linesOf(draw({ data, rows: ['kind'], values: ['price'] })), [['Kind', 'Average price'], ['a', '15.00'], ['b', '60.00'], ['Totals', '30.00']]);
  });

  test('is a key: how many different ones there are, never their average', () => {
    const data = [{ kind: 'a', customer_id: 10 }, { kind: 'a', customer_id: 10 }, { kind: 'b', customer_id: 10 }, { kind: 'b', customer_id: 12 }];
    assert.deepEqual(linesOf(draw({ data, rows: ['kind'], values: ['customer_id'] })), [['Kind', 'Distinct customer count'], ['a', '1'], ['b', '2'], ['Totals', '2']]);
  });

  test('is called as a query that summarized it calls it', () => {
    const data = [{ kind: 'a', total_amount: 10, customer: 'x' }, { kind: 'a', total_amount: 20, customer: 'x' }];
    const titled = (aggregation: string, field: string) => linesOf(draw({ data, rows: ['kind'], values: [field], aggregation }))[0][1];
    assert.equal(titled('minimum', 'total_amount'), 'Minimum total amount');
    assert.equal(titled('minimum', 'total_amount_min'), 'Minimum total amount', 'the query says it already');
    assert.equal(titled('countUnique', 'customer'), 'Distinct customer count');
  });

  test('has no digits its parts did not have', () => {
    const data = [{ kind: 'a', weight: 0.1 }, { kind: 'a', weight: 0.2 }];
    const lines = linesOf(draw({ data, rows: ['kind'], values: ['weight'], aggregation: 'sum', columnFormats: { weight: { format: 'raw' } } }));
    assert.deepEqual(lines[1], ['a', '0.3']);
  });

  test('is added up when somebody says so', () => {
    const data = [{ kind: 'a', price: 10 }, { kind: 'a', price: 20 }];
    assert.deepEqual(linesOf(draw({ data, rows: ['kind'], values: ['price'], aggregation: 'sum' })).pop(), ['Totals', '30.00']);
  });
});

describe('a cell', () => {
  test('without a row is empty and has no colour, in a heatmap too', () => {
    const html = draw({ ...byBoth, values: ['total_amount_sum'] }, { heatmapMode: 'full' });
    assert.match(html, /<td class="pvtVal"><\/td>/);
    assert.equal(html.match(/background-color/g)?.length, 3, 'three cells hold a number, and no total is coloured');
  });

  test('counts the rows when there is no value, or a word that lacks one', () => {
    for (const aggregation of [undefined, 'count', 'sum']) {
      assert.deepEqual(linesOf(draw({ data: answer, rows: ['channel'], aggregation })), [['Channel', 'Count'], ['Store', '1'], ['Web', '2'], ['Totals', '3']]);
    }
  });

  test('holds the latest date, and the text of its row', () => {
    const data = [{ channel: 'web', order_ts_max: '2026-05-02', best: 'Tea' }, { channel: 'store', order_ts_max: '2026-06-01', best: 'Milk' }];
    assert.deepEqual(linesOf(draw({ data, rows: ['channel'], values: ['order_ts_max', 'best'] })).slice(1), [
      ['Store', 'Jun 1, 2026', 'Milk'], ['Web', 'May 2, 2026', 'Tea'], ['Totals', 'Jun 1, 2026', '']]);
  });
});

describe('names', () => {
  test('a missing one is the same whether the data says null or nothing, and stands last', () => {
    const data = [{ city: null, n: 1 }, { city: '', n: 2 }, { city: 'Oslo', n: 4 }];
    for (const rowOrder of ['key_a_to_z', 'key_z_to_a'] as const) {
      assert.deepEqual(linesOf(draw({ data, rows: ['city'], values: ['n'], rowOrder })).slice(1, 3), [['Oslo', '4'], ['(none)', '3']]);
    }
  });

  test('dates stand in time and are written as fine as they are; a part of a date in words', () => {
    const data = [{ month: '2026-02-01T00:00:00', day: 1, n: 1 }, { month: '2026-01-01T00:00:00', day: 0, n: 2 }];
    const lines = linesOf(draw({ data, rows: ['day'], cols: ['month'], values: ['n'], columnFormats: { day: { dateUnit: 'day-of-week' } } }));
    assert.deepEqual(lines[1], ['Day', 'Jan 2026', 'Feb 2026']);
    assert.deepEqual(lines.slice(2, 4).map(([name]) => name), ['Sunday', 'Monday']);
  });

  test('cannot bring a script of their own', () => {
    assert.ok(!draw({ data: [{ name: '<img onerror=x>', n: 1 }], rows: ['name'], values: ['n'] }).includes('<img'));
  });
});

describe('rows inside each other', () => {
  const data = [
    { channel: 'web', device: 'phone', n: 1 }, { channel: 'web', device: 'laptop', n: 9 },
    { channel: 'store', device: 'till', n: 6 },
  ];
  const nested = { data, rows: ['channel', 'device'], values: ['n'] };

  test('keep their group in one piece when they are put in order by value', () => {
    assert.deepEqual(linesOf(draw({ ...nested, rowOrder: 'value_z_to_a' })).slice(1), [['Web', 'Laptop', '9'], ['Phone', '1'], ['Store', 'Till', '6'], ['Totals', '16']]);
  });

  test('say what each group comes to, and not of a group of one', () => {
    assert.deepEqual(linesOf(draw({ ...nested, rowOrder: 'value_z_to_a' }, { showSubtotals: true })).slice(1), [
      ['Web', 'Laptop', '9'], ['Phone', '1'], ['Web total', '10'], ['Store', 'Till', '6'], ['Totals', '16']]);
  });

  test('a name is written once for all its rows', () => {
    assert.deepEqual([0, 1, 2].map((i) => spanSize([['a', 1], ['a', 2], ['b', 2]], i, 0)), [2, 0, 1]);
  });
});

describe('totals', () => {
  test('are left out when nobody wants them', () => {
    assert.ok(!draw({ ...byBoth, values: ['total_amount_sum'] }, { showRowTotals: false, showColTotals: false }).includes('Totals'));
  });

  test('of a count the server made are its counts added up', () => {
    const data = [{ channel: 'web', aggregated_value: 20 }, { channel: 'store', aggregated_value: 5 }];
    assert.deepEqual(linesOf(draw({ data, rows: ['channel'], aggregation: 'count', isWorkedOut: true })), [['Channel', 'Count'], ['Store', '5'], ['Web', '20'], ['Totals', '25']]);
  });
});

describe('too much, or nothing', () => {
  test('a hundred names side by side can still be read, more cannot: it says which field and what to do', () => {
    const wide = (n: number) => ({ data: Array.from({ length: n }, (_, i) => ({ customer: `c${i}`, n: 1 })), cols: ['customer'], values: ['n'] });
    assert.match(draw(wide(100)), /<table/);
    assert.equal(textOf(draw(wide(101))), 'Customer has 101 values, and side by side they make 101 columns: too many to read. Put Customer in the rows, or filter the data.');
  });

  test('so does a pivot of too many rows', () => {
    const data = Array.from({ length: 20001 }, (_, i) => ({ id: i, n: 1 }));
    assert.match(textOf(draw({ data, rows: ['id'], values: ['n'] })), /^This pivot has 20,001 rows, more than can be read here\./);
  });

  test('without rows it says so', () => {
    assert.equal(textOf(draw({ data: [], rows: ['a'], values: ['n'] })), 'No rows to show.');
  });
});

test('as text it has the names and numbers as they are', () => {
  assert.equal(pivotTableTSV(pivotTableOf({ ...byBoth, values: ['order_id_count'] })), 'channel\tcompleted\treturned\nstore\t2\t\nweb\t3\t1');
});
