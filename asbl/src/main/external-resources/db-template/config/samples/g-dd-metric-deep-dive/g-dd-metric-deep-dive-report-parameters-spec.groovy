reportParameters {
  parameter('metric') {
    label 'Metric'
    type 'string'
    control 'radio'
    choices {
      choice 'Revenue'
      choice 'Orders'
      choice 'New customers'
      choice 'Tickets'
      choice 'Payroll cost'
    }
    defaultValue 'Revenue'
    required true
  }
}
