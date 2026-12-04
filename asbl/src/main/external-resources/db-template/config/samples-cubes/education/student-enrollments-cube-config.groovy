// ═══════════════════════════════════════════════════════════════════════════
// Student Enrollments — who took what, and how it went
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per student and course, with the grade band, the score
// and the attendance on it.
//
// Joins: cube_demo.school_students on student_id and cube_demo.school_courses
// on course_id, both manyToOne. Both are LEFT joins, so an enrollment whose
// student or course row is missing still counts.
//
// Grain: one row per enrollment. Enrollments counts enrollments; Students
// counts the different students behind them, which is why a program can show
// more enrollments than students.
//
// What it can answer:
//   - how the terms went, by grade band, program, department and course
//     (Enrollments, AverageScore, AvgAttendance, Students);
//   - who the student is (FirstName, LastName, Student, Program,
//     StudentCountry) and what the course is (Course, CourseCode, Department,
//     Credits);
//   - the 2026 intake on its own, with the intake_2026 segment.
//
// Data: cube_demo.school_enrollments (2,400), cube_demo.school_students (300,
// of whom 294 have at least one enrollment) and cube_demo.school_courses (24).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.school_enrollments'
  label 'Student Enrollments'
  description 'One row per student and course: the term, the grade band and the score'
  currency 'EUR'

  join('cube_demo.school_students') {
    label 'Students'
    description 'The student who took the course'
    on '${table}.student_id = cube_demo.school_students.student_id'
    relationship 'manyToOne'
  }
  join('cube_demo.school_courses') {
    label 'Courses'
    description 'The course the student took'
    on '${table}.course_id = cube_demo.school_courses.course_id'
    relationship 'manyToOne'
  }

  dimension('EnrollmentId') {
    label 'Enrollment'
    description 'The enrollment number'
    sql '${table}.enrollment_id'
    type 'number'
    primaryKey true
  }
  dimension('Term') {
    label 'Term'
    description 'The term the student took the course in'
    sql '${table}.term'
    type 'string'
  }
  dimension('Grade') {
    label 'Grade'
    description "The band the score falls in: Dean's List from 90, Passed from 60, Failed below it, and In progress while there is no score yet"
    cases {
      when '${table}.score >= 90', "Dean's List"
      when '${table}.score >= 60', 'Passed'
      when '${table}.score IS NOT NULL', 'Failed'
      otherwise 'In progress'
    }
  }
  dimension('AttendancePct') {
    label 'Attendance %'
    description 'How much of the course the student attended'
    sql '${table}.attendance_pct'
    type 'number'
  }
  dimension('FirstName') {
    label 'First Name'
    description 'The student first name'
    sql 'cube_demo.school_students.first_name'
    type 'string'
  }
  dimension('LastName') {
    label 'Last Name'
    description 'The student last name'
    sql 'cube_demo.school_students.last_name'
    type 'string'
  }
  dimension('Student') {
    label 'Student'
    description 'The student who took the course'
    sql 'cube_demo.school_students.last_name'
    type 'string'
  }
  dimension('Program') {
    label 'Program'
    description 'The program the student is in'
    sql 'cube_demo.school_students.program'
    type 'string'
  }
  dimension('StudentCountry') {
    label 'Student Country'
    description 'The country the student comes from'
    sql 'cube_demo.school_students.country'
    type 'string'
  }
  dimension('Course') {
    label 'Course'
    description 'The course title'
    sql 'cube_demo.school_courses.title'
    type 'string'
  }
  dimension('CourseCode') {
    label 'Course Code'
    description 'The course code'
    sql 'cube_demo.school_courses.code'
    type 'string'
  }
  dimension('Department') {
    label 'Department'
    description 'The department the course belongs to'
    sql 'cube_demo.school_courses.department'
    type 'string'
  }
  dimension('Credits') {
    label 'Credits'
    description 'How many credits the course is worth'
    sql 'cube_demo.school_courses.credits'
    type 'number'
  }

  measure('Enrollments') {
    label 'Enrollments'
    description 'How many enrollments there are'
    type 'count'
  }
  measure('AverageScore') {
    label 'Average Score'
    description 'The average score. Enrollments with no score yet do not count'
    sql '${table}.score'
    type 'average'
  }
  measure('AvgAttendance') {
    label 'Average Attendance %'
    description 'How much of a course a student attends, on average'
    sql '${table}.attendance_pct'
    type 'average'
  }
  measure('Students') {
    label 'Students'
    description 'How many different students are enrolled'
    sql '${table}.student_id'
    type 'countUnique'
  }

  segment('intake_2026') {
    label '2026 intake'
    description 'Enrollments of the students who started in 2026'
    where 'cube_demo.school_students.start_year = 2026'
  }
}
