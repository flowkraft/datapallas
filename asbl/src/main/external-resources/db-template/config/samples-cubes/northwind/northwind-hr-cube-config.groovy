// ═══════════════════════════════════════════════════════════════════════════
// Northwind Human Resources cube
// ═══════════════════════════════════════════════════════════════════════════
//
// Cube source: Employees
// Connection: rbt-sample-northwind-sqlite-4f2
//
// Entire point: HR view of the workforce — who works here, where, how long,
// what role, what territories they cover.
//
// Northwind's Employees table is small (~9 rows in seed data)
// so the cube is appropriately focused. Real HR questions answerable here:
//   - "Workforce composition by country / city / title?"
//   - "Average tenure of the workforce?"
//   - "Average employee age?"
//   - "Reporting structure — how many direct reports per manager ID?"
//   - "Territory coverage — how many sales regions does the team cover?"
//
// JOIN graph (3-level chain):
//
//   Employees (cube source)
//     └── EmployeeTerritories (L1, oneToMany junction)
//           └── Territories     (L2, via EmployeeTerritories, manyToOne)
//                 └── Region    (L3, via Territories, manyToOne)
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table '"Employees"'
  label 'Northwind Human Resources'
  description 'Workforce composition, tenure, age, and territory coverage'

  // ── Dimensions: Employees (cube source) ────────────────────────────────
  dimension('EmployeeID') {
    label 'Employee ID'
    description 'Unique employee identifier'
    sql '${table}."EmployeeID"'
    type 'number'
    primaryKey true
  }
  dimension('EmployeeName') {
    label 'Employee'
    description 'Full name (FirstName LastName)'
    sql "\"FirstName\" || ' ' || \"LastName\""
    type 'string'
  }
  dimension('Title') {
    label 'Job Title'
    description 'Employee job title (e.g. "Sales Representative")'
    sql '"Title"'
    type 'string'
  }
  dimension('HireDate') {
    label 'Hire Date'
    description 'Date employee was hired (group by year for hiring trends)'
    sql '"HireDate"'
    type 'time'
  }
  dimension('City') {
    label 'City'
    description 'Employee city'
    sql '"City"'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'Employee country'
    sql '"Country"'
    type 'string'
  }
  dimension('ReportsTo') {
    label 'Manager Employee ID'
    description 'EmployeeID of the manager (NULL = top of org chart). Self-join not supported \u2014 group by this to count direct reports per manager ID.'
    sql '"ReportsTo"'
    type 'number'
  }

  // ── Dimensions: Territories (L2 via EmployeeTerritories) ───────────────
  dimension('TerritoryDescription') {
    label 'Territory'
    description 'Human-readable territory name'
    sql '"Territories"."TerritoryDescription"'
    type 'string'
  }

  // ── Dimensions: Region (L3 via Territories) ───────────────────────────
  dimension('RegionDescription') {
    label 'Sales Region'
    description 'Sales region (Eastern, Western, Northern, Southern)'
    sql '"Region"."RegionDescription"'
    type 'string'
  }

  // ── Measures ────────────────────────────────────────────────────────────
  // These measures are designed for group-level analysis (by country / title /
  // territory / region). At per-employee grain (grouping by EmployeeID or
  // EmployeeName) they degenerate to 1 / the employee's own value \u2014 honest
  // but trivial. For per-employee browsing pick HireDate and use the employee
  // dimensions directly.
  measure('EmployeeCount') {
    label 'Employee Count'
    description 'Number of distinct employees. PICK THIS WHEN: grouping by country / title / territory / region. (At per-employee grain it always returns 1.)'
    sql '${table}."EmployeeID"'
    type 'countUnique'
  }
  // The date arithmetic below is SQLite's, deliberately: this sample is wired to
  // rbt-sample-northwind-sqlite-4f2, and measure/segment sql is passed through to
  // the database verbatim - nothing translates it. SQLite has no EXTRACT, so
  // EXTRACT(YEAR FROM ...) fails here with a syntax error. The academy cubes that
  // academy-cubes.groovy writes into config/cubes run on DuckDB and PostgreSQL and
  // use EXTRACT for the same reason; that spelling belongs there, not here.
  measure('AvgTenureYears') {
    label 'Avg Tenure (years)'
    description "Average years since hire date. PICK THIS WHEN: grouping by title / country / segment. (At per-employee grain it returns that employee's own tenure.)"
    sql "(strftime('%Y', 'now') - strftime('%Y', \${table}.\"HireDate\"))"
    type 'average'
  }
  measure('AvgAgeYears') {
    label 'Avg Age (years)'
    description "Average age in years. PICK THIS WHEN: grouping by title / country / segment. (At per-employee grain it returns that employee's own age.)"
    sql "(strftime('%Y', 'now') - strftime('%Y', \${table}.\"BirthDate\"))"
    type 'average'
  }
  measure('UniqueTerritories') {
    label 'Unique Territories'
    description 'Number of distinct territories covered (requires Territories join)'
    sql '"Territories"."TerritoryDescription"'
    type 'countUnique'
  }
  measure('UniqueSalesRegions') {
    label 'Unique Sales Regions'
    description 'Number of distinct sales regions covered (requires the full 3-level chain)'
    sql '"Region"."RegionDescription"'
    type 'countUnique'
  }

  // ── Joins (3-level chain) ──────────────────────────────────────────────
  join('"EmployeeTerritories"') {
    on '${table}."EmployeeID" = "EmployeeTerritories"."EmployeeID"'
    relationship 'oneToMany'
  }
  join('"Territories"') {
    via '"EmployeeTerritories"'
    on '"EmployeeTerritories"."TerritoryID" = "Territories"."TerritoryID"'
    relationship 'manyToOne'
  }
  join('"Region"') {
    via '"Territories"'
    on '"Territories"."RegionID" = "Region"."RegionID"'
    relationship 'manyToOne'
  }

  // ── Segments ────────────────────────────────────────────────────────────
  segment('executives') {
    label 'Executives (no manager)'
    description 'Employees without a ReportsTo manager \u2014 top of org chart'
    where '${table}."ReportsTo" IS NULL'
  }
  segment('individual_contributors') {
    label 'Individual Contributors'
    description 'Employees who report to someone'
    where '${table}."ReportsTo" IS NOT NULL'
  }
  segment('usa_based') {
    label 'USA-Based'
    description 'Employees based in the USA'
    where "\${table}.\"Country\" = 'USA'"
  }
  segment('uk_based') {
    label 'UK-Based'
    description 'Employees based in the UK'
    where "\${table}.\"Country\" = 'UK'"
  }
  segment('senior_tenure') {
    label 'Senior Tenure (5+ years)'
    description 'Employees with 5 or more years of tenure'
    where "(strftime('%Y', 'now') - strftime('%Y', \${table}.\"HireDate\")) >= 5"
  }
  segment('recent_hires') {
    label 'Recent Hires (\u22642 years)'
    description 'Employees hired within the last 2 years'
    where "(strftime('%Y', 'now') - strftime('%Y', \${table}.\"HireDate\")) <= 2"
  }

  // ── Hierarchies ─────────────────────────────────────────────────────────
  hierarchy('employee_geography') {
    label 'Employee Geography'
    levels 'Country', 'City', 'EmployeeName'
  }
  hierarchy('sales_territory') {
    label 'Sales Territory Hierarchy'
    levels 'RegionDescription', 'TerritoryDescription'
  }
  hierarchy('org_chart') {
    label 'Org Chart by Title'
    levels 'Title', 'EmployeeName'
  }
}
