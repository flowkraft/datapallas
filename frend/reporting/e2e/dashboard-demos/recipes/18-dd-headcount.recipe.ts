// Dashboard Demo 18, Headcount & Attrition, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-headcount',
  nn: 18,
  title: 'Headcount & Attrition',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'Department', column: 'dash_demo.departments.name' },
        {
          label: 'Country',
          asks: 'list',
          choices: `SELECT DISTINCT g.country
FROM dash_demo.employees e
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
ORDER BY g.country`,
        },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd18-text-title',
      text: `## Headcount & Attrition

Customer Support is where people leave: 17.5% a year against 9.64% for the company over the 33 months, 12 leavers from a team that averaged 25 people, and the shortest median tenure of any department at 3.1 years - 8 of its 26 people have been there under a year. Pay is the likely reason: at L1, where 10 of those 26 sit, it pays 81.7% of what everyone else at that level is paid, a median of 27,891 against 32,270; pooled over L1 to L3 it is 92.02%.

The size and the flow first: how many people there are, how many joined this year and how many left. Then the shape of it - headcount month by month, and the attrition rate each department runs over the 33 months, annualised, with the leavers it stands on in brackets. The bottom row is the two likely reasons side by side: what the same level is paid inside Customer Support and outside it, and how long people stay. Pick a **department** or a **country** to narrow the page; the salary boxes stay company-wide, because they are the comparison itself.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Headcount (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-kpi-headcount' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS headcount
FROM dash_demo.employees e
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND d.name = \${department}
  AND g.country = \${country}
  AND e.hire_date <= (SELECT a.as_of FROM dash_demo.as_of a)
  AND (e.termination_date IS NULL OR e.termination_date > (SELECT a.as_of FROM dash_demo.as_of a))`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it reads several tables together (JOIN)'] },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 2 } },

    // Hires YTD (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-kpi-hires-ytd' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS hires_ytd
FROM dash_demo.employees e
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND d.name = \${department}
  AND g.country = \${country}
  AND e.hire_date >= CAST(date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) AS DATE)
  AND e.hire_date <= (SELECT a.as_of FROM dash_demo.as_of a)`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Hires YTD' } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 2 } },

    // Leavers YTD (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-kpi-leavers-ytd' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS leavers_ytd
FROM dash_demo.employees e
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND d.name = \${department}
  AND g.country = \${country}
  AND e.termination_date >= CAST(date_trunc('year', (SELECT a.as_of FROM dash_demo.as_of a)) AS DATE)
  AND e.termination_date <= (SELECT a.as_of FROM dash_demo.as_of a)`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Leavers YTD' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 2 } },

    // Headcount over time (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-chart-headcount-over-time' },
    {
      kind: 'sql',
      sql: `WITH months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(CAST(x.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 32) AS x(i)
)
SELECT strftime(m.month, '%Y-%m') AS month,
       count(*) AS headcount
FROM months m
JOIN dash_demo.employees e
  ON e.hire_date <= m.month + to_months(1) - to_days(1)
 AND (e.termination_date IS NULL OR e.termination_date > m.month + to_months(1) - to_days(1))
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND d.name = \${department}
  AND g.country = \${country}
GROUP BY m.month
ORDER BY m.month`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Headcount over time' } },
    { kind: 'place', grid: { x: 0, y: 3, w: 8, h: 4 } },

    // Attrition a year, over the 33 months (leavers in brackets) (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-chart-attrition-by-department' },
    {
      kind: 'sql',
      sql: `WITH scope AS (
  SELECT e.department_id AS department_id,
         d.name AS department,
         e.hire_date AS hire_date,
         e.termination_date AS termination_date
  FROM dash_demo.employees e
  JOIN dash_demo.departments d ON d.department_id = e.department_id
  JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
  WHERE true
    AND d.name = \${department}
    AND g.country = \${country}
),
grouped AS (
  SELECT CASE WHEN (SELECT count(*) FROM dash_demo.employees e2
                    WHERE e2.department_id = s.department_id
                      AND e2.termination_date IS NOT NULL) >= 8
              THEN s.department ELSE 'Other departments' END AS department,
         s.hire_date AS hire_date,
         s.termination_date AS termination_date
  FROM scope s
),
months AS (
  SELECT CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(CAST(x.i AS INTEGER)) AS DATE) AS month
  FROM generate_series(0, 32) AS x(i)
),
heads AS (
  SELECT gr.department AS department, m.month AS month, count(*) AS heads
  FROM months m
  JOIN grouped gr
    ON gr.hire_date <= m.month + to_months(1) - to_days(1)
   AND (gr.termination_date IS NULL OR gr.termination_date > m.month + to_months(1) - to_days(1))
  GROUP BY gr.department, m.month
),
average_heads AS (
  SELECT department, avg(heads) AS avg_heads FROM heads GROUP BY department
),
leavers AS (
  SELECT department, count(*) AS leavers
  FROM grouped
  WHERE termination_date >= CAST(date_trunc('month', (SELECT a.as_of FROM dash_demo.as_of a)) - to_months(32) AS DATE)
    AND termination_date <= (SELECT a.as_of FROM dash_demo.as_of a)
  GROUP BY department
)
SELECT a.department || ' (' || coalesce(l.leavers, 0) || ')' AS department,
       round(100.0 * coalesce(l.leavers, 0) / a.avg_heads * 12.0 / 33.0, 2) AS attrition_pct
FROM average_heads a
LEFT JOIN leavers l ON l.department = a.department
ORDER BY attrition_pct DESC`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Attrition a year, over the 33 months (leavers in brackets)',
        type: 'row',
        numbers: [{ field: 'attrition_pct', name: 'Attrition % a year' }],
      },
    },
    { kind: 'place', grid: { x: 8, y: 3, w: 4, h: 4 } },

    // Salary by level: Customer Support against everyone else (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-chart-boxplot-salary-by-level' },
    {
      kind: 'sql',
      sql: `SELECT e.level || ' - ' || CASE WHEN d.name = 'Customer Support'
                                THEN 'Customer Support' ELSE 'Everyone else' END AS level_and_side,
       e.base_salary_annual AS base_salary_annual
FROM dash_demo.employees e
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND g.country = \${country}
  AND e.hire_date <= (SELECT a.as_of FROM dash_demo.as_of a)
  AND (e.termination_date IS NULL OR e.termination_date > (SELECT a.as_of FROM dash_demo.as_of a))
  AND e.level IN ('L1', 'L2', 'L3')
ORDER BY level_and_side, base_salary_annual`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: {
        title: 'Salary by level: Customer Support against everyone else',
        type: 'boxplot',
        numbers: [{ field: 'base_salary_annual', name: 'Base salary' }],
        currency: 'EUR',
      },
    },
    { kind: 'place', grid: { x: 0, y: 7, w: 6, h: 4 } },

    // How long people have stayed (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd18-chart-tenure-bins' },
    {
      kind: 'sql',
      sql: `SELECT CASE WHEN (SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date < 365 THEN '0-1 years'
            WHEN (SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date < 730 THEN '1-2 years'
            WHEN (SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date < 1095 THEN '2-3 years'
            WHEN (SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date < 1825 THEN '3-5 years'
            WHEN (SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date < 3650 THEN '5-10 years'
            ELSE '10+ years' END AS tenure,
       count(*) AS people
FROM dash_demo.employees e
JOIN dash_demo.departments d ON d.department_id = e.department_id
JOIN dash_demo.geo_cities g ON g.city_id = e.city_id
WHERE true
  AND d.name = \${department}
  AND g.country = \${country}
  AND e.hire_date <= (SELECT a.as_of FROM dash_demo.as_of a)
  AND (e.termination_date IS NULL OR e.termination_date > (SELECT a.as_of FROM dash_demo.as_of a))
GROUP BY tenure
ORDER BY min((SELECT a.as_of FROM dash_demo.as_of a) - e.hire_date)`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'How long people have stayed' } },
    { kind: 'place', grid: { x: 6, y: 7, w: 6, h: 4 } },

    { kind: 'publish' },
  ],
};

export default recipe;
