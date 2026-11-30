#!/bin/bash
# Cohort Hub auto-deploy. Runs every minute from a systemd timer (see install.sh).
# It only ever deploys a commit on the main branch whose GitHub "test" check passed,
# restarts the service, and goes back to the previous commit if the site does not answer.
# Nothing connects in from outside: the server asks GitHub, GitHub never logs in here.
set -uo pipefail
REPO_DIR="${REPO_DIR:-/home/ubuntu/cohort-hub}"
OWNER_USER="${OWNER_USER:-ubuntu}"
API="${CI_API:-https://api.github.com/repos/rachitratnammudaliar/cohort-hub}"
HEALTH="${HEALTH_URL:-https://cohorthub.rachitmudaliar.dev/api/health}"
SERVICE="${SERVICE:-cohort-hub}"
say() { logger -t cohort-deploy -- "$*"; echo "$*"; }
g() { runuser -u "$OWNER_USER" -- git -C "$REPO_DIR" "$@"; }

g fetch -q origin main || { say "fetch failed, will retry"; exit 0; }
NEW=$(g rev-parse origin/main); OLD=$(g rev-parse HEAD)
[ "$NEW" = "$OLD" ] && exit 0
BAD="${BAD_FILE:-/var/lib/cohort-deploy.bad}"
[ -f "$BAD" ] && [ "$(cat "$BAD")" = "$NEW" ] && exit 0   # this version already failed to start: wait for a newer one

# Only deploy when the tests on that commit passed.
STATE=$(curl -fsS --max-time 20 -H 'Accept: application/vnd.github+json' "$API/commits/$NEW/check-runs" 2>/dev/null | node -e '
  let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>{
    try { const r=JSON.parse(s).check_runs.filter(c=>c.name==="test");
      if(!r.length) return console.log("waiting");
      if(r.some(c=>c.status!=="completed")) return console.log("waiting");
      console.log(r.every(c=>c.conclusion==="success")?"pass":"fail");
    } catch { console.log("unknown"); } });')
case "$STATE" in
  pass) ;;
  fail) say "tests failed on ${NEW:0:7}, not deploying"; exit 0 ;;
  *)    exit 0 ;;   # still running or GitHub not answering: try again next minute
esac

say "deploying ${NEW:0:7} (was ${OLD:0:7})"
g reset -q --hard "$NEW" || { say "reset failed"; exit 1; }
systemctl restart "$SERVICE"
for i in 1 2 3 4 5 6; do
  sleep 3
  if curl -fsS --max-time 5 "$HEALTH" >/dev/null 2>&1; then say "deployed ${NEW:0:7}, site is healthy"; exit 0; fi
done
say "site did not come back, going back to ${OLD:0:7}"
echo "$NEW" > "$BAD"
g reset -q --hard "$OLD"; systemctl restart "$SERVICE"
exit 1
