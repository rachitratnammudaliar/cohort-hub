#!/bin/bash
# Daily backup of the Cohort Hub database and audit log. Installed by install.sh, run by a systemd timer.
# Copies go to /var/backups/cohort-hub (only root can read them) and the last 14 days are kept.
set -euo pipefail
STATE="${STATE_DIR:-/var/lib/cohort-hub}"
DEST="${BACKUP_DIR:-/var/backups/cohort-hub}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"
install -d -m 700 "$DEST"
[ -f "$STATE/cohort-hub.sqlite" ] || { logger -t cohort-backup "no database in $STATE, nothing to back up"; exit 0; }
OUT="$DEST/$STAMP"; install -d -m 700 "$OUT"
# Find node: on PATH, or the same one the service uses.
NODE="$(command -v node || systemctl show cohort-hub -p ExecStart --value | grep -o 'path=[^ ;]*' | head -1 | cut -d= -f2)"
[ -x "$NODE" ] || { logger -t cohort-backup "node not found"; echo "node not found"; exit 1; }
# VACUUM INTO makes a consistent copy even while the site is running.
"$NODE" -e '
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.argv[1], { readOnly: true });
  db.exec(`VACUUM INTO ${"\x27"}${process.argv[2].replace(/\x27/g, "")}${"\x27"}`); db.close();
' "$STATE/cohort-hub.sqlite" "$OUT/cohort-hub.sqlite"
[ -f "$STATE/audit.log" ] && cp "$STATE/audit.log" "$OUT/audit.log"
chmod -R go-rwx "$OUT"
find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
logger -t cohort-backup "backup saved to $OUT"
echo "Backup saved to $OUT"
