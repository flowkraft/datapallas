/**
 * What a dashboard says once for all its widgets, read off the element around them.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardValues } from './dashboard-values.ts';

const said = (attributes: Record<string, string>) => dashboardValues({ getAttribute: (name: string) => attributes[name] ?? null });

describe('what a dashboard says', () => {
  test('is read off its attributes', () => {
    assert.deepEqual(said({ 'data-currency': 'eur', 'data-decimals': '0', 'data-compact': 'true', 'data-palette': 'warm', 'data-locale': 'de-DE' }),
      { currency: 'EUR', decimals: 0, compact: true, palette: 'warm' });
  });

  test('is nothing where there is none', () => {
    assert.deepEqual(said({}), {});
  });

  test('is only what can be one', () => {
    assert.deepEqual(said({ 'data-currency': 'euro', 'data-decimals': '-1', 'data-compact': 'false', 'data-palette': '' }), {});
    assert.equal(said({ 'data-decimals': '99' }).decimals, 10);
  });
});
