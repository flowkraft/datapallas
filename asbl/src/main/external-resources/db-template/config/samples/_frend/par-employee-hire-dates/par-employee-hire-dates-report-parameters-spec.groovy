/*
 * Employee Hire Dates - Report Parameters Specification
 * Defines startDate and endDate parameters for filtering employees
 */

reportParameters {
    parameter('startDate') {
        type         'date'
        label        'Start Date'
        description  'Filter employees hired on or after this date'
        defaultValue '2024-01-01'
        required     false
        min          '2020-01-01'
        max          endDate
        control      'date'
        format       'yyyy-MM-dd'
    }

    parameter('endDate') {
        type         'date'
        label        'End Date'
        description  'Filter employees hired on or before this date'
        defaultValue LocalDate.now()
        required     false
        min          startDate
        max          LocalDate.now().plusYears(1)
        control      'date'
        format       'yyyy-MM-dd'
    }
}

if (reportParametersProvided) {
    log.info("--- Report Parameter Values ---")
    log.info("startDate: ${startDate ?: 'NOT_SET'}")
    log.info("endDate:   ${endDate ?: 'NOT_SET'}")
}
