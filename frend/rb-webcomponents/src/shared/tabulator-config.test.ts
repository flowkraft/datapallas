// A table's config turned into Tabulator's own settings.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/tabulator-config.test.ts

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { tabulatorSettingsOf } from './tabulator-config.ts';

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
