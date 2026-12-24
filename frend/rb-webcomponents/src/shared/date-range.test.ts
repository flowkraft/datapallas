//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/date-range.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_DAYS, DATE_RANGE_PRESETS, presetOf, presetRange, rangePartnerIds, rangePartnerOf, rangeToday, rangeToIdOf,
} from './date-range.ts';
import { controlTypeOf } from './parameter-controls.ts';

const range = (fromId: string, toId: string) => [
  { id: fromId, type: 'date', control: 'dateRange' },
  { id: toId, type: 'date' },
];

describe('given two declared date parameters drawn as one range', () => {
  test('when the first day is <id>From, then its partner is <id>To', () => {
    assert.equal(rangeToIdOf('dateFrom'), 'dateTo');
    assert.equal(rangeToIdOf('issuedFrom'), 'issuedTo');
    assert.equal(rangeToIdOf('order_date_from'), 'order_date_to');
    assert.equal(rangeToIdOf('From'), null);
    assert.equal(rangeToIdOf('period'), null);
  });

  test('when the first asks for dateRange, then the range draws the partner inside it, and the partner is not drawn twice', () => {
    const params = range('closeFrom', 'closeTo');
    assert.equal(rangePartnerOf(params[0], params)?.id, 'closeTo');
    assert.equal(rangePartnerOf(params[1], params), null);
    assert.deepEqual([...rangePartnerIds(params)], ['closeTo']);
  });

  test('when the first names the control dateRange, then the control is dateRange', () => {
    assert.equal(controlTypeOf({ id: 'dateFrom', type: 'date', control: 'dateRange' }), 'dateRange');
  });

  test('when there is no partner, or no dateRange, then nothing is paired and nothing hidden', () => {
    const lonely = [{ id: 'dateFrom', type: 'date', control: 'dateRange' }];
    assert.equal(rangePartnerOf(lonely[0], lonely), null);
    assert.equal(rangePartnerIds(lonely).size, 0);
    const plain = [{ id: 'dateFrom', type: 'date' }, { id: 'dateTo', type: 'date' }];
    assert.equal(rangePartnerIds(plain).size, 0);
  });
});

describe('the presets count from one today', () => {
  const today = '2026-09-30';

  test('the data\'s today wins; without one, the browser\'s date', () => {
    assert.equal(rangeToday('2026-09-30', new Date(2030, 0, 5)), '2026-09-30');
    assert.equal(rangeToday(null, new Date(2030, 0, 5)), '2030-01-05');
    assert.equal(rangeToday('not a day', new Date(2030, 0, 5)), '2030-01-05');
  });

  test('each preset, both days included', () => {
    assert.deepEqual(presetRange('last_7_days', today), { from: '2026-09-24', to: '2026-09-30' });
    assert.deepEqual(presetRange('last_30_days', today), { from: '2026-09-01', to: '2026-09-30' });
    assert.deepEqual(presetRange('last_90_days', today), { from: '2026-07-03', to: '2026-09-30' });
    assert.deepEqual(presetRange('this_month', today), { from: '2026-09-01', to: '2026-09-30' });
    assert.deepEqual(presetRange('quarter_to_date', today), { from: '2026-07-01', to: '2026-09-30' });
    assert.deepEqual(presetRange('year_to_date', today), { from: '2026-01-01', to: '2026-09-30' });
    assert.deepEqual(presetRange('last_12_months', today), { from: '2025-10-01', to: '2026-09-30' });
    assert.deepEqual(presetRange('last_month', today), { from: '2026-08-01', to: '2026-08-31' });
    assert.deepEqual(presetRange('last_quarter', today), { from: '2026-04-01', to: '2026-06-30' });
    assert.deepEqual(presetRange('last_year', today), { from: '2025-01-01', to: '2025-12-31' });
    assert.deepEqual(presetRange(ALL_DAYS, today), { from: '', to: '' });
    assert.equal(presetRange('someday', today), null);
  });

  test('across a year and a leap day', () => {
    assert.deepEqual(presetRange('last_7_days', '2026-01-03'), { from: '2025-12-28', to: '2026-01-03' });
    assert.deepEqual(presetRange('this_month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
    assert.deepEqual(presetRange('quarter_to_date', '2026-12-31'), { from: '2026-10-01', to: '2026-12-31' });
    assert.deepEqual(presetRange('last_quarter', '2026-02-10'), { from: '2025-10-01', to: '2025-12-31' });
    assert.deepEqual(presetRange('last_month', '2026-01-31'), { from: '2025-12-01', to: '2025-12-31' });
  });

  test('two days are named as the preset they are, or as the reader\'s own', () => {
    assert.equal(presetOf('2026-09-24', '2026-09-30', today), 'last_7_days');
    assert.equal(presetOf('2025-01-01', '2025-12-31', today), 'last_year');
    assert.equal(presetOf('2026-09-02', '2026-09-30', today), '');
    assert.equal(presetOf('', '', today), ALL_DAYS);
    assert.equal(presetOf('2026-09-02', '', today), '');
  });

  test('every preset has a range', () => {
    for (const { id } of DATE_RANGE_PRESETS) assert.ok(presetRange(id, today), id);
  });
});
