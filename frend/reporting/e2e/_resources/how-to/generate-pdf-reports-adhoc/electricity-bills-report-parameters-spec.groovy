/*
 * Electricity Bills - Parameter Specification
 *
 * The values of one bill: the account, the billing period, the two meter
 * readings and the tariff. Without type 'loop-multiple-rows' the user gets a
 * form and one bill; with it, a CSV editor and one bill per row.
 */

reportParameters {

    parameter('AccountNumber') {
        type         'string'
        label        'Account Number'
        defaultValue '4410-2290-17'
        required     true
    }

    parameter('BillNumber') {
        type         'string'
        label        'Bill Number'
        description  'Unique for each bill; it also names the PDF file'
        defaultValue 'EB-2026-11-0001'
        required     true
    }

    parameter('BillDate') {
        type         'date'
        label        'Bill Date'
        description  'The payment is due 14 days later'
        defaultValue '2026-12-02'
        required     true
        format       'yyyy-MM-dd'
    }

    parameter('PeriodFrom') {
        type         'date'
        label        'Period From'
        defaultValue '2026-11-01'
        required     true
        format       'yyyy-MM-dd'
    }

    parameter('PeriodTo') {
        type         'date'
        label        'Period To'
        defaultValue '2026-11-30'
        required     true
        format       'yyyy-MM-dd'
    }

    parameter('CustomerName') {
        type         'string'
        label        'Customer Name'
        defaultValue 'Emma Clarke'
        required     true
    }

    parameter('CustomerEmail') {
        type         'string'
        label        'Customer Email'
        description  'Where this bill is emailed'
        defaultValue 'emma.clarke@example.com'
        required     true
    }

    parameter('SupplyAddress') {
        type         'string'
        label        'Supply Address'
        defaultValue '14 Larch Avenue, Leeds LS6 2QF'
        required     true
    }

    parameter('MeterNumber') {
        type         'string'
        label        'Meter Number'
        defaultValue 'M-55102873'
        required     true
    }

    parameter('PreviousReading') {
        type         'integer'
        label        'Previous Reading (kWh)'
        defaultValue 18452
        required     true
    }

    parameter('CurrentReading') {
        type         'integer'
        label        'Current Reading (kWh)'
        defaultValue 18803
        required     true
    }

    parameter('UnitRate') {
        type         'decimal'
        label        'Unit Rate (per kWh)'
        defaultValue 0.2400
        required     true
    }

    parameter('StandingCharge') {
        type         'decimal'
        label        'Standing Charge (per day)'
        defaultValue 0.5300
        required     true
    }

    parameter('VatRate') {
        type         'decimal'
        label        'VAT Rate (%)'
        defaultValue 5
        required     true
    }
}
