#!/bin/bash
# One-time setup of the Data Management Technology project on the server (Ubuntu):
#   sudo bash ~/cohort-hub/deploy/dmt-setup.sh
# Installs MariaDB (MySQL-compatible) and PHP-FPM, imports the database, installs phpMyAdmin (switched OFF),
# and adds the /dmt/ part to Caddy. To undo everything:  sudo bash ~/cohort-hub/deploy/dmt-remove.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"
DB=Mudaliar_Rachit_CohortHub; DBUSER=cohorthub_dmt; PMAUSER=cohorthub_pma; PMAVER=5.2.3
WEB=/srv/cohorthub-dmt

apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get install -y mariadb-server php-fpm php-mysql php-mbstring php-xml php-curl php-zip curl openssl
FPM=$(systemctl list-unit-files --no-legend 'php*-fpm.service' | head -1 | cut -d' ' -f1)
systemctl enable --now mariadb "$FPM"
PHPV=$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')

# ---- the project's web files (read-only for the web server)
mkdir -p $WEB; rm -rf $WEB/dmt; cp -r "$HERE/dmt/web" $WEB/dmt

# ---- database, and a user that can use only this one database, only from this machine
if ! mysql -e "USE \`$DB\`" 2>/dev/null; then mysql < "$HERE/dmt/database.sql"; fi
PASS=$(openssl rand -hex 16)
mysql -e "CREATE USER IF NOT EXISTS '$DBUSER'@'localhost' IDENTIFIED BY '$PASS'; ALTER USER '$DBUSER'@'localhost' IDENTIFIED BY '$PASS'; GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER ON \`$DB\`.* TO '$DBUSER'@'localhost';"

POOL=$(ls /etc/php/*/fpm/pool.d/www.conf | head -1)
FPMUSER=$(awk -F= '/^user *=/{gsub(/ /,"",$2);print $2}' "$POOL")
SOCK=$(grep -h '^listen *=' "$POOL" | head -1 | cut -d= -f2 | tr -d ' '); case "$SOCK" in /*) SOCK="unix/$SOCK";; esac
install -m 640 -o root -g "$FPMUSER" /dev/null /etc/cohorthub-dmt.ini
printf 'host = "localhost"\nuser = "%s"\npassword = "%s"\ndatabase = "%s"\n' "$DBUSER" "$PASS" "$DB" > /etc/cohorthub-dmt.ini
echo 'expose_php = Off' > "/etc/php/$PHPV/fpm/conf.d/99-dmt.ini"; systemctl reload "$FPM"

# ---- phpMyAdmin (official download, checked against its published checksum)
TMP=$(mktemp -d); cd "$TMP"
BASE="https://files.phpmyadmin.net/phpMyAdmin/$PMAVER/phpMyAdmin-$PMAVER-english.tar.gz"
curl -fsSLO "$BASE"; curl -fsSLO "$BASE.sha256"
sha256sum -c "phpMyAdmin-$PMAVER-english.tar.gz.sha256"
rm -rf $WEB/dmt-admin; mkdir -p $WEB/dmt-admin
tar xzf "phpMyAdmin-$PMAVER-english.tar.gz" --strip-components=1 -C $WEB/dmt-admin
mysql < $WEB/dmt-admin/sql/create_tables.sql
PMAPASS=$(openssl rand -hex 16)
mysql -e "CREATE USER IF NOT EXISTS '$PMAUSER'@'localhost' IDENTIFIED BY '$PMAPASS'; ALTER USER '$PMAUSER'@'localhost' IDENTIFIED BY '$PMAPASS'; GRANT ALL ON \`$DB\`.* TO '$PMAUSER'@'localhost'; GRANT ALL ON phpmyadmin.* TO '$PMAUSER'@'localhost';"
mkdir -p /var/lib/dmt-pma-tmp; chown "$FPMUSER" /var/lib/dmt-pma-tmp; chmod 700 /var/lib/dmt-pma-tmp
install -m 640 -o root -g "$FPMUSER" /dev/null $WEB/dmt-admin/config.inc.php
cat > $WEB/dmt-admin/config.inc.php <<EOC
<?php
\$cfg['blowfish_secret'] = '$(openssl rand -hex 16)';
\$i = 1;
\$cfg['Servers'][\$i]['auth_type'] = 'config';
\$cfg['Servers'][\$i]['host'] = 'localhost';
\$cfg['Servers'][\$i]['user'] = '$PMAUSER';
\$cfg['Servers'][\$i]['password'] = '$PMAPASS';
\$cfg['Servers'][\$i]['AllowNoPassword'] = false;
\$cfg['Servers'][\$i]['only_db'] = '$DB';
\$cfg['Servers'][\$i]['pmadb'] = 'phpmyadmin';
foreach (['bookmarktable'=>'pma__bookmark','relation'=>'pma__relation','table_info'=>'pma__table_info','table_coords'=>'pma__table_coords','pdf_pages'=>'pma__pdf_pages','column_info'=>'pma__column_info','history'=>'pma__history','recent'=>'pma__recent','favorite'=>'pma__favorite','users'=>'pma__users','usergroups'=>'pma__usergroups','navigationhiding'=>'pma__navigationhiding','savedsearches'=>'pma__savedsearches','central_columns'=>'pma__central_columns','designer_settings'=>'pma__designer_settings','export_templates'=>'pma__export_templates'] as \$k => \$v) { \$cfg['Servers'][\$i][\$k] = \$v; }
\$cfg['TempDir'] = '/var/lib/dmt-pma-tmp';
\$cfg['VersionCheck'] = false;
\$cfg['SendErrorReports'] = 'never';
\$cfg['ShowPhpInfo'] = false;
EOC
chmod -R a+rX $WEB; chmod 640 $WEB/dmt-admin/config.inc.php; chgrp "$FPMUSER" $WEB/dmt-admin/config.inc.php
rm -rf "$TMP"

# ---- Caddy: public part (/dmt/) and the phpMyAdmin part (off until you switch it on)
ADMINPASS=$(openssl rand -base64 12 | tr -d '/+='); HASH=$(caddy hash-password --plaintext "$ADMINPASS")
mkdir -p /etc/caddy/dmt
cat > /etc/caddy/dmt/dmt.caddy <<EOC
handle /dmt/* {
	root * $WEB
	@writes path /dmt/insert.php /dmt/create_table.php
	basicauth @writes {
		rachit $HASH
	}
	header {
		X-Content-Type-Options nosniff
		X-Frame-Options DENY
		Referrer-Policy no-referrer
	}
	php_fastcgi $SOCK
	file_server
}
EOC
cat > /etc/caddy/dmt/admin.caddy.template <<EOC
handle /dmt-admin/* {
	root * $WEB
	basicauth {
		rachit $HASH
	}
	header {
		X-Content-Type-Options nosniff
		X-Frame-Options DENY
		Referrer-Policy no-referrer
		Cache-Control no-store
	}
	php_fastcgi $SOCK
	file_server
}
EOC
cat > /usr/local/bin/dmt-admin <<'EOC'
#!/bin/bash
# Switch phpMyAdmin on or off:  sudo dmt-admin on   |   sudo dmt-admin off   |   sudo dmt-admin status
case "${1:-status}" in
  on)  cp /etc/caddy/dmt/admin.caddy.template /etc/caddy/dmt/admin.caddy; systemctl reload caddy; echo "phpMyAdmin is ON:  https://cohorthub.rachitmudaliar.dev/dmt-admin/";;
  off) rm -f /etc/caddy/dmt/admin.caddy; systemctl reload caddy; echo "phpMyAdmin is OFF";;
  *)   [ -f /etc/caddy/dmt/admin.caddy ] && echo ON || echo OFF;;
esac
EOC
chmod 755 /usr/local/bin/dmt-admin

# the live Caddyfile needs the import line and the wrapped app block (the copy in this repository has them)
if ! grep -q 'import /etc/caddy/dmt' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-dmt
  cp "$HERE/deploy/Caddyfile" /etc/caddy/Caddyfile
fi
if caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>/tmp/dmt-caddy-check.log; then systemctl reload caddy
else echo "Caddy check failed:"; tail -5 /tmp/dmt-caddy-check.log; echo "restoring the old file"; [ -f /etc/caddy/Caddyfile.before-dmt ] && cp /etc/caddy/Caddyfile.before-dmt /etc/caddy/Caddyfile; rm -f /etc/caddy/dmt/*.caddy; systemctl reload caddy; exit 1; fi

echo
echo "Done (PHP $PHPV). Open https://cohorthub.rachitmudaliar.dev/dmt/"
echo "Password for Enter data, Create table and phpMyAdmin ->  user: rachit   password: $ADMINPASS"
echo "(write it down now, it is shown only once)"
echo "phpMyAdmin is OFF. Switch on for a demo:  sudo dmt-admin on     off again:  sudo dmt-admin off"
case "$PHPV" in 8.4|8.5|8.6|9.*) echo "NOTE: phpMyAdmin $PMAVER officially supports PHP up to 8.3; this server has PHP $PHPV, so it may show warnings.";; esac
