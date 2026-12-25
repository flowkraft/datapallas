tabulator('tabulator_orders_orders') {
  options {
    layout 'fitColumns'
    autoColumns true
    initialSort([
      [
        column: 'order_ts',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'order_ts',
        title: 'Ordered',
        format: 'date',
        dateUnit: 'day'
      ],
      [
        field: 'total_amount',
        title: 'Total'
      ],
      [
        field: 'promised_date',
        title: 'Promised'
      ],
      [
        field: 'delivered_ts',
        title: 'Delivered',
        format: 'date',
        dateUnit: 'day'
      ]
    ])
  }
  currency 'EUR'
}


tabulator('tabulator_support_tickets_tickets') {
  options {
    layout 'fitColumns'
    autoColumns true
    initialSort([
      [
        column: 'opened_ts',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'opened_ts',
        title: 'Opened',
        format: 'date',
        dateUnit: 'day'
      ],
      [
        field: 'csat_score',
        title: 'CSAT'
      ]
    ])
  }
}
