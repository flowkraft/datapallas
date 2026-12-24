tabulator('tabulator_orders_orders') {
  currency 'EUR'
  options {
    layout 'fitColumns'
    autoColumns true
    autoColumnsDefinitions([
      [
        field: 'total_amount',
        title: 'Total'
      ]
    ])
  }
}


tabulator('tabulator_support_tickets_tickets') {
  options {
    layout 'fitColumns'
    autoColumns true
    autoColumnsDefinitions([
      [
        field: 'sla_breached',
        title: 'SLA breached'
      ],
      [
        field: 'csat',
        title: 'CSAT'
      ]
    ])
  }
}
