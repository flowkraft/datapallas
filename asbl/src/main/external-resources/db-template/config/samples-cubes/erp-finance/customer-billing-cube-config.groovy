// ═══════════════════════════════════════════════════════════════════════════
// Customer Billing — two cubes in one file: what was invoiced, and what came in
// ═══════════════════════════════════════════════════════════════════════════
//
// A file can hold one cube, the way the other files in this folder do, or
// several, each under its own name: cube('customer-invoices') { ... }. This one
// holds the two cubes of billing, because they are read together, and each is
// still a cube of its own - its own id, label, hints and SQL. Whoever asks for
// one says which by its name (cubeName); a file of named cubes has no cube to
// fall back on, so a request that names none is refused with the names it has.
//
// Why two cubes and not one: an invoice and a payment are two business
// processes, each with its own grain. An invoice paid in three instalments is
// one invoice and three payments, and one cube over both would count one of
// them wrong.
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// Customer Invoices — what was invoiced and to whom
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per invoice, with the customer it was sent to and —
// through the invoice lines — what was on it.
//
// Joins: cube_demo.erp_customers on customer_id, manyToOne, and
// cube_demo.erp_invoice_lines on invoice_id, oneToMany. Both are LEFT joins,
// so an invoice with no lines yet still counts.
//
// Grain: one row per invoice. The oneToMany join to the lines repeats an
// invoice once per line, and the generator handles that by itself: Invoices and
// Invoiced are worked out once per invoice in a WITH, while LineAmount and Units
// are summed over the lines. Ticking Item brings the lines in, and the total
// still answers 2,000 invoices.
//
// What it can answer:
//   - how much was invoiced and where each invoice stands (Invoices, Invoiced,
//     AvgInvoice, Status, IssueDate, DueDate);
//   - to whom (Customer, Country, Customers, PaymentTermsDays, CreditLimit);
//   - where the year stands, month end by month end (Invoiced YTD: the running
//     total of Invoiced, restarted every January);
//   - what was on the invoice (Item, Units, LineAmount);
//   - the two questions worth asking on their own, with the unpaid and overdue
//     segments.
//
// What came in against these invoices is its own process, and its own cube:
// customer-payments, the next one in this file.
//
// Data: cube_demo.erp_invoices (2,000 invoices — 1,568 Paid, 373 Overdue,
// 59 Open), cube_demo.erp_invoice_lines (5,500) and cube_demo.erp_customers (80).
// ═══════════════════════════════════════════════════════════════════════════

cube('customer-invoices') {
  table 'cube_demo.erp_invoices'
  label 'Customer Invoices'
  description 'What was invoiced, to whom, and where each invoice stands'
  currency 'EUR'

  join('cube_demo.erp_customers') {
    label 'Customers'
    description 'The customer the invoice was sent to'
    on '${table}.customer_id = cube_demo.erp_customers.customer_id'
    relationship 'manyToOne'
  }
  join('cube_demo.erp_invoice_lines') {
    label 'Invoice Lines'
    description 'The lines of the invoice'
    on '${table}.invoice_id = cube_demo.erp_invoice_lines.invoice_id'
    relationship 'oneToMany'
  }

  dimension('InvoiceId') {
    label 'Invoice Id'
    description 'The invoice number'
    sql '${table}.invoice_id'
    type 'number'
    primaryKey true
  }
  dimension('InvoiceNo') {
    label 'Invoice No'
    description 'The invoice number as it is printed'
    sql '${table}.invoice_no'
    type 'string'
  }
  dimension('Status') {
    label 'Status'
    description 'Paid, Open or Overdue'
    sql '${table}.status'
    type 'string'
  }
  dimension('IssueDate') {
    label 'Issued'
    description 'The day the invoice was issued'
    sql '${table}.issue_date'
    type 'time'
  }
  dimension('DueDate') {
    label 'Due'
    description 'The day the invoice is due'
    sql '${table}.due_date'
    type 'time'
  }
  dimension('Customer') {
    label 'Customer'
    description 'The customer the invoice was sent to'
    sql 'cube_demo.erp_customers.name'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country the customer is in'
    sql 'cube_demo.erp_customers.country'
    type 'string'
  }
  dimension('PaymentTermsDays') {
    label 'Payment Terms (days)'
    description 'How many days the customer has to pay'
    sql 'cube_demo.erp_customers.payment_terms_days'
    type 'number'
  }
  dimension('CreditLimit') {
    label 'Credit Limit'
    description 'How much credit the customer is allowed'
    sql 'cube_demo.erp_customers.credit_limit'
    type 'number'
  }
  dimension('Item') {
    label 'Item'
    description 'The item on the invoice line'
    sql 'cube_demo.erp_invoice_lines.item'
    type 'string'
  }

  measure('Invoices') {
    label 'Invoices'
    description 'How many invoices there are. An invoice with five lines still counts once'
    type 'count'
  }
  measure('Invoiced') {
    label 'Invoiced'
    description 'What was invoiced, added up once per invoice'
    sql '${table}.total_amount'
    type 'sum'
    format 'currency'
  }
  measure('AvgInvoice') {
    label 'Average Invoice'
    description 'What an invoice is worth on average'
    sql '${table}.total_amount'
    type 'average'
    format 'currency'
  }
  measure('LineAmount') {
    label 'Line Amount'
    description 'What the invoice lines come to, added up'
    sql 'cube_demo.erp_invoice_lines.amount'
    type 'sum'
    format 'currency'
  }
  measure('Units') {
    label 'Units'
    description 'How many units were invoiced'
    sql 'cube_demo.erp_invoice_lines.qty'
    type 'sum'
  }
  measure('Customers') {
    label 'Customers'
    description 'How many different customers were invoiced'
    sql '${table}.customer_id'
    type 'countUnique'
  }

  // ── An analysis measure: read over the finished months, not inside them ──
  measure('InvoicedYTD') {
    label 'Invoiced Year To Date'
    description 'Invoiced added up along the year and restarted every January. PICK THIS WHEN: Issued is one of the fields, read by month or quarter, and the question is where the year stands.'
    sql '${Invoiced}'
    type 'calculated'
    runningTotal 'yearToDate'
    format 'currency'
  }

  segment('unpaid') {
    label 'Not paid yet'
    description 'Invoices that are still Open or Overdue'
    where "\${table}.status <> 'Paid'"
  }
  segment('overdue') {
    label 'Overdue'
    description 'Invoices that are past their due date and still not paid'
    where "\${table}.status = 'Overdue'"
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Customer Payments — what came in, and who paid it
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per payment, with the way it was paid, the invoice it
// settles and the customer it came from.
//
// Joins: cube_demo.erp_invoices on invoice_id, manyToOne, and through it
// cube_demo.erp_customers, manyToOne — a payment is booked against an invoice,
// and the customer is the invoice's. Both are LEFT joins, and neither multiplies
// anything, so Payments and Received keep their numbers whatever is ticked.
//
// Grain: one row per payment. Payments counts payments, Received adds up their
// amount. An invoice paid in three instalments is three rows here and one row in
// customer-invoices, the cube above — which is why the two are separate cubes.
//
// What it can answer:
//   - how much came in and how (Payments, Received, Method);
//   - when (PaidDate, readable by day, week, month, quarter or year);
//   - from whom (Customer, Country, Customers) and against what (InvoiceId,
//     InvoiceNo).
//
// Data: cube_demo.erp_payments (1,700 payments against 1,613 of the 2,000
// invoices), cube_demo.erp_invoices (2,000) and cube_demo.erp_customers (80).
// ═══════════════════════════════════════════════════════════════════════════

cube('customer-payments') {
  table 'cube_demo.erp_payments'
  label 'Customer Payments'
  description 'What came in, how it was paid, and who paid it'
  currency 'EUR'

  join('cube_demo.erp_invoices') {
    label 'Invoices'
    description 'The invoice the payment settles'
    on '${table}.invoice_id = cube_demo.erp_invoices.invoice_id'
    relationship 'manyToOne'
  }
  join('cube_demo.erp_customers') {
    label 'Customers'
    description 'The customer the payment came from'
    via 'cube_demo.erp_invoices'
    on 'cube_demo.erp_invoices.customer_id = cube_demo.erp_customers.customer_id'
    relationship 'manyToOne'
  }

  dimension('PaymentId') {
    label 'Payment Id'
    description 'The payment number'
    sql '${table}.payment_id'
    type 'number'
    primaryKey true
  }
  dimension('InvoiceId') {
    label 'Invoice Id'
    description 'The invoice the payment is for'
    sql '${table}.invoice_id'
    type 'number'
  }
  dimension('Method') {
    label 'Method'
    description 'Bank Transfer, Check, Credit Card or Direct Debit'
    sql '${table}.method'
    type 'string'
  }
  dimension('PaidDate') {
    label 'Paid'
    description 'The day the payment came in'
    sql '${table}.paid_date'
    type 'time'
  }

  dimension('InvoiceNo') {
    label 'Invoice No'
    description 'The invoice number as it is printed'
    sql 'cube_demo.erp_invoices.invoice_no'
    type 'string'
  }
  dimension('Customer') {
    label 'Customer'
    description 'The customer the payment came from'
    sql 'cube_demo.erp_customers.name'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country the customer is in'
    sql 'cube_demo.erp_customers.country'
    type 'string'
  }

  measure('Payments') {
    label 'Payments'
    description 'How many payments there are'
    type 'count'
  }
  measure('Received') {
    label 'Received'
    description 'What came in, added up'
    sql '${table}.amount'
    type 'sum'
    format 'currency'
  }
  measure('Customers') {
    label 'Customers'
    description 'How many different customers paid'
    sql 'cube_demo.erp_customers.customer_id'
    type 'countUnique'
  }
}
