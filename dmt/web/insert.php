<?php
include "db.php";

// Only these tables can be selected (whitelist protection)
$allowed_tables = ['department', 'cohort', 'lecturer', 'student'];

$selected = $_POST['table'] ?? '';
if (!in_array($selected, $allowed_tables)) {
    $selected = '';
}

// Saving the entered data
$message = "";
if (isset($_POST['insert']) && $selected != '') {

    if ($selected == "department") {
        $stmt = $conn->prepare("INSERT INTO department (department_name, faculty_name, office_room, email)
                                VALUES (?, ?, ?, ?)");
        $stmt->bind_param("ssss", $_POST['department_name'], $_POST['faculty_name'],
                          $_POST['office_room'], $_POST['email']);
    }

    if ($selected == "cohort") {
        $end_date = $_POST['end_date'] != '' ? $_POST['end_date'] : null;
        $stmt = $conn->prepare("INSERT INTO cohort (cohort_code, cohort_name, start_date, end_date)
                                VALUES (?, ?, ?, ?)");
        $stmt->bind_param("ssss", $_POST['cohort_code'], $_POST['cohort_name'],
                          $_POST['start_date'], $end_date);
    }

    if ($selected == "lecturer") {
        $stmt = $conn->prepare("INSERT INTO lecturer (department_id, first_name, last_name, email)
                                VALUES (?, ?, ?, ?)");
        $stmt->bind_param("isss", $_POST['department_id'], $_POST['first_name'],
                          $_POST['last_name'], $_POST['email']);
    }

    if ($selected == "student") {
        $stmt = $conn->prepare("INSERT INTO student (cohort_id, first_name, last_name, email, country,
                                time_zone, phone, enrollment_date, student_status)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->bind_param("issssssss", $_POST['cohort_id'], $_POST['first_name'], $_POST['last_name'],
                          $_POST['email'], $_POST['country'], $_POST['time_zone'], $_POST['phone'],
                          $_POST['enrollment_date'], $_POST['student_status']);
    }

    try {
        $stmt->execute();
        $message = "<p class='success'>Successfully saved!</p>";
    } catch (mysqli_sql_exception $error) {
        $message = "<p class='error'>The record was not saved: " . htmlspecialchars($error->getMessage()) . "</p>";
    }
}

// Shows a drop-down list with the records of a parent table
function parent_list($conn, $name, $sql) {
    echo "<select name='$name' required>";
    $result = $conn->query($sql);
    while ($row = $result->fetch_row()) {
        echo "<option value='" . $row[0] . "'>" . htmlspecialchars($row[1]) . "</option>";
    }
    echo "</select>";
}
?>
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Enter data</title><link rel="stylesheet" href="style.css"></head>
<body>
<?php include "menu.php"; ?>
<div class="content">
    <h2>Enter data</h2>

    <form method="POST">
        <label>SELECT A TABLE TO ENTER DATA:</label>
        <?php foreach ($allowed_tables as $table) { ?>
            <input type="radio" name="table" value="<?= $table ?>" <?= ($selected == $table) ? 'checked' : '' ?>>
            <?= ucfirst($table) ?><br>
        <?php } ?>
        <button type="submit" name="choose">Choose</button>
    </form>

    <?php echo $message; ?>

    <?php if ($selected == "department") { ?>
        <h3>ENTER DATA INTO TABLE "department"</h3>
        <form method="POST">
            <input type="hidden" name="table" value="department">
            <label>Department name:</label> <input type="text" name="department_name" required>
            <label>Faculty name:</label> <input type="text" name="faculty_name" required>
            <label>Office room:</label> <input type="text" name="office_room">
            <label>E-mail:</label> <input type="email" name="email" required>
            <button type="submit" name="insert">Add</button>
        </form>
    <?php } ?>

    <?php if ($selected == "cohort") { ?>
        <h3>ENTER DATA INTO TABLE "cohort"</h3>
        <form method="POST">
            <input type="hidden" name="table" value="cohort">
            <label>Cohort code:</label> <input type="text" name="cohort_code" required>
            <label>Cohort name:</label> <input type="text" name="cohort_name" required>
            <label>Start date:</label> <input type="date" name="start_date" required>
            <label>End date (can be empty):</label> <input type="date" name="end_date">
            <button type="submit" name="insert">Add</button>
        </form>
    <?php } ?>

    <?php if ($selected == "lecturer") { ?>
        <h3>ENTER DATA INTO TABLE "lecturer"</h3>
        <form method="POST">
            <input type="hidden" name="table" value="lecturer">
            <label>Department:</label>
            <?php parent_list($conn, "department_id", "SELECT department_id, department_name FROM department ORDER BY department_name"); ?>
            <label>First name:</label> <input type="text" name="first_name" required>
            <label>Last name:</label> <input type="text" name="last_name" required>
            <label>E-mail:</label> <input type="email" name="email" required>
            <button type="submit" name="insert">Add</button>
        </form>
    <?php } ?>

    <?php if ($selected == "student") { ?>
        <h3>ENTER DATA INTO TABLE "student"</h3>
        <form method="POST">
            <input type="hidden" name="table" value="student">
            <label>Cohort:</label>
            <?php parent_list($conn, "cohort_id", "SELECT cohort_id, cohort_code FROM cohort ORDER BY cohort_code"); ?>
            <label>First name:</label> <input type="text" name="first_name" required>
            <label>Last name:</label> <input type="text" name="last_name" required>
            <label>E-mail:</label> <input type="email" name="email" required>
            <label>Country:</label> <input type="text" name="country">
            <label>Time zone:</label> <input type="text" name="time_zone" value="Europe/Vilnius" required>
            <label>Phone:</label> <input type="text" name="phone">
            <label>Enrollment date:</label> <input type="date" name="enrollment_date" required>
            <label>Student status:</label>
            <select name="student_status">
                <option>Active</option><option>Suspended</option><option>Completed</option>
            </select>
            <button type="submit" name="insert">Add</button>
        </form>
    <?php } ?>

    <?php
    // Data currently in the selected table
    if ($selected != '') {
        echo "<h3>DATA CURRENTLY IN TABLE \"$selected\":</h3>";
        show_table($conn->query("SELECT * FROM $selected"));
    }
    ?>
</div>
</body>
</html>
