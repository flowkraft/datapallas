/*
 * Payslips - Parameter Specification
 *
 * The values of one payslip: the employee, the month, the earnings and the
 * deductions. Without type 'loop-multiple-rows' the user gets a form and one
 * payslip; with it, a CSV editor and one payslip per row.
 */

reportParameters {

    parameter('EmployeeId') {
        type         'string'
        label        'Employee ID'
        description  'It also names the Excel file'
        defaultValue 'E1001'
        required     true
    }

    parameter('EmployeeName') {
        type         'string'
        label        'Employee Name'
        defaultValue 'Anna Keller'
        required     true
    }

    parameter('EmployeeEmail') {
        type         'string'
        label        'Employee Email'
        description  'Where this payslip is emailed'
        defaultValue 'anna.keller@example.com'
        required     true
    }

    parameter('Department') {
        type         'string'
        label        'Department'
        defaultValue 'Finance'
        required     true
    }

    parameter('JobTitle') {
        type         'string'
        label        'Job Title'
        defaultValue 'Senior Accountant'
        required     true
    }

    parameter('PayMonth') {
        type         'string'
        label        'Pay Month'
        description  'As yyyy-MM; the pay date is the last day of the month'
        defaultValue '2026-12'
        required     true
    }

    parameter('BaseSalary') {
        type         'decimal'
        label        'Base Salary'
        defaultValue 5250.00
        required     true
    }

    parameter('OvertimeHours') {
        type         'decimal'
        label        'Overtime Hours'
        defaultValue 6
        required     true
    }

    parameter('OvertimeRate') {
        type         'decimal'
        label        'Overtime Rate (per hour)'
        defaultValue 45.00
        required     true
    }

    parameter('Bonus') {
        type         'decimal'
        label        'Bonus'
        defaultValue 400.00
        required     true
    }

    parameter('IncomeTaxRate') {
        type         'decimal'
        label        'Income Tax Rate (%)'
        defaultValue 22
        required     true
    }

    parameter('PensionRate') {
        type         'decimal'
        label        'Pension Rate (%)'
        defaultValue 5
        required     true
    }

    parameter('HealthInsurance') {
        type         'decimal'
        label        'Health Insurance'
        defaultValue 180.00
        required     true
    }
}
