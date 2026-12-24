tabulator('tabulator_invoices_invoices') {
  currency 'EUR'
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 12
    theme 'simple'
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
}
