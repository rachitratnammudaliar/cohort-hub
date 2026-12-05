<?php
include "db.php";

// Search criteria entered by the user
$cohort        = $_POST['cohort'] ?? '';
$module        = $_POST['module'] ?? '';
$minimum_score = $_POST['minimum_score'] ?? '';
$date_from     = $_POST['date_from'] ?? '';
$date_to       = $_POST['date_to'] ?? '';
?>
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Search data</title><link rel="stylesheet" href="style.css"></head>
<body>
<?php include "menu.php"; ?>
<div class="content">
    <h2>Search data</h2>

    <div class="task">
        <b>Information search task:</b> We need to find which students of a selected cohort submitted work
        for a selected module during a selected period and received a score not lower than a given number.
    </div>

    <form method="POST">
        <label>Cohort:</label>
        <select name="cohort" required>
            <?php
            $result = $conn->query("SELECT cohort_code FROM cohort ORDER BY cohort_code");
            while ($row = $result->fetch_assoc()) {
                $code = $row['cohort_code'];
                echo "<option " . ($code == $cohort ? "selected" : "") . ">$code</option>";
            }
            ?>
        </select>

        <label>Module:</label>
        <select name="module" required>
            <?php
            $result = $conn->query("SELECT module_name FROM module ORDER BY module_name");
            while ($row = $result->fetch_assoc()) {
                $name = $row['module_name'];
                echo "<option " . ($name == $module ? "selected" : "") . ">$name</option>";
            }
            ?>
        </select>

        <label>Minimum score:</label>
        <input type="number" step="0.01" name="minimum_score" value="<?= htmlspecialchars($minimum_score) ?>" required>

        <label>Submitted from:</label>
        <input type="date" name="date_from" value="<?= htmlspecialchars($date_from) ?>" required>

        <label>Submitted until:</label>
        <input type="date" name="date_to" value="<?= htmlspecialchars($date_to) ?>" required>

        <button type="submit" name="search">Search</button>
    </form>

    <?php
    if (isset($_POST['search'])) {
        $sql = "SELECT cohort.cohort_code,
                       module.module_name,
                       CONCAT(student.first_name, ' ', student.last_name) AS student_name,
                       assignment.title AS assignment_title,
                       submission.submitted_at,
                       submission.score,
                       assignment.maximum_score,
                       ROUND(submission.score / assignment.maximum_score * 100, 1) AS score_percent
                FROM submission
                INNER JOIN student ON submission.student_id = student.student_id
                INNER JOIN cohort ON student.cohort_id = cohort.cohort_id
                INNER JOIN assignment ON submission.assignment_id = assignment.assignment_id
                INNER JOIN module ON assignment.module_id = module.module_id
                WHERE cohort.cohort_code = ?
                  AND module.module_name = ?
                  AND submission.score >= ?
                  AND DATE(submission.submitted_at) BETWEEN ? AND ?
                ORDER BY submission.score DESC";

        $stmt = $conn->prepare($sql);
        $stmt->bind_param("ssdss", $cohort, $module, $minimum_score, $date_from, $date_to);
        $stmt->execute();
        $result = $stmt->get_result();

        echo "<h3>Search result: " . $result->num_rows . " submission(s) found</h3>";
        show_table($result);
    }
    ?>
</div>
</body>
</html>
