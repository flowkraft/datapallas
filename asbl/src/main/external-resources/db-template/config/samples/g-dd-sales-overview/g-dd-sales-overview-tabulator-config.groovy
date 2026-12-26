tabulator('tabulator_order_lines_products') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    initialSort([
      [
        column: 'line_amount_sum',
        dir: 'desc'
      ]
    ])
    autoColumnsDefinitions([
      [
        field: 'product_name',
        title: 'Product'
      ],
      [
        field: 'product_category',
        title: 'Category'
      ],
      [
        field: 'qty_sum',
        title: 'Quantity'
      ],
      [
        field: 'line_amount_sum',
        title: 'Revenue'
      ]
    ])
  }
}
