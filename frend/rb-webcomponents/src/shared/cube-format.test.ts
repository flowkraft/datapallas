//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/cube-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { dimensionText, formatCell, formatTime, measureFormatOf, totalColumnWidth } from './cube-format.ts';
import { writeNumber } from './number-format.ts';

describe('a measure is written the way its cube declares it', () => {
  test('one that declares nothing is a number', () => {
    assert.equal(measureFormatOf(undefined), 'number');
    assert.equal(measureFormatOf(''), 'number');
    assert.equal(measureFormatOf('currency'), 'currency');
  });
});

describe('a date column reads at the grain it was asked for', () => {
  test('each grain has its own label', () => {
    assert.equal(formatTime('2024-03-11', 'year'), '2024');
    assert.equal(formatTime('2024-03-11', 'quarter'), 'Q1 2024');
    assert.equal(formatTime('2024-03-11', 'month'), 'Mar 2024');
    assert.equal(formatTime('2024-03-11', 'week'), 'Week of Mar 11, 2024');
    assert.equal(formatTime('2024-03-11', 'day'), 'Mar 11, 2024');
  });

  test('a timestamp is read as text, so no time zone can move the day', () => {
    assert.equal(formatTime('2024-01-01 00:00:00', 'day'), 'Jan 1, 2024');
    assert.equal(formatTime('2024-12-31T23:30:00Z', 'month'), 'Dec 2024');
  });

  test('as is is what the database returned, and so is anything that is not a date', () => {
    assert.equal(formatTime('2024-03-11', ''), '2024-03-11');
    assert.equal(formatTime('not a date', 'month'), 'not a date');
    assert.equal(formatTime(null, 'month'), '');
  });
});

describe('a cell is written by what its column is', () => {
  test('a grain wins over a format, and a plain column is left alone', () => {
    assert.equal(formatCell('2024-03-11', { granularity: 'month' }), 'Mar 2024');
    assert.equal(formatCell(0.5, { format: 'percent' }), '50%');
    assert.equal(formatCell(12, { format: 'currency', currency: 'GBP' }), '£12.00');
    assert.equal(formatCell('Germany', { }), 'Germany');
    assert.equal(formatCell('Germany', undefined), 'Germany');
  });
});

describe('a total under its column', () => {
  test('its column is wide enough for it, longer totals wider', () => {
    const total = writeNumber(16314812.37, { format: 'currency', currency: 'EUR' });
    assert.equal(total, '€16,314,812.37');
    assert.ok(totalColumnWidth(total) >= 14 * 8 + 16);
    assert.ok(totalColumnWidth('1,700') < totalColumnWidth(total));
  });
});

describe('a dimension cell with no value', () => {
  test('says (none), where an empty cell read as a missing label', () => {
    const written = (value: unknown) => String(value);
    assert.equal(dimensionText(null, written), '(none)');
    assert.equal(dimensionText('', written), '(none)');
    assert.equal(dimensionText(undefined, written), '(none)');
  });

  test('a value is written as its column writes it', () => {
    assert.equal(dimensionText('2024-03-11', (value) => formatCell(value, { granularity: 'month' })), 'Mar 2024');
    assert.equal(dimensionText(0, (value) => String(value)), '0');
  });
});
