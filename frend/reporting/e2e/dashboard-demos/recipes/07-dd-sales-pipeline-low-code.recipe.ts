// Dashboard Demo 07, Sales Pipeline (low-code): the low-code twin of 07-dd-sales-pipeline.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-sales-pipeline-low-code',
  nn: 7,
  title: 'Sales Pipeline (low-code)',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        {
          label: 'Rep',
          id: 'repEmployeeId',
          asks: 'list',
          values: 'integer',
          choices: `SELECT DISTINCT e.employee_id, e.name
FROM dash_demo.rep_quotas q
JOIN dash_demo.employees e ON e.employee_id = q.employee_id
ORDER BY e.name`,
        },
        { label: 'Closing from', id: 'closeFrom', asks: 'day', startsWith: '{dataToday:startOf quarter}' },
        { label: 'Closing to', id: 'closeTo', asks: 'day', startsWith: '{dataToday:endOf quarter}' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd07-text-title',
      text: `## Sales Pipeline

Referral deals win about twice as often as paid-search deals (51% against 25%), and next quarter's pipeline covers 2.1 times its quota.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Open pipeline
    { kind: 'pickTable', key: 'w-dd07-kpi-open-pipeline', table: 'dash_demo.crm_opportunities' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'stage', operator: 'not_in', value: 'won, lost' },
          { column: 'expected_close_date', operator: 'between', value: '${closeFrom}', valueTo: '${closeTo}' },
          { column: 'owner_employee_id', operator: 'equals', value: '${repEmployeeId}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'amount' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['SUM("amount")', 'WHERE "stage"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Open pipeline' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Weighted pipeline
    { kind: 'pickTable', key: 'w-dd07-kpi-weighted-pipeline', table: 'dash_demo.crm_opportunities' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'weighted', formula: 'amount * probability_pct / 100' }],
        filters: [
          { column: 'stage', operator: 'not_in', value: 'won, lost' },
          { column: 'expected_close_date', operator: 'between', value: '${closeFrom}', valueTo: '${closeTo}' },
          { column: 'owner_employee_id', operator: 'equals', value: '${repEmployeeId}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'weighted' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Weighted pipeline', format: 'currency', decimals: 0 } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // Quota attainment this quarter (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd07-gauge-quota-attainment' },
    {
      kind: 'sql',
      sql: `SELECT round(
         (SELECT sum(c.amount) FROM dash_demo.crm_opportunities c
          WHERE c.stage = 'won'
            AND c.closed_date >= date_trunc('quarter', (SELECT a.as_of FROM dash_demo.as_of a))
            AND c.closed_date <= (SELECT a.as_of FROM dash_demo.as_of a)
            AND c.owner_employee_id = \${repEmployeeId}
         )
       / (SELECT sum(q.quota) FROM dash_demo.rep_quotas q
          WHERE q.quarter_start = date_trunc('quarter', (SELECT a.as_of FROM dash_demo.as_of a))
            AND q.employee_id = \${repEmployeeId}
         ), 4) AS quota_attainment`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { title: 'Quota attainment this quarter', format: 'percent', max: 1.5, bands: [1] } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // Next quarter's pipeline / its quota (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd07-kpi-next-quarter-cover' },
    {
      kind: 'sql',
      sql: `SELECT round(
         (SELECT sum(c.amount) FROM dash_demo.crm_opportunities c
          WHERE c.stage NOT IN ('won', 'lost')
            AND c.expected_close_date >= date_trunc('quarter', (SELECT a.as_of FROM dash_demo.as_of a)) + INTERVAL 3 MONTH
            AND c.expected_close_date < date_trunc('quarter', (SELECT a.as_of FROM dash_demo.as_of a)) + INTERVAL 6 MONTH
            AND c.owner_employee_id = \${repEmployeeId}
         )
       / (SELECT sum(q.quota) FROM dash_demo.rep_quotas q
          WHERE q.quarter_start = date_trunc('quarter', (SELECT a.as_of FROM dash_demo.as_of a)) + INTERVAL 3 MONTH
            AND q.employee_id = \${repEmployeeId}
         ), 2) AS next_quarter_cover`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Next quarter\'s pipeline / its quota' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Open deals by stage, any close date
    { kind: 'pickTable', key: 'w-dd07-chart-deals-by-stage', table: 'dash_demo.crm_opportunities' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'stage', operator: 'not_in', value: 'won, lost' },
          { column: 'owner_employee_id', operator: 'equals', value: '${repEmployeeId}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: ['stage'],
        sort: [{ column: 'count', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Open deals by stage, any close date', type: 'funnel' } },
    { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 5 } },

    // Win rate by lead source
    { kind: 'pickTable', key: 'w-dd07-chart-win-rate-by-lead-source', table: 'dash_demo.crm_opportunities' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'stage', operator: 'in', value: 'won, lost' },
          { column: 'owner_employee_id', operator: 'equals', value: '${repEmployeeId}' },
        ],
        summarize: [{ aggregation: 'PERCENT', where: { column: 'stage', operator: 'equals', value: 'won' } }],
        groupBy: ['lead_source'],
        sort: [{ column: 'pct_of_rows_won', direction: 'DESC' }],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'Win rate by lead source', numbers: [{ field: 'pct_of_rows_won', name: 'Win rate %' }] },
    },
    { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 5 } },

    // Open deals closing in the window
    { kind: 'pickTable', key: 'w-dd07-table-open-deals', table: 'dash_demo.crm_opportunities' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'stage', operator: 'not_in', value: 'won, lost' },
          { column: 'expected_close_date', operator: 'between', value: '${closeFrom}', valueTo: '${closeTo}' },
          { column: 'owner_employee_id', operator: 'equals', value: '${repEmployeeId}' },
        ],
        sort: [{ column: 'expected_close_date', direction: 'ASC' }],
      },
    },
    { kind: 'displayConfig', widget: 'tabulator', config: { title: 'Open deals closing in the window' } },
    { kind: 'place', grid: { x: 0, y: 9, w: 12, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
