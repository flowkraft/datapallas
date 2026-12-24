// A change of nothing is said flat.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/kpi-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { trendDelta } from './kpi-format.ts';

describe('a change against the period before', () => {
  test('up and down keep their arrow', () => {
    assert.deepEqual(trendDelta(0.162), { text: '▲ 16.2% vs prior', tone: 'up' });
    assert.deepEqual(trendDelta(-0.558), { text: '▼ 55.8% vs prior', tone: 'down' });
  });

  test('a change that rounds to nothing is flat', () => {
    assert.deepEqual(trendDelta(0), { text: '0.0% vs prior', tone: 'flat' });
    assert.deepEqual(trendDelta(-0.0002), { text: '0.0% vs prior', tone: 'flat' });
  });
});
