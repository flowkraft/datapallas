// How a pivot adds up what is in a cell and writes it.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/wc/services/pivot-data.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { PivotData, writeAmount, writeWhole, writeShare } from './pivot-data.ts';

describe('a pivot cell', () => {
  test('a whole sum has no decimals', () => {
    assert.equal(writeAmount(417), '417');
    assert.equal(writeAmount(13868), '13,868');
    assert.equal(writeAmount(0), '0');
  });

  test('a fraction keeps two', () => {
    assert.equal(writeAmount(83.333333), '83.33');
    assert.equal(writeAmount(1234.5), '1,234.50');
  });

  test('counts and shares as before', () => {
    assert.equal(writeWhole(2563.4), '2,563');
    assert.equal(writeShare(0.4912), '49.1%');
    assert.equal(writeAmount(NaN), '');
  });
});

test('a sum over nothing is nothing, and not 0', () => {
  const pivot = new PivotData({ data: [{ city: 'Oslo', n: null }, { city: 'Rome', n: 0 }], rows: ['city'], values: ['n'], aggregation: 'sum' });
  assert.deepEqual([pivot.getAggregator(['Oslo'], []).value(), pivot.getAggregator(['Rome'], []).value()], [null, 0]);
});

describe('the order of the names', () => {
  const rowsOf = (data: Record<string, unknown>[], rows: string[], rowOrder?: 'as_in_data' | 'key_z_to_a') =>
    new PivotData({ data, rows, aggregation: 'count', rowOrder }).getRowKeys().map((key) => key.join(' '));

  test('days and months go by the calendar', () => {
    const days = ['Fri', 'Mon', 'Sun', 'Wed'].map((day) => ({ day, month: 'x' }));
    assert.deepEqual(rowsOf(days, ['day']), ['Mon', 'Wed', 'Fri', 'Sun']);
    assert.deepEqual(rowsOf(days, ['day'], 'key_z_to_a'), ['Sun', 'Fri', 'Wed', 'Mon']);
    const months = ['April', 'December', 'January'].map((month) => ({ month }));
    assert.deepEqual(rowsOf(months, ['month']), ['January', 'April', 'December']);
  });

  test('as in the data, each group in one piece', () => {
    const data = [['High', 'web'], ['Low', 'web'], ['High', 'app'], ['Medium', 'web']].map(([priority, channel]) => ({ priority, channel }));
    assert.deepEqual(rowsOf(data, ['priority', 'channel'], 'as_in_data'), ['High web', 'High app', 'Low web', 'Medium web']);
  });
});
