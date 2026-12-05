<?php
include "db.php";

// Only these tables can be selected (whitelist protection)
$allowed_tables = ['department', 'cohort', 'lecturer', 'module', 'student', 'enrollment',
                   'lecture_session', 'assignment', 'submission', 'announcement'];

$selected = $_POST['table'] ?? '';
if (!in_array($selected, $allowed_tables)) {
    $selected = '';
}
?>
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Read data</title><link rel="stylesheet" href="style.css"></head>
<body>
<?php include "menu.php"; ?>
<div class="content">
    <h2>Read data</h2>
    <form method="POST">
        <label>Select a table:</label>
        <select name="table">
            <?php foreach ($allowed_tables as $table) { ?>
                <option value="<?= $table ?>" <?= ($selected == $table) ? 'selected' : '' ?>><?= $table ?></option>
            <?php } ?>
        </select>
        <button type="submit">Show data</button>
    </form>
    <?php
    if ($selected != '') {
        try {
            $result = $conn->query("SELECT * FROM $selected");
            echo "<h3>DATA IN TABLE \"$selected\" (" . $result->num_rows . " records):</h3>";
            show_table($result);
        } catch (mysqli_sql_exception $error) {
            echo "<p class='error'>The table \"$selected\" does not exist yet. Create it first.</p>";
        }
    }
    ?>
</div>
</body>
</html>
