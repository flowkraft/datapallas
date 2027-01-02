// A cube that shares its file, for the API contract tests (OutsideCalls): its answer says its name in the file.
cube('contract-named') {
  table '"Orders"'

  measure('Freight') {
    sql '${table}."Freight"'
    type 'sum'
  }
}
