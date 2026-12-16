/*
 * Electricity Bills - Generation Script
 *
 * paramRows holds one map per bill: the form's values (one bill), or the CSV
 * rows when the spec loops multiple rows (one bill per row). Each value is
 * typed as the spec declares it (BillDate a LocalDate, CurrentReading a Long,
 * UnitRate a BigDecimal, ...). The script computes the usage and the charges
 * of each bill; mail merge then makes one PDF per bill.
 */

log.info("Starting electricity bills script for {} bill(s)...", paramRows.size())

def dates = DateTimeFormatter.ofPattern('d MMM yyyy', Locale.UK)
def cents = { BigDecimal amount -> amount.setScale(2, RoundingMode.HALF_UP) }
def money = { BigDecimal amount -> String.format(Locale.UK, '%,.2f', amount) }
def whole = { long number -> String.format(Locale.UK, '%,d', number) }
def plain = { BigDecimal number -> number.stripTrailingZeros().toPlainString() }

ctx.reportData = paramRows.collect { p ->
    long days           = p.PeriodTo.toEpochDay() - p.PeriodFrom.toEpochDay() + 1
    long unitsUsed      = p.CurrentReading - p.PreviousReading
    BigDecimal energy   = cents(unitsUsed * p.UnitRate)
    BigDecimal standing = cents(days * p.StandingCharge)
    BigDecimal subtotal = energy + standing
    BigDecimal vat      = cents(subtotal * p.VatRate / 100)

    def row = new LinkedHashMap<String, Object>()
    row.put('AccountNumber',   p.AccountNumber)
    row.put('BillNumber',      p.BillNumber)
    row.put('BillDate',        p.BillDate.format(dates))
    row.put('DueDate',         p.BillDate.plusDays(14).format(dates))
    row.put('PeriodFrom',      p.PeriodFrom.format(dates))
    row.put('PeriodTo',        p.PeriodTo.format(dates))
    row.put('Days',            String.valueOf(days))
    row.put('CustomerName',    p.CustomerName)
    row.put('CustomerEmail',   p.CustomerEmail)
    row.put('SupplyAddress',   p.SupplyAddress)
    row.put('MeterNumber',     p.MeterNumber)
    row.put('PreviousReading', whole(p.PreviousReading))
    row.put('CurrentReading',  whole(p.CurrentReading))
    row.put('UnitsUsed',       whole(unitsUsed))
    row.put('DailyAverage',    (unitsUsed / days).setScale(1, RoundingMode.HALF_UP).toPlainString())
    row.put('UnitRate',        p.UnitRate.setScale(4, RoundingMode.HALF_UP).toPlainString())
    row.put('StandingCharge',  p.StandingCharge.setScale(4, RoundingMode.HALF_UP).toPlainString())
    row.put('VatRate',         plain(p.VatRate))
    row.put('EnergyCharge',    money(energy))
    row.put('StandingTotal',   money(standing))
    row.put('Subtotal',        money(subtotal))
    row.put('Vat',             money(vat))
    row.put('Total',           money(subtotal + vat))
    row
}
ctx.reportColumnNames = ctx.reportData ? new ArrayList<>(ctx.reportData[0].keySet()) : []

log.info("Electricity bills script complete. Prepared {} bill(s).", ctx.reportData.size())
