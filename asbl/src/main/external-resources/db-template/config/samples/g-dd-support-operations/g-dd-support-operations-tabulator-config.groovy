tabulator('tabulator_support_tickets_high') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    autoColumnsDefinitions([
      [
        field: 'ticket_id',
        title: 'Ticket'
      ],
      [
        field: 'opened_date',
        title: 'Opened'
      ]
    ])
  }
}
