tabulator('tabulator_products_products') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 25
    paginationCounter 'rows'
    initialSort([
      [
        column: 'name',
        dir: 'asc'
      ]
    ])
  }
  currency 'EUR'
}
