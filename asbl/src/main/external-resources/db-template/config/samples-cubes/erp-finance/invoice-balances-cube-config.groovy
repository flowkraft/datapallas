// ═══════════════════════════════════════════════════════════════════════════
// Invoice Balances — the credit controller's own query, as a cube
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per invoice, with the balance still due on it — what
// was invoiced less what has been paid against it. The unpaid segment is the
// credit controller's question: which invoices still owe us something.
//
// Why this one is built on SQL where the others name a table: it is not a table,
// it is a query. The balance needs the payments added up per invoice first, and
// the DSL has no place to say that — so the cube is built on the SQL that says
// it, and everything else (dimensions, measures, the segment) works exactly as
// it does on a table cube. That is what this sample is for. The invoice domain
// itself is in customer-invoices and customer-payments; this one overlaps them
// on purpose, to show SQL inside the cube DSL.
//
// alias 'inv' is the short name the derived table is given, so every
// ${table} in this file reads inv. Without it the generator picks its own.
//
// Grain: one row per invoice, as the query returns it. Nothing is joined on top,
// so no measure can be multiplied.
//
// What it can answer:
//   - what is still due, over everything or per customer (BalanceDue,
//     LargestBalance, Invoices), worst debtor first;
//   - how old the debt is (OldestDueDate, DueDate);
//   - which invoice it is (InvoiceId, InvoiceNo, Customer, Status);
//   - and with the unpaid segment, all of that for the 432 invoices that are not
//     Paid (373 Overdue, 59 Open).
//
// Data: cube_demo.erp_invoices (2,000), cube_demo.erp_customers (80) and
// cube_demo.erp_payments (1,700), added up per invoice inside the query.
// ═══════════════════════════════════════════════════════════════════════════

cube {
  sql '''SELECT i.invoice_id, i.invoice_no, c.name AS customer, i.status, i.due_date,
         i.total_amount - COALESCE(p.paid, 0) AS balance_due
  FROM cube_demo.erp_invoices i
  JOIN cube_demo.erp_customers c ON c.customer_id = i.customer_id
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid
             FROM cube_demo.erp_payments GROUP BY invoice_id) p
    ON p.invoice_id = i.invoice_id'''
  alias 'inv'
  label 'Invoice Balances'
  description 'Every invoice with the balance still due on it, unpaid ones on their own'
  currency 'EUR'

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
  dimension('Customer') {
    label 'Customer'
    description 'The customer the invoice was sent to'
    sql '${table}.customer'
    type 'string'
  }
  dimension('Status') {
    label 'Status'
    description 'Paid, Open or Overdue'
    sql '${table}.status'
    type 'string'
  }
  dimension('DueDate') {
    label 'Due'
    description 'The day the invoice was due'
    sql '${table}.due_date'
    type 'time'
  }

  measure('Invoices') {
    label 'Invoices'
    description 'How many invoices there are'
    type 'count'
  }
  measure('BalanceDue') {
    label 'Balance Due'
    description 'What is still due, added up'
    sql '${table}.balance_due'
    type 'sum'
    format 'currency'
  }
  measure('OldestDueDate') {
    label 'Oldest Due Date'
    description 'The earliest due date in the answer'
    sql '${table}.due_date'
    type 'minimum'
  }
  measure('LargestBalance') {
    label 'Largest Balance'
    description 'The largest amount still due on one invoice'
    sql '${table}.balance_due'
    type 'maximum'
    format 'currency'
  }

  segment('unpaid') {
    label 'Not paid yet'
    description 'The invoices with something still due on them'
    where "\${table}.status <> 'Paid'"
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Customer Statement — the same invoices, as one customer is allowed to see them
// ═══════════════════════════════════════════════════════════════════════════
//
// A second cube in this file, for the statement a supplier sends a customer:
// "what do I owe you, and what is overdue?". It reads the same query as the
// cube above and adds what a statement needs — what was invoiced, what has been
// paid, and the customer the invoice belongs to.
//
// The one thing it has that the cube above must not have is the condition:
//
//   condition 'CustomerId', 'equals', customerId
//
// `customerId` is not the cube's: a cube only uses names, and the dashboard
// showing it declares them (here g-cube-stories-report-parameters-spec.groovy).
// Left empty, or All, the whole condition is taken out and the statement is the
// credit controller's view of all 80 customers. Answered — by the viewer, or by
// a share link that locks it — it is that one customer's statement, and no URL
// can widen it, because the value never comes from the query string.
//
// Why a second cube and not a filter on the first: a filter is the viewer's and
// can be removed; a condition is the cube's and cannot. The credit controller's
// cube is the one above; this one is what a customer is given.
// ═══════════════════════════════════════════════════════════════════════════

cube('customer-statement') {
  sql '''SELECT i.customer_id AS customer_id, i.invoice_id, i.invoice_no, c.name AS customer, i.status, i.due_date,
         i.total_amount AS invoiced, COALESCE(p.paid, 0) AS paid,
         i.total_amount - COALESCE(p.paid, 0) AS balance_due
  FROM cube_demo.erp_invoices i
  JOIN cube_demo.erp_customers c ON c.customer_id = i.customer_id
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid
             FROM cube_demo.erp_payments GROUP BY invoice_id) p
    ON p.invoice_id = i.invoice_id'''
  alias 'stmt'
  label 'Customer Statement'
  description 'One customer\'s invoices: what was invoiced, what was paid and what is still due'
  currency 'EUR'

  // The statement is of one customer, and which one is the dashboard's to say.
  condition 'CustomerId', 'equals', customerId

  dimension('InvoiceId') {
    label 'Invoice Id'
    description 'The invoice the row is'
    sql '${table}.invoice_id'
    type 'number'
    primaryKey true
  }
  dimension('CustomerId') {
    label 'Customer Id'
    description 'The customer the statement is of - what the dashboard answers, or a link locks'
    sql '${table}.customer_id'
    type 'number'
  }
  dimension('InvoiceNo') {
    label 'Invoice No'
    description 'The invoice number as it is printed'
    sql '${table}.invoice_no'
    type 'string'
  }
  dimension('Customer') {
    label 'Customer'
    description 'The customer the invoice was sent to'
    sql '${table}.customer'
    type 'string'
  }
  dimension('Status') {
    label 'Status'
    description 'Paid, Open or Overdue'
    sql '${table}.status'
    type 'string'
  }
  dimension('DueDate') {
    label 'Due'
    description 'The day the invoice was due'
    sql '${table}.due_date'
    type 'time'
  }

  measure('Invoices') {
    label 'Invoices'
    description 'How many invoices there are'
    type 'count'
  }
  measure('Invoiced') {
    label 'Invoiced'
    description 'What was invoiced, added up'
    sql '${table}.invoiced'
    type 'sum'
    format 'currency'
  }
  measure('Paid') {
    label 'Paid'
    description 'What has been paid against those invoices, added up'
    sql '${table}.paid'
    type 'sum'
    format 'currency'
  }
  measure('BalanceDue') {
    label 'Balance Due'
    description 'What is still due, added up'
    sql '${table}.balance_due'
    type 'sum'
    format 'currency'
  }
}
