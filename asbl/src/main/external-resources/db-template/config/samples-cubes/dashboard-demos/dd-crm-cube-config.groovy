// ═══════════════════════════════════════════════════════════════════════════
// Demo CRM — the sales opportunities, open, won and lost
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per opportunity, with the customer it is for and the
// salesperson who owns it.
//
// Grain: one opportunity. Opportunities counts them all; Won and Lost count the
// closed ones by how they ended; Won Amount and Pipeline sum the deal amounts
// of the won ones and of the ones still open.
//
// Joins, both manyToOne, so no measure is multiplied: dash_demo.customers on
// customer_id, and dash_demo.employees on owner_employee_id, the salesperson.
// The generator writes them as LEFT joins.
//
// Win Rate is a measure of measures (type 'calculated'): the won opportunities as
// a share of the closed ones, won or lost. The open ones are not in it, because
// nobody knows yet how they end. That is the demo data's own definition.
//
// What it can answer: which lead source wins most often, how much is still in
// the pipeline and at which stage, which salesperson closes, by created or
// closed month, quarter or year.
//
// Data: dash_demo.crm_opportunities (2,400 opportunities created between
// 2024-01-01 and 2026-09-30): 718 won for 14,579,254.00, 1,397 lost, so a win
// rate of 33.95%; 285 still open, worth 5,255,334.00.
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'dash_demo.crm_opportunities'
  label 'Demo CRM'
  description 'Opportunities won, lost and still open, win rate and pipeline, by lead source, stage, salesperson and month'
  currency 'EUR'

  join('dash_demo.customers') {
    label 'Customers'
    description 'The customer the opportunity is for'
    on '${table}.customer_id = dash_demo.customers.customer_id'
    relationship 'manyToOne'
  }
  join('dash_demo.employees') {
    label 'Salespeople'
    description 'The salesperson who owns the opportunity'
    on '${table}.owner_employee_id = dash_demo.employees.employee_id'
    relationship 'manyToOne'
  }

  dimension('OpportunityId') {
    label 'Opportunity'
    description 'The opportunity number'
    sql '${table}.opportunity_id'
    type 'number'
    primaryKey true
  }
  dimension('CreatedAt') {
    label 'Created'
    description 'When the opportunity was opened. Group it by month, quarter or year'
    sql '${table}.created_date'
    type 'time'
  }
  dimension('ClosedAt') {
    label 'Closed'
    description 'When the opportunity was won or lost. Empty while it is still open'
    sql '${table}.closed_date'
    type 'time'
  }
  dimension('Stage') {
    label 'Stage'
    description 'prospecting, qualified, proposal or negotiation while it is open; won or lost once it is closed'
    sql '${table}.stage'
    type 'string'
  }
  dimension('LeadSource') {
    label 'Lead Source'
    description 'Where the lead came from: referral, inbound, outbound, paid_search, event or partner'
    sql '${table}.lead_source'
    type 'string'
  }
  dimension('Salesperson') {
    label 'Salesperson'
    description 'The salesperson who owns the opportunity'
    sql 'dash_demo.employees.name'
    type 'string'
  }
  dimension('Segment') {
    label 'Segment'
    description 'The segment the customer is in: Consumer, SMB or Enterprise'
    sql 'dash_demo.customers.segment'
    type 'string'
  }

  measure('Opportunities') {
    label 'Opportunities'
    description 'How many opportunities there are, open and closed'
    type 'count'
  }
  measure('Won') {
    label 'Won'
    description 'How many opportunities were won'
    type 'count'
    where "\${table}.stage = 'won'"
  }
  measure('Lost') {
    label 'Lost'
    description 'How many opportunities were lost'
    type 'count'
    where "\${table}.stage = 'lost'"
  }
  measure('WinRatePct') {
    label 'Win Rate'
    description 'The won opportunities as a share of the closed ones, won or lost, a fraction from 0.0 to 1.0 shown as a percentage. The open ones are not in it. PICK THIS WHEN: comparing lead sources or salespeople that do not work the same number of deals'
    sql '1.0 * ${Won} / NULLIF(${Won} + ${Lost}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('WonAmount') {
    label 'Won Amount'
    description 'What the won opportunities are worth'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage = 'won'"
  }
  measure('Pipeline') {
    label 'Pipeline'
    description 'What the opportunities still open are worth. PICK THIS WHEN: the question is what may still come in, not what came in'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage NOT IN ('won', 'lost')"
  }

  segment('open') {
    label 'Still open'
    description 'Opportunities nobody has won or lost yet'
    where "\${table}.stage NOT IN ('won', 'lost')"
  }
}
