tabulator('topCustomers') {
  options {
    layout "fitColumns"
  }
  columns {
    column { label "Company"; field "company"; headerFilter "input"; widthGrow 2 }
    column { label "Country"; field "country"; headerFilter "list" }
    column { label "Contact"; field "contact" }
    column { label "Orders"; field "orders"; hozAlign "right"; sorter "number" }
    column { label "Revenue"; field "revenue"; hozAlign "right"; sorter "number"; formatter "money"; formatterParams([thousand: ',', symbol: '$', precision: 2]) }
  }
}
