reportParameters {
  parameter('metric') {
    type 'string'
    label 'Metric'
    defaultValue 'Revenue'
    required true
    control 'radio'
    choices {
      choice 'Revenue'
      choice 'Orders'
      choice 'New customers'
      choice 'Tickets'
      choice 'Payroll cost'
    }
  }
}
