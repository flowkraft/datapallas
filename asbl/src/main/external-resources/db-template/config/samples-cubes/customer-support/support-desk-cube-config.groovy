// ═══════════════════════════════════════════════════════════════════════════
// Support Desk — the tickets the support desk has taken
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per ticket, with the agent who owns it and the
// account it came from.
//
// Grain: one row per ticket. Tickets counts tickets; the two averages are per
// ticket, and a ticket still open has no resolution time to average.
//
// Joins: cube_demo.support_agents on agent_id and cube_demo.crm_accounts on
// account_id, both manyToOne. The generator writes them as LEFT joins, which
// is what keeps the 41 tickets nobody has picked up yet in the answer.
//
// What it can answer:
//   - how many tickets there are, by Status, Priority, Channel, Category and by
//     the day they were opened or resolved;
//   - how long they take (AvgResolutionHours, AvgFirstResponseMinutes);
//   - how often we miss the SLA, as a count and as a rate (BreachedTickets,
//     BreachRate), and the named filters everyone ticks by name (open,
//     urgent_or_breached, breached);
//   - whether the desk is keeping up: Tickets Last Year and Breached
//     Tickets Last Year read the same days one year back, so a period and
//     the period before it stand side by side (the year so far: 1,394
//     tickets against 1,123, and 504 breaches against 332);
//   - and, now that the agent and the account are in the same cube, the
//     question the desk actually has: who and what is breaching. The breach
//     rate is 42% in Tier 2 against 25-27% elsewhere, 76% on Outage against
//     26-36% elsewhere, and 44% on Urgent; the 22 tickets that are all three at
//     once breach 17 times.
//
// Data: cube_demo.support_tickets (3,000 tickets), cube_demo.support_agents
// (15) and cube_demo.crm_accounts (60).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.support_tickets'
  label 'Support Desk'
  description 'Tickets, how long they take, and how often the SLA is missed'
  currency 'EUR'

  // ── Who sees which rows (story 31) ──
  // An agent sees their own team's tickets, a support manager sees the desk, and
  // an admin or an author sees everything. A share link has nobody behind it, so
  // the first three lines show it nothing; the fourth lets a link read the whole
  // desk when its author made it with the attribute desk = all, a grant written
  // on the link itself. The four lines are the author's SQL; nothing in the
  // product knows these rules, and the ${dp_} values are bound a moment before
  // the statement runs, never pasted into this text.
  accessFilter '''${table}.agent_id IN (
      SELECT a.agent_id FROM cube_demo.support_agents a
      WHERE a.team = (SELECT b.team FROM cube_demo.support_agents b WHERE b.email = ${dp_user_email}))
  OR 'support-managers' IN (${dp_user_groups})
  OR ${dp_user_role} IN ('admin', 'report-author', 'platform-admin')
  OR 'all' = ${dp_attr_desk}'''

  join('cube_demo.support_agents') {
    label 'Agents'
    description 'The agent who owns the ticket. Empty while nobody has picked it up'
    on '${table}.agent_id = cube_demo.support_agents.agent_id'
    relationship 'manyToOne'
  }
  join('cube_demo.crm_accounts') {
    label 'Accounts'
    description 'The account the ticket came from'
    on '${table}.account_id = cube_demo.crm_accounts.account_id'
    relationship 'manyToOne'
  }

  dimension('TicketId') {
    label 'Ticket'
    description 'The ticket number'
    sql '${table}.ticket_id'
    type 'number'
    primaryKey true
  }
  dimension('Subject') {
    label 'Subject'
    description 'What the ticket says it is about'
    sql '${table}.subject'
    type 'string'
  }
  dimension('Status') {
    label 'Status'
    description 'Open, In Progress, Waiting on Customer, Resolved or Closed'
    sql '${table}.status'
    type 'string'
  }
  dimension('Priority') {
    label 'Priority'
    description 'Low, Normal, High or Urgent'
    sql '${table}.priority'
    type 'string'
  }
  dimension('Channel') {
    label 'Channel'
    description 'How the ticket reached us'
    sql '${table}.channel'
    type 'string'
  }
  dimension('Category') {
    label 'Category'
    description 'What the ticket is about'
    sql '${table}.category'
    type 'string'
  }
  dimension('OpenedDate') {
    label 'Opened'
    description 'The day the ticket was opened'
    sql '${table}.opened_date'
    type 'time'
  }
  dimension('ResolvedDate') {
    label 'Resolved'
    description 'The day the ticket was resolved. Empty while it is still open'
    sql '${table}.resolved_date'
    type 'time'
  }
  dimension('SlaBreached') {
    label 'SLA Breached'
    description '1 when the ticket is already past its SLA, 0 when it is not'
    sql '${table}.sla_breached'
    type 'number'
  }
  dimension('Agent') {
    label 'Agent'
    description 'The agent who owns the ticket. Empty while nobody has picked it up'
    sql 'cube_demo.support_agents.name'
    type 'string'
  }
  dimension('Team') {
    label 'Team'
    description 'The team the agent is in: Tier 1, Tier 2, Billing or Onboarding'
    sql 'cube_demo.support_agents.team'
    type 'string'
  }
  dimension('Account') {
    label 'Account'
    description 'The account the ticket came from'
    sql 'cube_demo.crm_accounts.name'
    type 'string'
  }
  dimension('Industry') {
    label 'Industry'
    description 'The industry the account is in'
    sql 'cube_demo.crm_accounts.industry'
    type 'string'
  }
  dimension('AccountTier') {
    label 'Account Tier'
    description 'How big the account is: Small, Mid-Market, Enterprise or Strategic'
    sql 'cube_demo.crm_accounts.account_tier'
    type 'string'
  }
  dimension('AccountCountry') {
    label 'Account Country'
    description 'The country the account is in'
    sql 'cube_demo.crm_accounts.country'
    type 'string'
  }

  measure('Tickets') {
    label 'Tickets'
    description 'How many tickets there are'
    type 'count'
  }
  measure('AvgResolutionHours') {
    label 'Average Resolution Hours'
    description 'How long a resolved ticket took, on average. Tickets still open do not count'
    sql '${table}.resolution_hours'
    type 'average'
  }
  measure('AvgFirstResponseMinutes') {
    label 'Average First Response Minutes'
    description 'How long the first answer took, on average. Tickets with no answer yet do not count'
    sql '${table}.first_response_minutes'
    type 'average'
  }
  measure('BreachedTickets') {
    label 'Breached Tickets'
    description 'Tickets that are already past their SLA'
    type 'count'
    where "\${table}.sla_breached = 1"
  }
  measure('BreachRate') {
    label 'Breach Rate'
    description "Breached tickets as a share of all the tickets in the answer, a fraction from 0.0 to 1.0 shown as a percentage. PICK THIS WHEN: comparing teams or categories, where the counts alone say nothing because the teams are not the same size. It follows the filters: with Team = Tier 2, it is Tier 2's own rate"
    sql '1.0 * ${BreachedTickets} / NULLIF(${Tickets}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('TicketsLastYear') {
    label 'Tickets Last Year'
    description 'The same question over the same days one year earlier. PICK THIS WHEN: the answer is about a period - a date filter or a date down the side - and the question is whether it is more or less than last year. Without any date it is one number: the whole of the period asked about, moved back a year'
    sql '${Tickets}'
    type 'calculated'
    earlierBy '1 year'
  }
  measure('BreachedTicketsLastYear') {
    label 'Breached Tickets Last Year'
    description 'The breaches of the same days one year earlier. PICK THIS WHEN: comparing this year with last, where the volume alone does not say whether the desk is keeping up'
    sql '${BreachedTickets}'
    type 'calculated'
    earlierBy '1 year'
  }
  measure('Accounts') {
    label 'Accounts'
    description 'How many different accounts have a ticket'
    sql '${table}.account_id'
    type 'countUnique'
  }

  segment('open') {
    label 'Still open'
    description 'Tickets nobody has resolved or closed yet'
    where "\${table}.status IN ('Open', 'In Progress', 'Waiting on Customer')"
  }
  segment('urgent_or_breached') {
    label 'Urgent or past SLA'
    description 'Tickets marked Urgent, and tickets whose SLA is already breached'
    where "\${table}.priority = 'Urgent' OR \${table}.sla_breached = 1"
  }
  segment('breached') {
    label 'Past SLA'
    description 'Tickets whose SLA is already breached'
    where "\${table}.sla_breached = 1"
  }
}
