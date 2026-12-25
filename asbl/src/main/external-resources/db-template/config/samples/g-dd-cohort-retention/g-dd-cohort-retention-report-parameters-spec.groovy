reportParameters {
  parameter('customerType') {
    label 'Customer type'
    type 'string'
    control 'radio'
    choices {
      choice 'all', 'All'
      choice 'business'
      choice 'consumer'
    }
    defaultValue 'all'
    required true
  }
}
