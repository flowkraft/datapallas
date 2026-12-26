// A column of numbers stands on the right and sorts as numbers by itself.
tabulator('topCustomers') {
  options {
    layout "fitColumns"
  }
  columns {
    column { label "Company"; field "company"; headerFilter "input"; widthGrow 2 }
    column { label "Country"; field "country"; headerFilter "list" }
    column { label "Contact"; field "contact" }
    column { label "Orders"; field "orders" }
    column { label "Revenue"; field "revenue"; format "currency" }
  }
}
