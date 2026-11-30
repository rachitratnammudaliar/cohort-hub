#!/bin/bash
# One-time setup on the server:  sudo bash ~/cohort-hub/deploy/install.sh
# The deploy script is copied to a root-owned place, so a change in the repository can never rewrite it by itself.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
install -m 755 -o root -g root "$HERE/cohort-deploy.sh" /usr/local/bin/cohort-deploy
install -m 644 -o root -g root "$HERE/cohort-deploy.service" /etc/systemd/system/cohort-deploy.service
install -m 644 -o root -g root "$HERE/cohort-deploy.timer" /etc/systemd/system/cohort-deploy.timer
systemctl daemon-reload
systemctl enable --now cohort-deploy.timer
echo "Auto-deploy is on. Watch it with:  journalctl -t cohort-deploy -n 20"
