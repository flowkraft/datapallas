tabulator('tabulator_net-category') {
  options {
    layout 'fitColumns'
    autoColumns true
    autoColumnsDefinitions([
      [
        field: 'NetSales',
        title: 'Net Sales',
        format: 'currency',
        currency: 'EUR'
      ]
    ])
  }
}


tabulator('tabulator_live-shop') {
  options {
    layout 'fitColumns'
    autoColumns true
    autoColumnsDefinitions([
      [
        field: 'NetSales',
        title: 'Net Sales',
        format: 'currency',
        currency: 'EUR'
      ]
    ])
  }
}
