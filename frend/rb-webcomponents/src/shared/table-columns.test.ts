//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/table-columns.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { averageOf, highlighter, highlightStyle, sumOf, tableColumns, type Highlight, type SaidOfColumns } from './table-columns.ts';

const orders = [
  { product: 'AeroDesk Pro', quantity: 2253, revenue: 1326265.8, late_pct: 0.314, discontinued: false, year: 2024 },
  { product: 'Lamp', quantity: 40, revenue: 900, late_pct: 0.1, discontinued: true, year: 2025 },
];
const made = (said: SaidOfColumns = {}, rows: any[] = orders) => tableColumns(said, () => rows).columns;
const by = (columns: any[], field: string) => columns.find((c) => c.field === field);
const shown = (column: any, value: unknown): string => column.formatter({ getValue: () => value });
const said = (...all: any[]): SaidOfColumns => ({ definitions: all });

describe('which columns a table has', () => {
  test('one for each field of its rows, headed for a reader', () => {
    assert.deepEqual(made().map((c) => c.title), ['Product', 'Quantity', 'Revenue', 'Late %', 'Discontinued', 'Year']);
  });

  test('or the ones its author listed; a title of theirs stays', () => {
    assert.deepEqual(made({ columns: [{ field: 'revenue' }, { field: 'product', title: 'Item' }] }).map((c) => c.title), ['Revenue', 'Item']);
  });

  test('what is said of one column comes listed, by its field, or from a function', () => {
    const titled = { field: 'product', title: 'Item' };
    for (const definitions of [[titled], { product: { title: 'Item' } }, (all: any[]) => all.map((c) => (c.field === 'product' ? titled : c))]) {
      const columns = made({ definitions });
      assert.equal(columns.length, 6);
      assert.equal(columns[0].title, 'Item');
    }
  });

  test('the hidden ones are not among them, the others stand in the order that was said', () => {
    const columns = made({ hiddenColumns: ['year', 'late_pct', 'gone'], columnOrder: ['revenue', 'gone', 'product'] });
    assert.deepEqual(columns.map((c) => c.field), ['revenue', 'product', 'quantity', 'discontinued']);
  });

  test('a group loses its hidden columns, and goes with the last of them', () => {
    const columns = [{ title: 'Sales', columns: [{ field: 'revenue' }, { field: 'quantity' }] }, { field: 'product' }];
    assert.deepEqual(made({ columns, hiddenColumns: ['revenue'] })[0].columns.map((c: any) => c.field), ['quantity']);
    assert.deepEqual(made({ columns, hiddenColumns: ['revenue', 'quantity'] }).map((c) => c.field), ['product']);
  });
});

describe('how the cells of a column are written', () => {
  test('as its settings say, which Tabulator never sees', () => {
    const [revenue] = made({ columns: [{ field: 'revenue', format: 'currency', currency: 'EUR', decimals: 0, highlight: { kind: 'bars' }, total: 'avg' }] });
    assert.equal(shown(revenue, 1326265.8), '€1,326,266');
    for (const word of ['format', 'currency', 'decimals', 'highlight', 'total']) assert.equal(word in revenue, false, word);
  });

  test('and for all they leave out as what the column holds', () => {
    const [product, quantity, revenue, late, discontinued, year] = made();
    assert.equal(shown(product, 'A & B'), 'A &amp; B');
    assert.equal(product.hozAlign, undefined);
    assert.equal(shown(quantity, 2253), '2,253');
    assert.equal(shown(revenue, 1326265.8), '1,326,265.80');
    assert.equal(shown(late, 0.314), '31.4%');
    assert.equal(shown(discontinued, false), 'No');
    assert.equal(shown(year, 2024), '2024');
    assert.equal(year.hozAlign, 'right');
  });

  test('money that names no currency is in the one of the table', () => {
    const [revenue, price, plain] = made({ currency: 'EUR' }, [{ revenue: 5, price_gbp: 2, quantity: 3 }]);
    assert.equal(shown(revenue, 5), '€5.00');
    assert.equal(shown(price, 2), '£2.00');
    assert.equal(shown(plain, 3), '3');
  });

  test('a formatter of its own stays, and a group writes its own columns', () => {
    const [group] = made({ columns: [{ title: 'Sales', columns: [{ field: 'revenue', formatter: 'star' }, { field: 'quantity' }] }] });
    assert.equal(group.columns[0].formatter, 'star');
    assert.equal(shown(group.columns[1], 2253), '2,253');
  });

  test('its title stands over its numbers, where the author put them too', () => {
    const at = (column: any) => [column.hozAlign, column.headerHozAlign];
    assert.deepEqual(at(made(said({ field: 'quantity' }))[1]), ['right', 'right']);
    assert.deepEqual(at(made(said({ field: 'quantity', hozAlign: 'left' }))[1]), ['left', 'left']);
    assert.deepEqual(at(made(said({ field: 'quantity', hozAlign: 'left', headerHozAlign: 'center' }))[1]), ['left', 'center']);
  });

  test('one that can be edited opens a field to type in, unless its author says which editor', () => {
    const editor = (column: any) => made(said({ field: 'quantity', ...column }))[1].editor;
    assert.equal(editor({ editor: true }), 'input');
    assert.equal(editor({ editor: 'number' }), 'number');
    assert.equal(editor({ editor: true, formatter: 'star' }), true, 'Tabulator knows the editor of its own formatters');
    assert.equal(editor({}), undefined);
  });

  test('the numbers of one column have the same decimals', () => {
    const [weight] = made({}, [{ weight: 1 }, { weight: 2.5 }]);
    assert.equal(shown(weight, 1), '1.0');
  });

  test('by the rows of now, not the ones it was made with', () => {
    let now: any[] = [];
    const [share] = tableColumns({ columns: [{ field: 'share' }] }, () => now).columns;
    assert.equal(shown(share, 0.5), '50%');
    now = [{ share: 0.5 }, { share: 40 }];
    assert.equal(shown(share, 0.5), '0.5%');
  });

  test('filtered by a list: of its own values, unless the author says which', () => {
    const list = (params?: any) => made(said({ field: 'product', headerFilter: 'list', headerFilterParams: params }))[0].headerFilterParams;
    assert.deepEqual(list(), { valuesLookup: true, clearable: true });
    assert.deepEqual(list({ multiselect: true }), { valuesLookup: true, clearable: true, multiselect: true });
    assert.deepEqual(list({ values: ['Lamp'] }), { values: ['Lamp'] });
    assert.equal(made(said({ field: 'product', headerFilter: 'input' }))[0].headerFilterParams, undefined);
  });

  test('sorted as what all its rows hold, the empty ones last', () => {
    const [n, code, name] = made({}, [{ n: null, code: 'A1', name: 'Zoe' }, { n: '7', code: 'A12', name: 'ann b' }]);
    assert.deepEqual([n.sorter, code.sorter, name.sorter], ['number', 'alphanum', 'string']);
    assert.deepEqual(n.sorterParams, { alignEmptyValues: 'bottom' });
    assert.equal(made(said({ field: 'n', sorter: 'date' }), [{ n: 1 }])[0].sorter, 'date');
  });
});

describe('the total of a column', () => {
  test('stands under what adds up, not under a share, a year or a price', () => {
    const columns = made({ totals: true });
    assert.deepEqual(columns.filter((c) => c.bottomCalc === sumOf).map((c) => c.field), ['quantity', 'revenue']);
    assert.equal(columns[0].bottomCalc(), 'Total');
    assert.equal(by(columns, 'revenue').bottomCalcFormatter({ getValue: () => 5 }), '5.00', 'written as its cells are');
    assert.equal(made().some((c) => c.bottomCalc), false);
  });

  test('is an average or none where that was said', () => {
    const columns = made({ totals: true, ...said({ field: 'quantity', total: 'none' }, { field: 'revenue', total: 'none' }, { field: 'late_pct', total: 'avg' }) });
    assert.deepEqual(columns.filter((c) => c.bottomCalc).map((c) => c.field), ['product', 'late_pct']);
    assert.equal(columns[0].bottomCalc(), 'Average');
    assert.equal(by(columns, 'late_pct').bottomCalc, averageOf);
  });

  test('has no word where nothing adds up, or the first column has a total of its own', () => {
    assert.equal(made({ totals: true }, [{ city: 'Paris', year: 2024 }]).some((c) => c.bottomCalc), false);
    assert.equal(made({ totals: true }, [{ quantity: 2 }])[0].bottomCalc, sumOf);
  });

  test('is of the numbers there are', () => {
    assert.equal(sumOf([1, 2.5, null, '3', '']), 6.5);
    assert.equal(sumOf([0.1, 0.2]), 0.3);
    assert.equal(sumOf([null]), '');
    assert.equal(averageOf([1, 2, null]), 1.5);
    assert.equal(averageOf([]), '');
  });
});

describe('the highlight of a column', () => {
  test('is one that can be drawn', () => {
    const { highlights } = tableColumns(said({ field: 'quantity', highlight: { kind: 'bars' } }, { field: 'revenue', highlight: { kind: 'above' } },
      { field: 'year', highlight: { kind: 'sparkle' } }, { field: 'late_pct', highlight: { kind: 'above', value: 'much' } }), () => orders);
    assert.deepEqual([...highlights.keys()], ['quantity', 'revenue']);
  });

  test('a scale darkens with the value, a bar grows with it, a limit colors what is past it', () => {
    const range = { min: 0, max: 100, average: 30 };
    const style = (h: Highlight, n: number) => highlightStyle(h, n, range);
    assert.equal(style({ kind: 'scale' }, 0), 'rgba(80, 158, 227, 0.08)');
    assert.equal(style({ kind: 'scale' }, 100), 'rgba(80, 158, 227, 0.65)');
    assert.equal(style({ kind: 'bars' }, 40), 'linear-gradient(90deg, rgba(80, 158, 227, 0.35) 40%, transparent 40%)');
    assert.equal(style({ kind: 'above', value: 50 }, 60), 'rgba(220, 38, 38, 0.25)');
    assert.equal(style({ kind: 'above', value: 50 }, 40), '');
    assert.equal(style({ kind: 'below', value: 50, color: 'green' }, 40), 'rgba(22, 163, 74, 0.25)');
    assert.deepEqual([31, 30].map((n) => style({ kind: 'above' }, n) !== ''), [true, false], 'above the average');
  });

  test('colors the cells of a row, not its total, beside what the author does to it', () => {
    const cell = (value: unknown) => {
      const el: any = { style: {}, setAttribute: (_: string, kind: string) => { el.kind = kind; }, removeAttribute: () => { delete el.kind; } };
      return { el, getElement: () => el, getValue: () => value };
    };
    const row = (value: unknown, isTotal = false) => {
      const its = cell(value);
      return { its, getElement: () => ({ classList: { contains: () => isTotal } }), getCell: () => its };
    };
    let now = [{ n: 0 }, { n: 10 }];
    const seen: unknown[] = [];
    const highlights = new Map<string, Highlight>([['n', { kind: 'scale' }]]);
    const color = highlighter(() => highlights, () => now, (r) => seen.push(r));
    const [ten, none, total] = [row(10), row(null), row(10, true)];
    [ten, none, total].forEach(color);
    assert.equal(ten.its.el.style.background, 'rgba(80, 158, 227, 0.65)');
    assert.equal(ten.its.el.kind, 'scale');
    assert.equal(none.its.el.kind, undefined);
    assert.deepEqual(total.its.el.style, {});
    assert.equal(seen.length, 3);
    now = [{ n: 0 }, { n: 100 }];
    color(ten);
    assert.equal(ten.its.el.style.background, 'rgba(80, 158, 227, 0.14)', 'against the rows of now');
  });
});
