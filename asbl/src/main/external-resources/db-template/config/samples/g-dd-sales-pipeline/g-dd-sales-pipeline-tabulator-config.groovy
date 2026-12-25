tabulator('tabulator_crm_opportunities_deals') {
  options {
    layout 'fitColumns'
    autoColumns true
    initialSort([
      [
        column: 'expected_close_date',
        dir: 'asc'
      ]
    ])
  }
  currency 'EUR'
}
