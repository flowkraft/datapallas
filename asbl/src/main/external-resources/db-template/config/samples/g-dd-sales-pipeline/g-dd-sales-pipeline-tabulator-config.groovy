tabulator('tabulator_crm_opportunities_deals') {
  currency 'EUR'
  options {
    layout 'fitColumns'
    autoColumns true
    theme 'modern'
    initialSort([
      [
        column: 'expected_close_date',
        dir: 'asc'
      ]
    ])
  }
}
