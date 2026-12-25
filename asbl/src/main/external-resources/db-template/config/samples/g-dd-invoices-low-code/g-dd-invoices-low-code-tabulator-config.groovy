tabulator('tabulator_invoices_invoices') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 12
    paginationCounter 'rows'
    initialSort([
      [
        column: 'issue_date',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'invoice_no',
        title: 'Invoice'
      ],
      [
        field: 'issue_date',
        title: 'Issued'
      ],
      [
        field: 'due_date',
        title: 'Due'
      ],
      [
        field: 'tax_amount',
        title: 'Tax'
      ]
    ])
  }
  currency 'EUR'
}
