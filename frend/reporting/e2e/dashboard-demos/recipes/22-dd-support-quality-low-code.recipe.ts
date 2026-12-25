// Dashboard Demo 22, Support Quality & Agents (low-code): the low-code twin of 22-dd-support-quality.recipe.ts, as a person builds it in the Canvas (`recipe.ts`).
import type { Recipe } from '../../helpers/dashboard-demos/recipe';

export const recipe: Recipe = {
  id: 'dd-support-quality-low-code',
  nn: 22,
  title: 'Support Quality & Agents (low-code)',
  steps: [
    {
      kind: 'filters',
      filters: [
        { label: 'Team', column: 'dash_demo.support_agents.team', pick: 'buttons' },
        { label: 'From', id: 'dateFrom', asks: 'day', startsWith: '{dataToday:minus 11 months, startOf month}', required: true },
        { label: 'To', id: 'dateTo', asks: 'day', startsWith: '{dataToday}', required: true },
      ],
    },

    // The words that go with it.
    {
      kind: 'addElement',
      element: 'text',
      key: 'w-dd22-text-title',
      text: `## Support Quality & Agents

Chat leaves people happiest and no faster: CSAT 4.4 on chat against 4.07 on the phone, 3.83 by email and 3.67 on the web form, while a ticket takes 60 to 63 hours to resolve whichever channel it arrives on - chat's median, 62.63 hours, is the longest of the four against the web form's 60.28. So chat buys satisfaction, not speed. Every team clears the 90% SLA target, from 90.5% in Billing to 91.5% in Technical, and the 32 agents sit between 3.86 and 4.13 CSAT, so there is no one to single out for coaching.

Quality over time first - CSAT month by month, the SLA against its target from \`kpi_targets\`, and how often a ticket comes back - then the two sides of a channel's service, how fast it resolves and how happy it leaves people, and last the agents themselves. **Click the CSAT column** to sort the leaderboard by satisfaction instead of volume. The boxplot counts resolved tickets only: an open ticket has no resolution time. The window defaults to the last 12 months, the monthly review's own year.`,
    },
    { kind: 'place', grid: { x: 0, y: 0, w: 12, h: 1 } },

    // CSAT per month
    { kind: 'pickCube', key: 'w-dd22-trend-csat', cubeId: 'dd-support' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: ['OpenedAt'],
        measures: ['AvgCsat'],
        granularities: { OpenedAt: 'month' },
        follows: [
          { member: 'Team', operator: 'equals', filter: 'team' },
          { member: 'OpenedAt', operator: 'between', filter: 'dateFrom', filterTo: 'dateTo' },
        ],
      },
    },
    { kind: 'visualizeAs', widget: 'trend' },
    { kind: 'displayConfig', widget: 'trend', config: { title: 'CSAT per month' } },
    { kind: 'place', grid: { x: 0, y: 1, w: 4, h: 3 } },

    // Team SLA vs target (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd22-progress-team-sla' },
    {
      kind: 'sql',
      sql: `SELECT round(count(CASE WHEN NOT t.sla_breached THEN 1 END) / count(*)::DOUBLE
             * 100.0 / (SELECT k.target FROM dash_demo.kpi_targets k WHERE k.area = 'Support' AND k.kpi = 'sla_met'), 4) AS pct_of_target
FROM dash_demo.support_tickets t
WHERE true
  AND t.opened_ts >= \${dateFrom}
  AND t.opened_ts < \${dateTo__next_day}
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})`,
    },
    { kind: 'look', at: 'visual', sees: ['Your SQL does more than clicks can say: it asks another query inside it'] },
    { kind: 'visualizeAs', widget: 'progress' },
    { kind: 'displayConfig', widget: 'progress', config: { title: 'Team SLA vs target', format: 'percent', goal: 1 } },
    { kind: 'place', grid: { x: 4, y: 1, w: 4, h: 3 } },

    // Reopened % (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd22-kpi-reopened' },
    {
      kind: 'sql',
      sql: `SELECT round(count(CASE WHEN t.reopened THEN 1 END) / count(*)::DOUBLE, 4) AS reopened_rate
FROM dash_demo.support_tickets t
WHERE true
  AND t.opened_ts >= \${dateFrom}
  AND t.opened_ts < \${dateTo__next_day}
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})`,
    },
    { kind: 'displayConfig', widget: 'value', config: { title: 'Reopened %' } },
    { kind: 'place', grid: { x: 8, y: 1, w: 4, h: 3 } },

    // Resolution hours by channel (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd22-chart-boxplot-resolution-hours-by-channel' },
    {
      kind: 'sql',
      sql: `SELECT t.channel AS channel,
       round(date_diff('minute', t.opened_ts, t.resolved_ts) / 60.0, 2) AS resolution_hours
FROM dash_demo.support_tickets t
WHERE true
  AND t.opened_ts >= \${dateFrom}
  AND t.opened_ts < \${dateTo__next_day}
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
  AND t.resolved_ts IS NOT NULL
ORDER BY t.channel, resolution_hours`,
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { type: 'boxplot', numbers: [{ field: 'resolution_hours', name: 'Hours to resolve' }] },
    },
    { kind: 'place', grid: { x: 0, y: 4, w: 6, h: 4 } },

    // CSAT by channel
    { kind: 'pickCube', key: 'w-dd22-chart-csat-by-channel', cubeId: 'dd-support' },
    {
      kind: 'cubeFields',
      cube: {
        dimensions: ['Channel'],
        measures: ['AvgCsat'],
        follows: [
          { member: 'Team', operator: 'equals', filter: 'team' },
          { member: 'OpenedAt', operator: 'between', filter: 'dateFrom', filterTo: 'dateTo' },
        ],
      },
    },
    {
      kind: 'displayConfig',
      widget: 'chart',
      config: { title: 'CSAT by channel', numbers: [{ field: 'AvgCsat', name: 'CSAT' }] },
    },
    { kind: 'place', grid: { x: 6, y: 4, w: 6, h: 4 } },

    // Agent leaderboard (SQL: it reads several tables together)
    { kind: 'startQuery', key: 'w-dd22-table-agent-leaderboard' },
    {
      kind: 'sql',
      sql: `SELECT sa.name AS agent,
       sa.team AS team,
       count(*) AS tickets,
       round(avg(date_diff('minute', t.opened_ts, t.resolved_ts) / 60.0), 2) AS avg_resolution_hours,
       round(avg(t.csat_score), 2) AS avg_csat,
       round(100.0 * count(CASE WHEN NOT t.sla_breached THEN 1 END) / count(*), 2) AS sla_met_pct
FROM dash_demo.support_tickets t
JOIN dash_demo.support_agents sa ON sa.agent_id = t.agent_id
WHERE true
  AND t.opened_ts >= \${dateFrom}
  AND t.opened_ts < \${dateTo__next_day}
  AND t.agent_id IN (SELECT sa.agent_id FROM dash_demo.support_agents sa WHERE sa.team = \${team})
GROUP BY sa.name, sa.team
ORDER BY tickets DESC, agent`,
    },
    { kind: 'visualizeAs', widget: 'tabulator' },
    {
      kind: 'displayConfig',
      widget: 'tabulator',
      config: {
        title: 'Agent leaderboard',
        pageSize: 10,
        columns: { avg_resolution_hours: { title: 'Average resolution, hours' }, avg_csat: { title: 'CSAT' } },
      },
    },
    { kind: 'place', grid: { x: 0, y: 8, w: 12, h: 5 } },

    { kind: 'publish' },
  ],
};

export default recipe;
