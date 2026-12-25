reportParameters {
  parameter('priority') {
    label 'Priority'
    type 'string'
    control 'multiselect'
    choices {
      choice 'urgent', 'Urgent'
      choice 'high', 'High'
      choice 'normal', 'Normal'
      choice 'low', 'Low'
    }
  }
  parameter('team') {
    label 'Team'
    type 'string'
    control 'select'
    choices {
      choice 'Tier 1'
      choice 'Technical'
      choice 'Billing'
      choice 'Returns'
    }
  }
}
