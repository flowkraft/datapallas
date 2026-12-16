/*
 * Ad-hoc Multiple Invoices - Parameter Specification
 *
 * type 'loop-multiple-rows' asks for the values as rows, one row per invoice:
 * instead of a form, the user gets a CSV editor whose first line names the
 * parameters below and whose first row holds their default values. No
 * database connection is needed - the rows become the report data.
 */

reportParameters {
    type 'loop-multiple-rows'

    parameter('InvoiceNumber') {
        type         'string'
        label        'Invoice Number'
        description  'Unique for each invoice; it also names the PDF file'
        defaultValue 'INV-2026-0001'
        required     true
    }

    parameter('InvoiceDate') {
        type         'date'
        label        'Invoice Date'
        description  'The payment is due 30 days later'
        defaultValue LocalDate.now()
        required     true
        format       'yyyy-MM-dd'
    }

    parameter('CustomerName') {
        type         'string'
        label        'Customer Name'
        defaultValue 'Alfreds Futterkiste'
        required     true
    }

    parameter('CustomerEmail') {
        type         'string'
        label        'Customer Email'
        description  'Where this invoice is emailed'
        defaultValue 'maria.anders@example.com'
        required     true
    }

    parameter('CustomerAddress') {
        type         'string'
        label        'Customer Address'
        defaultValue 'Obere Str. 57, 12209 Berlin, Germany'
    }

    parameter('Description') {
        type         'string'
        label        'Description'
        description  'What is invoiced: a service, a subscription, a fee'
        defaultValue 'Consulting services (hours)'
        required     true
    }

    parameter('Quantity') {
        type         'decimal'
        label        'Quantity'
        defaultValue 10
        required     true
    }

    parameter('UnitPrice') {
        type         'decimal'
        label        'Unit Price'
        defaultValue 95.00
        required     true
    }

    parameter('TaxRate') {
        type         'decimal'
        label        'Tax Rate (%)'
        defaultValue 20
        required     true
    }
}
