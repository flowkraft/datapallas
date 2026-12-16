/*
 * Ad-hoc Multiple Invoices - Generation Script
 *
 * The parameters spec loops multiple rows, so the rows the user typed in the
 * CSV editor are available as paramRows: one map per row, each value typed as
 * the spec declares it (InvoiceDate a LocalDate, Quantity a BigDecimal, ...).
 * The script turns each row into one invoice row; mail merge then makes one
 * PDF per invoice.
 */

log.info("Starting ad-hoc multiple invoices script for {} row(s)...", paramRows.size())

def dates = DateTimeFormatter.ofPattern('MMMM d, yyyy', Locale.US)
def money = { BigDecimal amount -> String.format(Locale.US, '%,.2f', amount.setScale(2, RoundingMode.HALF_UP)) }
def plain = { BigDecimal number -> number.stripTrailingZeros().toPlainString() }

ctx.reportData = paramRows.collect { p ->
    BigDecimal subtotal = p.Quantity * p.UnitPrice
    BigDecimal tax      = subtotal * p.TaxRate / 100

    def row = new LinkedHashMap<String, Object>()
    row.put('InvoiceNumber',   p.InvoiceNumber)
    row.put('InvoiceDate',     p.InvoiceDate.format(dates))
    row.put('DueDate',         p.InvoiceDate.plusDays(30).format(dates))
    row.put('CustomerName',    p.CustomerName)
    row.put('CustomerEmail',   p.CustomerEmail)
    row.put('CustomerAddress', p.CustomerAddress ?: '')
    row.put('Description',     p.Description)
    row.put('Quantity',        plain(p.Quantity))
    row.put('UnitPrice',       money(p.UnitPrice))
    row.put('TaxRate',         plain(p.TaxRate))
    row.put('Subtotal',        money(subtotal))
    row.put('Tax',             money(tax))
    row.put('Total',           money(subtotal + tax))
    row
}
ctx.reportColumnNames = ctx.reportData ? new ArrayList<>(ctx.reportData[0].keySet()) : []

log.info("Ad-hoc multiple invoices script complete. Prepared {} invoice(s).", ctx.reportData.size())
