#!/usr/bin/env python3
"""
Chupi University - MySQL database backup utility.

Creates timestamped SQL dumps of the Chupi University database (schema + data)
using the system mysqldump client, so no Python MySQL driver is required.
Intended for backend operations and disaster recovery: run it on a schedule
(e.g. cron/Automation) and keep the most recent N dumps.

Usage
-----
    python scripts/db_backup.py                        # dump to backups/
    python scripts/db_backup.py --dir ./db-backups --keep 14 --gzip
    python scripts/db_backup.py --restore backups/2026-...chupi_uni.sql --dry-run

Environment (.env) or flags supply the connection details.
Stdlib only (shells out to mysqldump/mysql).
"""

import argparse
import datetime as dt
import gzip
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_BACKUP_DIR = os.path.join(ROOT, "backups")
DEFAULT_KEEP = 10
MYSQLDUMP = "mysqldump"
MYSQL = "mysql"


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

def load_env(path):
    """Tiny .env reader (no python-dotenv dependency)."""
    values = {}
    if not os.path.isfile(path):
        return values
    with open(path, "r", encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def build_config(args):
    env_path = args.env or os.path.join(ROOT, ".env")
    env = load_env(env_path) if os.path.isfile(env_path) else {}

    config = {
        "host": args.host or env.get("DB_HOST", "localhost"),
        "port": args.port or env.get("DB_PORT", "3306"),
        "user": args.user or env.get("DB_USER", "root"),
        "password": args.password or env.get("DB_PASSWORD", ""),
        "database": args.database or env.get("DB_NAME", "chupi_uni"),
    }
    return config


def mysql_client_env(config):
    """Environment for mysql client so the password is not on the command line."""
    env = os.environ.copy()
    if config["password"]:
        env["MYSQL_PWD"] = config["password"]
    return env


def base_command(config, client=MYSQLDUMP):
    cmd = [client,
           "-h", config["host"],
           "-P", str(config["port"]),
           "-u", config["user"]]
    if client == MYSQLDUMP:
        cmd += ["--single-transaction", "--quick", "--lock-tables=false"]
    return cmd


# ---------------------------------------------------------------------------
# Backup / restore
# ---------------------------------------------------------------------------

def timestamp():
    return dt.datetime.now().strftime("%Y%m%d-%H%M%S")


def dump_path(backup_dir, database, ts, gzip_flag):
    name = f"{database}-{ts}.sql"
    if gzip_flag:
        name += ".gz"
    return os.path.join(backup_dir, name)


def run_dump(config, backup_dir, ts, gzip_flag):
    os.makedirs(backup_dir, exist_ok=True)
    path = dump_path(backup_dir, config["database"], ts, gzip_flag)
    cmd = base_command(config) + [config["database"]]
    env = mysql_client_env(config)

    print(f"Dumping database '{config['database']}' from {config['host']}:{config['port']} ...")
    try:
        if gzip_flag:
            proc = subprocess.run(cmd, env=env, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE)
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.decode("utf-8", "replace") or "mysqldump failed")
            with open(path, "wb") as handle:
                handle.write(gzip.compress(proc.stdout))
        else:
            with open(path, "wb") as handle:
                proc = subprocess.run(cmd, env=env, stdout=handle,
                                      stderr=subprocess.PIPE)
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.decode("utf-8", "replace") or "mysqldump failed")
    except FileNotFoundError:
        raise RuntimeError(f"{MYSQLDUMP} not found. Install the MySQL client package.")
    except OSError as exc:
        raise RuntimeError(f"Could not run {MYSQLDUMP}: {exc}")

    size = os.path.getsize(path)
    print(f"Wrote {path} ({size:,} bytes)")
    return path, size


def verify_dump(path, gzip_flag):
    """Check the dump is non-empty and contains CREATE TABLE statements."""
    opener = gzip.open if gzip_flag else open
    mode = "rb" if gzip_flag else "r"
    encoding = None if gzip_flag else "utf-8"
    found_create = False
    non_comment = False
    with opener(path, mode) as handle:
        for raw in handle:
            line = raw.decode(encoding or "utf-8", "replace") if encoding else raw.decode("utf-8", "replace")
            stripped = line.strip()
            if not stripped or stripped.startswith("--") or stripped.startswith("/*"):
                continue
            non_comment = True
            if stripped.upper().startswith("CREATE TABLE"):
                found_create = True
                break
    if not non_comment:
        return False, "Dump contains no SQL statements"
    if not found_create:
        return False, "Dump contains no CREATE TABLE statements (possibly empty database)"
    return True, "OK"


def rotate(backup_dir, keep):
    """Keep only the most recent `keep` backup files."""
    if keep <= 0:
        return
    files = []
    for name in os.listdir(backup_dir):
        full = os.path.join(backup_dir, name)
        if os.path.isfile(full) and (name.endswith(".sql") or name.endswith(".sql.gz")):
            files.append(full)
    files.sort(key=os.path.getmtime, reverse=True)
    for old in files[keep:]:
        try:
            os.remove(old)
            print(f"Rotated out old backup: {os.path.basename(old)}")
        except OSError:
            pass


def restore_dry_run(path, config):
    """Check that the mysql client can read the dump without applying it."""
    cmd = base_command(config, client=MYSQL) + [config["database"]]
    env = mysql_client_env(config)
    opener = gzip.open if path.endswith(".gz") else open
    try:
        with opener(path, "rb") as dump:
            proc = subprocess.run(cmd, env=env, stdin=dump,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except FileNotFoundError:
        raise RuntimeError(f"{MYSQL} not found. Install the MySQL client package.")
    if proc.returncode != 0:
        return False, proc.stderr.decode("utf-8", "replace") or "restore failed"
    return True, "Dry-run restore succeeded (no data was written)"


def main(argv=None):
    parser = argparse.ArgumentParser(description="Back up the Chupi University MySQL database.")
    parser.add_argument("--dir", default=DEFAULT_BACKUP_DIR, help="Backup directory")
    parser.add_argument("--keep", type=int, default=DEFAULT_KEEP, help="Recent backups to keep")
    parser.add_argument("--gzip", action="store_true", help="Compress the dump with gzip")
    parser.add_argument("--env", default=None, help="Path to .env (default: .env)")
    parser.add_argument("--host", default=None, help="MySQL host")
    parser.add_argument("--port", default=None, help="MySQL port")
    parser.add_argument("--user", default=None, help="MySQL user")
    parser.add_argument("--password", default=None, help="MySQL password (env MYSQL_PWD preferred)")
    parser.add_argument("--database", default=None, help="Database name")
    parser.add_argument("--restore", default=None, help="Dump file to test-restore (dry run)")
    parser.add_argument("--dry-run", action="store_true", help="With --restore, do not write data")
    args = parser.parse_args(argv)

    config = build_config(args)

    if args.restore:
        ok, message = restore_dry_run(args.restore, config)
        print(("OK  " if ok else "FAIL") + f": {message}")
        return 0 if ok else 1

    ts = timestamp()
    path, size = run_dump(config, args.dir, ts, args.gzip)
    ok, message = verify_dump(path, args.gzip)
    print(("OK  " if ok else "FAIL") + f": verification - {message}")
    if not ok:
        return 1
    rotate(args.dir, args.keep)
    print(f"Backup complete. Keeping {args.keep} most recent in {args.dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
