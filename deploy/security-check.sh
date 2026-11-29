#!/usr/bin/env bash
# Read-only security report for the Cohort Hub server. Changes nothing.
# Run on the server:  bash ~/cohort-hub/deploy/security-check.sh
URL="${1:-https://cohorthub.rachitmudaliar.dev}"
pass=0; fail=0
ok()   { printf '  PASS  %s\n' "$1"; pass=$((pass+1)); }
bad()  { printf '  FAIL  %s\n' "$1"; fail=$((fail+1)); }
chk()  { if eval "$2" >/dev/null 2>&1; then ok "$1"; else bad "$1"; fi; }

echo "== Network"
chk "Only ports 22, 80, 443 listen on the public side" '! ss -tlnH | awk "{print \$4}" | grep -vE "^(127\.|\[::1\]|\[::ffff:127)" | grep -vE ":(22|80|443)$" | grep -q .'
chk "App listens on 127.0.0.1 only" 'ss -tlnH | grep -E ":3000\b" | grep -q "127.0.0.1"'
chk "PostgreSQL listens on localhost only" '! ss -tlnH | grep -E ":5432\b" | grep -vE "127\.0\.0\.1|\[::1\]" | grep -q .'
echo "== SSH"
chk "Password login is off"          'sudo sshd -T | grep -qi "^passwordauthentication no"'
chk "Root login is off"              'sudo sshd -T | grep -qiE "^permitrootlogin (no|prohibit-password)"'
chk "fail2ban is running"            'systemctl is-active --quiet fail2ban'
echo "== Updates"
chk "Automatic security updates on"  'systemctl is-enabled --quiet unattended-upgrades'
chk "No pending security updates"    '[ "$(apt list --upgradable 2>/dev/null | grep -ci security)" = "0" ]'
echo "== Service"
chk "cohort-hub is running"          'systemctl is-active --quiet cohort-hub'
chk "cohort-hub runs hardened"       'systemctl show cohort-hub -p NoNewPrivileges,ProtectSystem | grep -q "NoNewPrivileges=yes"'
chk "caddy is running"               'systemctl is-active --quiet caddy'
echo "== Secrets and files"
chk "Database URL file is private"   '[ "$(stat -c %a ~/.cohort_db_url 2>/dev/null)" = "600" ]'
chk "Deploy key is private"          '[ "$(stat -c %a ~/.ssh/github_deploy 2>/dev/null)" = "600" ]'
chk "No .env file inside the repo"   '! ls ~/cohort-hub/.env* 2>/dev/null | grep -qv example'
chk "Repo has no secrets (scan)"     'cd ~/cohort-hub && node scripts/scan-secrets.js'
chk "Nightly backup exists (last 2 days)" 'find /var/backups/cohort-hub -name "*.sql.gz" -mtime -2 2>/dev/null | grep -q .'
echo "== Public site ($URL)"
H="$(curl -sSI "$URL/" 2>/dev/null)"
chk "HTTPS answers"                  'echo "$H" | head -1 | grep -q " 200"'
chk "HSTS header"                    'echo "$H" | grep -qi "^strict-transport-security"'
chk "CSP header without unsafe-inline" 'echo "$H" | grep -i "^content-security-policy" | grep -vq "unsafe-inline"'
chk "No Server header leak"          '! echo "$H" | grep -qi "^server:"'
chk "/.env is not served"            '! curl -s "$URL/.env" | grep -qiE "DATABASE|SECRET|PASSWORD"'
chk "HTTP redirects to HTTPS"        'curl -sSI "http://${URL#https://}/" | head -1 | grep -qE " 30[18]"'
chk "Certificate valid > 14 days"    'echo | openssl s_client -servername "${URL#https://}" -connect "${URL#https://}:443" 2>/dev/null | openssl x509 -noout -checkend $((14*86400))'
echo
echo "Result: $pass passed, $fail failed"
[ "$fail" = 0 ]
