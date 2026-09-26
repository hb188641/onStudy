#!/usr/bin/env bash
# Run on sourity after staging tests. Source-only deployment; preserve .env and .secret_key.
set -euo pipefail
stage=/home/ubuntu/history-study-staging
live=/srv/history-study
backup=/home/ubuntu/history-study-backups/release-$(date -u +%Y%m%dT%H%M%SZ)
umask 077
mkdir -p "$backup"
tar -czf "$backup/source.tgz" -C "$live" app.py static deploy README.md requirements.txt .env.example .gitignore
sudo cp /etc/systemd/system/history-study.service "$backup/service"
sudo cp /etc/nginx/sites-enabled/study "$backup/nginx"
# Stop briefly so the last snapshot and rollback point include all committed writes.
sudo systemctl stop history-study
if ! "$live/venv/bin/python" "$stage/deploy/backup.py" --source "$live/data.db" --destination "$backup"; then
    sudo systemctl start history-study
    exit 1
fi
rollback() {
    echo 'Deployment failed; restoring previous code, DB and service.' >&2
    sudo systemctl stop history-study || true
    tar -xzf "$backup/source.tgz" -C "$live"
    mv "$live/data.db" "$backup/failed-data.db"
    for suffix in -wal -shm; do
        if [ -f "$live/data.db$suffix" ]; then mv "$live/data.db$suffix" "$backup/failed-data.db$suffix"; fi
    done
    cp "$backup"/daily-*.db "$live/data.db"
    sudo cp "$backup/service" /etc/systemd/system/history-study.service
    sudo cp "$backup/nginx" /etc/nginx/sites-enabled/study
    sudo systemctl daemon-reload
    sudo nginx -t && sudo systemctl reload nginx
    sudo systemctl start history-study
}
trap rollback ERR
rsync -a "$stage/app.py" "$stage/static" "$stage/deploy" "$stage/tests" "$stage/README.md" \
    "$stage/requirements.txt" "$stage/requirements.lock" "$stage/requirements-dev.txt" \
    "$stage/.env.example" "$stage/.gitignore" "$stage/FIX_REPORT.md" "$stage/DESIGN_PLAN.md" "$stage/RELEASE.json" "$live/"
chmod 600 "$live/data.db" "$live/.env" "$live/.secret_key"
sudo cp "$live/deploy/history-study.service" /etc/systemd/system/
sudo cp "$live/deploy/history-study-backup.service" "$live/deploy/history-study-backup.timer" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start history-study
healthy=0
for attempt in $(seq 1 20); do
    if curl --silent --fail http://127.0.0.1:5000/api/health > /dev/null; then healthy=1; break; fi
    sleep 1
done
test "$healthy" = 1
# Match Flask's bounded image-upload limit and allow OCR calls to finish.
sudo python3 - <<'PY'
import re
from pathlib import Path
p=Path('/etc/nginx/sites-enabled/study')
s=p.read_text()
s=re.sub(r'\s*client_max_body_size\s+[^;]+;', '', s)
s=s.replace('server_name study.sourity.com;', 'server_name study.sourity.com;\n    client_max_body_size 80m;',1)
if 'proxy_read_timeout' not in s:
    s=s.replace('client_max_body_size 80m;', 'client_max_body_size 80m;\n    proxy_read_timeout 180s;\n    proxy_send_timeout 180s;',1)
p.write_text(s)
PY
sudo nginx -t
sudo systemctl reload nginx
curl --silent --fail https://study.sourity.com/api/health
sudo systemctl enable --now history-study-backup.timer
sudo systemctl start history-study-backup.service
trap - ERR
printf '\nRelease backup: %s\n' "$backup"
sudo systemctl is-active history-study
sudo systemctl is-enabled history-study-backup.timer
