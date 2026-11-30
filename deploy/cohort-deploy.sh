#!/bin/bash
# Cohort Hub auto-deploy. Runs every minute from a systemd timer (see install.sh).
# It deploys the "release" branch. GitHub's CI moves that branch to a commit only after the tests passed on main,
# so only tested versions go live. If the site does not come back after a restart, it goes back to the previous version.
# Nothing connects in from outside: the server asks GitHub, GitHub never logs in here.
set -uo pipefail
REPO_DIR="${REPO_DIR:-/home/ubuntu/cohort-hub}"
OWNER_USER="${OWNER_USER:-ubuntu}"
BRANCH="${DEPLOY_BRANCH:-release}"
HEALTH="${HEALTH_URL:-https://cohorthub.rachitmudaliar.dev/api/health}"
SERVICE="${SERVICE:-cohort-hub}"
say() { logger -t cohort-deploy -- "$*"; echo "$*"; }
g() { runuser -u "$OWNER_USER" -- git -C "$REPO_DIR" "$@"; }

g fetch -q origin "$BRANCH" || { say "fetch failed (no $BRANCH branch yet?), will retry"; exit 0; }
NEW=$(g rev-parse "origin/$BRANCH"); OLD=$(g rev-parse HEAD)
[ "$NEW" = "$OLD" ] && exit 0
BAD="${BAD_FILE:-/var/lib/cohort-deploy.bad}"
[ -f "$BAD" ] && [ "$(cat "$BAD")" = "$NEW" ] && exit 0   # this version already failed to start: wait for a newer one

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
