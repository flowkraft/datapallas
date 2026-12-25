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
      format "currency"
      currency "USD"
      decimals 0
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
