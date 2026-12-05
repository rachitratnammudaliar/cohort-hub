<?php
// Database values are read from a file outside the web folder (written by deploy/dmt-setup.sh).
$config = @parse_ini_file("/etc/cohorthub-dmt.ini");
if (!$config) {
  http_response_code(500);
  die("The database settings file is missing.");
}
$servername = $config["host"];
$username   = $config["user"];
$password   = $config["password"];
$database   = $config["database"];

// Connecting to the database

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$conn = new mysqli($servername, $username, $password, $database);

// Connection check

if ($conn->connect_error) {
  die("Connection not established; There is a program error: " . $conn->connect_error);
}
$conn->set_charset("utf8mb4");
$connection_message = "Connection established successfully";

// Shows the result of any query as a table

function show_table($result) {
    if ($result->num_rows == 0) {
        echo "<p>No records were found.</p>";
        return;
    }
    echo "<table>";
    echo "<tr>";
    while ($field = $result->fetch_field()) {
        echo "<th>" . htmlspecialchars($field->name) . "</th>";
    }
    echo "</tr>";
    while ($row = $result->fetch_assoc()) {
        echo "<tr>";
        foreach ($row as $value) {
            echo "<td>" . htmlspecialchars((string)$value) . "</td>";
        }
        echo "</tr>";
    }
    echo "</table>";
}
?>
