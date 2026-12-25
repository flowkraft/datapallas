tabulator('tabulator_dd17-table-cost-change-by-department') {
  options {
    layout 'fitColumns'
    autoColumns true
    autoColumnsDefinitions([
      [
        field: 'people_change',
        title: 'People'
      ],
      [
        field: 'from_more_people',
        format: 'currency'
      ],
      [
        field: 'from_higher_pay',
        format: 'currency'
      ]
    ])
  }
  currency 'EUR'
}
