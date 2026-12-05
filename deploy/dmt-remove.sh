#!/bin/bash
# Undo the Data Management Technology setup:  sudo bash ~/cohort-hub/deploy/dmt-remove.sh   (add --purge to also delete the database and packages)
set -uo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
rm -f /etc/caddy/dmt/*.caddy /etc/caddy/dmt/admin.caddy.template /usr/local/bin/dmt-admin
[ -f /etc/caddy/Caddyfile.before-dmt ] && cp /etc/caddy/Caddyfile.before-dmt /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 && systemctl reload caddy
rm -rf /srv/cohorthub-dmt /var/lib/dmt-pma-tmp /etc/cohorthub-dmt.ini
if [ "${1:-}" = "--purge" ]; then
  mysql -e "DROP DATABASE IF EXISTS Mudaliar_Rachit_CohortHub; DROP DATABASE IF EXISTS phpmyadmin; DROP USER IF EXISTS 'cohorthub_dmt'@'localhost'; DROP USER IF EXISTS 'cohorthub_pma'@'localhost';"
  DEBIAN_FRONTEND=noninteractive apt-get purge -y mariadb-server 'php*-fpm' php-mysql && apt-get autoremove -y
fi
echo "The /dmt/ part is removed. Cohort Hub itself was not touched."
