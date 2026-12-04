// The reports this app's own pages show, and so the only ones /api/embed-token mints a token for.
//
// The route mints with this app's DataPallas token, which can mint for every report, and ?reportId= is
// whatever the caller types: without this list anyone who reaches the route could have a token for
// any report. Add a report here when one of your pages starts showing it.
//
// EMBEDDABLE_REPORTS (comma-separated) replaces the list when set.

const REPORTS_THE_PAGES_SHOW = [
  "charts-examples",
  "dashboard-cfo",
  "par-employee-hire-dates",
  "piv-examples",
  "piv-northwind-warehouse-browser",
  "piv-northwind-warehouse-duckdb",
  "piv-northwind-warehouse-clickhouse",
  "rep-employee-payslip",
  "tab-examples",
]

export const EMBEDDABLE_REPORTS: readonly string[] = process.env.EMBEDDABLE_REPORTS
  ? process.env.EMBEDDABLE_REPORTS.split(",").map((id) => id.trim()).filter(Boolean)
  : REPORTS_THE_PAGES_SHOW

export function mayEmbed(reportId: string): boolean {
  return EMBEDDABLE_REPORTS.includes(reportId)
}
