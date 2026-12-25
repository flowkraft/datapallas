reportParameters {
  parameter('plan') {
    label 'Plan'
    type 'string'
    control 'multiselect'
    choices 'SELECT DISTINCT "plan" FROM "dash_demo"."subscriptions" WHERE "plan" IS NOT NULL ORDER BY "plan"'
  }
}
