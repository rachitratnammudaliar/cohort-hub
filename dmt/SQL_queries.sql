-- Q1
SELECT cohort.cohort_code,
       module.module_name,
       CONCAT(lecturer.first_name, ' ', lecturer.last_name) AS lecturer_name,
       lecture_session.title AS session_title,
       DAYNAME(lecture_session.start_datetime) AS week_day,
       lecture_session.start_datetime,
       DATE_ADD(lecture_session.start_datetime, INTERVAL lecture_session.duration_minutes MINUTE) AS end_datetime,
       IF(lecture_session.meeting_link IS NULL, 'Classroom', 'Online') AS lecture_type
FROM lecture_session
INNER JOIN module ON lecture_session.module_id = module.module_id
INNER JOIN cohort ON module.cohort_id = cohort.cohort_id
INNER JOIN lecturer ON module.lecturer_id = lecturer.lecturer_id
WHERE cohort.cohort_code = 'PSe-6'
  AND (module.module_name = 'Data Management Technology' OR module.module_name = 'Algorithms and Data Structures' OR module.module_name = 'Software Systems Engineering')
  AND lecture_session.start_datetime BETWEEN '2026-12-07 00:00:00' AND '2026-12-11 23:59:59'
ORDER BY lecture_session.start_datetime;
-- Q2
SELECT cohort.cohort_code,
       CONCAT(student.first_name, ' ', student.last_name) AS student_name,
       module.module_name,
       assignment.title AS assignment_title,
       assignment.due_at,
       submission.submitted_at,
       submission.submission_status,
       ROUND(TIMESTAMPDIFF(MINUTE, assignment.due_at, submission.submitted_at) / 60, 1) AS hours_late
FROM submission
INNER JOIN student ON submission.student_id = student.student_id
INNER JOIN cohort ON student.cohort_id = cohort.cohort_id
INNER JOIN assignment ON submission.assignment_id = assignment.assignment_id
INNER JOIN module ON assignment.module_id = module.module_id
WHERE submission.submission_status = 'Late'
  AND (cohort.cohort_code = 'PSe-6' OR cohort.cohort_code = 'PSe-5')
ORDER BY hours_late DESC;
-- Q3
SELECT department.department_name,
       module.module_name,
       CONCAT(lecturer.first_name, ' ', lecturer.last_name) AS lecturer_name,
       submission.submission_status,
       COUNT(submission.submission_id) AS graded_submissions,
       ROUND(AVG(submission.score), 2) AS average_score,
       assignment.maximum_score,
       ROUND(AVG(submission.score / assignment.maximum_score * 100), 1) AS average_percent
FROM submission
INNER JOIN assignment ON submission.assignment_id = assignment.assignment_id
INNER JOIN module ON assignment.module_id = module.module_id
INNER JOIN lecturer ON module.lecturer_id = lecturer.lecturer_id
INNER JOIN department ON lecturer.department_id = department.department_id
WHERE submission.submission_status = 'Graded'
  AND department.department_name = 'Informatics and Media Technologies'
GROUP BY department.department_name, module.module_name, lecturer.first_name, lecturer.last_name, submission.submission_status, assignment.maximum_score
ORDER BY average_percent DESC;
-- Q4
SELECT cohort.cohort_code,
       CONCAT(student.first_name, ' ', student.last_name) AS student_name,
       student.country,
       enrollment.enrollment_status,
       COUNT(enrollment.module_id) AS number_of_modules,
       SUM(module.credits) AS total_credits
FROM student
INNER JOIN cohort ON student.cohort_id = cohort.cohort_id
INNER JOIN enrollment ON enrollment.student_id = student.student_id
INNER JOIN module ON enrollment.module_id = module.module_id
WHERE cohort.cohort_code = 'PSe-6'
  AND (enrollment.enrollment_status = 'Enrolled' OR enrollment.enrollment_status = 'Completed')
  AND student.country <> 'Lithuania'
GROUP BY cohort.cohort_code, student.student_id, student.first_name, student.last_name, student.country, enrollment.enrollment_status
ORDER BY total_credits DESC, student_name;
