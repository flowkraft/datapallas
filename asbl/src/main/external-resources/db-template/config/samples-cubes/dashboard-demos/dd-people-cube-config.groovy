// ═══════════════════════════════════════════════════════════════════════════
// Demo People — who works here, who left, and what they are paid
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per employee, current or former, with the department
// they are in and the city they work in.
//
// Grain: one employee. Employees counts everybody who ever worked here in the
// data; Headcount counts the ones still here (no termination date), Leavers the
// ones who left. Average Salary is the yearly base salary of the people still
// here: a former employee's last salary is not what anybody is paid today.
//
// Joins, both manyToOne, so no measure is multiplied: dash_demo.departments
// on department_id and dash_demo.geo_cities on city_id. The generator writes
// them as LEFT joins.
//
// Leaver Rate is a measure of measures (type 'calculated'): the leavers as a share
// of everybody, so it follows the split - by department it is that department's
// own. Monthly pay (dash_demo.payroll_lines) is another grain, one row per
// person per month, and is not mixed in here.
//
// What it can answer: how many people each department has, which department
// loses the most people, how many joined or left in a year, what each level is
// paid, by hire or leave month, quarter or year.
//
// Data: dash_demo.employees (260 people hired between 2014-03-17 and
// 2026-08-04): 209 still here, 51 left; the people still here earn 45,873.21 a
// year on average.
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'dash_demo.employees'
  label 'Demo People'
  description 'Headcount, leavers and salaries, by department, level, job title, country and hire or leave month'
  currency 'EUR'

  join('dash_demo.departments') {
    label 'Departments'
    description 'The department the employee is in'
    on '${table}.department_id = dash_demo.departments.department_id'
    relationship 'manyToOne'
  }
  join('dash_demo.geo_cities') {
    label 'Cities'
    description 'The city the employee works in, and the country it is in'
    on '${table}.city_id = dash_demo.geo_cities.city_id'
    relationship 'manyToOne'
  }

  dimension('EmployeeId') {
    label 'Employee'
    description 'The employee number'
    sql '${table}.employee_id'
    type 'number'
    primaryKey true
  }
  dimension('Name') {
    label 'Name'
    description 'The employee'
    sql '${table}.name'
    type 'string'
  }
  dimension('HiredAt') {
    label 'Hired'
    description 'When the employee joined. Group it by month, quarter or year'
    sql '${table}.hire_date'
    type 'time'
  }
  dimension('LeftAt') {
    label 'Left'
    description 'When the employee left. Empty for the people still here'
    sql '${table}.termination_date'
    type 'time'
  }
  dimension('Department') {
    label 'Department'
    description 'Sales, Marketing, Engineering, Finance, HR, Customer Support, Warehouse or Management'
    sql 'dash_demo.departments.name'
    type 'string'
  }
  dimension('JobTitle') {
    label 'Job Title'
    description 'What the employee does'
    sql '${table}.job_title'
    type 'string'
  }
  dimension('Level') {
    label 'Level'
    description 'The pay level, from L1 to L6'
    sql '${table}.level'
    type 'string'
  }
  dimension('EmploymentType') {
    label 'Employment Type'
    description 'full_time or part_time'
    sql '${table}.employment_type'
    type 'string'
  }
  dimension('LeaveReason') {
    label 'Leave Reason'
    description 'Why the employee left: resignation, dismissal, retirement or end_of_contract'
    sql '${table}.termination_reason'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country the employee works in'
    sql 'dash_demo.geo_cities.country'
    type 'string'
  }

  measure('Employees') {
    label 'Employees'
    description 'Everybody in the answer, the people still here and the ones who left'
    type 'count'
  }
  measure('Headcount') {
    label 'Headcount'
    description 'The people still here. PICK THIS WHEN: the question is how many people work here now'
    type 'count'
    where '${table}.termination_date IS NULL'
  }
  measure('Leavers') {
    label 'Leavers'
    description 'The people who left'
    type 'count'
    where '${table}.termination_date IS NOT NULL'
  }
  measure('LeaverRatePct') {
    label 'Leaver Rate'
    description 'The leavers as a share of everybody in the answer, a fraction from 0.0 to 1.0 shown as a percentage. PICK THIS WHEN: comparing departments of different sizes'
    sql '1.0 * ${Leavers} / NULLIF(${Employees}, 0)'
    type 'calculated'
    format 'percent'
  }
  measure('AvgSalary') {
    label 'Average Salary'
    description 'The yearly base salary of the people still here, on average'
    sql '${table}.base_salary_annual'
    type 'average'
    format 'currency'
    where '${table}.termination_date IS NULL'
  }

  segment('still_here') {
    label 'Still here'
    description 'The people who have not left'
    where '${table}.termination_date IS NULL'
  }
}
