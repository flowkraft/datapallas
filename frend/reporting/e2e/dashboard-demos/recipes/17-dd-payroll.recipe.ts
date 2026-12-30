// Dashboard Demo 17, Payroll Cost, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-payroll',
  nn: 17,
  title: 'Payroll Cost',
  steps: [
    { kind: 'settings', settings: { currency: 'EUR' } },
    {
      kind: 'filters',
      filters: [
        {
          label: 'Period',
          asks: 'list',
          values: 'date',
          required: true,
          startsWith: '{dataToday:startOf month}',
          choices: `SELECT DISTINCT CAST(period_month AS VARCHAR) AS value, strftime(period_month, '%Y-%m') AS label
FROM dash_demo.payroll_lines
ORDER BY value DESC`,
        },
        { label: 'Department', column: 'dash_demo.departments.name', pick: 'several' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd17-text-title',
      text: `## Payroll Cost

Payroll grew because Engineering hired: 20 engineers joined in 2025 against 4 who left, 40 people became 56, and of the 17,000.63 a month the department costs more than a year ago, 23,530.06 is the extra people and -6,529.43 is pay - the new engineers came in below its average. Overtime is the other pressure and it is the warehouse's: about 180 hours a month, then 539.9 in November 2025 and 531.3 in December, 2.98 times the rest of the year.

The month first: what it cost, what a person was paid on average, and how many overtime hours it took. Then the trend the month sits in, department by department, and what the bill is made of. The last row is the answer the board asks for - more people, or higher pay - department by department against the same month a year earlier. Pick a **period** to move the month, and one or more **departments** to read a single team. Bonus is paid in March and December, so in any other month its slice of the doughnut is zero.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Payroll cost in the period
    { kind: 'pickTable', key: 'w-dd17-kpi-payroll-cost', table: 'dash_demo.payroll_lines' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'cost', formula: 'gross_pay + employer_taxes + benefits' }],
        filters: [{ column: 'period_month', operator: 'equals', value: '${period}' }],
        summarize: [{ aggregation: 'SUM', field: 'cost' }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."employees"', 'LEFT JOIN "dash_demo"."departments"'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Payroll cost in the period' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 2 } },

    // Average gross pay
    { kind: 'pickTable', key: 'w-dd17-kpi-average-gross-pay', table: 'dash_demo.payroll_lines' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'period_month', operator: 'equals', value: '${period}' }],
        summarize: [{ aggregation: 'AVG', field: 'gross_pay' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average gross pay', format: 'currency' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 2 } },

    // Overtime hours
    { kind: 'pickTable', key: 'w-dd17-kpi-overtime-hours', table: 'dash_demo.payroll_lines' },
    {
      kind: 'visualQuery',
      query: {
        filters: [{ column: 'period_month', operator: 'equals', value: '${period}' }],
        summarize: [{ aggregation: 'SUM', field: 'overtime_hours' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Overtime hours' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 2 } },

    // Cost per month by department
    { kind: 'pickTable', key: 'w-dd17-chart-cost-per-month-by-department', table: 'dash_demo.payroll_lines' },
    {
      kind: 'visualQuery',
      query: {
        computed: [{ name: 'cost', formula: 'gross_pay + employer_taxes + benefits' }],
        summarize: [{ aggregation: 'SUM', field: 'cost' }],
        groupBy: [{ column: 'period_month', by: 'month' }, 'department.name'],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Cost per month by department', type: 'bar', stacked: 'on' } },
    { kind: 'place', grid: { x: 0, y: 3, w: 8, h: 4 } },

    // What the cost is made of (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd17-chart-cost-components', table: 'dash_demo.payroll_lines' },
    {
      kind: 'sql',
      sql: `WITH scope AS (
  SELECT pl.base_pay AS base_pay,
         pl.bonus AS bonus,
         pl.overtime_pay AS overtime_pay,
         pl.employer_taxes AS employer_taxes,
         pl.benefits AS benefits
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  WHERE true
    AND pl.period_month = CAST(\${period} AS DATE)
    AND d.name IN (\${department})
),
totals AS (
  SELECT round(sum(base_pay), 2) AS base_pay,
         round(sum(bonus), 2) AS bonus,
         round(sum(overtime_pay), 2) AS overtime_pay,
         round(sum(employer_taxes), 2) AS employer_taxes,
         round(sum(benefits), 2) AS benefits
  FROM scope
)
SELECT component, amount
FROM (SELECT 1 AS ord, 'Base pay' AS component, base_pay AS amount FROM totals
      UNION ALL SELECT 2, 'Bonus', bonus FROM totals
      UNION ALL SELECT 3, 'Overtime', overtime_pay FROM totals
      UNION ALL SELECT 4, 'Employer taxes', employer_taxes FROM totals
      UNION ALL SELECT 5, 'Benefits', benefits FROM totals)
ORDER BY ord`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'What the cost is made of', type: 'doughnut' } },
    { kind: 'place', grid: { x: 8, y: 3, w: 4, h: 4 } },

    // Warehouse overtime hours per month
    { kind: 'pickTable', key: 'w-dd17-chart-warehouse-overtime-hours', table: 'dash_demo.payroll_lines' },
    {
      kind: 'visualQuery',
      query: {
        without: ['department_name'],
        filters: [{ column: 'department.name', operator: 'equals', value: 'Warehouse' }],
        summarize: [{ aggregation: 'SUM', field: 'overtime_hours' }],
        groupBy: [{ column: 'period_month', by: 'month' }],
      },
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Warehouse overtime hours per month', numbers: [{ field: 'overtime_hours_sum', name: 'Overtime hours' }] } },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 4 } },

    // Cost change by department (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd17-table-cost-change-by-department', table: 'dash_demo.payroll_lines' },
    {
      kind: 'sql',
      sql: `WITH lines AS (
  SELECT d.name AS department,
         date_trunc('month', pl.period_month) AS month,
         pl.gross_pay + pl.employer_taxes + pl.benefits AS cost
  FROM dash_demo.payroll_lines pl
  JOIN dash_demo.employees e ON e.employee_id = pl.employee_id
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  WHERE true
    AND pl.period_month IN (CAST(\${period} AS DATE), CAST(\${period} AS DATE) - INTERVAL 12 MONTH)
    AND d.name IN (\${department})
),
per_month AS (
  SELECT department, month, sum(cost) AS cost, count(*) AS people
  FROM lines
  GROUP BY department, month
),
paired AS (
  SELECT n.department AS department,
         n.people AS people_now,
         p.people AS people_last_year,
         n.cost AS cost_now,
         p.cost AS cost_last_year
  FROM per_month n
  JOIN per_month p
    ON p.department = n.department
   AND p.month = n.month - INTERVAL 12 MONTH
)
SELECT department,
       people_now - people_last_year AS people_change,
       round(cost_now - cost_last_year, 2) AS cost_change,
       round((people_now - people_last_year) * (cost_last_year / people_last_year), 2) AS from_more_people,
       round((cost_now / people_now - cost_last_year / people_last_year) * people_now, 2) AS from_higher_pay
FROM paired
ORDER BY cost_change DESC`,
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Cost change by department',
        columns: {
          people_change: { title: 'People' },
          from_more_people: { title: 'From more people', format: 'currency' },
          from_higher_pay: { title: 'From higher pay', format: 'currency' },
        },
      },
    },
    { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
