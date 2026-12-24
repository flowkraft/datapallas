// The values a dashboard opens with, computed once for the two places that need them.
//
// `RbReport` puts a dashboard's tiles on the page with these values and `RbParameters` fills its
// form with them. They used to be computed by the filter bar alone, after the tiles had already
// asked for their data with nothing: every filtered dashboard asked each tile twice, the first time
// unfiltered, and a query that needs its value answered the first time with an error
// (DD01 Executive Overview, DD10 Cohort Retention, DD25 Segment vs Everyone on the Gallery).
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/url-start-values.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { openingValues, resetUrlWarnings, storyValues, urlWithValues } from './url-start-values.ts';
import type { StartValueParam } from './url-start-values.ts';

const REPORT = 'g-dd-executive-overview';

const PARAMETERS: StartValueParam[] = [
  { id: 'year', type: 'date', defaultValue: '2026-01-01' },
  { id: 'topN', type: 'integer' },
  { id: 'onlyOpen', type: 'boolean' },
  { id: 'country', type: 'string', defaultValue: 'Poland' },
];

/** A page, as far as `openingValues` reads one. */
function page(pathname: string, search = ''): { search: string; pathname: string } {
  return { pathname, search };
}

describe('the values a dashboard opens with', () => {
  test('each filter starts at its default, or at the empty value of its type', () => {
    assert.deepEqual(openingValues(PARAMETERS, null, null, REPORT),
      { year: '2026-01-01', topN: null, onlyOpen: false, country: 'Poland' });
  });

  test('a value the link locked stands in place of the default, a list as the controls hold it', () => {
    const values = openingValues(PARAMETERS, { country: ['Spain', 'Bosnia, and Herzegovina'] }, null, REPORT);

    assert.equal(values.country, 'Spain,Bosnia\\, and Herzegovina',
      'a multi-value lock is the escaped comma-separated string a multi-select holds');
    assert.equal(values.year, '2026-01-01', 'the filters the link did not lock keep their defaults');
  });

  test('the URL of the dashboard\'s own page sets where a filter starts', () => {
    resetUrlWarnings();
    const values = openingValues(PARAMETERS, null, page('/dashboard/' + REPORT, '?year=2025-01-01'), REPORT);

    assert.equal(values.year, '2025-01-01');
    assert.equal(values.country, 'Poland');
  });

  test('on a page of many dashboards only this dashboard\'s own keys are read', () => {
    resetUrlWarnings();
    const values = openingValues(PARAMETERS, null,
      page('/dashboard/g-dashboard-demos', '?year=2024-01-01&' + REPORT + '.country=Spain'), REPORT);

    assert.equal(values.year, '2026-01-01', 'a plain key on the Gallery belongs to no single dashboard');
    assert.equal(values.country, 'Spain', 'a key named after this dashboard is its own');
  });

  test('a locked filter ignores the URL', () => {
    resetUrlWarnings();
    const values = openingValues(PARAMETERS, { country: 'Spain' },
      page('/dashboard/' + REPORT, '?country=Poland'), REPORT);

    assert.equal(values.country, 'Spain');
  });

  test('no location reads no URL: the defaults and the locks, which is what Reset means', () => {
    assert.deepEqual(openingValues(PARAMETERS, null, null, REPORT),
      openingValues(PARAMETERS, null, page('/somewhere-else'), REPORT));
  });

  test('a dashboard with no filters opens with no values', () => {
    assert.deepEqual(openingValues([], null, page('/dashboard/' + REPORT, '?year=2025-01-01'), REPORT), {});
    assert.deepEqual(openingValues(null, null, null, REPORT), {});
  });
});

describe('the values a story sets', () => {
  test('a story starts from the dashboard as it opens, not from the story before it', () => {
    resetUrlWarnings();
    assert.deepEqual(storyValues(PARAMETERS, null, { topN: '5' }),
      { year: '2026-01-01', topN: 5, onlyOpen: false, country: 'Poland' });
  });

  test('a locked filter stays the link\'s, whatever the story says', () => {
    resetUrlWarnings();
    const values = storyValues(PARAMETERS, { country: 'Spain' }, { country: 'Poland', year: '2025-01-01' });

    assert.equal(values.country, 'Spain');
    assert.equal(values.year, '2025-01-01');
  });

  test('a name the dashboard does not declare is not set', () => {
    resetUrlWarnings();
    assert.ok(!('region' in storyValues(PARAMETERS, null, { region: 'APAC' })));
  });
});

describe('given filters whose choices are a list', () => {
  const CHOICES: StartValueParam[] = [
    {
      id: 'topN', type: 'integer', control: 'select',
      choices: [{ value: 5, label: '5' }, { value: 10, label: '10' }],
    },
    {
      id: 'priority', type: 'string', control: 'multiselect',
      choices: [{ value: 'urgent', label: 'Urgent' }, { value: 'high', label: 'High' }],
    },
  ];

  test('when a story picks a choice, then the select holds that choice\'s own value', () => {
    resetUrlWarnings();
    assert.equal(storyValues(CHOICES, null, { topN: '10' }).topN, 10);
  });

  test('when a story picks a value that is not a choice, then the filter keeps its opening value', () => {
    resetUrlWarnings();
    assert.equal(storyValues(CHOICES, null, { topN: '7' }).topN, null);
  });

  test('when a link picks some of a multiselect\'s choices, then the control holds them', () => {
    resetUrlWarnings();
    const values = openingValues(CHOICES, null, page('/dashboard/' + REPORT, '?priority=urgent,high'), REPORT);
    assert.equal(values.priority, 'urgent,high');
  });

  test('when a link names a value outside a multiselect\'s choices, then the filter keeps its default', () => {
    resetUrlWarnings();
    const values = openingValues(CHOICES, null, page('/dashboard/' + REPORT, '?priority=urgent,low'), REPORT);
    assert.equal(values.priority, '');
  });
});

describe('a filter with a default that the reader cleared', () => {
  const FILTERS: StartValueParam[] = [
    { id: 'dateFrom', type: 'date', defaultValue: '2026-07-01' },
    { id: 'topN', type: 'integer', defaultValue: 10 },
    { id: 'channel', type: 'string', control: 'select', defaultValue: 'web', choices: ['web', 'store'] },
    { id: 'year', type: 'integer', control: 'select', defaultValue: 2026, choices: [2025, 2026], required: true },
  ];
  const HREF = 'https://example.com/dashboard/' + REPORT;
  const cleared = { dateFrom: '', topN: null, channel: '', year: 2026 };

  test('when nothing is picked in it, then the link says so and opens the same view', () => {
    resetUrlWarnings();
    const href = urlWithValues(HREF, REPORT, FILTERS, cleared);
    assert.equal(new URL(href).search, '?dateFrom=&topN=&channel=');
    assert.deepEqual(openingValues(FILTERS, null, new URL(href), REPORT), cleared);
  });

  test('when it is back at its default, then its key goes', () => {
    const href = urlWithValues(HREF + '?dateFrom=&channel=store', REPORT, FILTERS, { dateFrom: '2026-07-01', topN: 10, channel: 'web', year: 2026 });
    assert.equal(href, HREF);
  });

  test('when one has to be picked, then a link with none of it keeps the default', () => {
    resetUrlWarnings();
    assert.equal(openingValues(FILTERS, null, page('/dashboard/' + REPORT, '?year='), REPORT).year, 2026);
  });
});
