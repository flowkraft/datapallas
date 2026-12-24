// A table's config turned into Tabulator's own settings.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/tabulator-config.test.ts

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { ownCopy, tabulatorSettingsOf } from './tabulator-config.ts';

describe("a table's config, as Tabulator takes it", () => {
  test('its options as they are, its height beside them', () => {
    // given
    const config = { height: '400px', options: { layout: 'fitColumns', pagination: true, paginationSize: 10 } };

    // when
    const settings = tabulatorSettingsOf(config);

    // then
    assert.deepEqual(settings, { layout: 'fitColumns', pagination: true, paginationSize: 10, height: '400px' });
  });

  test("each column headed by its label, a group's own columns too, every other setting kept", () => {
    // given
    const config = {
      columns: [
        { field: 'name', label: 'Name', hozAlign: 'left' },
        { label: 'Sales', columns: [{ field: 'q1', label: 'Q1', formatter: 'money' }] },
      ],
    };

    // when
    const settings = tabulatorSettingsOf(config);

    // then
    assert.deepEqual(settings.columns, [
      { field: 'name', hozAlign: 'left', title: 'Name' },
      { title: 'Sales', columns: [{ field: 'q1', formatter: 'money', title: 'Q1' }] },
    ]);
  });

  test("what is the table's own is not Tabulator's", () => {
    // when
    const settings = tabulatorSettingsOf({ clicksFilter: true, totals: true, hiddenColumns: ['a'], columnOrder: ['b'], columns: [] });

    // then
    assert.deepEqual(settings, {});
  });
});

test('Tabulator writes on a copy: the settings of the page stay as they are, and what is no plain value is handed on', () => {
  // given
  const made = new Date(0), formatter = () => '';
  const settings = { rowHeader: { formatter: 'rownum', headerSort: false }, ajaxConfig: { headers: [{ name: 'a' }] }, made, formatter };

  // when
  const copy = ownCopy(settings);
  Object.assign(copy.rowHeader, { minWidth: 90 });
  copy.ajaxConfig.headers[0].name = 'b';

  // then
  assert.deepEqual(settings.rowHeader, { formatter: 'rownum', headerSort: false });
  assert.equal(settings.ajaxConfig.headers[0].name, 'a');
  assert.ok(copy.made === made && copy.formatter === formatter);
});
