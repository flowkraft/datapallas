// ═══════════════════════════════════════════════════════════════════════════
// Sales Pipeline — the deals the sales team is working on
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per deal, with the account it is for and the rep who
// owns it. Deals counts deals, DealValue adds up their amount.
//
// Joins: cube_demo.crm_accounts on account_id and cube_demo.crm_sales_reps on
// rep_id, both manyToOne. The generator writes them as LEFT joins, so a deal
// whose account or rep is missing still counts.
//
// What it can answer:
//   - how many deals there are and what they are worth (Deals, DealValue);
//   - where they stand (Stage, DealType), where they came from (LeadSource);
//   - how they arrive and close over time (CreatedDate, ExpectedCloseDate and
//     CloseDate, each readable by day, week, month, quarter or year — only the
//     646 closed deals have a CloseDate);
//   - what we win and what is still open, in the same answer as the total
//     (WonDeals, LostDeals, ClosedDeals, WonValue, OpenPipeline), and the rate
//     between them (WinRate, worked out from two other measures);
//   - whose deals they are and where (Rep, Region, Quota, Account, Industry,
//     AccountTier, the account_place drill from country down to city);
//   - deal size by account tier — Strategic accounts buy at roughly nine times
//     the size a Small account does.
//
// Data: cube_demo.crm_deals (1,200 deals), cube_demo.crm_accounts (60) and
// cube_demo.crm_sales_reps (12).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.crm_deals'
  label 'Sales Pipeline'
  description 'Deals, what they are worth, and how many of them we win'
  currency 'EUR'

  join('cube_demo.crm_accounts') {
    label 'Accounts'
    description 'The account the deal is for'
    on '${table}.account_id = cube_demo.crm_accounts.account_id'
    relationship 'manyToOne'
  }
  join('cube_demo.crm_sales_reps') {
    label 'Sales Reps'
    description 'The rep who owns the deal'
    on '${table}.rep_id = cube_demo.crm_sales_reps.rep_id'
    relationship 'manyToOne'
  }

  dimension('DealId') {
    label 'Deal Id'
    description 'The deal number'
    sql '${table}.deal_id'
    type 'number'
    primaryKey true
  }
  dimension('DealName') {
    label 'Deal'
    description 'The deal name'
    sql '${table}.deal_name'
    type 'string'
  }
  dimension('Stage') {
    label 'Stage'
    description 'How far the deal has got: Prospecting, Qualification, Proposal, Negotiation, Closed Won, Closed Lost'
    sql '${table}.stage'
    type 'string'
  }
  dimension('LeadSource') {
    label 'Lead Source'
    description 'Where the deal came from: Website, Referral, Outbound, Partner or Trade Show'
    sql '${table}.lead_source'
    type 'string'
  }
  dimension('DealType') {
    label 'Deal Type'
    description 'New business or a renewal'
    sql '${table}.deal_type'
    type 'string'
  }
  dimension('ProbabilityPct') {
    label 'Probability %'
    description 'How likely the deal is to close, as the rep sees it'
    sql '${table}.probability_pct'
    type 'number'
  }
  dimension('CreatedDate') {
    label 'Created Date'
    description 'The day the deal was created'
    sql '${table}.created_date'
    type 'time'
  }
  dimension('ExpectedCloseDate') {
    label 'Expected Close Date'
    description 'The day the deal is expected to close — set on every deal, open ones included'
    sql '${table}.expected_close_date'
    type 'time'
  }
  dimension('CloseDate') {
    label 'Close Date'
    description 'The day the deal was won or lost. Empty while the deal is still open'
    sql '${table}.close_date'
    type 'time'
  }
  dimension('Account') {
    label 'Account'
    description 'The account the deal is for'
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
  dimension('AccountCity') {
    label 'Account City'
    description 'The city the account is in'
    sql 'cube_demo.crm_accounts.city'
    type 'string'
  }
  dimension('Employees') {
    label 'Employees'
    description 'How many people the account employs'
    sql 'cube_demo.crm_accounts.employees'
    type 'number'
  }
  dimension('Rep') {
    label 'Rep'
    description 'The rep who owns the deal'
    sql 'cube_demo.crm_sales_reps.name'
    type 'string'
  }
  dimension('Region') {
    label 'Region'
    description 'The region the rep covers'
    sql 'cube_demo.crm_sales_reps.region'
    type 'string'
  }
  dimension('RepHireDate') {
    label 'Rep Hire Date'
    description 'The day the rep was hired'
    sql 'cube_demo.crm_sales_reps.hire_date'
    type 'time'
  }
  dimension('Quota') {
    label 'Quota'
    description 'What the rep is asked to sell'
    sql 'cube_demo.crm_sales_reps.quota_amount'
    type 'number'
  }

  measure('Deals') {
    label 'Deals'
    description 'How many deals there are'
    type 'count'
  }
  measure('DealValue') {
    label 'Deal Value'
    description 'What those deals are worth, added up'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
  }
  measure('AvgDealSize') {
    label 'Average Deal Size'
    description 'What a deal is worth on average'
    sql '${table}.amount'
    type 'average'
    format 'currency'
  }
  measure('WonDeals') {
    label 'Won Deals'
    description 'Deals we won'
    type 'count'
    where "\${table}.stage = 'Closed Won'"
  }
  measure('LostDeals') {
    label 'Lost Deals'
    description 'Deals we lost'
    type 'count'
    where "\${table}.stage = 'Closed Lost'"
  }
  measure('ClosedDeals') {
    label 'Closed Deals'
    description 'Deals that are decided, won or lost'
    type 'count'
    where "\${table}.stage IN ('Closed Won', 'Closed Lost')"
  }
  measure('WonValue') {
    label 'Won Value'
    description 'What the won deals are worth'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage = 'Closed Won'"
  }
  measure('OpenPipeline') {
    label 'Open Pipeline'
    description 'What the deals that are still open are worth'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
    where "\${table}.stage NOT IN ('Closed Won', 'Closed Lost')"
  }
  measure('WinRate') {
    label 'Win Rate'
    description 'Won deals as a percentage of the deals that are decided'
    sql '100.0 * ${WonDeals} / NULLIF(${ClosedDeals}, 0)'
    type 'calculated'
  }
  measure('Accounts') {
    label 'Accounts'
    description 'How many different accounts have a deal'
    sql '${table}.account_id'
    type 'countUnique'
  }
  measure('Reps') {
    label 'Reps'
    description 'How many different reps own a deal'
    sql '${table}.rep_id'
    type 'countUnique'
  }

  segment('open') {
    label 'Still open'
    description 'Deals that are neither won nor lost yet'
    where "\${table}.stage NOT IN ('Closed Won', 'Closed Lost')"
  }
  segment('won') {
    label 'Won'
    description 'Deals we won'
    where "\${table}.stage = 'Closed Won'"
  }
  segment('lost') {
    label 'Lost'
    description 'Deals we lost'
    where "\${table}.stage = 'Closed Lost'"
  }
  segment('strategic') {
    label 'Strategic accounts'
    description 'Deals for the accounts in the Strategic tier'
    where "cube_demo.crm_accounts.account_tier = 'Strategic'"
  }

  hierarchy('account_place') {
    label 'Account Place'
    description 'The account country first, then the city inside it'
    levels 'AccountCountry', 'AccountCity'
  }
}
