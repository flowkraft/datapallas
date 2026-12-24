//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/column-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { writtenColumns, writtenDefinitions } from './column-format.ts';
import { withTotal } from './table-extras.ts';

const rows = [{ product: 'AeroDesk Pro', quantity: 2253, revenue: 1326265.8, late_pct: 0.314, discontinued: false, year: 2024 }];
const shown = (column: any, value: unknown): string => column.formatter({ getValue: () => value });

describe('the columns of a table', () => {
  test('are written as their settings say, which Tabulator never sees', () => {
    const [revenue] = writtenColumns([{ field: 'revenue', title: 'Revenue', format: 'currency', currency: 'EUR', decimals: 0 }], () => rows);
    assert.equal(shown(revenue, 1326265.8), '€1,326,266');
    assert.deepEqual(Object.keys(revenue).sort(), ['field', 'formatter', 'headerHozAlign', 'hozAlign', 'title']);
  });

  test('and for all they leave out as what the column holds', () => {
    const [product, quantity, revenue, late, discontinued, year] = writtenColumns(Object.keys(rows[0]).map((field) => ({ field })), () => rows) as any[];
    assert.equal(shown(product, 'A & B'), 'A &amp; B');
    assert.equal(product.hozAlign, undefined);
    assert.equal(shown(quantity, 2253), '2,253');
    assert.equal(shown(revenue, 1326265.8), '$1,326,265.80');
    assert.equal(shown(late, 0.314), '31.4%');
    assert.equal(shown(discontinued, false), '—');
    assert.equal(shown(year, 2024), '2024');
    assert.equal(year.hozAlign, 'right');
  });

  test('money that names no currency is in the one of the table', () => {
    const [revenue, price, plain] = writtenColumns([{ field: 'revenue' }, { field: 'price_gbp' }, { field: 'quantity' }], () => [{ revenue: 5, price_gbp: 2, quantity: 3 }], 'EUR');
    assert.equal(shown(revenue, 5), '€5.00');
    assert.equal(shown(price, 2), '£2.00');
    assert.equal(shown(plain, 3), '3');
    const [listed] = writtenDefinitions([], () => rows, 'EUR') as any[];
    assert.equal(listed.field, 'product');
  });

  test('a formatter of its own stays, and a group writes its own columns', () => {
    const [group] = writtenColumns([{ title: 'Sales', columns: [{ field: 'revenue', formatter: 'star' }, { field: 'quantity' }] }], () => rows);
    assert.equal(group.columns[0].formatter, 'star');
    assert.equal(shown(group.columns[1], 2253), '2,253');
  });

  test('read the rows of now, not the ones they were made with', () => {
    let now: any[] = [];
    const [share] = writtenColumns([{ field: 'share' }], () => now);
    assert.equal(shown(share, 0.5), '50%');
    now = [{ share: 0.5 }, { share: 40 }];
    assert.equal(shown(share, 0.5), '0.5%');
  });

  test('a total stands under what can be added up, not under a share or a year', () => {
    const [quantity, late, year] = writtenColumns([{ field: 'quantity' }, { field: 'late_pct' }, { field: 'year' }], () => rows).map(withTotal);
    assert.equal(typeof quantity.bottomCalc, 'function');
    assert.equal(late.bottomCalc, false);
    assert.equal(year.bottomCalc, false);
  });
});

describe('the definitions of a table made from its data', () => {
  test('one for each column, listed or keyed as they came', () => {
    const listed = writtenDefinitions([{ field: 'revenue', format: 'number' }], () => rows) as any[];
    assert.equal(shown(listed.find((d) => d.field === 'revenue'), 1326265.8), '1,326,265.8');
    assert.equal(shown(listed.find((d) => d.field === 'quantity'), 2253), '2,253');
    const keyed = writtenDefinitions({ product: { title: 'Product' } }, () => rows) as Record<string, any>;
    assert.equal(keyed.product.title, 'Product');
    assert.equal(shown(keyed.revenue, 1), '$1.00');
  });

  test('without rows only what was said; a function makes its own', () => {
    assert.equal(writtenDefinitions(undefined, () => []), undefined);
    assert.equal((writtenDefinitions([{ field: 'revenue', format: 'number' }], () => []) as any[])[0].format, undefined);
    const own = (defs: unknown) => defs;
    assert.equal(writtenDefinitions(own, () => rows), own);
  });
});
