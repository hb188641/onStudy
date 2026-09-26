#!/usr/bin/env python3
"""Consistent SQLite backup. Does not import the application or copy secrets."""
import argparse
import os
from pathlib import Path
import sqlite3
from datetime import datetime, timezone

parser = argparse.ArgumentParser()
parser.add_argument('--source', default='/srv/history-study/data.db')
parser.add_argument('--destination', default='/home/ubuntu/history-study-backups')
args = parser.parse_args()
os.umask(0o077)
folder=Path(args.destination)
folder.mkdir(parents=True, exist_ok=True)
output=folder/('daily-'+datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')+'.db')
try:
    with sqlite3.connect(Path(args.source).resolve().as_uri()+'?mode=ro',uri=True) as src, sqlite3.connect(output) as dst:
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise RuntimeError('backup integrity check failed')
    # Verify opening the snapshot independently, as a restore would.
    with sqlite3.connect(output.as_uri()+'?mode=ro',uri=True) as restored:
        restored.execute('SELECT count(*) FROM sqlite_master').fetchone()
    print('Verified backup:', output.name)
except Exception:
    output.unlink(missing_ok=True)
    raise
for old in sorted(folder.glob('daily-*.db'),reverse=True)[30:]:
    old.unlink()
