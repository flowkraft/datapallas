// Dashboard Demo 21, Support Operations, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-support-operations',
  nn: 21,
  title: 'Support Operations',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'Priority', asks: 'list', choices: 'urgent=Urgent, high=High, normal=Normal, low=Low', pick: 'several' },
        { label: 'Team', asks: 'list', choices: 'Tier 1, Technical, Billing, Returns' },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd21-text-title',
      text: `## Support Operations

Mondays 09:00-11:00 are the peak - 1,059 tickets in those three cells against 83.33 for an average hour of the week - and urgent SLA breaches spiked in June 2026 with the checkout bug: 26.32% of that month's urgent tickets breached against 8.64% in every other month, 3.05 times the rate. The queue itself is small and slightly growing: 127 open, of which 40 are urgent or high and the oldest has been waiting 45 days, and over the 142 full weeks 13,868 tickets came in against 13,770 resolved.

How much is open, what came in this week and how fast we answer, then when the load comes - which sets the rota - then whether the backlog grows and where it sits, then the tickets to assign this morning. **Open means the queue as it stands**: a ticket nobody has resolved or closed yet. The weekly line shows whole weeks only, so the last three days of a part week do not read as a collapse.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // Open tickets
    { kind: 'pickCube', key: 'w-dd21-kpi-open-tickets', cubeId: 'dd-support' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: [],
        measures: ['OpenTickets'],
        follows: [{ member: 'Priority', operator: 'in', filter: 'priority' }, { member: 'Team', operator: 'equals', filter: 'team' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Open tickets' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 3, h: 3 } },

    // Opened in the last 7 days (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd21-kpi-opened-last-7-days', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT count(*) AS opened_last_7_days
FROM dash_demo.support_tickets t
WHERE true
  AND t.priority IN (\${priority})
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
  AND t.opened_ts > (SELECT a.as_of FROM dash_demo.as_of a) - INTERVAL 7 DAY
  AND t.opened_ts < (SELECT a.as_of FROM dash_demo.as_of a) + INTERVAL 1 DAY`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Opened in the last 7 days' } },
    { kind: 'place', grid: { x: 3, y: 1, w: 3, h: 3 } },

    // Average first response, minutes
    { kind: 'pickCube', key: 'w-dd21-kpi-average-first-response', cubeId: 'dd-support' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: [],
        measures: ['AvgFirstResponseMinutes'],
        follows: [{ member: 'Priority', operator: 'in', filter: 'priority' }, { member: 'Team', operator: 'equals', filter: 'team' }],
      },
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Average first response, minutes' } },
    { kind: 'place', grid: { x: 6, y: 1, w: 3, h: 3 } },

    // SLA met
    { kind: 'pickTable', key: 'w-dd21-gauge-sla-met', table: 'dash_demo.support_tickets' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'priority', operator: 'in', value: '${priority}' },
          { column: 'agent.team', operator: 'equals', value: '${team}' },
        ],
        summarize: [{ aggregation: 'PERCENT', where: { column: 'sla_breached', operator: 'equals', value: 'false' } }],
      },
    },
    { kind: 'look', at: 'finetune', sees: ['LEFT JOIN "dash_demo"."support_agents"'] },
    { kind: 'visualizeAs', widget: 'gauge' },
    { kind: 'displayConfig', widget: 'gauge', config: { title: 'SLA met', min: 75, bands: [85, 90] } },
    { kind: 'place', grid: { x: 9, y: 1, w: 3, h: 3 } },

    // Tickets by weekday and hour
    { kind: 'pickTable', key: 'w-dd21-pivot-tickets-weekday-hour', table: 'dash_demo.support_tickets' },
    {
      kind: 'visualQuery',
      query: {
        filters: [
          { column: 'priority', operator: 'in', value: '${priority}' },
          { column: 'agent.team', operator: 'equals', value: '${team}' },
        ],
        summarize: [{ aggregation: 'COUNT', field: '*' }],
        groupBy: [{ column: 'opened_ts', by: 'day-of-week' }, { column: 'opened_ts', by: 'hour-of-day' }],
      },
    },
    { kind: 'visualizeAs', widget: 'pivot' },
    {
      kind: 'displayConfig',
      widget: 'pivot',
      config: {
        title: 'Tickets by weekday and hour',
        rows: ['opened_ts'],
        cols: ['opened_hour'],
        values: ['count'],
        heat: 'heatmap',
        colTotals: false,
      },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 12, h: 5 } },

    // Created vs resolved per week (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd21-chart-created-vs-resolved-per-week', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT week,
       sum(created) AS created,
       sum(resolved) AS resolved
FROM (
  SELECT date_trunc('week', t.opened_ts)::DATE AS week, 1 AS created, 0 AS resolved
  FROM dash_demo.support_tickets t
WHERE true
  AND t.priority IN (\${priority})
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
    AND t.opened_ts >= (SELECT date_trunc('week', min(t2.opened_ts)) + INTERVAL 7 DAY FROM dash_demo.support_tickets t2)
    AND t.opened_ts < date_trunc('week', (SELECT a.as_of FROM dash_demo.as_of a))
  UNION ALL
  SELECT date_trunc('week', t.resolved_ts)::DATE AS week, 0 AS created, 1 AS resolved
  FROM dash_demo.support_tickets t
WHERE true
  AND t.priority IN (\${priority})
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
    AND t.resolved_ts IS NOT NULL
    AND t.resolved_ts >= (SELECT date_trunc('week', min(t2.opened_ts)) + INTERVAL 7 DAY FROM dash_demo.support_tickets t2)
    AND t.resolved_ts < date_trunc('week', (SELECT a.as_of FROM dash_demo.as_of a))
)
GROUP BY week
ORDER BY week`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Created vs resolved per week' } },
    { kind: 'place', grid: { x: 0, y: 9, w: 8, h: 4 } },

    // Open backlog by priority (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd21-chart-open-backlog-by-priority', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT CASE WHEN date_diff('day', t.opened_ts, (SELECT a.as_of FROM dash_demo.as_of a)) <= 2 THEN '1 up to 2 days'
            WHEN date_diff('day', t.opened_ts, (SELECT a.as_of FROM dash_demo.as_of a)) <= 7 THEN '2 3 to 7 days'
            WHEN date_diff('day', t.opened_ts, (SELECT a.as_of FROM dash_demo.as_of a)) <= 30 THEN '3 8 to 30 days'
            ELSE '4 over 30 days' END AS age_band,
       t.priority AS priority,
       count(*) AS open_tickets
FROM dash_demo.support_tickets t
WHERE true
  AND t.priority IN (\${priority})
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
  AND t.status IN ('open', 'pending')
GROUP BY 1, 2
ORDER BY 1, 2`,
    },
    { kind: 'displayConfig', widget: 'chart', config: { title: 'Open backlog by priority' } },
    { kind: 'place', grid: { x: 8, y: 9, w: 4, h: 4 } },

    // Open urgent and high tickets (SQL: it reads several tables together)
    { kind: 'pickTable', key: 'w-dd21-table-open-urgent-and-high', table: 'dash_demo.support_tickets' },
    {
      kind: 'sql',
      sql: `SELECT t.ticket_id AS ticket_id,
       t.priority AS priority,
       t.status AS status,
       t.channel AS channel,
       t.category AS category,
       sa.name AS agent,
       t.opened_ts::DATE AS opened_date,
       date_diff('day', t.opened_ts, (SELECT a.as_of FROM dash_demo.as_of a)) AS days_waiting
FROM dash_demo.support_tickets t
LEFT JOIN dash_demo.support_agents sa ON sa.agent_id = t.agent_id
WHERE true
  AND t.priority IN (\${priority})
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
  AND t.status IN ('open', 'pending')
  AND t.priority IN ('urgent', 'high')
ORDER BY days_waiting DESC, t.ticket_id`,
    },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Open urgent and high tickets',
        pageSize: 10,
        columns: { ticket_id: { title: 'Ticket' }, opened_date: { title: 'Opened' } },
      },
    },
    { kind: 'place', grid: { x: 0, y: 13, w: 12, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
