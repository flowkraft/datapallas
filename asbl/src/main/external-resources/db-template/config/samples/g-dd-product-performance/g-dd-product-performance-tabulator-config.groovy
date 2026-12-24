tabulator('tabulator_products_products') {
  currency 'EUR'
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 25
    theme 'modern'
    initialSort([
      [
        column: 'name',
        dir: 'asc'
      ]
    ])
  }
  hiddenColumns 'product_id', 'subcategory'
}
