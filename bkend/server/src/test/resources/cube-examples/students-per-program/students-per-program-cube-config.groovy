// ═══════════════════════════════════════════════════════════════════════════
// Students per Program — a first draft
// ═══════════════════════════════════════════════════════════════════════════
//
// Why this one is narrow, and why it is not merged into school: it is wrong on
// purpose. Its mistakes are the content, and a mistake only reads as a mistake
// next to the small cube a first-time author would have written. The school
// domain, written properly, is in school.
//
// The question: "how many students are in each program?"
// Who asks it: the registrar.
//
// What the cube does here: it is wrong on purpose. This is the cube as a
// first-time author writes it, with a few mistakes in it — two spellings that
// are nearly right, a measure type that does not exist, and a drill path naming
// a dimension that is not there. The mistakes are caught and explained, and
// everything else still answers: Program + Students gives the four programs,
// 75 students each.
//
// Do not fix this file. Its mistakes are what it is for.
//
// Data: cube_demo.school_students (300), cube_demo.school_enrollments (2,400).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.school_students'
  label 'Students per Program'
  description 'A first draft, with the mistakes a first draft has'

  join('cube_demo.school_enrollments') {
    label 'Enrollments'
    description 'The courses the student is enrolled in'
    on '${table}.student_id = cube_demo.school_enrollments.student_id'
    relationshp 'oneToMany'
  }

  dimension('StudentId') {
    label 'Student Id'
    description 'The student number'
    sql '${table}.student_id'
    type 'number'
    primaryKey true
  }
  dimension('Program') {
    lable 'Program'
    description 'The program the student is in'
    sql '${table}.program'
    type 'string'
  }
  dimension('Country') {
    label 'Country'
    description 'The country the student comes from'
    sql '${table}.country'
    type 'string'
  }
  dimension('StartYear') {
    label 'Start Year'
    description 'The year the student started'
    sql '${table}.start_year'
    type 'number'
  }

  measure('Students') {
    label 'Students'
    description 'How many students there are'
    type 'count'
  }
  measure('MedianScore') {
    label 'Median Score'
    description 'The middle score of the enrollments'
    sql 'cube_demo.school_enrollments.score'
    type 'median'
  }

  hierarchy('where_from') {
    label 'Where From'
    description 'Country, then the city inside it'
    levels 'Country', 'City'
  }
}
