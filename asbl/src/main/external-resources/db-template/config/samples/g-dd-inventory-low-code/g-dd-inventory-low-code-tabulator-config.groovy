tabulator('tabulator_stock_levels_sku') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    initialSort([
      [
        column: 'warehouse_name',
        dir: 'asc'
      ],
      [
        column: 'product_sku',
        dir: 'asc'
      ],
      [
        column: 'suggested_order',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'qty_on_hand',
        title: 'On hand'
      ]
    ])
  }
}
