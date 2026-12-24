//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/number-settings.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { numberSettings } from './number-settings.ts';

test('what an element says wins over its configuration, and an attribute means what it says', () => {
  const own = { format: 'currency', currency: 'EUR', decimals: 2, compact: true };
  assert.deepEqual(numberSettings({}, own), { ...own, prefix: undefined, suffix: undefined });
  assert.equal(numberSettings({ decimals: '0' }, own).decimals, 0);
  assert.equal(numberSettings({ decimals: '' }, own).decimals, 2);
  assert.equal(numberSettings({ compact: 'false' }, own).compact, false);
  assert.equal(numberSettings({ compact: '' }).compact, true);
  assert.equal(numberSettings({ format: 'number', currency: '' }, own).currency, 'EUR');
});
