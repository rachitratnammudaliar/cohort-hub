<?php
include "db.php";

// SQL statement for the new table "announcement".
// Every announcement belongs to one module.

$sql = "CREATE TABLE IF NOT EXISTS announcement (
            announcement_id INT(11) NOT NULL AUTO_INCREMENT,
            module_id INT(11) NOT NULL,
            title VARCHAR(150) NOT NULL,
            message TEXT NOT NULL,
            published_at DATETIME NOT NULL,
            PRIMARY KEY (announcement_id),
            CONSTRAINT foreign_key_announcement_module FOREIGN KEY (module_id)
                REFERENCES module (module_id) ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

if ($conn->query($sql) === TRUE) {
    $message = "<p class='success'>Table \"announcement\" was created successfully.</p>";
} else {
    $message = "<p class='error'>Error while creating the table: " . $conn->error . "</p>";
}
?>
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Create table</title><link rel="stylesheet" href="style.css"></head>
<body>
<?php include "menu.php"; ?>
<div class="content">
    <h2>Create table</h2>
    <?php echo $message; ?>
    <h3>Structure of the table "announcement"</h3>
    <?php show_table($conn->query("DESCRIBE announcement")); ?>
</div>
</body>
</html>
