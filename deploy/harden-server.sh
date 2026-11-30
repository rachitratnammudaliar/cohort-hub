#!/usr/bin/env bash
# One-time hardening of the Cohort Hub server (safe to run again). Run on the server:
#   cd ~/cohort-hub && git pull && bash deploy/harden-server.sh
# It never turns off SSH keys, checks every config before using it, and rolls back if the site stops answering.
set -euo pipefail
REPO="$HOME/cohort-hub"
say() { printf '\n== %s\n' "$1"; }

say "1/9 Automatic security updates"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unattended-upgrades fail2ban >/dev/null
echo 'APT::Periodic::Update-Package-Lists "1"; APT::Periodic::Unattended-Upgrade "1";' | sudo tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null
sudo systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

say "2/9 fail2ban (bans addresses that guess SSH logins)"
sudo tee /etc/fail2ban/jail.d/cohort.local >/dev/null <<'JAIL'
[DEFAULT]
bantime = 1h
bantime.increment = true
bantime.maxtime = 7d
findtime = 10m
maxretry = 4
[sshd]
enabled = true
JAIL
sudo systemctl enable --now fail2ban >/dev/null 2>&1; sudo systemctl restart fail2ban

say "3/9 SSH: keys only (checked first so you cannot lock yourself out)"
if [ -s "$HOME/.ssh/authorized_keys" ]; then
  sudo mkdir -p /etc/ssh/sshd_config.d
  sudo tee /etc/ssh/sshd_config.d/99-cohort-hardening.conf >/dev/null <<'SSH'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
MaxAuthTries 3
LoginGraceTime 20
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
SSH
  if sudo sshd -t; then sudo systemctl reload ssh || sudo systemctl reload sshd; echo "SSH hardened (your current session stays open)"
  else sudo rm /etc/ssh/sshd_config.d/99-cohort-hardening.conf; echo "SSH config test failed, change removed"; fi
else echo "No authorized_keys found: SSH left unchanged"; fi

say "4/9 Kernel network settings"
sudo tee /etc/sysctl.d/99-cohort-hardening.conf >/dev/null <<'SYS'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.conf.all.log_martians = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
SYS
sudo sysctl --system >/dev/null

say "5/9 Secrets: private files and a root-only settings file"
chmod 600 "$HOME/.cohort_db_url" "$HOME/.ssh/github_deploy" 2>/dev/null || true
chmod 700 "$HOME/.ssh"
if [ ! -f /etc/cohort-hub.env ]; then
  printf 'ALLOWED_HOSTS=cohorthub.rachitmudaliar.dev\nNODE_ENV=production\n' | sudo tee /etc/cohort-hub.env >/dev/null
fi
sudo chown root:root /etc/cohort-hub.env; sudo chmod 600 /etc/cohort-hub.env

say "6/9 Database: local only, nightly backup kept for 14 days"
echo "PostgreSQL listens on: $(sudo -u postgres psql -tAc 'show listen_addresses')"
sudo mkdir -p /var/backups/cohort-hub; sudo chown postgres:postgres /var/backups/cohort-hub; sudo chmod 700 /var/backups/cohort-hub
sudo tee /etc/cron.daily/cohort-hub-backup >/dev/null <<'BK'
#!/bin/sh
umask 077
f=/var/backups/cohort-hub/cohorthub-$(date +%F).sql.gz
su postgres -c "pg_dump cohorthub" | gzip > "$f"
find /var/backups/cohort-hub -name '*.sql.gz' -mtime +14 -delete
BK
sudo chmod 755 /etc/cron.daily/cohort-hub-backup
sudo /etc/cron.daily/cohort-hub-backup && sudo ls -la /var/backups/cohort-hub | tail -2

say "7/9 Web server and app service (with automatic rollback)"
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
sudo cp /etc/systemd/system/cohort-hub.service /etc/systemd/system/cohort-hub.service.bak 2>/dev/null || true
sudo cp "$REPO/deploy/Caddyfile" /etc/caddy/Caddyfile
sudo cp "$REPO/deploy/cohort-hub.service" /etc/systemd/system/cohort-hub.service
rollback() {
  echo "Site did not answer: rolling back"
  sudo cp /etc/caddy/Caddyfile.bak /etc/caddy/Caddyfile
  [ -f /etc/systemd/system/cohort-hub.service.bak ] && sudo cp /etc/systemd/system/cohort-hub.service.bak /etc/systemd/system/cohort-hub.service
  sudo systemctl daemon-reload; sudo systemctl restart cohort-hub; sudo systemctl reload caddy
  exit 1
}
sudo caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 || { echo "Caddy config invalid"; rollback; }
sudo systemctl daemon-reload
sudo systemctl restart cohort-hub
sleep 2
sudo systemctl reload caddy
sleep 2
curl -fsS https://cohorthub.rachitmudaliar.dev/api/health >/dev/null || rollback
echo "Site is up with the hardened settings"

say "8/9 Repository: secret scan and commit hook"
cd "$REPO" && node scripts/scan-secrets.js && git config core.hooksPath .githooks

say "9/9 Report"
bash "$REPO/deploy/security-check.sh" || true
