// Dashboard Demo 13, Invoices & Billing, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-invoices',
  nn: 13,
  title: 'Invoices & Billing',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'Status', column: 'dash_demo.invoices.status', pick: 'several' },
        {
          label: 'Customer',
          id: 'customerId',
          asks: 'list',
          values: 'integer',
          choices: `SELECT c.customer_id, c.name
FROM dash_demo.customers c
WHERE EXISTS (SELECT 1 FROM dash_demo.invoices i WHERE i.customer_id = c.customer_id)
ORDER BY c.name`,
        },
        { label: 'Issued from', id: 'issuedFrom', asks: 'day', startsWith: '{dataToday:startOf year}', required: true },
        { label: 'Issued to', id: 'issuedTo', asks: 'day', startsWith: '{dataToday}', required: true },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd13-text-title',
      text: `## Invoices & Billing

September billing is 1,098,189.32 - 98.9% of it from trade orders and 1.1% from Care plans - against 827,603.01 collected; 12.3% of the 1,637,606.29 still open is overdue.

The four numbers are the position: the first two always read the data's own month, and the open and overdue amounts are everything owed, whatever the filters say. The filters narrow the charts and the list. Invoices are one per trade order and one a month per Care-plan subscriber; consumer orders are paid at checkout and are never invoiced.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Billed this month
    { kind: 'pickTable', key: 'w-dd13-kpi-billed-this-month', table: 'dash_demo.invoices' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'billed', formula: 'amount + tax_amount' }],
        filters: [{ column: 'issue_date', operator: 'this_month' }],
        summarize: [{ aggregation: 'SUM', field: 'billed' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['AS "billed_sum"', 'WHERE "issue_date"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Billed this month', currency: 'EUR' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 2 } },

    // Collected this month
    { kind: 'pickTable', key: 'w-dd13-kpi-collected-this-month', table: 'dash_demo.invoice_payments' },
    {
      kind: 'visualQuery',
      query: { filters: [{ column: 'paid_date', operator: 'this_month' }], summarize: [{ aggregation: 'SUM', field: 'amount' }] },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Collected this month' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 2 } },

    // Open amount
    { kind: 'pickCube', key: 'w-dd13-kpi-open-amount', cubeId: 'dd-finance' },
    { kind: 'cubeFields', cube: { dimensions: [], measures: ['OpenAmount'] } },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Open amount' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 2 } },

    // Overdue amount
    { kind: 'pickTable', key: 'w-dd13-kpi-overdue-amount', table: 'dash_demo.invoices' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'billed', formula: 'amount + tax_amount' }],
        filters: [{ column: 'status', operator: 'equals', value: 'overdue' }],
        summarize: [{ aggregation: 'SUM', field: 'billed' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Overdue amount' } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 2 } },

    // Billed per month by status
    { kind: 'pickCube', key: 'w-dd13-chart-billed-per-month-by-status', cubeId: 'dd-finance' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: ['IssuedAt', 'Status'],
        measures: ['Billed'],
        granularities: { IssuedAt: 'month' },
        follows: [
          { member: 'IssuedAt', operator: 'between', filter: 'issuedFrom', filterTo: 'issuedTo' },
          { member: 'Status', operator: 'in', filter: 'status' },
        ],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { type: 'bar', stacked: 'on' } },
    { kind: 'place', grid: { x: 0, y: 3, w: 8, h: 4 } },

    // Billed by source: trade orders vs Care plans
    { kind: 'pickTable', key: 'w-dd13-chart-billed-by-source', table: 'dash_demo.invoices' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'billed', formula: 'amount + tax_amount' }],
        filters: [
          { column: 'issue_date', operator: 'between', value: '${issuedFrom}', valueTo: '${issuedTo}' },
          { column: 'status', operator: 'in', value: '${status}' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        summarize: [{ aggregation: 'SUM', field: 'billed', as: 'share' }],
        groupBy: ['source'],
        sort: [{ column: 'billed_sum_pct', direction: 'DESC' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Billed by source: trade orders vs Care plans', type: 'doughnut' } },
    { kind: 'place', grid: { x: 8, y: 3, w: 4, h: 4 } },

    // Top 10 customers by billed amount
    { kind: 'pickCube', key: 'w-dd13-chart-top-10-customers-by-billed', cubeId: 'dd-finance' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: ['Customer'],
        measures: ['Billed'],
        limit: 10,
        follows: [
          { member: 'IssuedAt', operator: 'between', filter: 'issuedFrom', filterTo: 'issuedTo' },
          { member: 'Status', operator: 'in', filter: 'status' },
        ],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Top 10 customers by billed amount', type: 'row' } },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 4 } },

    // Invoices
    { kind: 'pickTable', key: 'w-dd13-table-invoices', table: 'dash_demo.invoices' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'issue_date', operator: 'between', value: '${issuedFrom}', valueTo: '${issuedTo}' },
          { column: 'status', operator: 'in', value: '${status}' },
          { column: 'customer_id', operator: 'equals', value: '${customerId}' },
        ],
        sort: [{ column: 'issue_date', direction: 'DESC' }],
        limit: 5000,
      },
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Invoices',
        pageSize: 12,
        columns: {
          invoice_no: { title: 'Invoice' },
          issue_date: { title: 'Issued' },
          due_date: { title: 'Due' },
          tax_amount: { title: 'Tax' },
        },
      },
    },
    { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
