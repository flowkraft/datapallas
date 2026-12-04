reportParameters {
  parameter('plan') {
    type 'string'
    label 'Plan'
    required false
    control 'multiselect'
    choices 'SELECT DISTINCT s.plan AS value, s.plan AS label FROM dash_demo.subscriptions s ORDER BY label'
  }
}
