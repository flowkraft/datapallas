tabulator('tabulator_dd14-table-overdue-invoices') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 12
    paginationCounter 'rows'
    autoColumnsDefinitions([
      [
        field: 'invoice_no',
        title: 'Invoice'
      ]
    ])
  }
  currency 'EUR'
}
