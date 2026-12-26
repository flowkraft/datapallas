tabulator('tabulator_orders_orders') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    initialSort([
      [
        column: 'delivered_ts',
        dir: 'desc'
      ],
      [
        column: 'days_late',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'order_id',
        title: 'Order'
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
}
