tabulator('tabulator_dd19-table-stock-by-sku') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    autoColumnsDefinitions([
      [
        field: 'qty_on_hand',
        title: 'On hand'
      ]
    ])
  }
}
