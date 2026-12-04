// How a pivot table writes the numbers it draws.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/wc/services/pivot-renderers.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { PivotData } from './pivot-data.ts';
import { renderPivotTableHTML } from './pivot-renderers.ts';

/** The numbers of a rendered table's value and total cells, in the order they are drawn. */
const cellTexts = (html: string): string[] =>
  [...html.matchAll(/<td class="(?:pvtVal|pvtTotal|pvtGrandTotal)[^"]*"[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);

// The charts-examples sample's average order value by sales channel: two whole averages, one fraction.
const orders = [
  { salesChannel: 'Direct', orderValue: 400 },
  { salesChannel: 'Direct', orderValue: 500 },
  { salesChannel: 'Marketplace', orderValue: 100 },
  { salesChannel: 'Marketplace', orderValue: 100 },
  { salesChannel: 'Marketplace', orderValue: 200 },
  { salesChannel: 'Partner', orderValue: 310 },
];

describe('a pivot table with no column dimension', () => {
  test('writes every row the same way: two decimals when one average has a fraction', () => {
    // given an average by rows only, where one row's average is 133.33
    const pivot = new PivotData({ data: orders, rows: ['salesChannel'], cols: [], values: ['orderValue'], aggregation: 'average' });
    // when the table is drawn
    const cells = cellTexts(renderPivotTableHTML(pivot));
    // then no row is written whole beside the fraction
    assert.deepEqual(cells.slice(0, 3), ['450.00', '133.33', '310.00']);
  });

  test('writes whole numbers whole when every row is whole', () => {
    // given a sum by rows only
    const pivot = new PivotData({ data: orders, rows: ['salesChannel'], cols: [], values: ['orderValue'], aggregation: 'sum' });
    // when the table is drawn
    const cells = cellTexts(renderPivotTableHTML(pivot));
    // then every row is whole
    assert.deepEqual(cells.slice(0, 3), ['900', '400', '310']);
  });
});

describe('a pivot table with no row dimension', () => {
  test('writes every column the same way too', () => {
    // given an average by columns only
    const pivot = new PivotData({ data: orders, rows: [], cols: ['salesChannel'], values: ['orderValue'], aggregation: 'average' });
    // when the table is drawn
    const cells = cellTexts(renderPivotTableHTML(pivot));
    // then the whole averages keep two decimals beside 133.33
    assert.ok(cells.includes('450.00') && cells.includes('133.33') && cells.includes('310.00'), cells.join(' '));
  });
});
