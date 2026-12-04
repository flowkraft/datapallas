/*
 * Ad-hoc Report - Parameter Specification
 *
 * Defines the parameters that the user fills in before generating
 * the report. No database connection is needed - the parameter
 * values become the report data.
 */

reportParameters {
    parameter('EmployeeID') {
        type         'string'
        label        'Employee ID'
        description  'Unique identifier for the employee'
        defaultValue 'E001'
        required     true
    }

    parameter('FirstName') {
        type         'string'
        label        'First Name'
        description  'Employee first name'
        defaultValue 'John'
        required     true
    }

    parameter('LastName') {
        type         'string'
        label        'Last Name'
        description  'Employee last name'
        defaultValue 'Doe'
        required     true
    }
}
