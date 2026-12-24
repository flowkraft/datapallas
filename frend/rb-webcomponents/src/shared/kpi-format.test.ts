// A change of nothing is said flat.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/kpi-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { changeOf, shareOfGoal } from './kpi-format.ts';

describe('how far a number moved', () => {
  test('in percent of where it was', () => {
    assert.deepEqual(changeOf(116.2, 100), { text: '16.2%', direction: 'up' });
    assert.deepEqual(changeOf(44.2, 100), { text: '55.8%', direction: 'down' });
  });

  test('a change that rounds to nothing is flat', () => {
    assert.deepEqual(changeOf(100, 100), { text: '0.0%', direction: 'flat' });
    assert.deepEqual(changeOf(9999, 10000), { text: '0.0%', direction: 'flat' });
  });

  test('a percentage moves by points', () => {
    assert.deepEqual(changeOf(0.36, 0.34, { format: 'percent' }), { text: '2.0 points', direction: 'up' });
    assert.deepEqual(changeOf(34, 36, { format: 'percent100' }), { text: '2.0 points', direction: 'down' });
  });

  test('from nothing, or from a loss, the amount is written: it is no percentage of anything', () => {
    assert.deepEqual(changeOf(1200, 0, { format: 'currency', currency: 'USD', decimals: 0 }), { text: '$1,200', direction: 'up' });
    assert.deepEqual(changeOf(-15, -10), { text: '5', direction: 'down' });
    assert.deepEqual(changeOf(0, 0), { text: '0', direction: 'flat' });
  });
});

describe('how much of a goal is reached', () => {
  test('whole percentages, and never all of it before it is', () => {
    assert.equal(shareOfGoal(0.734), '73%');
    assert.equal(shareOfGoal(1), '100%');
    assert.equal(shareOfGoal(1.2), '120%');
    assert.equal(shareOfGoal(0.9996), '99.9%');
  });

  test('a little is not nothing', () => {
    assert.equal(shareOfGoal(0), '0%');
    assert.equal(shareOfGoal(0.004), '0.4%');
    assert.equal(shareOfGoal(0.0002), '< 0.1%');
  });
});
