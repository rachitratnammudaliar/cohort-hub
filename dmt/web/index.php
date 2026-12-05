<?php include "db.php"; ?>
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Cohort Hub</title><link rel="stylesheet" href="style.css"></head>
<body>
<?php include "menu.php"; ?>
<div class="content">
    <h2>Main page</h2>
    <p>This program works with the database of the information area
       "Academic Information Integration and Cohort Hub".</p>
    <p>Choose an action in the menu:</p>
    <ul>
        <li><b>Create table</b> – creates the new table "announcement".</li>
        <li><b>Enter data</b> – adds a new record to a selected table.</li>
        <li><b>Read data</b> – shows all records of a selected table.</li>
        <li><b>Search data</b> – finds student submissions by search criteria.</li>
    </ul>
    <h3>Number of records in the tables</h3>
    <?php
    $sql = "SELECT 'department' AS table_name, COUNT(*) AS records FROM department
            UNION ALL SELECT 'cohort', COUNT(*) FROM cohort
            UNION ALL SELECT 'lecturer', COUNT(*) FROM lecturer
            UNION ALL SELECT 'module', COUNT(*) FROM module
            UNION ALL SELECT 'student', COUNT(*) FROM student
            UNION ALL SELECT 'enrollment', COUNT(*) FROM enrollment
            UNION ALL SELECT 'lecture_session', COUNT(*) FROM lecture_session
            UNION ALL SELECT 'assignment', COUNT(*) FROM assignment
            UNION ALL SELECT 'submission', COUNT(*) FROM submission";
    show_table($conn->query($sql));
    ?>
</div>
</body>
</html>
