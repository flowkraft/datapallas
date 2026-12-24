// What the dates of a time line are called, and which of them is not over yet.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/time-line.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { columnsOf, stepOf, timeLine } from './time-line.ts';

const rows = (...points: [unknown, unknown][]) => points.map(([at, n]) => ({ at, n }));
const line = (points: [unknown, unknown][], now = '2027-06-15T12:00:00') => timeLine(rows(...points), { dateField: 'at', field: 'n' }, new Date(now));
/** The name of the last date but one, the one a change is measured from. */
const prior = (points: [unknown, unknown][]) => { const { values, nameAt } = line(points); return nameAt!(values.length - 2); };

describe('how far apart the dates are', () => {
  test('as a database writes them', () => {
    assert.equal(stepOf(['2025', '2026']), 'year');
    assert.equal(stepOf(['2026-Q3', '2026-Q4']), 'quarter');
    assert.equal(stepOf(['2026-10', '2026-11']), 'month');
    assert.equal(stepOf(['2026-W47', '2026-W48']), 'week');
    assert.equal(stepOf([2025, 2026]), 'year');
  });

  test('by what whole dates have in common', () => {
    assert.equal(stepOf(['2025-01-01', '2026-01-01']), 'year');
    assert.equal(stepOf(['2026-07-01', '2026-10-01']), 'quarter');
    assert.equal(stepOf(['2026-10-01', '2026-11-01']), 'month');
    assert.equal(stepOf(['2026-09-30', '2026-10-31', '2026-11-30']), 'month');
    assert.equal(stepOf(['2026-11-02', '2026-11-09', '2026-11-16']), 'week');
    assert.equal(stepOf(['2026-11-02', '2026-11-03', '2026-11-05']), 'day');
    assert.equal(stepOf(['2026-11-02T00:00:00.000+00:00', '2026-11-03T00:00:00.000+00:00']), 'day');
    assert.equal(stepOf(['2026-11-02T09:00:00', '2026-11-02T10:00:00']), 'hour');
    assert.equal(stepOf(['2026-11-02T09:12:00', '2026-11-02T10:00:00']), 'minute');
  });
});

describe('what a date is called', () => {
  test('as fine as its step', () => {
    assert.equal(prior([['2025', 1], ['2026', 2]]), '2025');
    assert.equal(prior([['2026-Q3', 1], ['2026-Q4', 2]]), 'Q3 2026');
    assert.equal(prior([['2026-10-01', 1], ['2026-11-01', 2]]), 'Oct 2026');
    assert.equal(prior([['2026-W47', 1], ['2026-W48', 2]]), 'week of Nov 16, 2026');
    assert.equal(prior([['2026-11-02', 1], ['2026-11-03', 2]]), 'Nov 2, 2026');
  });

  test('a month that is missing is not the one before', () => {
    assert.equal(prior([['2026-07', 1], ['2026-08', 2], ['2026-11', 3]]), 'Aug 2026');
  });
});

describe('the line', () => {
  test('runs from the oldest to the newest, whatever the order of the rows', () => {
    assert.deepEqual(line([['2026-11', 3], ['2026-09', 1], ['2026-10', 2]]).values, [1, 2, 3]);
  });

  test('a row without a number or without a date is left out', () => {
    assert.deepEqual(line([['2026-09', 1], ['2026-10', null], [null, 7], ['2026-11', '3']]).values, [1, 3]);
  });

  test('without dates the rows keep their order, and nothing has a name', () => {
    const { values, nameAt } = timeLine([{ n: 3 }, { n: 1 }], { field: 'n' });
    assert.deepEqual([values, nameAt], [[3, 1], undefined]);
  });

  test('two rows for one date, or none with a date, are said', () => {
    assert.throws(() => line([['2026-10', 1], ['2026-10', 2]]), /one row per date, and there are several for Oct 2026/);
    assert.throws(() => line([['EMEA', 1]]), /at has none: "EMEA"/);
  });
});

describe('a period that is not over', () => {
  const isUnfinished = (last: string, before: string, now: string) => line([[before, 1], [last, 2]], now).isUnfinished;
  test('holds now', () => {
    assert.equal(isUnfinished('2026-12', '2026-11', '2026-12-24T10:00:00'), true);
    assert.equal(isUnfinished('2026-12-31', '2026-11-30', '2026-12-24T10:00:00'), true);
    assert.equal(isUnfinished('2026', '2025', '2026-12-24T10:00:00'), true);
    assert.equal(isUnfinished('2026-Q4', '2026-Q3', '2026-12-24T10:00:00'), true);
    assert.equal(isUnfinished('2026-12-24', '2026-12-23', '2026-12-24T10:00:00'), true);
  });

  test('or is behind, or still ahead', () => {
    assert.equal(isUnfinished('2026-11', '2026-10', '2026-12-24T10:00:00'), false);
    assert.equal(isUnfinished('2027-01', '2026-12', '2026-12-24T10:00:00'), false);
    assert.equal(isUnfinished('2026-12-23', '2026-12-22', '2026-12-24T10:00:00'), false);
  });
});

test('the columns nobody named are found: dates first, then a number that is no date', () => {
  assert.deepEqual(columnsOf([{ year: 2025, sales: 7 }], {}), { dateField: 'year', field: 'sales' });
  assert.deepEqual(columnsOf([{ quantity: 2025, month: '2026-11' }], {}), { dateField: 'month', field: 'quantity' });
  assert.deepEqual(columnsOf([{ a: 'x', b: 2 }], {}), { dateField: undefined, field: 'b' });
});
