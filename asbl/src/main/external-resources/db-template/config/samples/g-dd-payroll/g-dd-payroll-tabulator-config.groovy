tabulator('tabulator_payroll_lines_department') {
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
}
