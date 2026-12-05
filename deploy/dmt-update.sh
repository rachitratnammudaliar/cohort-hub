#!/bin/bash
# Copy the latest /dmt/ pages to the web folder (after "git pull"):  sudo bash ~/cohort-hub/deploy/dmt-update.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf /srv/cohorthub-dmt/dmt && cp -r "$HERE/dmt/web" /srv/cohorthub-dmt/dmt && chmod -R a+rX /srv/cohorthub-dmt/dmt
echo "The /dmt/ pages are updated."
