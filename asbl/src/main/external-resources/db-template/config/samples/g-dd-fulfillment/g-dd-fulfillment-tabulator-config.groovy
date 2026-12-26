tabulator('tabulator_dd20-table-late-orders') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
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
