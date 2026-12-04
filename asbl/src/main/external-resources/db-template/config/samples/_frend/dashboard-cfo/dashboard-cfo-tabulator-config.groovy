/*
 * CFO Dashboard - Tabulator Configurations
 * Top 5 Customers table for the CFO Analytics Dashboard.
 */

tabulator('topCustomers') {
  options {
    layout "fitColumns"
    headerVisible true
  }
  columns {
    column {
      label "Customer"
      field "name"
      widthGrow 3
    }
    column {
      label "Revenue"
      field "revenue"
      formatter "money"
      formatterParams([thousand: ",", symbol: '$', precision: 0])
      hozAlign "right"
      widthGrow 2
    }
    column {
      label "% of Total"
      field "percentage"
      hozAlign "center"
      widthGrow 1
    }
  }
}
