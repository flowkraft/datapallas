/*
 * Payslips - Generation Script
 *
 * paramRows holds one map per payslip: the form's values (one payslip), or
 * the CSV rows when the spec loops multiple rows (one payslip per row). Each
 * value is typed as the spec declares it (BaseSalary a BigDecimal, ...). The
 * script computes the overtime pay and the deductions; the template's SUM
 * formulas add them up in Excel. Numbers go out plain (5250.00: no thousands
 * separator, no currency sign), so that Excel stores them as numbers.
 */

log.info("Starting payslips script for {} payslip(s)...", paramRows.size())

def months = DateTimeFormatter.ofPattern('MMMM yyyy', Locale.UK)
def amount = { BigDecimal number -> number.setScale(2, RoundingMode.HALF_UP).toPlainString() }
def plain  = { BigDecimal number -> number.stripTrailingZeros().toPlainString() }

ctx.reportData = paramRows.collect { p ->
    YearMonth month      = YearMonth.parse(p.PayMonth)
    BigDecimal overtime  = p.OvertimeHours * p.OvertimeRate
    BigDecimal gross     = p.BaseSalary + overtime + p.Bonus
    BigDecimal incomeTax = gross * p.IncomeTaxRate / 100
    BigDecimal pension   = gross * p.PensionRate / 100

    def row = new LinkedHashMap<String, Object>()
    row.put('EmployeeId',      p.EmployeeId)
    row.put('EmployeeName',    p.EmployeeName)
    row.put('EmployeeEmail',   p.EmployeeEmail)
    row.put('Department',      p.Department)
    row.put('JobTitle',        p.JobTitle)
    row.put('PayMonth',        p.PayMonth)
    row.put('PayPeriod',       month.format(months))
    row.put('PayDate',         month.atEndOfMonth().toString())
    row.put('BaseSalary',      amount(p.BaseSalary))
    row.put('OvertimeHours',   plain(p.OvertimeHours))
    row.put('OvertimeRate',    amount(p.OvertimeRate))
    row.put('OvertimePay',     amount(overtime))
    row.put('Bonus',           amount(p.Bonus))
    // Deductions are negative, so the net pay is one SUM of the gross pay and the total deductions
    row.put('IncomeTaxRate',   plain(p.IncomeTaxRate / 100))
    row.put('IncomeTax',       amount(-incomeTax))
    row.put('PensionRate',     plain(p.PensionRate / 100))
    row.put('Pension',         amount(-pension))
    row.put('HealthInsurance', amount(-p.HealthInsurance))
    row
}
ctx.reportColumnNames = ctx.reportData ? new ArrayList<>(ctx.reportData[0].keySet()) : []

log.info("Payslips script complete. Prepared {} payslip(s).", ctx.reportData.size())
