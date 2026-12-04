reportParameters {
  parameter('priority') {
    type 'string'
    label 'Priority'
    required false
    control 'multiselect'
    choices {
      choice 'urgent', 'Urgent'
      choice 'high', 'High'
      choice 'normal', 'Normal'
      choice 'low', 'Low'
    }
  }
  parameter('team') {
    type 'string'
    label 'Team'
    required false
    control 'select'
    choices {
      choice '', '-- All teams --'
      choice 'Tier 1'
      choice 'Technical'
      choice 'Billing'
      choice 'Returns'
    }
  }
}
