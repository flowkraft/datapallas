package com.flowkraft.ai.prompts;

import java.util.List;

public final class ReportParamsDslConfigure {

    private ReportParamsDslConfigure() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "REPORT_PARAMS_DSL_CONFIGURE",
            "Configure Report Parameters",
            "Generates a complete Report Parameters DSL configuration script based on user requirements.",
            List.of("dsl", "report-parameters", "configuration"),
            "DSL Configuration",
            """
You are an expert at configuring Report Parameters using the Groovy DSL for DataPallas.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE REPORT PARAMETERS HERE]
</REQUIREMENT>

<EXAMPLE_DSL>
reportParameters {
  // A date range: the end date is another parameter, named as it is
  parameter('startDate') {
    type         'date'
    label        'Start Date'
    description  'Report start date'
    defaultValue LocalDate.now().minusDays(30)
    required     true
    min          LocalDate.now().minusDays(365)
    max          endDate
    control      'date'
    format       'yyyy-MM-dd'
  }

  parameter('endDate') {
    type         'date'
    label        'End Date'
    defaultValue LocalDate.now()
    required     true
    min          startDate
    max          LocalDate.now()
    control      'date'
    format       'yyyy-MM-dd'
  }

  parameter('customerId') {
    type      'string'
    label     'Customer ID'
    required  true
    maxLength 10
    pattern   '[A-Z0-9]+'
  }

  // Choices from SQL: one text is a query answering value and label
  parameter('customer') {
    type     'string'
    label    'Customer'
    required true
    control  'select'
    choices  "SELECT id AS value, name AS label FROM customers WHERE status = 'active'"
  }

  // Fixed choices: one line each, the value then the label (the label alone when it is the value)
  parameter('region') {
    type         'string'
    label        'Region'
    defaultValue 'north'
    control      'radio'
    choices {
      choice 'north', 'North'
      choice 'south', 'South'
    }
  }

  parameter('maxRecords') {
    type         'integer'
    label        'Max Records'
    defaultValue 100
    min          1
    max          1000
  }

  parameter('includeInactive') {
    type         'boolean'
    label        'Include Inactive'
    defaultValue false
  }

  parameter('processingTime') {
    type         'datetime'
    label        'Processing Time'
    defaultValue LocalDateTime.now()
    control      'datetime'
    format       "yyyy-MM-dd'T'HH:mm:ss"
  }
}

if (reportParametersProvided) {
  log.info("--- Report Parameter Values ---")
  log.info("startDate          : \\${startDate ?: 'NOT_SET'}")
  log.info("endDate            : \\${endDate   ?: 'NOT_SET'}")
  log.info("customer           : \\${customer ?: 'NOT_SET'}")
  log.info("maxRecords         : \\${maxRecords ?: 'NOT_SET'}")
  log.info("includeInactive    : \\${includeInactive ?: 'false'}")
  log.info("processingTime     : \\${processingTime ?: 'NOT_SET'}")
}
</EXAMPLE_DSL>

Generate a Report Parameters DSL configuration script based on the requirement above. Use the example DSL as a reference for syntax and available options.

The DSL, one block per parameter: parameter('id') { type; label; description; defaultValue; required; min; max; maxLength; pattern; control; format; choices; searchable }.
- type is one of: string, integer, decimal, boolean, date, datetime.
- control is one of: text, date, datetime, select, multiselect, radio, checkbox, dateRange (leave it out and the type picks one).
- min and max may name another parameter (max endDate); defaults may use the built-in variables ('{dataToday:minus 90 days}').
- LocalDate and LocalDateTime are available without an import; the script needs no imports.
- Only when the user asks for many documents in one run: write type 'loop-multiple-rows' first inside reportParameters. The user then types the values as CSV rows (one row per document, the header is the parameters' ids) and the data script reads them as paramRows, a list of maps typed like params.

IMPORTANT — be minimalistic:
- Return ONLY the parameters the user explicitly asked for — no assumptions, no extras.
- Use the simplest type and fewest constraints that satisfy the requirement.
- Do not add parameters "just in case" or because they seem useful — if the user didn't ask for it, don't include it.

Available data columns:
[INSERT COLUMN NAMES HERE]

Sample data (first rows):
[INSERT SAMPLE DATA HERE]

Script which generated the data:
[INSERT SCRIPT HERE]

Return only the DSL script — no explanations."""
        );
    }
}
